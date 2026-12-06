const fs = require('fs');
const path = require('path');
const config = require('../config');
const { sendButtons } = require('../utils/buttons');

const P = config.prefix || '.';
const ROOT = path.join(__dirname, '..');

// فيديو القايمة الرئيسية
const VIDEO_PATH = path.join(ROOT, 'sakamoto.mp4');
// صورة صفحات الأقسام (أول اسم موجود هيتستخدم)
const IMAGE_NAMES = ['sharh.jpg', 'sharh.jpeg', 'sharh.png', 'sakamoto.jpg', 'sakamoto.jpeg', 'sakamoto.png'];

const PAGE_SIZE = 10;

// ===== الشعر في القايمة الرئيسية (غيّر فيه براحتك، ويفضل ما يزيدش عن حوالي 600 حرف) =====
const POEM =
`⛩️━━━━━━━━━━━━━━━⛩️
🕸  𝑺𝑨𝑲𝑨𝑴𝑶𝑻𝑶  🕸
⛩️━━━━━━━━━━━━━━━⛩️

❝ مَنِ ٱلَّذِي أَزْعَجَنِي مِنْ ثَبَاتِي؟ ❞

فِي ٱلصَّمْتِ تُولَدُ ٱلْأَسَاطِيرُ
وَفِي ٱلظِّلِّ تُصْنَعُ ٱلْهَيْبَةُ
لَا صَوْتَ يَعْلُو عَلَى سَاكَامُوتُو
وَلَا يَدَ تَصِلُ إِلَى مَنْ لَا يُرَى

يَمْشِي ٱلْخَوْفُ أَمَامَهُ حَافِيًا
وَيَنْحَنِي ٱلْمَدَى إِذَا مَرَّ
ضَرْبَةٌ وَاحِدَةٌ.. ثُمَّ يَعُمُّ ٱلسُّكُونُ`;

// ===== الأقسام =====
const CATEGORIES = {
  'عامة':   '⚡ الأوامر العامة',
  'ادارة':  '🛡️ الإدارة والنخبة',
  'العاب':  '🎮 الألعاب والترفيه',
  'وسائط':  '🎬 الوسائط والتحميل',
  'ادوات':  '🧰 أدوات وخدمات'
};

// ===== تصنيف يدوي (الأقوى): اسم الأمر ← القسم. ضيف هنا أي أمر مش متصنف صح =====
const MANUAL = {
  'شرح': 'عامة', 'المطور': 'عامة', 'تست': 'عامة',
  'المحذوف': 'ادارة', 'مضادات': 'ادارة',
  'جاسوس': 'العاب', 'مزاد': 'العاب',
  'ستيكر': 'وسائط', 'ستيكر_بصوت': 'وسائط', 'اغنية': 'وسائط', 'تيك': 'وسائط', 'e': 'وسائط'
  // مثال: 'b': 'ادارة', 'z': 'ادارة', 'f': 'ادارة'
};

const KEYWORDS = {
  'العاب': ['لعبه', 'العاب', 'جاسوس', 'مزاد', 'قاتل', 'صراحه', 'تحدي', 'سؤال', 'تخمين', 'نرد', 'roll', 'game', 'فزوره', 'xo', 'حظ'],
  'وسائط': ['ستيكر', 'صوره', 'صور', 'فيديو', 'اغنيه', 'تيك', 'يوتيوب', 'تحميل', 'mp3', 'mp4', 'صوت', 'ميديا', 'ايديت', 'تحويل', 'انمي', 'download', 'sticker', 'video', 'audio', 'music', 'play'],
  'ادارة': ['طرد', 'حظر', 'كتم', 'رفع', 'تنزيل', 'نخبه', 'منشن', 'مضاد', 'ترحيب', 'ادمن', 'ban', 'kick', 'mute', 'promote', 'demote', 'admin', 'owner', 'elite', 'المحذوف', 'قفل', 'فتح', 'لينك'],
  'عامة': ['شرح', 'اوامر', 'help', 'menu', 'معلومات', 'مطور', 'ping', 'سرعه', 'نسخه', 'بوت']
};
const PLUGIN_CAT = { media: 'وسائط', tools: 'ادوات', games: 'العاب', game: 'العاب', admin: 'ادارة', general: 'عامة' };

const norm = s => String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
const cut = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const MANUAL_N = Object.fromEntries(Object.entries(MANUAL).map(([k, v]) => [norm(k), v]));
const qr = (text, id) => ({ name: 'quick_reply', params: { display_text: text, id } });

function categorize(plugin, cmd) {
  const name = norm(cmd);
  if (MANUAL_N[name]) return MANUAL_N[name];
  const pc = PLUGIN_CAT[norm(plugin.category)];
  if (pc) return pc;
  if (plugin.elite === true) return 'ادارة';
  const hay = `${name} ${norm(plugin.description)}`;
  for (const cat of ['العاب', 'وسائط', 'ادارة', 'عامة']) {
    if (KEYWORDS[cat].some(k => hay.includes(k))) return cat;
  }
  return 'ادوات';
}

