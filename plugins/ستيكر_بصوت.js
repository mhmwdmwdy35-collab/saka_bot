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

/* ================= الإعدادات (غيّر منها براحتك) ================= */
const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
const FPS = 25;                         // فريمات الستيكر (ثابتة ومش بتقل)
const STICKER_MAX_SEC = 30;             // أقصى مدة للستيكر
const AUDIO_SEC = 30;                   // أقصى مدة للصوت
const AUDIO_MATCHES_STICKER = false;    // true = الصوت بنفس مدة الستيكر لو اتقصّ
const REMOVE_BORDERS = true;            // إزالة الحواف السودا
const MAX_RATIO = 4 / 3;                // أقصى نسبة (الضلع الأطول ÷ الأقصر): 1 = مربع دايماً، 1.333 = لحد 4:3
const ALLOW_TRIM_LAST_RESORT = true;    // لو مفيش حل تاني: قصّر أقل قدر ممكن بدل ما يفشل
const MAX_STICKER_BYTES = 880 * 1024;
const FFMPEG_TIMEOUT = 240000;          // أقصى وقت للتحويل الواحد (4 دقايق)
const PROBE_SEC = 4;                    // مقطع القياس السريع
const SAFETY = 1.15;                    // هامش أمان على تقدير الحجم

// الجودة والدقة (الضلع الأطول) بتقل، والفريمات والمدة ثابتين
const TIERS = [
  { q: 60, size: 512 },
  { q: 45, size: 512 },
  { q: 32, size: 512 },
  { q: 24, size: 480 },
  { q: 16, size: 416 },
  { q: 12, size: 384 },
  { q: 8,  size: 320 },
  { q: 5,  size: 256 },
  { q: 3,  size: 224 },
  { q: 2,  size: 192 }
];

/* ---------- ffmpeg ---------- */
async function runFfmpeg(inputBuffer, inExt, outExt, args) {
  const tag = crypto.randomBytes(6).toString('hex');
  const src = nodePath.join(nodeOs.tmpdir(), `ss_${tag}.${inExt}`);
  const dst = nodePath.join(nodeOs.tmpdir(), `ss_${tag}_out.${outExt}`);
  try {
    await fsp.writeFile(src, inputBuffer);
    const { stderr } = await execFileAsync(FFMPEG, ['-y', '-i', src, ...args, dst], {
      maxBuffer: 32 * 1024 * 1024,
      timeout: FFMPEG_TIMEOUT
    });
    return { data: await fsp.readFile(dst), stderr };
  } finally {
    await fsp.unlink(src).catch(() => {});
    await fsp.unlink(dst).catch(() => {});
  }
}

// تحليل من غير ملف ناتج (بيرجّع stderr)
async function analyzeFfmpeg(inputBuffer, args) {
  const tag = crypto.randomBytes(6).toString('hex');
  const src = nodePath.join(nodeOs.tmpdir(), `an_${tag}.mp4`);
  try {
    await fsp.writeFile(src, inputBuffer);
    const { stderr } = await execFileAsync(FFMPEG, ['-hide_banner', '-nostats', '-i', src, ...args, '-f', 'null', '-'], {
      maxBuffer: 32 * 1024 * 1024,
      timeout: 60000
    });
    return stderr;
  } finally {
    await fsp.unlink(src).catch(() => {});
  }
}

