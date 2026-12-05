const fs = require('fs');
const path = require('path');
const config = require('../config');
const { sendButtons } = require('../utils/buttons');

/* ================= الإعدادات (غيّر منها براحتك) ================= */
const FOOTER = '『𝐒𝐊𝐀𝐌𝐎𝐓𝐎 𝐁𝐎𝐓』';
const START_BUDGET = 200;          // ميزانية كل فريق (مليون)
const SQUAD_SIZE = 11;             // عدد لاعبي الفريق
const MIN_RESERVE = 5;             // أقل مبلغ يفضل لكل مكان فاضي في الفريق
const MIN_TEAMS = 2;
const MAX_TEAMS = 10;
const INCREMENTS = [5, 10, 25];    // الزيادات بعد أول مزايدة
const BID_SECONDS = 20;            // بيع تلقائي بعد آخر مزايدة
const AFK_SECONDS = 45;            // اختيار لاعب تلقائي لو محدش اختار
const IDLE_MINUTES = 45;           // إغلاق المزاد الخامل
const IDLE_END_MS = 5 * 60 * 1000; // بعدها أي لاعب يقدر ينهي المزاد
const UNSOLD_LIMIT = 10;           // لو 10 لاعيبة ورا بعض محدش اشتراهم: إنهاء
const OPEN_PRICE = { L: 20, S: 10, A: 5 };
const DRAW_WEIGHTS = { L: 18, S: 42, A: 40 };
const BIG_PRICE = 50;              // أي بيعة بالسعر ده أو أعلى = فرصة تعويض للخصم
const BONUS_CHANCE = 0.6;
const BONUS_WEIGHTS = { L: 35, S: 45, A: 20 };
const MAX_PER_POS = { GK: 1 };     // الباقي 2 لكل مركز
const TIER_PTS = { L: 5, S: 3, A: 1 };
const TIER_LABEL = { L: '🌟 أسطوري', S: '⭐ نجم', A: '🔹 متوسط' };
const TIER_ICON = { L: '🌟', S: '⭐', A: '🔹' };
const ORDER = { L: ['L', 'S', 'A'], S: ['S', 'A', 'L'], A: ['A', 'S', 'L'] };

const POSITIONS = {
  GK: '🧤 حارس مرمى', RB: '🛡️ ظهير أيمن', CB: '🧱 قلب دفاع', LB: '🛡️ ظهير أيسر',
  DM: '⚙️ وسط مدافع', CM: '🎯 وسط ملعب', AM: '🎩 وسط مهاجم',
  LW: '⚡ جناح أيسر', RW: '⚡ جناح أيمن', ST: '🔥 مهاجم'
};

