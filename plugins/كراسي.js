const fs = require('fs');
const path = require('path');
const config = require('../config');
const { sendButtons } = require('../utils/buttons');

/* ================= الإعدادات (غيّر منها براحتك) ================= */
const FOOTER = '『𝐒𝐊𝐀𝐌𝐎𝐓𝐎 𝐁𝐎𝐓』';
const MIN_PLAYERS = 3;
const MAX_PLAYERS = 25;
const MUSIC_MIN_MS = 7000;            // أقل مدة للموسيقى
const MUSIC_MAX_MS = 18000;           // أقصى مدة للموسيقى
const SIT_SECONDS = 20;               // وقت القعدة بعد الوقف (اللي ما ضغطش بيخرج)
const COUNTDOWN_MS = 5000;            // العد التنازلي قبل أول جولة
const NEXT_ROUND_MS = 6000;           // الراحة بين الجولات
const EARLY_ELIMINATES = true;        // القعدة قبل الوقف = خروج
const FAKE_FROM_ROUND = 3;            // من أنهي جولة يبدأ الوقف الكاذب
const FAKE_CHANCE = 0.35;             // احتمال الوقف الكاذب
const BIG_GAME_FROM = 12;             // أكتر من كده يخرج اتنين في الجولة
const IDLE_MINUTES = 30;              // إغلاق اللعبة الخاملة
const IDLE_END_MS = 5 * 60 * 1000;    // بعدها أي لاعب يقدر ينهي اللعبة

const MUSIC_LINES = [
  '🎶 الموسيقى شغالة.. لفّوا حوالين الكراسي!',
  '🎵 رقّصوا رجولكم وعينكم على الكراسي!',
  '🎼 الموسيقى عالية.. محدش يقعد دلوقتي!',
  '🎧 لفّ لفّ لفّ.. وركّز!'
];
const FAKE_LINES = [
  '🛑 وقف.. لا لا 😂 كنت بهزر! كمّلوا لف! 🎶',
  '🛑🛑 وقفـ.. 😈 إنذار كاذب! الموسيقى لسه شغالة! 🎵',
  '⚠️ وقفت؟.. لا ده كان اختبار لأعصابكم 😏 كمّلوا!'
];

const RULES =
`📜 *قواعد الكراسي*

1️⃣ الموسيقى بتشتغل لمدة عشوائية، والكراسي أقل من اللاعبين بواحد.
2️⃣ لما أقول *وقفت*، اضغط 🪑 *اقعد* بأسرع ما تقدر.
3️⃣ اللي مفيش له كرسي يخرج، والباقي بيكملوا.
4️⃣ ⚠️ لو قعدت *قبل* الوقف بتخرج فوراً! والبوت ممكن يخدعكم بوقف كاذب 😈
5️⃣ لو اللاعبين أكتر من ${BIG_GAME_FROM} بيخرج اتنين في الجولة.
6️⃣ اللي ما بيضغطش في الوقت بيخرج.
7️⃣ آخر واحد يفضل هو الفايز 🏆`;

/* ================= أدوات ================= */
const norm = s => String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
const dg = j => String(j || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
const idsOf = m => [dg(m.key?.participant), dg(m.key?.participantAlt)].filter(Boolean);
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const tag = p => `@${dg(p.mention)}`;
const aliveOf = g => g.players.filter(p => p.alive);

global.kraasiGames = global.kraasiGames || {};
global.kraasiTimers = global.kraasiTimers || {};
global.kraasiLocks = global.kraasiLocks || new Map();

/* ================= الإحصائيات (على الـ Volume لو موجود) ================= */
const dataDir = process.env.DELETED_DIR || path.join(__dirname, '..', 'data');
const statsFile = path.join(dataDir, 'kraasi_stats.json');
try { fs.mkdirSync(dataDir, { recursive: true }); } catch (e) {}

function loadStats() {
  try { const j = JSON.parse(fs.readFileSync(statsFile, 'utf8')); return (j && typeof j === 'object') ? j : {}; } catch (e) { return {}; }
}
function saveStats(s) {
  try { const tmp = statsFile + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(s)); fs.renameSync(tmp, statsFile); } catch (e) { console.error('[كراسي] فشل حفظ الإحصائيات:', e.message); }
}
function recordGame(chatId, game, winner) {
  try {
    const stats = loadStats();
    const chat = stats[chatId] = stats[chatId] || {};
    for (const p of game.players) {
      const k = dg(p.mention);
      const rec = chat[k] = chat[k] || { name: '', wins: 0, games: 0 };
      rec.name = p.name || rec.name;
      rec.games++;
      if (winner && p === winner) rec.wins++;
    }
    saveStats(stats);
  } catch (e) { console.error('[كراسي] فشل تسجيل الإحصائيات:', e.message); }
}

