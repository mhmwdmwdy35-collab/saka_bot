const fs = require('fs');

module.exports = {
  command: "كشف",
  async execute(sock, m) {
    const chatId = m.key.remoteJid;
    const filePath = './chatLogs.json';
    
    // التأكد من وجود الملف
    if (!fs.existsSync(filePath)) {
        return sock.sendMessage(chatId, { text: "⚠️ *لا توجد سجلات بعد، ابدأ المحادثة أولاً.*" }, { quoted: m });
    }

    const data = JSON.parse(fs.readFileSync(filePath));
    const logs = data[chatId] || [];

    // تحديد الشخص الذي ترد عليه
    const quoted = m.message?.extendedTextMessage?.contextInfo;
    const target = quoted?.participant || quoted?.remoteJid;

    if (!target) {
        return sock.sendMessage(chatId, { text: "💡 *استخدم الأمر بالرد (Reply) على رسالة الشخص.*" }, { quoted: m });
    }

    const userLogs = logs.filter(msg => msg.sender === target);

    if (userLogs.length === 0) {
        return sock.sendMessage(chatId, { text: "❌ *لم يتم العثور على رسائل لهذا الشخص في سجل الجروب.*" }, { quoted: m });
    }

    // تجهيز الرد
    let response = `🕵️‍♂️ *سجل رسائل العضو (آخر 10):*\n\n`;
    userLogs.slice(-10).forEach((msg, index) => {
        response += `${index + 1}- ${msg.text}\n`;
    });

    return sock.sendMessage(chatId, { text: response + "\n『 𝐒𝐊𝐀𝐌𝐎𝐓𝐎 𝐁𝐎𝐓 』" }, { quoted: m });
  }
};
