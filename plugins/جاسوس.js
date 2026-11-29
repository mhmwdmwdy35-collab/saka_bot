module.exports = {
  command: "جاسوس",
  async execute(sock, m) {
    const chatId = m.key.remoteJid;
    const sender = m.key.participant || m.key.remoteJid;
    const text = (m.message?.conversation || m.message?.extendedTextMessage?.text || "").toLowerCase();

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

    global.spyPlayers = global.spyPlayers || {};
    global.spyPlayers[chatId] = global.spyPlayers[chatId] || [];

    // الانضمام
    if (text.includes("انضمام")) {
      if (!global.spyPlayers[chatId].includes(sender)) {
        global.spyPlayers[chatId].push(sender);
        return sock.sendMessage(chatId, { text: `✅ *تم الانضمام! العدد الحالي: ${global.spyPlayers[chatId].length}*` }, { quoted: m });
      }
      return sock.sendMessage(chatId, { text: "⚠️ أنت مشارك بالفعل." }, { quoted: m });
    }

    // الإنهاء
    if (text.includes("انهاء")) {
      global.spyPlayers[chatId] = [];
      return sock.sendMessage(chatId, { text: "🛑 *تم إنهاء الجولة وتصفير قائمة اللاعبين.*" }, { quoted: m });
    }

    // البدء
    if (text.includes("ابدا")) {
      if (global.spyPlayers[chatId].length < 3) return sock.sendMessage(chatId, { text: "❌ يجب 3 لاعبين على الأقل للبدء." }, { quoted: m });
      
      const location = locations[Math.floor(Math.random() * locations.length)];
      const spyIndex = Math.floor(Math.random() * global.spyPlayers[chatId].length);
      const spyId = global.spyPlayers[chatId][spyIndex];

      for (const p of global.spyPlayers[chatId]) {
        const isSpy = (p === spyId);
        await sock.sendMessage(p, { text: isSpy ? "😈 *أنت الجاسوس!* حاول التمويه." : `📍 *المكان هو: ${location}*` }).catch(() => {});
      }

      global.spyPlayers[chatId] = []; 
      return sock.sendMessage(chatId, { text: "🕵️‍♂️ *بدأت اللعبة! تم إرسال الأدوار في الخاص.* \n\n『𝐒𝐊𝐀𝐌𝐎𝐓𝐎 𝐁𝐎𝐓』" });
    }

    // ترحيب
    await sock.sendMessage(chatId, { text: "🕵️‍♂️ *لعبة الجاسوس (SKAMOTO BOT)*\n\nاكتب:\n.جاسوس انضمام\n.جاسوس ابدا\n.جاسوس انهاء" });
  }
};
