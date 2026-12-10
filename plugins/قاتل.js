/* ============================================================================
   commands/قاتل.js  —  لعبة القاتل (مافيا) لبوت Baileys

   نسخة القوايم: كل خطوة بتتضغط، وبنفس الشكل كل لعبة.

   الشكل اللي اللعبة بتمشي عليه (ثابت، مش عشوائي):
   - *الصالة:* 3 أزرار بس (انضمام / ابدأ / القواعد)، والقواعد جوّاها زرار الإنهاء.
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
             قواعد / انهاء
   - الخاص:  .قاتل قتل [رقم] (القاتل) / .قاتل حماية [رقم] (الطبيب) /
             .قاتل تحقق [رقم] (الشرطي)

   كل اختيار جاي من زرار شايل رقم الجروب ورقم الجولة واللاعب نفسه، فاختيار
   قديم من جولة فاتت أو لعبة تانية بيترفض وما بيتنفذش.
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
const DAY_MS = 75 * 1000;              // وقت النقاش
const VOTE_MS = 60 * 1000;             // وقت التصويت
const IDLE_MINUTES = 30;               // إغلاق اللعبة الخاملة
const IDLE_END_MS = 5 * 60 * 1000;     // بعدها أي لاعب يقدر ينهي اللعبة
const MAX_LIST_ROWS = 10;              // واتساب: 10 صفوف في القايمة الواحدة
const MAX_BUTTONS = 3;                 // واتساب: 3 أزرار سريعة (احتياطي بس)
const REVEAL_ROLE_ON_DEATH = true;     // نعلن دور اللي بيموت؟

const ROLE_NAME = {
  killer: '🔪 القاتل',
  doctor: '💉 الطبيب',
  police: '🕵️ الشرطي',
  citizen: '👤 المواطن'
};

const RULES =
`📜 *قواعد لعبة القاتل*

1️⃣ الجروب كله بيشترك، والبوت بيوزّع الأدوار في *الخاص* سراً.
2️⃣ *الليل:* القاتل يختار ضحية، الطبيب يختار واحد يحميه، الشرطي يحقق مع واحد ويعرف قاتل ولا بريء.
3️⃣ *الصبح:* البوت بيعلن مين مات. لو الطبيب حماه بيعيش.
4️⃣ *النهار:* الكل بيتناقش وبعدين تصويت، واللي ياخد أكتر أصوات بيخرج.
5️⃣ تعادل في الأصوات = محدش بيخرج.
6️⃣ *المدينة تكسب* لما كل القتلة يخرجوا. *القتلة يكسبوا* لما عددهم يبقى مساوي أو أكتر من عدد المدينة.
7️⃣ اللي بيخرج ما بيتكلمش وما بيصوّتش تاني.

🎭 الأدوار: قاتل (واحد لكل 4 لاعبين) + طبيب + شرطي + الباقي مواطنين.
👆 كل الاختيارات بتيجي كزراير وقوايم: بتضغط الزرار، بتفتح القايمة، بتختار الاسم.`;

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
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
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
const numbered = list => list.map((p, i) => `${i + 1}. ${pName(p)}`).join('\n');
const P = () => config.prefix || '.';
const gLabel = gid => `جروب ${String(gid).split('@')[0].slice(-6)}`;
const phaseWord = ph => ({ lobby: 'الصالة', roles: 'توزيع الأدوار', night: 'ليل', dawn: 'الصبح', day: 'نقاش', vote: 'تصويت', counting: 'عد الأصوات' }[ph] || ph);

function bareJid(j) {
  const s = String(j || '');
  if (!s.includes('@')) return s;
  const [u, host] = s.split('@');
  return `${u.split(':')[0]}@${host}`;
}

/* ================= الحالة ================= */
global.killerGames = global.killerGames || {};
global.killerTimers = global.killerTimers || {};
global.killerLocks = global.killerLocks || new Map();
global.killerPick = global.killerPick || {};   // لو اللاعب في أكتر من جروب

/* ================= قفل لكل جروب ================= */
function withLock(chatId, fn) {
  const prev = global.killerLocks.get(chatId) || Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  global.killerLocks.set(chatId, next.catch(() => {}));
  return next;
}

/* ============================================================================
   طبقة الأزرار والقوايم
   ============================================================================ */
const gidNum = gid => String(gid || '').split('@')[0].replace(/[^0-9]/g, '');
const cmd = s => `${P()}قاتل ${s}`.trim();

// id اختيار لاعب:  .قاتل قتل #<رقم الجروب>#<الجولة>#<رقم اللاعب>
const actId = (verb, gid, round, target) =>
  cmd(`${verb} #${gidNum(gid)}#${round}#${target === 'skip' ? 'skip' : dg(target)}`);

// id صفحة في القايمة:  .قاتل صفحه #<رقم الجروب>#<الجولة>#<نوع الاختيار>#<الصفحة>
const pageId = (action, gid, round, page) =>
  cmd(`صفحه #${gidNum(gid)}#${round}#${action}#${page}`);