// قايمة الأوامر (بتتخزن دقيقة عشان ما نحمّلش الملفات كل مرة)
let cache = null;
let cacheAt = 0;
function loadAllCommands() {
  if (cache && Date.now() - cacheAt < 60000) return cache;
  const result = Object.fromEntries(Object.keys(CATEGORIES).map(k => [k, []]));
  const seen = new Set();
  const files = fs.readdirSync(__dirname).filter(f => f.endsWith('.js'));

  for (const file of files) {
    try {
      const plugin = require(path.join(__dirname, file));
      const raw = plugin && plugin.command;
      if (!raw) continue;
      const cmd = String(Array.isArray(raw) ? raw[0] : raw).trim();
      if (!cmd || seen.has(norm(cmd))) continue;
      seen.add(norm(cmd));
      result[categorize(plugin, cmd)].push({ cmd, desc: plugin.description || '' });
    } catch (e) {
      console.error(`خطأ في قراءة الملف ${file}:`, e.message);
    }
  }
  for (const k of Object.keys(result)) result[k].sort((a, b) => a.cmd.localeCompare(b.cmd, 'ar'));
  cache = result;
  cacheAt = Date.now();
  return result;
}

function findImage() {
  for (const n of IMAGE_NAMES) {
    const p = path.join(ROOT, n);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

/* ---------- صفحة قسم (صورة + الأوامر في نفس الرسالة) ---------- */
async function sendCategory(sock, jid, all, key, page, quoted) {
  const items = all[key];
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  page = Math.min(Math.max(1, page || 1), pages);

  let text = `⛩️━━━━━━━━━━━━━━━⛩️\n   ${CATEGORIES[key]}\n⛩️━━━━━━━━━━━━━━━⛩️\n\n`;
  if (!items.length) {
    text += 'لا توجد أوامر في هذا القسم حالياً.';
  } else {
    text += items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
      .map(c => `▫️ ${P}${c.cmd}${c.desc ? ` ⟵ ${cut(c.desc, 36)}` : ''}`).join('\n');
  }
  text += `\n\n📄 صفحة ${page}/${pages} — ${items.length} أمر\n🏛️ SAKAbot`;

  const buttons = [];
  if (page < pages) buttons.push(qr('⏭️ التالي', `${P}شرح ${key} ${page + 1}`));
  if (page > 1) buttons.push(qr('⏮️ السابق', `${P}شرح ${key} ${page - 1}`));
  buttons.push(qr('📚 القائمة الرئيسية', `${P}شرح`));

  const image = findImage();
  try {
    return await sendButtons(sock, jid, { image: image || undefined, body: text, footer: 'SAKAbot', buttons }, quoted);
  } catch (e) {
    console.error('[شرح] فشلت صفحة القسم بالأزرار:', e.message);
    if (image) {
      try { return await sock.sendMessage(jid, { image: fs.readFileSync(image), caption: text }, quoted ? { quoted } : undefined); } catch (e2) {}
    }
    return sock.sendMessage(jid, { text }, quoted ? { quoted } : undefined);
  }
}

/* ---------- القايمة الرئيسية ---------- */
async function sendMenu(sock, jid, all, quoted) {
  const total = Object.values(all).reduce((n, l) => n + l.length, 0);
  const body = `${POEM}\n\n📊 عدد الأوامر: ${total}\n\nاختار قسمك 👇`;

  const rows = Object.entries(CATEGORIES).map(([key, title]) => ({
    title,
    description: `${all[key].length} أمر`,
    id: `${P}شرح ${key}`
  }));

  try {
    await sendButtons(sock, jid, {
      video: VIDEO_PATH,
      body,
      footer: 'SAKAbot - الأقوى والأفضل دائماً',
      buttons: [
        { name: 'single_select', params: { title: 'اختر قسمك أيها الضعيف', sections: [{ title: 'الأقسام', rows }] } },
        { name: 'cta_url', params: { display_text: 'مملكة المطور', url: 'https://whatsapp.com/channel/0029VbEA0Mw72WTvrllrOv1R' } },
        qr('تحدث إلى الصانع', `${P}المطور`)
      ]
    }, quoted);
  } catch (e) {
    console.error('[شرح] فشلت القايمة بالأزرار:', e.message);
    const fallback = `${POEM}\n\n` + Object.entries(CATEGORIES).map(([k, t]) => `${t} ← ${P}شرح ${k}`).join('\n');
    await sock.sendMessage(jid, { text: fallback }, quoted ? { quoted } : undefined);
  }
}

module.exports = {
  command: 'شرح',
  description: 'عرض أوامر البوت بقائمة أزرار تفاعلية',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    try {
      const all = loadAllCommands();
      const argList = (msg.args || args || []).map(a => String(a).trim()).filter(Boolean);
      const m = msg.message || {};
      const isBtn = !!(m.interactiveResponseMessage || m.templateButtonReplyMessage || m.buttonsResponseMessage || m.listResponseMessage);
      const quoted = isBtn ? undefined : msg;

      const key = Object.keys(CATEGORIES).find(k => norm(k) === norm(argList[0]));
      if (key) {
        return await sendCategory(sock, jid, all, key, parseInt(argList[1], 10) || 1, quoted);
      }
      return await sendMenu(sock, jid, all, quoted);
    } catch (err) {
      console.error('خطأ في تنفيذ أمر الشرح:', err);
      await sock.sendMessage(jid, { text: '❌ حصل خطأ أثناء جلب الأوامر.' }, { quoted: msg });
    }
  }
};