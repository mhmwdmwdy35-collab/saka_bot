const axios = require('axios');

module.exports = {
  command: 'e',
  category: 'media',
  description: 'يرسل أفضل فيديو Anime Edit من TikTok أو YouTube.',
  usage: '.ايديت [اسم الأنمي]',

  async execute(sock, msg) {
    const chatId = msg.key.remoteJid;
    const body = msg.message?.extendedTextMessage?.text || msg.message?.conversation || '';
    const args = body.trim().split(/\s+/).slice(1);
    const query = args.join(' ');
    const searchText = query ? `anime edit ${query}` : 'anime edit';

    await sock.sendMessage(chatId, { react: { text: '🎬', key: msg.key } });

    // 1. محاولة TikTok (نفس طريقتك القديمة المضمونة)
    try {
      const { data } = await axios.get(`https://apis-starlights-team.koyeb.app/starlight/tiktoksearch?text=${encodeURIComponent(searchText)}`, { timeout: 10000 });
      if (data && data.data && data.data.length > 0) {
        const vid = data.data[0];
        return await sock.sendMessage(chatId, {
          video: { url: vid.nowm },
          caption: `*تم التنفيذ بنجاح من TikTok ✅*\n\n🎬 *الأنمي:* ${query || 'عشوائي'}`
        }, { quoted: msg });
      }
    } catch (err) {
      console.log('TikTok تعذر، محاولة البحث في YouTube...');
    }

    // 2. محاولة YouTube (تم استبدال السيرفر الميت سيرفر تاني شغال ومستقرار لنفس الفكرة)
    try {
      const searchRes = await axios.get(`https://delirius-api-oficial.vercel.app/search/ytsearch?query=${encodeURIComponent(searchText)}`);
      
      if (searchRes.data && searchRes.data.status && searchRes.data.data && searchRes.data.data.length > 0) {
        const videoUrl = searchRes.data.data[0].url;
        
        // جلب رابط التحميل المباشر للـ MP4 بنفس فكرة الكود القديم
        const dlRes = await axios.get(`https://delirius-api-oficial.vercel.app/download/ytmp4?url=${encodeURIComponent(videoUrl)}`);
        
        if (dlRes.data && dlRes.data.status && dlRes.data.data && dlRes.data.data.dl) {
          const downloadUrl = dlRes.data.data.dl;
          
          return await sock.sendMessage(chatId, {
            video: { url: downloadUrl },
            caption: `*تم التنفيذ بنجاح من YouTube ✅*\n\n🎬 *الأنمي:* ${query || 'عشوائي'}`
          }, { quoted: msg });
        }
      }
    } catch (err) {
      console.error('خطأ في التحميل:', err.message);
      await sock.sendMessage(chatId, {
        text: '❌ فشل التحميل من TikTok و YouTube. حاول مرة أخرى لاحقاً.',
        quoted: msg
      });
    }
  }
};
