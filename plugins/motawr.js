const fs = require('fs');
const { join } = require('path');

// ✅ تعريف بيانات المطورين
global.owners = [
  ['201027182005', '𝑴𝒆𝒍𝒊𝒐𝒅𝒂𝒔〔❖〕𝐊𝐈𝐍𝐆'],
  ['201044919346', '𝑴𝒆𝒍𝒊𝒐𝒅𝒂𝒔〔❖〕𝐊𝐈𝐍𝐆'],
];

module.exports = {
  command: 'المطور',
  description: 'عرض معلومات المطور مع جهات الاتصال',
  usage: '.المطور',
  category: 'info',

  async execute(sock, msg) {
    try {
      const chatId = msg.key.remoteJid;

      // ✅ يعمل رياكت على الرسالة (⚙️)
      await sock.sendMessage(chatId, {
        react: {
          text: '⚙️',
          key: msg.key,
        }
      });

      // ✅ معلومات عامة
      const devTitle = '𝑴𝒆𝒍𝒊𝒐𝒅𝒂𝒔';
      const devCountry = 'مصر 🇪🇬';
      const devAge = 'عشت كثير';

      // ✅ مسار الفيديو (اسم الملف اللي هتحطه)
      const videoPath = join(process.cwd(), '𝑴𝒆𝒍𝒊𝒐𝒅𝒂𝒔.mp4');
      let videoBuffer = null;
      if (fs.existsSync(videoPath)) {
        videoBuffer = fs.readFileSync(videoPath);
      }

      // ✅ الرسالة النصية
      const infoMessage = `
*┓━━━━━━ ⬣*
*┃🔱 𝑫𝒆𝒗𝒆𝒍𝒐𝒑𝒆𝒓𝒔 𝑰𝒏𝒇𝒐 🌑*
*┃* 
*┃ ✯ اللقب: ${devTitle}*
*┃ ✯ الدولة: ${devCountry}*
*┃ ✯ العمر: ${devAge}*
*┃ ✯ الأرقام:*
*┃   • +201027182005*
*┃   • +201044919346*
*┛━━━━━━ ⬣*
*📌 للتواصل عبر واتساب:*
*https://wa.me/201027182005*
*https://wa.me/201044919346*
      `.trim();

      // ✅ أزرار
      const buttons = [
        {
          index: 0,
          urlButton: {
            displayText: '📨 راسلني عبر واتساب',
            url: `https://wa.me/201027182005`,
          },
        },
        {
          index: 1,
          urlButton: {
            displayText: '📨 راسلني عبر واتساب',
            url: `https://wa.me/201044919346`,
          },
        }
      ];

      // ✅ إرسال الفيديو أو النص
      if (videoBuffer) {
        await sock.sendMessage(chatId, {
          video: videoBuffer,
          caption: infoMessage,
          footer: '𝑴𝒆𝒍𝒊𝒐𝒅𝒂𝒔 𝑩𝒐𝒕',
          buttons: buttons,
          headerType: 5
        }, { quoted: msg });
      } else {
        await sock.sendMessage(chatId, {
          text: infoMessage,
          footer: '𝑴𝒆𝒍𝒊𝒐𝒅𝒂𝒔 𝑩𝒐𝒕',
          buttons: buttons,
          headerType: 1
        }, { quoted: msg });
      }

      // ✅ إرسال جهتين اتصال (vCard)
      const vcards = global.owners.map(([num, name]) => `
BEGIN:VCARD
VERSION:3.0
FN:${name}
TEL;type=CELL;type=VOICE;waid=${num}:+${num}
EMAIL:croco@ashura.com
NOTE:هذا رقم شخصي، لا ترسل أوامر!
END:VCARD
      `.trim());

      await sock.sendMessage(chatId, {
        contacts: {
          displayName: 'قائمة المطورين',
          contacts: vcards.map(vcard => ({ vcard }))
        }
      }, { quoted: msg });

    } catch (err) {
      console.error('❌ خطأ في أمر المطور:', err);
      await sock.sendMessage(msg.key.remoteJid, {
        text: `❌ حدث خطأ أثناء عرض معلومات المطور:\n${err.message || err.toString()}`,
      }, { quoted: msg });
    }
  },
};