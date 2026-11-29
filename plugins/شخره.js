module.exports = {
  command: "شخره",
  async execute(sock, m) {
    const chatId = m.key.remoteJid;
    
    // التأكد إن فيه رسالة معمول عليها رد (Reply)
    const quoted = m.message?.extendedTextMessage?.contextInfo?.participant || 
                 m.message?.extendedTextMessage?.contextInfo?.remoteJid;

    if (!quoted) {
      return sock.sendMessage(chatId, { text: "⚠️ يا بطل لازم تعمل رد (Reply) على الشخص اللي عايز تشخرله!" }, { quoted: m });
    }

    // المنشن
    const target = quoted;

    const message = `خخخخخخخخخخخخخخخخخخخخخخخخ @${target.split('@')[0]} \n\n✨ *بإشراف الملك skamoto*`;

    return sock.sendMessage(chatId, { 
      text: message, 
      mentions: [target] 
    }, { quoted: m });
  }
};
