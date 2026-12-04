const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const { isElite } = require('../haykala/elite');

// لو DELETED_DIR موجود (Railway Volume) الداتا بتتحفظ فيه، وإلا في فولدر data
const dataDir = process.env.DELETED_DIR || path.join(__dirname, '..', 'data');
const mediaCacheDir = path.join(dataDir, 'media_cache');
const deletedFile = path.join(dataDir, 'deletedMessages.json');
const liveCacheFile = path.join(dataDir, 'liveCache.json');
const revokedFile = path.join(dataDir, 'revokedIds.json');

const WRAPPERS = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'documentWithCaptionMessage'];
const MAX_MEDIA_BYTES = 30 * 1024 * 1024;
const MAX_LIVE = 1500;
const MAX_REVOKED = 3000;

try { fs.mkdirSync(mediaCacheDir, { recursive: true }); } catch (e) {}

/* ---------- ملفات JSON ---------- */
function readJson(filePath, fallback = {}) {
    try {
        if (!fs.existsSync(filePath)) return fallback;
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        return (typeof parsed === 'object' && parsed !== null) ? parsed : fallback;
    } catch (e) {
        return fallback;
    }
}

function writeJson(filePath, data) {
    try {
        const tempPath = `${filePath}.${Date.now()}.tmp`;
        fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8');
        fs.renameSync(tempPath, filePath);
    } catch (e) {
        console.error('[رادار] فشل الحفظ:', e.message);
    }
}

// الكاش الحي في الذاكرة، ويتحفظ على الديسك كل 3 ثواني بالكتير
let liveCache = readJson(liveCacheFile);
let saveTimer = null;
function scheduleLiveSave() {
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
        saveTimer = null;
        writeJson(liveCacheFile, liveCache);
    }, 3000);
}

// أرقام الرسايل اللي اتسجلت كمحذوفة (عشان ما تتسجلش تاني لو الحدث اتكرر)
const revokedList = readJson(revokedFile, []);
const revoked = new Set(Array.isArray(revokedList) ? revokedList : []);
function markRevoked(id) {
    revoked.add(id);
    writeJson(revokedFile, [...revoked].slice(-MAX_REVOKED));
}

// تحميلات الميديا الجارية (عشان نستناها لو الرسالة اتمسحت بسرعة)
const pending = new Map();

/* ---------- تنظيف الميديا القديمة (كل ساعة، أكتر من 72 ساعة) ---------- */
function purgeOldMedia() {
    try {
        const now = Date.now();
        const maxAge = 72 * 60 * 60 * 1000;
        for (const file of fs.readdirSync(mediaCacheDir)) {
            const filePath = path.join(mediaCacheDir, file);
            if (now - fs.statSync(filePath).mtimeMs > maxAge) fs.unlinkSync(filePath);
        }
    } catch (e) {}
}
setTimeout(purgeOldMedia, 4000);
setInterval(purgeOldMedia, 60 * 60 * 1000).unref();

/* ---------- أدوات الرسائل ---------- */
function unwrap(message) {
    let inner = message;
    let changed = true;
    while (changed) {
        changed = false;
        for (const w of WRAPPERS) {
            if (inner?.[w]?.message) {
                inner = inner[w].message;
                changed = true;
            }
        }
    }
    return inner || {};
}

function getMedia(c) {
    if (c.imageMessage)    return { type: 'imageMessage',    kind: 'image',    obj: c.imageMessage };
    if (c.stickerMessage)  return { type: 'stickerMessage',  kind: 'sticker',  obj: c.stickerMessage };
    if (c.videoMessage)    return { type: 'videoMessage',    kind: 'video',    obj: c.videoMessage };
    if (c.audioMessage)    return { type: 'audioMessage',    kind: 'audio',    obj: c.audioMessage };
    if (c.documentMessage) return { type: 'documentMessage', kind: 'document', obj: c.documentMessage };
    return null;
}

async function downloadBuffer(media) {
    const stream = await downloadContentFromMessage(media.obj, media.kind);
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const buffer = Buffer.concat(chunks);
    return buffer.length > 0 ? buffer : null;
}

