/* ============================================================================
   commands/قاتل.js  —  لعبة القاتل (مافيا) لبوت Baileys

   نسخة القوايم: كل خطوة بتتضغط، وبنفس الشكل كل لعبة.

   الشكل اللي اللعبة بتمشي عليه (ثابت، مش عشوائي):
   - *الصالة:* 3 أزرار بس (انضمام / ابدأ / إنهاء). القواعد بـ .قاتل قواعد.
   - *الاختيار* (ليل أو تصويت): رسالة واحدة فيها *زرار واحد* بس، والزرار
     بيفتح قايمة فيها أسامي اللاعبين، واللاعب بيضغط على الاسم اللي عايزه.
     مش أزرار جنب بعض في نفس الرسالة.
   - واتساب بيسمح بـ10 صفوف في القايمة الواحدة. لو اللاعبين أكتر، القايمة
     بتتقسم صفحات جوّاها (➡️ الصفحة التالية / ⬅️ الصفحة السابقة)، مش أرقام.
   - الأرقام المكتوبة بقت آخر حل بس: بتظهر في نص الرسالة لو القايمة نفسها
     فشلت في الإرسال (مشكلة نت أو نسخة واتساب قديمة).
   - الأدوار بتوصل في *الخاص* لكل لاعب لوحده (واتساب مفيهوش رسالة في الجروب
     بتظهر لشخص واحد بس). ولو الرسالة ضاعت، زرار *دوري* يبعتها تاني.

   إزاي بتشتغل:
   - الجروب: .قاتل (بيفتح الصالة) / انضمام / ابدأ / صوت / مين / دوري / ترتيب /
             قواعد / انهاء / اقصاء / احصائيات / نفس / اكشف / بدري / اقفل
   - الخاص:  .قاتل قتل [رقم] (القاتل) / حماية [رقم] (الطبيب) /
             تحقق [رقم] (الشرطي) / نوم [رقم] (المُنوّم) /
             ضرب [رقم] (القنّاص) / تزوير [رقم] (المُخادع)

   كل اختيار جاي من زرار شايل *بصمة اللعبة* + رقم الجروب + رقم الجولة + اللاعب
   نفسه. البصمة بتتغير مع كل لعبة جديدة، فاختيار من جولة فاتت أو من لعبة قديمة
   بيترفض وما بيتنفذش، حتى لو رقم الجولة اتطابق بالصدفة.

   المحرك ثابت (deterministic): البوت مش بياخد قرارات عشوائية غير توزيع الأدوار
   (خلط عادل) وحالات التعادل المتساوي اللي الجروب وافق عليها (تعادل أصوات
   القتلة في نفس الليلة = واحد منهم عشوائي، ولو القاتل ماختارش في وقته البوت
   بيكمّل عنه عشان اللعبة متقفش).

   جديد في النسخة دي (v4):
   - 4 أدوار جديدة: 🧪 المُنوّم (بينوّم واحد فدوره مش بيشتغل)، 👑 الحاكم
     (صوته بحساب 2 بعد ما يكشف نفسه)، 🎯 القنّاص (رصاصة واحدة وضمير)،
     🎭 المُخادع (بيلبّس حد تهمة والشرطي بيشوفه قاتل).
   - نتيجة الشرطي بقت توصله *الصبح* في الخاص (مش لحظة الاختيار)، عشان
     التزوير والنوم يبقوا عادلين ومحدش يلعب بمعلومة قبل وقتها.
   - كلمة أخيرة: اللي الجروب يصوّت عليه بياخد 20 ثانية قبل ما نكشف دوره.
   - الهوست: يفتح التصويت بدري من الجروب، ويقفله من القايمة.
   - تقدّم: XP ومستويات، أوسمة، نجم المباراة (MVP)، ملف شخصي (احصائياتي)،
     والترتيب بقى فيه مستوى كل لاعب وإجمالي الجروب.
   - زرار "نفس اللاعبين" بعد كل لعبة، وملخص اللعبة (الموتى والتصويتات) في الآخر.
   - الصبح بيعلن كل الموتى لو حصل أكتر من موت في نفس الليلة.
   ============================================================================ */
const fs = require('fs');
const path = require('path');
const config = require('../config');
const { sendButtons } = require('../utils/buttons');

/* ================= الإعدادات (غيّر منها براحتك) ================= */
const FOOTER = '『𝐒𝐊𝐀𝐌𝐎𝐓𝐎 𝐁𝐎𝐓』';
const MIN_PLAYERS = 4;                 // أقل عدد يبدأ بيه
const MAX_PLAYERS = 20;                // أقصى عدد
const START_MS = 6000;                 // بين توزيع الأدوار وأول ليل
const NIGHT_MS = 75 * 1000;            // مهلة اختيارات الليل
const NIGHT_MIN_MS = 15 * 1000;        // أقل مدة لليل (عشان وقت الصبح ميفضحش مين عايش)
const DAY_MS = 75 * 1000;              // وقت النقاش
const VOTE_MS = 60 * 1000;             // وقت التصويت
const VOTE_WARN_MS = 10 * 1000;        // تنبيه قبل قفل التصويت
const LAST_WORDS_MS = 20 * 1000;       // كلمة اللي خارج التصويت الأخيرة
const IDLE_MINUTES = 30;               // إغلاق اللعبة الخاملة
const IDLE_END_MS = 5 * 60 * 1000;     // بعدها الهوست أو أي لاعب يقدر ينهي اللعبة
const MAX_LIST_ROWS = 10;              // واتساب: 10 صفوف في القايمة الواحدة
const MAX_BUTTONS = 3;                 // واتساب: 3 أزرار سريعة (احتياطي بس)
const SEND_TIMEOUT_MS = 8000;          // مهلة إرسال الرسالة الواحدة
const REVEAL_ROLE_ON_DEATH = true;     // نعلن دور اللي بيموت؟

const ROLE_NAME = {
  killer: '🔪 القاتل',
  framer: '🎭 المُخادع',
  doctor: '💉 الطبيب',
  police: '🕵️ الشرطي',
  blocker: '🧪 المُنوّم',
  sniper: '🎯 القنّاص',
  mayor: '👑 الحاكم',
  citizen: '👤 المواطن'
};

// فريق اللاعب: القتلة (القاتل + المُخادع) ولا المدينة
const KILLER_TEAM = { killer: true, framer: true };
const teamOf = p => (p && KILLER_TEAM[p.role] ? 'killer' : 'town');

const RULES =
`📜 *قواعد لعبة القاتل*

🎭 *الأدوار:*
🔪 *القاتل* — بيقتل واحد كل ليلة، وبيعرف شركاه.
🎭 *المُخادع* — مع القتلة، بيلبّس حد تهمة: الشرطي بيشوفه *قاتل*.
💉 *الطبيب* — بيحمي واحد كل ليلة (مش نفس الشخص ليلتين ورا بعض).
🕵️ *الشرطي* — بيحقق مع واحد، والصبح بيعرف قاتل ولا بريء.
🧪 *المُنوّم* — بينوّم واحد، فدوره في الليل مش بيشتغل خالص.
🎯 *القنّاص* — رصاصة واحدة بس في اللعبة، ولو ضرب بريء بيموت معاه.
👑 *الحاكم* — صوته بحساب *صوتين* بعد ما يكشف نفسه.
👤 *المواطن* — مالوش قدرة، بس صوته هو السلاح.

🌙 *الليل:* كل صاحب دور بيختار من قايمة في الخاص (75 ثانية).
☀️ *الصبح:* بنعلن مين مات ودوره إيه.
🗣️ *النهار:* نقاش حر (75 ثانية).
🗳️ *التصويت:* اللي ياخد أكتر أصوات بيخرج، وعنده *كلمة أخيرة* قبل ما نكشف دوره.
⚖️ تعادل في الأصوات = محدش بيخرج.

🏆 *المدينة تكسب* لما كل القتلة يخرجوا. *القتلة يكسبون* لما عددهم يساوي أو يعدي الباقي.

👆 كل الاختيارات بتيجي كزراير وقوايم: بتضغط الزرار، بتفتح القايمة، بتختار الاسم.
❓ كل الأوامر: *${(config.prefix || '.')}قاتل مساعدة*`;

/* ================= أدوات ================= */
const norm = s => String(s || '')
  .toLowerCase()
  .replace(/[\u064B-\u0652\u0640]/g, '')
  .replace(/[أإآ]/g, 'ا')
  .replace(/ة/g, 'ه')
  .replace(/ى/g, 'ي')
  .replace(/\s+/g, ' ')
  .trim();

// الأوامر ممكن تيجي array أو نص حسب الهاندلر
const toList = (a, b) => {
  const v = (a === undefined || a === null) ? b : a;
  if (Array.isArray(v)) return v.map(norm).filter(Boolean);
  return String(v || '').trim().split(/\s+/).map(norm).filter(Boolean);
};

const toLatin = s => String(s || '')
  .replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660))
  .replace(/[\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - 0x06F0));

