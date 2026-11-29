const fs = require('fs');
const path = require('path');

module.exports = {
  command: 'شرح',
  description: 'عرض جميع أوامر البوت بأسلوب فخم وواسع وخالي من الزحمة',
  async execute(sock, msg, args) {
    try {
      const pluginsDir = path.join(__dirname);
      const files = fs.readdirSync(pluginsDir).filter(file => file.endsWith('.js'));

      // أقسام البوت الموزعة برحتها
      const categories = {
        '⚡ الأوامر العامة': [],
        '🛡️ أوامر الإدارة': [],
        '🎮 الترفيه والألعاب': [],
        '📦 الخدمات الأخرى': []
      };

      for (const file of files) {
        try {
          const fullPath = path.join(pluginsDir, file);
          delete require.cache[require.resolve(fullPath)];
          
          const plugin = require(fullPath);

          if (plugin.command && plugin.description) {
            const cmds = Array.isArray(plugin.command) ? plugin.command[0] : plugin.command;
            
            // تصميم كل أمر لوحده في مساحة واسعة مع توقيع SAKAbot
            const textFormatted = 
              `┌───────────────────\n` +
              `│ 🔹 الأمر: .${cmds}\n` +
              `│ 📝 الشرح: ${plugin.description}\n` +
              `│ 🏛️ SAKAbot\n` +
              `└───────────────────`;

            if (['ban', 'kick', 'mute', 'promote', 'demote', 'طرد', 'حظر'].includes(cmds)) {
              categories['🛡️ أوامر الإدارة'].push(textFormatted);
            } else if (['لعبة', 'تحديث', 'تسلية', 'roll', 'العاب'].includes(cmds)) {
              categories['🎮 الترفيه والألعاب'].push(textFormatted);
            } else if (['شرح', 'اوامر', 'help', 'menu'].includes(cmds)) {
              categories['⚡ الأوامر العامة'].push(textFormatted);
            } else {
              categories['📦 الخدمات الأخرى'].push(textFormatted);
            }
          }
        } catch (e) {
          console.error(`خطأ في قراءة الملف ${file}:`, e.message);
        }
      }

      // بناء الهيدر الخاص بالقائمة
      let helpText = '╔═════════════════════════╗\n';
      helpText += '║     🌟 SAKAbot MENU 🌟     ║\n';
      helpText += '╚═════════════════════════╝\n\n';
      
      helpText += `✨ أهلاً بك يا قائد، إليك قائمة الأوامر المتاحة برؤية منظمة:\n\n`;

      // عرض الأقسام بمسافات مريحة وواسعة جداً
      for (const [category, cmdsList] of Object.entries(categories)) {
        if (cmdsList.length > 0) {
          helpText += `┏━━━━━━━━━━━━━━━━━━━━━┓\n`;
          helpText += `     ${category}\n`;
          helpText += `┗━━━━━━━━━━━━━━━━━━━━━┛\n\n`;
          
          // فاصل واسع بين كل أمر والتاني عشان ميبقاش فيه أي تكدس
          helpText += cmdsList.join('\n\n─────────────────────\n\n') + '\n\n';
        }
      }

      helpText += '━━━━━━━━━━━━━━━━━━━━━━━━━\n';
      helpText += '💡 *ملاحظة:* اكتب النقطة (.) قبل أي أمر لتنفيذه.\n';
      helpText += '🚀 *SAKAbot - الأقوى والأفضل دائماً*';

      await sock.sendMessage(msg.key.remoteJid, { text: helpText }, { quoted: msg });
    } catch (err) {
      console.error('خطأ في تنفيذ أمر الشرح:', err);
      await sock.sendMessage(msg.key.remoteJid, { text: '❌ حصل خطأ أثناء جلب الأوامر.' }, { quoted: msg });
    }
  }
};
