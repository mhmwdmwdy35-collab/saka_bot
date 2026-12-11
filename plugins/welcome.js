/* ============================================================================
   commands/ترحيب.js  —  ترحيب 𝑺𝑨𝑲𝑨 𝑩𝑶𝑻   (نسخة 2)

   التركيب: امسح commands/ترحيب.js القديم وحط ده مكانه. ملف واحد بس.
   ملف البيانات: data/activeWelcome.json  (نفس القديم، مفيش تحويل مطلوب)

   الاستخدام:
   - .ترحيب            → يشغّل الترحيب ويردّ برسالة فيها زرار "ترحيب تعطيل"
   - زرار تعطيل / .ترحيب تعطيل → يقفل الترحيب

   يعني مفيش "تفعيل" ولا "تعطيل" تتكتب بالإيد.
   الأمر للنخبة بس: بيقرأ eliteNumbers من ../haykala/elite.js (نفس نظام أمر الزرف عندك).

   ملاحظة مهمة عن التشغيل بعد إعادة تشغيل البوت:
   الترحيب بيتسجّل مع أول اتصال. لو البوت عندك بيحط الاتصال في متغير عام
   (global.sock أو global.conn أو global.client) هيتسجّل لوحده من أول لحظة.
   لو مش بيحطّه، ضيف السطر ده في index.js بعد ما الاتصال يفتح (مرة واحدة):

       require('./commands/ترحيب').bindWelcome(sock);

   من غير السطر ده، الترحيب هيشتغل برضه لكن بعد أول مرة حد يكتب .ترحيب
   في الجروب بعد إعادة التشغيل.

   بيعتمد على: config.prefix (زي باقي أوامرك)، وutils/buttons لو موجود
   (sendButtons)، وإلا بيبعت الأزرار بنفسه. مفيش أي مكتبة جديدة.
   ============================================================================ */
'use strict';

const fs = require('fs');
const path = require('path');

/* ================= الإعدادات ================= */
let config = {};
try { config = require('../config') || {}; } catch (e) { config = {}; }

// نفس أدوات بوتك: sendButtons(sock, chatId, { body, footer, buttons, mentions })
let sendButtons = null;
try {
  const helpers = require('../utils/buttons');
  if (helpers && typeof helpers.sendButtons === 'function') sendButtons = helpers.sendButtons;
} catch (e) { sendButtons = null; }

// لو مفيش utils/buttons، بنبعت الأزرار بنفس الطريقة اللي في أوامرك التانية
let baileys = null;
try { baileys = require('@whiskeysockets/baileys'); } catch (e) { baileys = null; }

/* ================= نظام النخبة ================= */
// نفس نظامك: ../haykala/elite.js بيصدّر eliteNumbers
let eliteNumbers = [];
let eliteReady = false;
try {
  const elite = require('../haykala/elite.js');
  if (elite && Array.isArray(elite.eliteNumbers)) {
    eliteNumbers = elite.eliteNumbers.map(n => String(n).replace(/[^0-9]/g, '')).filter(Boolean);
    eliteReady = true;
  }
} catch (e) {
  eliteReady = false;
}

const jidDecode = (baileys && typeof baileys.jidDecode === 'function') ? baileys.jidDecode : null;

function senderNumber(msg, groupJid) {
  try {
    const raw = (msg && msg.key && (msg.key.participant || msg.key.participantAlt)) || groupJid;
    if (jidDecode) {
      const d = jidDecode(raw);
      if (d && d.user) return String(d.user).replace(/[^0-9]/g, '');
    }
    return String(raw || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
  } catch (e) {
    return '';
  }
}

function isElite(msg, groupJid) {
  if (!eliteReady || !eliteNumbers.length) return false;
  const id = senderNumber(msg, groupJid);
  return !!id && eliteNumbers.includes(id);
}

const P = () => (config.prefix || '.');
const BRAND = '𝑺𝑨𝑲𝑨 𝑩𝑶𝑻';
const FOOTER = `> ⚔️ *${BRAND}*`;

const DATA_DIR = path.join(__dirname, '..', 'data');
const activePath = path.join(DATA_DIR, 'activeWelcome.json');

const DEDUPE_MS = 2 * 60 * 1000;   // نفس العضو مش هيتكرر ترحيبه خلال دقيقتين
const DEDUPE_MAX = 300;            // أقصى عدد مدخلات محفوظة (مفيش نمو لا نهائي)

/* ================= ملف الحالة ================= */
function ensureDir() {
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) {}
}