/* ================= قفل لكل جروب (الضغطات المتزامنة بتتعالج واحدة واحدة) ================= */
function withLock(chatId, fn) {
  const prev = global.kraasiLocks.get(chatId) || Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  global.kraasiLocks.set(chatId, next.catch(() => {}));
  return next;
}

/* ================= الرسايل ================= */
const qr = (text, s) => ({ name: 'quick_reply', params: { display_text: text, id: `${config.prefix || '.'}كراسي ${s}`.trim() } });

function fallbackLines(buttons) {
  return buttons.filter(b => b.name === 'quick_reply').map(b => `${b.params.display_text}: ${b.params.id}`).join('\n');
}

async function say(chatId, text, buttons, mentions) {
  const sock = global.kraasiSock;
  if (!sock) return;
  if (buttons && buttons.length) {
    try {
      return await sendButtons(sock, chatId, { body: text, footer: FOOTER, buttons, mentions });
    } catch (e) {
      console.error('[كراسي] فشل الأزرار:', e.message);
      return sock.sendMessage(chatId, { text: `${text}\n\n${fallbackLines(buttons)}`, mentions: mentions || [] }).catch(() => {});
    }
  }
  return sock.sendMessage(chatId, { text, mentions: mentions || [] }).catch(e => console.error('[كراسي] فشل الإرسال:', e.message));
}

/* ================= المؤقتات ================= */
const timersOf = chatId => (global.kraasiTimers[chatId] = global.kraasiTimers[chatId] || {});
function clearTimers(chatId) {
  const t = global.kraasiTimers[chatId];
  if (t) for (const k of Object.keys(t)) if (t[k]) clearTimeout(t[k]);
  global.kraasiTimers[chatId] = {};
}
function destroy(chatId) {
  clearTimers(chatId);
  delete global.kraasiGames[chatId];
  delete global.kraasiTimers[chatId];
}
function schedule(chatId, name, ms, fn) {
  const t = timersOf(chatId);
  if (t[name]) clearTimeout(t[name]);
  t[name] = setTimeout(() => { withLock(chatId, fn).catch(e => console.error('[كراسي] مؤقت:', e.message)); }, ms);
}

if (!global.kraasiWatchdog) {
  global.kraasiWatchdog = setInterval(() => {
    for (const [chatId, g] of Object.entries(global.kraasiGames)) {
      if (Date.now() - (g.updated || 0) > IDLE_MINUTES * 60000) {
        destroy(chatId);
        if (global.kraasiSock) global.kraasiSock.sendMessage(chatId, { text: `⌛ *اتقفلت لعبة الكراسي لعدم النشاط.*\n\n${FOOTER}` }).catch(() => {});
      }
    }
  }, 60000);
  if (global.kraasiWatchdog.unref) global.kraasiWatchdog.unref();
}

/* ================= الشاشات ================= */
function sendLobby(chatId) {
  const g = global.kraasiGames[chatId];
  const lines = g.players.map((p, i) => `${i + 1}. ${p.name || 'لاعب ' + (i + 1)}`).join('\n') || '— لسه محدش انضم';
  return say(chatId,
    `🪑 *لعبة الكراسي*\n\n👥 اللاعبين (${g.players.length}/${MAX_PLAYERS}):\n${lines}\n\n✅ اضغط انضمام (الحد الأدنى ${MIN_PLAYERS} لاعبين).\n👑 الهوست بس هو اللي يبدأ اللعبة.`,
    [qr('✅ انضمام', 'انضمام'), qr('🎮 ابدأ اللعبة', 'ابدا'), qr('📜 القواعد', 'قواعد'), qr('🏁 إنهاء', 'انهاء')]);
}

