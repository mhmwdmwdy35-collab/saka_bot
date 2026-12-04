const fs = require('fs');
const path = require('path');
const config = require('../config');
const { sendButtons } = require('../utils/buttons');

// الإعدادات بتتحفظ في DELETED_DIR لو موجود (Railway Volume) عشان ما تتمسحش مع كل Deploy
const dataDir = process.env.DELETED_DIR || path.join(__dirname, '..', 'data');
const file = path.join(dataDir, 'antis.json');
try { fs.mkdirSync(dataDir, { recursive: true }); } catch (e) {}

const OPTIONS = {
  'روابط':  { key: 'antiLink',    title: 'مضاد الروابط',        desc: 'يحذف روابط جروبات واتساب' },
  'روابط2': { key: 'antiLink2',   title: 'مضاد الروابط + طرد',  desc: 'يحذف الرابط ويطرد صاحبه' },
  'استيكر': { key: 'antiSticker', title: 'مضاد الاستيكرات',     desc: 'يحذف أي استيكر' }
};

const LINK_RE = /chat\.whatsapp\.com\/[A-Za-z0-9]{10,}/i;
const WRAPPERS = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'documentWithCaptionMessage'];

/* ---------- تخزين الإعدادات ---------- */
let cache = null;
function load() {
  if (cache) return cache;
  try { cache = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch (e) { cache = {}; }
  return cache;
}
function save() {
  try { fs.writeFileSync(file, JSON.stringify(cache || {}, null, 2), 'utf8'); } catch (e) { console.error('[مضادات] فشل الحفظ:', e.message); }
}

/* ---------- أدوات ---------- */
const dg = j => String(j || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
const idsOf = (...list) => list.map(dg).filter(Boolean);
const norm = s => String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').trim();

function unwrap(message) {
  let inner = message;
  let changed = true;
  while (changed) {
    changed = false;
    for (const w of WRAPPERS) {
      if (inner?.[w]?.message) { inner = inner[w].message; changed = true; }
    }
  }
  return inner || {};
}

const metaCache = new Map();
async function getMeta(sock, jid, fresh = false) {
  const hit = metaCache.get(jid);
  if (!fresh && hit && Date.now() - hit.t < 60000) return hit.meta;
  try {
    const meta = await sock.groupMetadata(jid);
    metaCache.set(jid, { t: Date.now(), meta });
    return meta;
  } catch (e) { return null; }
}

// أرقام كل الأدمنز (بنجمع رقم الجروب القديم والـ LID الجديد)
function adminDigits(meta) {
  const s = new Set();
  for (const p of meta?.participants || []) {
    if (!p.admin) continue;
    for (const x of [p.id, p.lid, p.phoneNumber, p.jid]) {
      const d = dg(x);
      if (d) s.add(d);
    }
  }
  return s;
}

/* ---------- المراقبة (بتشتغل مع كل رسالة جروب) ---------- */
const warnedNoAdmin = new Set();

async function check(sock, m) {
  const jid = m.key?.remoteJid;
  if (!jid || !jid.endsWith('@g.us') || m.key.fromMe || !m.message) return;

  const cfg = load()[jid];
  if (!cfg || !(cfg.antiLink || cfg.antiLink2 || cfg.antiSticker)) return;

  const c = unwrap(m.message);
  const text = c.conversation || c.extendedTextMessage?.text || c.imageMessage?.caption || c.videoMessage?.caption || '';
  const isLink = LINK_RE.test(text);
  const isSticker = !!c.stickerMessage;

  const hit = (cfg.antiLink2 && isLink) ? 'link2'
            : (cfg.antiLink && isLink) ? 'link'
            : (cfg.antiSticker && isSticker) ? 'sticker' : null;
  if (!hit) return;

  const meta = await getMeta(sock, jid);
  if (!meta) return;

  const admins = adminDigits(meta);
  const sender = idsOf(m.key.participant, m.key.participantAlt);
  const owners = (config.owners || []).map(dg);
  if (sender.some(d => admins.has(d) || owners.includes(d))) return;     // الأدمنز والمطور مستثنيين

  const botIds = idsOf(sock.user?.id, sock.user?.lid);
  if (!botIds.some(d => admins.has(d))) {                                 // البوت لازم يكون أدمن
    if (!warnedNoAdmin.has(jid)) {
      warnedNoAdmin.add(jid);
      console.log('[مضادات] البوت مش أدمن في', jid);
    }
    return;
  }

  await sock.sendMessage(jid, { delete: m.key }).catch(() => {});

  const who = m.key.participant;
  const num = dg(who);
  if (hit === 'link2') {
    await sock.groupParticipantsUpdate(jid, [who], 'remove').catch(e => console.error('[مضادات] فشل الطرد:', e.message));
    await sock.sendMessage(jid, { text: `🚫 تم طرد @${num} لنشر رابط.`, mentions: [who] }).catch(() => {});
  } else if (hit === 'link') {
    await sock.sendMessage(jid, { text: `⚠️ @${num} ممنوع نشر الروابط هنا.`, mentions: [who] }).catch(() => {});
  } else {
    await sock.sendMessage(jid, { text: `⚠️ @${num} ممنوع الاستيكرات هنا.`, mentions: [who] }).catch(() => {});
  }
}

function startListener(sock) {
  if (!sock?.ev) return;
  globalThis.__antisSocks = globalThis.__antisSocks || new WeakSet();
  if (globalThis.__antisSocks.has(sock)) return;
  globalThis.__antisSocks.add(sock);

  sock.ev.on('messages.upsert', async ({ messages }) => {
    for (const m of messages || []) {
      try { await check(sock, m); } catch (e) { console.error('[مضادات]', e.message); }
    }
  });
  console.log('[مضادات] تم تشغيل المراقبة');
}

/* ---------- الأمر ---------- */
module.exports = {
  command: 'مضادات',
  description: 'تشغيل وإيقاف المضادات (روابط / استيكر)',
  startListener,

  async execute(sock, m, args) {
    const jid = m.key.remoteJid;
    const P = config.prefix || '.';
    const isBtn = !!m.message?.interactiveResponseMessage;
    const quoted = isBtn ? undefined : m;
    const send = (text) => sock.sendMessage(jid, { text }, quoted ? { quoted } : undefined);

    if (!jid.endsWith('@g.us')) return send('🚨 الأمر ده للجروبات بس.');

    // الصلاحية: أدمن أو مطور
    const meta = await getMeta(sock, jid, true);
    const admins = adminDigits(meta);
    const sender = idsOf(m.key.participant, m.key.participantAlt);
    const owners = (config.owners || []).map(dg);
    const allowed = m.key.fromMe || sender.some(d => admins.has(d) || owners.includes(d));
    if (!allowed) return send('⛔ الأمر ده للأدمنز فقط.');

    const list = (m.args || args || []).map(norm);
    const opt = Object.keys(OPTIONS).find(k => norm(k) === list[0]);
    const st = list[1];
    const ON = ['فتح', 'افتح', 'شغل', 'تشغيل', 'on', '1'];
    const OFF = ['قفل', 'اقفل', 'اطفي', 'ايقاف', 'off', '0'];

    const cfgAll = load();
    cfgAll[jid] = cfgAll[jid] || {};
    let note = '';

    if (opt && (ON.includes(st) || OFF.includes(st))) {
      cfgAll[jid][OPTIONS[opt].key] = ON.includes(st);
      save();
      note = `${ON.includes(st) ? '🔓 اتفتح' : '🔒 اتقفل'}: *${OPTIONS[opt].title}*\n\n`;
    }

    // عرض الحالة + قايمة للتغيير
    const cfg = cfgAll[jid];
    const status = Object.values(OPTIONS)
      .map(o => `${cfg[o.key] ? '✅' : '❌'} ${o.title}`).join('\n');
    const body = `${note}🛡️ *المضادات*\n\n${status}\n\n👇 اختر من القايمة للتغيير\n(البوت لازم يكون أدمن في الجروب)`;

    const rows = Object.entries(OPTIONS).map(([k, o]) => ({
      title: o.title,
      description: cfg[o.key] ? 'شغال ✅ — اضغط للإقفال' : 'قافل 🔒 — اضغط للفتح',
      id: `${P}مضادات ${k} ${cfg[o.key] ? 'قفل' : 'فتح'}`
    }));

    try {
      await sendButtons(sock, jid, {
        body,
        footer: 'SAKAbot',
        buttons: [{ name: 'single_select', params: { title: 'المضادات', sections: [{ title: 'الخيارات', rows }] } }]
      }, quoted);
    } catch (e) {
      console.error('[مضادات] فشل الأزرار:', e.message);
      await send(body + `\n\nأمثلة:\n${P}مضادات روابط فتح\n${P}مضادات روابط قفل\n${P}مضادات استيكر فتح`);
    }
  }
};