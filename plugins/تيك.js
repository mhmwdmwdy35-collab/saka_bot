const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');
const axios = require('axios');

const execFileAsync = promisify(execFile);
const MAX_BYTES = 60 * 1024 * 1024;                       // أكبر فيديو يتبعت (60 ميجا)
const BIN_DIR = process.env.YTDLP_DIR || path.join(os.tmpdir(), 'ytdlp-bin');   // نفس فولدر أمر اغنية
const UA = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36';

const TT_RE = /https?:\/\/(?:[\w-]+\.)?(?:tiktok\.com|tiktokv\.com)\/[^\s]+/i;

/* ---------- استخراج الرابط (من الأمر أو من الرسالة اللي بترد عليها) ---------- */
function extractUrl(m, args) {
  const typed = (m.args || args || []).join(' ');
  let hit = typed.match(TT_RE);
  if (hit) return hit[0];

  const ctx = m.message?.extendedTextMessage?.contextInfo;
  const q = ctx?.quotedMessage;
  const quotedText = q?.conversation || q?.extendedTextMessage?.text || q?.imageMessage?.caption || q?.videoMessage?.caption || '';
  hit = quotedText.match(TT_RE);
  return hit ? hit[0] : null;
}

/* ---------- الطريقة 1: خدمة tikwm ---------- */
async function viaApi(url) {
  const res = await axios.get('https://www.tikwm.com/api/', {
    params: { url, hd: 1 },
    timeout: 25000,
    headers: { 'User-Agent': UA }
  });
  const d = res.data;
  if (!d || d.code !== 0 || !d.data) throw new Error('API_BAD:' + (d && d.msg ? d.msg : 'no data'));

  const info = d.data;
  const abs = u => (u && u.startsWith('/')) ? 'https://www.tikwm.com' + u : u;

  const meta = {
    title: info.title || '',
    author: info.author?.nickname || info.author?.unique_id || '',
    likes: info.digg_count, plays: info.play_count, duration: info.duration
  };

  const videoUrl = abs(info.hdplay || info.play);
  if (videoUrl) {
    const r = await axios.get(videoUrl, {
      responseType: 'arraybuffer', timeout: 90000, maxContentLength: MAX_BYTES, maxBodyLength: MAX_BYTES,
      headers: { 'User-Agent': UA, Referer: 'https://www.tiktok.com/' }
    });
    const buf = Buffer.from(r.data);
    if (buf.length < 1000) throw new Error('API_EMPTY');
    return { type: 'video', buffer: buf, meta };
  }

  if (Array.isArray(info.images) && info.images.length) {
    return { type: 'images', urls: info.images.slice(0, 8).map(abs), meta };
  }
  throw new Error('API_NO_MEDIA');
}

/* ---------- الطريقة 2: yt-dlp ---------- */
async function canRun(cmd) {
  try { await execFileAsync(cmd, ['--version'], { timeout: 20000 }); return true; } catch (e) { return false; }
}

