const fs = require('fs');
const path = require('path');
const { isElite } = require('../haykala/elite');

const WARNINGS_FILE = path.join(__dirname, '../data/warnings.json');

// ================== حقوق البوت ==================
const FOOTER = '\n\n> 🤖 *Skamoto Bot*';
const withCredit = (text) => `${text}${FOOTER}`;

function loadWarnings() {
  if (!fs.existsSync(WARNINGS_FILE)) {
    fs.writeFileSync(WARNINGS_FILE, JSON.stringify({}));
  }
  return JSON.parse(fs.readFileSync(WARNINGS_FILE));
}

function saveWarnings(data) {
  fs.writeFileSync(WARNINGS_FILE, JSON.stringify(data, null, 2));
}

module.exports = {
  command: 'انذار',
  category: 'group',
  description: 'يعطي إنذار لعضو في المجموعة مع سبب، ويتم طرده تلقائيًا بعد 3 إنذارات.',
  usage: '.انذار @العضو [السبب]',

  async execute(sock, msg) {
    const chatId = msg.key.remoteJid;
    if (!chatId.endsWith('@g.us')) {
      return sock.sendMessage(chatId, { text: withCredit('❌ هذا الأمر يعمل فقط في المجموعات.') }, { quoted: msg });
    }

    let groupMetadata;
    try {
      groupMetadata = await sock.groupMetadata(chatId);
    } catch {
      return sock.sendMessage(chatId, { text: withCredit('❌ لم أتمكن من جلب بيانات المجموعة.') }, { quoted: msg });
    }

    const sender = msg.key.participant || msg.participant || msg.key.remoteJid;
    const senderObj = groupMetadata.participants.find(p => p.id === sender);
    const isAdmin = senderObj && (senderObj.admin === 'admin' || senderObj.admin === 'superadmin');
    const isEliteUser = await isElite(sender);

    if (!isAdmin && !isEliteUser) {
      return sock.sendMessage(chatId, { text: withCredit('❌ هذا الأمر مخصص للمشرفين أو النخبة فقط.') }, { quoted: msg });
    }

    let target;
    const mentioned = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid;
    const contextParticipant = msg.message?.extendedTextMessage?.contextInfo?.participant;

    if (mentioned?.length > 0) target = mentioned[0];
    else if (contextParticipant) target = contextParticipant;
    else {
      return sock.sendMessage(chatId, { text: withCredit('❌ لازم ترد أو تمنشن العضو اللي عايز تديه إنذار 😠') }, { quoted: msg });
    }

    const targetObj = groupMetadata.participants.find(p => p.id === target);
    if (!targetObj) return sock.sendMessage(chatId, { text: withCredit('❌ العضو غير موجود في المجموعة.') }, { quoted: msg });
    if (targetObj.admin === 'admin' || targetObj.admin === 'superadmin')
      return sock.sendMessage(chatId, { text: withCredit('❌ لا يمكنك إعطاء إنذار للمشرفين أو المسؤولين.') }, { quoted: msg });

    let warnings = loadWarnings();
    if (!warnings[chatId]) warnings[chatId] = {};
    if (!warnings[chatId][target]) warnings[chatId][target] = { count: 0, reasons: [] };

    // استخراج السبب سواء رد أو منشن
    let fullText = msg.message?.extendedTextMessage?.text || '';
    let reason;

    if (mentioned?.length > 0) {
      // لو منشن
      reason = fullText.split(' ').slice(2).join(' ').trim();
    } else {
      // لو ريبلاي
      reason = fullText.split(' ').slice(1).join(' ').trim();
    }

    if (!reason) reason = 'بدون سبب';

    warnings[chatId][target].count++;
    warnings[chatId][target].reasons.push(reason);
    saveWarnings(warnings);

    const count = warnings[chatId][target].count;

    await sock.sendMessage(chatId, {
      text: withCredit(`⚠️ تم إعطاء @${target.split('@')[0]} إنذارًا!\n📌 *السبب:* ${reason}\n⚠️ *عدد الإنذارات:* ${count} / 3`),
      mentions: [target]
    }, { quoted: msg });

    if (count >= 3) {
      await sock.sendMessage(chatId, {
        text: withCredit(`🚫 تم طرد @${target.split('@')[0]} بعد حصوله على 3 إنذارات.`),
        mentions: [target]
      }, { quoted: msg });

      try {
        await sock.groupParticipantsUpdate(chatId, [target], 'remove');
        warnings[chatId][target] = { count: 0, reasons: [] };
        saveWarnings(warnings);
      } catch (err) {
        await sock.sendMessage(chatId, { text: withCredit(`❌ فشل طرد العضو: ${err.message}`) }, { quoted: msg });
      }
    }
  }
};