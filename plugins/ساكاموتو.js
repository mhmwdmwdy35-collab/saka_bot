const path = require("path");

// 🛡️ توثيق سِآکْآمًوٌتٌوٌ الفخم
function verifiedQuoted(chatId) {
  return {
    key: {
      fromMe: false,
      participant: "0@s.whatsapp.net",
      remoteJid: chatId,
      id: "𝑺𝑨𝑲𝑨𝑴𝑶𝑻𝑶 𝑻𝑯𝑬 𝑮𝑶𝑨𝑻 🔥" + Date.now()
    },
    message: {
      extendedTextMessage: {
        text: "𝑺𝑨𝑲𝑨𝑴𝑶𝑻𝑶 𝑻𝑯𝑬 𝑮𝑶𝑨𝑻 🔥",
        contextInfo: {
          externalAdReply: {
            title: "المؤسس والمالك العظيم ✅",
            body: "أسطورة البرمجة والتكنولوجيا 🔥",
            mediaType: 1,
            renderLargerThumbnail: true,
            showAdAttribution: false,
            thumbnailUrl: "https://files.catbox.moe/8f3z6s.jpg",
            sourceUrl: "https://whatsapp.com"
          }
        }
      }
    }
  };
}

module.exports = {
  command: "ساكاموتو",
  description: "رسالة مقسمة لتطبيل أسطوري للمالك 👑",
  category: "owner",

  async execute(sock, msg) {
    try {
      const group = msg.key.remoteJid;

      // ⚡ رياكشن فخم
      await sock.sendMessage(group, {
        react: {
          text: "⚡",
          key: msg.key
        }
      }).catch(() => {});

      // 📜 النص مقسم إلى أقسام دقيقة
      const praiseText = `👑 *【 سِـلْسِـلَـة الـعَـظَـمَـة والـهَـيْـبَـة 】* 👑\n\n` +
        `━━━━━━━━━━━━━━━━━━━\n` +
        `🏛️ *[ 1. عظمة السيادة والقيادة ]*\n` +
        `إليك يا سيد الرجال ويا تاج الملوك.. منهج المجد في كفيك ينعقدُ، وفي خطاك طريق العز يُبتعدُ، فأنت الأساس الذي تستند إليه هيبة المكان.\n\n` +
        `⚡ *[ 2. التفرد والأسطورية ]*\n` +
        `أنت الذي إن ظهرت الأرضُ تبتسمُ، وإن مشيت فباقي الخلق كم وُجدوا! وجودك لوحده يفرض الاحترام والسيطرة المطلقة.\n\n` +
        `🔥 *[ 3. القمة والمستحيل ]*\n` +
        `هذا ملك عظيم، أسطورة الزمان، مستحيل أي بشر يوصل لمستواه أو يقرب من هيبته أو يطال قمة إنجازاته في يوم من الأيام!\n` +
        `━━━━━━━━━━━━━━━━━━━`;

      // إرسال الرسالة المقسمة مع الاقتباس الموثق
      await sock.sendMessage(
        group,
        { text: praiseText },
        { quoted: verifiedQuoted(group) }
      );

    } catch (error) {
      console.error("خطأ في أمر ساكاموتو:", error);

      await sock.sendMessage(
        msg.key.remoteJid,
        { text: `❌ حدث خطأ يا ملك:\n${error.message || error}` },
        { quoted: verifiedQuoted(msg.key.remoteJid) }
      );
    }
  }
};