/* ================= اللاعيبة: L أسطوري / S نجم / A متوسط ================= */
const RAW = {
  GK: {
    L: ['بوفون', 'ياشين', 'نوير', 'كاسياس', 'بيتر شمايكل', 'أوليفر كان', 'دينو زوف', 'بيتر تشيك', 'فان دير سار'],
    S: ['كورتوا', 'أليسون', 'دوناروما', 'تير شتيغن', 'أوبلاك', 'إيدرسون', 'مايك مينيان', 'دي خيا', 'هوغو لوريس', 'فالديز'],
    A: ['محمد الشناوي', 'محمد أبو جبل', 'ديفيد رايا', 'جوردان بيكفورد', 'ياسين بونو', 'سيرجيو روميرو', 'غريغور كوبل', 'فيكاريو']
  },
  RB: {
    L: ['كافو', 'داني ألفيس', 'فيليب لام', 'ليليان تورام', 'غاري نيفيل', 'خافيير زانيتي'],
    S: ['ترينت أرنولد', 'أشرف حكيمي', 'داني كارفخال', 'جواو كانسيلو', 'ريس جيمس', 'كايل ووكر', 'دينزل دومفريس', 'جيريمي فريمبونغ', 'كييران تريبييه'],
    A: ['سلطان الغنام', 'سعود عبد الحميد', 'أحمد فتحي', 'محمد هاني', 'بن وايت', 'مالو غوستو', 'بيدرو بورو', 'ماتي كاش']
  },
  CB: {
    L: ['سيرجيو راموس', 'باولو مالديني', 'فرانز بيكنباور', 'كارلس بويول', 'أليساندرو نيستا', 'ثياجو سيلفا', 'فابيو كانافارو', 'ريو فيرديناند', 'جون تيري', 'ياب ستام'],
    S: ['فيرجيل فان دايك', 'جيرارد بيكيه', 'روبن دياز', 'ماركينيوس', 'أنطونيو روديغر', 'ويليام ساليبا', 'ماتيس دي ليخت', 'رافاييل فاران', 'كاليدو كوليبالي', 'جوسكو جفارديول', 'جون ستونز', 'رونالد أراوخو'],
    A: ['علي البليهي', 'أحمد حجازي', 'محمد عبد المنعم', 'ياسر إبراهيم', 'هاري ماغواير', 'فيكتور لينديلوف', 'مارك غيهي', 'جوناثان تاه']
  },
  LB: {
    L: ['روبرتو كارلوس', 'مارسيلو', 'أشلي كول', 'باتريس إيفرا', 'أندرياس بريمه', 'جيانلوكا زامبروتا'],
    S: ['أندي روبرتسون', 'جوردي ألبا', 'ثيو هيرنانديز', 'ألفونسو ديفيز', 'لوك شاو', 'فيرلان ميندي', 'ألكسندر غريمالدو', 'نونو مينديس', 'رافائيل غيريرو'],
    A: ['ياسر الشهراني', 'محمد عبد الشافي', 'لوكاس ديني', 'بن تشيلويل', 'مارك كوكوريلا', 'ديستيني أودوجي', 'سيرجيو ريغيلون', 'أليكس تيليس']
  },
  DM: {
    L: ['سيرجيو بوسكيتس', 'باتريك فييرا', 'روي كين', 'كلود ماكيليلي', 'ديدييه ديشامب', 'جينارو غاتوزو'],
    S: ['كاسيميرو', 'فابينيو', 'نغولو كانتي', 'رودري', 'ديكلان رايس', 'تشابي ألونسو', 'ريان غرافنبرخ', 'أوريلين تشواميني', 'جواو بالينيا'],
    A: ['محمد كنو', 'عمرو السولية', 'حمدي فتحي', 'مروان عطية', 'جورجينيو', 'توماس بارتي', 'ويستون ماكيني', 'جيمس ميلنر']
  },
  CM: {
    L: ['ستيفن جيرارد', 'فرانك لامبارد', 'أندريا بيرلو', 'بول سكولز', 'يايا توريه', 'مايكل بالاك', 'بافل نيدفيد', 'لوثار ماتيوس'],
    S: ['توني كروس', 'إدواردو كامافينجا', 'بيدري', 'غافي', 'فيدي فالفيردي', 'نيكولو باريلا', 'أليكسيس ماك أليستر', 'ماركو فيراتي'],
    A: ['محمد بركات', 'محمد النني', 'إلكاي غوندوغان', 'ميسون ماونت', 'ليون غوريتزكا', 'ماتيو كوفاسيتش', 'جوردان هندرسون']
  },
  AM: {
    L: ['زين الدين زيدان', 'أندريس إنييستا', 'تشافي هيرنانديز', 'كاكا', 'ميشيل بلاتيني', 'دييغو مارادونا', 'فرانشيسكو توتي', 'دينيس بيركامب', 'خوان ريكيلمي', 'أليساندرو ديل بييرو'],
    S: ['كيفن دي بروين', 'لوكا مودريتش', 'مسعود أوزيل', 'برناردو سيلفا', 'جود بيلينغهام', 'مارتن أوديغارد', 'برونو فرنانديز', 'فلوريان فيرتز', 'جيمس ماديسون', 'جمال موسيالا'],
    A: ['عبد الله السعيد', 'رمضان صبحي', 'أحمد زيزو', 'إمام عاشور', 'خوان ماتا', 'ماركو ريوس']
  },
  LW: {
    L: ['كريستيانو رونالدو', 'نيمار', 'رونالدينيو', 'رايان جيجز', 'تييري هنري', 'ريفالدو'],
    S: ['فينيسيوس جونيور', 'خفيتشا كفاراتسخيليا', 'أنطوان جريزمان', 'ليروي ساني', 'رافايل لياو', 'ساديو ماني', 'رحيم ستيرلينج', 'ماركوس راشفورد', 'سون هيونغ مين', 'نيكو ويليامز'],
    A: ['سالم الدوسري', 'محمود تريزيغيه', 'أنسو فاتي', 'فيران توريس', 'ويلفريد زاها']
  },
  RW: {
    L: ['ليونيل ميسي', 'لويس فيغو', 'ديفيد بيكهام', 'غارينشا', 'آريين روبن', 'جورج بيست'],
    S: ['محمد صلاح', 'جاريث بيل', 'رياض محرز', 'بوكايو ساكا', 'فيل فودين', 'لامين يامال', 'أنخل دي ماريا', 'عثمان ديمبيلي', 'رافينيا', 'جاك غريليش'],
    A: ['عمر مرموش', 'أنتوني', 'حكيم زياش', 'بيدرو نيتو', 'جاروود بوين', 'خوان كوادرادو']
  },
  ST: {
    L: ['رونالدو الظاهرة', 'بيليه', 'ماركو فان باستن', 'أندريه شيفتشينكو', 'غيرد مولر', 'غابرييل باتيستوتا', 'ديدييه دروغبا', 'صامويل إيتو', 'رود فان نيستلروي', 'ألفريدو دي ستيفانو'],
    S: ['إرلينغ هالاند', 'كيليان مبابي', 'كريم بنزيمة', 'هاري كين', 'لويس سواريز', 'روبرت ليفاندوفسكي', 'زلاتان إبراهيموفيتش', 'لاوتارو مارتينيز', 'فيكتور أوسيمين', 'دوشان فلاهوفيتش', 'ماورو إيكاردي'],
    A: ['مصطفى محمد', 'وليد أزارو', 'عبد الرزاق حمد الله', 'فراس البريكان', 'أوليفييه جيرو', 'ألفارو موراتا', 'عمر السومة', 'إدين دجيكو']
  }
};

