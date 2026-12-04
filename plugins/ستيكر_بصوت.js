const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');
const fsp = require('fs/promises');
const nodePath = require('path');
const nodeOs = require('os');
const WebP = require('node-webpmux');
const baileys = require('@whiskeysockets/baileys');

const { proto, prepareWAMessageMedia, downloadMediaMessage, normalizeMessageContent } = baileys;
const execFileAsync = promisify(execFile);

const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
const MAX_SEC = 10;                       // مدة الستيكر والصوت
const MAX_STICKER_BYTES = 880 * 1024;

// محاولات: نحافظ على الفريمات ونقلّل الجودة/الحجم الأول
const ATTEMPTS = [
  { fps: 15, q: 45, size: 512 },
  { fps: 15, q: 32, size: 480 },
  { fps: 15, q: 24, size: 420 },
  { fps: 12, q: 20, size: 380 },
  { fps: 10, q: 16, size: 340 }
];

const scaleFilter = (size) =>
  `scale=${size}:${size}:force_original_aspect_ratio=decrease,format=rgba,` +
  `pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000,setsar=1`;

/* ---------- العثور على الفيديو (في الرسالة أو في الرد) ---------- */
function findVideo(sock, msg) {
  const fetchBuffer = (m) => downloadMediaMessage(m, 'buffer', {}, {
    logger: sock.logger,
    reuploadRequest: sock.updateMediaMessage
  });

  const content = normalizeMessageContent(msg.message);
  if (content?.videoMessage) {
    return { seconds: Number(content.videoMessage.seconds || 0), download: () => fetchBuffer(msg) };
  }

  const ctx = content?.extendedTextMessage?.contextInfo;
  const quoted = ctx?.quotedMessage ? normalizeMessageContent(ctx.quotedMessage) : null;
  if (quoted?.videoMessage) {
    return {
      seconds: Number(quoted.videoMessage.seconds || 0),
      download: () => fetchBuffer({
        key: { remoteJid: msg.key.remoteJid, id: ctx.stanzaId, participant: ctx.participant },
        message: ctx.quotedMessage
      })
    };
  }
  return null;
}

/* ---------- ffmpeg ---------- */
async function runFfmpeg(inputBuffer, inExt, outExt, args) {
  const tag = crypto.randomBytes(6).toString('hex');
  const src = nodePath.join(nodeOs.tmpdir(), `ss_${tag}.${inExt}`);
  const dst = nodePath.join(nodeOs.tmpdir(), `ss_${tag}_out.${outExt}`);
  try {
    await fsp.writeFile(src, inputBuffer);
    const { stderr } = await execFileAsync(FFMPEG, ['-y', '-i', src, ...args, dst], {
      maxBuffer: 32 * 1024 * 1024
    });
    return { data: await fsp.readFile(dst), stderr };
  } finally {
    await fsp.unlink(src).catch(() => {});
    await fsp.unlink(dst).catch(() => {});
  }
}

async function videoToWebp(buffer) {
  let last = null;
  for (const a of ATTEMPTS) {
    const { data } = await runFfmpeg(buffer, 'mp4', 'webp', [
      '-t', String(MAX_SEC),
      '-vf', `fps=${a.fps},${scaleFilter(a.size)}`,
      '-c:v', 'libwebp',
      '-lossless', '0',
      '-compression_level', '6',
      '-q:v', String(a.q),
      '-loop', '0',
      '-preset', 'picture',
      '-an'
    ]);
    last = data;
    if (data.length <= MAX_STICKER_BYTES) return data;
  }
  const err = new Error('TOO_BIG');
  err.size = last?.length;
  throw err;
}

function buildExif(pack, author) {
  const meta = {
    'sticker-pack-id': `audio.sticker.${crypto.randomBytes(4).toString('hex')}`,
    'sticker-pack-name': pack,
    'sticker-pack-publisher': author,
    emojis: ['🔊']
  };
  const header = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57,
    0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00
  ]);
  const json = Buffer.from(JSON.stringify(meta), 'utf-8');
  const exif = Buffer.concat([header, json]);
  exif.writeUIntLE(json.length, 14, 4);
  return exif;
}

async function buildSticker(videoBuffer) {
  const webpData = await videoToWebp(videoBuffer);
  const img = new WebP.Image();
  await img.load(webpData);
  img.exif = buildExif('SAKAbot', 'SAKA');
  return img.save(null);
}

async function buildVoiceNote(sock, buffer, fallbackSec) {
  const { data, stderr } = await runFfmpeg(buffer, 'mp4', 'ogg', [
    '-vn',
    '-map', '0:a:0',
    '-t', String(MAX_SEC),
    '-af', 'aresample=48000:async=1:first_pts=0',
    '-c:a', 'libopus',
    '-b:a', '48k',
    '-vbr', 'on',
    '-compression_level', '10',
    '-ac', '1',
    '-ar', '48000',
    '-application', 'audio',
    '-avoid_negative_ts', 'make_zero',
    '-f', 'ogg'
  ]);

  if (data.length < 200) throw new Error('NO_AUDIO');

  const lastTime = [...stderr.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)].pop();
  const measured = lastTime ? +lastTime[1] * 3600 + +lastTime[2] * 60 + +lastTime[3] : 0;

  const { audioMessage } = await prepareWAMessageMedia(
    { audio: data, mimetype: 'audio/ogg; codecs=opus', ptt: true },
    { upload: sock.waUploadToServer }
  );

  audioMessage.seconds = Math.max(1, Math.min(MAX_SEC, Math.round(measured || fallbackSec || 5)));
  audioMessage.ptt = true;
  audioMessage.mimetype = 'audio/ogg; codecs=opus';

  if (!audioMessage.waveform?.length) {
    audioMessage.waveform = Buffer.from(
      Array.from({ length: 64 }, (_, i) => 18 + (data[(i * 19 + 7) % data.length] % 76))
    );
  }
  return { audioMessage, rawAudio: data };
}