/* ---------- تحليل الفيديو: إزالة الحواف + تحديد الشكل النهائي ---------- */
// بيرجّع: { crop: 'cw:ch:x:y' | null, w, h } = المنطقة اللي هتفضل من الفيديو بعد إزالة الحواف والقص للنسبة
async function planCrop(buffer, sec) {
  const stderr = await analyzeFfmpeg(buffer, [
    '-t', String(Math.min(Math.max(sec, 1), 20)),
    '-vf', REMOVE_BORDERS ? 'fps=2,showinfo,cropdetect=limit=24:round=2:reset=0' : 'fps=2,showinfo'
  ]);

  const dim = stderr.match(/\ss:(\d+)x(\d+)/);
  if (!dim) return { crop: null };
  const W = +dim[1], H = +dim[2];

  // 1) المنطقة بعد إزالة الحواف السودا
  let x = 0, y = 0, w = W, h = H;
  if (REMOVE_BORDERS) {
    const crops = [...stderr.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)];
    if (crops.length) {
      const last = crops[crops.length - 1];
      const cw = +last[1], ch = +last[2], cx = +last[3], cy = +last[4];
      const removes = (W - cw >= 8) || (H - ch >= 8);
      const sane = (cw * ch) / (W * H) >= 0.3;                 // مش بيشيل معظم الصورة
      if (removes && sane && cw >= 32 && ch >= 32) { w = cw; h = ch; x = cx; y = cy; }
    }
  }

  // 2) لو المستطيل أطول من النسبة المسموحة: نقص من النص (مش بنحوله لمربع)
  if (w >= h && w / h > MAX_RATIO) {
    const nw = Math.round(h * MAX_RATIO / 2) * 2;
    x += Math.floor((w - nw) / 2); w = nw;
  } else if (h > w && h / w > MAX_RATIO) {
    const nh = Math.round(w * MAX_RATIO / 2) * 2;
    y += Math.floor((h - nh) / 2); h = nh;
  }
  w -= w % 2; h -= h % 2;

  if (w === W && h === H) return { crop: null };
  return { crop: `crop=${w}:${h}:${x}:${y}` };
}

// الضلع الأطول = size، والتاني متناسب
const scaleExpr = (size) =>
  `scale=w='if(gte(iw,ih),${size},-2)':h='if(gte(iw,ih),-2,${size})':flags=lanczos`;

const vf = (size, crop) => [`fps=${FPS}`, crop, scaleExpr(size), 'format=yuv420p', 'setsar=1']
  .filter(Boolean).join(',');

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

/* ---------- التحويل ---------- */
async function encodeWebp(buffer, tier, sec, start, crop) {
  const args = [];
  if (start > 0) args.push('-ss', String(start));
  args.push(
    '-t', String(sec),
    '-vf', vf(tier.size, crop),
    '-c:v', 'libwebp',
    '-lossless', '0',
    '-compression_level', '6',
    '-q:v', String(tier.q),
    '-loop', '0',
    '-preset', 'picture',
    '-an'
  );
  const { data } = await runFfmpeg(buffer, 'mp4', 'webp', args);
  return data;
}

// المدة والفريمات ثابتين: الجودة والدقة هما اللي بيقلوا لحد ما الحجم ينزل
async function videoToWebp(buffer, clipSec, crop) {
  const target = clipSec > 0 ? Math.min(STICKER_MAX_SEC, Math.ceil(clipSec)) : STICKER_MAX_SEC;
  const probeSec = Math.min(PROBE_SEC, target);
  const probeStart = Math.max(0, Math.floor(target / 2 - probeSec / 2));

  const bps = [];
  for (const t of TIERS) {
    const probe = await encodeWebp(buffer, t, probeSec, probeStart, crop);
    bps.push(probe.length / probeSec);
  }

  let idx = bps.findIndex(b => b * target * SAFETY <= MAX_STICKER_BYTES);
  if (idx < 0) idx = TIERS.length - 1;

  let lastSize = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    const data = await encodeWebp(buffer, TIERS[idx], target, 0, crop);
    if (data.length <= MAX_STICKER_BYTES) return { data, sec: target, idx, target };
    lastSize = data.length;

    const corr = data.length / (bps[idx] * target);
    let next = -1;
    for (let i = idx + 1; i < TIERS.length; i++) {
      if (bps[i] * target * corr * 1.05 <= MAX_STICKER_BYTES) { next = i; break; }
    }
    if (next < 0) {
      if (idx === TIERS.length - 1) break;
      next = TIERS.length - 1;
    }
    idx = next;
  }

  // حل أخير: قصّر المدة بأقل قدر ممكن
  if (ALLOW_TRIM_LAST_RESORT && lastSize > 0) {
    const lastIdx = TIERS.length - 1;
    let sec = Math.floor(target * (MAX_STICKER_BYTES / lastSize) * 0.92);
    for (let i = 0; i < 2 && sec >= 1; i++) {
      const data = await encodeWebp(buffer, TIERS[lastIdx], sec, 0, crop);
      if (data.length <= MAX_STICKER_BYTES) return { data, sec, idx: lastIdx, target };
      sec = Math.floor(sec * (MAX_STICKER_BYTES / data.length) * 0.9);
    }
  }
  throw new Error('TOO_BIG');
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