const ALL_PLAYERS = [];
for (const [pos, tiers] of Object.entries(RAW))
  for (const [tier, names] of Object.entries(tiers))
    for (const name of names) ALL_PLAYERS.push({ name, pos, tier });

/* ================= أدوات ================= */
const norm = s => String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
const dg = j => String(j || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const shuffle = arr => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const tag = t => `@${dg(t.mention)}`;
const idsOf = m => [dg(m.key.participant), dg(m.key.participantAlt)].filter(Boolean);
const capOf = pos => MAX_PER_POS[pos] || 2;
const weighted = w => {
  const total = Object.values(w).reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (const [k, v] of Object.entries(w)) { r -= v; if (r < 0) return k; }
  return Object.keys(w)[0];
};

/* ================= الحفظ (على الـ Volume لو موجود) ================= */
const dataDir = process.env.DELETED_DIR || path.join(__dirname, '..', 'data');
const saveFile = path.join(dataDir, 'auctions.json');
try { fs.mkdirSync(dataDir, { recursive: true }); } catch (e) {}

function loadGames() {
  try {
    const j = JSON.parse(fs.readFileSync(saveFile, 'utf8'));
    return (j && typeof j === 'object') ? j : {};
  } catch (e) { return {}; }
}
function persist() {
  try {
    const tmp = saveFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(global.auctionGames));
    fs.renameSync(tmp, saveFile);
  } catch (e) { console.error('[مزاد] فشل الحفظ:', e.message); }
}

// كل الحالة في global عشان تفضل سليمة حتى لو الملف اتحمّل تاني
global.auctionTimers = global.auctionTimers || {};
global.auctionLocks = global.auctionLocks || new Map();
if (!global.auctionGames) global.auctionGames = loadGames();

/* ================= قفل (ضغطتين في نفس الوقت ما يبوّظوش حاجة) ================= */
function withLock(chatId, fn) {
  const prev = global.auctionLocks.get(chatId) || Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  global.auctionLocks.set(chatId, next.catch(() => {}));
  return next;
}

/* ================= الرسايل ================= */
const qr = (text, s) => ({ name: 'quick_reply', params: { display_text: text, id: `${config.prefix || '.'}مزاد ${s}` } });

function fallbackLines(buttons) {
  const out = [];
  for (const b of buttons) {
    if (b.name === 'quick_reply') out.push(`${b.params.display_text}: ${b.params.id}`);
    if (b.name === 'single_select') for (const s of b.params.sections) for (const r of s.rows) out.push(`${r.title}: ${r.id}`);
  }
  return out.join('\n');
}

