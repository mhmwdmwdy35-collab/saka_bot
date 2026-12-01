const { generateWAMessageFromContent, proto } = require('@whiskeysockets/baileys');

async function sendButtons(sock, jid, { body, footer, buttons }, quoted) {
    const msg = generateWAMessageFromContent(jid, {
        viewOnceMessage: {
            message: {
                messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
                interactiveMessage: proto.Message.InteractiveMessage.create({
                    body: proto.Message.InteractiveMessage.Body.create({ text: body }),
                    footer: proto.Message.InteractiveMessage.Footer.create({ text: footer || '' }),
                    nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
                        buttons: buttons.map(b => ({
                            name: b.name,
                            buttonParamsJson: JSON.stringify(b.params)
                        }))
                    })
                })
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
}

module.exports = { sendButtons };