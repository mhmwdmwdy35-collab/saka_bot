const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');
const axios = require('axios');
const yts = require('yt-search');

const execFileAsync = promisify(execFile);
const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
const MAX_SECONDS = 10 * 60;                  // أطول أغنية: 10 دقايق
const BIN_DIR = process.env.YTDLP_DIR || path.join(os.tmpdir(), 'ytdlp-bin');

async function canRun(cmd) {
  try { await execFileAsync(cmd, ['--version'], { timeout: 20000 }); return true; } catch (e) { return false; }
}

let ytdlpPath = null;
async function getYtDlp() {
  if (ytdlpPath) return ytdlpPath;

  if (process.env.YTDLP_PATH && await canRun(process.env.YTDLP_PATH)) return (ytdlpPath = process.env.YTDLP_PATH);
  if (await canRun('yt-dlp')) return (ytdlpPath = 'yt-dlp');

  // على لينكس (Railway): نزّل نسخة مستقلة أول مرة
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

async function download(url) {
  const bin = await getYtDlp();
  const tag = crypto.randomBytes(5).toString('hex');
  const prefix = `song_${tag}`;
  const tpl = path.join(os.tmpdir(), `${prefix}.%(ext)s`);

  try {
    await execFileAsync(bin, [
      '-f', 'bestaudio[ext=m4a]/bestaudio',
      '--no-playlist', '--no-warnings',
      '--max-filesize', '25M',
      '-o', tpl, url
    ], { timeout: 240000, maxBuffer: 16 * 1024 * 1024 });
  } catch (e) {
    const out = String(e.stderr || e.message || '');
    if (/sign in|confirm you.?re not a bot|not a bot/i.test(out)) throw new Error('YT_BLOCK');
    if (/larger than|max-filesize/i.test(out)) throw new Error('TOO_LARGE');
    throw new Error('DL_FAIL:' + out.slice(-300));
  }

  const files = (await fsp.readdir(os.tmpdir())).filter(f => f.startsWith(prefix));
  if (!files.length) throw new Error('NO_FILE');
  let file = path.join(os.tmpdir(), files[0]);
  let ext = path.extname(file).slice(1).toLowerCase();

  // لو الصيغة مش مدعومة في واتساب نحوّلها لـ mp3
  if (!['m4a', 'mp3', 'aac', 'ogg', 'opus'].includes(ext)) {
    const mp3 = file + '.mp3';
    await execFileAsync(FFMPEG, ['-y', '-i', file, '-vn', '-c:a', 'libmp3lame', '-b:a', '128k', mp3], { maxBuffer: 16 * 1024 * 1024 });
    await fsp.unlink(file).catch(() => {});
    file = mp3; ext = 'mp3';
  }
  return { file, ext };
}

const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

module.exports = {
  command: 'اغنية',
  description: 'ابحث عن أغنية وحمّلها (.اغنية اسم الأغنية)',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const reply = (text) => sock.sendMessage(jid, { text }, { quoted: msg });
    const query = (msg.args || args || []).join(' ').trim();

    if (!query) return reply('🎵 اكتب اسم الأغنية بعد الأمر.\nمثال: .اغنية خليك معايا');

    let filePath = null;
    try {
      await sock.sendMessage(jid, { react: { text: '🔎', key: msg.key } }).catch(() => {});

      const res = await yts(query);
      const video = (res.videos || []).find(v => v.seconds > 0 && v.seconds <= MAX_SECONDS);
      if (!video) return reply('❌ ملقيتش نتايج مناسبة.');

      const caption =
        `🎵 *${video.title}*\n` +
        `👤 ${video.author?.name || '—'}\n` +
        `⏱️ ${fmt(video.seconds)}\n\n⏳ جاري التحميل...`;
      try {
        await sock.sendMessage(jid, { image: { url: video.thumbnail }, caption }, { quoted: msg });
      } catch (e) {
        await reply(caption);
      }

      const { file, ext } = await download(video.url);
      filePath = file;
      const buffer = await fsp.readFile(file);

      await sock.sendMessage(jid, {
        audio: buffer,
        mimetype: ext === 'mp3' ? 'audio/mpeg' : (ext === 'ogg' || ext === 'opus') ? 'audio/ogg; codecs=opus' : 'audio/mp4',
        fileName: `${video.title}.${ext}`
      }, { quoted: msg });
    } catch (err) {
      console.error('[اغنية] خطأ:', err);
      const t = String(err?.message || err);
      if (/YT_BLOCK/.test(t)) await reply('❌ يوتيوب رافض الطلب من السيرفر ده حالياً.');
      else if (/NO_YTDLP/.test(t)) await reply('❌ أداة التحميل (yt-dlp) مش متوفرة على السيرفر.');
      else if (/TOO_LARGE/.test(t)) await reply('❌ الأغنية حجمها كبير.');
      else await reply('❌ فشل تحميل الأغنية.');
    } finally {
      if (filePath) await fsp.unlink(filePath).catch(() => {});
    }
  }
};