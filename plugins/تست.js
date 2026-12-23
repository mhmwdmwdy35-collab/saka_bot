const fs = require('fs');
const path = require('path');
const { generateWAMessageFromContent, prepareWAMessageMedia, proto } = require('@whiskeysockets/baileys');
const config = require('../config');

// ================== حقوق البوت ==================
const FOOTER = '\n\n> 🤖 *Skamoto Bot*';
const withCredit = (text) => `${text}${FOOTER}`;

// صورة ساكاموتو: حطها في فولدر البوت (جنب index.js) بأي اسم من دول
const IMAGE_NAMES = ['sakamoto.jpg', 'sakamoto.jpeg', 'sakamoto.png'];

function findImage() {
    for (const name of IMAGE_NAMES) {
        const p = path.join(__dirname, '..', name);
        if (fs.existsSync(p)) return p;
    }
    return null;
}

// الفيديو الدائري: حطه في فولدر البوت (جنب index.js) بأي اسم من دول
const VIDEO_NAMES = ['sakamoto-test.mp4', 'test.mp4'];

function findVideo() {
    for (const name of VIDEO_NAMES) {
        const p = path.join(__dirname, '..', name);
        if (fs.existsSync(p)) return p;
    }
    return null;
}

// النص الطويل (غيّر فيه براحتك)
const BODY =
`⛩️═══════════════════════⛩️
🕸  𝑺𝑨𝑲𝑨𝑴𝑶𝑻𝑶  🕸
⛩️═══════════════════════⛩️

❖ ٱلِاسـمُ ⟵ سَاكَامُوتُو
❖ ٱللَّقَبُ ⟵ ظِلُّ ٱلْأَسَاطِيرِ 🕸
❖ ٱلرُّتْبَةُ ⟵ ٱلصَّامِتُ ٱلَّذِي لَا يُهْزَمُ 🗡
❖ ٱلْقُوَّةُ ⟵ لَا تُقَاسُ بِمِقْيَاسٍ ⚡

⛩️═══════════════════════⛩️

❝ هَلْ تَجْرُؤُ عَلَى ٱسْتِدْعَاءِ سَاكَا؟ ❞
❝ وَٱفْتَكِرْ أَنْتَ مَعَ مَنْ تَتَعَامَلُ.. ❞

⛩️═══════════════════════⛩️

❝ ٱصْمُتْ.. وَٱحْنِ رَأْسَكَ ❞
❝ فَٱلظِّلُّ لَا يَنْسَى مَنْ نَادَاهُ ❞

⛩️═══════════════════════⛩️

🕸 حَارِسُ هَذَا ٱلْمَكَانِ بِلَا ضَجِيجٍ
⚔ وَضَرْبَتُهُ لَا تُخْطِئُ ٱلْهَدَفَ

⛩️═══════════════════════⛩️
🕸 𝑾𝑬𝑳𝑪𝑶𝑴𝑬 𝑻𝑶 𝑺𝑨𝑲𝑨𝑴𝑶𝑻𝑶'𝑺 𝑫𝑶𝑴𝑨𝑰𝑵 🕸`;

module.exports = {
    command: 'تست',
    description: 'اختبار البوت',
    usage: '.تست',
    category: 'tools',

    async execute(sock, msg) {
        const jid = msg.key.remoteJid;
        const sender = msg.key.participant || msg.key.remoteJid;
        const P = config.prefix || '.';
        const text = withCredit(BODY);

        // الاقتباس المزيّف (نفس اللي في كودك القديم)
        const contextInfo = {
            mentionedJid: [sender],
            stanzaId: 'NOVA_' + Date.now(),
            participant: '0@s.whatsapp.net',
            quotedMessage: { conversation: '🕸 𝑺𝑨𝑲𝑨𝑴𝑶𝑻𝑶 🕸︎.' }
        };

        const imagePath = findImage();
        const videoPath = findVideo();

        try {
            // رأس الرسالة: الصورة (لو موجودة)
            let header = null;
            if (imagePath) {
                const media = await prepareWAMessageMedia(
                    { image: fs.readFileSync(imagePath) },
                    { upload: sock.waUploadToServer }
                );
                header = proto.Message.InteractiveMessage.Header.create({
                    title: '',
                    hasMediaAttachment: true,
                    imageMessage: media.imageMessage
                });
            }

            const interactive = {
                body: proto.Message.InteractiveMessage.Body.create({ text }),
                footer: proto.Message.InteractiveMessage.Footer.create({ text: '𝑺𝑨𝑲𝑨𝑴𝑶𝑻𝑶' }),
                nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
                    buttons: [{
                        name: 'quick_reply',
                        buttonParamsJson: JSON.stringify({ display_text: 'الشرح', id: `${P}شرح` })
                    }]
                }),
                contextInfo
            };
            if (header) interactive.header = header;

            const message = generateWAMessageFromContent(jid, {
                viewOnceMessage: {
                    message: {
                        messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
                        interactiveMessage: proto.Message.InteractiveMessage.create(interactive)
                    }
                }
            }, { userJid: sock.user?.id });

            await sock.relayMessage(jid, message.message, {
                messageId: message.key.id,
                additionalNodes: [{
                    tag: 'biz', attrs: {},
                    content: [{
                        tag: 'interactive',
                        attrs: { type: 'native_flow', v: '1' },
                        content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }]
                    }]
                }]
            });
        } catch (error) {
            console.error('❌ Error executing test:', error);
            // بديل: صورة ثم النص، من غير أزرار
            try {
                if (imagePath) {
                    await sock.sendMessage(jid, { image: fs.readFileSync(imagePath) }, { quoted: msg });
                }
                await sock.sendMessage(jid, { text }, { quoted: msg });
            } catch (e2) {
                await sock.sendMessage(jid, { text: '❌ حدث خطأ أثناء تنفيذ الأمر.' }, { quoted: msg });
            }
        }

        // الفيديو الدائري بيتبعت بعد الأمر، لو موجود
        if (videoPath) {
            try {
                await sock.sendMessage(jid, {
                    video: fs.readFileSync(videoPath),
                    mimetype: 'video/mp4',
                    ptv: true
                }, { quoted: msg });
            } catch (e) {
                console.error('❌ فيديو التست:', e.message);
            }
        }
    }
};