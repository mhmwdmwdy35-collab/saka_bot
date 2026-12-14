const config = require('../config');
const { sendButtons } = require('../utils/buttons');

/* ================= الإعدادات (غيّر منها براحتك) ================= */
const FOOTER = '『𝐒𝐊𝐀𝐌𝐎𝐓𝐎 𝐁𝐎𝐓』';
const MIN_PLAYERS = 2;
const MAX_PLAYERS = 30;
const ANSWER_SECONDS = 120;          // وقت الإجابة قبل ما الدور يعدّي
const SKIPS_PER_PLAYER = 2;          // عدد مرات تغيير السؤال لكل لاعب
const IDLE_MINUTES = 30;             // إغلاق اللعبة الخاملة
const IDLE_END_MS = 5 * 60 * 1000;   // بعدها أي لاعب يقدر ينهي اللعبة

const LEVELS = {
  'خفيف':   { label: '🟢 خفيف',   desc: 'أسئلة خفيفة ومضحكة' },
  'محرج':   { label: '🟠 محرج',   desc: 'مواقف وأسرار بسيطة' },
  'جريء':   { label: '🔴 جريء',   desc: 'أسئلة عميقة وصريحة' },
  'عشوائي': { label: '🎲 عشوائي', desc: 'خليط من الكل' }
};
const DEFAULT_LEVEL = 'عشوائي';

