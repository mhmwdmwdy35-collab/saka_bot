module.exports = {
  command: ['المتصلين'],
  category: 'ادارة',
  description: 'عرض كل الأعضاء المتصلين الآن (batch system)',
  usage: '.المتصلين',

  async execute(sock, msg, args) {
    try {
      const jid = msg.key.remoteJid;
      const group = await sock.groupMetadata(jid);
      const members = group.participants.map(p => p.id);
      const onlineNow = [];

      // تقسيم الأعضاء لباتشات 20 عضو
      const batchSize = 20;
      for (let i = 0; i < members.length; i += batchSize) {
        const batch = members.slice(i, i + batchSize);

        for (let user of batch) {
          try {
            await sock.presenceSubscribe(user);
            await new Promise(resolve => setTimeout(resolve, 250));

            const presence = sock.presence?.[user];
            const isOnline = presence && presence.lastKnownPresence === 'available';

            if (isOnline) onlineNow.push(user);
          } catch (e) {
            console.log('⚠️ خطأ عند التحقق من:', user, e);
          }
        }

        // تأخير بين كل batch
        if (i + batchSize < members.length) {
          await new Promise(resolve => setTimeout(resolve, 3000));
        }
      }

      const list = onlineNow.length
        ? onlineNow.map((k, i) => `*${i + 1}.* @${k.split('@')[0]}`).join('\n')
        : '❌ لا يوجد أعضاء أونلاين الآن.';

      await sock.sendMessage(jid, {
        react: { text: '🟢', key: msg.key },
      });

      await sock.sendMessage(jid, {
        text: `🟢 *المتصلين حاليًا:*\n\n${list}`,
        mentions: onlineNow,
      }, { quoted: msg });

    } catch (err) {
      console.error('❌ خطأ في أمر المتصلين:', err);
      await sock.sendMessage(msg.key.remoteJid, {
        text: '⚠️ حدث خطأ أثناء محاولة التحقق من المتصلين.',
      }, { quoted: msg });
    }
  }
};