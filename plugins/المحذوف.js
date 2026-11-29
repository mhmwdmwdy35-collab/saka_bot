const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { downloadContentFromMessage, jidDecode } = require('@whiskeysockets/baileys');
const { eliteNumbers } = require('../haykala/elite.js');

const dataDir = path.join(__dirname, '..', 'data');
const mediaCacheDir = path.join(dataDir, 'media_cache');
const deletedFile = path.join(dataDir, 'deletedMessages.json');
const liveCacheFile = path.join(dataDir, 'liveCache.json');

try {
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    if (!fs.existsSync(mediaCacheDir)) fs.mkdirSync(mediaCacheDir, { recursive: true });
    if (!fs.existsSync(deletedFile)) fs.writeFileSync(deletedFile, JSON.stringify({}, null, 2), 'utf8');
    if (!fs.existsSync(liveCacheFile)) fs.writeFileSync(liveCacheFile, JSON.stringify({}, null, 2), 'utf8');
} catch (e) {}

class EliteQueue {
    constructor() {
        this.tail = Promise.resolve();
    }
    enqueue(task) {
        this.tail = this.tail.then(() => task()).catch(() => {});
        return this.tail;
    }
}
const dbQueue = new EliteQueue();

const readJson = (filePath) => {
    try {
        if (!fs.existsSync(filePath)) return {};
        const content = fs.readFileSync(filePath, 'utf8');
        const parsed = JSON.parse(content);
        return (typeof parsed === 'object' && parsed !== null) ? parsed : {};
    } catch (err) {
        try { fs.writeFileSync(filePath, JSON.stringify({}, null, 2), 'utf8'); } catch (e) {}
        return {};
    }
};

const writeJson = (filePath, data) => {
    return dbQueue.enqueue(() => {
        try {
            const tempPath = `${filePath}.${Date.now()}.tmp`;
            fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8');
            fs.renameSync(tempPath, filePath);
        } catch (err) {}
    });
};

const decode = jid => {
    if (!jid) return '';
    try {
        if (jid.includes(':')) jid = jid.split(':')[0] + '@s.whatsapp.net';
        return (jidDecode(jid)?.user || jid.split('@')[0]) + '@s.whatsapp.net';
    } catch (e) {
        return jid;
    }
};

const purgeOldMedia = () => {
    try {
        if (!fs.existsSync(mediaCacheDir)) return;
        const files = fs.readdirSync(mediaCacheDir);
        const now = Date.now();
        const maxAge = 72 * 60 * 60 * 1000;
        files.forEach(file => {
            const filePath = path.join(mediaCacheDir, file);
            const stats = fs.statSync(filePath);
            if (now - stats.mtimeMs > maxAge) fs.unlinkSync(filePath);
        });
    } catch (e) {}
};
setTimeout(purgeOldMedia, 4000);

