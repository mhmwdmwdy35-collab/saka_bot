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

/* ================= الإعدادات ================= */
const WRAPPERS = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'documentWithCaptionMessage'];
const MAX_MEDIA_BYTES = 30 * 1024 * 1024;
const MAX_LIVE = 1500;
const MAX_REVOKED = 3000;
const MAX_PER_USER = 300;      // أقصى عدد عناصر محفوظة لكل عضو
const MAX_RESTORE = 25;        // أقصى عدد عناصر ترجع في أمر واحد
const MAX_TEXT_LINES = 30;
const SEND_DELAY = 700;

const TYPES = {
    text:            { icon: '💬', name: 'نصوص' },
    imageMessage:    { icon: '🖼️', name: 'صور' },
    videoMessage:    { icon: '🎥', name: 'فيديوهات' },
    audioMessage:    { icon: '🎙️', name: 'صوتيات' },
    stickerMessage:  { icon: '🎭', name: 'ستيكرات' },
    documentMessage: { icon: '📎', name: 'ملفات' },
    contactMessage:  { icon: '👤', name: 'جهات اتصال' },
    locationMessage: { icon: '📍', name: 'مواقع' },
    pollMessage:     { icon: '📊', name: 'استطلاعات' },
    unsupported:     { icon: '🔇', name: 'رسائل غير مدعومة' }
};
const MEDIA_TYPES = new Set(['imageMessage', 'videoMessage', 'audioMessage', 'stickerMessage', 'documentMessage']);

try { fs.mkdirSync(mediaCacheDir, { recursive: true }); } catch (e) {}

const norm = s => String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();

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

function isViewOnce(message) {
    let inner = message;
    for (let i = 0; i < 5 && inner; i++) {
        if (inner.viewOnceMessage || inner.viewOnceMessageV2 || inner.viewOnceMessageV2Extension) return true;
        const w = WRAPPERS.find(x => inner[x]?.message);
        if (!w) break;
        inner = inner[w].message;
    }
    return false;
}

function getMedia(c) {
    if (c.imageMessage)    return { type: 'imageMessage',    kind: 'image',    obj: c.imageMessage };
    if (c.stickerMessage)  return { type: 'stickerMessage',  kind: 'sticker',  obj: c.stickerMessage };
    if (c.videoMessage)    return { type: 'videoMessage',    kind: 'video',    obj: c.videoMessage };
    if (c.ptvMessage)      return { type: 'videoMessage',    kind: 'video',    obj: c.ptvMessage, ptv: true };
    if (c.audioMessage)    return { type: 'audioMessage',    kind: 'audio',    obj: c.audioMessage };
    if (c.documentMessage) return { type: 'documentMessage', kind: 'document', obj: c.documentMessage };
    return null;
}

