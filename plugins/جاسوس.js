const config = require('../config');
const { sendButtons } = require('../utils/buttons');

const FOOTER = '『𝐒𝐊𝐀𝐌𝐎𝐓𝐎 𝐁𝐎𝐓』';
const MIN_PLAYERS = 3;
const GUESS_CHOICES = 10;                 // عدد الأماكن اللي بتظهر للجاسوس
const SPY_WINS_IF_NOT_CAUGHT = false;     // true = الجاسوس يكسب تلقائي لو التصويت ما كشفوش

const locations = [
  "المدرسة", "المستشفى", "المطار", "المطعم", "السينما", "البنك", "الحديقة", "البيت", "المكتبة", "المسبح",
  "النادي", "السوبر ماركت", "المتحف", "المحطة", "المقهى", "الجامعة", "الشركة", "المرآب", "المزرعة", "الشاطئ",
  "الصحراء", "الفضاء", "الغابة", "القلعة", "السفينة", "الطائرة", "القطار", "المحكمة", "قسم الشرطة", "المختبر",
  "المسرح", "الفندق", "المخبز", "الصيدلية", "معرض السيارات", "الاستوديو", "السيرك", "المنجم", "الخيمة", "المصنع",
  "مركز التسوق", "البرج", "الجزيرة", "الكهف", "الحديقة العامة", "مركز الألعاب", "صالة البولينج", "ملعب كرة القدم", "محطة الوقود", "المرصد",
  "المفاعل النووي", "محطة الفضاء الدولية", "الغواصة", "المنصة النفطية", "المطبعة", "مستودع الأسلحة", "المعمل السري",
  "المقبرة", "القاعدة العسكرية", "محطة توليد الكهرباء", "البرلمان", "المنطاد", "السجن", "مركز الأبحاث",
  "الميناء", "منصة إطلاق الصواريخ", "ورشة النجارة", "محل المجوهرات", "بيت الرعب", "المركب الشراعي",
  "محطة قطار الأنفاق", "مدرج المطار", "برج المراقبة", "بيت الزجاج", "مخزن الحبوب", "محطة الأرصاد الجوية",
  "مصنع الإسمنت", "موقف السيارات", "سوق السمك", "المسلخ", "مجمع السينما", "خزان المياه", "نادي الفروسية",
  "معمل الألبان", "محطة معالجة المياه"
];

