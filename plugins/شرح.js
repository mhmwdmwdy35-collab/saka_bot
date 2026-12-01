const fs = require('fs');
const path = require('path');
const config = require('../config');
const { sendButtons } = require('../utils/buttons');

const P = config.prefix || '.';

// فيديو ساكاموتو (حطه في فولدر البوت باسم sakamoto.mp4)
const VIDEO_PATH = path.join(__dirname, '..', 'sakamoto.mp4');

// الأقسام: المفتاح هو اللي بيتكتب بعد الأمر (.شرح عامة)
const CATEGORIES = {
  'عامة':   '⚡ الأوامر العامة',
  'ادارة':  '🛡️ أوامر الإدارة',
  'ترفيه':  '🎮 الترفيه والألعاب',
  'خدمات':  '📦 الخدمات الأخرى'
};

function getCategoryKey(cmd) {
  if (['ban', 'kick', 'mute', 'promote', 'demote', 'طرد', 'حظر'].includes(cmd)) return 'ادارة';
  if (['لعبة', 'تحديث', 'تسلية', 'roll', 'العاب'].includes(cmd)) return 'ترفيه';
  if (['شرح', 'اوامر', 'help', 'menu'].includes(cmd)) return 'عامة';
  return 'خدمات';
}

function loadAllCommands() {
  const pluginsDir = path.join(__dirname);
  const files = fs.readdirSync(pluginsDir).filter(f => f.endsWith('.js'));
  const result = { 'عامة': [], 'ادارة': [], 'ترفيه': [], 'خدمات': [] };

  for (const file of files) {
    try {
      const fullPath = path.join(pluginsDir, file);
      delete require.cache[require.resolve(fullPath)];
      const plugin = require(fullPath);

      if (plugin.command && plugin.description) {
        const cmd = Array.isArray(plugin.command) ? plugin.command[0] : plugin.command;
        result[getCategoryKey(cmd)].push({ cmd, description: plugin.description });
      }
    } catch (e) {
      console.error(`خطأ في قراءة الملف ${file}:`, e.message);
    }
  }
  return result;
}

module.exports = {
  command: 'شرح',
  description: 'عرض أوامر البوت بقائمة أزرار تفاعلية',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    try {
      const all = loadAllCommands();
      const argList = msg.args || args || [];
      const choice = (argList[0] || '').trim();

      // ===== عرض قسم معيّن =====
      if (choice && CATEGORIES[choice]) {
        const list = all[choice];
        let text = `┏━━━━━━━━━━━━━━━━━━━━━┓\n     ${CATEGORIES[choice]}\n┗━━━━━━━━━━━━━━━━━━━━━┛\n\n`;

        if (list.length === 0) {
          text += 'لا توجد أوامر في هذا القسم حالياً.';
        } else {
          text += list.map(c =>
            `┌───────────────────\n│ 🔹 الأمر: ${P}${c.cmd}\n│ 📝 الشرح: ${c.description}\n└───────────────────`
          ).join('\n\n');
        }
        text += `\n\n🏛️ SAKAbot`;
        return await sock.sendMessage(jid, { text }, { quoted: msg });
      }

      // ===== القائمة الرئيسية بالأزرار =====
      const total = Object.values(all).reduce((n, l) => n + l.length, 0);
      const body =
        `🌟 *SAKAbot MENU* 🌟\n\n` +
        `❝ من الذي أزعجني من ثباتي ❞\n\n` +
        `✨ أهلاً بك يا قائد\n` +
        `📊 عدد الأوامر: ${total}\n\n` +
        `اضغط على الزرار تحت واختار القسم 👇`;

      const rows = Object.entries(CATEGORIES).map(([key, title]) => ({
        title,
        description: `${all[key].length} أمر`,
        id: `${P}شرح ${key}`
      }));

      try {
        await sendButtons(sock, jid, {
          video: VIDEO_PATH,
          body,
          footer: 'SAKAbot - الأقوى والأفضل دائماً',
          buttons: [
            {
              name: 'single_select',
              params: {
                title: 'اختر قسمك أيها الضعيف',
                sections: [{ title: 'الأقسام', rows }]
              }
            },
            {
              name: 'cta_url',
              params: {
                display_text: 'مملكة المطور',
                url: 'https://whatsapp.com/channel/0029VbEA0Mw72WTvrllrOv1R'
              }
            },
            {
              name: 'quick_reply',
              params: {
                display_text: 'تحدث إلى الصانع',
                id: `${P}المطور`
              }
            }
          ]
        }, msg);
      } catch (btnErr) {
        // لو الأزرار فشلت، ابعت قائمة نصية بدالها
        console.error('فشل إرسال الأزرار:', btnErr.message);
        const fallback = body.replace('اضغط على الزرار تحت واختار القسم 👇', '') +
          Object.entries(CATEGORIES).map(([k, t]) => `${t} ← ${P}شرح ${k}`).join('\n');
        await sock.sendMessage(jid, { text: fallback }, { quoted: msg });
      }
    } catch (err) {
      console.error('خطأ في تنفيذ أمر الشرح:', err);
      await sock.sendMessage(jid, { text: '❌ حصل خطأ أثناء جلب الأوامر.' }, { quoted: msg });
    }
  }
};