const dg = j => String(j || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
const idsOf = m => {
  const jid = m.key?.remoteJid || '';
  const list = [dg(m.key?.participant), dg(m.key?.participantAlt)];
  if (!jid.endsWith('@g.us')) list.push(dg(jid));   // في الجروب remoteJid هو الجروب نفسه مش اللاعب
  return list.filter(Boolean);
};
const senderJid = m => m.key?.participant || m.key?.participantAlt || m.key?.remoteJid;
const shuffle = a => {
  const arr = a.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};
const pName = p => p.name || dg(p.jid) || 'لاعب';
const tagOf = p => `@${dg(p.jid)}`;
const aliveOf = g => g.players.filter(p => p.alive);
const P = () => config.prefix || '.';
const gLabel = gid => `جروب ${String(gid).split('@')[0].slice(-6)}`;
const phaseWord = ph => ({
  lobby: 'الصالة', roles: 'توزيع الأدوار', night: 'ليل', dawn: 'الصبح',
  day: 'نقاش', vote: 'تصويت', counting: 'عد الأصوات', lastwords: 'كلمة أخيرة'
}[ph] || ph);

// اختيار ثابت من قايمة (مش عشوائي): بنلف على القايمة برقم الجولة
const rot = (arr, n) => arr[((Math.abs(Number(n) || 0)) % arr.length + arr.length) % arr.length];

function bareJid(j) {
  const s = String(j || '');
  if (!s.includes('@')) return s;
  const [u, host] = s.split('@');
  return `${u.split(':')[0]}@${host}`;
}

// بنغلّف أي promise بمهلة، عشان رسالة واقفة متوقفش اللعبة
function withTimeout(p, ms, label) {
  let t = null;
  const guard = new Promise((_, rej) => {
    t = setTimeout(() => rej(new Error(`${label || 'send'} timeout`)), ms);
  });
  return Promise.race([p, guard]).finally(() => { if (t) clearTimeout(t); });
}

// بصمة اللعبة: بتتغير مع كل لعبة جديدة
const newToken = () => Math.random().toString(36).slice(2, 8).replace(/[^a-z0-9]/g, '') || 'k1';

// أسامي مكررة: بنفرّقها برقم عشان القايمة تبقى واضحة
function namesOf(g) {
  const map = {};
  const seen = Object.create(null);
  for (const p of g.players) {
    const base = pName(p);
    const k = norm(base) || 'لاعب';
    seen[k] = (seen[k] || 0) + 1;
    map[p.jid] = seen[k] > 1 ? `${base} ${seen[k]}` : base;
  }
  return map;
}
const dname = (nm, p) => (nm && nm[p.jid]) || pName(p);
const numbered = (list, nm) => list.map((p, i) => `${i + 1}. ${dname(nm, p)}`).join('\n');

/* ================= الحالة ================= */
global.killerGames = global.killerGames || {};
global.killerTimers = global.killerTimers || {};
global.killerLocks = global.killerLocks || new Map();
global.killerPick = global.killerPick || {};        // لو اللاعب في أكتر من جروب
global.killerLastRoster = global.killerLastRoster || {};  // آخر لعبة في كل جروب (لإعادة اللعب بنفس الناس)

/* ================= قفل لكل جروب ================= */
function withLock(chatId, fn) {
  const prev = global.killerLocks.get(chatId) || Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  const tail = next.catch(() => {});
  global.killerLocks.set(chatId, tail);
  // بنشيل القفل من الماب لما يخلص، عشان الماب ميكبرش مع كل جروب
  tail.then(() => { if (global.killerLocks.get(chatId) === tail) global.killerLocks.delete(chatId); });
  return next;
}

/* ============================================================================
   طبقة الأزرار والقوايم
   ============================================================================ */
const gidNum = gid => String(gid || '').split('@')[0].replace(/[^0-9]/g, '');
const cmd = s => `${P()}قاتل ${s}`.trim();

// id اختيار لاعب:  .قاتل قتل #<جروب>#<بصمة اللعبة>#<الجولة>#<اللاعب>
const actId = (verb, g, target) =>
  cmd(`${verb} #${gidNum(g.chatId)}#${g.token}#${g.round}#${target === 'skip' ? 'skip' : dg(target)}`);

// id صفحة في القايمة:  .قاتل صفحه #<جروب>#<البصمة>#<الجولة>#<نوع الاختيار>#<الصفحة>
const pageId = (action, g, page) =>
  cmd(`صفحه #${gidNum(g.chatId)}#${g.token}#${g.round}#${action}#${page}`);

const ACTIONS = ['kill', 'protect', 'check', 'sleep', 'shoot', 'frame', 'vote'];
const ACTION_RE = ACTIONS.join('|');

// بنقرا الاختيار اللي جاي من زرار
const parsePick = arg => {
  const m = String(arg || '').trim().match(/^#(\d+)#([a-z0-9]{2,12})#(\d+)#([0-9]+|skip)$/i);
  return m ? { gidNum: m[1], token: m[2].toLowerCase(), round: Number(m[3]), target: m[4].toLowerCase() } : null;
};

// بنقرا ضغطة "الصفحة التالية/السابقة"
const parsePage = arg => {
  const m = String(arg || '').trim().match(new RegExp(`^#(\\d+)#([a-z0-9]{2,12})#(\\d+)#(${ACTION_RE})#(\\d+)$`, 'i'));
  return m ? { gidNum: m[1], token: m[2].toLowerCase(), round: Number(m[3]), action: m[4].toLowerCase(), page: Number(m[5]) } : null;
};

const row = (title, id, desc) => ({ title: String(title || ''), id: String(id || ''), desc: String(desc || '') });

/* رسالة واحدة + اختيار واحد بس جوّاها.

   mode = 'buttons'  → 3 أزرار سريعة (الصالة وأي حاجة 3 أو أقل)
   mode = 'list'     → زرار واحد بيفتح قايمة (اختيار لاعب أو تصويت)
   mode = 'auto'     → أزرار لو 3 أو أقل، غير كده قايمة

   بيرجع true لو الرسالة اتبعتت بأي شكل، و false لو كله فشل.
   كل محاولة إرسال عليها مهلة، عشان محاولة واقفة متجمّدش اللعبة. */
async function sendMenu(jid, text, rows, opts) {
  const sock = global.killerSock;
  if (!sock) return false;
  const o = opts || {};
  const m = o.mentions || [];
  const mode = o.mode || 'auto';
  const list = (rows || []).filter(r => r && r.id);

  const plain = async () => {
    try {
      await withTimeout(sock.sendMessage(jid, { text, mentions: m }, { mentions: m }), SEND_TIMEOUT_MS, 'plain');
      return true;
    } catch (e) {
      console.error('[قاتل] فشل الإرسال:', e.message);
      return false;
    }
  };

  if (!list.length) return plain();

  // أزرار سريعة: 3 أو أقل
  const quick = async () => {
    if (list.length > MAX_BUTTONS) return false;
    try {
      await withTimeout(sendButtons(sock, jid, {
        body: text,
        footer: FOOTER,
        buttons: list.map(r => ({
          name: 'quick_reply',
          params: { display_text: r.title.slice(0, 20), id: r.id }
        })),
        mentions: m
      }), SEND_TIMEOUT_MS, 'buttons');
      return true;
    } catch (e) {
      console.error('[قاتل] فشل الأزرار:', e.message);
      return false;
    }
  };

  if (mode === 'buttons') {
    if (await quick()) return true;
    return plain();
  }

  if (mode === 'auto') {
    if (await quick()) return true;
  }

  // القايمة: زرار واحد بس في الرسالة، بيفتحها
  try {
    await withTimeout(sock.sendMessage(jid, {
      text,
      footer: FOOTER,
      title: '🎮 اختار',
      buttonText: 'افتح القايمة',
      sections: [{
        title: 'اضغط على الاسم',
        rows: list.map(r => ({
          title: r.title.slice(0, 24),
          description: r.desc.slice(0, 72),
          rowId: r.id
        }))
      }],
      mentions: m
    }, { mentions: m }), SEND_TIMEOUT_MS, 'list');
    return true;
  } catch (e) {
    console.error('[قاتل] فشل القايمة:', e.message);
  }

  // احتياطي: أزرار سريعة
  if (await quick()) return true;

  // آخر حل: النص فيه الأرقام
  return plain();
}

async function say(chatId, text, rows, opts) {
  if (!global.killerSock) return false;
  return sendMenu(chatId, text, rows, opts);
}

async function dm(jid, text, rows, opts) {
  if (!global.killerSock) return false;
  return sendMenu(bareJid(jid), text, rows, opts);
}

// ريأكشن على رسالة اللاعب (لو فشل مش بيأثر على حاجة)
function react(chatId, m, emoji) {
  const sock = global.killerSock;
  if (!sock || !m || !m.key) return;
  withTimeout(sock.sendMessage(chatId, { react: { text: emoji, key: m.key } }), SEND_TIMEOUT_MS, 'react')
    .catch(() => {});
}

/* ================= المؤقتات ================= */
/* كل مؤقت مربوط ببصمة اللعبة اللي اتعمل عشانها. لو اللعبة اتقفلت أو بدأت
   لعبة جديدة، المؤقت القديم بيخرج من غير ما يعمل حاجة. */
const timersOf = chatId => (global.killerTimers[chatId] = global.killerTimers[chatId] || {});
function clearTimers(chatId) {
  const t = global.killerTimers[chatId];
  if (t) for (const k of Object.keys(t)) if (t[k]) clearTimeout(t[k]);
  global.killerTimers[chatId] = {};
}
function schedule(chatId, name, ms, fn, token) {
  const t = timersOf(chatId);
  if (t[name]) clearTimeout(t[name]);
  t[name] = setTimeout(() => {
    delete t[name];
    const g = global.killerGames[chatId];
    if (!g || (token && g.token !== token)) return;   // اللعبة دي خلصت أو اتغيرت
    return withLock(chatId, fn).catch(e => console.error('[قاتل] مؤقت:', e.message));
  }, ms);
}
function destroy(chatId) {
  clearTimers(chatId);
  delete global.killerGames[chatId];
  delete global.killerTimers[chatId];
}

/* ============================================================================
   الإحصائيات والمستويات والأوسمة
   ============================================================================ */
const dataDir = process.env.DELETED_DIR || path.join(__dirname, '..', 'data');
const statsFile = path.join(dataDir, 'killer_stats.json');
try { fs.mkdirSync(dataDir, { recursive: true }); } catch (e) {}

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);

const LEVELS = [
  { xp: 0, t: '🐣 مبتدئ' },
  { xp: 80, t: '👤 مواطن شاطر' },
  { xp: 200, t: '🔍 محقق' },
  { xp: 380, t: '🎯 صياد' },
  { xp: 620, t: '🕵️ خبير' },
  { xp: 950, t: '⚔️ محارب' },
  { xp: 1400, t: '🔥 أسطورة' },
  { xp: 2000, t: '👑 إمبراطور' }
];
function levelOf(xp) {
  let i = 0;
  for (let k = 0; k < LEVELS.length; k++) if (num(xp) >= LEVELS[k].xp) i = k;
  return i;
}
const levelLine = xp => `المستوى ${levelOf(xp) + 1} — ${LEVELS[levelOf(xp)].t}`;

// لو الملف اتلف: بنحتفظ بنسخة منه بدل ما نمسحه في صمت، ونبدأ من جديد
function loadStats() {
  let raw;
  try { raw = fs.readFileSync(statsFile, 'utf8'); } catch (e) {
    if (e.code !== 'ENOENT') console.error('[قاتل] مش قادر يقرا الإحصائيات:', e.message);
    return {};
  }
  try {
    const j = JSON.parse(raw);
    if (!isObj(j)) throw new Error('شكل الملف غلط');
    return j;
  } catch (e) {
    const bad = `${statsFile}.bad-${Date.now()}`;
    try { fs.renameSync(statsFile, bad); } catch (_) {}
    console.error('[قاتل] ملف الإحصائيات تلف، اتحفظ نسخة في:', bad, '—', e.message);
    return {};
  }
}
function saveStats(s) {
  try {
    const tmp = `${statsFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(s));
    fs.renameSync(tmp, statsFile);
  } catch (e) { console.error('[قاتل] فشل حفظ الإحصائيات:', e.message); }
}

const STAT_NUM = ['games', 'wins', 'kills', 'saves', 'checks', 'correctVotes', 'mvps', 'xp', 'streak', 'best', 'killer', 'last'];

// سجل اللاعب جوه الجروب: بنكمّل الحقول الناقصة (ملفات قديمة) من غير ما نمسح حاجة
function playerRec(chat, key) {
  const r = isObj(chat[key]) ? chat[key] : (chat[key] = {});
  if (typeof r.name !== 'string') r.name = '';
  for (const k of STAT_NUM) r[k] = num(r[k]);
  if (!isObj(r.badges)) r.badges = {};
  return r;
}

function recordGame(chatId, g, winner) {
  const out = { mvp: '', badges: [], levels: [] };
  try {
    const stats = loadStats();
    const chat = isObj(stats[chatId]) ? stats[chatId] : (stats[chatId] = {});
    const tot = isObj(chat.__totals) ? chat.__totals : (chat.__totals = { games: 0, town: 0, killer: 0 });
    tot.games = num(tot.games) + 1;
    if (winner === 'killer') tot.killer = num(tot.killer) + 1;
    else if (winner === 'town') tot.town = num(tot.town) + 1;

    const nm = namesOf(g);
    const won = p => (winner === 'killer' ? teamOf(p) === 'killer' : teamOf(p) === 'town');
    const pts = p => {
      const s = p.g || {};
      return num(s.kills) * 6 + num(s.saves) * 10 + num(s.correctChecks) * 5 + num(s.correctVotes) * 4 +
        num(s.fooled) * 8 + (p.alive ? 8 : 0) + (won(p) ? 10 : 0);
    };

    let best = null;
    for (const p of g.players) {
      const k = dg(p.jid);
      if (!k) continue;
      const rec = playerRec(chat, k);
      const lv0 = levelOf(rec.xp);
      rec.name = p.name || rec.name || '';
      rec.games += 1;
      if (won(p)) { rec.wins += 1; rec.streak += 1; } else { rec.streak = 0; }
      if (rec.streak > rec.best) rec.best = rec.streak;
      if (teamOf(p) === 'killer') rec.killer += 1;

      const s = p.g || {};
      rec.kills += num(s.kills);
      rec.saves += num(s.saves);
      rec.checks += num(s.correctChecks);
      rec.correctVotes += num(s.correctVotes);
      rec.xp += 12 + (won(p) ? 30 : 0) + num(s.kills) * 8 + num(s.saves) * 15 +
        num(s.correctChecks) * 6 + num(s.correctVotes) * 6;
      rec.last = Date.now();

      const give = (key, name) => {
        if (rec.badges[key]) return;
        rec.badges[key] = Date.now();
        out.badges.push(`${name} — ${dname(nm, p)}`);
      };
      if (num(s.kills) >= 1) give('firstBlood', '🩸 أول دم');
      if (num(s.kills) >= 3) give('butcher', '🗡️ سفّاح');
      if (num(s.saves) >= 1) give('lifesaver', '💉 منقذ');
      if (num(s.correctChecks) >= 1) give('hawk', '🕵️ عين الصقر');
      if (num(s.correctVotes) >= 1) give('hunter', '🎯 صياد');
      if (num(s.fooled) >= 1) give('actor', '🎭 محتال');
      if (rec.wins >= 1) give('winner', '🏆 فايز');
      if (rec.wins >= 10) give('legend', '👑 أسطورة');
      if (rec.games >= 25) give('veteran', '🎖️ محارب قديم');
      if (rec.streak >= 3) give('streak3', '🔥 مشتعل');
      if (won(p) && p.alive) give('survivor', '🛡️ صامد');

      const lv1 = levelOf(rec.xp);
      if (lv1 > lv0) out.levels.push(`⬆️ ${dname(nm, p)} وصل للمستوى ${lv1 + 1}: ${LEVELS[lv1].t}`);

      const sc = pts(p);
      if (!best || sc > best.sc) best = { p, sc, rec };
    }

    if (best && best.sc > 0) {
      best.rec.mvps += 1;
      out.mvp = `👑 *أفضل لاعب:* ${dname(nm, best.p)} (${ROLE_NAME[best.p.role] || ''})`;
      if (!best.rec.badges.mvp) {
        best.rec.badges.mvp = Date.now();
        out.badges.push(`👑 نجم المباراة — ${dname(nm, best.p)}`);
      }
    }
    saveStats(stats);
  } catch (e) { console.error('[قاتل] فشل تسجيل الإحصائيات:', e.message); }
  return out;
}

const MENU_ROWS = () => [
  row('🏆 الترتيب', cmd('ترتيب')),
  row('📜 القواعد', cmd('قواعد')),
  row('❓ المساعدة', cmd('مساعدة'))
];

async function sendBoard(chatId) {
  const bucket = loadStats()[chatId];
  const chat = isObj(bucket) ? bucket : {};
  const rows = Object.entries(chat)
    .filter(([k, r]) => !k.startsWith('__') && isObj(r))
    .map(([k, r]) => [k, { name: String(r.name || ''), wins: num(r.wins), games: num(r.games), mvps: num(r.mvps), xp: num(r.xp) }])
    .sort((a, b) => b[1].wins - a[1].wins || b[1].games - a[1].games)
    .slice(0, 10);
  if (!rows.length) return say(chatId, '🏆 مفيش نتايج لسه. العبوا الأول!', MENU_ROWS());
  const medals = ['🥇', '🥈', '🥉'];
  const lines = rows.map(([n, r], i) =>
    `${medals[i] || `${i + 1}.`} ${r.name || n.slice(-5)} — ${r.wins} فوز من ${r.games} لعبة · ${levelLine(r.xp)}${r.mvps ? ` · 👑${r.mvps}` : ''}`);
  const tot = isObj(chat.__totals) ? chat.__totals : null;
  const tail = tot ? `\n\n📊 *إجمالي الجروب:* ${num(tot.games)} لعبة — المدينة ${num(tot.town)} · القتلة ${num(tot.killer)}` : '';
  return say(chatId, `🏆 *أبطال القاتل*\n\n${lines.join('\n')}${tail}`, MENU_ROWS());
}

async function sendProfile(chatId, m) {
  const mine = idsOf(m);
  const bucket = loadStats()[chatId];
  const chat = isObj(bucket) ? bucket : {};
  let rec = null;
  for (const id of mine) if (isObj(chat[id])) { rec = playerRec(chat, id); break; }
  if (!rec || !rec.games) {
    return say(chatId, '📊 مفيش إحصائيات ليك في الجروب ده لسه.\n\nالعب أول لعبة وأنا هبدأ أحسب لك كل حاجة.', MENU_ROWS());
  }
  const rate = Math.round((rec.wins / Math.max(1, rec.games)) * 100);
  const badges = Object.keys(rec.badges || {});
  const text =
    `📊 *ملف ${rec.name || 'لاعب'}*\n\n` +
    `${levelLine(rec.xp)} · ${rec.xp} XP\n\n` +
    `🎮 ألعاب: ${rec.games}\n🏆 فوز: ${rec.wins} (${rate}%)\n🔥 سلسلة: ${rec.streak} (أطول: ${rec.best})\n` +
    `🔪 قتلات: ${rec.kills}\n💉 إنقاذ: ${rec.saves}\n🕵️ تحقيقات صح: ${rec.checks}\n🎯 أصوات صح: ${rec.correctVotes}\n👑 نجم مباراة: ${rec.mvps}` +
    `${badges.length ? `\n\n🎖️ *أوسمة (${badges.length}):*\n${BADGE_LIST.filter(b => badges.includes(b.k)).map(b => `${b.n}`).join(' · ')}` : ''}`;
  return say(chatId, text, MENU_ROWS());
}

// كل الأوسمة بأسمائها (للترتيب في الملف الشخصي)
const BADGE_LIST = [
  { k: 'firstBlood', n: '🩸 أول دم' }, { k: 'butcher', n: '🗡️ سفّاح' },
  { k: 'lifesaver', n: '💉 منقذ' }, { k: 'hawk', n: '🕵️ عين الصقر' },
  { k: 'hunter', n: '🎯 صياد' }, { k: 'actor', n: '🎭 محتال' },
  { k: 'winner', n: '🏆 فايز' }, { k: 'streak3', n: '🔥 مشتعل' },
  { k: 'survivor', n: '🛡️ صامد' }, { k: 'legend', n: '👑 أسطورة' },
  { k: 'veteran', n: '🎖️ محارب قديم' }, { k: 'mvp', n: '👑 نجم المباراة' }
];

/* ============================================================================
   الأدوار
   ============================================================================ */
function buildRoles(n) {
  const team = Math.max(1, Math.min(5, Math.floor(n / 4)));
  const roles = [];
  let killers = team;
  let framer = 0;
  if (n >= 12) { framer = 1; killers = Math.max(1, team - 1); }   // المُخادع بياخد مكان قاتل، فالعدد الكلي ثابت
  for (let i = 0; i < killers; i++) roles.push('killer');
  if (framer) roles.push('framer');
  roles.push('doctor');
  roles.push('police');
  if (n >= 6) roles.push('blocker');
  if (n >= 8) roles.push('mayor');
  if (n >= 10) roles.push('sniper');
  while (roles.length < n) roles.push('citizen');
  return shuffle(roles.slice(0, n));
}

// مين بيموت الليلة دي: القاتل، والمُخادع لو مبقاش في اللعبة قاتل غيره
function canKill(p, g) {
  if (!p || !p.alive) return false;
  if (p.role === 'killer') return true;
  if (p.role === 'framer') return !aliveOf(g).some(x => x.role === 'killer');
  return false;
}

const ROLE_BRIEF = {
  killer: `🔪 *إنت القاتل!*\n\nكل ليلة تختار واحد يموت. بالنهار إنت بريء زي أي حد، دافع عن نفسك وضلّل عليهم.\n👆 كل ليلة هيوصلك هنا في الخاص زرار بيفتح قايمة الأسامي، اضغط على ضحيتك.\n\n⚠️ محدش هيعرف دورك غيرك إنت والبوت.`,
  framer: `🎭 *إنت المُخادع!*\n\nإنت مع القتلة، بس مش بتقتل بنفسك. كل ليلة بتلبّس حد تهمة: لو الشرطي حقق معاه نفس الليلة، هيشوفه *قاتل* وهو بريء.\n👆 هيوصلك زرار في الخاص بيفتح قايمة الأسامي، اضغط على اللي عايز تلبّسه التهمة.\n\n🩸 ولو مبقاش في اللعبة قاتل غيرك، إنت بتاخد مكانه وبتبدأ تقتل.`,
  doctor: `💉 *إنت الطبيب!*\n\nكل ليلة تختار واحد تحميه. تقدر تحمي نفسك، بس مش نفس الشخص ليلتين ورا بعض.\n👆 هيوصلك زرار في الخاص بيفتح قايمة الأسامي، اضغط على اللي هتحميه.\n\nلو حميت اللي القاتل اختاره، بيعيش وتاني يوم محدش بيموت.`,
  police: `🕵️ *إنت الشرطي!*\n\nكل ليلة تختار واحد تحقق معاه، والصبح البوت يقولك في الخاص *قاتل* ولا *بريء*.\n👆 هيوصلك زرار في الخاص بيفتح قايمة الأسامي.\n\n⚠️ خد بالك: لو قلت للناس إنك الشرطي، القاتل هيجي عليك أول ليلة. وفي حد ممكن يلبّس حد تهمة ويضحك عليك.`,
  blocker: `🧪 *إنت المُنوّم!*\n\nكل ليلة بتنوّم واحد: لو عنده دور في الليل، دوره مش هيشتغل خالص الليلة دي.\n👆 هيوصلك زرار في الخاص بيفتح قايمة الأسامي.\n\n😴 لو نيّمت القاتل، مفيش حد هيموت الليلة. ولو نيّمت الطبيب، حمايته مش هتشتغل.`,
  sniper: `🎯 *إنت القنّاص!*\n\nمعاك *رصاصة واحدة* بس في اللعبة كلها. في أي ليلة تقدر تضرب واحد.\n👆 هيوصلك زرار في الخاص بيفتح قايمة الأسامي، ولو مش عايز تضرب استنى الليلة اللي بعدها (الرصاصة بتفضل معاك).\n\n⚠️ لو ضربت قاتل، تمام. لو ضربت بريء، *ضميرك هيقتلك* وتموت معاه.`,
  mayor: `👑 *إنت الحاكم!*\n\nصوتك في التصويت بحساب *صوتين*، بس بعد ما تكشف نفسك.\n👆 في الجروب وقت النقاش هتلاقي زرار *👑 اكشف نفسي* — اضغطه وكل الناس هتعرف إنك الحاكم، وصوتك يبقى بحساب 2.\n\n⚠️ خد بالك: أول ما تكشف نفسك، القتلة هيعرفوا مين يقتلوا.`,
  citizen: `👤 *إنت مواطن!*\n\nمعندكش أمر ليلي، بس صوتك هو اللي بيخرج القتلة. راقب الكلام، شكّك في اللي بيدافع بزيادة، وصوّت صح بالنهار.\n\nاتكلم في الجروب عادي وسيبهم يصدقوك.`
};

/* ============================================================================
   بناء القايمة (اللاعبين / التصويت)
   ============================================================================ */
const VERB = { kill: 'قتل', protect: 'حمايه', check: 'تحقق', sleep: 'نوم', shoot: 'ضرب', frame: 'تزوير', vote: 'صوت' };
const TYPED = { kill: 'قتل', protect: 'حماية', check: 'تحقق', sleep: 'نوم', shoot: 'ضرب', frame: 'تزوير', vote: 'صوت' };

// مين ينفع يختاره اللاعب في الاختيار ده
function eligibleTargets(g, action, player) {
  const alive = aliveOf(g);
  const me = player ? dg(player.jid) : null;
  if (action === 'kill') return alive.filter(p => teamOf(p) !== 'killer');
  if (action === 'protect') return alive.filter(p => p.jid !== (player && player.lastProtect));
  if (action === 'check') return alive.filter(p => dg(p.jid) !== me);
  if (action === 'sleep') return alive.filter(p => dg(p.jid) !== me);
  if (action === 'shoot') return alive.filter(p => dg(p.jid) !== me);
  if (action === 'frame') return alive.filter(p => teamOf(p) !== 'killer');
  if (action === 'vote') return alive;
  return [];
}

const ASK = {
  kill: '🔪 اختار ضحيتك الليلة:',
  protect: '💉 مين هتحميه الليلة؟',
  check: '🕵️ مين هتحقق معاه؟',
  sleep: '😴 مين هتنوّمه الليلة؟',
  shoot: '🎯 مين هتضربه بالرصاصة؟',
  frame: '🎭 مين هتلبّسه تهمة القتل؟',
  vote: 'اختار مين تخرجه النهاردة:'
};

function actHint(g, action, player) {
  if (action === 'protect') {
    return player && player.lastProtect
      ? '⚠️ مش هتقدر تحمي نفس الشخص ليلتين ورا بعض.'
      : '✅ تقدر تحمي نفسك.';
  }
  if (action === 'shoot') return `🔸 الرصاصة الوحيدة — لو ضربت بريء هتموت معاه.`;
  if (action === 'sleep') return '😴 اللي تنوّمه دوره الليلة مش هيشتغل.';
  if (action === 'frame') return '🎭 الشرطي هيشوف اللي تختاره *قاتل* الليلة.';
  return '';
}

/* بيبني نص الرسالة وصفوف القايمة.
   القايمة بتاخد 10 صفوف: كانديديت + صفحات (لو محتاجة) + صف تخطي في التصويت. */
function buildPick(g, player, action, page) {
  const nm = namesOf(g);
  const list = eligibleTargets(g, action, player);
  const verb = VERB[action];
  const extra = action === 'vote'
    ? [
      row('🙅 تخطي', actId(verb, g, 'skip'), 'مش عايز تخرج حد'),
      row('🔒 اقفل التصويت', cmd('اقفل'), 'للهوست بس')
    ]
    : [];

  const budget = MAX_LIST_ROWS - extra.length;
  const paging = list.length > budget;
  const per = Math.max(1, budget - (paging ? 2 : 0));
  const pageCount = Math.max(1, Math.ceil(list.length / per));
  const p = Math.min(Math.max(1, Number(page) || 1), pageCount);
  const from = (p - 1) * per;
  const slice = list.slice(from, from + per);

  const rows = slice.map((t, i) =>
    row(dname(nm, t), actId(verb, g, t.jid), `رقم ${from + i + 1}`));
  if (p > 1) rows.push(row('⬅️ الصفحة السابقة', pageId(action, g, p - 1)));
  if (p < pageCount) rows.push(row('➡️ الصفحة التالية', pageId(action, g, p + 1)));
  rows.push(...extra);

  const nums = slice.map((t, i) => `${from + i + 1}. ${dname(nm, t)}`).join('\n') || '— مفيش حد ينفع تختاره';
  const head = action === 'vote'
    ? `🗳️ *التصويت — الجولة ${g.round}*`
    : `🌙 *الليل ${g.round}*`;

  const lines = [`${head}`, '', ASK[action] || 'اختار:', nums];
  if (pageCount > 1) lines.push('', `📄 صفحة ${p} من ${pageCount}`);
  const hint = actHint(g, action, player);
  if (hint) lines.push('', hint);
  lines.push('', '👆 اضغط الزرار تحت وهتلاقي القايمة، واختار الاسم من جوّاها.');
  lines.push(`⌨️ لو القايمة مش ظاهرة: *${P()}قاتل ${TYPED[action]} [رقم]*`);

  return { text: lines.join('\n'), rows, page: p, pageCount, targets: list };
}

/* ================= الصالة ================= */
/* الصالة فيها 3 أزرار بس، بنفس الترتيب كل لعبة. */
const lobbyRows = () => [
  row('✅ انضمام', cmd('انضمام')),
  row('🎮 ابدأ اللعبة', cmd('ابدا')),
  row('🏁 إنهاء', cmd('انهاء'))
];

/* شاشة القواعد: في الصالة بتوريك أزرار الصالة، وجوّه اللعبة بتوريك أزرار اللعبة. */
const rulesRows = g => (g && g.phase !== 'lobby')
  ? [row('🎭 دوري', cmd('دوري')), row('🔪 مين عايش', cmd('مين')), row('🏁 إنهاء', cmd('انهاء'))]
  : [row('✅ انضمام', cmd('انضمام')), row('🎮 ابدأ اللعبة', cmd('ابدا')), row('🏁 إنهاء', cmd('انهاء'))];

function sendLobby(chatId, note) {
  const g = global.killerGames[chatId];
  if (!g) return Promise.resolve(false);
  const nm = namesOf(g);
  const lines = g.players.map((p, i) => `${i + 1}. ${dname(nm, p)}`).join('\n') || '— لسه محدش انضم';
  const need = MIN_PLAYERS - g.players.length;
  const head = note ? `${note}\n\n` : '';
  return say(chatId,
    `${head}🔪 *لعبة القاتل*\n\n👥 اللاعبين (${g.players.length}/${MAX_PLAYERS}):\n${lines}\n\n` +
    `${need > 0 ? (need === 1 ? '⚠️ فاضل لاعب واحد عشان نبدأ.' : `⚠️ فاضل ${need} لاعبين على الأقل عشان نبدأ.`) : '✅ العدد كفاية، الهوست بس اللي يضغط ابدأ.'}\n` +
    `👆 اضغط الزرار.\n📜 القواعد: ${P()}قاتل قواعد`,
    lobbyRows(), { mode: 'buttons' });
}

/* ================= بدء اللعبة ================= */
async function startGame(chatId) {
  const g = global.killerGames[chatId];
  if (!g) return;
  if (g.phase !== 'lobby') return say(chatId, '⚠️ اللعبة شغالة بالفعل.');
  if (g.players.length < MIN_PLAYERS) {
    return say(chatId, `❌ لازم ${MIN_PLAYERS} لاعبين على الأقل.\n👥 العدد الحالي: ${g.players.length}`, lobbyRows(), { mode: 'buttons' });
  }
  clearTimers(chatId);
  g.phase = 'roles';
  g.phaseAt = Date.now();
  g.round = 0;
  g.votes = {};
  g.night = null;
  g.log = [];
  g.pendingOut = null;
  g.updated = Date.now();

  const roles = buildRoles(g.players.length);
  g.players.forEach((p, i) => {
    p.role = roles[i];
    p.alive = true;
    p.deadRound = null;
    p.lastProtect = null;
    p.revealed = false;
    p.bullets = p.role === 'sniper' ? 1 : 0;
    p.g = { kills: 0, saves: 0, correctChecks: 0, correctVotes: 0, fooled: 0 };
  });

  const killers = g.players.filter(p => teamOf(p) === 'killer');
  const nm = namesOf(g);
  const names = g.players.map(p => dname(nm, p)).join(' — ');

  // الأدوار بتروح في الخاص بالتوازي، وكل رسالة عليها مهلة عشان حد مفتحش البوت
  // ما يوقفش اللعبة كلها.
  const sent = await Promise.all(g.players.map(async p => {
    let text = ROLE_BRIEF[p.role] || ROLE_BRIEF.citizen;
    if (teamOf(p) === 'killer' && killers.length > 1) {
      text += `\n\n🩸 *شركاؤك في الدم:*\n${killers.filter(k => k !== p).map(k => `• ${dname(nm, k)} (${ROLE_NAME[k.role]})`).join('\n')}\nاتفقوا مع بعض على الضحية، وكل واحد فيكم يختار من القايمة بتاعته.`;
    }
    const ok = await dm(p.jid, `🎭 *اللعبة بدأت*\n\n${text}`);
    return { p, ok };
  }));
  const missed = sent.filter(x => !x.ok).map(x => dname(nm, x.p));

  await say(chatId,
    `🎭 *تم توزيع الأدوار!*\n\n👥 اللاعبين (${g.players.length}):\n${names}\n\n📩 كل واحد فيكم استلم دوره في *الخاص* من البوت، ومحدش بيشوف دور حد تاني.\nلو رسالة الدور مجاتلكش، اضغط *دوري* تحت.` +
    `${missed.length ? `\n\n⚠️ الرسالة مجاتش لـ: ${missed.join('، ')} — كل واحد فيهم يفتح الخاص ويضغط *دوري*.` : ''}` +
    `\n\n🌙 أول ليل هيبدأ بعد ${Math.round(START_MS / 1000)} ثواني...`,
    [row('🎭 دوري', cmd('دوري')), row('🔪 مين عايش', cmd('مين')), row('📜 القواعد', cmd('قواعد'))],
    { mode: 'buttons' });
  schedule(chatId, 'start', START_MS, () => startNight(chatId), g.token);
}

/* ============================================================================
   الليل
   ============================================================================ */
// كل اللي عنده دور ليلي في اللعبة دي (واللي المفروض يستنى اختياره)
function nightActors(g) {
  const alive = aliveOf(g);
  const list = [];
  for (const p of alive.filter(x => canKill(x, g))) list.push({ p, action: 'kill' });
  const one = (role, action) => {
    const p = alive.find(x => x.role === role);
    if (p) list.push({ p, action });
  };
  one('doctor', 'protect');
  one('police', 'check');
  one('blocker', 'sleep');
  const snp = alive.find(x => x.role === 'sniper');
  if (snp && num(snp.bullets) > 0) list.push({ p: snp, action: 'shoot' });
  const frm = alive.find(x => x.role === 'framer');
  if (frm && !canKill(frm, g)) list.push({ p: frm, action: 'frame' });
  return list;
}

const chosenOf = (n, action, p) => (action === 'kill' ? n.kill[dg(p.jid)] : n[action]);

/* الليل بيخلص لما كل اللي عنده دور يليلي يبقى خلّص: يا إما اختار، يا إما
   اتقاله إن مفيش حد ينفع يختاره، يا إما رسالته فشلت ووصلتلهش. */
function nightReady(g) {
  const n = g.night;
  if (!n) return false;
  const done = n.done || new Set();
  for (const a of nightActors(g)) {
    if (done.has(dg(a.p.jid))) continue;
    if (!chosenOf(n, a.action, a.p)) return false;
  }
  return true;
}

/* لو الكل خلص بدري، بنستنى لحد NIGHT_MIN_MS الأول، عشان طول الليل ميبقاش
   إشارة بتقول للجروب إن الطبيب أو الشرطي ماتوا. */
function nightSettle(chatId) {
  const g = global.killerGames[chatId];
  if (!g || g.phase !== 'night' || !g.night) return;
  if (!nightReady(g)) return;
  const wait = Math.max(0, NIGHT_MIN_MS - (Date.now() - (g.night.startedAt || 0)));
  if (wait <= 0) return resolveNight(chatId, 'ready');
  schedule(chatId, 'nightmin', wait, () => resolveNight(chatId, 'ready'), g.token);
}

async function startNight(chatId) {
  const g = global.killerGames[chatId];
  if (!g || g.phase === 'lobby' || g.phase === 'night' || g.phase === 'dawn') return;
  clearTimers(chatId);
  g.round++;
  g.phase = 'night';
  g.phaseAt = Date.now();
  g.votes = {};
  g.night = { kill: {}, protect: null, check: null, sleep: null, shoot: null, frame: null, done: new Set(), startedAt: Date.now() };
  g.updated = Date.now();

  // لو مبقاش فيه غير القتلة، اللعبة خلصت خلاص
  const early = checkWin(g);
  if (early) return finish(chatId, early, g.token);

  const alive = aliveOf(g);
  const secs = Math.round(NIGHT_MS / 1000);
  await say(chatId,
    `🌙 *الليل ${g.round}* 🌙\n\nالجروب كله بينام... 😴\nاللي معاه دور في الليل هيلاقي رسالة من البوت في الخاص، فيها زرار واحد بيفتح قايمة الأسامي.\n\n⏳ عندكم ${secs} ثانية بالكتير.`);

  const open = async (p, action) => {
    const d = buildPick(g, p, action);
    if (!d.targets.length) {
      // مفيش حد ينفع يختاره: بنقوله ونعتبره خلّص بدل ما الليل يستنى فيه
      g.night.done.add(dg(p.jid));
      await dm(p.jid, `🌙 الليلة مفيش حد ينفع تختاره${action === 'protect' ? '\n(مش ينفع تحمي نفس الشخص ليلتين ورا بعض)' : ''}.\n\nاستنى الصبح.`);
      return;
    }
    const ok = await dm(p.jid, `${d.text}\n⏳ عندك ${secs} ثانية بالكتير.`, d.rows, { mode: 'list' });
    if (!ok) g.night.done.add(dg(p.jid));   // رسالته وصلت ولا لأ، مش هنستنى فيه
  };

  await Promise.all(nightActors(g).map(a => open(a.p, a.action)));

  if (nightReady(g)) return nightSettle(chatId);
  schedule(chatId, 'night', NIGHT_MS, () => resolveNight(chatId, 'timeout'), g.token);
}

/* ============================================================================
   اختيارات الليل (من الخاص) — كلها من قايمة، ونفس الحمايات للأرقام المكتوبة
   ============================================================================ */
function findTarget(list, arg, nm) {
  const raw = toLatin(String(arg || '')).trim();
  const num = parseInt(raw.replace(/[^0-9]/g, ''), 10);
  if (!isNaN(num) && num >= 1 && num <= list.length) return list[num - 1];
  const name = norm(raw);
  if (!name) return null;
  const exact = list.find(p => norm(pName(p)) === name || norm(dname(nm, p)) === name);
  if (exact) return exact;
  const part = list.filter(p => norm(dname(nm, p)).includes(name));
  return part.length === 1 ? part[0] : null;
}

const ROLE_AR = {
  killer: 'القاتل', framer: 'المُخادع', doctor: 'الطبيب', police: 'الشرطي',
  blocker: 'المُنوّم', sniper: 'القنّاص', mayor: 'الحاكم', citizen: 'المواطن'
};

// هل اللاعب ده مسموح له يعمل الاختيار ده؟
function allowedAction(g, me, action) {
  if (action === 'kill') return canKill(me, g);
  if (action === 'frame') return me.role === 'framer' && !canKill(me, g);
  if (action === 'shoot') return me.role === 'sniper' && num(me.bullets) > 0;
  return me.role === { protect: 'doctor', check: 'police', sleep: 'blocker' }[action];
}

const NEED_ROLE = { protect: 'doctor', check: 'police', sleep: 'blocker', shoot: 'sniper', frame: 'framer', kill: 'killer' };

// بنبعت الاختيار من أول وجديد (بعد زرار قديم أو اختيار مش متاح)
async function resendPick(chatId, player, action, note) {
  const g = global.killerGames[chatId];
  if (!g || g.phase !== 'night') return dm(player.jid, note || '⌛ الليل خلص.');
  const d = buildPick(g, player, action);
  if (!d.targets.length) return dm(player.jid, `${note ? `${note}\n\n` : ''}⚠️ مفيش حد متاح تختاره.`);
  return dm(player.jid, `${note ? `${note}\n\n` : ''}${d.text}`, d.rows, { mode: 'list' });
}

async function nightAction(chatId, player, action, arg, m) {
  const g = global.killerGames[chatId];
  if (!g) return dm(player.jid, '⌛ اللعبة دي خلصت أو اتلغت.');

  // حماية 1: المرحلة
  if (g.phase !== 'night') {
    return dm(player.jid, `⌛ مفيش ليل شغال دلوقتي (${phaseWord(g.phase)}). استنى البوت يبعتلك في الليل.`);
  }

  // حماية 2: اللاعب لسه في اللعبة
  const me = g.players.find(p => p.jid === player.jid);
  if (!me || !me.alive) return dm(player.jid, '⛔ إنت بره اللعبة، مش بتختار تاني.');

  // حماية 3: الدور (المُخادع اللي بقى لوحده بيقتل بدل ما يزيّف)
  if (!allowedAction(g, me, action)) {
    if (action === 'frame' && canKill(me, g)) {
      return resendPick(chatId, me, 'kill', '🩸 مبقاش في اللعبة قاتل غيرك، فإنت اللي بتقتل دلوقتي. اختار ضحيتك:');
    }
    if (action === 'kill' && me.role === 'framer') {
      return resendPick(chatId, me, 'frame', '🎭 لسه في قتلة معاك، فشغلك إنك تلبّس حد تهمة. اختار:');
    }
    return dm(player.jid, `⛔ إنت مش ${ROLE_AR[NEED_ROLE[action]] || 'صاحب الدور ده'}، الاختيار ده مش ليك.`);
  }

  const picked = parsePick(arg);

  // حماية 4: زرار من لعبة قديمة
  if (picked && picked.token !== g.token) {
    return dm(player.jid, '⌛ الاختيار ده من لعبة قديمة خلصت. هتلاقي القايمة الجديدة في آخر رسالة من البوت.');
  }

  // حماية 5: زرار من جولة قديمة
  if (picked && picked.round !== g.round) {
    return resendPick(chatId, me, action,
      `⌛ الاختيار ده من جولة قديمة (جولة ${picked.round}) والجولة الشغالة ${g.round}.`);
  }

  const nm = namesOf(g);
  const targets = eligibleTargets(g, action, me);
  let t = null;

  if (picked) {
    if (picked.target === 'skip') {
      return dm(player.jid, '⚠️ مفيش تخطي في الليل. لازم تختار حد من القايمة.');
    }
    t = targets.find(p => dg(p.jid) === picked.target);
    if (!t) {
      // حماية 6: اللاعب خرج / مش متاح
      const any = g.players.find(p => dg(p.jid) === picked.target);
      const why = !any ? 'اللاعب ده مش في اللعبة.'
        : !any.alive ? `*${dname(nm, any)}* خرج من اللعبة خلاص، مش ينفع تختاره.`
          : action === 'protect' && any.jid === me.lastProtect ? `*${dname(nm, any)}* حميته الليلة اللي فاتت، مش ينفع تحميه ليلتين ورا بعض.`
            : (action === 'check' || action === 'sleep' || action === 'shoot') && any.jid === me.jid ? 'مش ينفع تختار نفسك.'
              : `*${dname(nm, any)}* مش متاح ليك الليلة.`;
      return resendPick(chatId, me, action, `⚠️ ${why}`);
    }
  } else {
    // آخر حل: الاختيار بالرقم المكتوب
    t = findTarget(targets, arg, nm);
    if (!t) {
      const d = buildPick(g, me, action);
      return dm(player.jid, `⚠️ مفيش لاعب بالرقم أو الاسم ده.\n\n${d.text}`, d.rows, { mode: 'list' });
    }
  }

  const nm2 = namesOf(g);
  // شركاء لسه ما اختاروش (مش مجرد موجودين) — عشان الرسالة تبقى صح
  const others = aliveOf(g).filter(p => canKill(p, g) && p.jid !== me.jid &&
    !g.night.kill[dg(p.jid)] && !(g.night.done || new Set()).has(dg(p.jid))).length;

  if (action === 'kill') {
    const prev = g.night.kill[dg(me.jid)];
    if (prev === t.jid) {
      return dm(player.jid, `✅ اختيارك اتسجل خلاص: *${dname(nm2, t)}*.\n\n${others ? 'استنى باقي الشركاء يختاروا.' : 'استنى الصبح...'}`);
    }
    g.night.kill[dg(me.jid)] = t.jid;
    g.updated = Date.now();
    await dm(me.jid, `✅ *اتسجل.* الضحية: *${dname(nm2, t)}*${prev ? '\n🔄 غيّرت اختيارك.' : ''}\n\n${others ? 'استنى باقي الشركاء يختاروا.' : 'استنى الصبح...'}`);
  } else if (action === 'protect') {
    if (g.night.protect === t.jid) return dm(player.jid, `✅ اختيارك اتسجل خلاص: هتحمي *${dname(nm2, t)}* الليلة.`);
    const prev = g.night.protect;
    g.night.protect = t.jid;
    g.updated = Date.now();
    await dm(me.jid, `✅ *اتسجل.* هتحمي *${dname(nm2, t)}* الليلة.${prev ? '\n🔄 غيّرت اختيارك.' : ''}`);
  } else if (action === 'check') {
    if (g.night.check === t.jid) return dm(player.jid, `✅ حققت مع *${dname(nm2, t)}* خلاص الليلة. النتيجة هتوصلك الصبح.`);
    g.night.check = t.jid;
    g.updated = Date.now();
    await dm(me.jid, `✅ *اتسجل.* هتحقق مع *${dname(nm2, t)}* الليلة.\n\n🌅 النتيجة هتوصلك هنا الصبح — عشان محدش يلعب بمعلومة قبل وقتها.`);
  } else if (action === 'sleep') {
    if (g.night.sleep === t.jid) return dm(player.jid, `✅ نيّمت *${dname(nm2, t)}* خلاص الليلة.`);
    g.night.sleep = t.jid;
    g.updated = Date.now();
    await dm(me.jid, `✅ *اتسجل.* هتنوّم *${dname(nm2, t)}* الليلة.\n\n😴 لو كان عنده دور في الليل، دوره مش هيشتغل.`);
  } else if (action === 'shoot') {
    if (g.night.shoot === t.jid) return dm(player.jid, `✅ الرصاصة متوجهة لـ *${dname(nm2, t)}* خلاص.`);
    g.night.shoot = t.jid;
    g.updated = Date.now();
    await dm(me.jid, `🎯 *الرصاصة اتوجهت.* الهدف: *${dname(nm2, t)}*.\n\n⚠️ لو طلع بريء، ضميرك هيقتلك. ومش هتاخد رصاصة تانية في اللعبة دي.`);
  } else if (action === 'frame') {
    if (g.night.frame === t.jid) return dm(player.jid, `✅ لبّست *${dname(nm2, t)}* التهمة خلاص الليلة.`);
    g.night.frame = t.jid;
    g.updated = Date.now();
    await dm(me.jid, `🎭 *التهمة اتلبّست.* *${dname(nm2, t)}* هيبان قاتل لو الشرطي حقق معاه الليلة.`);
  }

  const cur = global.killerGames[chatId];
  if (cur && cur.phase === 'night') return nightSettle(chatId);
}

/* ================= نهاية الليل ================= */
function checkWin(g) {
  const alive = aliveOf(g);
  const kt = alive.filter(p => teamOf(p) === 'killer').length;
  if (!kt) return 'town';
  if (kt >= alive.length - kt) return 'killer';
  return null;
}

// خروج لاعب بالليل أو بالتصويت: بنعلن، وبنبعتهوله في الخاص، وبنشوف اللعبة خلصت ولا لأ
async function killPlayer(chatId, p, reason) {
  const g = global.killerGames[chatId];
  if (!g || !g.players.includes(p)) return;   // اللعبة اتغيرت أو اللاعب مش فيها
  p.alive = false;
  p.deadRound = g ? g.round : p.deadRound;
  if (g) g.updated = Date.now();
  await dm(p.jid, `⚫ *خرجت من اللعبة.*\n\n${reason}\n\nمتكلمش في الجروب ومتصوّتش، بس إنت لسه شايف كل حاجة.`);
}

async function resolveNight(chatId, reason) {
  const g = global.killerGames[chatId];
  if (!g || g.phase !== 'night' || !g.night) return;
  clearTimers(chatId);
  g.phase = 'dawn';
  g.phaseAt = Date.now();
  g.updated = Date.now();

  const nm = namesOf(g);
  const alive = aliveOf(g);
  const n = g.night;

  // 1) المُنوّم: اللي اتنوّم دوره مش بيشتغل خالص (ومش بينوّم نفسه)
  const blk = alive.find(p => p.role === 'blocker');
  const sleptJid = blk && n.sleep ? n.sleep : null;
  const isSlept = p => !!(sleptJid && p.jid === sleptJid);

  // 2) الطبيب
  const doc = alive.find(p => p.role === 'doctor' && !isSlept(p));
  if (doc && n.protect) doc.lastProtect = n.protect;
  const protectedJid = doc && n.protect ? n.protect : null;

  // 3) القتلة (اللي اتنوّم منهم اختياره بيسقط)
  const killerActors = alive.filter(p => canKill(p, g) && !isSlept(p));
  const killVotes = killerActors.map(p => n.kill[dg(p.jid)]).filter(Boolean);

  // لو القاتل ماختارش في وقته، بنختار عنه عشوائي عشان اللعبة متقفش
  if (!killVotes.length && killerActors.length) {
    const options = alive.filter(p => teamOf(p) !== 'killer');
    if (options.length) {
      const auto = options[Math.floor(Math.random() * options.length)].jid;
      n.kill[dg(killerActors[0].jid)] = auto;
      killVotes.push(auto);
    }
  }

  const counts = {};
  for (const v of killVotes) {
    if (!v) continue;
    counts[v] = (counts[v] || 0) + 1;
  }
  let victimJid = null;
  const entries = Object.entries(counts);
  if (entries.length) {
    // الأغلبية بتكسب، ولو القتلة اختلفوا بالتساوي بنختار عشوائي بين اختياراتهم
    const max = Math.max(...entries.map(e => e[1]));
    const top = entries.filter(e => e[1] === max).map(e => e[0]);
    victimJid = top[Math.floor(Math.random() * top.length)];
  }
  const victim = victimJid ? g.players.find(p => p.jid === victimJid) : null;
  const savedByDoc = !!(victim && protectedJid === victim.jid);

  // 4) القنّاص
  const snp = alive.find(p => p.role === 'sniper');
  let shotVictim = null;
  let guilt = false;
  if (snp && n.shoot && !isSlept(snp) && num(snp.bullets) > 0) {
    snp.bullets = num(snp.bullets) - 1;
    const t = g.players.find(p => p.jid === n.shoot && p.alive);
    if (t) {
      shotVictim = t;
      if (teamOf(t) === 'town') guilt = true;
    }
  }
  const shotSaved = !!(shotVictim && protectedJid === shotVictim.jid);

  // 5) المُخادع: الشرطي هيشوف اللي اتلبّس تهمة قاتل
  const frm = alive.find(p => p.role === 'framer' && !isSlept(p));
  const framedJid = frm && n.frame ? n.frame : null;

  // 6) الشرطي — النتيجة بتتحسب هنا وبتوصل في الخاص الصبح
  const cop = alive.find(p => p.role === 'police');
  let copText = '';
  if (cop && n.check) {
    if (isSlept(cop)) {
      copText = `😴 *حد نيّمك الليلة*، ومقدرتش تحقق مع حد. مفيش نتيجة النهاردة.`;
    } else {
      const t = g.players.find(p => p.jid === n.check);
      const trulyKiller = !!t && teamOf(t) === 'killer';
      const shownKiller = trulyKiller || (framedJid && framedJid === n.check);
      if (trulyKiller) cop.g.correctChecks = num(cop.g.correctChecks) + 1;
      // المُخادع نجح في تضليل الشرطي
      if (!trulyKiller && framedJid === n.check && frm && frm.g) frm.g.fooled = num(frm.g.fooled) + 1;
      copText = shownKiller
        ? `🚨 *نتيجة التحقيق:* *${t ? dname(nm, t) : '—'}* 🔪 *قاتل!*\n\nدلوقتي إنت عارف. المشكلة إنك لازم تقنع الباقي من غير ما القاتل يعرف إنك الشرطي.`
        : `✅ *نتيجة التحقيق:* *${t ? dname(nm, t) : '—'}* بريء، مش من القتلة.\n\nسجّلها عندك، وهتفيدك في التصويت.`;
    }
  }

  // 7) الموتى
  const deaths = [];
  const addDeath = (p, how) => {
    if (!p || deaths.some(d => d.p === p)) return;
    deaths.push({ p, how });
  };
  if (victim && !savedByDoc) addDeath(victim, 'killer');
  if (shotVictim && !shotSaved) addDeath(shotVictim, 'shot');
  if (guilt) addDeath(snp, 'guilt');

  // إحصائيات: القتلة اللي اختيارهم نزل على الضحية، والطبيب اللي أنقذ
  if (victim && !savedByDoc) {
    const credited = killerActors.find(p => n.kill[dg(p.jid)] === victim.jid);
    if (credited && credited.g) credited.g.kills = num(credited.g.kills) + 1;
  }
  if (victim && savedByDoc && doc && doc.g) doc.g.saves = num(doc.g.saves) + 1;
  if (shotVictim && shotSaved && doc && doc.g) doc.g.saves = num(doc.g.saves) + 1;
  if (shotVictim && !shotSaved && teamOf(shotVictim) === 'killer' && snp && snp.g) snp.g.kills = num(snp.g.kills) + 1;

  // 8) إعلان الصبح
  const lines = [`☀️ *الصبح ${g.round}*`, ''];
  if (!deaths.length) {
    if (victim || shotVictim) {
      lines.push('💉 حد حاول يقتل الليلة، بس الطبيب كان صاحي ولحّق الضحية في آخر لحظة.', '', 'محدش مات... النهاردة الكل هيتناقش بجد. 😐');
    } else {
      lines.push('عدّت الليلة على خير... محدش مات. 🤷', '', 'خلوا عينكم على بعض، في حد فيكم ساكت أكتر من اللازم.');
    }
  } else {
    lines.push(deaths.length === 1 ? '💀 *مات الليلة:*' : `💀 *الموتى الليلة (${deaths.length}):*`);
    for (const d of deaths) {
      lines.push(`• *${dname(nm, d.p)}* — دوره كان: *${ROLE_NAME[d.p.role] || ''}*`);
      if (g.log) g.log.push(`☀️ ل${g.round}: مات ${dname(nm, d.p)} (${ROLE_STRIP[d.p.role] || ''})`);
    }
    if (guilt) lines.push('', '🎯 القنّاص ضرب حد بريء، وضميره قتله وخرج معاه.');
    if (savedByDoc || shotSaved) lines.push('', '💉 الطبيب لحّق واحد قبل ما يموت.');
    lines.push('', '⚫ اللي مات مش بيتكلم تاني، بس بيقدر يتابع.');
  }
  await say(chatId, lines.join('\n'), [row('🔪 مين عايش', cmd('مين'))], { mentions: deaths.map(d => d.p.jid) });

  // 9) الخاص: نتيجة الشرطي + رسالة الخروج
  if (cop && copText) await dm(cop.jid, `🕵️ *الصبح ${g.round}*\n\n${copText}`);
  for (const d of deaths) {
    const why = d.how === 'guilt' ? 'ضربت حد بريء وضميرك قتلك.'
      : d.how === 'shot' ? 'القنّاص ضربك بالرصاصة.'
        : 'القاتل وصلك الليلة.';
    await killPlayer(chatId, d.p, why);
  }

  const win = checkWin(g);
  if (win) return finish(chatId, win, g.token);
  return startDay(chatId);
}

const ROLE_STRIP = {
  killer: 'قاتل', framer: 'مخادع', doctor: 'طبيب', police: 'شرطي',
  blocker: 'منوّم', sniper: 'قنّاص', mayor: 'حاكم', citizen: 'مواطن'
};

/* ============================================================================
   النهار والنقاش
   ============================================================================ */
const DAY_PROMPTS = [
  'مين اللي كان ساكت زيادة؟ الساكت في العادة عنده حاجة يخبيها.',
  'مين اللي دافع عن نفسه بزيادة؟ اللي بيبرر كتير غالباً عنده سبب.',
  'مين اللي غيّر كلامه من أول النهار؟ راجعوا اللي قاله.',
  'مين اللي بدأ اتهام من غير دليل؟ ممكن يكون بيوجه الشك بعيد عن نفسه.',
  'مين اللي واقف على الحياد ومش عايز يصوّت حد؟',
  'اللي بيقول "أنا مواطن" بسرعة أكتر من اللازم... بصوا عليه.'
];

async function startDay(chatId) {
  const g = global.killerGames[chatId];
  if (!g || g.phase === 'lobby') return;
  clearTimers(chatId);
  g.phase = 'day';
  g.phaseAt = Date.now();
  g.votes = {};
  g.updated = Date.now();
  const alive = aliveOf(g);
  if (alive.length <= 1) return finish(chatId, checkWin(g) || 'town', g.token);

  const nm = namesOf(g);
  const hostOnly = 'الهوست يقدر يفتح التصويت بدري.';
  await say(chatId,
    `🗣️ *النهار ${g.round}*\n\n👥 العايشين (${alive.length}):\n${numbered(alive, nm)}\n\n` +
    `⏳ عندكم ${Math.round(DAY_MS / 1000)} ثانية نقاش.\n${rot(DAY_PROMPTS, g.round)}\n\n` +
    `🗳️ بعد النقاش هفتح التصويت بقايمة فيها الأسامي. ${hostOnly}`,
    [
      row('🗳️ ابدأ التصويت', cmd('بدري')),
      row('👑 اكشف نفسي', cmd('اكشف')),
      row('🔪 مين عايش', cmd('مين'))
    ], { mode: 'buttons' });
  schedule(chatId, 'day', DAY_MS, () => startVote(chatId), g.token);
}

/* ============================================================================
   التصويت — قايمة واحدة فيها الأسامي + تخطي
   ============================================================================ */
async function startVote(chatId, page) {
  const g = global.killerGames[chatId];
  if (!g) return;
  if (!page) {
    if (g.phase !== 'day') return;
    clearTimers(chatId);
    g.phase = 'vote';
    g.phaseAt = Date.now();
    g.votes = {};
    g.updated = Date.now();
    schedule(chatId, 'vote', VOTE_MS, () => tallyVotes(chatId), g.token);
    if (VOTE_MS > VOTE_WARN_MS + 5000) {
      schedule(chatId, 'votewarn', VOTE_MS - VOTE_WARN_MS, () => {
        const cur = global.killerGames[chatId];
        if (!cur || cur.phase !== 'vote') return;
        const left = aliveOf(cur).filter(p => !cur.votes[dg(p.jid)]).length;
        return say(chatId, `⏳ *فاضل ${Math.round(VOTE_WARN_MS / 1000)} ثواني* على قفل التصويت.${left ? `\n👀 لسه ${left} مصوّتوش.` : '\n✅ الكل صوّت.'}`);
      }, g.token);
    }
  } else if (g.phase !== 'vote') {
    return;
  }
  const secs = Math.round(VOTE_MS / 1000);
  const d = buildPick(g, null, 'vote', page || 1);
  return say(chatId,
    `${d.text}\n\n⏳ ${secs} ثانية، والأصوات بتتغير لحد آخر لحظة.`,
    d.rows, { mode: 'list' });
}

const voteWeight = p => (p && p.role === 'mayor' && p.revealed ? 2 : 1);

async function castVote(chatId, voter, arg, m) {
  const g = global.killerGames[chatId];
  if (!g) return say(chatId, '⌛ مفيش لعبة شغالة.');
  if (g.phase !== 'vote') return say(chatId, `⌛ مفيش تصويت شغال دلوقتي (${phaseWord(g.phase)}).`);

  const alive = aliveOf(g);
  const me = alive.find(p => p.jid === voter.jid || dg(p.jid) === dg(voter.jid));
  if (!me) {
    const was = g.players.find(p => p.jid === voter.jid || dg(p.jid) === dg(voter.jid));
    return say(chatId, was
      ? '⚫ إنت خرجت من اللعبة، مش بتصوّت تاني. تقدر تتابع بس.'
      : '👀 إنت مش في اللعبة دي، مش بتصوّت.');
  }

  const picked = parsePick(arg);
  const nm = namesOf(g);

  // حماية: زرار من لعبة قديمة
  if (picked && picked.token !== g.token) {
    return say(chatId, `⌛ القايمة دي من لعبة قديمة خلصت.\n\nاكتب *${P()}قاتل صوت* عشان تطلعلك قايمة التصويت الحالية.`);
  }

  // حماية: زرار من جولة قديمة
  if (picked && picked.round !== g.round) {
    return say(chatId, `⌛ ضغطتك من جولة قديمة (جولة ${picked.round}) والجولة الشغالة ${g.round}.\n\nاكتب *${P()}قاتل صوت* عشان تطلعلك قايمة التصويت الجديدة.`);
  }

  // مفيش اختيار: بنبعت القايمة نفسها
  const word = norm(arg);
  if (!picked && !word) {
    const d = buildPick(g, null, 'vote');
    return say(chatId, `🗳️ اختار من القايمة:\n\n${d.text}`, d.rows, { mode: 'list' });
  }

  // تخطي
  if ((picked && picked.target === 'skip') || (!picked && (word === 'تخطي' || word === 'skip' || word === '0'))) {
    if (g.votes[dg(me.jid)] === 'skip') return react(chatId, m, '👍');
    g.votes[dg(me.jid)] = 'skip';
    g.updated = Date.now();
    react(chatId, m, '👍');
  } else {
    const t = picked
      ? alive.find(p => dg(p.jid) === picked.target)
      : findTarget(alive, arg, nm);

    // حماية: اللاعب خرج أو مش موجود
    if (!t) {
      const gone = picked ? g.players.find(p => dg(p.jid) === picked.target) : null;
      const why = gone && !gone.alive ? `*${dname(nm, gone)}* خرج من اللعبة خلاص.` : 'مفيش لاعب بالرقم أو الاسم ده.';
      const d = buildPick(g, null, 'vote');
      return say(chatId, `⚠️ ${why}\n\n${d.text}`, d.rows, { mode: 'list' });
    }
    // حماية: تصويت على نفسك
    if (t.jid === me.jid) {
      const d = buildPick(g, null, 'vote');
      return say(chatId, `⚠️ متقدرش تصوّت على نفسك 😄\n\n${d.text}`, d.rows, { mode: 'list' });
    }

    if (g.votes[dg(me.jid)] === t.jid) return react(chatId, m, '👍');
    g.votes[dg(me.jid)] = t.jid;
    g.updated = Date.now();
    react(chatId, m, '👍');
  }

  const cur = global.killerGames[chatId];
  if (cur && cur.phase === 'vote') {
    const all = aliveOf(cur).every(p => cur.votes[dg(p.jid)]);
    if (all) return tallyVotes(chatId);
  }
}

async function tallyVotes(chatId) {
  const g = global.killerGames[chatId];
  if (!g || g.phase !== 'vote') return;
  clearTimers(chatId);
  g.phase = 'counting';
  g.phaseAt = Date.now();
  g.updated = Date.now();

  const nm = namesOf(g);
  const alive = aliveOf(g);
  const votes = g.votes || {};
  const counts = {};
  let skipped = 0;
  for (const [voterKey, targetJid] of Object.entries(votes)) {
    // اللي خرج أو اتشال من اللعبة صوته بيسقط
    const voter = alive.find(p => dg(p.jid) === voterKey);
    if (!voter) continue;
    if (targetJid === 'skip') { skipped++; continue; }
    const t = alive.find(p => p.jid === targetJid);
    if (!t) continue;
    const key = dg(t.jid);
    counts[key] = counts[key] || { p: t, n: 0, voters: [] };
    counts[key].n += voteWeight(voter);
    counts[key].voters.push(dname(nm, voter));
  }

  const rows = Object.values(counts).sort((a, b) => b.n - a.n);
  const voteWord = n => (n === 1 ? 'صوت' : n === 2 ? 'صوتين' : n <= 10 ? 'أصوات' : 'صوت');
  let board = rows.map(r => `• *${dname(nm, r.p)}* — ${r.n} ${voteWord(r.n)} (${r.voters.join('، ')})`).join('\n');
  if (skipped) board += `${board ? '\n' : ''}• تخطي — ${skipped}`;
  if (!board) board = '— محدش صوّت';

  if (!rows.length) {
    await say(chatId, `🗳️ *نتيجة التصويت:*\n${board}\n\n😐 محدش صوّت على حد. محدش بيخرج، والليل جاي.`);
    return startNight(chatId);
  }

  const top = rows[0];
  const tied = rows.filter(r => r.n === top.n);
  if (tied.length > 1) {
    await say(chatId, `🗳️ *نتيجة التصويت:*\n${board}\n\n⚖️ تعادل! ${tied.map(r => `*${dname(nm, r.p)}*`).join(' و ')} عليهم نفس الأصوات، ومحدش بيخرج.\n\n🌙 الليل جاي...`);
    return startNight(chatId);
  }

  // إحصائيات: مين صوّت صح (على حد من فريق القتلة)
  if (teamOf(top.p) === 'killer') {
    for (const voterKey of Object.keys(votes)) {
      if (votes[voterKey] !== top.p.jid) continue;
      const vp = alive.find(p => dg(p.jid) === voterKey);
      if (vp && vp.g) vp.g.correctVotes = num(vp.g.correctVotes) + 1;
    }
  }

  // كلمة أخيرة قبل كشف الدور
  g.pendingOut = top.p.jid;
  g.phase = 'lastwords';
  g.phaseAt = Date.now();
  g.updated = Date.now();
  if (g.log) g.log.push(`🗳️ ن${g.round}: الجروب اختار ${dname(nm, top.p)} (${top.n} صوت)`);
  await say(chatId,
    `🗳️ *نتيجة التصويت:*\n${board}\n\n⚖️ الجروب قرر يخرج *${dname(nm, top.p)}*.\n\n` +
    `🗣️ عنده ${Math.round(LAST_WORDS_MS / 1000)} ثانية يقول كلمته الأخيرة قبل ما نكشف دوره — سمعوه كويس، ممكن يقول حاجة تغيّر رأيكم.`,
    [row('🔪 مين عايش', cmd('مين'))], { mentions: [top.p.jid] });
  schedule(chatId, 'lastwords', LAST_WORDS_MS, () => finishLastWords(chatId), g.token);
}

async function finishLastWords(chatId) {
  const g = global.killerGames[chatId];
  if (!g || g.phase !== 'lastwords') return;
  clearTimers(chatId);
  const jid = g.pendingOut;
  g.pendingOut = null;
  const p = g.players.find(x => x.jid === jid);
  g.phase = 'counting';
  g.phaseAt = Date.now();
  g.updated = Date.now();
  if (!p || !p.alive) {
    const win0 = checkWin(g);
    if (win0) return finish(chatId, win0, g.token);
    return startNight(chatId);
  }
  const nm = namesOf(g);
  await say(chatId,
    `🎴 *${dname(nm, p)}* خرج من اللعبة.\n${REVEAL_ROLE_ON_DEATH ? `دوره كان: *${ROLE_NAME[p.role] || ''}*` : ''}`,
    [row('🔪 مين عايش', cmd('مين'))], { mentions: [p.jid] });
  await killPlayer(chatId, p, 'الجروب صوّت عليك وخرجت.');

  const win = checkWin(g);
  if (win) return finish(chatId, win, g.token);
  return startNight(chatId);
}

/* ================= نهاية اللعبة ================= */
async function finish(chatId, winner, token) {
  const g = global.killerGames[chatId];
  if (!g) return;
  if (token && g.token !== token) return;   // لعبة تانية بقت شغالة في نفس الجروب
  clearTimers(chatId);
  const nm = namesOf(g);
  const killers = g.players.filter(p => teamOf(p) === 'killer');
  const rec = recordGame(chatId, g, winner);
  const list = g.players.map(p => `${p.alive ? '🟢' : '⚫'} ${dname(nm, p)} — ${ROLE_NAME[p.role] || ''}`).join('\n');
  const recap = (g.log || []).slice(-14).join('\n');
  const rounds = g.round;

  // بنحفظ التشكيلة عشان زرار "نفس اللاعبين"
  global.killerLastRoster[chatId] = g.players.map(p => ({ jid: p.jid, ids: (p.ids || []).slice(), name: p.name || '' }));
  destroy(chatId);

  const head = winner === 'killer'
    ? `🔪🔪 *القتلة كسبوا!* 🔪🔪\n\nفريق القتلة اللي كان بينكم: ${killers.map(tagOf).join(' و ')}\nبقوا مساويين للمدينة أو أكتر، وخلاص مفيش حد يقدر يوقفهم.`
    : `🏆🏆 *المدينة كسبت!* 🏆🏆\n\nكل القتلة خرجوا. ${killers.map(tagOf).join(' و ')} كانوا فريق القتلة.`;

  const extras = [];
  if (rec.mvp) extras.push(rec.mvp);
  if (rec.badges.length) extras.push(`🎖️ *أوسمة جديدة:*\n${rec.badges.map(b => `• ${b}`).join('\n')}`);
  if (rec.levels.length) extras.push(rec.levels.join('\n'));

  await say(chatId, `${head}${extras.length ? `\n\n${extras.join('\n\n')}` : ''}`, [
    row('🔄 نفس اللاعبين', cmd('نفس')),
    row('🎮 لعبة جديدة', cmd('')),
    row('🏆 الترتيب', cmd('ترتيب'))
  ], { mode: 'buttons', mentions: killers.map(p => p.jid) });

  return say(chatId,
    `🎬 *ملخص اللعبة* — ${rounds} جولة\n\n${recap || '— مفيش أحداث'}${recap ? `\n🏁 ل${rounds}: اللعبة خلصت` : ''}\n\n📋 *الأدوار:*\n${list}`,
    [row('📊 احصائياتي', cmd('احصائيات')), row('📜 القواعد', cmd('قواعد')), row('🔪 لعبة جديدة', cmd(''))],
    { mode: 'buttons' });
}

/* ============================================================================
   خروج لاعب من اللعبة (ساب الجروب، اتشال، أو الهوست أخرجه)
   ============================================================================ */
function handoverHost(g, goneIds) {
  const wasHost = goneIds && goneIds.length && g.hostIds && g.hostIds.some(x => goneIds.includes(x));
  if (!wasHost) return false;
  const next = g.players[0];
  g.hostIds = next ? (next.ids || []).slice() : [];
  return true;
}

async function removePlayer(chatId, p, how, opts) {
  const g = global.killerGames[chatId];
  if (!g || !p) return;
  const o = opts || {};
  const nm = namesOf(g);
  const name = dname(nm, p);
  const wasAlive = p.alive;
  g.players = g.players.filter(x => x !== p);
  g.updated = Date.now();
  const hostMoved = handoverHost(g, p.ids || [dg(p.jid)]);

  if (o.notify !== false) {
    await dm(p.jid, `👋 *اتشلت من لعبة القاتل.*\n\n${how}${hostMoved ? '\n\nالقيادة بقت مع أول لاعب في اللعبة.' : ''}`);
  }

  if (g.phase === 'lobby') {
    if (!g.players.length) {
      destroy(chatId);
      return say(chatId, '🏁 *الصالة اتقفلت* — مفيش لاعبين فيها خلاص.\n\n👆 اضغط *لعبة جديدة* لو عايزين تبدأوا.',
        [row('🔪 لعبة جديدة', cmd(''))], { mode: 'buttons' });
    }
    return sendLobby(chatId, `👋 *${name}* خرج من الصالة.`);
  }

  // دور اللاعب اللي بيتشال مش بيتعلن، عشان الهوست ميقدرش يستخدم الإخراج
  // عشان يعرف مين القاتل.
  await say(chatId,
    `👋 *${name}* خرج من اللعبة${wasAlive ? ' وهو عايش' : ''} (${how}).\nدوره مش هيتعلن.` +
    `${hostMoved ? `\n\n👑 القيادة بقت مع *${g.players[0] ? dname(namesOf(g), g.players[0]) : '—'}*.` : ''}`);

  // لو اللي خرج كان هو اللي مستني الكلمة الأخيرة، بنكمّل على طول
  if (g.phase === 'lastwords' && g.pendingOut === p.jid) {
    g.pendingOut = null;
    const winL = checkWin(g);
    if (winL) return finish(chatId, winL, g.token);
    return startNight(chatId);
  }

  // لو اللي خرج كان مؤثر، بنشوف اللعبة هتكمّل إزاي
  const win = checkWin(g);
  if (win) return finish(chatId, win, g.token);
  if (g.phase === 'night' && nightReady(g)) return nightSettle(chatId);
  if (g.phase === 'vote') {
    if (!aliveOf(g).length) return startNight(chatId);
    const all = aliveOf(g).every(x => g.votes[dg(x.jid)]);
    if (all) return tallyVotes(chatId);
  }
  if (g.phase === 'day' && aliveOf(g).length <= 1) return finish(chatId, checkWin(g) || 'town', g.token);
}

/* ================= إغلاق اللعبة الخاملة ================= */
if (!global.killerWatchdog) {
  global.killerWatchdog = setInterval(() => {
    for (const [chatId, g] of Object.entries(global.killerGames)) {
      if (Date.now() - (g.updated || 0) > IDLE_MINUTES * 60000) {
        destroy(chatId);
        if (global.killerSock) {
          withTimeout(global.killerSock.sendMessage(chatId, { text: `⌛ *اتقفلت لعبة القاتل لعدم النشاط.*\n\n${FOOTER}` }), SEND_TIMEOUT_MS, 'idle')
            .catch(() => {});
        }
      }
    }
  }, 60000);
  if (global.killerWatchdog.unref) global.killerWatchdog.unref();
}

/* ============================================================================
   حارس المراحل
   كل 5 ثواني بيبص على كل لعبة: لو مرحلة عدّت وقتها المحدد ومفيش مؤقت شغال
   عليها (مؤقت ضاع، أو خطأ حصل في نص الانتقال)، بيكمّلها لوحده بدل ما اللعبة
   تتعلّق. الحارس مش بيلعب مكان حد، هو بس بيكمّل نفس الانتقال اللي كان لازم يحصل.
   ============================================================================ */
const PHASE_LIMIT = {
  roles: START_MS, night: NIGHT_MS, dawn: 60000, day: DAY_MS, vote: VOTE_MS,
  counting: 60000, lastwords: LAST_WORDS_MS
};
const PHASE_TIMERS = {
  roles: ['start'], night: ['night', 'nightmin'], day: ['day'], vote: ['vote', 'votewarn'],
  dawn: [], counting: [], lastwords: ['lastwords']
};
const GUARD_GRACE_MS = 20000;

function phaseStuck(g) {
  const limit = PHASE_LIMIT[g.phase];
  if (!limit) return false;
  if (Date.now() - (g.phaseAt || 0) < limit + GUARD_GRACE_MS) return false;
  const t = global.killerTimers[g.chatId] || {};
  return (PHASE_TIMERS[g.phase] || []).every(k => !t[k]);
}

function forceAdvance(chatId) {
  const g = global.killerGames[chatId];
  if (!g) return;
  console.error('[قاتل] الحارس لقى مرحلة واقفة:', g.phase, '— بيكمّلها');
  if (g.phase === 'roles') return startNight(chatId);
  if (g.phase === 'night') return resolveNight(chatId, 'guard');
  if (g.phase === 'dawn') return startDay(chatId);
  if (g.phase === 'day') return startVote(chatId);
  if (g.phase === 'vote') return tallyVotes(chatId);
  if (g.phase === 'lastwords') return finishLastWords(chatId);
  if (g.phase === 'counting') return startNight(chatId);
}

if (!global.killerPhaseGuard) {
  global.killerPhaseGuard = setInterval(() => {
    for (const [chatId, g] of Object.entries(global.killerGames)) {
      if (!phaseStuck(g)) continue;
      withLock(chatId, () => forceAdvance(chatId)).catch(e => console.error('[قاتل] الحارس:', e.message));
    }
  }, 5000);
  if (global.killerPhaseGuard.unref) global.killerPhaseGuard.unref();
}

/* ============================================================================
   أوامر الجروب
   ============================================================================ */
const NIGHT_WORD = {
  قتل: 'kill', اقتل: 'kill', اموت: 'kill',
  حمايه: 'protect', احمي: 'protect', حمي: 'protect',
  تحقق: 'check', تحقيق: 'check', افحص: 'check', فحص: 'check',
  نوم: 'sleep', نومه: 'sleep', نيم: 'sleep', تخدير: 'sleep',
  ضرب: 'shoot', اضرب: 'shoot', اطلق: 'shoot', رصاصه: 'shoot',
  تزوير: 'frame', زيف: 'frame', تزيف: 'frame', تهمه: 'frame'
};
const GROUP_ONLY = [
  'انضمام', 'اشترك', 'ابدا', 'ابدأ', 'صوت', 'مين', 'اللاعبين', 'ترتيب', 'خروج', 'الغاء',
  'انهاء', 'صفحه', 'اقصاء', 'اخراج', 'اكشف', 'بدري', 'اقفل', 'نفس', 'احصائيات', 'احصائياتي',
  'ملفي', 'مساعده', 'مساعدة', 'ساعدني', 'اوامر'
];

const HELP = `❓ *أوامر لعبة القاتل*

🎮 *في الجروب:*
• *${P()}قاتل* — تفتح صالة لعبة جديدة
• *انضمام* — تدخل اللعبة
• *ابدا* — الهوست يبدأ (بعد ${MIN_PLAYERS} لاعبين على الأقل)
• *صوت* — قايمة التصويت وقت التصويت
• *مين* — حالة اللعبة والعايشين
• *دوري* — البوت يبعتلك دورك في الخاص تاني
• *ترتيب* — أبطال الجروب
• *احصائياتي* — ملفك وأوسمتك ومستواك
• *قواعد* — القواعد
• *نفس* — لعبة جديدة بنفس اللاعبين
• *اكشف* — الحاكم يكشف نفسه (صوته يبقى بحساب 2)
• *بدري* — الهوست يفتح التصويت قبل وقت النقاش يخلص
• *اقفل* — الهوست يقفل التصويت ويعدّ على طول
• *اقصاء* — الهوست يخرج لاعب (بعدين رقمه)
• *انهاء* — الهوست ينهي اللعبة

🌙 *في الخاص:* البوت بيبعتلك زرار كل ليلة، بتضغطه وبتختار من القايمة.
⌨️ لو القايمة مش ظاهرة: *قتل / حماية / تحقق / نوم / ضرب / تزوير* + رقم اللاعب.`;

async function handle(chatId, m, args) {
  const list = toList(args, m.args);
  const sub = list[0] || '';
  const rest = list.slice(1).join(' ');
  const mine = idsOf(m);
  const sender = senderJid(m);

  if (sub === 'ترتيب') return sendBoard(chatId);
  if (sub === 'احصائيات' || sub === 'احصائياتي' || sub === 'ملفي' || sub === 'نقاطي') return sendProfile(chatId, m);
  // ملاحظة: الأوامر بتوصل بعد norm() — يعني "مساعدة" بتبقى "مساعده"
  if (sub === 'مساعده' || sub === 'مساعدة' || sub === 'ساعدني' || sub === 'اوامر' || sub === 'help') {
    return say(chatId, HELP, MENU_ROWS());
  }
  if (sub === 'قواعد' || sub === 'شرح') return say(chatId, RULES, rulesRows(global.killerGames[chatId]), { mode: 'buttons' });

  // اختيارات الليل مكانها الخاص، مش الجروب
  if (NIGHT_WORD[sub]) {
    return say(chatId, '🌙 اختيارات الليل بتتبعت في *الخاص* بس. البوت بيبعتلك القايمة هناك كل ليلة.');
  }

  let g = global.killerGames[chatId];

  if (!g) {
    if (['صوت', 'انهاء', 'مين', 'اللاعبين', 'صفحه', 'خروج', 'الغاء', 'دوري', 'اقصاء', 'اخراج', 'اكشف', 'بدري', 'اقفل'].includes(sub)) {
      return say(chatId, `⌛ مفيش لعبة شغالة دلوقتي.\n\n👆 اضغط *لعبة جديدة* وابدأوا.`, [row('🔪 لعبة جديدة', cmd(''))], { mode: 'buttons' });
    }
    g = global.killerGames[chatId] = {
      chatId, token: newToken(), phase: 'lobby', players: [], hostIds: mine.slice(), round: 0,
      night: null, votes: {}, log: [], pendingOut: null, updated: Date.now(), phaseAt: Date.now()
    };
  }
  const wasIdle = Date.now() - (g.updated || 0) > IDLE_END_MS;
  g.updated = Date.now();

  const me = g.players.find(p => (p.ids || []).some(x => mine.includes(x)));
  const isHost = (g.hostIds || []).some(x => mine.includes(x));

  /* ----- صفحة في قايمة التصويت ----- */
  if (sub === 'صفحه') {
    const pg = parsePage(rest);
    if (!pg) return say(chatId, `⌛ القايمة دي مش شغالة. اكتب *${P()}قاتل صوت* عشان تطلعلك قايمة جديدة.`);
    if (pg.gidNum !== gidNum(chatId)) return say(chatId, '⚠️ القايمة دي من جروب تاني.');
    if (pg.token !== g.token) return say(chatId, `⌛ القايمة دي من لعبة قديمة خلصت.\n\nاكتب *${P()}قاتل صوت* عشان تطلعلك قايمة جديدة.`);
    if (pg.round !== g.round) return say(chatId, `⌛ القايمة دي من جولة قديمة (جولة ${pg.round}) والجولة الشغالة ${g.round}.\n\nاكتب *${P()}قاتل صوت* عشان تطلعلك قايمة جديدة.`);
    if (g.phase !== 'vote') return say(chatId, `⌛ التصويت قفل (${phaseWord(g.phase)}).`);
    return startVote(chatId, pg.page);
  }

  /* ----- دوري: البوت يبعت الدور في الخاص تاني ----- */
  if (sub === 'دوري') {
    if (!me) return say(chatId, '⚠️ إنت مش مسجل في اللعبة دي.', g.phase === 'lobby' ? lobbyRows() : [], { mode: 'buttons' });
    if (!me.role) return say(chatId, '⌛ الأدوار لسه ما اتوزعتش. الدور بيوصلك أول ما اللعبة تبدأ.', lobbyRows(), { mode: 'buttons' });
    await dm(me.jid, `🎭 *دورك*\n\n${ROLE_BRIEF[me.role] || ROLE_BRIEF.citizen}`);
    return say(chatId, `📩 بعتلك دورك في الخاص يا ${pName(me)} — محدش تاني شافه.`, [], null);
  }

  /* ----- انضمام ----- */
  if (sub === 'انضمام' || sub === 'اشترك') {
    if (g.phase !== 'lobby') return say(chatId, '⚠️ اللعبة بدأت. استنى اللعبة الجاية.');
    if (me) return say(chatId, '⚠️ إنت مسجل بالفعل.', lobbyRows(), { mode: 'buttons' });
    if (g.players.length >= MAX_PLAYERS) return say(chatId, `⚠️ العدد كامل (${MAX_PLAYERS} لاعب).`);
    const np = {
      jid: sender, ids: mine, name: m.pushName || '', role: null, alive: true,
      lastProtect: null, deadRound: null, revealed: false, bullets: 0, g: null
    };
    g.players.push(np);
    // صالة من غير هوست (اللي فتحها خرج): أول واحد ينضم بيبقى الهوست
    if (!(g.hostIds || []).length) g.hostIds = mine.slice();
    const need = MIN_PLAYERS - g.players.length;
    const needTxt = need > 0
      ? (need === 1 ? 'فاضل لاعب واحد عشان نبدأ.' : `فاضل ${need} لاعبين على الأقل عشان نبدأ.`)
      : 'العدد كفاية، الهوست بس اللي يضغط ابدأ.';
    return say(chatId,
      `✅ *${pName(np)}* انضم — (${g.players.length}/${MAX_PLAYERS})\n${needTxt}`,
      lobbyRows(), { mode: 'buttons' });
  }

  /* ----- خروج من الصالة ----- */
  if (sub === 'خروج' || sub === 'الغاء') {
    if (g.phase !== 'lobby') return say(chatId, '⚠️ مينفعش تخرج بعد ما اللعبة بدأت. استخدم *إنهاء* لو اللعبة واقفة.');
    if (!me) return say(chatId, '⚠️ إنت مش مسجل في اللعبة دي.', lobbyRows(), { mode: 'buttons' });
    const nm = namesOf(g);
    const name = dname(nm, me);
    g.players = g.players.filter(p => p !== me);
    const moved = handoverHost(g, me.ids || [dg(me.jid)]);
    if (!g.players.length) {
      destroy(chatId);
      return say(chatId, '🏁 *الصالة اتقفلت* — مفيش لاعبين فيها خلاص.\n\n👆 اضغط *لعبة جديدة* لو عايزين تبدأوا.',
        [row('🔪 لعبة جديدة', cmd(''))], { mode: 'buttons' });
    }
    return sendLobby(chatId,
      `👋 *${name}* خرج من الصالة.${moved && g.players[0] ? `\n👑 القيادة بقت مع *${dname(namesOf(g), g.players[0])}*.` : ''}`);
  }

  /* ----- نفس اللاعبين: إعادة اللعبة بتشكيلة اللعبة اللي فاتت ----- */
  if (sub === 'نفس') {
    if (g.phase !== 'lobby') return say(chatId, '⚠️ في لعبة شغالة بالفعل. خلّصوها الأول.');
    const roster = global.killerLastRoster[chatId];
    if (!roster || roster.length < MIN_PLAYERS) {
      return say(chatId, '⚠️ مفيش لعبة سابقة أقدر أعيدها بنفس الناس.', [row('🎮 لعبة جديدة', cmd('')), row('📜 القواعد', cmd('قواعد'))], { mode: 'buttons' });
    }
    if (g.players.length) return sendLobby(chatId, '⚠️ في ناس منضمّة بالفعل. اقفلوا الصالة الأول أو ابدأوا.');
    g.players = roster.slice(0, MAX_PLAYERS).map(r => ({
      jid: r.jid, ids: (r.ids || []).slice(), name: r.name || '', role: null, alive: true,
      lastProtect: null, deadRound: null, revealed: false, bullets: 0, g: null
    }));
    if (!(g.hostIds || []).length && g.players[0]) g.hostIds = (g.players[0].ids || []).slice();
    return sendLobby(chatId, '🔄 *رجّعت نفس اللاعبين.* الهوست يضغط ابدأ.');
  }

  /* ----- ابدأ ----- */
  if (sub === 'ابدا' || sub === 'ابدأ') {
    if (g.phase !== 'lobby') return say(chatId, '⚠️ اللعبة شغالة بالفعل.');
    if (!isHost) return say(chatId, '⛔ الهوست بس هو اللي يبدأ اللعبة.');
    if (g.players.length < MIN_PLAYERS) {
      return say(chatId, `❌ لازم ${MIN_PLAYERS} لاعبين على الأقل.\n👥 العدد الحالي: ${g.players.length}`, lobbyRows(), { mode: 'buttons' });
    }
    return startGame(chatId);
  }

  /* ----- الحاكم يكشف نفسه ----- */
  if (sub === 'اكشف') {
    if (g.phase !== 'day' && g.phase !== 'vote') return say(chatId, '⌛ الكشف بيبقى وقت النقاش أو التصويت بس.');
    if (!me) return say(chatId, '👀 إنت مش في اللعبة دي.');
    if (!me.alive) return say(chatId, '⚫ إنت خارج اللعبة، مش بتكشف حاجة.');
    if (me.role !== 'mayor') return say(chatId, '👑 إنت مش الحاكم، الزرار ده مش ليك.');
    if (me.revealed) return say(chatId, '👑 إنت كشفت نفسك خلاص، وصوتك بحساب صوتين.');
    me.revealed = true;
    g.updated = Date.now();
    return say(chatId,
      `👑 *${dname(namesOf(g), me)}* كشف نفسه: *الحاكم!*\n\nصوته بقى بحساب *صوتين* من دلوقتي.\n\n⚠️ يا حاكم، القتلة سمعوك.`,
      [], { mentions: [me.jid] });
  }

  /* ----- الهوست يفتح التصويت بدري ----- */
  if (sub === 'بدري') {
    if (!isHost) return say(chatId, '⛔ الهوست بس هو اللي يفتح التصويت بدري.');
    if (g.phase !== 'day') return say(chatId, `⌛ مفيش نقاش شغال دلوقتي (${phaseWord(g.phase)}).`);
    return startVote(chatId);
  }

  /* ----- الهوست يقفل التصويت ----- */
  if (sub === 'اقفل') {
    if (!isHost) return say(chatId, '⛔ الهوست بس هو اللي يقفل التصويت.');
    if (g.phase !== 'vote') return say(chatId, `⌛ مفيش تصويت شغال دلوقتي (${phaseWord(g.phase)}).`);
    return tallyVotes(chatId);
  }

  /* ----- إخراج لاعب (للهوست، لو حد ساب أو قفل) ----- */
  if (sub === 'اقصاء' || sub === 'اخراج') {
    if (!isHost) return say(chatId, '⛔ الهوست بس هو اللي يقدر يخرج لاعب.');
    if (!g.players.length) return say(chatId, '⚠️ مفيش لاعبين في اللعبة.');
    const nm = namesOf(g);
    const picked = parsePick(rest);
    let t = null;
    if (picked) {
      if (picked.gidNum !== gidNum(chatId) || picked.token !== g.token) {
        return say(chatId, '⚠️ الاختيار ده مش من اللعبة الحالية.');
      }
      t = g.players.find(p => dg(p.jid) === picked.target);
    } else {
      t = findTarget(g.players, rest, nm);
    }
    if (!t) {
      return say(chatId,
        `👤 *اختار اللاعب اللي عايز تخرجه* (اكتب *${P()}قاتل اقصاء [رقم]*):\n\n${numbered(g.players, nm)}`);
    }
    return removePlayer(chatId, t, 'الهوست أخرجه');
  }

  /* ----- مين عايش ----- */
  if (sub === 'مين' || sub === 'اللاعبين') {
    if (g.phase === 'lobby') return sendLobby(chatId);
    const nm = namesOf(g);
    const alive = aliveOf(g);
    const dead = g.players.filter(p => !p.alive);
    let text = `🔪 *حالة اللعبة* — الجولة ${g.round}\n\n🟢 عايشين (${alive.length}):\n${numbered(alive, nm) || '—'}`;
    if (dead.length) text += `\n\n⚫ خرجوا (${dead.length}):\n${dead.map(p => `• ${dname(nm, p)}`).join('\n')}`;
    text += `\n\n⏱️ المرحلة: ${phaseWord(g.phase)}`;
    if (g.phase === 'vote') {
      const voted = Object.keys(g.votes || {}).filter(k => alive.some(p => dg(p.jid) === k)).length;
      text += `\n🗳️ التصويت شغال — ${voted}/${alive.length} صوّتوا.`;
    }
    const rows = g.phase === 'vote'
      ? [row('🗳️ قايمة التصويت', cmd('صوت')), row('📜 القواعد', cmd('قواعد')), row('🏆 الترتيب', cmd('ترتيب'))]
      : [row('🎭 دوري', cmd('دوري')), row('📜 القواعد', cmd('قواعد')), row('🏆 الترتيب', cmd('ترتيب'))];
    return say(chatId, text, rows, { mode: 'buttons' });
  }

  /* ----- تصويت ----- */
  if (sub === 'صوت') {
    const picked = parsePick(rest);
    if (picked && picked.gidNum !== gidNum(chatId)) return say(chatId, '⚠️ الاختيار ده من جروب تاني.');
    if (g.phase !== 'vote') return say(chatId, `⌛ مفيش تصويت شغال دلوقتي (${phaseWord(g.phase)}).`);
    if (!me) return say(chatId, '👀 إنت مش في اللعبة دي، مش بتصوّت.');
    if (!me.alive) return say(chatId, '⚫ إنت خرجت من اللعبة، مش بتصوّت تاني. تقدر تتابع بس.');
    return castVote(chatId, me, rest, m);
  }

  /* ----- إنهاء ----- */
  if (sub === 'انهاء') {
    if (!isHost && !(wasIdle && me)) {
      return say(chatId, `⛔ الهوست بس هو اللي يقدر ينهي اللعبة (أو أي لاعب فيها بعد ${Math.round(IDLE_END_MS / 60000)} دقايق خمول).`);
    }
    // بنحفظ التشكيلة قبل الإغلاق، عشان زرار "نفس اللاعبين" يفضل شغال
    if (g.players.length) global.killerLastRoster[chatId] = g.players.map(p => ({ jid: p.jid, ids: (p.ids || []).slice(), name: p.name || '' }));
    destroy(chatId);
    return say(chatId, `🏁 *تم إنهاء لعبة القاتل.*\n\n👆 اضغط *لعبة جديدة* لو عايزين تبدأوا من الأول.`,
      [row('🔪 لعبة جديدة', cmd('')), row('🏆 الترتيب', cmd('ترتيب')), row('📜 القواعد', cmd('قواعد'))], { mode: 'buttons' });
  }

  /* ----- أي حاجة تانية ----- */
  if (g.phase === 'lobby') return sendLobby(chatId);
  if (!me && !isHost) {
    return say(chatId, '👀 إنت مش في اللعبة دي. تقدر تتابع بس، وتنضم في اللعبة الجاية.',
      [row('🔪 مين عايش', cmd('مين'))], { mode: 'buttons' });
  }
  if (me && !me.alive) {
    return say(chatId, '⚫ إنت خارج اللعبة، متكلمش ومتصوّتش. تقدر تتابع بس.',
      [row('🔪 مين عايش', cmd('مين'))], { mode: 'buttons' });
  }
  return say(chatId,
    `🎮 اللعبة شغالة (الجولة ${g.round} — ${phaseWord(g.phase)}).\n\n👆 اختار من القايمة تحت.`,
    g.phase === 'vote'
      ? [row('🗳️ قايمة التصويت', cmd('صوت')), row('🔪 مين عايش', cmd('مين')), row('📜 القواعد', cmd('قواعد'))]
      : [row('🎭 دوري', cmd('دوري')), row('🔪 مين عايش', cmd('مين')), row('📜 القواعد', cmd('قواعد'))],
    { mode: 'buttons' });
}

/* ============================================================================
   أوامر الخاص (اختيارات الليل)
   ============================================================================ */
async function handleDM(chatId, m, args) {
  const list = toList(args, m.args);
  const sub = list[0] || '';
  const rest = list.slice(1).join(' ');
  const sender = senderJid(m);
  const key = dg(sender);

  const games = [];
  for (const [gid, g] of Object.entries(global.killerGames)) {
    const p = g.players.find(x => dg(x.jid) === key || (x.ids || []).includes(key));
    if (p) games.push({ gid, g, p });
  }

  if (!games.length) {
    return dm(chatId, `👋 مفيش لعبة شغالة ليك دلوقتي.\n\nادخل الجروب واضغط *.قاتل* عشان نبدأ لعبة.`);
  }

  /* ----- ضغطة صفحة في قايمة الليل ----- */
  if (sub === 'صفحه') {
    const pg = parsePage(rest);
    if (!pg) return dm(chatId, '⌛ القايمة دي مش شغالة. هتلاقي قايمة جديدة في آخر رسالة من البوت.');
    const hit = games.find(x => gidNum(x.gid) === pg.gidNum);
    if (!hit) return dm(chatId, '⚠️ القايمة دي من لعبة مش موجودة عندك.');
    if (pg.token !== hit.g.token) return dm(chatId, '⌛ القايمة دي من لعبة قديمة خلصت. استنى قايمة الليلة.');
    if (hit.g.round !== pg.round) return resendPick(hit.gid, hit.p, pg.action, `⌛ القايمة دي من جولة قديمة (جولة ${pg.round}) والجولة الشغالة ${hit.g.round}.`);
    if (hit.g.phase !== 'night') return dm(chatId, `⌛ مفيش ليل شغال دلوقتي (${phaseWord(hit.g.phase)}).`);
    const d = buildPick(hit.g, hit.p, pg.action, pg.page);
    return dm(chatId, `${d.text}`, d.rows, { mode: 'list' });
  }

  /* ----- أوامر الجروب لو جت في الخاص ----- */
  if (GROUP_ONLY.includes(sub)) {
    return dm(chatId, '⚠️ الأمر ده في الجروب مش الخاص. اختيارات الليل بس هي اللي هنا.');
  }

  /* ----- تحديد اللعبة لو اللاعب في أكتر من جروب ----- */
  if (sub === 'جروب') {
    const pend = global.killerPick[key];
    if (!Array.isArray(pend)) return dm(chatId, '⚠️ مفيش ألعاب متعددة عندك.');
    const i = parseInt(toLatin(rest).replace(/[^0-9]/g, ''), 10) - 1;
    if (isNaN(i) || i < 0 || i >= pend.length) {
      return dm(chatId, `⚠️ اختار لعبة من القايمة.`,
        pend.map((gid, n) => row(gLabel(gid), cmd(`جروب ${n + 1}`))));
    }
    global.killerPick[key] = pend[i];
    const g2 = global.killerGames[pend[i]];
    return dm(chatId, `✅ تمام، اتحددت: *${gLabel(pend[i])}*.${g2 && g2.phase === 'night' ? '\n\n👆 القايمة اللي وصلك تحت، اختار منها.' : ''}`);
  }

  const action = NIGHT_WORD[sub];
  const picked = parsePick(rest);

  /* ----- ضغطة زرار: بنعرف اللعبة من الـ id نفسه ----- */
  if (picked) {
    const hit = games.find(x => gidNum(x.gid) === picked.gidNum);
    if (!hit) return dm(chatId, '⚠️ الاختيار ده من لعبة مش موجودة عندك.');
    if (!action) return dm(chatId, '⚠️ الاختيار ده بتاع التصويت، والتصويت في الجروب.');
    return nightAction(hit.gid, hit.p, action, rest, m);
  }

  /* ----- مفيش اختيار: حالة اللاعب ----- */
  if (!action) {
    const active = games.filter(x => x.g.phase === 'night' && x.p.alive);
    const lines = games.map(x => `• ${gLabel(x.gid)} — دورك: *${x.p.role ? ROLE_NAME[x.p.role] : 'لسه'}* — ${phaseWord(x.g.phase)} (جولة ${x.g.round})${x.p.alive ? '' : ' — خرجت'}`);
    const rows = games.length > 1 ? games.map((x, i) => row(gLabel(x.gid), cmd(`جروب ${i + 1}`))) : [];
    return dm(chatId,
      `🎭 *حالتك*\n\n${lines.join('\n')}\n\n${active.length ? '🌙 الليل شغال — قايمة الاختيار بتاعتك في آخر رسالة من البوت.' : '⏳ استنى البوت يبعتلك القايمة في الليل.'}`,
      rows);
  }

  /* ----- اختيار مكتوب بالأرقام (آخر حل) ----- */
  const active = games.filter(x => x.g.phase === 'night' && x.p.alive);
  if (!active.length) {
    const dead = games.every(x => !x.p.alive);
    if (dead) return dm(chatId, '⚫ إنت خارج اللعبة، مش بتختار تاني. تقدر تتابع في الجروب بس.');
    const busy = games.filter(x => x.p.alive).map(x => `• ${gLabel(x.gid)}: ${phaseWord(x.g.phase)}`);
    return dm(chatId, `⌛ مفيش ليل شغال دلوقتي. استنى البوت يبعتلك في الليل.${busy.length ? `\n\n${busy.join('\n')}` : ''}`);
  }

  let chosen = active[0];
  if (active.length > 1) {
    const saved = global.killerPick[key];
    const found = Array.isArray(saved) ? null : active.find(x => x.gid === saved);
    if (found) {
      chosen = found;
    } else {
      global.killerPick[key] = active.map(x => x.gid);
      return dm(chatId, `⚠️ إنت في ${active.length} ألعاب شغالة في نفس الوقت.\n\n👆 اختار اللعبة من القايمة.`,
        active.map((x, i) => row(gLabel(x.gid), cmd(`جروب ${i + 1}`))));
    }
  }

  return nightAction(chosen.gid, chosen.p, action, rest, m);
}

/* ============================================================================
   تحديث المشاركين: لو حد ساب الجروب أو اتشال وهو في اللعبة
   (البوت بينده الدالة دي لو مدعومة، ومش بيحصل حاجة لو مش مدعومة)
   ============================================================================ */
async function onGroupParticipantsUpdate(sock, update) {
  try {
    const chatId = update && update.id;
    const act = update && update.action;
    if (!chatId || !global.killerGames[chatId]) return;
    if (act !== 'remove' && act !== 'leave') return;
    for (const jid of (update.participants || [])) {
      const g = global.killerGames[chatId];
      if (!g) return;
      const p = g.players.find(x => dg(x.jid) === dg(jid) || (x.ids || []).includes(dg(jid)));
      if (!p) continue;
      await withLock(chatId, () => removePlayer(chatId, p, act === 'remove' ? 'اتشال من الجروب' : 'ساب الجروب', { notify: false }));
    }
  } catch (e) {
    console.error('[قاتل] تحديث المشاركين:', e.message);
  }
}

module.exports = {
  command: 'قاتل',
  description: 'لعبة القاتل (مافيا) — 8 أدوار سرية في الخاص، ليل ونهار، تصويت وكلمة أخيرة، مستويات وأوسمة — كله بقايمة وزراير',

  async execute(sock, m, args) {
    const chatId = m.key.remoteJid;
    if (!chatId) return;
    global.killerSock = sock;                    // المؤقتات بتستخدم آخر اتصال شغال
    if (!chatId.endsWith('@g.us')) {
      return withLock(chatId, () => handleDM(chatId, m, args)).catch(e => {
        console.error('[قاتل] خطأ في الخاص:', e);
      });
    }
    return withLock(chatId, () => handle(chatId, m, args)).catch(e => {
      console.error('[قاتل] خطأ:', e);
    });
  },

  onGroupParticipantsUpdate
};