const norm = s => String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
const dg = j => String(j || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
const shuffle = arr => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const tag = p => `@${dg(p.mention)}`;
const idsOf = m => [dg(m.key.participant), dg(m.key.participantAlt)].filter(Boolean);

global.spyGames = global.spyGames || {};

module.exports = {
  command: 'جاسوس',
  description: 'لعبة الجاسوس (أسئلة + تصويت + تخمين)',

  async execute(sock, m, args) {
    const chatId = m.key.remoteJid;
    if (!chatId.endsWith('@g.us')) {
      return sock.sendMessage(chatId, { text: '🕵️ لعبة الجاسوس للجروبات بس.' });
    }

    const P = config.prefix || '.';
    const list = (m.args || args || []).map(norm).filter(Boolean);
    const sub = list[0] || '';
    const num = parseInt(list[1], 10);

    let game = global.spyGames[chatId];
    if (!game) game = global.spyGames[chatId] = { phase: 'lobby', players: [] };

    const mine = idsOf(m);
    const me = game.players.findIndex(p => p.ids.some(x => mine.includes(x)));
    const n = game.players.length;
    const all = () => game.players.map(p => p.mention);

    const qr = (text, s) => ({ name: 'quick_reply', params: { display_text: text, id: `${P}جاسوس ${s}` } });

    const fallbackLines = (buttons) => {
      const out = [];
      for (const b of buttons) {
        if (b.name === 'quick_reply') out.push(`${b.params.display_text}: ${b.params.id}`);
        if (b.name === 'single_select') for (const s of b.params.sections) for (const r of s.rows) out.push(`${r.title}: ${r.id}`);
      }
      return out.join('\n');
    };

    // يبعت رسالة بأزرار، ولو فشلت يبعت نص عادي
    const say = async (text, buttons, mentions) => {
      if (buttons && buttons.length) {
        try {
          return await sendButtons(sock, chatId, { body: text, footer: FOOTER, buttons, mentions });
        } catch (e) {
          console.error('[جاسوس] فشل الأزرار:', e.message);
          return sock.sendMessage(chatId, { text: `${text}\n\n${fallbackLines(buttons)}`, mentions: mentions || [] });
        }
      }
      return sock.sendMessage(chatId, { text, mentions: mentions || [] });
    };

    const deny = () => say('⛔ أنت مش لاعب في الجولة دي.');

    /* ---------- الشاشات ---------- */
    const sendLobby = () => {
      const lines = game.players.map((p, i) => `${i + 1}. ${tag(p)}`).join('\n') || '— لسه محدش انضم';
      return say(
        `🕵️‍♂️ *لعبة الجاسوس*\n\n👥 اللاعبين (${game.players.length}):\n${lines}\n\n✅ اضغط انضمام للمشاركة (الحد الأدنى ${MIN_PLAYERS} لاعبين).`,
        [qr('✅ انضمام', 'انضمام'), qr('🎮 ابدأ اللعبة', 'ابدا'), qr('🛑 إنهاء', 'انهاء')],
        all()
      );
    };

    const sendPair = () => {
      const i = game.step;
      const asker = game.players[game.order[i]];
      const asked = game.players[game.order[(i + 1) % n]];
      const last = i === n - 1;
      return say(
        `🎤 *السؤال ${i + 1} من ${n}*\n\n${tag(asker)}  ⟵ اسأل ⟵  ${tag(asked)}\n\n🧐 اسأله سؤال واحد وحاول توقّع: هل هو الجاسوس؟\n(من غير ما تكشف المكان صراحة 🤫)`,
        [last ? qr('🗳️ ابدأ التصويت', 'تصويت') : qr('⏭️ السؤال التالي', `التالي ${i}`), qr('🛑 إنهاء', 'انهاء')],
        [asker.mention, asked.mention]
      );
    };

    const sendVoting = () => {
      const names = game.players.map((p, i) => `${i + 1}. ${tag(p)}`).join('\n');
      const rows = game.players.slice(0, 10).map((p, i) => ({
        title: cut(`${i + 1}. ${p.name || 'لاعب ' + (i + 1)}`, 24),
        description: 'اضغط للتصويت',
        id: `${P}جاسوس صوت ${i + 1}`
      }));
      return say(
        `🗳️ *وقت التصويت!*\n\nمين شاكّين إنه الجاسوس؟\n\n${names}\n\n👇 اختار من القايمة (تصويتك سري وتقدر تغيّره)\nأو اكتب: ${P}جاسوس صوت رقم`,
        [
          { name: 'single_select', params: { title: 'صوّت', sections: [{ title: 'اللاعبين', rows }] } },
          qr('🕵️ إعلان الجاسوس', 'اعلان'),
          qr('🛑 إنهاء', 'انهاء')
        ],
        all()
      );
    };

    const sendGuess = () => {
      const spy = game.players[game.spyIdx];
      const lines = game.candidates.map((c, i) => `${i + 1}. ${c}`).join('\n');
      const rows = game.candidates.map((c, i) => ({
        title: cut(c, 24),
        description: `اختيار رقم ${i + 1}`,
        id: `${P}جاسوس خمن ${i + 1}`
      }));
      return say(
        `🎯 *فرصة الجاسوس الأخيرة!*\n\n${tag(spy)} اختار المكان الصح من الكلمات دي:\n\n${lines}\n\n✅ لو خمّنت صح تكسب، وغلط تخسر.\n(الجاسوس بس هو اللي يختار)`,
        [
          { name: 'single_select', params: { title: 'اختار المكان', sections: [{ title: 'الأماكن', rows }] } },
          qr('🛑 إنهاء', 'انهاء')
        ],
        [spy.mention]
      );
    };

    const phaseMenu = () => {
      if (game.phase === 'lobby') return sendLobby();
      if (game.phase === 'roles') return say('🕵️ اللعبة بدأت والأدوار اتبعتت في الخاص.', [qr('❓ ابدأ الأسئلة', 'اسئله'), qr('🛑 إنهاء', 'انهاء')]);
      if (game.phase === 'questions') return sendPair();
      if (game.phase === 'voting') return sendVoting();
      return sendGuess();
    };

    /* ---------- الأوامر ---------- */

    // الانضمام
    if (sub === 'انضمام') {
      if (game.phase !== 'lobby') return say('⚠️ اللعبة شغالة، استنى الجولة تخلص.');
      if (me >= 0) {
        await say('⚠️ أنت مشارك بالفعل.');
      } else {
        const alt = m.key.participantAlt;
        game.players.push({
          mention: m.key.participant,
          dm: (alt && String(alt).endsWith('@s.whatsapp.net')) ? alt : m.key.participant,
          name: m.pushName || '',
          ids: mine
        });
      }
      return sendLobby();
    }

    // بدء اللعبة وإرسال الأدوار في الخاص
    if (sub === 'ابدا') {
      if (game.phase !== 'lobby') return say('⚠️ اللعبة شغالة بالفعل.');
      if (me < 0) return say('⛔ لازم تنضم الأول.');
      if (n < MIN_PLAYERS) {
        return say(`❌ يجب ${MIN_PLAYERS} لاعبين على الأقل.\n👥 العدد الحالي: ${n}`,
          [qr('✅ انضمام', 'انضمام'), qr('🎮 ابدأ اللعبة', 'ابدا'), qr('🛑 إنهاء', 'انهاء')], all());
      }

      game.location = pick(locations);
      game.spyIdx = Math.floor(Math.random() * n);
      game.votes = {};

      const failed = [];
      for (let i = 0; i < n; i++) {
        const p = game.players[i];
        const text = i === game.spyIdx
          ? `😈 *أنت الجاسوس!*\n\nمش هتعرف المكان.. اسمع الأسئلة والأجوبة وحاول تتخمّنه من غير ما حد يكشفك.\n\n${FOOTER}`
          : `📍 *المكان هو: ${game.location}*\n\n🕵️ فيه جاسوس بينكم، اسأل واكشفه من غير ما تقول المكان صراحة.\n\n${FOOTER}`;
        try { await sock.sendMessage(p.dm, { text }); } catch (e) { failed.push(p); }
        await sleep(400);
      }

      game.phase = 'roles';
      const note = failed.length
        ? `\n\n⚠️ تعذر إرسال الدور في الخاص لـ: ${failed.map(tag).join(' ')}\nلازم يبعتوا للبوت أي رسالة في الخاص الأول.`
        : '';
      return say(`🕵️‍♂️ *بدأت اللعبة!*\n📩 تم إرسال الأدوار في الخاص.${note}`,
        [qr('❓ ابدأ الأسئلة', 'اسئله'), qr('🛑 إنهاء', 'انهاء')], all());
    }

    // بدء الأسئلة
    if (sub === 'اسئله' || sub === 'الاسئله') {
      if (game.phase !== 'roles') return;
      if (me < 0) return deny();
      game.order = shuffle(game.players.map((_, i) => i));   // كل واحد يسأل مرة ويتسأل مرة
      game.step = 0;
      game.phase = 'questions';
      return sendPair();
    }

    // السؤال التالي
    if (sub === 'التالي') {
      if (game.phase !== 'questions') return;
      if (me < 0) return deny();
      if (!isNaN(num) && num !== game.step) return;           // زرار قديم
      if (game.step < n - 1) { game.step++; return sendPair(); }
      game.phase = 'voting'; game.votes = {};
      return sendVoting();
    }

    // بدء التصويت
    if (sub === 'تصويت') {
      if (me < 0) return deny();
      if (game.phase === 'questions') { game.phase = 'voting'; game.votes = {}; return sendVoting(); }
      if (game.phase === 'voting') return sendVoting();
      return;
    }

    // التصويت
    if (sub === 'صوت') {
      if (game.phase !== 'voting') return say('⚠️ التصويت لسه ما بدأش.');
      if (me < 0) return deny();
      if (!(num >= 1 && num <= n)) return say('❌ رقم لاعب غلط.');
      if (num - 1 === me) return say('🙅 مينفعش تصوّت لنفسك.');
      game.votes[me] = num - 1;
      const done = Object.keys(game.votes).length;
      if (done === n) {
        return say(`✅ الكل صوّت! (${done}/${n})`, [qr('🕵️ إعلان الجاسوس', 'اعلان')]);
      }
      return say(`🗳️ تم تسجيل صوت ${tag(game.players[me])} (${done}/${n} صوّتوا)`, null, [game.players[me].mention]);
    }

    // إعلان الجاسوس
    if (sub === 'اعلان') {
      if (game.phase !== 'voting') return;
      if (me < 0) return deny();

      const counts = game.players.map(() => 0);
      Object.values(game.votes).forEach(t => { counts[t]++; });
      const max = Math.max(...counts);
      const tops = counts.map((c, i) => (c === max ? i : -1)).filter(i => i >= 0);
      const accused = (max > 0 && tops.length === 1) ? tops[0] : -1;
      const spy = game.players[game.spyIdx];
      const caught = accused === game.spyIdx;

      const tally = game.players
        .map((p, i) => ({ p, c: counts[i] }))
        .sort((a, b) => b.c - a.c)
        .map(x => `${tag(x.p)} — ${x.c} صوت`)
        .join('\n');
      const verdict = accused < 0
        ? '🤝 تعادل أو مفيش أصوات — محدش اتّهمتوه'
        : (caught ? `✅ اتّهمتوا ${tag(spy)} وكان هو الجاسوس فعلاً!` : `❌ اتّهمتوا ${tag(game.players[accused])} وهو بريء!`);

      await say(`🕵️ *الجاسوس هو:* ${tag(spy)} 😈\n\n🗳️ *نتيجة التصويت:*\n${tally}\n\n${verdict}`, null, all());

      if (SPY_WINS_IF_NOT_CAUGHT && !caught) {
        const loc = game.location;
        delete global.spyGames[chatId];
        return say(`🏆 *الجاسوس كسب!* محدش كشفه.\n📍 المكان كان: *${loc}*\n\n${FOOTER}`, null, [spy.mention]);
      }

      game.phase = 'guess';
      const others = shuffle(locations.filter(l => l !== game.location)).slice(0, GUESS_CHOICES - 1);
      game.candidates = shuffle([game.location, ...others]);
      return sendGuess();
    }

    // تخمين الجاسوس
    if (sub === 'خمن') {
      if (game.phase !== 'guess') return;
      if (me < 0) return deny();
      if (me !== game.spyIdx) return say('⛔ الجاسوس بس هو اللي يخمّن.');

      let guess = null;
      if (num >= 1 && num <= game.candidates.length) guess = game.candidates[num - 1];
      else if (list.length > 1) guess = list.slice(1).join(' ');
      if (!guess) return say('❌ اختار من القايمة.');

      const spy = game.players[game.spyIdx];
      const loc = game.location;
      const right = norm(guess) === norm(loc);
      delete global.spyGames[chatId];

      if (right) {
        return say(`🏆 ${tag(spy)} خمّن صح!\n📍 المكان: *${loc}*\n\n😈 *الجاسوس كسب!*\n\n${FOOTER}`, null, [spy.mention]);
      }
      return say(`❌ ${tag(spy)} خمّن *${guess}*\n📍 المكان الصح كان: *${loc}*\n\n🎉 *الجاسوس خسر!*\n\n${FOOTER}`, null, [spy.mention]);
    }

    // إنهاء اللعبة
    if (sub === 'انهاء') {
      if (game.phase !== 'lobby' && me < 0) return deny();
      delete global.spyGames[chatId];
      return sock.sendMessage(chatId, { text: `🛑 *تم إنهاء اللعبة.*\n\n${FOOTER}` });
    }

    // أي حاجة تانية: اعرض الشاشة الحالية
    return phaseMenu();
  }
};