// بنقرا الاختيار اللي جاي من زرار
const parsePick = arg => {
  const m = String(arg || '').trim().match(/^#(\d+)#(\d+)#([0-9]+|skip)$/i);
  return m ? { gidNum: m[1], round: Number(m[2]), target: m[3].toLowerCase() } : null;
};

// بنقرا ضغطة "الصفحة التالية/السابقة"
const parsePage = arg => {
  const m = String(arg || '').trim().match(/^#(\d+)#(\d+)#(kill|protect|check|vote)#(\d+)$/i);
  return m ? { gidNum: m[1], round: Number(m[2]), action: m[3].toLowerCase(), page: Number(m[4]) } : null;
};

const row = (title, id, desc) => ({ title: String(title || ''), id: String(id || ''), desc: String(desc || '') });

/* رسالة واحدة + اختيار واحد بس جوّاها.

   mode = 'buttons'  → 3 أزرار سريعة (الصالة وأي حاجة 3 أو أقل)
   mode = 'list'     → زرار واحد بيفتح قايمة (اختيار لاعب أو تصويت)
   mode = 'auto'     → أزرار لو 3 أو أقل، غير كده قايمة

   لو الإرسال فشل: بنجرب الشكل التاني، وبعدها نص عادي.
   النص نفسه دايمًا فيه الأرقام، فآخر حل هو الكتابة. */
async function sendMenu(jid, text, rows, opts) {
  const sock = global.killerSock;
  if (!sock) return;
  const o = opts || {};
  const m = o.mentions || [];
  const mode = o.mode || 'auto';
  const list = (rows || []).filter(r => r && r.id);
  const plain = () => sock.sendMessage(jid, { text, mentions: m }, { mentions: m })
    .catch(e => console.error('[قاتل] فشل الإرسال:', e.message));

  if (!list.length) return plain();

  // أزرار سريعة: 3 أو أقل
  const quick = async () => {
    if (list.length > MAX_BUTTONS) return null;
    try {
      await sendButtons(sock, jid, {
        body: text,
        footer: FOOTER,
        buttons: list.map(r => ({
          name: 'quick_reply',
          params: { display_text: r.title.slice(0, 20), id: r.id }
        })),
        mentions: m
      });
      return true;   // مش مهم اللي راجع منه، المهم إنه اتبعت من غير خطأ
    } catch (e) {
      console.error('[قاتل] فشل الأزرار:', e.message);
      return null;
    }
  };

  if (mode === 'buttons') {
    const r = await quick();
    if (r) return r;
    return plain();
  }

  if (mode === 'auto') {
    const r = await quick();
    if (r) return r;
  }

  // القايمة: زرار واحد بس في الرسالة، بيفتحها
  try {
    return await sock.sendMessage(jid, {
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
    }, { mentions: m });
  } catch (e) {
    console.error('[قاتل] فشل القايمة:', e.message);
  }

  // احتياطي: أزرار سريعة
  const r2 = await quick();
  if (r2) return r2;

  // آخر حل: النص فيه الأرقام
  return plain();
}

async function say(chatId, text, rows, opts) {
  if (!global.killerSock) return;
  return sendMenu(chatId, text, rows, opts);
}

async function dm(jid, text, rows, opts) {
  if (!global.killerSock) return;
  return sendMenu(bareJid(jid), text, rows, opts);
}

// ريأكشن على رسالة اللاعب (لو فشل مش بيأثر على حاجة)
function react(chatId, m, emoji) {
  const sock = global.killerSock;
  if (!sock || !m || !m.key) return;
  sock.sendMessage(chatId, { react: { text: emoji, key: m.key } }).catch(() => {});
}

/* ================= المؤقتات ================= */
const timersOf = chatId => (global.killerTimers[chatId] = global.killerTimers[chatId] || {});
function clearTimers(chatId) {
  const t = global.killerTimers[chatId];
  if (t) for (const k of Object.keys(t)) if (t[k]) clearTimeout(t[k]);
  global.killerTimers[chatId] = {};
}
function schedule(chatId, name, ms, fn) {
  const t = timersOf(chatId);
  if (t[name]) clearTimeout(t[name]);
  t[name] = setTimeout(() => { withLock(chatId, fn).catch(e => console.error('[قاتل] مؤقت:', e.message)); }, ms);
}
function destroy(chatId) {
  clearTimers(chatId);
  delete global.killerGames[chatId];
  delete global.killerTimers[chatId];
}

/* ================= الإحصائيات ================= */
const dataDir = process.env.DELETED_DIR || path.join(__dirname, '..', 'data');
const statsFile = path.join(dataDir, 'killer_stats.json');
try { fs.mkdirSync(dataDir, { recursive: true }); } catch (e) {}

function loadStats() {
  try { const j = JSON.parse(fs.readFileSync(statsFile, 'utf8')); return (j && typeof j === 'object') ? j : {}; } catch (e) { return {}; }
}
function saveStats(s) {
  try { const tmp = statsFile + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(s)); fs.renameSync(tmp, statsFile); } catch (e) { console.error('[قاتل] فشل حفظ الإحصائيات:', e.message); }
}
function recordGame(chatId, g, winner) {
  try {
    const stats = loadStats();
    const chat = stats[chatId] = stats[chatId] || {};
    for (const p of g.players) {
      const k = dg(p.jid);
      if (!k) continue;
      const rec = chat[k] = chat[k] || { name: '', wins: 0, games: 0, killer: 0 };
      rec.name = p.name || rec.name;
      rec.games++;
      if (p.role === 'killer') rec.killer++;
      const won = winner === 'killer' ? p.role === 'killer' : (winner === 'town' ? p.role !== 'killer' : false);
      if (won) rec.wins++;
    }
    saveStats(stats);
  } catch (e) { console.error('[قاتل] فشل تسجيل الإحصائيات:', e.message); }
}

const MENU_ROWS = () => [
  row('🏆 الترتيب', cmd('ترتيب')),
  row('📜 القواعد', cmd('قواعد'))
];

async function sendBoard(chatId) {
  const chat = loadStats()[chatId] || {};
  const rows = Object.entries(chat)
    .sort((a, b) => b[1].wins - a[1].wins || b[1].games - a[1].games)
    .slice(0, 10);
  if (!rows.length) return say(chatId, '🏆 مفيش نتايج لسه. العبوا الأول!', MENU_ROWS());
  const medals = ['🥇', '🥈', '🥉'];
  const lines = rows.map(([num, r], i) => `${medals[i] || `${i + 1}.`} ${r.name || num.slice(-5)} — ${r.wins} فوز من ${r.games} لعبة`);
  return say(chatId, `🏆 *أبطال القاتل*\n\n${lines.join('\n')}`, MENU_ROWS());
}

/* ================= توزيع الأدوار ================= */
function buildRoles(n) {
  const killers = Math.max(1, Math.min(5, Math.floor(n / 4)));
  const roles = [];
  for (let i = 0; i < killers; i++) roles.push('killer');
  roles.push('doctor');
  roles.push('police');
  while (roles.length < n) roles.push('citizen');
  return shuffle(roles);
}

const ROLE_BRIEF = {
  killer: `🔪 *إنت القاتل!*\n\nكل ليلة تختار واحد يموت. بالنهار إنت بريء زي أي حد، دافع عن نفسك وضلّل عليهم.\n👆 كل ليلة هيوصلك هنا في الخاص زرار بيفتح قايمة الأسامي، اضغط على ضحيتك.\n\n⚠️ اللي بعتلك الدور ده مش هيقول لحد، ومتقلش لحد إنت مين.`,
  doctor: `💉 *إنت الطبيب!*\n\nكل ليلة تختار واحد تحميه من القاتل. تقدر تحمي نفسك، بس مش نفس الشخص ليلتين ورا بعض.\n👆 هيوصلك زرار في الخاص بيفتح قايمة الأسامي، اضغط على اللي هتحميه.\n\nلو حميت اللي القاتل اختاره، بيعيش وتاني يوم محدش بيموت.`,
  police: `🕵️ *إنت الشرطي!*\n\nكل ليلة تختار واحد تحقق معاه، وأنا هقولك قاتل ولا بريء.\n👆 هيوصلك زرار في الخاص بيفتح قايمة الأسامي، اضغط على اللي هتحقق معاه.\n\n⚠️ خد بالك: لو قلت للناس إنك الشرطي، القاتل هيجي عليك أول ليلة.`,
  citizen: `👤 *إنت مواطن!*\n\nمعندكش أمر ليلي، بس صوتك هو اللي بيخرج القتلة. راقب الكلام، شكّك في اللي بيدافع بزيادة، وصوّت صح بالنهار.\n\nاتكلم في الجروب عادي وسيبهم يصدقوك.`
};

/* ============================================================================
   بناء القايمة (اللاعبين / التصويت)
   ============================================================================ */
const VERB = { kill: 'قتل', protect: 'حمايه', check: 'تحقق', vote: 'صوت' };
const TYPED = { kill: 'قتل', protect: 'حماية', check: 'تحقق', vote: 'صوت' };

// مين ينفع يختاره اللاعب في الاختيار ده
function eligibleTargets(g, action, player) {
  const alive = aliveOf(g);
  if (action === 'kill') return alive.filter(p => p.role !== 'killer');
  if (action === 'protect') return alive.filter(p => p.jid !== player.lastProtect);
  if (action === 'check') return alive.filter(p => p.jid !== player.jid);
  if (action === 'vote') return alive;
  return [];
}

/* بيبني نص الرسالة وصفوف القايمة.
   القايمة بتاخد 10 صفوف: كانديديت + صفحات (لو محتاجة) + صف تخطي في التصويت. */
function buildPick(g, player, action, page) {
  const list = eligibleTargets(g, action, player);
  const verb = VERB[action];
  const extra = action === 'vote' ? [row('🙅 تخطي', actId(verb, g.chatId, g.round, 'skip'), 'مش عايز تخرج حد')] : [];

  const budget = MAX_LIST_ROWS - extra.length;
  const paging = list.length > budget;
  const per = Math.max(1, budget - (paging ? 2 : 0));
  const pageCount = Math.max(1, Math.ceil(list.length / per));
  const p = Math.min(Math.max(1, Number(page) || 1), pageCount);
  const from = (p - 1) * per;
  const slice = list.slice(from, from + per);

  const rows = slice.map((t, i) =>
    row(pName(t), actId(verb, g.chatId, g.round, t.jid), `رقم ${from + i + 1}`));
  if (p > 1) rows.push(row('⬅️ الصفحة السابقة', pageId(action, g.chatId, g.round, p - 1)));
  if (p < pageCount) rows.push(row('➡️ الصفحة التالية', pageId(action, g.chatId, g.round, p + 1)));
  rows.push(...extra);

  const nums = slice.map((t, i) => `${from + i + 1}. ${pName(t)}`).join('\n') || '— مفيش حد ينفع تختاره';
  const head = action === 'vote'
    ? `🗳️ *التصويت — الجولة ${g.round}*`
    : `🌙 *الليل ${g.round}*`;
  const ask = action === 'kill' ? '🔪 اختار ضحيتك الليلة:'
    : action === 'protect' ? '💉 مين هتحميه الليلة؟'
      : action === 'check' ? '🕵️ مين هتحقق معاه؟'
        : 'اختار مين تخرجه النهاردة:';

  const lines = [`${head}`, '', ask, nums];
  if (pageCount > 1) lines.push('', `📄 صفحة ${p} من ${pageCount}`);
  if (action === 'protect') lines.push(docHint(player));
  lines.push('', '👆 اضغط الزرار تحت وهتلاقي القايمة، واختار الاسم من جوّاها.');
  lines.push(`⌨️ لو القايمة مش ظاهرة: *${P()}قاتل ${TYPED[action]} [رقم]*`);

  return { text: lines.filter(x => x !== undefined).join('\n'), rows, page: p, pageCount, targets: list };
}

function docHint(player) {
  return player.lastProtect
    ? '⚠️ مش هتقدر تحمي نفس الشخص ليلتين ورا بعض.'
    : '✅ تقدر تحمي نفسك.';
}

/* ================= الصالة ================= */
/* الصالة فيها 3 أزرار بس، بنفس الترتيب كل لعبة. */
const lobbyRows = () => [
  row('✅ انضمام', cmd('انضمام')),
  row('🎮 ابدأ اللعبة', cmd('ابدا')),
  row('📜 القواعد', cmd('قواعد'))
];

/* شاشة القواعد فيها زرار الإنهاء، عشان يفضل كل حاجة بضغطة. */
const rulesRows = () => [
  row('✅ انضمام', cmd('انضمام')),
  row('🎮 ابدأ اللعبة', cmd('ابدا')),
  row('🏁 إنهاء', cmd('انهاء'))
];

function sendLobby(chatId, note) {
  const g = global.killerGames[chatId];
  if (!g) return;
  const lines = g.players.map((p, i) => `${i + 1}. ${pName(p)}`).join('\n') || '— لسه محدش انضم';
  const need = MIN_PLAYERS - g.players.length;
  const head = note ? `${note}\n\n` : '';
  return say(chatId,
    `${head}🔪 *لعبة القاتل*\n\n👥 اللاعبين (${g.players.length}/${MAX_PLAYERS}):\n${lines}\n\n` +
    `${need > 0 ? `⚠️ فاضل ${need} لاعبين على الأقل عشان نبدأ.` : '✅ العدد كفاية، الهوست بس اللي يضغط ابدأ.'}\n` +
    `👆 اضغط الزرار.`,
    lobbyRows(), { mode: 'buttons' });
}

/* ================= بدء اللعبة ================= */
async function startGame(chatId) {
  const g = global.killerGames[chatId];
  if (!g) return;
  clearTimers(chatId);
  g.phase = 'roles';
  g.round = 0;
  g.votes = {};
  g.updated = Date.now();

  const roles = buildRoles(g.players.length);
  g.players.forEach((p, i) => {
    p.role = roles[i];
    p.alive = true;
    p.deadRound = null;
    p.lastProtect = null;
  });

  const killers = g.players.filter(p => p.role === 'killer');
  const names = g.players.map(p => pName(p)).join(' — ');

  for (const p of g.players) {
    let text = ROLE_BRIEF[p.role] || ROLE_BRIEF.citizen;
    if (p.role === 'killer' && killers.length > 1) {
      text += `\n\n🩸 *شركاؤك في الدم:*\n${killers.filter(k => k !== p).map(k => `• ${pName(k)}`).join('\n')}\nاتفقوا مع بعض على الضحية، وكل واحد فيكم يختار من القايمة بتاعته.`;
    }
    await dm(p.jid, `🎭 *اللعبة بدأت*\n\n${text}`);
  }

  await say(chatId,
    `🎭 *تم توزيع الأدوار!*\n\n👥 اللاعبين (${g.players.length}):\n${names}\n\n📩 كل واحد فيكم استلم دوره في *الخاص* من البوت، ومحدش بيشوف دور حد تاني.\nلو رسالة الدور مجاتلكش، اضغط *دوري* تحت.\n\n🌙 أول ليل هيبدأ بعد ${Math.round(START_MS / 1000)} ثواني...`,
    [row('🎭 دوري', cmd('دوري')), row('🔪 مين عايش', cmd('مين')), row('📜 القواعد', cmd('قواعد'))],
    { mode: 'buttons' });
  schedule(chatId, 'start', START_MS, () => startNight(chatId));
}

/* ============================================================================
   الليل
   ============================================================================ */
function nightReady(g) {
  const alive = aliveOf(g);
  const killers = alive.filter(p => p.role === 'killer');
  if (!killers.length) return false;
  if (killers.some(k => !g.night.kill[dg(k.jid)])) return false;
  const doc = alive.find(p => p.role === 'doctor');
  if (doc && !g.night.protect) return false;
  const cop = alive.find(p => p.role === 'police');
  if (cop && !g.night.check) return false;
  return true;
}

async function startNight(chatId) {
  const g = global.killerGames[chatId];
  if (!g || g.phase === 'over') return;
  clearTimers(chatId);
  g.round++;
  g.phase = 'night';
  g.votes = {};
  g.night = { kill: {}, protect: null, check: null };
  g.updated = Date.now();

  const alive = aliveOf(g);
  const secs = Math.round(NIGHT_MS / 1000);
  await say(chatId,
    `🌙 *الليل ${g.round}* 🌙\n\nالجروب كله بينام... 😴\nاللي معاه دور في الليل هيلاقي رسالة من البوت في الخاص، فيها زرار واحد بيفتح قايمة الأسامي.\n\n⏳ عندكم ${secs} ثانية (أو أول ما الكل يخلص).`);

  const open = async (p, action) => {
    const d = buildPick(g, p, action);
    if (!d.targets.length) return;
    await dm(p.jid, `${d.text}\n⏳ عندك ${secs} ثانية، أو أول ما الكل يخلص.`, d.rows, { mode: 'list' });
  };

  for (const k of alive.filter(p => p.role === 'killer')) await open(k, 'kill');
  const doc = alive.find(p => p.role === 'doctor');
  if (doc) await open(doc, 'protect');
  const cop = alive.find(p => p.role === 'police');
  if (cop) await open(cop, 'check');

  if (nightReady(g)) return resolveNight(chatId, 'ready');
  schedule(chatId, 'night', NIGHT_MS, () => resolveNight(chatId, 'timeout'));
}

/* ============================================================================
   اختيارات الليل (من الخاص) — كلها من قايمة، ونفس الحمايات للأرقام المكتوبة
   ============================================================================ */
function findTarget(list, arg) {
  const raw = toLatin(String(arg || '')).trim();
  const num = parseInt(raw.replace(/[^0-9]/g, ''), 10);
  if (!isNaN(num) && num >= 1 && num <= list.length) return list[num - 1];
  const name = norm(raw);
  if (!name) return null;
  const exact = list.find(p => norm(pName(p)) === name);
  if (exact) return exact;
  const part = list.filter(p => norm(pName(p)).includes(name));
  if (part.length === 1) return part[0];
  return null;
}

const NEED_ROLE = { kill: 'killer', protect: 'doctor', check: 'police' };
const ROLE_AR = { killer: 'القاتل', doctor: 'الطبيب', police: 'الشرطي' };

// بنبعت الاختيار من أول وجديد (بعد زرار قديم أو اختيار مش متاح)
async function resendPick(chatId, player, action, note) {
  const g = global.killerGames[chatId];
  if (!g || g.phase !== 'night') return;
  const d = buildPick(g, player, action);
  if (!d.targets.length) return dm(player.jid, note || '⚠️ مفيش حد متاح تختاره.');
  return dm(player.jid, `${note ? `${note}\n\n` : ''}${d.text}`, d.rows, { mode: 'list' });
}

async function nightAction(chatId, player, action, arg, m) {
  const g = global.killerGames[chatId];
  if (!g) return dm(player.jid, '⌛ اللعبة دي خلصت أو اتلغت.');

  // حماية 1: المرحلة
  if (g.phase !== 'night') {
    return dm(player.jid, `⌛ مفيش ليل شغال دلوقتي (${phaseWord(g.phase)}). استنى البوت يبعتلك في الليل.`);
  }

  // حماية 2: الدور
  if (player.role !== NEED_ROLE[action]) {
    return dm(player.jid, `⛔ إنت مش ${ROLE_AR[NEED_ROLE[action]]}، الاختيار ده مش ليك.`);
  }

  // حماية 3: اللاعب لسه في اللعبة
  const me = g.players.find(p => p.jid === player.jid);
  if (!me || !me.alive) return dm(player.jid, '⛔ إنت بره اللعبة، مش بتختار تاني.');

  const picked = parsePick(arg);

  // حماية 4: زرار من جولة قديمة
  if (picked && picked.round !== g.round) {
    return resendPick(chatId, me, action,
      `⌛ الاختيار ده من جولة قديمة (جولة ${picked.round}) والجولة الشغالة ${g.round}.`);
  }

  const targets = eligibleTargets(g, action, me);
  let t = null;

  if (picked) {
    if (picked.target === 'skip') {
      return dm(player.jid, '⚠️ مفيش تخطي في الليل. لازم تختار حد من القايمة.');
    }
    t = targets.find(p => dg(p.jid) === picked.target);
    if (!t) {
      // حماية 5: اللاعب خرج / مش متاح
      const any = g.players.find(p => dg(p.jid) === picked.target);
      const why = !any ? 'اللاعب ده مش في اللعبة.'
        : !any.alive ? `*${pName(any)}* خرج من اللعبة خلاص، مش ينفع تختاره.`
          : action === 'protect' && any.jid === me.lastProtect ? `*${pName(any)}* حميته الليلة اللي فاتت، مش ينفع تحميه ليلتين ورا بعض.`
            : action === 'check' && any.jid === me.jid ? 'مش ينفع تحقق مع نفسك.'
              : `*${pName(any)}* مش متاح ليك الليلة.`;
      return resendPick(chatId, me, action, `⚠️ ${why}`);
    }
  } else {
    // آخر حل: الاختيار بالرقم المكتوب
    t = findTarget(targets, arg);
    if (!t) {
      const d = buildPick(g, me, action);
      return dm(player.jid, `⚠️ مفيش لاعب بالرقم أو الاسم ده.\n\n${d.text}`, d.rows);
    }
  }

  if (action === 'kill') {
    const prev = g.night.kill[dg(me.jid)];
    if (prev === t.jid) return dm(player.jid, `✅ اختيارك اتسجل خلاص: *${pName(t)}*.\n\n${aliveOf(g).filter(p => p.role === 'killer' && p.jid !== me.jid).length ? 'استنى باقي الشركاء يختاروا.' : 'استنى الصبح...'}`);
    g.night.kill[dg(me.jid)] = t.jid;
    g.updated = Date.now();
    await dm(me.jid, `✅ *اتسجل.* الضحية: *${pName(t)}*${prev ? '\n🔄 غيّرت اختيارك.' : ''}\n\n${aliveOf(g).filter(p => p.role === 'killer' && p.jid !== me.jid).length ? 'استنى باقي الشركاء يختاروا.' : 'استنى الصبح...'}`);
  } else if (action === 'protect') {
    if (g.night.protect === t.jid) return dm(player.jid, `✅ اختيارك اتسجل خلاص: هتحمي *${pName(t)}* الليلة.`);
    const prev = g.night.protect;
    g.night.protect = t.jid;
    g.updated = Date.now();
    await dm(me.jid, `✅ *اتسجل.* هتحمي *${pName(t)}* الليلة.${prev ? '\n🔄 غيّرت اختيارك.' : ''}`);
  } else if (action === 'check') {
    if (g.night.check === t.jid) return dm(player.jid, `✅ حققت مع *${pName(t)}* خلاص الليلة. النتيجة وصلتك فوق.`);
    g.night.check = t.jid;
    g.updated = Date.now();
    const isKiller = t.role === 'killer';
    await dm(me.jid, isKiller
      ? `🚨 *نتيجة التحقيق:* *${pName(t)}* 🔪 *قاتل!*\n\nدلوقتي إنت عارف. المشكلة إنك لازم تقنع الباقي من غير ما القاتل يعرف إنك الشرطي.`
      : `✅ *نتيجة التحقيق:* *${pName(t)}* بريء، مش من القتلة.\n\nسجّلها عندك، وهتفيدك في التصويت.`);
  }

  const cur = global.killerGames[chatId];
  if (cur && cur.phase === 'night' && nightReady(cur)) return resolveNight(chatId, 'ready');
}

/* ================= نهاية الليل ================= */
function checkWin(g) {
  const alive = aliveOf(g);
  const killers = alive.filter(p => p.role === 'killer').length;
  if (!killers) return 'town';
  if (killers >= alive.length - killers) return 'killer';
  return null;
}

async function resolveNight(chatId, reason) {
  const g = global.killerGames[chatId];
  if (!g || g.phase !== 'night') return;
  clearTimers(chatId);
  g.phase = 'dawn';
  g.updated = Date.now();

  const alive = aliveOf(g);
  const doc = alive.find(p => p.role === 'doctor');
  if (doc && g.night.protect) doc.lastProtect = g.night.protect;

  const counts = {};
  for (const v of Object.values(g.night.kill || {})) counts[v] = (counts[v] || 0) + 1;
  let victimJid = null;
  const entries = Object.entries(counts);
  if (entries.length) {
    const max = Math.max(...entries.map(e => e[1]));
    // ترتيب ثابت لو أكتر من قاتل اختاروا نفس العدد: أول واحد في ترتيب الانضمام
    const top = entries.filter(e => e[1] === max).map(e => e[0]);
    const idx = j => g.players.findIndex(p => p.jid === j);
    top.sort((a, b) => idx(a) - idx(b));
    victimJid = top[0];
  }
  const victim = victimJid ? g.players.find(p => p.jid === victimJid) : null;
  const saved = victim && g.night.protect === victim.jid;

  let text;
  if (!victim) {
    text = `☀️ *الصبح ${g.round}*\n\nالقاتل نام الليلة... محدش مات. 🤷\n\nخلوا عينكم على بعض، في حد فيكم ساكت أكتر من اللازم.`;
  } else if (saved) {
    text = `☀️ *الصبح ${g.round}*\n\n💉 حد حاول يقتل الليلة، بس الطبيب كان صاحي ولحّق الضحية في آخر لحظة.\n\nمحدش مات... النهاردة الكل هيتناقش بجد. 😐`;
  } else {
    victim.alive = false;
    victim.deadRound = g.round;
    text = `☀️ *الصبح ${g.round}*\n\n💀 لقينا *${pName(victim)}* مقتول في بيته.\n${REVEAL_ROLE_ON_DEATH ? `دوره كان: *${ROLE_NAME[victim.role]}*` : ''}\n\n${tagOf(victim)} خرج من اللعبة، ومش مسموح له يتكلم تاني.`;
  }
  await say(chatId, text, [row('🔪 مين عايش', cmd('مين'))], { mentions: victim ? [victim.jid] : [] });

  const win = checkWin(g);
  if (win) return finish(chatId, win);
  return startDay(chatId);
}

/* ============================================================================
   النهار والنقاش
   ============================================================================ */
async function startDay(chatId) {
  const g = global.killerGames[chatId];
  if (!g || g.phase === 'over') return;
  clearTimers(chatId);
  g.phase = 'day';
  g.votes = {};
  g.updated = Date.now();
  const alive = aliveOf(g);
  if (alive.length <= 1) return finish(chatId, checkWin(g) || 'town');

  await say(chatId,
    `🗣️ *النهار ${g.round}*\n\n👥 العايشين (${alive.length}):\n${numbered(alive)}\n\n⏳ عندكم ${Math.round(DAY_MS / 1000)} ثانية نقاش.\nمين كان ساكت؟ مين بيدافع عن نفسه زيادة؟ مين بيغيّر كلامه؟\n\n🗳️ بعد النقاش هفتح التصويت بقايمة فيها الأسامي.`,
    [row('🔪 مين عايش', cmd('مين')), row('📜 القواعد', cmd('قواعد'))]);
  schedule(chatId, 'day', DAY_MS, () => startVote(chatId));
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
    g.votes = {};
    g.updated = Date.now();
    schedule(chatId, 'vote', VOTE_MS, () => tallyVotes(chatId));
  } else if (g.phase !== 'vote') {
    return;
  }
  const secs = Math.round(VOTE_MS / 1000);
  const d = buildPick(g, null, 'vote', page || 1);
  return say(chatId,
    `${d.text}\n\n⏳ ${secs} ثانية، والأصوات بتتغير لحد آخر لحظة.`,
    d.rows, { mode: 'list' });
}