async function downloadMediaBuffer(messageObj) {
    try {
        let inner = messageObj;
        ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'documentWithCaptionMessage'].forEach(wrapper => {
            if (inner?.[wrapper]?.message) inner = inner[wrapper].message;
        });

        let mediaType = null;
        let mediaObj = null;

        if (inner.imageMessage) {
            mediaType = 'image';
            mediaObj = inner.imageMessage;
        } else if (inner.stickerMessage) {
            mediaType = 'sticker';
            mediaObj = inner.stickerMessage;
        } else if (inner.videoMessage) {
            mediaType = 'video';
            mediaObj = inner.videoMessage;
        } else if (inner.audioMessage) {
            mediaType = 'audio';
            mediaObj = inner.audioMessage;
        } else if (inner.documentMessage) {
            mediaType = 'document';
            mediaObj = inner.documentMessage;
        }

        if (!mediaType || !mediaObj) return null;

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

let isListenerActive = false;
function setupBackgroundListener(sock) {
    if (isListenerActive || !sock || !sock.ev) return;
    isListenerActive = true;

    sock.ev.on('messages.upsert', async (chatUpdate) => {
        try {
            const m = chatUpdate?.messages?.[0];
            if (!m || !m.message || m.key.fromMe) return;
            const chatId = m.key?.remoteJid;
            if (!chatId || !chatId.endsWith('@g.us')) return;

            const rawSender = m.key.participant || m.participant || chatId;
            const senderClean = rawSender.split('@')[0].split(':')[0];
            const storageKey = senderClean + '@s.whatsapp.net';

            let c = m.message;
            ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'documentWithCaptionMessage'].forEach(wrapper => {
                if (c?.[wrapper]?.message) c = c[wrapper].message;
            });

            let realType = 'text';
            if (c.imageMessage) realType = 'imageMessage';
            else if (c.videoMessage) realType = 'videoMessage';
            else if (c.audioMessage) realType = 'audioMessage';
            else if (c.stickerMessage) realType = 'stickerMessage';
            else if (c.documentMessage) realType = 'documentMessage';

            let messageContent = c.conversation || 
                                 c.extendedTextMessage?.text || 
                                 c.imageMessage?.caption || 
                                 c.videoMessage?.caption || 
                                 c.documentMessage?.caption || '';

            let mediaFileName = null;
            if (realType !== 'text') {
                try {
                    const buffer = await downloadMediaBuffer(m.message);
                    if (buffer && buffer.length > 0) {
                        mediaFileName = `elite_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.bin`;
                        fs.writeFileSync(path.join(mediaCacheDir, mediaFileName), buffer);
                    }
                } catch (e) {}
            }

            const liveCache = readJson(liveCacheFile);
            liveCache[m.key.id] = {
                chatId,
                storageKey,
                type: realType,
                content: messageContent,
                mediaFileName,
                time: new Date().toLocaleString('ar-EG', { timeZone: 'Africa/Cairo' })
            };

            const keys = Object.keys(liveCache);
            if (keys.length > 1500) delete liveCache[keys[0]];
            await writeJson(liveCacheFile, liveCache);
        } catch (err) {}
    });

    sock.ev.on('messages.update', async (updates) => {
        try {
            for (const update of updates) {
                const isRevoked = update.update?.messageStubType === 68 || 
                                  update.message?.protocolMessage?.type === 0 ||
                                  update.update?.message?.protocolMessage?.type === 0;

                if (isRevoked) {
                    const msgId = update.key?.id || update.update?.key?.id;
                    if (!msgId) continue;

                    const liveCache = readJson(liveCacheFile);
                    const cachedMsg = liveCache[msgId];
                    if (!cachedMsg) continue;

                    const deletedData = readJson(deletedFile);
                    if (!deletedData[cachedMsg.chatId]) deletedData[cachedMsg.chatId] = {};
                    if (!deletedData[cachedMsg.chatId][cachedMsg.storageKey]) deletedData[cachedMsg.chatId][cachedMsg.storageKey] = [];

                    let userList = deletedData[cachedMsg.chatId][cachedMsg.storageKey];
                    
                    const isAlreadySaved = userList.some(item => item.content === cachedMsg.content && item.mediaFileName === cachedMsg.mediaFileName && item.time === cachedMsg.time);
                    if (!isAlreadySaved) {
                        userList.push({
                            type: cachedMsg.type,
                            content: cachedMsg.content,
                            mediaFileName: cachedMsg.mediaFileName,
                            time: cachedMsg.time
                        });
                        if (userList.length > 150) userList = userList.slice(-150);
                        deletedData[cachedMsg.chatId][cachedMsg.storageKey] = userList;
                        await writeJson(deletedFile, deletedData);
                    }
                }
            }
        } catch (e) {}
    });
}

