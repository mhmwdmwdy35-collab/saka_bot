const fs = require('fs');
const { generateWAMessageFromContent, prepareWAMessageMedia, proto } = require('@whiskeysockets/baileys');

async function sendButtons(sock, jid, { body, footer, buttons, image, video, mentions }, quoted) {
    let header = null;
    try {
        if (video && (Buffer.isBuffer(video) || fs.existsSync(video))) {
            const buffer = Buffer.isBuffer(video) ? video : fs.readFileSync(video);
            const media = await prepareWAMessageMedia(
                { video: buffer, gifPlayback: true },
                { upload: sock.waUploadToServer }
            );
            header = proto.Message.InteractiveMessage.Header.create({
                title: '',
                hasMediaAttachment: true,
                videoMessage: media.videoMessage
            });
        } else if (image && (Buffer.isBuffer(image) || fs.existsSync(image))) {
            const buffer = Buffer.isBuffer(image) ? image : fs.readFileSync(image);
            const media = await prepareWAMessageMedia({ image: buffer }, { upload: sock.waUploadToServer });
            header = proto.Message.InteractiveMessage.Header.create({
                title: '',
                hasMediaAttachment: true,
                imageMessage: media.imageMessage
            });
        }
    } catch (e) {
        console.error('[buttons] فشل تجهيز الميديا:', e.message);
    }

    const interactive = {
        body: proto.Message.InteractiveMessage.Body.create({ text: body }),
        footer: proto.Message.InteractiveMessage.Footer.create({ text: footer || '' }),
        nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
            buttons: buttons.map(b => ({
                name: b.name,
                buttonParamsJson: JSON.stringify(b.params)
            }))
        })
    };
    if (header) interactive.header = header;
    if (mentions && mentions.length) interactive.contextInfo = { mentionedJid: mentions };

    const msg = generateWAMessageFromContent(jid, {
        viewOnceMessage: {
            message: {
                messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
                interactiveMessage: proto.Message.InteractiveMessage.create(interactive)
            }
        }
    }, { quoted, userJid: sock.user.id });

    await sock.relayMessage(jid, msg.message, {
        messageId: msg.key.id,
        additionalNodes: [{
            tag: 'biz', attrs: {},
            content: [{
                tag: 'interactive',
                attrs: { type: 'native_flow', v: '1' },
                content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }]
            }]
        }]
    });

    return msg;
}

module.exports = { sendButtons };