/* ================= الأسئلة (ضيف أسئلتك هنا) ================= */
const QUESTIONS = {
  'خفيف': [
    'إيه أغرب أكلة جربتها وعجبتك؟',
    'لو هتعيش سنة كاملة في دولة تانية، تختار أنهي دولة وليه؟',
    'إيه آخر حاجة ضحكت عليها من قلبك؟',
    'لو معاك مليون جنيه دلوقتي، أول حاجة هتعملها إيه؟',
    'إيه أكتر تطبيق بتفتحه يومياً من غير سبب؟',
    'إيه أحسن هدية جاتلك في حياتك؟',
    'لو ينفع تتعلم مهارة في ثانية واحدة، هتختار إيه؟',
    'إيه المسلسل أو الأنمي اللي بتعيده كل فترة؟',
    'إيه العادة الغريبة اللي عندك وحاسس إن محدش بيعملها؟',
    'أنت من اللي بيصحوا بدري ولا بيسهروا؟ وإيه أغرب وقت نمت فيه؟',
    'لو هتشتغل شغلانة مختلفة تماماً عن اللي بتعملها، هتبقى إيه؟',
    'إيه أسوأ نصيحة سمعتها وطبّقتها؟',
    'إيه الأغنية اللي بتسمعها على الريبيت بقالك فترة؟',
    'لو عندك يوم إجازة مفتوح وفلوس تصرفها، هتعمل إيه؟',
    'إيه أول حاجة بتلاحظها في الشخص لما تقابله؟',
    'أكتر لعبة إلكترونية ضيّعت فيها وقتك؟',
    'لو ينفع تسافر للماضي مرة واحدة، هترجع لأنهي وقت؟',
    'إيه أكتر حاجة بتضحكك لما تفتكرها من طفولتك؟',
    'لو هتتعشى مع شخصية مشهورة، مين وليه؟',
    'إيه الحاجة اللي بتشتريها وبتندم إنها ملهاش لازمة؟',
    'شاي ولا قهوة؟ ودافع عن اختيارك.',
    'لو هتبقى حيوان ليوم كامل، هتبقى إيه؟',
    'إيه أحلى مكان زرته في حياتك؟',
    'إيه أول حاجة بتعملها لما تصحى؟',
    'إيه الكلمة اللي بتقولها كتير ومحدش بيستحملها؟',
    'إيه أحسن موقف مضحك حصلك في المدرسة أو الجامعة؟',
    'لو هتاخد قوة خارقة واحدة، هتختار إيه؟',
    'إيه أحسن نصيحة اتقالتلك في حياتك؟',
    'لو هتعمّل {p} وزير، تديله وزارة إيه وليه؟',
    'تتوقع {p} هيبقى مشهور بإيه لو دخل مجال الشهرة؟',
    'لو هتختار حد من الجروب يسافر معاك رحلة، هتختار مين؟ ({p} مثلاً.. وليه؟)'
  ],
  'محرج': [
    'إيه أكتر موقف محرج حصلك قدام ناس كتير؟',
    'آخر مرة نمت فيها في مكان مش المفروض تنام فيه؟ فين؟',
    'بعتّ رسالة للشخص الغلط قبل كده؟ إيه اللي حصل؟',
    'إيه أغرب حاجة بحثت عنها على جوجل؟',
    'بعتّ ستيكر أو ڤويس في الجروب الغلط قبل كده؟',
    'إيه الأغنية اللي بتسمعها وبتتكسف تعترف إنها عجباك؟',
    'اتأخرت على ميعاد مهم بعذر مش حقيقي قبل كده؟',
    'إيه آخر كدبة بيضاء قلتها؟',
    'إيه أسوأ اسم دلع اتقالك؟',
    'غنيت بصوت عالي في مكان عام وحد سمعك؟',
    'نسيت اسم حد قدامه ومعرفتش تقوله إيه؟',
    'إيه أكتر حاجة بتتصنع فيها قدام الناس؟',
    'آخر مرة بكيت فيها على فيلم أو مسلسل؟',
    'إيه أغرب حلم حلمت بيه وفضل في بالك؟',
    'بتتكلم مع نفسك؟ وبتقول إيه؟',
    'عملت نفسك مش شايف رسالة وسبتها من غير رد؟ ليه؟',
    'إيه العادة اللي لو الناس عرفتها هيضحكوا عليك؟',
    'إيه أغبى حاجة عملتها عشان تبهر حد؟',
    'إيه أسوأ هدية جاتلك ومثّلت إنها عجبتك؟',
    'بتأخر في الرد على الرسايل عمداً؟ ليه؟',
    'إيه الحاجة اللي محتفظ بيها من زمان ومش قادر ترميها؟',
    'آخر مرة وقعت قدام الناس؟ إيه اللي حصل؟',
    'إيه أغرب اسم سجّلت بيه حد في موبايلك؟',
    'قلت "لا مش عايز" وأنت عايز جداً؟ على إيه؟',
    'إيه أكتر كلمة بتغلط في نطقها؟',
    'عملت حاجة وحلفت إنك مش هتعملها تاني ورجعت عملتها؟',
    'احكي أول انطباع خدته عن {p} لما شفته في الجروب.',
    'لو {p} شاف تاريخ بحثك، إيه اللي هيضحك عليك؟',
    'إيه أكتر حاجة بتعملها وأنت لوحدك ومش هتعملها قدام {p}؟'
  ],
  'جريء': [
    'إيه أكتر قرار غلط خدته في حياتك؟',
    'لو هتغيّر قرار واحد في حياتك، هيبقى إيه؟',
    'إيه أكتر حاجة بتخاف منها؟',
    'إيه الحلم اللي بتخبّيه عن الناس؟',
    'لو عرفت إنك هتختفي من العالم بكرة، إيه آخر حاجة هتعملها؟',
    'مين أكتر شخص أثّر في شخصيتك؟',
    'إيه الصفة اللي بتكرهها في نفسك؟',
    'لو هتختار بين فلوس كتير ووقت فاضي، هتختار إيه وليه؟',
    'إيه الحاجة اللي نفسك تقولها لحد من غير ما تخاف من رد فعله؟',
    'إيه أكتر حاجة ندمت عليها السنة دي؟',
    'خبّيت حاجة عن أهلك أو أصحابك وعايز تعترف بيها دلوقتي؟',
    'مين أكتر شخص بتحس إنه بيفهمك؟',
    'إيه أكتر حاجة بتخليك تحس إنك مش كفاية؟',
    'لو هتقدر تقول رأيك بصراحة في أي حد من غير عواقب، هتقول لمين وإيه؟',
    'إيه أكتر شيء بتعمله وبتتمنى تبطّله؟',
    'تعتقد إنك أنانيّ في حاجات إيه؟',
    'إيه الدرس اللي اتعلمته بالطريقة الصعبة؟',
    'لو هتبدأ حياتك من جديد، هتغيّر إيه أول حاجة؟',
    'إيه الحاجة اللي فخور بيها في نفسك ومحدش يعرفها؟',
    'إيه اللي بتحسده في حياة ناس تانيين؟',
    'إيه أكتر حاجة بتخليك تفقد أعصابك؟',
    'لو هتعمل اعتذار لحد دلوقتي، هيبقى لمين وعلى إيه؟',
    'إيه أكتر كدبة حياتك عشتها وكبرت معاك؟',
    'لو هتختار بين الشهرة والسلام النفسي، هتختار إيه؟',
    'قول حاجة حلوة بتحبها في {p}، وحاجة نفسك يغيّرها.',
    'لو هتقول جملة واحدة لـ {p} من قلبك، هتبقى إيه؟',
    'مين أكتر واحد في الجروب تثق في رأيه؟ ({p} مثلاً.. ولا غيره؟)',
    'إيه أكتر موقف حسّيت فيه إنك اتظلمت؟ وعملت إيه؟'
  ]
};