async function say(chatId, text, buttons, mentions) {
  const sock = global.auctionSock;
  if (!sock) return;
  if (buttons && buttons.length) {
    try {
      return await sendButtons(sock, chatId, { body: text, footer: FOOTER, buttons, mentions });
    } catch (e) {
      console.error('[مزاد] فشل الأزرار:', e.message);
      return sock.sendMessage(chatId, { text: `${text}\n\n${fallbackLines(buttons)}`, mentions: mentions || [] }).catch(() => {});
    }
  }
  return sock.sendMessage(chatId, { text, mentions: mentions || [] }).catch(e => console.error('[مزاد] فشل الإرسال:', e.message));
}

const allMentions = game => game.teams.map(t => t.mention);

function teamsText(game) {
  return game.teams.map((t, i) =>
    `${i + 1}. ${tag(t)} — 💰 ${t.budget}م — ⚽ ${t.squad.length}/${SQUAD_SIZE}` +
    (t.squad.length ? '\n   ' + t.squad.map(p => `${p.bonus ? '🎁' : (TIER_ICON[p.tier] || '•')} ${p.name} (${p.pos})${p.price ? ` — ${p.price}م` : ''}`).join('\n   ') : '')
  ).join('\n\n');
}

/* ================= المؤقتات ================= */
const timersOf = chatId => (global.auctionTimers[chatId] = global.auctionTimers[chatId] || {});
function clearTimers(chatId) {
  const t = global.auctionTimers[chatId];
  if (t) { if (t.bid) clearTimeout(t.bid); if (t.afk) clearTimeout(t.afk); }
  delete global.auctionTimers[chatId];
}
function destroy(chatId) {
  clearTimers(chatId);
  delete global.auctionGames[chatId];
  persist();
}

function startBidTimer(chatId, round) {
  const t = timersOf(chatId);
  if (t.bid) clearTimeout(t.bid);
  t.bid = setTimeout(() => {
    withLock(chatId, () => settle(chatId, round)).catch(e => console.error('[مزاد] بيع تلقائي:', e.message));
  }, BID_SECONDS * 1000);
}

function startAfkTimer(chatId, round) {
  const t = timersOf(chatId);
  if (t.afk) clearTimeout(t.afk);
  t.afk = setTimeout(() => {
    withLock(chatId, async () => {
      const g = global.auctionGames[chatId];
      if (!g || g.phase !== 'between' || g.round !== round) return;
      await nextPlayer(chatId, null, '⏰ محدش اختار، اتختار لاعب عشوائي.');
    }).catch(e => console.error('[مزاد] اختيار تلقائي:', e.message));
  }, AFK_SECONDS * 1000);
}

// بعد ريستارت: رجّع المؤقتات للمزاد اللي كان شغال
function ensureTimers(chatId) {
  const g = global.auctionGames[chatId];
  if (!g) return;
  const t = timersOf(chatId);
  if (g.phase === 'bidding' && !t.bid) startBidTimer(chatId, g.round);
  if (g.phase === 'between' && !t.afk) startAfkTimer(chatId, g.round);
}

// مراقب: أي مزاد خامل أكتر من IDLE_MINUTES يتقفل
if (!global.auctionWatchdog) {
  global.auctionWatchdog = setInterval(() => {
    for (const [chatId, g] of Object.entries(global.auctionGames || {})) {
      if (Date.now() - (g.updated || 0) > IDLE_MINUTES * 60000) {
        destroy(chatId);
        if (global.auctionSock) global.auctionSock.sendMessage(chatId, { text: `⌛ *اتقفل المزاد لعدم النشاط.*\n\n${FOOTER}` }).catch(() => {});
      }
    }
  }, 60000);
  if (global.auctionWatchdog.unref) global.auctionWatchdog.unref();
}

/* ================= منطق اللاعيبة ================= */
function drawTier(game) {
  if ((game.sinceL || 0) >= 6) return 'L';                                   // ما نزلش أسطوري بقاله كتير
  if ((game.lowStreak || 0) >= 2) return Math.random() < 0.3 ? 'L' : 'S';    // متوسطين ورا بعض: ارفع الجودة
  return weighted(DRAW_WEIGHTS);
}