let ytdlpPath = null;
async function getYtDlp() {
  if (ytdlpPath) return ytdlpPath;
  if (process.env.YTDLP_PATH && await canRun(process.env.YTDLP_PATH)) return (ytdlpPath = process.env.YTDLP_PATH);
  if (await canRun('yt-dlp')) return (ytdlpPath = 'yt-dlp');

  if (process.platform === 'linux') {
    const asset = process.arch === 'arm64' ? 'yt-dlp_linux_aarch64' : 'yt-dlp_linux';
    const target = path.join(BIN_DIR, asset);
    await fsp.mkdir(BIN_DIR, { recursive: true });
    if (!fs.existsSync(target)) {
      const res = await axios.get(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${asset}`, {
        responseType: 'arraybuffer', maxRedirects: 5, timeout: 120000
      });
      await fsp.writeFile(target, Buffer.from(res.data));
      await fsp.chmod(target, 0o755);
    }
    if (await canRun(target)) return (ytdlpPath = target);
  }
  throw new Error('NO_YTDLP');
}

async function viaYtDlp(url) {
  const bin = await getYtDlp();
  const tag = crypto.randomBytes(5).toString('hex');
  const prefix = `tt_${tag}`;
  const tpl = path.join(os.tmpdir(), `${prefix}.%(ext)s`);
  try {
    await execFileAsync(bin, [
      '-f', 'best[ext=mp4]/best',
      '--no-playlist', '--no-warnings',
      '--max-filesize', '60M',
      '-o', tpl, url
    ], { timeout: 180000, maxBuffer: 16 * 1024 * 1024 });
  } catch (e) {
    throw new Error('YTDLP_FAIL:' + String(e.stderr || e.message || '').slice(-200));
  }
  const files = (await fsp.readdir(os.tmpdir())).filter(f => f.startsWith(prefix));
  if (!files.length) throw new Error('YTDLP_NO_FILE');
  const file = path.join(os.tmpdir(), files[0]);
  try {
    return { type: 'video', buffer: await fsp.readFile(file), meta: {} };
  } finally {
    await fsp.unlink(file).catch(() => {});
  }
}

/* ---------- الأمر ---------- */
function captionOf(meta) {
  const lines = ['🎵 *TikTok*'];
  if (meta.author) lines.push(`👤 ${meta.author}`);
  if (meta.title) lines.push(`📝 ${String(meta.title).slice(0, 150)}`);
  if (meta.likes != null) lines.push(`❤️ ${meta.likes}`);
  return lines.join('\n');
}

module.exports = {
  command: 'تيك',
  description: 'تحميل فيديو تيك توك (.تيك الرابط)',

  async execute(sock, m, args) {
    const jid = m.key.remoteJid;
    const reply = (text) => sock.sendMessage(jid, { text }, { quoted: m });

    const url = extractUrl(m, args);
    if (!url) {
      return reply('🎵 ابعت رابط تيك توك بعد الأمر.\nمثال: .تيك https://vm.tiktok.com/xxxx\n(أو ارد على رسالة فيها الرابط بـ .تيك)');
    }

    await sock.sendMessage(jid, { react: { text: '⏳', key: m.key } }).catch(() => {});

    let result = null;
    const errors = [];
    try {
      result = await viaApi(url);
    } catch (e) {
      errors.push('api: ' + e.message);
      console.error('[تيك] فشلت الطريقة 1:', e.message);
    }
    if (!result) {
      try {
        result = await viaYtDlp(url);
      } catch (e) {
        errors.push('ytdlp: ' + e.message);
        console.error('[تيك] فشلت الطريقة 2:', e.message);
      }
    }

    if (!result) {
      await sock.sendMessage(jid, { react: { text: '❌', key: m.key } }).catch(() => {});
      const blocked = errors.some(x => /403|429|blocked|HTTP Error|Unable to extract/i.test(x));
      return reply(blocked
        ? '❌ تيك توك رافض الطلب من السيرفر ده حالياً. جرّب رابط تاني أو حاول بعد شوية.'
        : '❌ فشل تحميل الفيديو. اتأكد إن الرابط صحيح وإن الفيديو عام (مش خاص).');
    }

    try {
      if (result.type === 'video') {
        if (result.buffer.length > MAX_BYTES) return reply('❌ الفيديو كبير جداً.');
        await sock.sendMessage(jid, { video: result.buffer, mimetype: 'video/mp4', caption: captionOf(result.meta) }, { quoted: m });
      } else {
        for (const [i, u] of result.urls.entries()) {
          await sock.sendMessage(jid, { image: { url: u }, caption: i === 0 ? captionOf(result.meta) : '' }, i === 0 ? { quoted: m } : undefined);
        }
      }
      await sock.sendMessage(jid, { react: { text: '✅', key: m.key } }).catch(() => {});
    } catch (e) {
      console.error('[تيك] فشل الإرسال:', e.message);
      await reply('❌ اتحمّل الفيديو بس فشل إرساله.');
    }
  }
};