/* ---------- تسجيل الرسالة المحذوفة ---------- */
async function saveDeleted(msgId) {
    if (!msgId || revoked.has(msgId)) return;     // اتسجلت قبل كده
    const cached = liveCache[msgId];
    if (!cached) return;

    markRevoked(msgId);                           // نعلّم فوراً عشان الأحداث المكررة

    // لو الميديا لسه بتتحمّل، استنى (لحد 8 ثواني)
    const p = pending.get(msgId);
    if (p) await Promise.race([p, new Promise(r => setTimeout(r, 8000))]);

    delete liveCache[msgId];
    scheduleLiveSave();

    const deletedData = readJson(deletedFile);
    if (!deletedData[cached.chatId]) deletedData[cached.chatId] = {};
    if (!deletedData[cached.chatId][cached.storageKey]) deletedData[cached.chatId][cached.storageKey] = [];

    let list = deletedData[cached.chatId][cached.storageKey];
    list.push({
        id: msgId,
        type: cached.type,
        content: cached.content,
        mediaFileName: cached.mediaFileName,
        mimetype: cached.mimetype,
        ptt: cached.ptt,
        fileName: cached.fileName,
        jid: cached.jid,
        time: cached.time
    });
    if (list.length > 150) list = list.slice(-150);
    deletedData[cached.chatId][cached.storageKey] = list;

    writeJson(deletedFile, deletedData);
    console.log(`[رادار] تم تسجيل رسالة محذوفة من ${cached.storageKey}${cached.mediaFileName ? ' (مع ميديا)' : ''}`);
}

async function handleIncoming(m, type) {
    // رسالة حذف (REVOKE)
    const revoke = m?.message?.protocolMessage;
    if (revoke && (revoke.type === 0 || revoke.type === 'REVOKE') && revoke.key?.id) {
        await saveDeleted(revoke.key.id);
        return;
    }

    // نخزّن الرسايل الجديدة بس (مش اللي بتتبعت تاني من السجل القديم)
    if (type && type !== 'notify') return;
    if (!m?.message || m.key?.fromMe) return;
    const chatId = m.key.remoteJid;
    if (!chatId || !chatId.endsWith('@g.us')) return;
    const id = m.key.id;
    if (!id || revoked.has(id) || liveCache[id]) return;

    const rawSender = m.key.participant || m.participant || chatId;
    const senderClean = rawSender.split('@')[0].split(':')[0];
    const storageKey = senderClean + '@s.whatsapp.net';
    const mentionJid = senderClean + (rawSender.includes('@lid') ? '@lid' : '@s.whatsapp.net');

    const c = unwrap(m.message);
    const media = getMedia(c);
    const content = c.conversation ||
                    c.extendedTextMessage?.text ||
                    c.imageMessage?.caption ||
                    c.videoMessage?.caption ||
                    c.documentMessage?.caption || '';

    if (process.env.RADAR_DEBUG === '1' && !content) {
        let raw = '';
        try { raw = JSON.stringify(m.message, (k, v) => (v && v.type === 'Buffer') ? '[buf]' : v).slice(0, 1500); } catch (e) {}
        console.log('[رادار-تشخيص] خارجي:', Object.keys(m.message || {}).join(','), '| خام:', raw);
    }
    if (!media && !content) return;

    const entry = {
        chatId,
        storageKey,
        jid: mentionJid,
        type: media ? media.type : 'text',
        content,
        mediaFileName: null,
        mimetype: media?.obj?.mimetype || null,
        ptt: media?.obj?.ptt ?? null,
        fileName: media?.obj?.fileName || null,
        time: new Date().toLocaleString('ar-EG', { timeZone: 'Africa/Cairo' })
    };

    liveCache[id] = entry;
    const keys = Object.keys(liveCache);
    if (keys.length > MAX_LIVE) delete liveCache[keys[0]];
    scheduleLiveSave();

    if (media) {
        // حجم الملف ممكن يجي كـ Long مش رقم، فنحوّله كنص الأول
        const size = Number(String(media.obj.fileLength ?? 0)) || 0;
        if (size <= MAX_MEDIA_BYTES) {
            const job = (async () => {
                try {
                    const buffer = await downloadBuffer(media);
                    if (buffer) {
                        const fileName = `elite_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.bin`;
                        fs.writeFileSync(path.join(mediaCacheDir, fileName), buffer);
                        entry.mediaFileName = fileName;
                        scheduleLiveSave();
                    }
                } catch (e) {
                    console.error('[رادار] فشل تحميل الميديا:', media.type, e.message);
                } finally {
                    pending.delete(id);
                }
            })();
            pending.set(id, job);
        }
    }
}