// أنواع من غير ملف ميديا: جهات اتصال، مواقع، استطلاعات
function getExtra(c) {
    if (c.contactMessage) {
        const x = c.contactMessage;
        return {
            type: 'contactMessage',
            content: `👤 جهة اتصال: ${x.displayName || ''}`.trim(),
            payload: { displayName: x.displayName || '', contacts: [{ displayName: x.displayName || '', vcard: x.vcard || '' }] }
        };
    }
    if (c.contactsArrayMessage) {
        const arr = c.contactsArrayMessage.contacts || [];
        return {
            type: 'contactMessage',
            content: `👤 ${arr.length} جهات اتصال`,
            payload: {
                displayName: c.contactsArrayMessage.displayName || '',
                contacts: arr.map(x => ({ displayName: x.displayName || '', vcard: x.vcard || '' }))
            }
        };
    }
    const loc = c.locationMessage || c.liveLocationMessage;
    if (loc) {
        return {
            type: 'locationMessage',
            content: `📍 موقع: ${loc.name || loc.address || ''}`.trim(),
            payload: { lat: Number(loc.degreesLatitude), lng: Number(loc.degreesLongitude), name: loc.name || '', address: loc.address || '' }
        };
    }
    const poll = c.pollCreationMessage || c.pollCreationMessageV2 || c.pollCreationMessageV3;
    if (poll) {
        const opts = (poll.options || []).map(o => o.optionName).filter(Boolean);
        return {
            type: 'pollMessage',
            content: `📊 استطلاع: ${poll.name || ''}\n${opts.map(o => '▫️ ' + o).join('\n')}`,
            payload: { name: poll.name || '', options: opts }
        };
    }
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

    const { chatId, storageKey, ...rest } = cached;
    const deletedData = readJson(deletedFile);
    if (!deletedData[chatId]) deletedData[chatId] = {};
    if (!deletedData[chatId][storageKey]) deletedData[chatId][storageKey] = [];

    let list = deletedData[chatId][storageKey];
    list.push({ id: msgId, ...rest });
    if (list.length > MAX_PER_USER) list = list.slice(-MAX_PER_USER);
    deletedData[chatId][storageKey] = list;

    writeJson(deletedFile, deletedData);
    console.log(`[رادار] تم تسجيل محذوف (${rest.type}) من ${storageKey}${rest.mediaFileName ? ' (مع ملف)' : ''}`);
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
    const extra = media ? null : getExtra(c);
    const text = c.conversation || c.extendedTextMessage?.text || '';
    const caption = c.imageMessage?.caption || c.videoMessage?.caption || c.documentMessage?.caption || c.ptvMessage?.caption || '';
    const content = text || caption || (extra ? extra.content : '');

    if (process.env.RADAR_DEBUG === '1' && !content) {
        let raw = '';
        try { raw = JSON.stringify(m.message, (k, v) => (v && v.type === 'Buffer') ? '[buf]' : v).slice(0, 1500); } catch (e) {}
        console.log('[رادار-تشخيص] خارجي:', Object.keys(m.message || {}).join(','), '| خام:', raw);
    }

    let kind = media ? media.type : (extra ? extra.type : (content ? 'text' : null));
    if (!kind) {
        // رسالة وصلت من غير أي محتوى مقروء (غالباً ستيكر بصوت): نسجّلها كـ "غير مدعومة" عشان نعرف إنها اتحذفت
        const keys = Object.keys(c).filter(k => k !== 'senderKeyDistributionMessage');
        if (keys.length === 1 && keys[0] === 'messageContextInfo') kind = 'unsupported';
    }
    if (!kind) return;

    const entry = {
        chatId,
        storageKey,
        jid: mentionJid,
        type: kind,
        content,
        mediaFileName: null,
        mimetype: media?.obj?.mimetype || null,
        ptt: media?.obj?.ptt ?? null,
        fileName: media?.obj?.fileName || null,
        isAnimated: !!media?.obj?.isAnimated,
        viewOnce: isViewOnce(m.message) || !!media?.obj?.viewOnce,
        ptv: !!media?.ptv,
        payload: extra ? extra.payload : null,
        lost: false,
        time: new Date().toLocaleString('ar-EG', { timeZone: 'Africa/Cairo' }),
        ts: Date.now()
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
                    } else {
                        entry.lost = true;
                    }
                } catch (e) {
                    entry.lost = true;
                    console.error('[رادار] فشل تحميل الميديا:', media.type, e.message);
                } finally {
                    scheduleLiveSave();
                    pending.delete(id);
                }
            })();
            pending.set(id, job);
        } else {
            entry.lost = true;
            scheduleLiveSave();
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

/* ---------- أدوات العرض والاسترجاع ---------- */
const hasFile = (item) => !!(item.mediaFileName && fs.existsSync(path.join(mediaCacheDir, item.mediaFileName)));
const readMedia = (item) => {
    try {
        if (!hasFile(item)) return null;
        const buf = fs.readFileSync(path.join(mediaCacheDir, item.mediaFileName));
        return buf.length ? buf : null;
    } catch (e) { return null; }
};

function dedupe(list) {
    const seen = new Set();
    return list.filter(i => {
        if (!i.id) return true;
        if (seen.has(i.id)) return false;
        seen.add(i.id);
        return true;
    });
}

function countsOf(list) {
    const counts = {};
    let lost = 0;
    for (const i of list) {
        const t = TYPES[i.type] ? i.type : 'text';
        counts[t] = (counts[t] || 0) + 1;
        if (MEDIA_TYPES.has(t) && !hasFile(i)) lost++;
    }
    const lines = Object.keys(TYPES).filter(t => counts[t]).map(t => `${TYPES[t].icon} ${TYPES[t].name}: ${counts[t]}`);
    return { counts, lines, lost };
}

// بيرجّع العنصر للشات. بيرجّع true لو نجح
async function resendItem(sock, jid, item) {
    const cap = `🗑️ [${item.time}]${item.viewOnce ? ' 👁️ (كانت مشاهدة لمرة واحدة)' : ''}${item.content ? '\n' + item.content : ''}`;

    if (item.type === 'contactMessage' && item.payload?.contacts?.length) {
        const withCard = item.payload.contacts.filter(x => x.vcard).map(x => ({ vcard: x.vcard }));
        if (withCard.length) {
            await sock.sendMessage(jid, { contacts: { displayName: item.payload.displayName || item.payload.contacts[0].displayName || 'جهة اتصال', contacts: withCard } });
            return true;
        }
        await sock.sendMessage(jid, { text: `🗑️ [${item.time}]\n${item.content}` });
        return true;
    }

    if (item.type === 'locationMessage' && item.payload && Number.isFinite(item.payload.lat) && Number.isFinite(item.payload.lng)) {
        await sock.sendMessage(jid, { location: { degreesLatitude: item.payload.lat, degreesLongitude: item.payload.lng, name: item.payload.name || undefined, address: item.payload.address || undefined } });
        return true;
    }

    if (!MEDIA_TYPES.has(item.type)) return false;
    const buf = readMedia(item);
    if (!buf) return false;

    switch (item.type) {
        case 'imageMessage':
            await sock.sendMessage(jid, { image: buf, caption: cap }); break;
        case 'videoMessage':
            await sock.sendMessage(jid, { video: buf, caption: cap }); break;
        case 'audioMessage':
            await sock.sendMessage(jid, { audio: buf, mimetype: item.mimetype || 'audio/ogg; codecs=opus', ptt: item.ptt ?? true }); break;
        case 'stickerMessage':
            await sock.sendMessage(jid, { sticker: buf, isAnimated: !!item.isAnimated }); break;
        case 'documentMessage':
            await sock.sendMessage(jid, { document: buf, mimetype: item.mimetype || 'application/octet-stream', fileName: item.fileName || 'file', caption: cap }); break;
        default: return false;
    }
    return true;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ================= الأزرار ================= */
let baileys = null;
try { baileys = require('@whiskeysockets/baileys'); } catch (e) { baileys = null; }

let config = {};
try { config = require('../config') || {}; } catch (e) { config = {}; }
const P = () => (config.prefix || '.');

const BRAND = '𝑺𝑨𝑲𝑨 𝑩𝑶𝑻';
const FRAME_TOP = '*˼‏🛡️˹ رادار المحذوفات ↶*\n*‏⎔ ٠ ┈─ ━╼ • ◞🕊️◜ • ╾━ ─┈‏ ٠ ⎔*';
const FRAME_BOT = '*‏⎔ ٠ ┈─ ━╼ • ◞🕊️◜ • ╾━ ─┈‏ ٠ ⎔*\n> *𝑆𝐴𝐾𝐴 𝐵𝑂𝑇*';
const SEP = '*┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈*';

async function sendInteractive(sock, jid, text, buttons, mentions) {
    if (!baileys || !baileys.proto || typeof baileys.generateWAMessageFromContent !== 'function') return false;
    const { proto, generateWAMessageFromContent } = baileys;

    const flowButtons = buttons.map(b => ({
        name: 'quick_reply',
        buttonParamsJson: JSON.stringify({ display_text: b.display_text, id: b.id })
    }));

    const interactive = {
        body: proto.Message.InteractiveMessage.Body.create({ text }),
        footer: proto.Message.InteractiveMessage.Footer.create({ text: BRAND }),
        nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({ buttons: flowButtons }),
        contextInfo: {
            mentionedJid: mentions || [],
            stanzaId: `SAKA_${Date.now()}`,
            participant: '0@s.whatsapp.net',
            quotedMessage: { conversation: `⚔️ ${BRAND} ⚔️` }
        }
    };

    const message = generateWAMessageFromContent(jid, {
        viewOnceMessage: {
            message: {
                messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
                interactiveMessage: proto.Message.InteractiveMessage.create(interactive)
            }
        }
    }, { userJid: sock.user && sock.user.id });

    await sock.relayMessage(jid, message.message, {
        messageId: message.key.id,
        additionalNodes: [{
            tag: 'biz',
            attrs: {},
            content: [{
                tag: 'interactive',
                attrs: { type: 'native_flow', v: '1' },
                content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }]
            }]
        }]
    });
    return true;
}