async function startRound(chatId) {
  const g = global.kraasiGames[chatId];
  if (!g) return;
  clearTimers(chatId);
  const alive = aliveOf(g);
  if (alive.length <= 1) return finish(chatId);

  g.round++;
  g.phase = 'music';
  g.elim = alive.length > BIG_GAME_FROM ? 2 : 1;
  g.chairs = alive.length - g.elim;
  g.taken = 0;
  g.seatOrder = [];
  alive.forEach(p => { p.seated = false; });
  g.updated = Date.now();

  const names = alive.map((p, i) => `${i + 1}. ${p.name || 'لاعب'}`).join('\n');
  const round = g.round;
  await say(chatId,
    `🎵 *الجولة ${round}*\n\n🪑 الكراسي: *${g.chairs}*  |  👥 اللاعبين: *${alive.length}*\n\n${names}\n\n${pick(MUSIC_LINES)}\n⚠️ ${EARLY_ELIMINATES ? 'اللي يقعد قبل الوقف بيخرج!' : 'استنوا الوقف!'}`,
    [qr('🪑 اقعد', `قعد ${round}`)]);

  if (global.kraasiGames[chatId] !== g || g.round !== round) return;

  const musicMs = rnd(MUSIC_MIN_MS, MUSIC_MAX_MS);
  schedule(chatId, 'music', musicMs, () => stopMusic(chatId, round));

  if (round >= FAKE_FROM_ROUND && musicMs > 9000 && Math.random() < FAKE_CHANCE) {
    schedule(chatId, 'fake', Math.floor(musicMs * 0.55), async () => {
      const cur = global.kraasiGames[chatId];
      if (cur && cur.phase === 'music' && cur.round === round) await say(chatId, pick(FAKE_LINES));
    });
  }
}

async function stopMusic(chatId, round) {
  const g = global.kraasiGames[chatId];
  if (!g || g.phase !== 'music' || g.round !== round) return;
  g.phase = 'sit';
  g.stopAt = Date.now();
  g.updated = Date.now();
  await say(chatId,
    `🛑🛑 *وقفت الموسيقى!* 🛑🛑\n\n🪑 اقعد دلوقتي! فيه *${g.chairs}* كراسي بس!\n⏳ معاك ${SIT_SECONDS} ثانية`,
    [qr('🪑 اقعد', `قعد ${round}`)]);
  if (global.kraasiGames[chatId] !== g || g.round !== round) return;
  schedule(chatId, 'sit', SIT_SECONDS * 1000, () => endRound(chatId, round, 'timeout'));
}

async function afterRound(chatId, text, mentions) {
  const g = global.kraasiGames[chatId];
  if (!g) return;
  g.phase = 'between';
  g.updated = Date.now();
  const alive = aliveOf(g);
  if (alive.length <= 1) {
    await say(chatId, text, null, mentions);
    return finish(chatId);
  }
  await say(chatId, `${text}\n\n👥 فاضل *${alive.length}* لاعبين\n⏳ الجولة الجاية بعد ${Math.round(NEXT_ROUND_MS / 1000)} ثواني...`, null, mentions);
  schedule(chatId, 'next', NEXT_ROUND_MS, () => startRound(chatId));
}

