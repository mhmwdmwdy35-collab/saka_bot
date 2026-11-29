const { isElite } = require('../haykala/elite');

// ================== حقوق البوت ==================
const FOOTER = '\n\n> 🤖 *Skamoto Bot*';
const withCredit = (text) => `${text}${FOOTER}`;

module.exports = {
  command: 'جروب',
  category: 'group',
  description: 'تغيير اسم أو وصف المجموعة الحالية (لأعضاء النخبة فقط)',
  usage: 'جروب [اسم/وصف] [النص الجديد]',

  async execute(sock, msg) {
    const chatId = msg.key.remoteJid;
    if (!chatId.endsWith('@g.us')) {
      return sock.sendMessage(chatId, { text: withCredit('❌ هذا الأمر يعمل فقط في المجموعات.') }, { quoted: msg });
    }

    let groupMetadata;
    try {
      groupMetadata = await sock.groupMetadata(chatId);
    } catch {
      return sock.sendMessage(chatId, { text: withCredit('❌ لم أتمكن من جلب بيانات المجموعة.') }, { quoted: msg });
    }

    const sender = msg.key.participant || msg.participant || msg.key.remoteJid;
    const senderNumber = (sender || '').split('@')[0].replace(/[^0-9]/g, '');
    const isEliteUser = await isElite(sender) || await isElite(senderNumber + '@s.whatsapp.net') || await isElite(senderNumber);

    if (!isEliteUser) {
      return sock.sendMessage(chatId, { text: withCredit('❌ هذا الأمر مخصص لأعضاء النخبة فقط.') }, { quoted: msg });
    }

    const fullText = msg.message?.conversation || msg.message?.extendedTextMessage?.text || '';
    const args = fullText.trim().split(' ');
    args.shift(); // إزالة اسم الأمر الأساسي (.جروب)

    const subCommand = args[0] ? args[0].toLowerCase() : '';
    const newContent = args.slice(1).join(' ').trim();

    if (!subCommand || (subCommand !== 'اسم' && subCommand !== 'وصف')) {
      return sock.sendMessage(chatId, { 
        text: withCredit('❌ الاستخدام غير صحيح.\n💡 *الطريقة:* \n• `جروب اسم [الاسم الجديد]`\n• `جروب وصف [الوصف الجديد]`') 
      }, { quoted: msg });
    }

    if (!newContent) {
      return sock.sendMessage(chatId, { text: withCredit(`❌ يرجى كتابة النص الجديد لـ (${subCommand}) بجانب الأمر.`) }, { quoted: msg });
    }

    try {
      if (subCommand === 'اسم') {
        await sock.groupUpdateSubject(chatId, newContent);
        return sock.sendMessage(chatId, { text: withCredit(`✅ تم تغيير اسم المجموعة بنجاح إلى:\n📌 *${newContent}*`) }, { quoted: msg });
      } else if (subCommand === 'وصف') {
        await sock.groupUpdateDescription(chatId, newContent);
        return sock.sendMessage(chatId, { text: withCredit('✅ تم تحديث وصف المجموعة بنجاح.') }, { quoted: msg });
      }
    } catch (err) {
      return sock.sendMessage(chatId, { text: withCredit(`❌ فشل تنفيذ الأمر، تأكد أن البوت مشرف: ${err.message}`) }, { quoted: msg });
    }
  }
};