/* ---------- patch البروتوبف (بيشتغل مرة واحدة، ويمرّر أي رسالة عادية زي ما هي) ---------- */
function patchProtobuf(protoRoot) {
  const Msg = protoRoot?.Message;
  if (!Msg || Msg.__audioStickerPatched) return;

  if (Msg.StickerMessage) {
    const origStickerEncode = Msg.StickerMessage.encode;
    Msg.StickerMessage.encode = function (message, writer) {
      const attached = message?.audioMessage;
      if (attached) delete message.audioMessage;
      const w = origStickerEncode.call(this, message, writer);
      if (attached && Msg.AudioMessage) {
        message.audioMessage = attached;
        Msg.AudioMessage.encode(attached, w.uint32(210).fork()).ldelim();
      }
      return w;
    };

    const origStickerFromObject = Msg.StickerMessage.fromObject;
    if (typeof origStickerFromObject === 'function') {
      Msg.StickerMessage.fromObject = function (obj) {
        const out = origStickerFromObject.call(this, obj);
        if (obj?.audioMessage) {
          out.audioMessage = Msg.AudioMessage?.fromObject
            ? Msg.AudioMessage.fromObject(obj.audioMessage)
            : obj.audioMessage;
        }
        return out;
      };
    }
  }

  const origMsgEncode = Msg.encode;
  Msg.encode = function (message, writer) {
    const wrapper = message?.audioStickerMessage;
    if (wrapper) {
      delete message.stickerMessage;
      delete message.audioStickerMessage;
    }
    const w = origMsgEncode.call(this, message, writer);
    if (wrapper && Msg.FutureProofMessage) {
      message.audioStickerMessage = wrapper;
      Msg.FutureProofMessage.encode(wrapper, w.uint32(1074).fork()).ldelim();
    }
    return w;
  };

  const origMsgFromObject = Msg.fromObject;
  if (typeof origMsgFromObject === 'function') {
    Msg.fromObject = function (obj) {
      const out = origMsgFromObject.call(this, obj);
      if (obj?.audioStickerMessage) {
        const inner = obj.audioStickerMessage.message || obj.audioStickerMessage;
        const innerAudio = obj.audioStickerMessage.message?.stickerMessage?.audioMessage;
        if (inner?.stickerMessage && innerAudio) inner.stickerMessage.audioMessage = innerAudio;
        out.audioStickerMessage = { message: inner };
        delete out.stickerMessage;
        if (inner) Object.setPrototypeOf(out, inner);
      }
      return out;
    };
  }

  Msg.__audioStickerPatched = true;
}

async function sendAudioSticker(sock, chatId, stickerBuffer, audioMessage) {
  patchProtobuf(proto);

  const prepared = await prepareWAMessageMedia(
    { sticker: stickerBuffer, isAnimated: true },
    { upload: sock.waUploadToServer }
  );
  prepared.stickerMessage.isAnimated = true;
  prepared.stickerMessage.audioMessage = audioMessage;

  await sock.relayMessage(chatId, {
    __proto__: prepared,
    audioStickerMessage: { message: prepared },
    messageContextInfo: { messageSecret: crypto.randomBytes(32) }
  }, {});
}

/* ---------- الأمر ---------- */
module.exports = {
  command: 'ستيكر_بصوت',
  description: 'حوّل فيديو لستيكر بصوت (ابعت فيديو بالأمر أو ارد على فيديو)',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const reply = (text) => sock.sendMessage(jid, { text }, { quoted: msg });

    try {
      const video = findVideo(sock, msg);
      if (!video) {
        return await reply('🎬 ابعت فيديو والكابشن الأمر، أو ارد على فيديو بالأمر.\n⏱️ بياخد أول ' + MAX_SEC + ' ثواني.');
      }

      await reply('⏳ جاري التحويل...');

      const original = await video.download();
      const stickerBuf = await buildSticker(original);

      let voice = null;
      try {
        voice = await buildVoiceNote(sock, original, video.seconds);
      } catch (e) {
        if (e.message !== 'NO_AUDIO') console.error('[ستيكر_بصوت] مشكلة في الصوت:', e.message);
      }

      // الفيديو من غير صوت: ستيكر عادي
      if (!voice) {
        await sock.sendMessage(jid, { sticker: stickerBuf }, { quoted: msg });
        return await reply('ℹ️ الفيديو ده من غير صوت، فبعتّه ستيكر عادي.');
      }

      // المحاولة الأساسية: ستيكر بصوت مدموج
      try {
        await sendAudioSticker(sock, jid, stickerBuf, voice.audioMessage);
      } catch (e) {
        // لو فشلت: ستيكر عادي + الصوت لوحده عشان الأمر ما يقفش
        console.error('[ستيكر_بصوت] فشل الستيكر الصوتي، بديل:', e.message);
        await sock.sendMessage(jid, { sticker: stickerBuf }, { quoted: msg });
        await sock.sendMessage(jid, { audio: voice.rawAudio, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
      }
    } catch (err) {
      console.error('[ستيكر_بصوت] خطأ:', err);
      const msgText = String(err?.message || err);
      if (/TOO_BIG/.test(msgText)) {
        await reply('❌ الفيديو تقيل أو معقّد، جرّب مقطع أقصر أو أبسط.');
      } else if (/ENOENT/i.test(msgText)) {
        await reply('❌ ffmpeg مش متسطب على السيرفر.');
      } else {
        await reply('❌ حصل خطأ أثناء التحويل:\n' + msgText.slice(0, 200));
      }
    }
  }
};