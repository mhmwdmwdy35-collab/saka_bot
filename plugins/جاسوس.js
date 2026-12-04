const config = require('../config');
const { sendButtons } = require('../utils/buttons');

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

const FOOTER = '『𝐒𝐊𝐀𝐌𝐎𝐓𝐎 𝐁𝐎𝐓』';

module.exports = {
  command: "جاسوس",
  description: "لعبة الجاسوس (انضمام / ابدا / انهاء)",
  async execute(sock, m, args) {
    const chatId = m.key.remoteJid;
    const sender = m.key.participant || m.key.remoteJid;
    const P = config.prefix || '.';

    // ضغطة زرار ولا رسالة مكتوبة؟ (الأزرار بتيجي في m.args من الهاندلر)
    const isBtn = !!m.message?.interactiveResponseMessage;
    const quoted = isBtn ? undefined : m;
    const fromArgs = (m.args || args || []).join(' ');
    const raw = m.message?.conversation || m.message?.extendedTextMessage?.text || '';
    const text = (fromArgs || raw).toLowerCase().replace(/[أإآ]/g, 'ا');

    global.spyPlayers = global.spyPlayers || {};
    global.spyPlayers[chatId] = global.spyPlayers[chatId] || [];

    const menuButtons = [
      { name: 'quick_reply', params: { display_text: '✅ انضمام', id: `${P}جاسوس انضمام` } },
      { name: 'quick_reply', params: { display_text: '🎮 ابدأ اللعبة', id: `${P}جاسوس ابدا` } },
      { name: 'quick_reply', params: { display_text: '🛑 إنهاء', id: `${P}جاسوس انهاء` } }
    ];

    // يبعت رسالة بأزرار، ولو فشلت يبعت نص عادي
    const reply = async (body) => {
      try {
        await sendButtons(sock, chatId, { body, footer: FOOTER, buttons: menuButtons }, quoted);
      } catch (e) {
        console.error('[جاسوس] فشل الأزرار:', e.message);
        await sock.sendMessage(chatId, { text: body + '\n\nاكتب:\n.جاسوس انضمام\n.جاسوس ابدا\n.جاسوس انهاء' }, quoted ? { quoted } : undefined);
      }
    };

    // الانضمام
    if (text.includes("انضمام")) {
      if (!global.spyPlayers[chatId].includes(sender)) {
        global.spyPlayers[chatId].push(sender);
        return reply(`✅ *تم الانضمام!*\n👥 العدد الحالي: ${global.spyPlayers[chatId].length}`);
      }
      return reply(`⚠️ أنت مشارك بالفعل.\n👥 العدد الحالي: ${global.spyPlayers[chatId].length}`);
    }

    // الإنهاء
    if (text.includes("انهاء")) {
      global.spyPlayers[chatId] = [];
      return reply("🛑 *تم إنهاء الجولة وتصفير قائمة اللاعبين.*");
    }

    // البدء
    if (text.includes("ابدا")) {
      const players = global.spyPlayers[chatId];
      if (players.length < 3) {
        return reply(`❌ يجب 3 لاعبين على الأقل للبدء.\n👥 العدد الحالي: ${players.length}`);
      }

      const location = locations[Math.floor(Math.random() * locations.length)];
      const spyId = players[Math.floor(Math.random() * players.length)];

      let failed = 0;
      for (const p of players) {
        const isSpy = (p === spyId);
        await sock.sendMessage(p, {
          text: isSpy ? "😈 *أنت الجاسوس!* حاول التمويه." : `📍 *المكان هو: ${location}*`
        }).catch(() => { failed++; });
      }

      global.spyPlayers[chatId] = [];
      const note = failed ? `\n\n⚠️ تعذر إرسال الدور في الخاص لعدد ${failed} من اللاعبين.` : '';
      return sock.sendMessage(chatId, {
        text: "🕵️‍♂️ *بدأت اللعبة! تم إرسال الأدوار في الخاص.*" + note + `\n\n${FOOTER}`
      });
    }

    // الترحيب
    return reply("🕵️‍♂️ *لعبة الجاسوس (SKAMOTO BOT)*\n\nاضغط على زرار تحت:");
  }
};