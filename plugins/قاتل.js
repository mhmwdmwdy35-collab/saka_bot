module.exports = {
  command: "قاتل",
  async execute(sock, m) {
    const chatId = m.key.remoteJid;
    const text = (m.message?.conversation || m.message?.extendedTextMessage?.text || "").toLowerCase();
    
    global.killerGame = global.killerGame || {};
    if (!global.killerGame[chatId]) global.killerGame[chatId] = { players: [], roles: {}, stage: 'lobby', votes: {} };
    const g = global.killerGame[chatId];

    // 1. انضمام
    if (text.includes("انضمام")) {
      const sender = m.key.participant || m.key.remoteJid;
      if (!g.players.includes(sender)) {
        g.players.push(sender);
        return sock.sendMessage(chatId, { text: `✅ *تم الانضمام! (${g.players.length} لاعبين)*` });
      }
      return sock.sendMessage(chatId, { text: "⚠️ أنت منضم بالفعل." });
    }

    // 2. بدء اللعبة
    if (text.includes("ابدا")) {
      if (g.players.length < 4) return sock.sendMessage(chatId, { text: "❌ لازم 4 لاعبين على الأقل!" });
      g.stage = 'playing';
      const roles = ["🔪 القاتل", "🛡️ الشرطي", "💉 الطبيب", "👤 مواطن"];
      g.players.forEach((p, i) => {
        g.roles[p] = roles[i % roles.length];
        sock.sendMessage(p, { text: `🎭 *دورك:* ${g.roles[p]} \n✨ *من الملك skamoto*` }).catch(() => {});
      });
      return sock.sendMessage(chatId, { text: "🕵️‍♂️ *بدأت اللعبة! تم توزيع الأدوار في الخاص. البوت هيدير النقاش الآن...*" });
    }

    // 3. مدير النقاش (المطور)
    if (text.includes("نقاش")) {
      const suspects = g.players.map(p => p.split('@')[0]);
      const victim = suspects[Math.floor(Math.random() * suspects.length)];
      const clues = [
        "وجدنا آثار دماء قرب مخزن الأسلحة.. مين كان هناك؟",
        "سمعنا صوت غريب في القبو.. مين اللي كان بيتحرك في الظلام؟",
        "لقينا أداة الجريمة في جيب واحد منكم.. مين يا ترى؟",
        "فيه واحد فيكم بيحاول يغير أقواله كل دقيقة.. شككوا فيه!"
      ];
      const clue = clues[Math.floor(Math.random() * clues.length)];
      
      return sock.sendMessage(chatId, { 
        text: `🗣️ *النقاش بدأ!* \n\n${clue} \nالمشتبه به الحالي: *${victim}* \n\nاتناقشوا بسرعة، القاتل بيننا! 🕵️‍♂️ \n🗳️ *صوتوا بـ: .قاتل صوت [الاسم]* \n『𝐒𝐊𝐀𝐌𝐎𝐓𝐎 𝐁𝐎𝐓』` 
      });
    }

    // 4. التصويت
    if (text.includes("صوت")) {
      const target = text.split("صوت")[1]?.trim();
      if (!target) return sock.sendMessage(chatId, { text: "⚠️ حدد اسم الشخص اللي بتصوت ضده." });
      g.votes[m.key.participant || m.key.remoteJid] = target;
      return sock.sendMessage(chatId, { text: `✅ *تم تسجيل صوتك ضد ${target}*` });
    }

    // 5. النتائج والإنهاء
    if (text.includes("نتائج")) {
      let result = "📊 *نتائج التصويت:* \n";
      for (let voter in g.votes) result += `• ${voter.split('@')[0]} صوت ضد ${g.votes[voter]} \n`;
      return sock.sendMessage(chatId, { text: result + "\n⚖️ *مين اللي طلع القاتل؟ استعدوا للمواجهة!* \n✨ *تستحق التهنيات من الملك skamoto*" });
    }

    // القائمة
    await sock.sendMessage(chatId, { text: "🔪 *نظام القاتل المتطور (SKAMOTO BOT)*\n\n- .قاتل انضمام\n- .قاتل ابدا\n- .قاتل نقاش\n- .قاتل صوت [الاسم]\n- .قاتل نتائج\n- .قاتل انهاء" });
  }
};