module.exports = {
    command: 'المحذوف',
    description: 'استرجاع المحذوفات والميديا بواجهة احترافية',
    category: 'tools',
    async execute(sock, msg, args) {
        try {
            setupBackgroundListener(sock);

            const groupJid = msg.key.remoteJid;
            if (!groupJid.endsWith('@g.us')) {
                return await sock.sendMessage(groupJid, { text: '🚨 *عذراً، هذا الأمر مخصص للمجموعات فقط!*' }, { quoted: msg });
            }

            const sender = decode(msg.key.participant || groupJid);
            const senderLid = sender.split('@')[0];

            if (!eliteNumbers.includes(senderLid) && !msg.key.fromMe) {
                return await sock.sendMessage(groupJid, { text: '⛔ *عذراً، هذا الأمر مخصص لطاقم المشرفين والنخبة فقط!*' }, { quoted: msg });
            }

            const fullText = msg.message?.conversation || msg.message?.extendedTextMessage?.text || '';
            const cleanText = fullText.trim();
            const isMediaRequest = cleanText.includes('ميديا') || args?.some(arg => arg.toLowerCase().includes('ميديا'));
            const isDeleteAction = cleanText.includes('حذف') || args?.some(arg => arg.toLowerCase().includes('حذف'));

            let targetRaw = '';
            const context = msg.message?.extendedTextMessage?.contextInfo;
            if (context) {
                if (context.participant) targetRaw = context.participant;
                else if (context.mentionedJid?.length > 0) targetRaw = context.mentionedJid[0];
            }

            if (!targetRaw && args && args.length > 0) {
                const possibleNum = args.find(arg => arg.match(/^\d+$/));
                if (possibleNum) targetRaw = possibleNum;
            }

            if (!targetRaw) {
                let helpText = `╔══════════════════════╗\n`;
                helpText += `   🛡️ **نظام رادار المحذوفات** 🛡️\n`;
                helpText += `╚══════════════════════╝\n\n`;
                helpText += `🔹 \`.المحذوف\` ➔ كشف النصوص المحذوفة.\n`;
                helpText += `🔹 \`.المحذوف ميديا\` ➔ استرجاع الصور والملفات.\n`;
                helpText += `🔹 \`.المحذوف حذف\` ➔ تفريغ سجل العضو المحدد.\n\n`;
                helpText += `💡 *ملاحظة: يجب عمل Reply أو Mention للعضو المراد فحصه أولاً.*`;
                return await sock.sendMessage(groupJid, { text: helpText }, { quoted: msg });
            }

            const targetDigits = targetRaw.toString().replace(/[^0-9]/g, '').slice(-9);

            const deletedData = readJson(deletedFile);
            let exactMatchKey = null;

            if (deletedData[groupJid]) {
                for (const key of Object.keys(deletedData[groupJid])) {
                    const keyDigits = key.replace(/[^0-9]/g, '').slice(-9);
                    if (keyDigits === targetDigits || key.includes(targetRaw)) {
                        exactMatchKey = key;
                        break;
                    }
                }
            }

            const targetJidForMention = exactMatchKey || (targetDigits + '@s.whatsapp.net');

            if (isDeleteAction) {
                if (exactMatchKey && deletedData[groupJid][exactMatchKey]) {
                    deletedData[groupJid][exactMatchKey] = [];
                    await writeJson(deletedFile, deletedData);
                }
                let clearText = `🗑️ *تم تفريغ سجل المحذوفات بنجاح للعضو:* @${targetDigits}`;
                return await sock.sendMessage(groupJid, { text: clearText, mentions: [targetJidForMention] }, { quoted: msg });
            }

            if (!exactMatchKey || !deletedData[groupJid][exactMatchKey] || deletedData[groupJid][exactMatchKey].length === 0) {
                let notFoundText = `⚠️ *لا توجد رسائل أو ميديا محذوفة مسجلة لهذا العضو حتى الآن!*`;
                return await sock.sendMessage(groupJid, { text: notFoundText, mentions: [targetJidForMention] }, { quoted: msg });
            }

            let userMessages = deletedData[groupJid][exactMatchKey];

            if (isMediaRequest) {
                let mediaItemsToSent = [];
                let seenHashes = new Set();

                userMessages.forEach((item) => {
                    if (item.mediaFileName) {
                        try {
                            const filePath = path.join(mediaCacheDir, item.mediaFileName);
                            if (fs.existsSync(filePath)) {
                                const fileBuffer = fs.readFileSync(filePath);
                                const fileHash = crypto.createHash('md5').update(fileBuffer).digest('hex');
                                const fileKey = `${fileHash}_${item.type}`;

                                if (!seenHashes.has(fileKey)) {
                                    seenHashes.add(fileKey);
                                    mediaItemsToSent.push({ type: item.type, fileName: item.mediaFileName, caption: item.content });
                                }
                            }
                        } catch (e) {}
                    }
                });

                if (mediaItemsToSent.length === 0) {
                    let noMediaText = `📁 *عذراً، لا توجد أي ملفات ميديا محذوفة مسجلة لهذا العضو في الذاكرة!*`;
                    return await sock.sendMessage(groupJid, { text: noMediaText, mentions: [targetJidForMention] }, { quoted: msg });
                }

                await sock.sendMessage(groupJid, { text: `🚀 *جاري سحب واسترجاع الميديا المحذوفة بسرعة... يرجى الانتظار!*`, mentions: [targetJidForMention] }, { quoted: msg });

                for (const media of mediaItemsToSent) {
                    try {
                        const filePath = path.join(mediaCacheDir, media.fileName);
                        if (!fs.existsSync(filePath)) continue;

                        const buffer = fs.readFileSync(filePath);
                        if (!buffer || buffer.length === 0) continue;

                        if (media.type === 'imageMessage') {
                            await sock.sendMessage(groupJid, { image: buffer, caption: media.caption || '' });
                        } else if (media.type === 'stickerMessage') {
                            await sock.sendMessage(groupJid, { sticker: buffer });
                        } else if (media.type === 'videoMessage') {
                            await sock.sendMessage(groupJid, { video: buffer, caption: media.caption || '' });
                        } else if (media.type === 'audioMessage') {
                            await sock.sendMessage(groupJid, { audio: buffer, mimetype: 'audio/mp4', ptt: true });
                        }
                        await new Promise(resolve => setTimeout(resolve, 700));
                    } catch (err) {}
                }
                return;
            }

            let textMessages = userMessages.filter(item => item.content && !item.mediaFileName);

            let summaryText = `╔══════════════════════╗\n`;
            summaryText += `   🎯 **سجل الرسائل المحذوفة** 🎯\n`;
            summaryText += `╚══════════════════════╝\n`;
            summaryText += `👤 **العضو المستهدف:** @${targetDigits}\n`;
            summaryText += `📊 **الرسائل المحفوظة:** ${textMessages.length}\n`;
            summaryText += `──────────────────────\n\n`;

            if (textMessages.length === 0) {
                summaryText += `⚠️ *لا توجد رسائل نصية محذوفة مسجلة لهذا العضو.*\n`;
            } else {
                textMessages.forEach((item) => {
                    summaryText += `⏱️ [${item.time}]\n`;
                    summaryText += `💬 ${item.content}\n`;
                    summaryText += `──────────────────────\n`;
                });
                summaryText += `\n💡 *لاسترجاع الصور والملفات، أرسل:* \`.المحذوف ميديا\``;
            }

            await sock.sendMessage(groupJid, { text: summaryText, mentions: [targetJidForMention] }).catch(() => {});

        } catch (err) {
            console.error(err);
        }
    }
};