async function buildSticker(videoBuffer, clipSec) {
  const target = clipSec > 0 ? Math.min(STICKER_MAX_SEC, Math.ceil(clipSec)) : STICKER_MAX_SEC;

  let plan = { crop: null };
  try {
    plan = await planCrop(videoBuffer, target);
  } catch (e) {
    console.error('[ستيكر_بصوت] فشل تحليل الحواف:', e.message);
  }

  const r = await videoToWebp(videoBuffer, clipSec, plan.crop);
  const img = new WebP.Image();
  await img.load(r.data);
  img.exif = buildExif('SAKAbot', 'SAKA');
  return { buffer: await img.save(null), sec: r.sec, target: r.target, idx: r.idx, cropped: !!plan.crop };
}

async function buildVoiceNote(sock, buffer, fallbackSec, maxSec) {
  const { data, stderr } = await runFfmpeg(buffer, 'mp4', 'ogg', [
    '-vn',
    '-map', '0:a:0',
    '-t', String(maxSec),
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

  audioMessage.seconds = Math.max(1, Math.min(maxSec, Math.round(measured || fallbackSec || 5)));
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
        return await reply(`🎬 ابعت فيديو والكابشن الأمر، أو ارد على فيديو بالأمر.\n⏱️ بياخد لحد ${STICKER_MAX_SEC} ثانية (${FPS} فريم)، بيشيل الحواف السودا، والستيكر مربع أو مستطيل (مش رفيع)، والجودة هي اللي بتتضحّى لو الفيديو تقيل.`);
      }

      await reply('⏳ جاري التحويل... (المقاطع الطويلة بتاخد وقت)');

      const original = await video.download();
      const sticker = await buildSticker(original, video.seconds);

      const audioMax = AUDIO_MATCHES_STICKER ? sticker.sec : AUDIO_SEC;
      let voice = null;
      try {
        voice = await buildVoiceNote(sock, original, video.seconds, audioMax);
      } catch (e) {
        if (e.message !== 'NO_AUDIO') console.error('[ستيكر_بصوت] مشكلة في الصوت:', e.message);
      }

      // الفيديو من غير صوت: ستيكر عادي
      if (!voice) {
        await sock.sendMessage(jid, { sticker: sticker.buffer }, { quoted: msg });
        return await reply('ℹ️ الفيديو ده من غير صوت، فبعتّه ستيكر عادي.');
      }

      // المحاولة الأساسية: ستيكر بصوت مدموج
      try {
        await sendAudioSticker(sock, jid, sticker.buffer, voice.audioMessage);
      } catch (e) {
        console.error('[ستيكر_بصوت] فشل الستيكر الصوتي، بديل:', e.message);
        await sock.sendMessage(jid, { sticker: sticker.buffer }, { quoted: msg });
        await sock.sendMessage(jid, { audio: voice.rawAudio, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
      }

      const notes = [];
      if (sticker.cropped) notes.push('🧹 تم تعديل الإطار (إزالة الحواف أو ضبط النسبة).');
      if (sticker.sec < sticker.target) {
        notes.push(`⚠️ الستيكر اتقصّ لـ ${sticker.sec} ثانية (من ${sticker.target}) لأن الفيديو معقّد حتى بأقل جودة. والصوت ${voice.audioMessage.seconds} ثانية.`);
      } else if (sticker.idx >= 3) {
        notes.push(`ℹ️ الجودة اتخفّضت (درجة ${sticker.idx + 1}/${TIERS.length}) عشان المدة كاملة والـ ${FPS} فريم يفضلوا.`);
      }
      if (notes.length) await reply(notes.join('\n'));
    } catch (err) {
      console.error('[ستيكر_بصوت] خطأ:', err);
      const msgText = String(err?.message || err);
      if (/TOO_BIG/.test(msgText)) {
        await reply('❌ الفيديو معقّد جداً ومش هينزل في حد الحجم حتى بأقل جودة، جرّب مقطع أبسط.');
      } else if (err?.killed || /timed? ?out|SIGTERM/i.test(msgText)) {
        await reply('❌ التحويل أخد وقت أطول من المسموح، جرّب مقطع أقصر.');
      } else if (/ENOENT/i.test(msgText)) {
        await reply('❌ ffmpeg مش متسطب على السيرفر.');
      } else {
        await reply('❌ حصل خطأ أثناء التحويل:\n' + msgText.slice(0, 200));
      }
    }
  }
};