async function endRound(chatId, round, reason) {
  const g = global.kraasiGames[chatId];
  if (!g || g.phase !== 'sit' || g.round !== round) return;
  clearTimers(chatId);

  // محدش ضغط خالص
  if (g.taken === 0) {
    g.idleRounds = (g.idleRounds || 0) + 1;
    if (g.idleRounds >= 2) {
      destroy(chatId);
      return say(chatId, `😴 محدش بيضغط! اتقفلت اللعبة لعدم التفاعل.\n\n${FOOTER}`);
    }
    g.phase = 'between';
    await say(chatId, '😴 محدش قعد! الجولة اتلغت وهنعيدها بنفس اللاعبين...');
    g.round--;                                              // نفس رقم الجولة
    schedule(chatId, 'next', NEXT_ROUND_MS, () => startRound(chatId));
    return;
  }
  g.idleRounds = 0;

  const standing = aliveOf(g).filter(p => !p.seated);
  standing.forEach(p => { p.alive = false; p.out = g.round; });

  const seats = g.seatOrder.map((p, i) => `${i + 1}. ${p.name || 'لاعب'}`).join('\n');
  let text = `🏁 *نتيجة الجولة ${g.round}*\n\n🪑 قعدوا:\n${seats}\n\n💥 *خرج:* ${standing.map(tag).join('  ')}`;
  if (reason === 'timeout' && standing.length > g.elim) text += `\n⏰ اللي ما ضغطش في الوقت خرج.`;
  return afterRound(chatId, text, standing.map(p => p.mention));
}

async function finish(chatId) {
  const g = global.kraasiGames[chatId];
  if (!g) return;
  const winner = aliveOf(g)[0];
  recordGame(chatId, g, winner);
  const text = winner
    ? `🏆🏆 *مبروك للفايز!* 🏆🏆\n\n👑 ${tag(winner)} هو ملك الكراسي!\n🎮 اتلعبت ${g.round} جولة بين ${g.players.length} لاعبين.\n\n${FOOTER}`
    : `🏁 *انتهت اللعبة بدون فايز.*\n\n${FOOTER}`;
  destroy(chatId);
  return say(chatId, text, [qr('🔄 لعبة جديدة', '')], winner ? [winner.mention] : []);
}

async function sendBoard(chatId) {
  const chat = loadStats()[chatId] || {};
  const rows = Object.entries(chat).sort((a, b) => b[1].wins - a[1].wins || b[1].games - a[1].games).slice(0, 10);
  if (!rows.length) return say(chatId, '🏆 مفيش نتايج لسه. العبوا الأول!');
  const medals = ['🥇', '🥈', '🥉'];
  const lines = rows.map(([num, r], i) => `${medals[i] || `${i + 1}.`} ${r.name || num.slice(-5)} — ${r.wins} فوز من ${r.games} لعبة`).join('\n');
  return say(chatId, `🏆 *أبطال الكراسي*\n\n${lines}`);
}