/* ---------- تشغيل المراقبة (مرة واحدة لكل اتصال) ---------- */
function startListener(sock) {
    const ev = sock?.ev;
    if (!ev) return;
    // بنعرّف الاتصال من الـ ev (مش من sock) عشان النسخ المعدّلة من sock ما تسجّلش تاني
    globalThis.__radarEvs = globalThis.__radarEvs || new WeakSet();
    if (globalThis.__radarEvs.has(ev)) return;
    globalThis.__radarEvs.add(ev);

    ev.on('messages.upsert', async ({ messages, type }) => {
        for (const m of messages || []) {
            try { await handleIncoming(m, type); } catch (e) { console.error('[رادار]', e.message); }
        }
    });

    ev.on('messages.update', async (updates) => {
        for (const u of updates || []) {
            try {
                const stub = u.update?.messageStubType;
                const isRevoked = stub === 1 || stub === 'REVOKE' || u.update?.message === null;
                if (isRevoked && u.key?.id) await saveDeleted(u.key.id);
            } catch (e) {}
        }
    });

    console.log('[رادار] تم تشغيل مراقبة المحذوفات');
}

/* ---------- الأمر ---------- */
module.exports = {
    command: 'المحذوف',
    description: 'استرجاع المحذوفات والميديا بواجهة احترافية',
    category: 'tools',
    startListener,
    async execute(sock, msg, args) {
        try {
            startListener(sock);

            const groupJid = msg.key.remoteJid;
            if (!groupJid.endsWith('@g.us')) {
                return await sock.sendMessage(groupJid, { text: '🚨 *عذراً، هذا الأمر مخصص للمجموعات فقط!*' }, { quoted: msg });
            }

            const senderNum = (msg.key.participant || '').split('@')[0].split(':')[0];
            if (!msg.key.fromMe && !isElite(senderNum)) {
                return await sock.sendMessage(groupJid, { text: '⛔ *عذراً، هذا الأمر مخصص لطاقم المشرفين والنخبة فقط!*' }, { quoted: msg });
            }

            const fullText = msg.message?.conversation || msg.message?.extendedTextMessage?.text || '';
            const cleanText = fullText.trim();
            const argList = msg.args || args || [];
            const isMediaRequest = cleanText.includes('ميديا') || argList.some(a => String(a).toLowerCase().includes('ميديا'));
            const isDeleteAction = cleanText.includes('حذف') || argList.some(a => String(a).toLowerCase().includes('حذف'));

            let targetRaw = '';
            const context = msg.message?.extendedTextMessage?.contextInfo;
            if (context) {
                if (context.participant) targetRaw = context.participant;
                else if (context.mentionedJid?.length > 0) targetRaw = context.mentionedJid[0];
            }
            if (!targetRaw && argList.length > 0) {
                const possibleNum = argList.find(a => String(a).match(/^\d+$/));
                if (possibleNum) targetRaw = possibleNum;
            }

            if (!targetRaw) {
                let helpText = `╔══════════════════════╗\n`;
                helpText += `   🛡️ *نظام رادار المحذوفات* 🛡️\n`;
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
                    if (keyDigits === targetDigits) {
                        exactMatchKey = key;
                        break;
                    }
                }
            }

            const userMessages = exactMatchKey ? (deletedData[groupJid][exactMatchKey] || []) : [];
            const mentionJid = userMessages.find(i => i.jid)?.jid || (targetDigits + '@s.whatsapp.net');

            // تفريغ السجل
            if (isDeleteAction) {
                if (exactMatchKey) {
                    deletedData[groupJid][exactMatchKey] = [];
                    writeJson(deletedFile, deletedData);
                }
                return await sock.sendMessage(groupJid, {
                    text: `🗑️ *تم تفريغ سجل المحذوفات بنجاح للعضو:* @${targetDigits}`,
                    mentions: [mentionJid]
                }, { quoted: msg });
            }

            if (userMessages.length === 0) {
                return await sock.sendMessage(groupJid, {
                    text: `⚠️ *لا توجد رسائل أو ميديا محذوفة مسجلة لهذا العضو حتى الآن!*`,
                    mentions: [mentionJid]
                }, { quoted: msg });
            }

            // استرجاع الميديا
            if (isMediaRequest) {
                const items = [];
                const seen = new Set();

                for (const item of userMessages) {
                    if (!item.mediaFileName) continue;
                    try {
                        const filePath = path.join(mediaCacheDir, item.mediaFileName);
                        if (!fs.existsSync(filePath)) continue;
                        const hash = crypto.createHash('md5').update(fs.readFileSync(filePath)).digest('hex');
                        const key = `${hash}_${item.type}`;
                        if (seen.has(key)) continue;
                        seen.add(key);
                        items.push(item);
                    } catch (e) {}
                }

                if (items.length === 0) {
                    return await sock.sendMessage(groupJid, {
                        text: `📁 *عذراً، لا توجد أي ملفات ميديا محذوفة مسجلة لهذا العضو في الذاكرة!*`,
                        mentions: [mentionJid]
                    }, { quoted: msg });
                }

                await sock.sendMessage(groupJid, {
                    text: `🚀 *جاري سحب واسترجاع الميديا المحذوفة... يرجى الانتظار!*`,
                    mentions: [mentionJid]
                }, { quoted: msg });

                for (const media of items) {
                    try {
                        const buffer = fs.readFileSync(path.join(mediaCacheDir, media.mediaFileName));
                        if (!buffer || buffer.length === 0) continue;

                        if (media.type === 'imageMessage') {
                            await sock.sendMessage(groupJid, { image: buffer, caption: media.content || '' });
                        } else if (media.type === 'stickerMessage') {
                            await sock.sendMessage(groupJid, { sticker: buffer });
                        } else if (media.type === 'videoMessage') {
                            await sock.sendMessage(groupJid, { video: buffer, caption: media.content || '' });
                        } else if (media.type === 'audioMessage') {
                            await sock.sendMessage(groupJid, {
                                audio: buffer,
                                mimetype: media.mimetype || 'audio/ogg; codecs=opus',
                                ptt: media.ptt ?? true
                            });
                        } else if (media.type === 'documentMessage') {
                            await sock.sendMessage(groupJid, {
                                document: buffer,
                                mimetype: media.mimetype || 'application/octet-stream',
                                fileName: media.fileName || 'file',
                                caption: media.content || ''
                            });
                        }
                        await new Promise(r => setTimeout(r, 700));
                    } catch (e) {
                        console.error('[رادار] فشل إرسال ميديا:', e.message);
                    }
                }
                return;
            }

            // استرجاع النصوص (من غير تكرار، حتى لو السجل القديم فيه تكرار)
            const seenText = new Set();
            const textMessages = userMessages
                .filter(i => i.content && !i.mediaFileName)
                .filter(i => {
                    const k = `${i.id || ''}|${i.content}|${i.time}`;
                    if (seenText.has(k)) return false;
                    seenText.add(k);
                    return true;
                })
                .slice(-30);

            let summary = `╔══════════════════════╗\n`;
            summary += `   🎯 *سجل الرسائل المحذوفة* 🎯\n`;
            summary += `╚══════════════════════╝\n`;
            summary += `👤 *العضو المستهدف:* @${targetDigits}\n`;
            summary += `📊 *الرسائل النصية:* ${textMessages.length}\n`;
            summary += `──────────────────────\n\n`;

            if (textMessages.length === 0) {
                summary += `⚠️ *لا توجد رسائل نصية محذوفة مسجلة لهذا العضو.*\n\n`;
                summary += `💡 *لاسترجاع الصور والملفات، أرسل:* \`.المحذوف ميديا\``;
            } else {
                textMessages.forEach((item) => {
                    summary += `⏱️ [${item.time}]\n`;
                    summary += `💬 ${item.content}\n`;
                    summary += `──────────────────────\n`;
                });
                summary += `\n💡 *لاسترجاع الصور والملفات، أرسل:* \`.المحذوف ميديا\``;
            }

            await sock.sendMessage(groupJid, { text: summary, mentions: [mentionJid] }).catch(() => {});

        } catch (err) {
            console.error('[رادار] خطأ:', err);
            await sock.sendMessage(msg.key.remoteJid, { text: '❌ حصل خطأ في أمر المحذوف.' }, { quoted: msg }).catch(() => {});
        }
    }
};
