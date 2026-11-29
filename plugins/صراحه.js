module.exports = {
  command: "صراحه",
  async execute(sock, m) {
    const chatId = m.key.remoteJid;
    const text = (m.message?.conversation || m.message?.extendedTextMessage?.text || "").toLowerCase();

    const questions = [
      "هل سبق وأن كذبت على أقرب شخص لك لتخرج من مأزق؟",
      "هل ندمت يوماً على معرفتك بشخص في هذا الجروب؟",
      "هل تملك صوراً في هاتفك تخجل من أن يراها أحد؟",
      "هل فكرت يوماً في حظر (Block) شخص معين من هذا الجروب؟",
      "هل بكيت بسبب شخص ما في الأيام الماضية؟",
      "هل قمت بمراقبة حساب شخص سابق (Ex) في الفترة الأخيرة؟",
      "هل تخفي مشاعرك الحقيقية تجاه أحد الأشخاص الموجودين هنا؟",
      "هل تظن أنك شخص غير محبوب في بعض الأحيان؟",
      "هل سبق وأن انتحلت شخصية وهمية على الإنترنت؟",
      "هل تشعر بالخجل من تصرف قمت به أمام الناس مؤخراً؟",
      "هل هناك سر لا يعرفه أحد غيرك في حياتك بأكملها؟",
      "هل تعتقد أنك أكثر ذكاءً من معظم الناس في الجروب؟",
      "هل سبق وأن ضحكت على شخص ضعيف أو محتاج؟"
    ];

    // منطق الإنهاء
    if (text.includes("انهاء")) {
      return sock.sendMessage(chatId, { text: "🛑 *تم إنهاء اللعبة. شكراً للعب!*" }, { quoted: m });
    }

    // اختيار سؤال عشوائي في كل مرة
    const randomQuestion = questions[Math.floor(Math.random() * questions.length)];
    
    const footer = "\n\n──────────────────\n🎲 *للعب: اكتب .صراحه التالي*\n🛑 *للإنهاء: اكتب .صراحه انهاء*\n\n『 𝐒𝐊𝐀𝐌𝐎𝐓𝐎 𝐁𝐎𝐓 』";
    
    await sock.sendMessage(chatId, { text: `🎲 *لعبة الصراحة*\n\n${randomQuestion}${footer}` }, { quoted: m });
  }
};
