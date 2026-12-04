const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');
const fsp = require('fs/promises');
const nodePath = require('path');
const nodeOs = require('os');
const WebP = require('node-webpmux');
const { downloadMediaMessage, normalizeMessageContent } = require('@whiskeysockets/baileys');

const execFileAsync = promisify(execFile);
const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
const MAX_SEC = 10;
const MAX_BYTES = 880 * 1024;

const ATTEMPTS = [
  { fps: 15, q: 45, size: 512 },
  { fps: 15, q: 32, size: 480 },
  { fps: 15, q: 24, size: 420 },
  { fps: 12, q: 20, size: 380 },
  { fps: 10, q: 16, size: 340 }
];

const fitFilter = (size) =>
  `scale=${size}:${size}:force_original_aspect_ratio=decrease,format=rgba,` +
  `pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000,setsar=1`;
const cropFilter = () =>
  `scale=512:512:force_original_aspect_ratio=increase,crop=512:512,format=rgba,setsar=1`;

function findMedia(sock, msg) {
  const fetchBuffer = (m) => downloadMediaMessage(m, 'buffer', {}, {
    logger: sock.logger,
    reuploadRequest: sock.updateMediaMessage
  });

  const content = normalizeMessageContent(msg.message);
  if (content?.imageMessage) return { type: 'image', download: () => fetchBuffer(msg) };
  if (content?.videoMessage) return { type: 'video', download: () => fetchBuffer(msg) };

  const ctx = content?.extendedTextMessage?.contextInfo;
  const quoted = ctx?.quotedMessage ? normalizeMessageContent(ctx.quotedMessage) : null;
  const key = ctx ? { remoteJid: msg.key.remoteJid, id: ctx.stanzaId, participant: ctx.participant } : null;
  if (quoted?.imageMessage) return { type: 'image', download: () => fetchBuffer({ key, message: ctx.quotedMessage }) };
  if (quoted?.videoMessage) return { type: 'video', download: () => fetchBuffer({ key, message: ctx.quotedMessage }) };
  return null;
}

async function runFfmpeg(inputBuffer, inExt, args) {
  const tag = crypto.randomBytes(6).toString('hex');
  const src = nodePath.join(nodeOs.tmpdir(), `st_${tag}.${inExt}`);
  const dst = nodePath.join(nodeOs.tmpdir(), `st_${tag}_out.webp`);
  try {
    await fsp.writeFile(src, inputBuffer);
    await execFileAsync(FFMPEG, ['-y', '-i', src, ...args, dst], { maxBuffer: 32 * 1024 * 1024 });
    return await fsp.readFile(dst);
  } finally {
    await fsp.unlink(src).catch(() => {});
    await fsp.unlink(dst).catch(() => {});
  }
}

async function imageToWebp(buffer, crop) {
  for (const q of [75, 55, 40]) {
    const data = await runFfmpeg(buffer, 'jpg', [
      '-vf', crop ? cropFilter() : fitFilter(512),
      '-frames:v', '1',
      '-c:v', 'libwebp', '-lossless', '0', '-q:v', String(q), '-preset', 'picture'
    ]);
    if (data.length <= MAX_BYTES) return data;
  }
  throw new Error('TOO_BIG');
}

async function videoToWebp(buffer, crop) {
  for (const a of ATTEMPTS) {
    const vf = `fps=${a.fps},${crop ? cropFilter() : fitFilter(a.size)}`;
    const data = await runFfmpeg(buffer, 'mp4', [
      '-t', String(MAX_SEC), '-vf', vf,
      '-c:v', 'libwebp', '-lossless', '0', '-compression_level', '6',
      '-q:v', String(a.q), '-loop', '0', '-preset', 'picture', '-an'
    ]);
    if (data.length <= MAX_BYTES) return data;
  }
  throw new Error('TOO_BIG');
}

function buildExif(pack, author) {
  const meta = {
    'sticker-pack-id': `saka.${crypto.randomBytes(4).toString('hex')}`,
    'sticker-pack-name': pack,
    'sticker-pack-publisher': author,
    emojis: ['✨']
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

module.exports = {
  command: 'ستيكر',
  description: 'حوّل صورة أو فيديو لستيكر (ابعتها بالأمر أو ارد عليها، وأضف "قص" للقص المربع)',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const reply = (text) => sock.sendMessage(jid, { text }, { quoted: msg });
    const list = (msg.args || args || []).map(String);
    const crop = list.some(a => a.includes('قص'));

    try {
      const media = findMedia(sock, msg);
      if (!media) {
        return await reply('🖼️ ابعت صورة أو فيديو والكابشن الأمر، أو ارد على صورة/فيديو بـ .ستيكر\n✂️ أضف كلمة "قص" لو عايزها تتقص مربعة.');
      }

      const original = await media.download();
      const webp = media.type === 'image'
        ? await imageToWebp(original, crop)
        : await videoToWebp(original, crop);

      const img = new WebP.Image();
      await img.load(webp);
      img.exif = buildExif('SAKAbot', 'SAKA');
      const out = await img.save(null);

      await sock.sendMessage(jid, { sticker: out }, { quoted: msg });
    } catch (err) {
      console.error('[ستيكر] خطأ:', err);
      const t = String(err?.message || err);
      if (/TOO_BIG/.test(t)) await reply('❌ الملف تقيل أو معقّد، جرّب أبسط.');
      else if (/ENOENT/i.test(t)) await reply('❌ ffmpeg مش متسطب على السيرفر.');
      else await reply('❌ حصل خطأ أثناء التحويل.');
    }
  }
};