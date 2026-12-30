const { eliteNumbers } = require('../haykala/elite.js');
const { jidDecode, getContentType } = require('@whiskeysockets/baileys');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// ⚙️ إعدادات سريعة
const SHOW_TEXT = false;       // false = يبان صندوق الاقتباس بس من غير أي كلام من البوت
const DELETE_COMMAND = true;   // يمسح رسالة الأمر بعد ما يبعت المزيف
const DELETE_DELAY = 400;      // مدة الانتظار قبل المسح (ms)
const MAX_LEN = 4000;          // أقصى طول للنص
const BLANK = '\u200B';        // حرف خفي عشان الفقاعة تطلع فاضية

const decode = jid => (jidDecode(jid)?.user || String(jid).split('@')[0]) + '@s.whatsapp.net';
const numOf = jid => decode(jid).split('@')[0];
const isJid = j => typeof j === 'string' && j.includes('@');

module.exports = {
    command: 'مزيف',
    description: 'يبعت رسالة تبان إن حد تاني هو اللي كاتبها',
    usage: '.مزيف <النص> — بالرد على رسالة حد، أو بمنشن، أو بكتابة رقمه',
    category: 'zarf',

    async execute(sock, msg) {
        const groupJid = msg.key.remoteJid;
        const sender = decode(msg.key.participant || groupJid);
        const reply = (text, extra = {}) => sock.sendMessage(groupJid, { text, ...extra }, { quoted: msg }).catch(() => {});

        try {
            // 🔹 مجموعات بس
            if (!groupJid.endsWith('@g.us'))
                return await reply('❗ هذا الأمر يعمل فقط داخل المجموعات.');

            // 🔹 النخبة بس
            if (!eliteNumbers.includes(numOf(sender)))
                return await reply('❗ لا تملك صلاحية استخدام هذا الأمر.');

            const content = msg.message || {};
            const type = getContentType(content);
            const inner = type ? (content[type] || {}) : {};
            const ctx = inner.contextInfo || content.extendedTextMessage?.contextInfo || {};
            const mentioned = Array.isArray(ctx.mentionedJid) ? ctx.mentionedJid.filter(isJid) : [];

            // 🔹 النص الخام بأي شكل رسالة
            const rawText = String(
                inner.text || inner.caption || content.conversation || ''
            ).trim();

            if (!rawText && !mentioned.length)
                return await reply('❗ اكتب النص بعد الأمر.\n\nمثال: `.مزيف أنا اللي كتبت الرسالة دي`');

            // 🔹 نشيل اسم الأمر من أول النص
            let fakeText = rawText.replace(/^\S+\s*/, '');

            // 🔹 نشيل المنشنات من النص
            for (const j of mentioned) fakeText = fakeText.split('@' + numOf(j)).join('');
            fakeText = fakeText.replace(/@\d{5,}/g, '').replace(/\s{2,}/g, ' ').trim();

            // 🔹 تحديد الشخص: منشن ← رد ← رقم مكتوب
            let target = mentioned[0] || (isJid(ctx.participant) ? ctx.participant : null);

            if (!target) {
                const byNumber = fakeText.match(/^\+?(\d{8,15})\s+([\s\S]+)$/);
                if (byNumber) {
                    target = byNumber[1] + '@s.whatsapp.net';
                    fakeText = byNumber[2].trim();
                }
            }

            if (!target)
                return await reply('❗ اعمل رد على رسالة الشخص، أو منشنّه، أو اكتب رقمه الأول.\n\nمثال: `.مزيف @الشخص أنا اللي كتبت الرسالة دي`');

            if (!fakeText)
                return await reply('❗ اكتب النص اللي عايزه يبان من الشخص.');

            if (fakeText.length > MAX_LEN)
                return await reply(`❗ النص طويل أوي، خليه أقل من ${MAX_LEN} حرف.`);

            // 🔹 متعملش مزيف على البوت نفسه
            const botNumber = numOf(sock.user.id);
            if (numOf(target) === botNumber)
                return await reply('❗ مش هينفع تعمل مزيف على البوت.');

            // 🔹 لازم الشخص يكون في الجروب
            const meta = await sock.groupMetadata(groupJid);
            const member = meta.participants.find(p => numOf(p.id) === numOf(target));

            if (!member)
                return await reply('❗ الشخص ده مش موجود في الجروب.');

            // 🔹 نبعت المزيف: صندوق الاقتباس بياخد اسم وصورة الشخص
            await sock.sendMessage(groupJid, {
                text: SHOW_TEXT ? fakeText : BLANK,
                contextInfo: {
                    mentionedJid: [target],
                    participant: target,
                    remoteJid: groupJid,
                    stanzaId: 'SAKA_' + Date.now(),
                    quotedMessage: { conversation: fakeText }
                }
            });

            // 🔹 نشيل رسالة الأمر
            if (DELETE_COMMAND) {
                await sleep(DELETE_DELAY);
                await sock.sendMessage(groupJid, { delete: msg.key }).catch(() => {});
            }

            console.log(`🕸 مزيف: ${numOf(sender)} → ${numOf(target)} (${fakeText.length} حرف)`);

        } catch (error) {
            console.error('❌ خطأ في أمر مزيف:', error);
            await sock.sendMessage(groupJid, {
                text: `❌ حدث خطأ أثناء تنفيذ الأمر:\n\n${error.message || error.toString()}`
            }, { quoted: msg }).catch(() => {});
        }
    }
};
