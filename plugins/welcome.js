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

function buildWelcome({ participant, groupName, memberCount }) {
  const tag = `@${numOf(participant)}`;
  const place = groupName || 'هذا المكان';
  const count = memberCount ? String(memberCount) : '—';
  const poem = POEM.map(l => `❝ ${l} ❞`).join('\n');

  return [
    frame('👑'),
    `⚔️ *${BRAND}* ⚔️`,
    frame('👑'),
    '',
    '*╭┈⊰* 🌙 نَجْمٌ جَدِيدٌ أَشْرَقَ فِي سَمَانَا 🌙 *⊰┈ ✦*',
    `*┊˹🔥˼┊ أَهْلًا بِكَ يَا* ${tag}`,
    `*┊˹🏛˼┊ فِي مَمْلَكَةِ* ${place}`,
    `*┊˹🔢˼┊ أَنْتَ الْعُضْوُ رَقْمَ* ${count}`,
    `*┊˹📅˼┊ الْيَوْمَ* ${todayText()}`,
    '',
    frame('❁'),
    '*╭┈⊰* 📜 مِنْ دِيوَانِ الْمَكَان 📜 *⊰┈ ✦*',
    '',
    poem,
    '',
    frame('❁'),
    '*╭┈⊰* 🗡 عَهْدُ الْمَكَان 🗡 *⊰┈ ✦*',
    '❝ خُذْ رَاحَتَكَ فَالدَّارُ صَارَتْ دَارَكَ ❞',
    '❝ وَمَنْ دَخَلَ الدَّارَ صَارَ مِنْ أَهْلِهَا ❞',
    '',
    frame('❁'),
    `> ⚔️ *${BRAND}* — الْبَابُ مَفْتُوح`
  ].join('\n');
}

function buildGoodbye({ participant, groupName }) {
  const tag = `@${numOf(participant)}`;
  const place = groupName || 'هذا المكان';
  const poem = POEM_OUT.map(l => `❝ ${l} ❞`).join('\n');

  return [
    frame('🕯'),
    `⚔️ *${BRAND}* ⚔️`,
    frame('🕯'),
    '',
    '*╭┈⊰* 🚪 غَادَرَ الْمَكَان 🚪 *⊰┈ ✦*',
    `*┊˹👤˼┊* ${tag}`,
    `*┊˹🏛˼┊ مِنْ* ${place}`,
    '',
    poem,
    '',
    frame('❁'),
    `> ⚔️ *${BRAND}* — الْبَابُ مَفْتُوحٌ.. وَالْعَوْدَةُ أَحْمَد`
  ].join('\n');
}

/* ================= إرسال ================= */
function quickReply(display, id) {
  return { name: 'quick_reply', params: { display_text: display, id } };
}

const offButton = () => quickReply('🚫 ترحيب تعطيل', `${P()}ترحيب تعطيل`.trim());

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

async function safePP(sock, jid) {
  try {
    const url = await sock.profilePictureUrl(jid, 'image');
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
  const info = { name: '', count: 0 };
  try {
    const meta = await sock.groupMetadata(groupId);
    if (meta) {
      info.name = String(meta.subject || '').trim();
      info.count = Array.isArray(meta.participants) ? meta.participants.length : 0;
    }
  } catch (e) {}
  return info;
}

async function sendWelcome(sock, groupId, participant, info) {
  const caption = buildWelcome({
    participant,
    groupName: info.name,
    memberCount: info.count
  });

  const pp = (await safePP(sock, participant)) || (await safePP(sock, groupId));
  if (pp && await sendPicture(sock, groupId, pp, caption, [participant])) return;

  await sock.sendMessage(groupId, { text: caption, mentions: [participant] });
}

async function sendGoodbye(sock, groupId, participant, info) {
  const caption = buildGoodbye({ participant, groupName: info.name });
  await sock.sendMessage(groupId, { text: caption, mentions: [participant] });
}

async function handleUpdate(sock, update) {
  try {
    if (!update || !update.id) return;
    const action = update.action;
    if (action !== 'add' && action !== 'remove') return;

    const groupId = update.id;
    if (!loadActive().includes(groupId)) return;

    const list = Array.isArray(update.participants) ? update.participants : [];
    if (!list.length) return;

    const info = await groupInfo(sock, groupId);

    for (const raw of list) {
      const participant = bareJid(raw);
      if (!participant) continue;
      if (isSelf(sock, participant)) continue;
      if (alreadySent(`${action}|${groupId}|${participant}`)) continue;

      if (action === 'add') {
        await sendWelcome(sock, groupId, participant, info);
      } else {
        await sendGoodbye(sock, groupId, participant, info);
      }
    }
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
  return true;
}

function autoBind() {
  const candidates = [
    global.sock, global.conn, global.client, global.connSock, global.SOCK
  ];
  for (const c of candidates) {
    if (bindWelcome(c)) return true;
  }
  return false;
}

// بنحاول نمسك الاتصال من أول ما الملف يتحمّل، مش أول ما حد يكتب الأمر
autoBind();

/* ================= الأمر ================= */
function getText(msg) {
  const m = (msg && msg.message) || {};
  return String(
    m.conversation ||
    (m.extendedTextMessage && m.extendedTextMessage.text) ||
    (m.imageMessage && m.imageMessage.caption) ||
    (m.videoMessage && m.videoMessage.caption) ||
    ''
  ).trim();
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
  usage: '.ترحيب',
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
      'عايز تقفله؟ اضغط الزرار اللي تحت.',
      '',
      FOOTER
    ].join('\n');

    return say(sock, groupJid, body, [offButton()], null, msg);
  }
};