module.exports = {
    command: 'المحذوف',
    description: 'استرجاع الرسايل المحذوفة (نصوص وميديا)',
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
            const argList = (msg.args || args || []).map(String);
            const words = new Set([...argList.map(norm), ...fullText.split(/\s+/).map(norm)].filter(Boolean));
            const has = (...ks) => ks.some(k => words.has(norm(k)));

            let mode = 'default';
            if (has('حذف')) mode = 'clear';
            else if (has('كل', 'الكل', 'كله', 'كل حاجه')) mode = 'all';
            else if (has('ستيكر', 'استيكر', 'ستيكرات', 'استيكرات', 'ملصق', 'ملصقات')) mode = 'stickerMessage';
            else if (has('صور', 'صوره')) mode = 'imageMessage';
            else if (has('فيديو', 'فيديوهات', 'ڤيديو')) mode = 'videoMessage';
            else if (has('صوت', 'فويس', 'فويسات', 'صوتيات', 'ڤويس')) mode = 'audioMessage';
            else if (has('ملف', 'ملفات')) mode = 'documentMessage';
            else if (has('ميديا')) mode = 'media';

            let targetRaw = '';
            const context = msg.message?.extendedTextMessage?.contextInfo;
            if (context) {
                if (context.participant) targetRaw = context.participant;
                else if (context.mentionedJid?.length > 0) targetRaw = context.mentionedJid[0];
            }
            if (!targetRaw && argList.length > 0) {
                const possibleNum = argList.find(a => /^\d+$/.test(a));
                if (possibleNum) targetRaw = possibleNum;
            }

            /* ---------- مفيش عضو محدد ---------- */
            if (!targetRaw) {
                let helpText = `${FRAME_TOP}\n\n`;
                helpText += `*⌯ الطريقة:*\n`;
                helpText += `اعمل *Reply* على رسالة من العضو، أو اعمله *Mention*، وبعدها اكتب الأمر.\n\n`;
                helpText += `${SEP}\n\n`;
                helpText += `*⌯ الأوامر:*\n`;
                helpText += `*⌲* ${P()}المحذوف ➜ السجل + زرين للاسترجاع\n`;
                helpText += `*⌲* ${P()}المحذوف كل ➜ استرجاع كل حاجة\n`;
                helpText += `*⌲* ${P()}المحذوف ميديا ➜ كل الميديا\n`;
                helpText += `*⌲* ${P()}المحذوف ستيكر / صور / فيديو / صوت / ملفات\n\n`;
                helpText += FRAME_BOT;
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

            const rawList = exactMatchKey ? (deletedData[groupJid][exactMatchKey] || []) : [];
            const userMessages = dedupe(rawList);
            const mentionJid = userMessages.find(i => i.jid)?.jid || (targetDigits + '@s.whatsapp.net');

            /* ---------- حذف السجل (مش ظاهر في الأزرار) ---------- */
            if (mode === 'clear') {
                if (exactMatchKey) {
                    deletedData[groupJid][exactMatchKey] = [];
                    writeJson(deletedFile, deletedData);
                }
                let t = `${FRAME_TOP}\n\n`;
                t += `*🗑️ تم تفريغ السجل*\n\n`;
                t += `*⌯ العضو:* @${targetDigits}\n\n`;
                t += FRAME_BOT;
                return await sock.sendMessage(groupJid, { text: t, mentions: [mentionJid] }, { quoted: msg });
            }

            /* ---------- مفيش محذوف ---------- */
            if (userMessages.length === 0) {
                let t = `${FRAME_TOP}\n\n`;
                t += `*📭 لا يوجد شيء مسجّل*\n\n`;
                t += `*⌯ العضو:* @${targetDigits}\n\n`;
                t += `${SEP}\n\n`;
                t += `الرادار بيسجّل من لحظة تشغيل البوت، وبيمسك *حذف للجميع* بس.\n\n`;
                t += FRAME_BOT;
                return await sock.sendMessage(groupJid, { text: t, mentions: [mentionJid] }, { quoted: msg });
            }

            /* ---------- استرجاع ---------- */
            if (mode !== 'default') {
                let selected;
                if (mode === 'all') selected = userMessages;
                else if (mode === 'media') selected = userMessages.filter(i => MEDIA_TYPES.has(i.type));
                else selected = userMessages.filter(i => i.type === mode);

                if (selected.length === 0) {
                    const { lines } = countsOf(userMessages);
                    const what = mode === 'all' ? 'حاجة' : mode === 'media' ? 'ميديا' : TYPES[mode].name;
                    let t = `${FRAME_TOP}\n\n`;
                    t += `*📭 مفيش ${what} محذوفة للعضو* @${targetDigits}\n\n`;
                    t += `${SEP}\n\n`;
                    t += `*⌯ المسجّل عنده:*\n${lines.join('\n')}\n\n`;
                    t += FRAME_BOT;
                    return await sock.sendMessage(groupJid, { text: t, mentions: [mentionJid] }, { quoted: msg });
                }

                const list = selected.slice(-MAX_RESTORE);
                let head = `${FRAME_TOP}\n\n`;
                head += `*🚀 جاري الاسترجاع*\n\n`;
                head += `*⌯ العضو:* @${targetDigits}\n`;
                head += `*⌯ العدد:* ${list.length}`;
                if (selected.length > list.length) head += ` من ${selected.length}`;
                head += `\n\n${FRAME_BOT}`;
                await sock.sendMessage(groupJid, { text: head, mentions: [mentionJid] }, { quoted: msg });

                let textBuf = [];
                const flush = async () => {
                    if (!textBuf.length) return;
                    const out = textBuf.join('\n' + SEP + '\n');
                    textBuf = [];
                    await sock.sendMessage(groupJid, { text: out }).catch(() => {});
                    await sleep(SEND_DELAY);
                };

                for (const item of list) {
                    const isRestorable = MEDIA_TYPES.has(item.type) || item.type === 'contactMessage' || item.type === 'locationMessage';

                    if (!isRestorable) {
                        if (item.type === 'unsupported') {
                            textBuf.push(`*⌛ ${item.time}*\n🔇 رسالة غير مدعومة، مش هقدر أسترجعها.`);
                        } else {
                            textBuf.push(`*⌛ ${item.time}*\n${item.content || ''}`);
                        }
                        continue;
                    }

                    await flush();
                    let ok = false;
                    try { ok = await resendItem(sock, groupJid, item); } catch (e) { console.error('[رادار] فشل إرسال:', item.type, e.message); }
                    if (!ok) {
                        const t = TYPES[item.type] || TYPES.text;
                        textBuf.push(`*⌛ ${item.time}*\n${t.icon} ${t.name} محذوف، ما اتحفظش.${item.content ? '\n' + item.content : ''}`);
                    } else {
                        await sleep(SEND_DELAY);
                    }
                }
                await flush();
                return;
            }

            /* ---------- السجل + زرين ---------- */
            const { lines, lost } = countsOf(userMessages);
            const prefixFor = (i) => (i.type === 'text' || MEDIA_TYPES.has(i.type)) ? `${(TYPES[i.type] || TYPES.text).icon} ` : '';
            const textItems = userMessages
                .filter(i => i.content && (!MEDIA_TYPES.has(i.type) || !hasFile(i)))
                .slice(-MAX_TEXT_LINES);
            const unsupported = userMessages.filter(i => i.type === 'unsupported').length;

            let summary = `${FRAME_TOP}\n\n`;
            summary += `*👤 العضو:* @${targetDigits}\n`;
            summary += `*📊 الإجمالي:* ${userMessages.length}\n\n`;
            summary += `${SEP}\n\n`;
            summary += `*⌯ المحتوى:*\n${lines.join('\n')}\n`;
            if (lost) summary += `\n⚠️ منهم ${lost} ملف ما اتحفظش (كبير أو فشل تحميل).\n`;
            if (unsupported) summary += `🔇 ${unsupported} رسالة غير مدعومة.\n`;
            summary += `\n${SEP}\n\n`;

            if (textItems.length) {
                summary += `*⌯ آخر النصوص:*\n\n`;
                textItems.forEach((item) => {
                    summary += `*⌛ ${item.time}*\n`;
                    summary += `${prefixFor(item)}${item.content}\n`;
                    summary += `${SEP}\n`;
                });
            } else {
                summary += `*⌯ آخر النصوص:* مفيش.\n`;
            }

            summary += `\n${FRAME_BOT}`;

            const buttons = [
                { display_text: '🗑️ المحذوف', id: `${P()}المحذوف كل ${targetDigits}` },
                { display_text: '🎬 المحذوف ميديا', id: `${P()}المحذوف ميديا ${targetDigits}` }
            ];

            const sent = await sendInteractive(sock, groupJid, summary, buttons, [mentionJid]).catch(() => false);
            if (!sent) {
                await sock.sendMessage(groupJid, { text: summary, mentions: [mentionJid] }).catch(() => {});
            }

        } catch (err) {
            console.error('[رادار] خطأ:', err);
            await sock.sendMessage(msg.key.remoteJid, { text: '❌ حصل خطأ في أمر المحذوف.' }, { quoted: msg }).catch(() => {});
        }
    }
};