function loadActive() {
  try {
    if (!fs.existsSync(activePath)) { ensureDir(); fs.writeFileSync(activePath, '[]'); return []; }
    const raw = JSON.parse(fs.readFileSync(activePath, 'utf8'));
    if (!Array.isArray(raw)) return [];
    return raw.filter(x => typeof x === 'string' && x);
  } catch (e) {
    // ملف باظ أو فاضي → بنرجّعه قائمة فاضية بدل ما الأمر يقع
    console.error('[ترحيب] ملف البيانات فيه مشكلة، هيتصفّر:', e && e.message);
    saveActive([]);
    return [];
  }
}

function saveActive(list) {
  const clean = [...new Set(list.filter(x => typeof x === 'string' && x))];
  try {
    ensureDir();
    const tmp = `${activePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(clean, null, 2));
    fs.renameSync(tmp, activePath);
  } catch (e) {
    console.error('[ترحيب] فشل حفظ الملف:', e && e.message);
  }
  return clean;
}

/* ================= منع التكرار (ذاكرة محدودة) ================= */
const recent = new Map();

function pruneRecent(now, force) {
  for (const [k, t] of recent) {
    if (now - t > DEDUPE_MS) recent.delete(k);
    else break;
  }
  if (force) {
    while (recent.size > DEDUPE_MAX) {
      const oldest = recent.keys().next();
      if (oldest.done) break;
      recent.delete(oldest.value);
    }
  }
}

function alreadySent(key) {
  const now = Date.now();
  pruneRecent(now, false);
  const last = recent.get(key);
  if (last && now - last < DEDUPE_MS) return true;
  recent.delete(key);      // بنشيلها الأول عشان الترتيب يفضل زمني
  recent.set(key, now);
  if (recent.size > DEDUPE_MAX) pruneRecent(now, true);
  return false;
}

/* ================= أدوات ================= */
function bareJid(jid) {
  const s = String(jid || '');
  if (!s.includes('@')) return s;
  const [user, host] = s.split('@');
  return `${user.split(':')[0]}@${host}`;
}

function numOf(jid) { return bareJid(jid).split('@')[0]; }

/* بيقبل نص، أو أوبجكت {id, jid, phoneNumber, lid}، أو نص JSON زي {"id":"..."} */
function jidFromText(s) {
  const m = String(s || '').match(/(\d{6,})@(s\.whatsapp\.net|c\.us|g\.us)/);
  return m ? `${m[1]}@${m[2]}` : '';
}

function jidOf(x) {
  if (!x) return '';
  let out = '';

  if (typeof x === 'string') {
    const s = x.trim();
    if (s.startsWith('{') || s.startsWith('[')) {
      try { out = jidOf(JSON.parse(s)); } catch (e) { out = ''; }
      return out || jidFromText(s);
    }
    return jidFromText(s) || bareJid(s);
  }

  if (typeof x === 'object') {
    const cand = x.id || x.jid || x.phoneNumber || x.lid || x.user || x.participant || '';
    out = cand ? jidOf(cand) : '';
    if (!out) {
      try { out = jidFromText(JSON.stringify(x)); } catch (e) { out = ''; }
    }
    return out;
  }

  return '';
}

// لو الشكل غريب، بنطبع شكل المشارك في اللوج عشان نعرف سببه
function logShape(raw) {
  try { console.log('[ترحيب] شكل مشارك غير مفهوم:', JSON.stringify(raw).slice(0, 160)); } catch (e) {}
}

function isSelf(sock, jid) {
  const me = sock && sock.user && sock.user.id;
  if (!me) return false;
  return bareJid(me) === bareJid(jid);
}

function norm(text) {
  return String(text || '')
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')  // تشكيل وتطويل
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .trim();
}

const TEST_WORDS = new Set(['اختبار', 'تجربه', 'تجربة', 'test']);
const OFF_WORDS = new Set(['تعطيل', 'قفل', 'ايقاف', 'اغلاق', 'اطفي', 'اقفل', 'off', 'close']);
const ON_WORDS = new Set(['تفعيل', 'تشغيل', 'فتح', 'on', 'open']);

const AR_DAYS = ['الأحد', 'الإتنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'إبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

function todayText() {
  const d = new Date();
  const day = AR_DAYS[d.getDay()];
  const month = AR_MONTHS[d.getMonth()];
  return `${day} ${d.getDate()} ${month} ${d.getFullYear()}`;
}

/* ================= كلام الترحيب ================= */
// الشعر: من نظمنا، على وزن المتقارب، قافية واحدة.
const POEM = [
  'أَتَانَا الضِّيَاءُ فَمَاتَ الظَّلَامْ',
  'وَصَارَ لِبَابِ الْمَعَالِي ازْدِحَامْ',
  'نَرَى فِيكَ عَزْمًا يُذِيبُ الْحُسَامْ',
  'فَأَهْلًا بِمَنْ جَاءَ يَحْمِي الذِّمَامْ',
  'لَنَا سَيْفُ عِزٍّ إِذَا اللَّيْلُ حَامْ',
  'وَعَهْدٌ إِذَا مَا دَعَا الدَّهْرُ قَامْ'
];

const POEM_OUT = [
  'مَضَى كَالنَّسِيمِ وَلَمْ يَسْتَأْذِنْ',
  'وَبَقِيَ الْمَكَانُ يَحْفَظُ الْأَثَرْ'
];

function frame(top) {
  return `*❛ ━━━━━━･❪ ${top} ❫ ･━━━━━━ ❜*`;
}

const LINE = '━━━━━━━━━━━━━━━━';

function royalTop() {
  return [
    `⚔️ *${BRAND}* ⚔️`,
    LINE,
    '*🌙 نَجْمٌ جَدِيدٌ أَشْرَقَ فِي سَمَانَا*',
    LINE
  ].join('\n');
}

function buildWelcome({ participant, groupName, memberCount, memberName }) {
  const tag = `@${numOf(participant)}`;
  const place = groupName || 'هذا المكان';
  const count = memberCount ? String(memberCount) : '—';
  const poem = POEM.map(l => `❝ ${l} ❞`).join('\n');

  const info = [`*┊˹👤˼┊* ${tag}`];
  if (memberName) info.push(`*┊˹🏷˼┊* ${memberName}`);
  info.push(`*┊˹🏛˼┊* ${place}`);
  info.push(`*┊˹🔢˼┊* الْعُضْوُ رَقْمَ ${count}`);
  info.push(`*┊˹📅˼┊* ${todayText()}`);

  return [
    royalTop(),
    '',
    '*👑 أَهْلًا بِكَ فِي دِيوَانِ الْمَمْلَكَة 👑*',
    '',
    info.join('\n'),
    '',
    '*✦ ━━━━ ❖ ━━━━ ✦*',
    '',
    '*📜 مِنْ دِيوَانِ الْمَكَان*',
    poem,
    '',
    '*🗡 عَهْدُ الْمَكَان*',
    '❝ خُذْ رَاحَتَكَ فَالدَّارُ صَارَتْ دَارَكَ ❞',
    '❝ وَمَنْ دَخَلَ الدَّارَ صَارَ مِنْ أَهْلِهَا ❞',
    '',
    '*✦ ━━━━ ❖ ━━━━ ✦*',
    '',
    `> ⚔️ *${BRAND}* — نُوِّجْتَ فِي دِيوَانِ الْمَمْلَكَة`
  ].join('\n');
}

function buildGoodbye({ participant, groupName, memberName }) {
  const tag = `@${numOf(participant)}`;
  const place = groupName || 'هذا المكان';
  const poem = POEM_OUT.map(l => `❝ ${l} ❞`).join('\n');

  const info = [`*┊˹👤˼┊* ${tag}`];
  if (memberName) info.push(`*┊˹🏷˼┊* ${memberName}`);
  info.push(`*┊˹🏛˼┊* ${place}`);

  return [
    `⚔️ *${BRAND}* ⚔️`,
    LINE,
    '*🕯 غَادَرَ الْمَكَان*',
    LINE,
    '',
    info.join('\n'),
    '',
    '*✦ ━━━━ ❖ ━━━━ ✦*',
    '',
    poem,
    '',
    '*✦ ━━━━ ❖ ━━━━ ✦*',
    '',
    `> ⚔️ *${BRAND}* — الْبَابُ مَفْتُوحٌ.. وَالْعَوْدَةُ أَحْمَد`
  ].join('\n');
}

/* ================= إرسال ================= */
function quickReply(display, id) {
  return { name: 'quick_reply', params: { display_text: display, id } };
}

const offButton = () => quickReply('🚫 ترحيب تعطيل', `${P()}ترحيب تعطيل`.trim());
const testButton = () => quickReply('🧪 ترحيب تجريبي', `${P()}ترحيب اختبار`.trim());

async function sendInteractive(sock, jid, text, buttons, mentions) {
  if (!baileys || !baileys.proto || typeof baileys.generateWAMessageFromContent !== 'function') return false;
  const { proto, generateWAMessageFromContent } = baileys;

  const flowButtons = buttons.map(b => ({
    name: 'quick_reply',
    buttonParamsJson: JSON.stringify({ display_text: b.params.display_text, id: b.params.id })
  }));

  const interactive = {
    body: proto.Message.InteractiveMessage.Body.create({ text }),
    footer: proto.Message.InteractiveMessage.Footer.create({ text: BRAND }),
    nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({ buttons: flowButtons }),
    contextInfo: {
      mentionedJid: mentions || [],
      stanzaId: `SAKA_${Date.now()}`,
      participant: '0@s.whatsapp.net',
      quotedMessage: { conversation: `⚔️ ${BRAND} ⚔️` }
    }
  };

  const message = generateWAMessageFromContent(jid, {
    viewOnceMessage: {
      message: {
        messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
        interactiveMessage: proto.Message.InteractiveMessage.create(interactive)
      }
    }
  }, { userJid: sock.user && sock.user.id });

  await sock.relayMessage(jid, message.message, {
    messageId: message.key.id,
    additionalNodes: [{
      tag: 'biz',
      attrs: {},
      content: [{
        tag: 'interactive',
        attrs: { type: 'native_flow', v: '1' },
        content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }]
      }]
    }]
  });
  return true;
}

function plainWithButtons(text, buttons) {
  const lines = buttons
    .filter(b => b && b.name === 'quick_reply')
    .map(b => `• ${b.params.display_text}: ${b.params.id}`)
    .join('\n');
  return lines ? `${text}\n\n${lines}` : text;
}

async function say(sock, jid, text, buttons, mentions, quoted) {
  const btns = Array.isArray(buttons) ? buttons : [];
  const tag = mentions || [];

  if (btns.length) {
    if (sendButtons) {
      try {
        await sendButtons(sock, jid, { body: text, footer: BRAND, buttons: btns, mentions: tag });
        return;
      } catch (e) {
        console.error('[ترحيب] فشل إرسال الأزرار، هنجرب طريقة تانية:', e && e.message);
      }
    }
    try {
      const sent = await sendInteractive(sock, jid, text, btns, tag);
      if (sent) return;
    } catch (e) {
      console.error('[ترحيب] فشل الأزرار التفاعلية، هيتبعت نص:', e && e.message);
    }
  }

  const payload = { text: btns.length ? plainWithButtons(text, btns) : text };
  if (tag.length) payload.mentions = tag;
  await sock.sendMessage(jid, payload, quoted ? { quoted } : undefined);
}

function withTimeout(promise, ms) {
  return Promise.race([
    Promise.resolve(promise).catch(() => null),
    new Promise(resolve => setTimeout(() => resolve(null), ms))
  ]);
}

// مهلة 3.5 ثانية: لو السيرفر اتأخر، منستناش — نكمل على طول
async function safePP(sock, jid) {
  try {
    const url = await withTimeout(sock.profilePictureUrl(jid, 'image'), 3500);
    return (typeof url === 'string' && url) ? url : null;
  } catch (e) {
    return null;
  }
}

async function sendPicture(sock, jid, url, caption, mentions) {
  try {
    await sock.sendMessage(jid, { image: { url }, caption, mentions });
    return true;
  } catch (e) {
    console.error('[ترحيب] فشل إرسال الصورة، هيتبعت نص:', e && e.message);
    return false;
  }
}

/* ================= معالجة الأعضاء ================= */
async function groupInfo(sock, groupId) {
  const info = { name: '', count: 0, names: {} };
  try {
    const meta = await sock.groupMetadata(groupId);
    if (meta) {
      info.name = String(meta.subject || '').trim();
      const parts = Array.isArray(meta.participants) ? meta.participants : [];
      info.count = parts.length;
      for (const p of parts) {
        const j = jidOf(p);
        const n = (p && (p.notify || p.name || p.verifiedName)) || '';
        if (j && n) info.names[j] = String(n).trim();
      }
    }
  } catch (e) {}
  return info;
}

async function sendWelcome(sock, groupId, participant, info, opts) {
  const textOnly = !!(opts && opts.textOnly);
  const caption = buildWelcome({
    participant,
    groupName: info.name,
    memberCount: info.count,
    memberName: (info.names && info.names[participant]) || ''
  });

  // في الدخول الجماعي بنبعت نص بس: أسرع وأأمن من ناحية الحظر
  let pp = null;
  if (!textOnly) {
    const [ppMember, ppGroup] = await Promise.all([
      safePP(sock, participant),
      safePP(sock, groupId)
    ]);
    pp = ppMember || ppGroup;
  }
  if (pp && await sendPicture(sock, groupId, pp, caption, [participant])) {
    console.log('[ترحيب] ترحيب اتبعت بالصورة →', numOf(participant));
    return;
  }

  await sock.sendMessage(groupId, { text: caption, mentions: [participant] });
  console.log('[ترحيب] ترحيب اتبعت نص →', numOf(participant));
}

async function sendGoodbye(sock, groupId, participant, info) {
  const caption = buildGoodbye({
    participant,
    groupName: info.name,
    memberName: (info.names && info.names[participant]) || ''
  });
  await sock.sendMessage(groupId, { text: caption, mentions: [participant] });
  console.log('[ترحيب] وداع اتبعت →', numOf(participant));
}

/* ================= توزيع الحمل (دخول جماعي) ================= */
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// بنشتغل على 3 في نفس الوقت بدل ما نستنى كل عضو لوحده
async function runPool(items, limit, fn) {
  const queue = items.slice();
  const size = Math.max(1, Math.min(limit, queue.length));
  const workers = [];
  for (let i = 0; i < size; i++) {
    workers.push((async () => {
      while (queue.length) {
        const item = queue.shift();
        try { await fn(item); }
        catch (e) { console.error('[ترحيب] فشل عضو:', e && e.message); }
      }
    })());
  }
  await Promise.all(workers);
}

/* ================= احتياطي: رسائل النظام (حد دخل/خرج) ================= */
const STUB = (baileys && baileys.proto && baileys.proto.WebMessageInfo && baileys.proto.WebMessageInfo.StubType) || {};

function stubSet(names) {
  const out = new Set();
  for (const n of names) {
    const v = STUB[n];
    if (typeof v === 'number') out.add(v);
  }
  return out;
}

// بنجيب الأرقام بالاسم من مكتبتك نفسها، مش أرقام ثابتة
const STUB_ADD = stubSet(['GROUP_PARTICIPANT_ADD', 'GROUP_PARTICIPANT_JOIN']);
const STUB_REMOVE = stubSet(['GROUP_PARTICIPANT_REMOVE', 'GROUP_PARTICIPANT_LEAVE']);
if (!STUB_ADD.size) { STUB_ADD.add(27); STUB_ADD.add(10); }
if (!STUB_REMOVE.size) { STUB_REMOVE.add(28); STUB_REMOVE.add(11); STUB_REMOVE.add(15); }

async function handleStub(sock, ev) {
  try {
    const list = (ev && Array.isArray(ev.messages)) ? ev.messages : [];
    for (const m of list) {
      const jid = m && m.key && m.key.remoteJid;
      if (!jid || !String(jid).endsWith('@g.us')) continue;

      const st = m.messageStubType;
      if (typeof st !== 'number') continue;

      const isAdd = STUB_ADD.has(st);
      const isRem = STUB_REMOVE.has(st);
      if (!isAdd && !isRem) continue;

      if (!loadActive().includes(jid)) continue;

      const params = Array.isArray(m.messageStubParameters) ? m.messageStubParameters : [];
      if (!params.length) continue;

      const info = await groupInfo(sock, jid);

      const bulk = params.length > 2;
      const action = isAdd ? 'add' : 'remove';

      const targets = [];
      for (const raw of params) {
        const participant = jidOf(raw);
        if (!participant || !participant.includes('@')) { logShape(raw); continue; }
        if (isSelf(sock, participant)) continue;
        if (alreadySent(`${action}|${jid}|${participant}`)) continue;
        targets.push(participant);
      }

      await runPool(targets, bulk ? 3 : 1, async participant => {
        if (isAdd) await sendWelcome(sock, jid, participant, info, { textOnly: bulk });
        else await sendGoodbye(sock, jid, participant, info);
        if (bulk) await sleep(250);
      });
    }
  } catch (e) {
    console.error('[ترحيب] خطأ في رسائل النظام:', e && e.message);
  }
}

async function handleUpdate(sock, update) {
  try {
    if (!update || !update.id) return;
    const action = update.action;
    if (action !== 'add' && action !== 'remove') return;

    const groupId = update.id;
    console.log('[ترحيب] حدث عضوية:', action, groupId, '| مفعّل؟', loadActive().includes(groupId),
      '| شكل المشاركين:', (() => { try { return JSON.stringify(update.participants).slice(0, 200); } catch (e) { return '?'; } })());
    if (!loadActive().includes(groupId)) return;

    const list = Array.isArray(update.participants)
      ? update.participants
      : (update.participants ? [update.participants] : []);
    if (!list.length) return;

    const info = await groupInfo(sock, groupId);

    const bulk = list.length > 2;   // دخول جماعي: نص بس + توزيع
    if (bulk) console.log('[ترحيب] دخول جماعي:', list.length, 'عضو في', groupId);

    const targets = [];
    for (const raw of list) {
      const participant = jidOf(raw);
      if (!participant || !participant.includes('@')) { logShape(raw); continue; }
      if (isSelf(sock, participant)) continue;
      if (alreadySent(`${action}|${groupId}|${participant}`)) continue;
      targets.push(participant);
    }

    await runPool(targets, bulk ? 3 : 1, async participant => {
      if (action === 'add') await sendWelcome(sock, groupId, participant, info, { textOnly: bulk });
      else await sendGoodbye(sock, groupId, participant, info);
      if (bulk) await sleep(250);   // فاصل صغير يمنع الزحمة والحظر
    });
  } catch (e) {
    console.error('[ترحيب] خطأ في متابعة الأعضاء:', e && e.message);
  }
}

/* ================= التسجيل مع البوت ================= */
const BOUND = Symbol.for('saka.welcome.bound');

function bindWelcome(sock) {
  if (!sock || !sock.ev || typeof sock.ev.on !== 'function') return false;
  if (sock.ev[BOUND]) return true;
  sock.ev[BOUND] = true;
  sock.ev.on('group-participants.update', update =>
    handleUpdate(sock, update).catch(e => console.error('[ترحيب]', e && e.message))
  );

  // احتياطي: بعض النسخ مش بتبعت الحدث، فبنقرأ رسائل النظام
  sock.ev.on('messages.upsert', ev =>
    handleStub(sock, ev).catch(e => console.error('[ترحيب]', e && e.message))
  );

  return true;
}

function autoBind() {
  const candidates = [
    global.sock, global.conn, global.client, global.connSock, global.SOCK
  ];
  let bound = false;
  for (const c of candidates) {
    if (c && c.ev && typeof c.ev.on === 'function' && bindWelcome(c)) bound = true;
  }
  return bound;
}

// بنحاول نمسك الاتصال من أول ما الملف يتحمّل، مش أول ما حد يكتب الأمر
autoBind();

// بعد أي انقطاع، بيلز بيعمل سوكيت جديد — بنمسكه لوحده كل دقيقة
const rebindTimer = setInterval(() => { try { autoBind(); } catch (e) {} }, 60 * 1000);
if (rebindTimer && typeof rebindTimer.unref === 'function') rebindTimer.unref();

/* ================= الأمر ================= */
function getText(msg) {
  const m = (msg && msg.message) || {};

  let t = String(
    m.conversation ||
    (m.extendedTextMessage && m.extendedTextMessage.text) ||
    (m.imageMessage && m.imageMessage.caption) ||
    (m.videoMessage && m.videoMessage.caption) ||
    ''
  );

  /* ---------- ردود الأزرار والقوائم ---------- */
  if (!t && m.buttonsResponseMessage) t = String(m.buttonsResponseMessage.selectedButtonId || '');
  if (!t && m.templateButtonReplyMessage) t = String(m.templateButtonReplyMessage.selectedId || '');
  if (!t && m.listResponseMessage && m.listResponseMessage.singleSelectReply) {
    t = String(m.listResponseMessage.singleSelectReply.selectedRowId || '');
  }
  if (!t && m.interactiveResponseMessage && m.interactiveResponseMessage.nativeFlowResponseMessage) {
    try {
      const raw = m.interactiveResponseMessage.nativeFlowResponseMessage.paramsJson || '{}';
      const parsed = JSON.parse(raw);
      t = String(parsed.id || parsed.selectedId || parsed.buttonId || '');
    } catch (e) { t = ''; }
  }

  /* ---------- رسائل ملفوفة ---------- */
  if (!t) {
    const inner =
      (m.viewOnceMessage && m.viewOnceMessage.message) ||
      (m.viewOnceMessageV2 && m.viewOnceMessageV2.message) ||
      (m.viewOnceMessageV2Extension && m.viewOnceMessageV2Extension.message) ||
      (m.ephemeralMessage && m.ephemeralMessage.message) ||
      null;
    if (inner) return getText({ message: inner });
  }

  return String(t).trim();
}

function getArg(text) {
  let t = String(text || '').trim();
  const prefix = P();
  if (prefix && t.startsWith(prefix)) t = t.slice(prefix.length);
  const parts = t.split(/\s+/).filter(Boolean);
  parts.shift();              // اسم الأمر نفسه
  return norm(parts.join(' '));
}

module.exports = {
  command: 'ترحيب',
  category: 'group',
  description: 'تشغيل الترحيب في المجموعة بزرار تعطيل',
  usage: '.ترحيب | .ترحيب تعطيل | .ترحيب اختبار',
  bindWelcome,

  async execute(sock, msg) {
    const groupJid = msg && msg.key ? msg.key.remoteJid : '';
    const text = getText(msg);
    const arg = getArg(text);

    bindWelcome(sock);        // احتياطي لو الملف اتحمّل قبل ما الاتصال يفتح

    if (!groupJid || !String(groupJid).endsWith('@g.us')) {
      return say(sock, groupJid, `${frame('⚠️')}\n*الترحيب للجروبات بس.*\n\nاكتب *.ترحيب* جوه الجروب اللي عايز تفعّله فيه.\n\n${FOOTER}`, null, null, msg);
    }

    /* ---------- النخبة بس ---------- */
    if (!isElite(msg, groupJid)) {
      const why = (!eliteReady || !eliteNumbers.length)
        ? '*مفيش ملف نخبة متسجّل.*\nاتأكد إن *../haykala/elite.js* موجود وبيصدّر *eliteNumbers*.'
        : '*الأمر ده للنخبة بس.*';
      return say(sock, groupJid, `${frame('⛔')}\n⚔️ *${BRAND}* ⚔️\n\n${why}\n\n${FOOTER}`, null, null, msg);
    }

    let active = loadActive();
    const isOn = active.includes(groupJid);

    /* ---------- اختبار فوري ---------- */
    if (TEST_WORDS.has(arg)) {
      const num = senderNumber(msg, groupJid);
      const info = await groupInfo(sock, groupJid);
      if (num) {
        await sendWelcome(sock, groupJid, `${num}@s.whatsapp.net`, info, { textOnly: false });
        return say(sock, groupJid, `${frame('🧪')}\n⚔️ *${BRAND}* ⚔️\n\n*ترحيب تجريبي اتبعت ليك فوق.*\n\nلو الصورة أو المنشن مش مظبوطين، السبب هيبان في اللوج.\n\n${FOOTER}`, [testButton(), offButton()], null, msg);
      }
      return say(sock, groupJid, `${frame('⚠️')}\n⚔️ *${BRAND}* ⚔️\n\n*مش عارف رقمك، جرب من حسابك جوه الجروب.*\n\n${FOOTER}`, null, null, msg);
    }

    /* ---------- تعطيل ---------- */
    if (OFF_WORDS.has(arg)) {
      if (!isOn) {
        return say(sock, groupJid, `${frame('⚠️')}\n⚔️ *${BRAND}* ⚔️\n\n*الترحيب متعطّل بالفعل في الجروب ده.*\n\nلو عايز تشغّله تاني اكتب *.ترحيب*\n\n${FOOTER}`, null, null, msg);
      }

      active = saveActive(active.filter(jid => jid !== groupJid));

      return say(sock, groupJid, [
        frame('🚫'),
        `⚔️ *${BRAND}* ⚔️`,
        '',
        '*╭┈⊰* ⛔ تَمَّ تَعْطِيلُ التَّرْحِيب ⛔ *⊰┈ ✦*',
        '*┊˹🚪˼┊* مفيش ترحيب هيتقال لحد جديد.',
        '*┊˹🔕˼┊* الأعضاء الجداد هيدخلوا من غير رسالة.',
        '',
        `*┊˹✅˼┊* لو غيّرت رأيك اكتب *.ترحيب* في أي وقت.`,
        '',
        FOOTER
      ].join('\n'), null, null, msg);
    }

    /* ---------- تشغيل ---------- */
    const wantsOn = !arg || ON_WORDS.has(arg);
    if (!wantsOn) {
      return say(sock, groupJid, `${frame('❓')}\n⚔️ *${BRAND}* ⚔️\n\n*مش فاهم الطلب ده.*\n\nاكتب *.ترحيب* عشان تشغّل الترحيب.\n\n${FOOTER}`, null, null, msg);
    }

    if (!isOn) {
      active.push(groupJid);
      active = saveActive(active);
    }

    const info = await groupInfo(sock, groupJid);
    const count = info.count ? String(info.count) : '—';
    const place = info.name || 'الجروب ده';

    const body = [
      frame('👑'),
      `⚔️ *${BRAND}* ⚔️`,
      frame('👑'),
      '',
      '*╭┈⊰* ✅ تَمَّ تَفْعِيلُ التَّرْحِيب ✅ *⊰┈ ✦*',
      `*┊˹🏛˼┊* ${place}`,
      `*┊˹👥˼┊* الأعضاء الحاليين: ${count}`,
      '',
      '❝ أَتَانَا الضِّيَاءُ فَمَاتَ الظَّلَامْ ❞',
      '❝ وَصَارَ لِبَابِ الْمَعَالِي ازْدِحَامْ ❞',
      '',
      '*┊˹📜˼┊* من دلوقتي أي عضو جديد هيدخل،',
      '*┊˹👑˼┊* هيتقاله ترحيب أسطوري باسمه.',
      '',
      isOn ? '*الترحيب كان شغّال أصلاً في الجروب ده.*' : '*الترحيب بقى شغّال دلوقتي.*',
      '',
      '*جرّب شكله الأول، أو اقفله لو مش عايزه:*',
      '',
      FOOTER
    ].join('\n');

    return say(sock, groupJid, body, [testButton(), offButton()], null, msg);
  }
};
