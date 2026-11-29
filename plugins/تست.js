const { generateWAMessageFromContent } = require('@whiskeysockets/baileys');

// ================== حقوق البوت ==================
const FOOTER = '\n\n> 🤖 *Skamoto Bot*';
const withCredit = (text) => `${text}${FOOTER}`;

module.exports = {
    command: 'تست',
    description: 'اختبار البوت',
    usage: '.test',
    category: 'tools',

    async execute(sock, msg) {
        const jid = msg.key.remoteJid;
        const sender = msg.key.participant || msg.key.remoteJid;

        const sendNova = async (text) => {
            const contextInfo = {
                mentionedJid: [sender],
                stanzaId: "NOVA_" + Date.now(),
                participant: "0@s.whatsapp.net",
                quotedMessage: { conversation: "🕸 𝑺𝑨𝑲𝑨𝑴𝑶𝑻𝑶 🕸︎." }
            };

            const message = generateWAMessageFromContent(
                jid,
                { extendedTextMessage: { text: withCredit(text), contextInfo } },
                { userJid: sock.user?.id }
            );

            await sock.relayMessage(jid, message.message, {
                messageId: message.key.id
            });
        };

        try {
            await sendNova('𝑺𝑨𝑲𝑨𝑴𝑶𝑻𝑶 𝑰𝑺 𝑯𝑬𝑹𝑬 🫦︎');
        } catch (error) {
            console.error('❌ Error executing test:', error);
            await sendNova('❌ حدث خطأ أثناء تنفيذ الأمر.');
        }
    }
};