async function castVote(chatId, voter, arg, m) {
  const g = global.killerGames[chatId];
  if (!g) return say(chatId, '⌛ مفيش لعبة شغالة.');
  if (g.phase !== 'vote') return say(chatId, `⌛ مفيش تصويت شغال دلوقتي (${phaseWord(g.phase)}).`);

  const alive = aliveOf(g);
  const me = alive.find(p => p.jid === voter.jid || dg(p.jid) === dg(voter.jid));
  if (!me) return say(chatId, '⛔ اللي خرج من اللعبة مش بيصوّت.');

  const picked = parsePick(arg);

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
      : findTarget(alive, arg);

    // حماية: اللاعب خرج أو مش موجود
    if (!t) {
      const gone = picked ? g.players.find(p => dg(p.jid) === picked.target) : null;
      const why = gone && !gone.alive ? `*${pName(gone)}* خرج من اللعبة خلاص.` : 'مفيش لاعب بالرقم أو الاسم ده.';
      const d = buildPick(g, null, 'vote');
      return say(chatId, `⚠️ ${why}\n\n${d.text}`, d.rows, { mode: 'list' });
    }
    // حماية: تصويت على نفسك
    if (t.jid === me.jid) return say(chatId, '⚠️ متقدرش تصوّت على نفسك 😄');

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
  g.updated = Date.now();

  const alive = aliveOf(g);
  const votes = g.votes || {};
  const counts = {};
  let skipped = 0;
  for (const [voterKey, targetJid] of Object.entries(votes)) {
    if (targetJid === 'skip') { skipped++; continue; }
    const t = alive.find(p => p.jid === targetJid);
    if (!t) continue;
    const key = dg(t.jid);
    counts[key] = counts[key] || { p: t, n: 0, voters: [] };
    counts[key].n++;
    const vp = g.players.find(p => dg(p.jid) === voterKey);
    counts[key].voters.push(vp ? pName(vp) : voterKey);
  }

  const rows = Object.values(counts).sort((a, b) => b.n - a.n);
  let board = rows.map(r => `• *${pName(r.p)}* — ${r.n} ${r.n > 2 ? 'أصوات' : 'صوت'} (${r.voters.join('، ')})`).join('\n');
  if (skipped) board += `${board ? '\n' : ''}• تخطي — ${skipped}`;
  if (!board) board = '— محدش صوّت';

  if (!rows.length) {
    await say(chatId, `🗳️ *نتيجة التصويت:*\n${board}\n\n😐 محدش صوّت على حد. محدش بيخرج، والليل جاي.`);
    return startNight(chatId);
  }

  const top = rows[0];
  const tied = rows.filter(r => r.n === top.n);
  if (tied.length > 1) {
    await say(chatId, `🗳️ *نتيجة التصويت:*\n${board}\n\n⚖️ تعادل! ${tied.map(r => `*${pName(r.p)}*`).join(' و ')} عليهم نفس الأصوات، ومحدش بيخرج.\n\n🌙 الليل جاي...`);
    return startNight(chatId);
  }

  top.p.alive = false;
  top.p.deadRound = g.round;
  await say(chatId,
    `🗳️ *نتيجة التصويت:*\n${board}\n\n⚖️ الجروب قرر يخرج *${pName(top.p)}*.\n${REVEAL_ROLE_ON_DEATH ? `دوره كان: *${ROLE_NAME[top.p.role]}*` : ''}`,
    [row('🔪 مين عايش', cmd('مين'))], { mentions: [top.p.jid] });

  const win = checkWin(g);
  if (win) return finish(chatId, win);
  return startNight(chatId);
}