const RULES =
`📜 *قواعد لعبة الصراحة*

1️⃣ البوت بيختار لاعب بالدور ويسأله سؤال.
2️⃣ المطلوب إجابة *صريحة وصادقة*، والباقي يسمعوا ويعلّقوا بذوق 😊
3️⃣ لو السؤال صعب: اضغط 🔄 *غيّر السؤال* (مرتين بس لكل لاعب).
4️⃣ بعد ما تجاوب اضغط ✅ *جاوبت* عشان الدور يعدّي.
5️⃣ لو ما جاوبتش خلال ${ANSWER_SECONDS / 60} دقايق الدور بيعدّي لوحده.
6️⃣ الهوست بيختار المستوى: 🟢 خفيف / 🟠 محرج / 🔴 جريء / 🎲 عشوائي.
7️⃣ احترموا بعض، ومحدش مجبر يجاوب على حاجة تضايقه 🤝`;

/* ================= أدوات ================= */
const norm = s => String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
const dg = j => String(j || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
const idsOf = m => [dg(m.key?.participant), dg(m.key?.participantAlt)].filter(Boolean);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const shuffle = arr => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const tag = p => `@${dg(p.mention)}`;
const LEVEL_KEYS = Object.keys(LEVELS);
const LEVEL_N = Object.fromEntries(LEVEL_KEYS.map(k => [norm(k), k]));

global.sarahaGames = global.sarahaGames || {};
global.sarahaTimers = global.sarahaTimers || {};
global.sarahaLocks = global.sarahaLocks || new Map();

/* ================= قفل لكل جروب (الضغطات المتزامنة بتتعالج واحدة واحدة) ================= */
function withLock(chatId, fn) {
  const prev = global.sarahaLocks.get(chatId) || Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  global.sarahaLocks.set(chatId, next.catch(() => {}));
  return next;
}

/* ================= الرسايل ================= */
const qr = (text, s) => ({ name: 'quick_reply', params: { display_text: text, id: `${config.prefix || '.'}صراحه ${s}`.trim() } });

const levelMenu = () => ({
  name: 'single_select',
  params: {
    title: '🎚️ المستوى',
    sections: [{
      title: 'اختار المستوى',
      rows: LEVEL_KEYS.map(k => ({ title: LEVELS[k].label, description: LEVELS[k].desc, id: `${config.prefix || '.'}صراحه مستوى ${k}` }))
    }]
  }
});

function fallbackLines(buttons) {
  const out = [];
  for (const b of buttons) {
    if (b.name === 'quick_reply') out.push(`${b.params.display_text}: ${b.params.id}`);
    if (b.name === 'single_select') for (const s of b.params.sections) for (const r of s.rows) out.push(`${r.title}: ${r.id}`);
  }
  return out.join('\n');
}

async function say(chatId, text, buttons, mentions) {
  const sock = global.sarahaSock;
  if (!sock) return;
  if (buttons && buttons.length) {
    try {
      return await sendButtons(sock, chatId, { body: text, footer: FOOTER, buttons, mentions });
    } catch (e) {
      console.error('[صراحه] فشل الأزرار:', e.message);
      return sock.sendMessage(chatId, { text: `${text}\n\n${fallbackLines(buttons)}`, mentions: mentions || [] }).catch(() => {});
    }
  }
  return sock.sendMessage(chatId, { text, mentions: mentions || [] }).catch(e => console.error('[صراحه] فشل الإرسال:', e.message));
}

/* ================= المؤقتات ================= */
function clearTimers(chatId) {
  const t = global.sarahaTimers[chatId];
  if (t) for (const k of Object.keys(t)) if (t[k]) clearTimeout(t[k]);
  global.sarahaTimers[chatId] = {};
}
function destroy(chatId) {
  clearTimers(chatId);
  delete global.sarahaGames[chatId];
  delete global.sarahaTimers[chatId];
}
function schedule(chatId, name, ms, fn) {
  const t = (global.sarahaTimers[chatId] = global.sarahaTimers[chatId] || {});
  if (t[name]) clearTimeout(t[name]);
  t[name] = setTimeout(() => { withLock(chatId, fn).catch(e => console.error('[صراحه] مؤقت:', e.message)); }, ms);
}

if (!global.sarahaWatchdog) {
  global.sarahaWatchdog = setInterval(() => {
    for (const [chatId, g] of Object.entries(global.sarahaGames)) {
      if (Date.now() - (g.updated || 0) > IDLE_MINUTES * 60000) {
        destroy(chatId);
        if (global.sarahaSock) global.sarahaSock.sendMessage(chatId, { text: `⌛ *اتقفلت لعبة الصراحة لعدم النشاط.*\n\n${FOOTER}` }).catch(() => {});
      }
    }
  }, 60000);
  if (global.sarahaWatchdog.unref) global.sarahaWatchdog.unref();
}

/* ================= الأسئلة والأدوار ================= */
function buildDeck(level) {
  const keys = level === 'عشوائي' ? Object.keys(QUESTIONS) : [level];
  const deck = [];
  for (const k of keys) QUESTIONS[k].forEach((_, i) => deck.push({ l: k, i }));
  return shuffle(deck);
}

function drawQuestion(g) {
  if (!g.deck || !g.deck.length) g.deck = buildDeck(g.level);
  const d = g.deck.shift();
  return { level: d.l, text: QUESTIONS[d.l][d.i] };
}

function fillQuestion(g, text, who) {
  const mentions = [];
  let out = text;
  if (out.includes('{p}')) {
    const others = g.players.filter(p => p !== who);
    const o = others.length ? pick(others) : who;
    out = out.replace(/\{p\}/g, tag(o));
    mentions.push(o.mention);
  }
  return { text: out, mentions };
}

function nextPlayer(g) {
  g.queue = (g.queue || []).filter(p => g.players.includes(p));
  if (!g.queue.length) {
    g.queue = shuffle(g.players);
    if (g.players.length > 1 && g.queue[0] === g.last) g.queue.push(g.queue.shift());
  }
  const p = g.queue.shift();
  g.last = p;
  return p;
}

async function newTurn(chatId, who, note, keepCount) {
  const g = global.sarahaGames[chatId];
  if (!g) return;
  clearTimers(chatId);
  const q = drawQuestion(g);
  const f = fillQuestion(g, q.text, who);
  g.cur = who;
  g.qLevel = q.level;
  g.qText = f.text;
  g.qMentions = f.mentions;
  g.turn++;
  if (!keepCount) g.count++;
  g.updated = Date.now();
  await sendTurn(chatId, note);
  schedule(chatId, 'afk', ANSWER_SECONDS * 1000, () => onTimeout(chatId, g.turn));
}

function sendTurn(chatId, note) {
  const g = global.sarahaGames[chatId];
  const who = g.cur;
  const left = Math.max(0, SKIPS_PER_PLAYER - (who.skips || 0));
  const text =
    `${note ? note + '\n\n' : ''}🎲 *الصراحة* — السؤال #${g.count}\n\n` +
    `🎯 الدور على: ${tag(who)}\n${LEVELS[g.qLevel]?.label || ''}\n\n` +
    `❓ ${g.qText}\n\n⏳ معاك ${ANSWER_SECONDS / 60} دقايق`;
  const buttons = [
    qr('✅ جاوبت', `تالي ${g.turn}`),
    qr(`🔄 غيّر السؤال (${left})`, `غير ${g.turn}`),
    levelMenu(),
    qr('🏁 إنهاء', 'انهاء')
  ];
  return say(chatId, text, buttons, [who.mention, ...g.qMentions]);
}

async function onTimeout(chatId, turn) {
  const g = global.sarahaGames[chatId];
  if (!g || g.phase !== 'play' || g.turn !== turn) return;
  const who = g.cur;
  if (g.players.length < MIN_PLAYERS) return finish(chatId, 'اللاعبين قلّوا');
  await newTurn(chatId, nextPlayer(g), `⏰ ${tag(who)} ما جاوبش في الوقت.. الدور اللي بعده!`);
}

async function finish(chatId, reason) {
  const g = global.sarahaGames[chatId];
  if (!g) return;
  const rows = [...g.players].sort((a, b) => (b.answered || 0) - (a.answered || 0))
    .map(p => `• ${tag(p)} — جاوب ${p.answered || 0} مرة`).join('\n');
  const text =
    `🏁 *انتهت لعبة الصراحة*${reason ? ` (${reason})` : ''}\n\n` +
    `❓ عدد الأسئلة: ${g.count}\n👥 اللاعبين: ${g.players.length}\n\n${rows || ''}\n\nشكراً للعب! 🌟\n${FOOTER}`;
  const mentions = g.players.map(p => p.mention);
  destroy(chatId);
  return say(chatId, text, [qr('🔄 لعبة جديدة', '')], mentions);
}

function sendLobby(chatId) {
  const g = global.sarahaGames[chatId];
  const lines = g.players.map((p, i) => `${i + 1}. ${p.name || 'لاعب ' + (i + 1)}`).join('\n') || '— لسه محدش انضم';
  return say(chatId,
    `🎲 *لعبة الصراحة*\n\n🎚️ المستوى: ${LEVELS[g.level].label}\n👥 اللاعبين (${g.players.length}/${MAX_PLAYERS}):\n${lines}\n\n` +
    `✅ اضغط انضمام (الحد الأدنى ${MIN_PLAYERS} لاعبين).\n👑 الهوست بس هو اللي يبدأ ويغيّر المستوى.\n📜 القواعد: ${config.prefix || '.'}صراحه قواعد`,
    [qr('✅ انضمام', 'انضمام'), qr('🎮 ابدأ اللعبة', 'ابدا'), levelMenu(), qr('🏁 إنهاء', 'انهاء')]);
}

/* ================= الأوامر ================= */
async function handle(chatId, m, args) {
  const list = (m.args || args || []).map(norm).filter(Boolean);
  const sub = list[0] || '';

  if (sub === 'قواعد') return say(chatId, RULES);

  const mine = idsOf(m);
  let g = global.sarahaGames[chatId];

  if (!g) {
    if (['تالي', 'غير', 'مستوى', 'انهاء', 'ابدا', 'خروج'].includes(sub)) return say(chatId, '⌛ مفيش لعبة شغالة. اكتب .صراحه للبدء.');
    g = global.sarahaGames[chatId] = {
      phase: 'lobby', players: [], hostIds: mine, level: DEFAULT_LEVEL, deck: [], queue: [],
      turn: 0, count: 0, cur: null, last: null, updated: Date.now()
    };
  }
  const wasIdle = Date.now() - (g.updated || 0) > IDLE_END_MS;
  g.updated = Date.now();

  const me = g.players.findIndex(p => p.ids.some(x => mine.includes(x)));
  const isHost = g.hostIds.some(x => mine.includes(x));

  /* ----- انضمام (حتى لو اللعبة شغالة) ----- */
  if (sub === 'انضمام') {
    if (me >= 0) {
      await say(chatId, '⚠️ أنت مسجل بالفعل.');
    } else if (g.players.length >= MAX_PLAYERS) {
      await say(chatId, `⚠️ الصالة اتملت (${MAX_PLAYERS} لاعب).`);
    } else {
      const p = { mention: m.key.participant, name: m.pushName || '', ids: mine, skips: 0, answered: 0 };
      g.players.push(p);
      if (g.phase === 'play') {
        g.queue.push(p);
        return say(chatId, `➕ ${tag(p)} انضم للعبة وهيدخل الدور!`, null, [p.mention]);
      }
    }
    return g.phase === 'lobby' ? sendLobby(chatId) : undefined;
  }

  /* ----- خروج ----- */
  if (sub === 'خروج') {
    if (me < 0) return;
    const p = g.players[me];
    g.players.splice(me, 1);
    if (g.phase === 'lobby') return sendLobby(chatId);
    if (g.players.length < MIN_PLAYERS) return finish(chatId, 'اللاعبين قلّوا');
    await say(chatId, `👋 ${tag(p)} خرج من اللعبة.`, null, [p.mention]);
    if (g.cur === p) await newTurn(chatId, nextPlayer(g), null);
    return;
  }

  /* ----- المستوى ----- */
  if (sub === 'مستوى') {
    if (!isHost) return say(chatId, '⛔ الهوست بس هو اللي يغيّر المستوى.');
    const key = LEVEL_N[norm(list[1])];
    if (!key) return say(chatId, '❌ مستوى غلط.');
    g.level = key;
    g.deck = buildDeck(key);
    if (g.phase === 'lobby') return sendLobby(chatId);
    return say(chatId, `🎚️ المستوى اتغيّر لـ ${LEVELS[key].label} (من السؤال الجاي).`);
  }

  /* ----- ابدأ ----- */
  if (sub === 'ابدا') {
    if (g.phase !== 'lobby') return say(chatId, '⚠️ اللعبة شغالة بالفعل.');
    if (!isHost) return say(chatId, '⛔ الهوست بس هو اللي يبدأ اللعبة.');
    if (g.players.length < MIN_PLAYERS) {
      return say(chatId, `❌ يجب ${MIN_PLAYERS} لاعبين على الأقل.\n👥 العدد الحالي: ${g.players.length}`,
        [qr('✅ انضمام', 'انضمام'), qr('🎮 ابدأ اللعبة', 'ابدا'), qr('🏁 إنهاء', 'انهاء')]);
    }
    g.phase = 'play';
    g.deck = buildDeck(g.level);
    g.queue = shuffle(g.players);
    await say(chatId, `🎬 *بدأت لعبة الصراحة!*\n🎚️ المستوى: ${LEVELS[g.level].label}\n\n${RULES}`, null, g.players.map(p => p.mention));
    return newTurn(chatId, nextPlayer(g), null);
  }

  /* ----- جاوبت / التالي ----- */
  if (sub === 'تالي') {
    if (g.phase !== 'play') return;
    const turn = parseInt(list[1], 10);
    if (!isNaN(turn) && turn !== g.turn) return;                 // زرار قديم
    const isCur = g.cur && g.cur.ids.some(x => mine.includes(x));
    if (!isCur && !isHost) return say(chatId, '⛔ الدور مش بتاعك، استنى لما يجاوب.');
    g.cur.answered = (g.cur.answered || 0) + 1;
    if (g.players.length < MIN_PLAYERS) return finish(chatId, 'اللاعبين قلّوا');
    return newTurn(chatId, nextPlayer(g), null);
  }

  /* ----- غيّر السؤال ----- */
  if (sub === 'غير') {
    if (g.phase !== 'play') return;
    const turn = parseInt(list[1], 10);
    if (!isNaN(turn) && turn !== g.turn) return;
    const isCur = g.cur && g.cur.ids.some(x => mine.includes(x));
    if (!isCur) return say(chatId, '⛔ تغيير السؤال لصاحب الدور بس.');
    if ((g.cur.skips || 0) >= SKIPS_PER_PLAYER) return say(chatId, `🙅 خلّصت مرات تغيير السؤال (${SKIPS_PER_PLAYER}). جاوب أو اضغط ✅.`);
    g.cur.skips = (g.cur.skips || 0) + 1;
    return newTurn(chatId, g.cur, `🔄 ${tag(g.cur)} غيّر السؤال.`, true);
  }

  /* ----- إنهاء ----- */
  if (sub === 'انهاء') {
    if (!isHost && !(me >= 0 && wasIdle)) return say(chatId, '⛔ الهوست بس هو اللي يقدر ينهي اللعبة (أو أي لاعب بعد 5 دقايق خمول).');
    if (g.phase === 'lobby') {
      destroy(chatId);
      return say(chatId, `🏁 *تم إغلاق لعبة الصراحة.*\n\n${FOOTER}`);
    }
    return finish(chatId, '');
  }

  /* ----- أي حاجة تانية: اعرض الشاشة الحالية ----- */
  if (g.phase === 'lobby') return sendLobby(chatId);
  return sendTurn(chatId, null);
}

module.exports = {
  command: 'صراحه',
  description: 'لعبة الصراحة (لاعبين بالدور + مستويات + أزرار)',

  async execute(sock, m, args) {
    const chatId = m.key.remoteJid;
    if (!chatId.endsWith('@g.us')) {
      return sock.sendMessage(chatId, { text: '🎲 لعبة الصراحة للجروبات بس.' });
    }
    global.sarahaSock = sock;                     // المؤقتات بتستخدم آخر اتصال شغال
    return withLock(chatId, () => handle(chatId, m, args)).catch(e => {
      console.error('[صراحه] خطأ:', e);
    });
  }
};