function takePlayer(game, posKey, tier) {
  for (const tr of ORDER[tier]) {
    const c = game.pool.filter(p => p.tier === tr && (!posKey || p.pos === posKey));
    if (c.length) {
      const p = pick(c);
      game.pool = game.pool.filter(x => x !== p);
      return p;
    }
  }
  return null;
}

function giveBonus(game, buyerIdx) {
  const can = i => i >= 0 && i !== buyerIdx && game.teams[i] && game.teams[i].squad.length < SQUAD_SIZE;
  let target = can(game.runner) ? game.runner : -1;                          // الخصم = اللي خسر المزايدة
  if (target < 0) {
    const c = game.teams.map((_, i) => i).filter(can);
    if (!c.length) return null;
    target = pick(c);
  }
  const t = game.teams[target];
  const counts = {};
  t.squad.forEach(p => { counts[p.pos] = (counts[p.pos] || 0) + 1; });
  const open = Object.keys(POSITIONS).filter(k => (counts[k] || 0) < capOf(k));
  if (!open.length) return null;
  const min = Math.min(...open.map(k => counts[k] || 0));                    // المركز الأنقص عنده
  const tier = weighted(BONUS_WEIGHTS);
  let p = null;
  for (const posKey of shuffle(open.filter(k => (counts[k] || 0) === min))) {
    p = takePlayer(game, posKey, tier);
    if (p) break;
  }
  if (!p) return null;
  t.squad.push({ name: p.name, pos: p.pos, tier: p.tier, price: 0, bonus: true });
  return { idx: target, player: p };
}

function endReason(game) {
  if (game.teams.every(t => t.squad.length >= SQUAD_SIZE)) return 'كل الفرق كمّلت تشكيلتها! 🎉';
  const left = game.pool.concat(game.unsold);
  if (!left.length) return 'خلصت اللاعيبة!';
  if ((game.deadRounds || 0) >= UNSOLD_LIMIT) return 'محدش بقى بيشتري، المزاد خلص.';
  const minOpen = Math.min(...left.map(p => OPEN_PRICE[p.tier]));
  const anyone = game.teams.some(t => {
    const slots = SQUAD_SIZE - t.squad.length;
    return slots > 0 && t.budget >= minOpen && t.budget - minOpen >= (slots - 1) * MIN_RESERVE;
  });
  if (!anyone) return 'الميزانيات خلصت.';
  return null;
}

/* ================= الشاشات ================= */
function sendLobby(chatId) {
  const game = global.auctionGames[chatId];
  const lines = game.teams.map((t, i) => `${i + 1}. ${tag(t)}`).join('\n') || '— لسه محدش انضم';
  return say(chatId,
    `⚽ *مزاد اللاعبين*\n\n💰 ميزانية كل فريق: ${START_BUDGET} مليون\n👥 الفرق (${game.teams.length}/${MAX_TEAMS}):\n${lines}\n\n✅ اضغط انضمام للمشاركة (الحد الأدنى ${MIN_TEAMS} فرق).`,
    [qr('✅ انضمام', 'انضمام'), qr('🎮 ابدأ المزاد', 'ابدا'), qr('🏁 إنهاء', 'انهاء')],
    allMentions(game));
}

function sendCard(chatId, note) {
  const game = global.auctionGames[chatId];
  const bidder = game.bidder >= 0 ? game.teams[game.bidder] : null;
  const incs = bidder ? INCREMENTS : [0, 10, 25];
  const text =
    `${note ? note + '\n\n' : ''}🔥 *اللاعب #${game.round}*\n\n` +
    `👤 *${game.cur.name}*\n📍 ${POSITIONS[game.cur.pos] || game.cur.pos}\n🎖️ ${TIER_LABEL[game.cur.tier] || ''}\n` +
    `💵 ${bidder ? 'السعر الحالي' : 'سعر الافتتاح'}: *${game.price} مليون*\n` +
    `🏆 الأعلى: ${bidder ? tag(bidder) : '— محدش'}\n\n` +
    `⏳ بيتباع تلقائي بعد ${BID_SECONDS} ثانية من آخر مزايدة`;
  const buttons = incs.map(inc => {
    const target = game.price + inc;
    return qr(inc === 0 ? `🙋 ادخل بـ ${target} مليون` : `⬆️ ${target} مليون`, `زايد ${game.round} ${inc}`);
  });
  buttons.push(qr('🔨 بيع الآن (الهوست)', `بيع ${game.round}`));
  return say(chatId, text, buttons, bidder ? [bidder.mention] : []);
}