/* ================= نهاية اللعبة ================= */
async function finish(chatId, winner) {
  const g = global.killerGames[chatId];
  if (!g) return;
  clearTimers(chatId);
  const killers = g.players.filter(p => p.role === 'killer');
  const list = g.players.map(p => `${p.alive ? '🟢' : '⚫'} ${pName(p)} — ${ROLE_NAME[p.role]}`).join('\n');
  recordGame(chatId, g, winner);
  const text = winner === 'killer'
    ? `🔪🔪 *القتلة كسبوا!* 🔪🔪\n\nالقتلة اللي كانوا بينكم: ${killers.map(tagOf).join(' و ')}\nبقوا مساويين للمدينة أو أكتر، وخلاص مفيش حد يقدر يوقفهم.\n\n📋 *الأدوار:*\n${list}`
    : `🏆🏆 *المدينة كسبت!* 🏆🏆\n\nكل القتلة خرجوا. ${killers.map(tagOf).join(' و ')} كانوا القتلة.\n\n📋 *الأدوار:*\n${list}`;
  destroy(chatId);
  return say(chatId, `${text}`, [
    row('🔄 لعبة جديدة', cmd('')),
    row('🏆 الترتيب', cmd('ترتيب')),
    row('📜 القواعد', cmd('قواعد'))
  ], { mentions: killers.map(p => p.jid), mode: 'buttons' });
}

