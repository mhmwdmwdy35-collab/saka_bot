const { downloadContentFromMessage, jidDecode } = require('@whiskeysockets/baileys');
const { eliteNumbers } = require('../haykala/elite.js');

const decode = jid => {
    if (!jid) return '';
    try {
        if (jid.includes(':')) jid = jid.split(':')[0] + '@s.whatsapp.net';
        return (jidDecode(jid)?.user || jid.split('@')[0]) + '@s.whatsapp.net';
    } catch (e) {
        return jid;
    }
};

async function downloadMediaBuffer(mediaObj, mediaType) {
    try {
        const stream = await downloadContentFromMessage(mediaObj, mediaType);
        let buffer = Buffer.from([]);
        for await (const chunk of stream) {
            buffer = Buffer.concat([buffer, chunk]);
        }
        return buffer.length > 0 ? buffer : null;
    } catch (err) {
        return null;
    }
}

module.exports = {
    command: 'تعرية',
    description: 'كشف واسترجاع صور وفيديوهات العرض لمرة واحدة بالرد عليها (خاص ومجموعات)',
    category: 'tools',
    async execute(sock, msg, args) {
        try {
            const remoteJid = msg.key.remoteJid;

            // تحديد المرسل سواء في الخاص أو الجروب
            const senderJid = remoteJid.endsWith('@g.us') ? (msg.key.participant || remoteJid) : remoteJid;
            const sender = decode(senderJid);
            const senderLid = sender.split('@')[0];

            // التحقق من الصلاحيات (النخبة أو البوت نفسه)
            if (!eliteNumbers.includes(senderLid) && !msg.key.fromMe) {
                return await sock.sendMessage(remoteJid, { text: '⛔ *عذراً، هذا الأمر مخصص لطاقم المشرفين والنخبة فقط!*' }, { quoted: msg });
            }

            const context = msg.message?.extendedTextMessage?.contextInfo;
            const quotedMessage = context?.quotedMessage;

            if (!quotedMessage) {
                let helpText = `╔══════════════════════╗\n`;
                helpText += `   👁️ **نظام رادار التعرية** 👁\n`;
                helpText += `╚══════════════════════╝\n\n`;
                helpText += `⚠️ *قم بعمل **Reply** (رد) على رسالة العرض لمرة واحدة واكتب \`.تعرية\` لكشفها فوراً!*`;
                return await sock.sendMessage(remoteJid, { text: helpText }, { quoted: msg });
            }

            let innerMsg = quotedMessage;
            ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'documentWithCaptionMessage'].forEach(wrapper => {
                if (innerMsg?.[wrapper]?.message) innerMsg = innerMsg[wrapper].message;
            });

            let mediaType = null;
            let mediaObj = null;
            let caption = '';

            if (innerMsg.imageMessage) {
                mediaType = 'image';
                mediaObj = innerMsg.imageMessage;
                caption = innerMsg.imageMessage.caption || '';
            } else if (innerMsg.videoMessage) {
                mediaType = 'video';
                mediaObj = innerMsg.videoMessage;
                caption = innerMsg.videoMessage.caption || '';
            }

            if (!mediaType || !mediaObj) {
                return await sock.sendMessage(remoteJid, { text: '⚠️ *الرسالة التي قمت بالرد عليها ليست صورة أو فيديو عرض لمرة واحدة!*' }, { quoted: msg });
            }

            const buffer = await downloadMediaBuffer(mediaObj, mediaType);
            if (!buffer || buffer.length === 0) {
                return await sock.sendMessage(remoteJid, { text: '❌ *فشل سحب وفك تشفير ملف الميديا!*' }, { quoted: msg });
            }

            if (mediaType === 'image') {
                await sock.sendMessage(remoteJid, { image: buffer, caption: `🎯 *تم كشف صورة العرض بنجاح*\n💬 ${caption}` }, { quoted: msg });
            } else if (mediaType === 'video') {
                await sock.sendMessage(remoteJid, { video: buffer, caption: `🎯 *تم كشف فيديو العرض بنجاح*\n💬 ${caption}` }, { quoted: msg });
            }

        } catch (err) {
            console.error(err);
        }
    }
};