function sendBetween(chatId, note) {
  const game = global.auctionGames[chatId];
  const rows = Object.keys(POSITIONS)
    .map(k => ({ k, n: game.pool.concat(game.unsold).filter(p => p.pos === k).length }))
    .filter(x => x.n > 0)
    .map(x => ({ title: cut(POSITIONS[x.k], 24), description: `متبقي ${x.n}`, id: `${config.prefix || '.'}مزاد لاعب ${x.k}` }));
  const buttons = [qr('➡️ لاعب عشوائي', 'لاعب')];
  if (rows.length) buttons.push({ name: 'single_select', params: { title: '🎯 اختر مركز', sections: [{ title: 'المراكز', rows }] } });
  buttons.push(qr('📊 الفرق', 'فرق'), qr('🏁 إنهاء', 'انهاء'));
  startAfkTimer(chatId, game.round);
  return say(chatId, `${note ? note + '\n\n' : ''}اختار اللاعب الجاي 👇\n(لو محدش اختار، هيتختار لاعب عشوائي بعد ${AFK_SECONDS} ثانية)`, buttons, allMentions(game));
}

async function finish(chatId, title) {
  const game = global.auctionGames[chatId];
  if (!game) return;
  const score = t => t.squad.reduce((s, p) => s + (TIER_PTS[p.tier] || 1), 0);
  const ranked = [...game.teams].sort((a, b) => score(b) - score(a) || b.budget - a.budget);
  const winner = (ranked.length && score(ranked[0]) > 0)
    ? `\n\n🏆 *الفائز:* ${tag(ranked[0])} — تقييم ${score(ranked[0])} نقطة\n(🌟=5  ⭐=3  🔹=1)` : '';
  const text = `🏁 *${title}*${winner}\n\n${teamsText(game)}\n\n${FOOTER}`;
  const mentions = allMentions(game);
  destroy(chatId);
  return say(chatId, text, null, mentions);
}

/* ================= قلب اللعبة ================= */
async function nextPlayer(chatId, posKey, note) {
  const game = global.auctionGames[chatId];
  if (!game) return;
  const t = timersOf(chatId);
  if (t.afk) { clearTimeout(t.afk); t.afk = null; }

  const tier = drawTier(game);
  let p = takePlayer(game, posKey, tier);
  if (!p && game.unsold.length) {            // رجّع اللي محدش اشتراه
    game.pool = game.pool.concat(game.unsold);
    game.unsold = [];
    p = takePlayer(game, posKey, tier);
  }
  if (!p) {
    if (posKey) return sendBetween(chatId, '❌ مفيش لاعبين متبقيين في المركز ده.');
    return finish(chatId, 'خلصت اللاعيبة! التشكيلات النهائية');
  }

  game.sinceL = p.tier === 'L' ? 0 : (game.sinceL || 0) + 1;
  game.lowStreak = p.tier === 'A' ? (game.lowStreak || 0) + 1 : 0;
  game.round++;
  game.cur = p;
  game.price = OPEN_PRICE[p.tier];
  game.bidder = -1;
  game.runner = -1;
  game.phase = 'bidding';
  game.updated = Date.now();
  persist();
  startBidTimer(chatId, game.round);
  return sendCard(chatId, note);
}