/* ================= إغلاق اللعبة الخاملة ================= */
if (!global.killerWatchdog) {
  global.killerWatchdog = setInterval(() => {
    for (const [chatId, g] of Object.entries(global.killerGames)) {
      if (Date.now() - (g.updated || 0) > IDLE_MINUTES * 60000) {
        destroy(chatId);
        if (global.killerSock) global.killerSock.sendMessage(chatId, { text: `⌛ *اتقفلت لعبة القاتل لعدم النشاط.*\n\n${FOOTER}` }).catch(() => {});
      }
    }
  }, 60000);
  if (global.killerWatchdog.unref) global.killerWatchdog.unref();
}

/* ============================================================================
   أوامر الجروب
   ============================================================================ */
const NIGHT_WORD = {
  قتل: 'kill', اقتل: 'kill', اموت: 'kill',
  حمايه: 'protect', احمي: 'protect', حمي: 'protect',
  تحقق: 'check', تحقيق: 'check', افحص: 'check', فحص: 'check'
};
const GROUP_ONLY = ['انضمام', 'اشترك', 'ابدا', 'ابدأ', 'صوت', 'مين', 'اللاعبين', 'ترتيب', 'خروج', 'الغاء', 'انهاء', 'صفحه'];

async function handle(chatId, m, args) {
  const list = toList(args, m.args);
  const sub = list[0] || '';
  const rest = list.slice(1).join(' ');
  const mine = idsOf(m);
  const sender = senderJid(m);

  if (sub === 'ترتيب') return sendBoard(chatId);
  if (sub === 'قواعد' || sub === 'شرح') return say(chatId, RULES, rulesRows(), { mode: 'buttons' });

  // اختيارات الليل مكانها الخاص، مش الجروب
  if (NIGHT_WORD[sub]) {
    return say(chatId, '🌙 اختيارات الليل بتتبعت في *الخاص* بس. البوت بيبعتلك القايمة هناك كل ليلة.');
  }

  let g = global.killerGames[chatId];

  if (!g) {
    if (['صوت', 'انهاء', 'مين', 'اللاعبين', 'صفحه', 'خروج', 'الغاء', 'دوري'].includes(sub)) {
      return say(chatId, `⌛ مفيش لعبة شغالة دلوقتي.\n\n👆 اضغط *لعبة جديدة* وابدأوا.`, [row('🔪 لعبة جديدة', cmd(''))], { mode: 'buttons' });
    }
    g = global.killerGames[chatId] = {
      chatId, phase: 'lobby', players: [], hostIds: mine, round: 0,
      night: null, votes: {}, updated: Date.now()
    };
  }
  const wasIdle = Date.now() - (g.updated || 0) > IDLE_END_MS;
  g.updated = Date.now();

  const me = g.players.find(p => p.ids.some(x => mine.includes(x)));
  const isHost = g.hostIds.some(x => mine.includes(x));

  /* ----- صفحة في قايمة التصويت ----- */
  if (sub === 'صفحه') {
    const pg = parsePage(rest);
    if (!pg) return say(chatId, '⌛ القايمة دي مش شغالة. اكتب *' + `${P()}قاتل صوت` + '* عشان تطلعلك قايمة جديدة.');
    if (pg.gidNum !== gidNum(chatId)) return say(chatId, '⚠️ القايمة دي من جروب تاني.');
    if (pg.round !== g.round) return say(chatId, `⌛ القايمة دي من جولة قديمة (جولة ${pg.round}) والجولة الشغالة ${g.round}.\n\nاكتب *${P()}قاتل صوت* عشان تطلعلك قايمة جديدة.`);
    if (g.phase !== 'vote') return say(chatId, `⌛ التصويت قفل (${phaseWord(g.phase)}).`);
    return startVote(chatId, pg.page);
  }

  /* ----- دوري: البوت يبعت الدور في الخاص تاني ----- */
  if (sub === 'دوري') {
    if (!me) return say(chatId, '⚠️ إنت مش مسجل في اللعبة دي.', lobbyRows(), { mode: 'buttons' });
    if (!me.role) return say(chatId, '⌛ الأدوار لسه ما اتوزعتش. الدور بيوصلك أول ما اللعبة تبدأ.', lobbyRows(), { mode: 'buttons' });
    await dm(me.jid, `🎭 *دورك*\n\n${ROLE_BRIEF[me.role] || ROLE_BRIEF.citizen}`);
    return say(chatId, `📩 بعتلك دورك في الخاص يا ${pName(me)} — محدش تاني شافه.`, [], null);
  }

  /* ----- انضمام ----- */
  if (sub === 'انضمام' || sub === 'اشترك') {
    if (g.phase !== 'lobby') return say(chatId, '⚠️ اللعبة بدأت. استنى اللعبة الجاية.');
    if (me) return say(chatId, '⚠️ إنت مسجل بالفعل.', lobbyRows(), { mode: 'buttons' });
    if (g.players.length >= MAX_PLAYERS) return say(chatId, `⚠️ العدد كامل (${MAX_PLAYERS} لاعب).`);
    const np = { jid: sender, ids: mine, name: m.pushName || '', role: null, alive: true, lastProtect: null, deadRound: null };
    g.players.push(np);
    const need = MIN_PLAYERS - g.players.length;
    return say(chatId,
      `✅ *${pName(np)}* انضم — (${g.players.length}/${MAX_PLAYERS})\n${need > 0 ? `فاضل ${need} لاعبين على الأقل عشان نبدأ.` : 'العدد كفاية، الهوست بس اللي يضغط ابدأ.'}`,
      lobbyRows(), { mode: 'buttons' });
  }

  /* ----- خروج من الصالة ----- */
  if (sub === 'خروج' || sub === 'الغاء') {
    if (g.phase !== 'lobby') return say(chatId, '⚠️ مينفعش تخرج بعد ما اللعبة بدأت. استخدم *إنهاء* لو اللعبة واقفة.');
    if (me) g.players = g.players.filter(p => p !== me);
    return sendLobby(chatId);
  }

  /* ----- ابدأ ----- */
  if (sub === 'ابدا' || sub === 'ابدأ') {
    if (g.phase !== 'lobby') return say(chatId, '⚠️ اللعبة شغالة بالفعل.');
    if (!isHost) return say(chatId, '⛔ الهوست بس هو اللي يبدأ اللعبة.');
    if (g.players.length < MIN_PLAYERS) {
      return say(chatId, `❌ لازم ${MIN_PLAYERS} لاعبين على الأقل.\n👥 العدد الحالي: ${g.players.length}`,
        [row('✅ انضمام', cmd('انضمام')), row('🎮 ابدأ اللعبة', cmd('ابدا')), row('🏁 إنهاء', cmd('انهاء'))], { mode: 'buttons' });
    }
    return startGame(chatId);
  }

  /* ----- مين عايش ----- */
  if (sub === 'مين' || sub === 'اللاعبين') {
    if (g.phase === 'lobby') return sendLobby(chatId);
    const alive = aliveOf(g);
    const dead = g.players.filter(p => !p.alive);
    let text = `🔪 *حالة اللعبة* — الجولة ${g.round}\n\n🟢 عايشين (${alive.length}):\n${numbered(alive)}`;
    if (dead.length) text += `\n\n⚫ خرجوا (${dead.length}):\n${dead.map(p => `• ${pName(p)}`).join('\n')}`;
    text += `\n\n⏱️ المرحلة: ${phaseWord(g.phase)}`;
    if (g.phase === 'vote') text += `\n🗳️ التصويت شغال — ${Object.keys(g.votes || {}).length}/${alive.length} صوّتوا.`;
    const rows = g.phase === 'vote'
      ? [row('🗳️ قايمة التصويت', cmd('صوت')), row('📜 القواعد', cmd('قواعد'))]
      : g.phase === 'lobby' ? lobbyRows()
        : [row('🎭 دوري', cmd('دوري')), row('📜 القواعد', cmd('قواعد'))];
    return say(chatId, text, rows, { mode: 'buttons' });
  }

  /* ----- تصويت ----- */
  if (sub === 'صوت') {
    const picked = parsePick(rest);
    if (picked && picked.gidNum !== gidNum(chatId)) return say(chatId, '⚠️ الاختيار ده من جروب تاني.');
    if (g.phase !== 'vote') return say(chatId, `⌛ مفيش تصويت شغال دلوقتي (${phaseWord(g.phase)}).`);
    if (!me || !me.alive) return say(chatId, '⛔ اللي خرج من اللعبة مش بيصوّت.');
    return castVote(chatId, me, rest, m);
  }

  /* ----- إنهاء ----- */
  if (sub === 'انهاء') {
    if (!isHost && !wasIdle) return say(chatId, '⛔ الهوست بس هو اللي يقدر ينهي اللعبة (أو أي لاعب بعد 5 دقايق خمول).');
    destroy(chatId);
    return say(chatId, `🏁 *تم إنهاء لعبة القاتل.*\n\n👆 اضغط *لعبة جديدة* لو عايزين تبدأوا من الأول.`,
      [row('🔪 لعبة جديدة', cmd('')), row('🏆 الترتيب', cmd('ترتيب'))], { mode: 'buttons' });
  }

  /* ----- أي حاجة تانية ----- */
  if (g.phase === 'lobby') return sendLobby(chatId);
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
    if (hit.g.round !== pg.round) return resendPick(hit.gid, hit.p, pg.action, `⌛ القايمة دي من جولة قديمة (جولة ${pg.round}) والجولة الشغالة ${hit.g.round}.`);
    if (hit.g.phase !== 'night') return dm(chatId, `⌛ مفيش ليل شغال دلوقتي (${phaseWord(hit.g.phase)}).`);
    const d = buildPick(hit.g, hit.p, pg.action, pg.page);
    return dm(chatId, `${d.text}`, d.rows);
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
    const lines = games.map(x => `• ${gLabel(x.gid)} — دورك: *${x.p.role ? ROLE_NAME[x.p.role] : 'لسه'}* — ${phaseWord(x.g.phase)} (جولة ${x.g.round})`);
    const rows = games.length > 1 ? games.map((x, i) => row(gLabel(x.gid), cmd(`جروب ${i + 1}`))) : [];
    return dm(chatId,
      `🎭 *حالتك*\n\n${lines.join('\n')}\n\n${active.length ? '🌙 الليل شغال — قايمة الاختيار بتاعتك في آخر رسالة من البوت.' : '⏳ استنى البوت يبعتلك القايمة في الليل.'}`,
      rows);
  }

  /* ----- اختيار مكتوب بالأرقام (آخر حل) ----- */
  const active = games.filter(x => x.g.phase === 'night' && x.p.alive);
  if (!active.length) {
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

module.exports = {
  command: 'قاتل',
  description: 'لعبة القاتل (مافيا) — أدوار سرية في الخاص، ليل ونهار، تصويت وخروج — كله بقايمة وزراير',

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
  }
};
