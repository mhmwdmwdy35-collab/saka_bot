module.exports = {
  command: 'المطور',
  description: 'معلومات مطور البوت',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;

    const text =
      `┏━━━━━━━━━━━━━━━━━━━━━┓\n` +
      `     👑 مطور SAKAbot\n` +
      `┗━━━━━━━━━━━━━━━━━━━━━┛\n\n` +
      `🔹 الاسم: SAKA\n` +
      `📱 للتواصل: wa.me/201147088099\n\n` +
      `🏛️ SAKAbot`;

    await sock.sendMessage(jid, { text }, { quoted: msg });
  }
};