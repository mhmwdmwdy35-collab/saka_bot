const { isElite } = require('../haykala/elite.js');
const { jidDecode } = require('@whiskeysockets/baileys');

const decode = jid => (jidDecode(jid)?.user || jid.split('@')[0]) + '@s.whatsapp.net';

module.exports = {
  command: "دز",
  category: 'zarf',
  description: "طرد عضو إذا قام عضو من النخبة بالرد على رسالته أو منشنته، مع رسالة مهينة قبل وبعد الطرد.",
  usage: ".دز",

  async execute(sock, msg) {
    try {
      const chatId = msg.key.remoteJid;
      const sender = decode(msg.key.participant || chatId);
      const senderLid = sender.split('@')[0];

      if (!chatId.endsWith('@g.us')) return;

      if (!(await isElite(senderLid))) {
        return await sock.sendMessage(chatId, {
          text: '*❌ هذا الأمر مخصص فقط للنخبة!*'
        }, { quoted: msg });
      }

      const metadata = await sock.groupMetadata(chatId);
      const mention = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
      const reply = msg.message?.extendedTextMessage?.contextInfo?.participant;
      const target = mention || reply;

      if (target && metadata.participants.find(p => p.id === target)) {

        // الرسالة الأولى قبل الطرد
        await sock.sendMessage(chatId, {
          text: `🗑️ @${target.split('@')[0]} اطلع برا يا زبالة.`,
          mentions: [target]
        }, { quoted: msg });

        // تنفيذ الطرد
        await sock.groupParticipantsUpdate(chatId, [target], 'remove');

        // الرسالة التانية بعد الطرد
        await sock.sendMessage(chatId, {
          text: `✅ تم التخلص من النفاية @${target.split('@')[0]} `,
          mentions: [target]
        });
      }
    } catch (error) {
      console.error('✗ خطأ في أمر دز:', error);
    }
  }
};