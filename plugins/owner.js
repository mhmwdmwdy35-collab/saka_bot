const fs = require("fs");
const path = require("path");
const axios = require("axios");

module.exports = {
  command: "owner",
  description: "معلومات مطور البوت",
  usage: ".مطور🧾",
  category: "zarf",

  async execute(sock, msg) {
    try {
      let imageBuffer = null;

      try {
        const senderJid = msg.key.participant || msg.key.remoteJid;
        const pfpUrl = await sock.profilePictureUrl(senderJid, "image");
        if (pfpUrl) {
          const res = await axios.get(pfpUrl, { responseType: "arraybuffer" });
          imageBuffer = Buffer.from(res.data, "binary");
        }
      } catch (e) {
        // تجاهل الخطأ لو فشل جلب صورة البروفايل
      }

      if (!imageBuffer) {
        const fallbackPath = path.join(process.cwd(), "image.jpeg");
        if (fs.existsSync(fallbackPath)) {
          imageBuffer = fs.readFileSync(fallbackPath);
        }
      }

      // حساب عدد الأوامر من مجلد commands الحقيقي
      const commandsFolder = path.join(__dirname); // هذا الملف داخل مجلد commands
      const allCommands = fs.readdirSync(commandsFolder).filter(file => file.endsWith(".js"));
      const totalCommands = allCommands.length;

      const reply = `
*❐─━──━〘•❄️•〙━──━─❐*

╔═════『 👑 مـعـلـومـات الـمـطـور 👑 』═════╗
┃ ⚡ الاسم الملكي: *〘*𝑺𝑨𝑲𝑨𝑴𝑶𝑻𝑶⊰𝑩𝑶𝑻❄️*〙👑『🌒』*⚡
┃ 📞 واتساب مباشر: *+201151072638*
┃ 🧮 عدد أوامر البوت الكلي: *${totalCommands}* أمر
╚════════════════════════════╝
`;

      await sock.sendMessage(msg.key.remoteJid, {
        text: reply.trim(),
        contextInfo: {
          externalAdReply: {
            title: "〘•𝑺𝑨𝑲𝑨𝑴𝑶𝑻𝑶⊰𝐁𝐎𝐓•〙👑 مطور البوت الرسمي",
            body: `يحتوي البوت على ${totalCommands} أمر ملكي`,
            thumbnail: imageBuffer,
            mediaType: 1,
            sourceUrl: "https://t.me/Sanji_Bot_Channel",
            renderLargerThumbnail: true,
            showAdAttribution: true
          }
        }
      }, { quoted: msg });

    } catch (error) {
      console.error('❌ خطأ في أمر "مطور":', error);
      await sock.sendMessage(msg.key.remoteJid, {
        text: `حصل خطأ:\n${error.message || error.toString()}`
      }, { quoted: msg });
    }
  }
};