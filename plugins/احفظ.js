const fs = require('fs').promises;
const fsSync = require('fs');
const path = require('path');
const { isElite } = require('../haykala/elite');

module.exports = {
  command: 'احفظ',
  description: '💾 حفظ كود من رسالة متردود عليها كملف جديد في مجلد الإضافات.',
  category: 'ادارة',

  async execute(sock, msg) {
    const sender = msg.key.participant || msg.key.remoteJid;
    const remoteJid = msg.key.remoteJid;

    if (!(await isElite(sender))) {
      return sock.sendMessage(remoteJid, {
        text: '❌ هذا الأمر مخصص للنخبة فقط.'
      }, { quoted: msg });
    }

    const fullText = msg.message?.conversation || msg.message?.extendedTextMessage?.text || '';
    const inputText = fullText.replace(/^\.?احفظ\s*/i, '').trim();

    const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const newContent = quoted?.conversation || quoted?.extendedTextMessage?.text;

    if (!inputText || !newContent) {
      return sock.sendMessage(remoteJid, {
        text: '✍️ الصيغة: احفظ [اسم_الملف]\n⚠️ يجب الرد على رسالة تحتوي على الكود المراد حفظه.'
      }, { quoted: msg });
    }

    const fileName = inputText.endsWith('.js') ? inputText : `${inputText}.js`;
    const pluginsDir = path.resolve('./plugins');
    const targetPath = path.join(pluginsDir, fileName);

    if (fsSync.existsSync(targetPath)) {
      return sock.sendMessage(remoteJid, {
        text: `⚠️ فيه ملف بنفس الاسم "${fileName}" موجود بالفعل.\nامسحه الأول بـ .امسح ${inputText} لو عايز تستبدله.`
      }, { quoted: msg });
    }

    await fs.writeFile(targetPath, newContent, 'utf8');

    return sock.sendMessage(remoteJid, {
      text: `✅ تم إنشاء الملف:\n\`\`\`plugins/${fileName}\`\`\`\n🔁 ممكن تحتاج تعيد تشغيل البوت عشان الأمر الجديد يشتغل.`
    }, { quoted: msg });
  }
};