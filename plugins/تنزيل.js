const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

// 🔹 لو مكتبة ناقصة، البوت مايقفش
let axios = null;
let cheerio = null;
try { axios = require('axios'); } catch (e) { console.error('❌ تنزيل: axios مش متثبت'); }
try { cheerio = require('cheerio'); } catch (e) { console.error('❌ تنزيل: cheerio مش متثبت'); }

/* ================= الإعدادات ================= */
const MAX_IMAGES = 10;
const MAX_VIDEOS = 5;
const DEFAULT_COUNT = 3;
const MAX_CANDIDATES = 15;                    // أقصى عدد Pins نجرّبها في بحث الفيديو
const MAX_VIDEO_BYTES = 60 * 1024 * 1024;
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const SEARCH_BUDGET_MS = 120000;              // أقصى وقت لبحث الفيديو
const BIN_DIR = process.env.YTDLP_DIR || path.join(os.tmpdir(), 'ytdlp-bin');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const HEADERS = { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' };

const PIN_RE = /https?:\/\/(?:[\w-]+\.)?(?:pinterest\.[a-z.]+|pin\.it)\/[^\s"'<>\\]+/i;
const VIDEO_WORDS = ['فيديو', 'فيديوهات', 'ڤيديو', 'video', 'videos'];

/* ================= التصميم (SAKA BOT) ================= */
const LINE = '⛩️━━━━━━━━━━━━━━━⛩️';
const HEAD = (sub) => `${LINE}\n🕸  *𝑺𝑨𝑲𝑨 𝑩𝑶𝑻*  🕸\n${sub}\n${LINE}`;
const FOOT = '🕸 *𝑺𝑨𝑲𝑨 𝑩𝑶𝑻* — ظِلٌّ لَا يَنَامُ';
const SEP = '┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈';
const DOT = '❯';
const TITLE = '❖';
const POEM = '❝ مَا شِئْتَ مِنْ صُوَرٍ وَمَقَاطِعَ نَادِرَةٍ ❞\n❝ يَجِيئُكَ بِهَا ظِلُّ سَاكَا مِنْ بِنْتَرِسْتَ ❞';
const IMAGE_POEM = '❝ صُوَرٌ تَسْكُنُ ٱلْعَيْنَ قَبْلَ ٱلْيَدِ ❞\n❝ يَأْتِيهَا ٱلظِّلُّ مِنْ حَيْثُ لَا تَظُنُّ ❞';
const VIDEO_POEM = '❝ مَشَاهِدُ تَجْرِي وَلَا تَتَكَلَّمُ ❞\n❝ وَسَاكَا يَحْفَظُ مَا مَرَّ فَلَا يُنْسَىٰ ❞';
const wrap = (title, body) => `${HEAD(title)}\n\n${body}\n\n${FOOT}`;

const norm = s => String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
const shuffle = arr => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ================= أدوات الشبكة ================= */
async function getHtml(url) {
  const r = await axios.get(url, {
    headers: HEADERS, timeout: 20000, maxRedirects: 5,
    responseType: 'text', transformResponse: x => x
  });
  return { html: String(r.data || ''), finalUrl: r.request?.res?.responseUrl || url };
}

async function getBuffer(url, max) {
  const r = await axios.get(url, {
    responseType: 'arraybuffer', timeout: 90000, maxContentLength: max, maxBodyLength: max,
    headers: { 'User-Agent': UA, Referer: 'https://www.pinterest.com/' }
  });
  return Buffer.from(r.data);
}

/* ================= قراءة صفحة الـ Pin ================= */
function findVideoUrl(html) {
  const text = html.replace(/\\u002F/g, '/').replace(/\\\//g, '/');
  const all = text.match(/https?:\/\/v\d*\.pinimg\.com\/videos\/[^"'\\\s<>]+?\.mp4/gi) || [];
  if (!all.length) return null;
  return all.find(u => /720p|1080p|expMp4/i.test(u)) || all[0];
}

function findVideoUrls(html) {
  const text = html.replace(/\\u002F/g, '/').replace(/\\\//g, '/');
  return [...new Set(text.match(/https?:\/\/v\d*\.pinimg\.com\/videos\/[^"'\\\s<>]+?\.mp4/gi) || [])];
}

// لو فيديو معيّن كبير على واتساب، نجيب نسخة أصغر من نفس الصفحة
async function smallerVideo(pinUrl, maxBytes) {
  try {
    const { html } = await getHtml(pinUrl);
    const urls = findVideoUrls(html);
    for (const u of urls) {
      try {
        const b = await getBuffer(u, Math.max(512 * 1024, maxBytes - 1));
        if (b.length > 5000 && b.length < maxBytes) return b;
      } catch (e) { /* كبير، جرّب اللي بعده */ }
    }
  } catch (e) {
    console.error('[تنزيل] تعذّر جلب نسخة أصغر:', e.message);
  }
  return null;
}

function findImageUrl(html) {
  const m = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)
         || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
  return m ? m[1].replace(/&amp;/g, '&') : null;
}

const toOriginal = u => u.replace(/(i\.pinimg\.com)\/\d+x(?:\d+)?\//, '$1/originals/');

/* ================= yt-dlp (احتياطي للروابط المباشرة) ================= */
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

async function ytDlpVideo(url) {
  const bin = await getYtDlp();
  const prefix = `pin_${crypto.randomBytes(5).toString('hex')}`;
  const tpl = path.join(os.tmpdir(), `${prefix}.%(ext)s`);
  try {
    await execFileAsync(bin, ['-f', 'best[ext=mp4]/best', '--no-playlist', '--no-warnings', '--max-filesize', '60M', '-o', tpl, url],
      { timeout: 180000, maxBuffer: 16 * 1024 * 1024 });
  } catch (e) {
    throw new Error('YTDLP_FAIL:' + String(e.stderr || e.message || '').slice(-200));
  }
  const files = (await fsp.readdir(os.tmpdir())).filter(f => f.startsWith(prefix));
  if (!files.length) throw new Error('YTDLP_NO_FILE');
  const file = path.join(os.tmpdir(), files[0]);
  try { return await fsp.readFile(file); } finally { await fsp.unlink(file).catch(() => {}); }
}

/* ================= تحميل Pin من رابطه (فيديو أو صورة) ================= */
async function resolvePin(pinUrl, { videoOnly = false, allowYtDlp = false } = {}) {
  let html = '';
  let finalUrl = pinUrl;
  try {
    ({ html, finalUrl } = await getHtml(pinUrl));
  } catch (e) {
    console.error('[تنزيل] فشل فتح صفحة الـ Pin:', e.message);
  }
  const link = finalUrl || pinUrl;

  const v = html && findVideoUrl(html);
  if (v) {
    try {
      const buffer = await getBuffer(v, MAX_VIDEO_BYTES);
      if (buffer.length > 5000) return { type: 'video', buffer, link };
    } catch (e) { console.error('[تنزيل] فشل تحميل الفيديو:', e.message); }
  }

  if (allowYtDlp) {
    try {
      const buffer = await ytDlpVideo(finalUrl || pinUrl);
      if (buffer.length > 5000) return { type: 'video', buffer, link };
    } catch (e) { console.error('[تنزيل] yt-dlp:', e.message); }
  }

  if (!videoOnly) {
    const img = html && findImageUrl(html);
    if (img) {
      for (const u of [toOriginal(img), img]) {
        try {
          const buffer = await getBuffer(u, MAX_IMAGE_BYTES);
          if (buffer.length > 1000) return { type: 'image', buffer, link };
        } catch (e) { /* جرّب اللي بعده */ }
      }
    }
  }
  return null;
}

/* ================= البحث عن Pins فيديو (عن طريق Bing) ================= */
const decodeBing = b64 => {
  try { return Buffer.from(b64.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'); } catch (e) { return null; }
};
const pinId = u => { const m = String(u || '').match(/pinterest\.[a-z.]+\/pin\/(\d+)/i); return m ? m[1] : null; };

async function searchPins(query) {
  const q = `site:pinterest.com/pin ${query} video`;
  const ids = new Set();
  for (const first of [1, 31]) {
    try {
      const { html } = await getHtml(`https://www.bing.com/search?q=${encodeURIComponent(q)}&count=30&first=${first}&setlang=en`);
      for (const m of html.matchAll(/[?&;]u=a1([A-Za-z0-9_-]+)/g)) {
        const id = pinId(decodeBing(m[1]));
        if (id) ids.add(id);
      }
      for (const m of html.matchAll(/https?:\/\/(?:[\w-]+\.)?pinterest\.[a-z.]+\/pin\/(\d+)/gi)) ids.add(m[1]);
    } catch (e) {
      console.error('[تنزيل] فشل بحث Bing:', e.message);
    }
    if (ids.size >= MAX_CANDIDATES * 2) break;
  }
  return shuffle([...ids]).map(id => `https://www.pinterest.com/pin/${id}/`);
}

/* ================= البحث عن صور (Bing Images) ================= */
async function searchImages(query) {
  const extras = ['aesthetic', '2024', 'hd', 'portrait', 'fanart', 'inspo', 'wallpaper'];
  const word = extras[Math.floor(Math.random() * extras.length)];
  const url = `https://www.bing.com/images/search?q=${encodeURIComponent(`${query} ${word} site:pinterest.com`)}&tsc=ImageBasicHover&form=IRFLTR&random=${Date.now()}`;
  const { data } = await axios.get(url, { headers: HEADERS, timeout: 20000 });
  const $ = cheerio.load(data);
  const items = [];
  const seen = new Set();
  $('a.iusc').each((i, el) => {
    try {
      const j = JSON.parse($(el).attr('m'));
      if (j.murl && !seen.has(j.murl)) { seen.add(j.murl); items.push({ img: j.murl, page: j.purl || '' }); }
    } catch (e) {}
  });
  return items;
}

/* ================= الأمر ================= */
module.exports = {
  command: ['تنزيل'],
  description: 'تنزيل صور وفيديوهات من بنترست (بحث أو رابط).',
  usage: 'تنزيل <كلمة> [عدد] | تنزيل فيديو <كلمة> [عدد] | تنزيل <رابط بنترست>',
  category: 'media',

  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const reply = (text) => sock.sendMessage(jid, { text }, { quoted: msg });
    const react = (emoji) => sock.sendMessage(jid, { react: { text: emoji, key: msg.key } }).catch(() => {});

    // 🔹 لو المكتبات ناقصة
    if (!axios || !cheerio) {
      return reply(wrap('❌ *نَاقِصُ مَكْتَبَات*', `❯ ${!axios ? 'axios ' : ''}${!cheerio ? 'cheerio' : ''}\n\nٱكْتُبْ فِي ٱلسِّيرْفَر:  npm i axios cheerio`));
    }

    const list = (msg.args || args || []).map(String).filter(Boolean);
    const typed = list.join(' ');

    // الرابط: من الأمر أو من الرسالة اللي بترد عليها
    const ctx = msg.message?.extendedTextMessage?.contextInfo;
    const q = ctx?.quotedMessage;
    const quotedText = q?.conversation || q?.extendedTextMessage?.text || q?.imageMessage?.caption || q?.videoMessage?.caption || '';
    const linkHit = typed.match(PIN_RE) || quotedText.match(PIN_RE);

    if (!linkHit && !list.length) {
      return reply(`${HEAD('📌 *تنزيل من بنترست*')}\n\n${POEM}\n\n${SEP}\n\n` +
        `*${TITLE} الاستخدام*\n\n` +
        `🖼️ صور ${DOT} .تنزيل قطط 5\n` +
        `🎬 فيديوهات ${DOT} .تنزيل فيديو انمي 3\n` +
        `🔗 من رابط ${DOT} .تنزيل https://pin.it/xxxx\n\n` +
        `💡 أو اعمل رد على رسالة فيها الرابط واكتب .تنزيل\n\n${FOOT}`);
    }

    try {
      /* ---------- وضع الرابط ---------- */
      if (linkHit) {
        await react('⏳');
        const r = await resolvePin(linkHit[0], { allowYtDlp: true });
        if (!r) {
          await react('❌');
          return reply(wrap('❌ *ٱلرَّابِطُ لَمْ يُفْتَحْ*', '❯ مَا فِيهِ فِيدْيُو وَلَا صُورَة\n❯ تَأَكَّدْ أَنَّهُ Pin عَامّ'));
        }
        const caption = `${LINE}\n${r.type === 'video' ? '🎬 *Pinterest*' : '📸 *Pinterest*'}\n🔗 ${r.link}\n${FOOT}`;

        if (r.type === 'video') {
          try {
            await sock.sendMessage(jid, { video: r.buffer, mimetype: 'video/mp4', caption }, { quoted: msg });
            return react('✅');
          } catch (e) {
            console.error('[تنزيل] فشل إرسال الفيديو بالجودة الأصلية:', e.message);
            // نجرب نسخة أصغر من نفس الصفحة بدل ما الطلب يضيع
            const smaller = await smallerVideo(r.link, 16 * 1024 * 1024);
            if (smaller) {
              await sock.sendMessage(jid, { video: smaller, mimetype: 'video/mp4', caption }, { quoted: msg });
              return react('✅');
            }
            await react('❌');
            return reply(wrap('❌ *ٱلْفِيدْيُو كَبِير*', '❯ وَاتْسَابُ رَفَضَ ٱلْحَجْمَ\n❯ جَرِّبْ رَابِطًا آخَرَ أَوْ جَوْدَةً أَقَلّ'));
          }
        }

        await sock.sendMessage(jid, { image: r.buffer, caption }, { quoted: msg });
        return react('✅');
      }

      /* ---------- تحليل الكلمة والعدد ---------- */
      let words = [...list];
      const isVideo = VIDEO_WORDS.includes(norm(words[0]));
      if (isVideo) words.shift();

      let count = DEFAULT_COUNT;
      const last = words[words.length - 1];
      if (words.length > 1 && /^\d+$/.test(last)) { count = parseInt(last, 10); words.pop(); }
      else if (words.length === 1 && /^\d+$/.test(last)) {
        return reply(wrap('❌ *نَاقِصُ ٱلْكَلِمَة*', '❯ ٱكْتُبِ ٱلْكَلِمَةَ أَوَّلًا\n❯ مِثَال: .تنزيل قطط 5'));
      }
      const query = words.join(' ').trim();
      if (!query) return reply(wrap('❌ *نَاقِصُ ٱلْكَلِمَة*', '❯ ٱكْتُبِ ٱلْكَلِمَةَ بَعْدَ ٱلْأَمْر\n❯ مِثَال: .تنزيل فيديو انمي 3'));
      count = Math.max(1, Math.min(count, isVideo ? MAX_VIDEOS : MAX_IMAGES));

      /* ---------- بحث الفيديو ---------- */
      if (isVideo) {
        await react('🎬');
        await reply(`${HEAD('🎬 *تنزيل فيديوهات*')}\n\n${VIDEO_POEM}\n\n${SEP}\n\n*⌁ البحث* ${DOT} ${query}\n*⌁ العدد* ${DOT} ${count}\n\n⏳ جاري البحث، ممكن ياخد دقيقة...\n\n${FOOT}`);

        const candidates = await searchPins(query);
        if (!candidates.length) {
          await react('❌');
          return reply(wrap('❌ *لَا نَتِيجَة*', '❯ ٱلظِّلُّ بَحَثَ وَلَمْ يَجِدْ\n❯ جَرِّبْ كَلِمَةً أُخْرَىٰ، ٱلْإِنْجِلِيزِيُّ بِيْدِّي نَتَائِجَ أَكْتَر'));
        }

        const started = Date.now();
        let sent = 0;
        let tried = 0;
        for (const pin of candidates) {
          if (sent >= count || tried >= MAX_CANDIDATES || Date.now() - started > SEARCH_BUDGET_MS) break;
          tried++;
          const r = await resolvePin(pin, { videoOnly: true });
          if (!r) continue;
          try {
            await sock.sendMessage(jid, {
              video: r.buffer, mimetype: 'video/mp4',
              caption: `${LINE}\n🎬 *فيديو ${sent + 1}/${count}* ${DOT} "${query}"\n🔗 ${pin}\n${FOOT}`
            }, { quoted: msg });
            sent++;
          } catch (e) {
            console.error('[تنزيل] فشل إرسال فيديو:', e.message);
          }
        }

        if (!sent) {
          await react('❌');
          return reply(wrap('❌ *لَا فِيدْيُو*', `❯ جَرَّبْتُ ${tried} نَتِيجَة\n❯ جَرِّبْ كَلِمَةً أُخْرَىٰ أَوْ رَابِطًا مُبَاشِرًا`));
        }
        if (sent < count) await reply(wrap('ℹ️ *نَتِيجَةٌ نَاقِصَة*', `❯ ٱلْمَوْجُود: ${sent} مِنْ ${count}\n❯ جَرَّبْتُ ${tried} نَتِيجَة`));
        return react('✅');
      }

      /* ---------- بحث الصور ---------- */
      await react('📺');
      await reply(`${HEAD('🖼️ *تنزيل صور*')}\n\n${IMAGE_POEM}\n\n${SEP}\n\n*⌁ البحث* ${DOT} ${query}\n*⌁ العدد* ${DOT} ${count}\n\n⏳ جاري التنزيل...\n\n${FOOT}`);

      const items = await searchImages(query);
      if (!items.length) {
        await react('❌');
        return reply(wrap('❌ *لَا صُوَر*', '❯ ٱلظِّلُّ بَحَثَ وَلَمْ يَجِدْ\n❯ جَرِّبْ كَلِمَةً أُخْرَىٰ'));
      }

      let sent = 0;
      for (const it of items) {
        if (sent >= count || sent + 10 < items.indexOf(it)) break;
        try {
          const buffer = await getBuffer(it.img, MAX_IMAGE_BYTES);
          if (buffer.length < 1000) continue;
          await sock.sendMessage(jid, {
            image: buffer,
            caption: `${LINE}\n📸 *صورة ${sent + 1}/${count}* ${DOT} "${query}"\n🔗 ${it.page || it.img}\n${FOOT}`
          }, { quoted: msg });
          sent++;
        } catch (e) {
          console.error('[تنزيل] خطأ في صورة:', e.message);
        }
      }

      if (!sent) {
        await react('❌');
        return reply(wrap('❌ *تَعَذَّرَ ٱلتَّنْزِيل*', '❯ وَجَدْتُ نَتَائِج\n❯ لٰكِنْ لَمْ أَسْتَطِعْ تَنْزِيلَ صُورَة'));
      }
      return react('✅');

    } catch (err) {
      console.error('[تنزيل] خطأ:', err);
      await react('❌');
      return reply(wrap('❌ *خَطَأٌ فِي ٱلتَّنْزِيل*', '❯ حَدَثَ خَطَأٌ أَثْنَاءَ ٱلتَّنْفِيذ\n❯ جَرِّبْ مَرَّةً أُخْرَىٰ'));
    }
  }
};
