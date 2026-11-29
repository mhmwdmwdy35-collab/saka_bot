const axios = require('axios');

module.exports = {
  command: 'قران',
  category: 'دين',
  description: 'يبحث في TikTok عن تلاوة قرآن (بشيخ محدد أو عشوائي).',
  usage: '.قران [اسم الشيخ]',

  async execute(sock, msg) {
    const chatId = msg.key.remoteJid;
    const body = msg.message?.extendedTextMessage?.text || msg.message?.conversation || '';
    const args = body.trim().split(/\s+/).slice(1);
    const query = args.join(' ');

    // رياكشن بسيط
    await sock.sendMessage(chatId, { react: { text: '📖', key: msg.key } });

    try {
      // لو مفيش اسم شيخ -> هيبحث بكلمة "قرآن" بس
      const searchText = query ? `قرآن ${query}` : 'قرآن';
      const { data } = await axios.get(
        `https://apis-starlights-team.koyeb.app/starlight/tiktoksearch?text=${encodeURIComponent(searchText)}`
      );

      const results = data?.data || [];
      if (!Array.isArray(results) || results.length === 0) {
        return sock.sendMessage(chatId, {
          text: '⚠️ ملقتش نتائج على TikTok. جرّب تكتب شيخ أو كلمة مختلفة.',
        }, { quoted: msg });
      }

      // فلترة الفيديوهات القصيرة (لحد 75 ثانية)
      const SHORT_MAX = 75;
      const shortVideos = results.filter(v => typeof v.duration === 'number' && v.duration <= SHORT_MAX);

      // اختار عشوائي
      const pool = shortVideos.length > 0 ? shortVideos : results;
      const pick = pool[Math.floor(Math.random() * pool.length)];

      // اختيار الرابط
      const videoUrl = pick.nowm || pick.play || pick.url;
      if (!videoUrl) {
        return sock.sendMessage(chatId, {
          text: '⚠️ لقيت نتيجة بس مفيش لينك صالح.',
        }, { quoted: msg });
      }

      return await sock.sendMessage(chatId, {
        video: { url: videoUrl },
        caption:
`*❐┃تلاوة من TikTok┃✅*
📖 *الشيخ:* ${query || 'عشوائي'}
⏱️ *المدة:* ${typeof pick.duration === 'number' ? pick.duration + 's' : 'غير معروف'}`
      }, { quoted: msg });

    } catch (err) {
      console.error('❌ خطأ في TikTok:', err?.message);
      return sock.sendMessage(chatId, {
        text: '❌ حصل خطأ وأنا بجيب الفيديو من TikTok.',
      }, { quoted: msg });
    }
  }
};