async function settle(chatId, round) {
  const game = global.auctionGames[chatId];
  if (!game || game.phase !== 'bidding' || game.round !== round) return;
  const tm = timersOf(chatId);
  if (tm.bid) { clearTimeout(tm.bid); tm.bid = null; }

  const cur = game.cur;
  let note;
  const mentions = [];

  if (game.bidder >= 0) {
    const buyer = game.teams[game.bidder];
    buyer.budget -= game.price;
    buyer.squad.push({ name: cur.name, pos: cur.pos, tier: cur.tier, price: game.price });
    game.deadRounds = 0;
    mentions.push(buyer.mention);
    note = `🎉 *تم البيع!*\n👤 ${cur.name} (${cur.pos}) ${TIER_ICON[cur.tier] || ''}\n🏆 الفريق: ${tag(buyer)}\n💵 السعر: ${game.price} مليون\n🏦 رصيده: ${buyer.budget} مليون\n⚽ تشكيلته: ${buyer.squad.length}/${SQUAD_SIZE}`;

    if (game.price >= BIG_PRICE && Math.random() < BONUS_CHANCE) {
      const b = giveBonus(game, game.bidder);
      if (b) {
        const bt = game.teams[b.idx];
        mentions.push(bt.mention);
        note += `\n\n🎁 *تعويض!* صفقة كبيرة، فـ ${tag(bt)} ياخد لاعب مجاني:\n👤 ${b.player.name} (${b.player.pos}) ${TIER_LABEL[b.player.tier] || ''}`;
      }
    }
  } else {
    game.unsold.push(cur);
    game.deadRounds = (game.deadRounds || 0) + 1;
    note = `😴 محدش زايد على *${cur.name}* — اتخطّى.`;
  }

  game.phase = 'between';
  game.updated = Date.now();
  persist();

  const reason = endReason(game);
  if (reason) {
    await say(chatId, note, null, mentions);
    return finish(chatId, `انتهى المزاد! ${reason}`);
  }
  return sendBetween(chatId, note);
}

