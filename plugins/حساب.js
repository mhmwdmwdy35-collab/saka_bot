const mathGames = {};
const userXP = {}; 

module.exports = {
  command: "حساب",
  async execute(sock, m) {
    const chatId = m.key.remoteJid;
    const sender = m.key.participant || m.key.remoteJid;
    const text = (m.message?.conversation || m.message?.extendedTextMessage?.text || "").trim();

    // 1. أمر الإنهاء
    if (text.toLowerCase() === "حساب انهاء") {
      delete mathGames[chatId];
      return sock.sendMessage(chatId, { text: "🛑 *تم إنهاء اللعبة بنجاح.*" }, { quoted: m });
    }

    // 2. أمر التخطي (التالي)
    if (text.toLowerCase() === "حساب التالي") {
      return sendNewQuestion(sock, chatId, m);
    }

    // 3. التحقق من الإجابة (مباشر وبدون تعقيد)
    if (mathGames[chatId]) {
      const userAnswer = text;
      const correctAnswer = mathGames[chatId].answer.toString();
      
      if (userAnswer === correctAnswer) {
        userXP[sender] = (userXP[sender] || 0) + 10;
        delete mathGames[chatId]; 
        return sock.sendMessage(chatId, { 
            text: `🏆 *إجابة صحيحة!* \n💰 *رصيد XP الخاص بك: ${userXP[sender]}*\n\n✨ *تستحق التهنيات من الملك skamoto*` 
        }, { quoted: m });
      }
    }

    // 4. بدء سؤال جديد (يشتغل لما تكتب .حساب)
    if (text.toLowerCase() === ".حساب") {
        return sendNewQuestion(sock, chatId, m);
    }
  }
};

function sendNewQuestion(sock, chatId, m) {
  const num1 = Math.floor(Math.random() * 50) + 5;
  const num2 = Math.floor(Math.random() * 10) + 2;
  const ops = ['+', '-', '*', '/'];
  const op = ops[Math.floor(Math.random() * ops.length)];
  
  let answer;
  if (op === '+') answer = num1 + num2;
  else if (op === '-') answer = num1 - num2;
  else if (op === '*') answer = num1 * num2;
  else if (op === '/') answer = Math.floor(num1 / num2);
  
  mathGames[chatId] = { answer: answer };
  
  return sock.sendMessage(chatId, { 
    text: `🧮 *تحدي الحساب السريع!* \n\nسؤال: ${num1} ${op} ${num2} ؟ \n\nاكتب الرقم مباشرة في الشات للإجابة!` 
  }, { quoted: m });
}