/* ================= الأوامر ================= */
async function handle(chatId, m, args) {
  const list = (m.args || args || []).map(norm).filter(Boolean);
  const sub = list[0] || '';

  if (sub === 'ترتيب') return sendBoard(chatId);
  if (sub === 'قواعد') return say(chatId, RULES);

  const mine = idsOf(m);
  let g = global.kraasiGames[chatId];

  if (!g) {
    if (sub === 'قعد' || sub === 'اقعد' || sub === 'انهاء') return say(chatId, '⌛ مفيش لعبة شغالة. اكتب .كراسي للبدء.');
    g = global.kraasiGames[chatId] = {
      phase: 'lobby', players: [], hostIds: mine, round: 0, chairs: 0, elim: 1, taken: 0,
      seatOrder: [], idleRounds: 0, updated: Date.now()
    };
  }
  const wasIdle = Date.now() - (g.updated || 0) > IDLE_END_MS;
  g.updated = Date.now();

  const me = g.players.findIndex(p => p.ids.some(x => mine.includes(x)));
  const isHost = g.hostIds.some(x => mine.includes(x));

  /* ----- انضمام ----- */
  if (sub === 'انضمام') {
    if (g.phase !== 'lobby') return say(chatId, '⚠️ اللعبة بدأت، استنوا الجولة الجاية.');
    if (me >= 0) await say(chatId, '⚠️ أنت مسجل بالفعل.');
    else if (g.players.length >= MAX_PLAYERS) await say(chatId, `⚠️ الصالة اتملت (${MAX_PLAYERS} لاعب).`);
    else g.players.push({ mention: m.key.participant, name: m.pushName || '', ids: mine, alive: true, seated: false });
    return sendLobby(chatId);
  }

  /* ----- خروج من الصالة ----- */
  if (sub === 'خروج') {
    if (g.phase !== 'lobby') return say(chatId, '⚠️ مينفعش تخرج بعد ما اللعبة بدأت.');
    if (me >= 0) g.players.splice(me, 1);
    return sendLobby(chatId);
  }

  /* ----- ابدأ ----- */
  if (sub === 'ابدا') {
    if (g.phase !== 'lobby') return say(chatId, '⚠️ اللعبة شغالة بالفعل.');
    if (!isHost) return say(chatId, '⛔ الهوست بس هو اللي يبدأ اللعبة.');
    if (g.players.length < MIN_PLAYERS) {
      return say(chatId, `❌ يجب ${MIN_PLAYERS} لاعبين على الأقل.\n👥 العدد الحالي: ${g.players.length}`,
        [qr('✅ انضمام', 'انضمام'), qr('🎮 ابدأ اللعبة', 'ابدا'), qr('🏁 إنهاء', 'انهاء')]);
    }
    g.phase = 'countdown';
    await say(chatId, `🎬 *هنبدأ بعد ${Math.round(COUNTDOWN_MS / 1000)} ثواني!*\n\n${RULES}`);
    schedule(chatId, 'next', COUNTDOWN_MS, () => startRound(chatId));
    return;
  }

  /* ----- اقعد ----- */
  if (sub === 'قعد' || sub === 'اقعد') {
    const round = parseInt(list[1], 10);
    if (!isNaN(round) && round !== g.round) return;                 // زرار قديم: تجاهل بهدوء
    if (me < 0) return;
    const p = g.players[me];
    if (!p.alive) return;

    if (g.phase === 'music') {
      if (!EARLY_ELIMINATES) return say(chatId, '✋ لسه! الموسيقى شغالة.');
      p.alive = false;
      p.out = g.round;
      clearTimers(chatId);
      g.phase = 'between';
      return afterRound(chatId, `🚫 ${tag(p)} قعد *قبل* ما الموسيقى توقف! 😂\n💥 *خرج* من الجولة ${g.round}.`, [p.mention]);
    }

    if (g.phase === 'sit') {
      if (p.seated) return;
      p.seated = true;
      g.taken++;
      g.seatOrder.push(p);
      sock_react(chatId, m, '🪑');
      if (g.taken >= g.chairs) return endRound(chatId, g.round, 'full');
    }
    return;
  }

  /* ----- إنهاء ----- */
  if (sub === 'انهاء') {
    if (!isHost && !(me >= 0 && wasIdle)) return say(chatId, '⛔ الهوست بس هو اللي يقدر ينهي اللعبة (أو أي لاعب بعد 5 دقايق خمول).');
    destroy(chatId);
    return say(chatId, `🏁 *تم إنهاء لعبة الكراسي.*\n\n${FOOTER}`);
  }

  /* ----- أي حاجة تانية: اعرض الصالة ----- */
  if (g.phase === 'lobby') return sendLobby(chatId);
  return say(chatId, `🎮 اللعبة شغالة (الجولة ${g.round}).\n${RULES}`);
}

// ريأكشن 🪑 على ضغطة اللاعب (فشلها مش بيأثر على اللعبة)
function sock_react(chatId, m, emoji) {
  const sock = global.kraasiSock;
  if (!sock || !m.key) return;
  sock.sendMessage(chatId, { react: { text: emoji, key: m.key } }).catch(() => {});
}

module.exports = {
  command: 'كراسي',
  description: 'لعبة الكراسي الموسيقية (كل حاجة بأزرار)',

  async execute(sock, m, args) {
    const chatId = m.key.remoteJid;
    if (!chatId.endsWith('@g.us')) {
      return sock.sendMessage(chatId, { text: '🪑 لعبة الكراسي للجروبات بس.' });
    }
    global.kraasiSock = sock;                     // المؤقتات بتستخدم آخر اتصال شغال
    return withLock(chatId, () => handle(chatId, m, args)).catch(e => {
      console.error('[كراسي] خطأ:', e);
    });
  }
};