/* ================= الأوامر ================= */
async function handle(chatId, m, args) {
  const P = config.prefix || '.';
  const list = (m.args || args || []).map(norm).filter(Boolean);
  const sub = list[0] || '';

  let game = global.auctionGames[chatId];
  if (!game) {
    game = global.auctionGames[chatId] = {
      phase: 'lobby', teams: [], pool: [], unsold: [], round: 0, hostIds: [],
      cur: null, price: 0, bidder: -1, runner: -1, sinceL: 0, lowStreak: 0, deadRounds: 0, updated: Date.now()
    };
  }
  ensureTimers(chatId);

  const wasIdle = Date.now() - (game.updated || 0) > IDLE_END_MS;
  game.updated = Date.now();

  const mine = idsOf(m);
  const me = game.teams.findIndex(t => t.ids.some(x => mine.includes(x)));
  const isHost = game.hostIds.some(x => mine.includes(x));
  const deny = () => say(chatId, '⛔ أنت مش مشارك في المزاد ده.');

  // انضمام
  if (sub === 'انضمام') {
    if (game.phase !== 'lobby') return say(chatId, '⚠️ المزاد بدأ بالفعل.');
    if (me >= 0) {
      await say(chatId, '⚠️ أنت مسجل بالفعل.');
    } else if (game.teams.length >= MAX_TEAMS) {
      await say(chatId, `⚠️ المزاد اكتمل (${MAX_TEAMS} فرق).`);
    } else {
      game.teams.push({ mention: m.key.participant, name: m.pushName || '', ids: mine, budget: START_BUDGET, squad: [] });
    }
    return sendLobby(chatId);
  }

  // ابدأ المزاد
  if (sub === 'ابدا') {
    if (game.phase !== 'lobby') return say(chatId, '⚠️ المزاد شغال بالفعل.');
    if (me < 0) return say(chatId, '⛔ لازم تنضم الأول.');
    if (game.teams.length < MIN_TEAMS) {
      return say(chatId, `❌ يجب ${MIN_TEAMS} فرق على الأقل.\n👥 العدد الحالي: ${game.teams.length}`,
        [qr('✅ انضمام', 'انضمام'), qr('🎮 ابدأ المزاد', 'ابدا'), qr('🏁 إنهاء', 'انهاء')], allMentions(game));
    }
    game.hostIds = mine;
    game.pool = ALL_PLAYERS.map(p => ({ ...p }));
    game.unsold = [];
    await say(chatId,
      `🚀 *بدأ المزاد!*\n💰 ${START_BUDGET} مليون لكل فريق، وكل فريق يكمّل ${SQUAD_SIZE} لاعب.\n🎖️ فيه لاعيبة أسطورية ونجوم ومتوسطين.\n🎁 لو حد اشترى لاعب بـ ${BIG_PRICE} مليون أو أكتر، منافسه ممكن ياخد لاعب مجاني!\n👑 الهوست: ${tag(game.teams[me])}`,
      null, allMentions(game));
    return nextPlayer(chatId, null);
  }

  // اللاعب التالي
  if (sub === 'لاعب') {
    if (game.phase !== 'between') return;
    if (me < 0) return deny();
    const pos = list[1] ? String(list[1]).toUpperCase() : null;
    return nextPlayer(chatId, pos && POSITIONS[pos] ? pos : null);
  }

  // مزايدة
  if (sub === 'زايد') {
    if (game.phase !== 'bidding') return say(chatId, '⌛ مفيش مزايدة شغالة دلوقتي.');
    if (me < 0) return deny();
    const round = parseInt(list[1], 10);
    const inc = parseInt(list[2], 10);
    if (round !== game.round) return say(chatId, '⌛ الزرار ده للاعب سابق.');
    const allowed = game.bidder >= 0 ? INCREMENTS : [0, 10, 25];
    if (!allowed.includes(inc)) return say(chatId, '⌛ الزرار ده قديم، استخدم الأزرار اللي في آخر رسالة.');

    const t = game.teams[me];
    const newBid = game.price + inc;
    if (t.squad.length >= SQUAD_SIZE) return say(chatId, '❌ فريقك اكتمل.');
    if (game.bidder === me) return say(chatId, '🙅 أنت صاحب أعلى مزايدة بالفعل.');
    if (t.squad.filter(p => p.pos === game.cur.pos).length >= capOf(game.cur.pos)) {
      return say(chatId, `❌ فريقك مكتمل في مركز ${POSITIONS[game.cur.pos] || game.cur.pos} (الحد ${capOf(game.cur.pos)}).`);
    }
    if (newBid > t.budget) return say(chatId, `❌ رصيدك (${t.budget} مليون) مش كفاية لـ ${newBid} مليون.`);
    const keep = (SQUAD_SIZE - t.squad.length - 1) * MIN_RESERVE;
    if (t.budget - newBid < keep) {
      return say(chatId, `❌ لازم تحتفظ بـ ${keep} مليون على الأقل عشان تكمّل فريقك.`);
    }

    if (game.bidder >= 0 && game.bidder !== me) game.runner = game.bidder;   // اللي اتزاح = الخصم
    game.price = newBid;
    game.bidder = me;
    persist();
    startBidTimer(chatId, game.round);
    return sendCard(chatId, `💰 ${tag(t)} زايد بـ ${newBid} مليون`);
  }

  // بيع الآن (الهوست)
  if (sub === 'بيع') {
    if (game.phase !== 'bidding') return say(chatId, '⌛ مفيش مزايدة شغالة دلوقتي.');
    if (me < 0) return deny();
    if (!isHost) return say(chatId, '⛔ زرار البيع الفوري للهوست بس، والبيع بيحصل تلقائي بعد المزايدة.');
    const round = parseInt(list[1], 10);
    if (round !== game.round) return say(chatId, '⌛ الزرار ده للاعب سابق.');
    return settle(chatId, game.round);
  }

  // عرض الفرق
  if (sub === 'فرق') {
    if (game.phase === 'lobby') return sendLobby(chatId);
    return say(chatId, `📊 *الفرق*\n\n${teamsText(game)}`, null, allMentions(game));
  }

  // إنهاء
  if (sub === 'انهاء') {
    if (game.phase === 'lobby') {
      destroy(chatId);
      return say(chatId, `🏁 *تم إغلاق المزاد.*\n\n${FOOTER}`);
    }
    if (me < 0) return deny();
    if (!isHost && !wasIdle) return say(chatId, '⛔ الهوست بس هو اللي يقدر ينهي المزاد (أو أي لاعب بعد 5 دقايق خمول).');
    return finish(chatId, 'تم إنهاء المزاد! التشكيلات');
  }

  // أي حاجة تانية: اعرض الشاشة الحالية
  if (game.phase === 'lobby') return sendLobby(chatId);
  if (game.phase === 'bidding') return sendCard(chatId);
  return sendBetween(chatId);
}

module.exports = {
  command: 'مزاد',
  description: 'لعبة مزاد لاعبي كرة القدم (كل حاجة بأزرار)',

  async execute(sock, m, args) {
    const chatId = m.key.remoteJid;
    if (!chatId.endsWith('@g.us')) {
      return sock.sendMessage(chatId, { text: '⚽ لعبة المزاد للجروبات بس.' });
    }
    global.auctionSock = sock;                       // المؤقتات بتستخدم آخر اتصال شغال
    return withLock(chatId, async () => {
      try {
        await handle(chatId, m, args);
      } finally {
        persist();
      }
    });
  }
};