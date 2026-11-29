const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

module.exports = {
  command: 'اغنيه',
  description: 'تحميل أغنية من يوتيوب كـ mp3 بسرعة مع رياكت',
  async execute(sock, msg, args) {
    try {
      const getText = (m) => {
        if (!m?.message) return '';
        const msgObj = m.message;
        return (
          msgObj.conversation ||
          msgObj.extendedTextMessage?.text ||
          msgObj.imageMessage?.caption ||
          msgObj.videoMessage?.caption ||
          msgObj.documentMessage?.caption ||
          ''
        );
      };

      const fullText = getText(msg).trim();
      if (!fullText) {
        return await sock.sendMessage(msg.key.remoteJid, { text: '❌ اكتب: *.اغنيه اسم الاغنيه*' }, { quoted: msg });
      }

      const parts = fullText.split(/\s+/);
      if (parts[0] === 'اغنيه') parts.shift();
      const query = parts.join(' ').trim();
      if (!query) {
        return await sock.sendMessage(msg.key.remoteJid, { text: '❌ اكتب: *.اغنيه اسم الاغنيه*' }, { quoted: msg });
      }

      // رياكت مبدئي
      await sock.sendMessage(msg.key.remoteJid, { react: { text: '🎵', key: msg.key } });

      // فولدر مؤقت
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'song-'));
      const output = path.join(tempDir, '%(title)s.%(ext)s');
      const target = /^https?:\/\//i.test(query) ? query : `ytsearch1:${query}`;

      // نبدأ التحميل
      const ytdlp = spawn('yt-dlp', [
        '-x',
        '--audio-format', 'mp3',
        '--no-playlist',
        '--quiet',
        '--progress',
        '--output', output,
        target
      ]);

      let progressReact = ['⏳', '🔄', '🎶', '🎧'];
      let index = 0;
      const interval = setInterval(() => {
        sock.sendMessage(msg.key.remoteJid, { react: { text: progressReact[index++ % progressReact.length], key: msg.key } });
      }, 2500);

      await new Promise((resolve, reject) => {
        ytdlp.on('close', (code) => {
          clearInterval(interval);
          if (code !== 0) return reject(new Error('فشل التحميل'));
          resolve();
        });
      });

      const files = fs.readdirSync(tempDir).filter(f => f.endsWith('.mp3'));
      if (!files.length) throw new Error('مافيش mp3 اتحمّل');

      const mp3Path = path.join(tempDir, files[0]);
      const buffer = fs.readFileSync(mp3Path);

      // رياكت قبل الإرسال
      await sock.sendMessage(msg.key.remoteJid, { react: { text: '✅', key: msg.key } });

      await sock.sendMessage(msg.key.remoteJid, {
        audio: buffer,
        mimetype: 'audio/mpeg',
        fileName: files[0]
      }, { quoted: msg });

      // تنظيف الملفات
      fs.rmSync(tempDir, { recursive: true, force: true });
      await sock.sendMessage(msg.key.remoteJid, { react: { text: '💨', key: msg.key } });

    } catch (err) {
      console.error('اغنيه.js error:', err);
      await sock.sendMessage(msg.key.remoteJid, {
        text: `❌ حصل خطأ: ${err.message || err}`
      }, { quoted: msg });
      await sock.sendMessage(msg.key.remoteJid, { react: { text: '⚠️', key: msg.key } });
    }
  }
};