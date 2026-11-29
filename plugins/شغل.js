const yts = require('yt-search');

module.exports = {
  command: "شغل",
  async execute(sock, m) {
    const chatId = m.key.remoteJid;
    const text = (m.message?.conversation || m.message?.extendedTextMessage?.text || "").replace(".شغل", "").trim();

    if (!text) return sock.sendMessage(chatId, { text: "⚠️ *يرجى كتابة اسم الأغنية بعد الأمر.*\nمثال: .شغل عمرو دياب" }, { quoted: m });

    await sock.sendMessage(chatId, { text: "🔍 *جاري البحث عن الأغنية...*" }, { quoted: m });

    try {
      const search = await yts(text);
      const video = search.videos[0];

      if (!video) return sock.sendMessage(chatId, { text: "❌ *لم يتم العثور على نتائج.*" }, { quoted: m });

      const caption = `🎵 *تم العثور على:* ${video.title}\n🔗 *الرابط:* ${video.url}\n\n『 𝐒𝐊𝐀𝐌𝐎𝐓𝐎 𝐁𝐎𝐓 』`;
      
      await sock.sendMessage(chatId, { 
        image: { url: video.thumbnail }, 
        caption: caption 
      }, { quoted: m });

    } catch (e) {
      await sock.sendMessage(chatId, { text: "⚠️ *حدث خطأ أثناء البحث.*" }, { quoted: m });
    }
  }
};