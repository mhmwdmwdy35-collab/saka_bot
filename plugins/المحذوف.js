const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const baileys = require('@whiskeysockets/baileys');

// النخبة: بنقراها بأي شكل متصدّر من elite.js (isElite أو eliteNumbers) وبشكل حيّ (مش نسخة وقت التحميل)
const eliteMod = (() => { try { return require('../haykala/elite') || {}; } catch (e) { return {}; } })();
function isElite(num) {
    const n = String(num || '').replace(/[^0-9]/g, '');
    if (!n) return false;
    if (typeof eliteMod.isElite === 'function') {
        try { if (eliteMod.isElite(n)) return true; } catch (e) {}
    }
    const list = Array.isArray(eliteMod.eliteNumbers) ? eliteMod.eliteNumbers : (Array.isArray(eliteMod) ? eliteMod : []);
    return list.some(x => String(x).replace(/[^0-9]/g, '') === n);
}

const { downloadContentFromMessage, proto, generateWAMessageFromContent } = baileys;

let config = {};
try { config = require('../config') || {}; } catch (e) { config = {}; }
const P = () => (config.prefix || '.');

// لو DELETED_DIR موجود (Railway Volume) الداتا بتتحفظ فيه، وإلا في فولدر data
const dataDir = process.env.DELETED_DIR || path.join(__dirname, '..', 'data');
const mediaCacheDir = path.join(dataDir, 'media_cache');
const deletedFile = path.join(dataDir, 'deletedMessages.json');
const liveCacheFile = path.join(dataDir, 'liveCache.json');
const revokedFile = path.join(dataDir, 'revokedIds.json');

/* ================= الإعدادات ================= */
// الصلاحية: elite (الافتراضي) = النخبة والمطور بس | all = أي حد (من Railway: RADAR_ACCESS=all)
const ACCESS = String(process.env.RADAR_ACCESS || 'elite').toLowerCase();

const WRAPPERS = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'documentWithCaptionMessage'];
const MAX_MEDIA_BYTES = 30 * 1024 * 1024;
const MAX_LIVE = 3000;                    // أقصى عدد رسايل في الكاش الحي
const LIVE_MAX_AGE = 72 * 60 * 60 * 1000; // الكاش الحي بيتنضّف بعد 72 ساعة
const MAX_REVOKED = 5000;
const MAX_PER_USER = 400;                 // أقصى عدد عناصر محفوظة لكل عضو
const MAX_STORED_TEXT = 4000;
const SAVE_DELAY = 5000;
const PENDING_WAIT_MS = 8000;             // أقصى انتظار لتحميل ميديا لسه شغال وقت الحذف
const DL_TRIES = 3;                       // محاولات تحميل الميديا
const GHOST_WAIT_MS = Number(process.env.RADAR_GHOST_MS) || 15000;  // الانتظار قبل ما نعتبرها "حُذفت لحظياً"
const MEDIA_PAGE = 8;                     // عدد عناصر الميديا في كل ضغطة
const TEXT_PAGE_ITEMS = 5;                // أقصى عدد نصوص في الصفحة
const TEXT_PAGE_CHARS = 600;              // أقصى طول للنصوص في الصفحة
const TEXT_CUT = 240;                     // أقصى طول للنص الواحد
const SEND_DELAY = 700;

/* ================= التصميم (SAKA BOT) ================= */
const BRAND = '𝑺𝑨𝑲𝑨 𝑩𝑶𝑻';
const LINE = '⛩️━━━━━━━━━━━━━━━⛩️';
const FRAME_TOP = `${LINE}\n🕸  *𝑺𝑨𝑲𝑨 𝑩𝑶𝑻*  🕸\n🛡️ *رادار المحذوفات*\n${LINE}`;
const FRAME_BOT = `${LINE}\n> 🕸 *𝑺𝑨𝑲𝑨 𝑩𝑶𝑻 — ظِلٌّ لَا يَنَامُ*`;
const SEP = '┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈';
const DOT = '❯';
const TITLE = '❖';

// أبيات من تأليفي (ضيف أو غيّر براحتك)
const POEMS = [
    ['يَمْحُو ٱلْأَنَامُ وَسَاكَا لَا يَنْسَى', 'فَٱلظِّلُّ يَحْفَظُ مَا جَرَى وَمَضَى'],
    ['مَا غَابَ عَنْ عَيْنِ ٱلْوَرَى لَمْ يَغِبْ', 'عَنْ ظِلِّ سَاكَا، وَٱلْحَقِيقَةُ تَبْقَى'],
    ['ٱكْتُبْ وَٱمْحُ كَمَا تَشَاءُ، فَإِنَّنِي', 'أَرَى ٱلَّذِي أَخْفَيْتَهُ فِي ٱلظُّلُمَاتِ'],
    ['صَمْتُهُ ذَاكِرَةٌ لَا تَنَامُ', 'وَظِلُّهُ شَاهِدٌ لَا يُخْدَعُ'],
    ['كُلُّ سِرٍّ مَرَّ مِنْ هُنَا', 'لَهُ فِي دَفْتَرِ ٱلظِّلِّ مَكَانٌ'],
    ['مَنْ حَذَفَ ٱلْقَوْلَ ظَنَّ أَنْ قَدْ نَجَا', 'وَٱلظِّلُّ يَضْحَكُ وَيَرْوِي ٱلْحِكَايَةَ']
];
const poem = () => {
    const p = POEMS[Math.floor(Math.random() * POEMS.length)];
    return `❝ ${p[0]} ❞\n❝ ${p[1]} ❞`;
};

const TYPES = {
    text:            { icon: '💬', name: 'نصوص' },
    pollMessage:     { icon: '📊', name: 'استطلاعات' },
    imageMessage:    { icon: '🖼️', name: 'صور' },
    videoMessage:    { icon: '🎥', name: 'فيديوهات' },
    audioMessage:    { icon: '🎙️', name: 'صوتيات' },
    stickerMessage:  { icon: '🎭', name: 'ستيكرات' },
    documentMessage: { icon: '📎', name: 'ملفات' },
    contactMessage:  { icon: '👤', name: 'جهات اتصال' },
    locationMessage: { icon: '📍', name: 'مواقع' },
    unsupported:     { icon: '🔇', name: 'غير مدعومة' },
    ghost:           { icon: '🕳️', name: 'حُذفت لحظياً' }
};

const MEDIA_GROUPS = {
    imageMessage:    { icon: '🖼️', name: 'صور',          alias: 'صور',   types: ['imageMessage'] },
    videoMessage:    { icon: '🎥', name: 'فيديوهات',     alias: 'فيديو', types: ['videoMessage'] },
    audioMessage:    { icon: '🎙️', name: 'صوتيات',      alias: 'صوت',   types: ['audioMessage'] },
    stickerMessage:  { icon: '🎭', name: 'ستيكرات',      alias: 'ستيكر', types: ['stickerMessage'] },
    documentMessage: { icon: '📎', name: 'ملفات',        alias: 'ملفات', types: ['documentMessage'] },
    other:           { icon: '📍', name: 'جهات ومواقع',  alias: 'اخري',  types: ['contactMessage', 'locationMessage'] }
};
const ALL_MEDIA_TYPES = new Set(Object.values(MEDIA_GROUPS).flatMap(g => g.types));
const FILE_TYPES = new Set(['imageMessage', 'videoMessage', 'audioMessage', 'stickerMessage', 'documentMessage']);
const TEXT_TYPES = new Set(['text', 'pollMessage']);

const ALIASES = {
    imageMessage:    ['صور', 'صوره', 'صورة'],
    videoMessage:    ['فيديو', 'فيديوهات', 'ڤيديو', 'فديو'],
    audioMessage:    ['صوت', 'فويس', 'فويسات', 'صوتيات', 'ڤويس', 'صوتي'],
    stickerMessage:  ['ستيكر', 'استيكر', 'ستيكرات', 'استيكرات', 'ملصق', 'ملصقات'],
    documentMessage: ['ملف', 'ملفات'],
    other:           ['اخري', 'اخرى', 'جهات', 'مواقع', 'موقع']
};

const norm = s => String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
const dg = j => String(j || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const cut = (s, n) => {
    s = String(s || '').replace(/\n{3,}/g, '\n\n').trim();
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
};

const ALIAS_MAP = {};
for (const [k, list] of Object.entries(ALIASES)) for (const a of list) ALIAS_MAP[norm(a)] = k;

try { fs.mkdirSync(mediaCacheDir, { recursive: true }); } catch (e) {}

/* ================= ملفات JSON ================= */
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
        const tmp = `${filePath}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(data), 'utf8');
        fs.renameSync(tmp, filePath);
    } catch (e) {
        console.error('[رادار] فشل الحفظ:', e.message);
    }
}

/* ================= الكاش الحي ================= */
let liveCache = readJson(liveCacheFile);
let saveTimer = null;
let inserts = 0;

function flushLive() { saveTimer = null; writeJson(liveCacheFile, liveCache); }
function scheduleLiveSave() { if (!saveTimer) saveTimer = setTimeout(flushLive, SAVE_DELAY); }

function pruneLive() {
    const now = Date.now();
    let changed = false;
    for (const [id, e] of Object.entries(liveCache)) {
        if (e && e.ts && now - e.ts > LIVE_MAX_AGE) { delete liveCache[id]; changed = true; }
    }
    const keys = Object.keys(liveCache);
    if (keys.length > MAX_LIVE) {
        for (const k of keys.slice(0, keys.length - MAX_LIVE)) delete liveCache[k];
        changed = true;
    }
    if (changed) scheduleLiveSave();
}
pruneLive();
setInterval(pruneLive, 30 * 60 * 1000).unref();

// أرقام الرسايل اللي اتسجلت كمحذوفة (عشان ما تتسجلش تاني لو الحدث اتكرر)
const revokedList = readJson(revokedFile, []);
const revoked = new Set(Array.isArray(revokedList) ? revokedList : []);
let revokedTimer = null;
function markRevoked(id) {
    revoked.add(id);
    if (revokedTimer) return;
    revokedTimer = setTimeout(() => {
        revokedTimer = null;
        writeJson(revokedFile, [...revoked].slice(-MAX_REVOKED));
    }, 3000);
}

const pending = new Map();         // تحميلات الميديا الجارية
const saving = new Set();          // رسايل بتتسجّل دلوقتي (عشان ما تتسجلش مرتين)
const earlyRevokes = new Map();    // إشعارات حذف وصلت قبل الرسالة نفسها

function removeFiles(it) {
    for (const f of [it?.mediaFileName, it?.thumbFileName]) {
        if (f) { try { fs.unlinkSync(path.join(mediaCacheDir, f)); } catch (e) {} }
    }
}

// تنظيف الميديا القديمة (كل ساعة، أكتر من 72 ساعة)
function purgeOldMedia() {
    try {
        const now = Date.now();
        for (const file of fs.readdirSync(mediaCacheDir)) {
            const fp = path.join(mediaCacheDir, file);
            if (now - fs.statSync(fp).mtimeMs > LIVE_MAX_AGE) fs.unlinkSync(fp);
        }
    } catch (e) {}
}
setTimeout(purgeOldMedia, 4000);
setInterval(purgeOldMedia, 60 * 60 * 1000).unref();

/* ================= أدوات الرسائل ================= */
function unwrap(message) {
    let inner = message;
    let changed = true;
    while (changed) {
        changed = false;
        for (const w of WRAPPERS) {
            if (inner?.[w]?.message) { inner = inner[w].message; changed = true; }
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

// الميديا اللي بتتمسح بسرعة ممكن أول محاولة تفشل، فبنعيد
async function downloadWithRetry(media) {
    let lastErr = null;
    for (let i = 0; i < DL_TRIES; i++) {
        try {
            const b = await downloadBuffer(media);
            if (b) return b;
        } catch (e) { lastErr = e; }
        if (i < DL_TRIES - 1) await sleep(400 * (i + 1));
    }
    if (lastErr) throw lastErr;
    return null;
}

/* ================= التسجيل ================= */
// بيكتب العنصر في سجل العضو (بدون أي await بين القراءة والكتابة عشان ما يحصلش تضارب)
function commitEntry(chatId, storageKey, entry) {
    const data = readJson(deletedFile);
    if (!data[chatId]) data[chatId] = {};
    if (!data[chatId][storageKey]) data[chatId][storageKey] = [];

    let list = data[chatId][storageKey];
    list.push(entry);
    if (list.length > MAX_PER_USER) {
        for (const old of list.slice(0, list.length - MAX_PER_USER)) removeFiles(old);
        list = list.slice(-MAX_PER_USER);
    }
    data[chatId][storageKey] = list;
    writeJson(deletedFile, data);
}

async function saveDeleted(msgId) {
    if (!msgId || revoked.has(msgId) || saving.has(msgId)) return;
    const cached = liveCache[msgId];
    if (!cached) return;

    saving.add(msgId);
    try {
        markRevoked(msgId);                           // نعلّم فوراً عشان الأحداث المكررة

        // لو الميديا لسه بتتحمّل، استنى (لحد 8 ثواني)
        const p = pending.get(msgId);
        if (p) await Promise.race([p, sleep(PENDING_WAIT_MS)]);

        delete liveCache[msgId];
        scheduleLiveSave();

        const { chatId, storageKey, ...rest } = cached;
        commitEntry(chatId, storageKey, { id: msgId, ...rest });
        console.log(`[رادار] تم تسجيل محذوف (${rest.type}) من ${storageKey}${rest.mediaFileName ? ' (مع ملف)' : (rest.thumbFileName ? ' (مصغّرة فقط)' : '')}`);
    } finally {
        saving.delete(msgId);
    }
}

// إشعار حذف وصل: لو الرسالة متسجلة نسجّلها، لو لسه ما وصلتش نستناها (ولو ما وصلتش نسجّل "حُذفت لحظياً")
function queueRevoke(id, key, name) {
    if (!id || revoked.has(id) || saving.has(id)) return;
    if (liveCache[id]) { saveDeleted(id).catch(e => console.error('[رادار]', e.message)); return; }
    if (earlyRevokes.has(id)) return;
    if (!key?.remoteJid || !String(key.remoteJid).endsWith('@g.us')) return;

    const info = { chatId: key.remoteJid, participant: key.participant, alt: key.participantAlt, name: name || '' };
    info.timer = setTimeout(() => commitGhost(id), GHOST_WAIT_MS);
    if (info.timer.unref) info.timer.unref();
    earlyRevokes.set(id, info);
}

function commitGhost(id) {
    const info = earlyRevokes.get(id);
    if (!info) return;
    earlyRevokes.delete(id);
    if (revoked.has(id) || liveCache[id]) return;

    const who = info.participant || info.alt;
    if (!who) return;
    markRevoked(id);

    const ids = [...new Set([dg(info.participant), dg(info.alt)].filter(Boolean))];
    const pn = [info.alt, info.participant].find(x => String(x || '').endsWith('@s.whatsapp.net'));
    const storageKey = (dg(pn) || dg(who)) + '@s.whatsapp.net';
    commitEntry(info.chatId, storageKey, {
        id,
        ids,
        name: info.name,
        jid: dg(who) + (String(who).includes('@lid') ? '@lid' : '@s.whatsapp.net'),
        type: 'ghost',
        content: '',
        mediaFileName: null,
        lost: false,
        time: new Date().toLocaleString('ar-EG', { timeZone: 'Africa/Cairo' }),
        ts: Date.now()
    });
    console.log(`[رادار] تم تسجيل حذف لحظي (الرسالة ما وصلتش للبوت) من ${storageKey}`);
}

async function handleIncoming(m, type) {
    // رسالة حذف (REVOKE)
    const revoke = m?.message?.protocolMessage;
    if (revoke && (revoke.type === 0 || revoke.type === 'REVOKE') && revoke.key?.id) {
        if (m.key?.fromMe) return;
        queueRevoke(revoke.key.id, {
            remoteJid: revoke.key.remoteJid || m.key?.remoteJid,
            participant: revoke.key.participant || m.key?.participant,
            participantAlt: revoke.key.participantAlt || m.key?.participantAlt
        }, m.pushName);
        return;
    }

    // نخزّن الرسايل الجديدة بس (مش اللي بتتبعت تاني من السجل القديم)
    if (type && type !== 'notify') return;
    if (!m?.message || m.key?.fromMe) return;
    const chatId = m.key.remoteJid;
    if (!chatId || !chatId.endsWith('@g.us')) return;
    const id = m.key.id;
    if (!id || revoked.has(id) || liveCache[id]) return;

    // كل أرقام صاحب الرسالة (LID والتليفون) عشان نلمّ سجله كله مهما اتبعت بأنهي شكل
    const rawSender = m.key.participant || m.participant || chatId;
    const ids = [...new Set([dg(m.key.participant), dg(m.key.participantAlt), dg(m.participant)].filter(Boolean))];
    const pnJid = [m.key.participantAlt, m.key.participant, m.participant].find(x => String(x || '').endsWith('@s.whatsapp.net'));
    const storageKey = (dg(pnJid) || dg(rawSender)) + '@s.whatsapp.net';
    const mentionJid = dg(rawSender) + (String(rawSender).includes('@lid') ? '@lid' : '@s.whatsapp.net');

    const c = unwrap(m.message);
    const media = getMedia(c);
    const extra = media ? null : getExtra(c);
    const text = c.conversation || c.extendedTextMessage?.text || '';
    const caption = c.imageMessage?.caption || c.videoMessage?.caption || c.documentMessage?.caption || c.ptvMessage?.caption || '';
    const content = String(text || caption || (extra ? extra.content : '')).slice(0, MAX_STORED_TEXT);

    if (process.env.RADAR_DEBUG === '1' && !content) {
        let raw = '';
        try { raw = JSON.stringify(m.message, (k, v) => (v && v.type === 'Buffer') ? '[buf]' : v).slice(0, 1500); } catch (e) {}
        console.log('[رادار-تشخيص] خارجي:', Object.keys(m.message || {}).join(','), '| خام:', raw);
    }

    let kind = media ? media.type : (extra ? extra.type : (content ? 'text' : null));
    if (!kind) {
        // رسالة وصلت من غير أي محتوى مقروء (غالباً ستيكر بصوت): نسجّلها كـ "غير مدعومة"
        const keys = Object.keys(c).filter(k => k !== 'senderKeyDistributionMessage');
        if (keys.length === 1 && keys[0] === 'messageContextInfo') kind = 'unsupported';
    }
    if (!kind) return;

    const entry = {
        chatId,
        storageKey,
        ids,
        name: m.pushName || '',
        jid: mentionJid,
        type: kind,
        content,
        mediaFileName: null,
        thumbFileName: null,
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

    // نسجّل في الكاش فوراً (قبل أي await) عشان لو الحذف وصل في نفس اللحظة يلاقيها
    liveCache[id] = entry;
    if (++inserts % 50 === 0) pruneLive();
    scheduleLiveSave();

    if (media) {
        // حجم الملف ممكن يجي كـ Long مش رقم، فنحوّله كنص الأول
        const size = Number(String(media.obj.fileLength ?? 0)) || 0;
        const thumb = (media.type === 'imageMessage' || media.type === 'videoMessage') && media.obj.jpegThumbnail
            ? media.obj.jpegThumbnail : null;

        const saveThumb = () => {
            try {
                if (!thumb) return;
                const tb = Buffer.from(thumb);
                if (tb.length < 100) return;
                const tf = `thumb_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.jpg`;
                fs.writeFileSync(path.join(mediaCacheDir, tf), tb);
                entry.thumbFileName = tf;
            } catch (e) {}
        };

        if (size <= MAX_MEDIA_BYTES) {
            const job = (async () => {
                try {
                    const buffer = await downloadWithRetry(media);
                    if (buffer) {
                        const fileName = `elite_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.bin`;
                        fs.writeFileSync(path.join(mediaCacheDir, fileName), buffer);
                        entry.mediaFileName = fileName;
                    } else {
                        entry.lost = true;
                        saveThumb();
                    }
                } catch (e) {
                    entry.lost = true;
                    saveThumb();
                    console.error('[رادار] فشل تحميل الميديا:', media.type, e.message);
                } finally {
                    scheduleLiveSave();
                    pending.delete(id);
                }
            })();
            pending.set(id, job);
        } else {
            entry.lost = true;
            saveThumb();
            scheduleLiveSave();
        }
    }

    // لو إشعار الحذف كان سبق الرسالة، نسجّلها دلوقتي (بعد ما التحميل بدأ)
    const early = earlyRevokes.get(id);
    if (early) {
        clearTimeout(early.timer);
        earlyRevokes.delete(id);
        saveDeleted(id).catch(e => console.error('[رادار]', e.message));
    }
}

/* ================= تشغيل المراقبة (مرة واحدة لكل اتصال) ================= */
function startListener(sock) {
    const ev = sock?.ev;
    if (!ev) return;
    globalThis.__radarEvs = globalThis.__radarEvs || new WeakSet();
    if (globalThis.__radarEvs.has(ev)) return;
    globalThis.__radarEvs.add(ev);

    // من غير await: كل رسالة بتتعالج لوحدها وما بتستناش اللي قبلها (التسجيل في الكاش بيحصل فوراً)
    ev.on('messages.upsert', ({ messages, type }) => {
        for (const m of messages || []) {
            handleIncoming(m, type).catch(e => console.error('[رادار]', e.message));
        }
    });

    ev.on('messages.update', (updates) => {
        for (const u of updates || []) {
            try {
                const stub = u.update?.messageStubType;
                const isRevoked = stub === 1 || stub === 'REVOKE' || u.update?.message === null;
                if (isRevoked && u.key?.id && !u.key.fromMe) queueRevoke(u.key.id, u.key, '');
            } catch (e) {}
        }
    });

    console.log('[رادار] تم تشغيل مراقبة المحذوفات');
}

/* ================= الصلاحية والهوية ================= */
const metaCache = new Map();
async function getMeta(sock, jid) {
    const hit = metaCache.get(jid);
    if (hit && Date.now() - hit.t < 60000) return hit.meta;
    try {
        const meta = await sock.groupMetadata(jid);
        metaCache.set(jid, { t: Date.now(), meta });
        return meta;
    } catch (e) {
        return hit ? hit.meta : null;
    }
}

// بيوسّع هوية رقم (LID <-> رقم التليفون) من بيانات الجروب
async function resolveIds(sock, groupJid, digits) {
    const set = new Set(Array.isArray(digits) ? digits : [digits]);
    const meta = await getMeta(sock, groupJid);
    for (const p of meta?.participants || []) {
        const f = [p.id, p.lid, p.phoneNumber, p.jid].map(dg).filter(Boolean);
        if (f.some(x => set.has(x))) f.forEach(x => set.add(x));
    }
    return set;
}

async function isAllowed(sock, msg, jid) {
    if (ACCESS === 'all') return true;
    if (msg.key.fromMe) return true;
    const first = [dg(msg.key.participant), dg(msg.key.participantAlt)].filter(Boolean);
    if (!first.length) return false;
    const ids = await resolveIds(sock, jid, first);
    const owners = (config.owners || []).map(dg).filter(Boolean);
    return [...ids].some(n => owners.includes(n) || isElite(n));
}

/* ================= الاستعلام (جمع السجل) ================= */
// بيلمّ سجل العضو من كل المفاتيح اللي ممكن يكون اتسجّل تحتها
function matches(it, keyDigits, set, tails) {
    if (Array.isArray(it.ids) && it.ids.length) return it.ids.some(x => set.has(x));
    return set.has(keyDigits) || (keyDigits.length >= 9 && tails.includes(keyDigits.slice(-9)));
}

function collect(groupJid, set) {
    const data = readJson(deletedFile)[groupJid] || {};
    const tails = [...set].filter(x => x.length >= 9).map(x => x.slice(-9));
    const out = [];
    const seen = new Set();
    for (const [key, list] of Object.entries(data)) {
        const kd = dg(key);
        for (const it of list || []) {
            if (!matches(it, kd, set, tails)) continue;
            if (it.id) { if (seen.has(it.id)) continue; seen.add(it.id); }
            out.push(it);
        }
    }
    out.sort((a, b) => (a.ts || 0) - (b.ts || 0));
    return out;
}

function clearFor(groupJid, set) {
    const all = readJson(deletedFile);
    const data = all[groupJid] || {};
    const tails = [...set].filter(x => x.length >= 9).map(x => x.slice(-9));
    let removed = 0;
    for (const key of Object.keys(data)) {
        const kd = dg(key);
        const keep = [];
        for (const it of data[key] || []) {
            if (matches(it, kd, set, tails)) { removed++; removeFiles(it); }
            else keep.push(it);
        }
        data[key] = keep;
    }
    all[groupJid] = data;
    writeJson(deletedFile, all);
    return removed;
}

const hasFile = (it) => !!(it.mediaFileName && fs.existsSync(path.join(mediaCacheDir, it.mediaFileName)));
const hasThumb = (it) => !!(it.thumbFileName && fs.existsSync(path.join(mediaCacheDir, it.thumbFileName)));
const readFileSafe = (name) => {
    try {
        if (!name) return null;
        const fp = path.join(mediaCacheDir, name);
        if (!fs.existsSync(fp)) return null;
        const buf = fs.readFileSync(fp);
        return buf.length ? buf : null;
    } catch (e) { return null; }
};

function fmtTime(it) {
    if (it.ts) {
        try {
            return new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' }).format(new Date(it.ts));
        } catch (e) {}
    }
    return it.time || '';
}

function summarize(items) {
    const texts = items.filter(i => TEXT_TYPES.has(i.type));
    const groups = {};
    let lost = 0;
    let thumbs = 0;
    let unsupported = 0;
    let ghosts = 0;
    for (const i of items) {
        if (i.type === 'unsupported') { unsupported++; continue; }
        if (i.type === 'ghost') { ghosts++; continue; }
        for (const [k, g] of Object.entries(MEDIA_GROUPS)) {
            if (g.types.includes(i.type)) {
                (groups[k] = groups[k] || []).push(i);
                if (FILE_TYPES.has(i.type) && !hasFile(i)) {
                    if (hasThumb(i)) thumbs++; else lost++;
                }
            }
        }
    }
    const mediaCount = Object.values(groups).reduce((n, l) => n + l.length, 0);
    return { texts, groups, mediaCount, lost, thumbs, unsupported, ghosts };
}

/* ================= الإرسال ================= */
// رسالة عادية (linkPreview: عشان تفضل نص عادي حتى لو فيه أزرار تلقائية في الهاندلر)
function plain(sock, jid, text, mentions, quoted) {
    return sock.sendMessage(jid, { text, mentions: mentions || [], linkPreview: undefined }, quoted ? { quoted } : undefined);
}

const qr = (text, id) => ({ name: 'quick_reply', params: { display_text: text, id } });

function fallbackLines(buttons) {
    const out = [];
    for (const b of buttons) {
        if (b.name === 'quick_reply') out.push(`${b.params.display_text}: ${b.params.id}`);
        if (b.name === 'single_select') for (const s of b.params.sections) for (const r of s.rows) out.push(`${r.title}: ${r.id}`);
    }
    return out.join('\n');
}

async function sendFlow(sock, jid, text, buttons, mentions) {
    try {
        const interactive = {
            body: proto.Message.InteractiveMessage.Body.create({ text }),
            footer: proto.Message.InteractiveMessage.Footer.create({ text: BRAND }),
            nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
                buttons: buttons.map(b => ({ name: b.name, buttonParamsJson: JSON.stringify(b.params) }))
            }),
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
                tag: 'biz', attrs: {},
                content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: '1' }, content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }]
            }]
        });
        return true;
    } catch (e) {
        console.error('[رادار] فشل الأزرار، بيتبعت نص:', e.message);
        await plain(sock, jid, `${text}\n\n${fallbackLines(buttons)}`, mentions).catch(() => {});
        return false;
    }
}

/* ================= استرجاع عنصر ميديا ================= */
// بيرجّع: 'full' (الأصلي) | 'thumb' (مصغّرة بس) | false (مفيش)
async function resendItem(sock, jid, item) {
    const cap = `*🗑️ ${fmtTime(item)}*${item.viewOnce ? ' 👁️' : ''}${item.content ? '\n' + item.content : ''}\n> *𝑆𝐴𝐾𝐴 𝐵𝑂𝑇*`;

    if (item.type === 'contactMessage' && item.payload?.contacts?.length) {
        const withCard = item.payload.contacts.filter(x => x.vcard).map(x => ({ vcard: x.vcard }));
        if (withCard.length) {
            await sock.sendMessage(jid, { contacts: { displayName: item.payload.displayName || item.payload.contacts[0].displayName || 'جهة اتصال', contacts: withCard } });
            return 'full';
        }
        await plain(sock, jid, `*🗑️ ${fmtTime(item)}*\n${item.content}`);
        return 'full';
    }

    if (item.type === 'locationMessage' && item.payload && Number.isFinite(item.payload.lat) && Number.isFinite(item.payload.lng)) {
        await sock.sendMessage(jid, { location: { degreesLatitude: item.payload.lat, degreesLongitude: item.payload.lng, name: item.payload.name || undefined, address: item.payload.address || undefined } });
        return 'full';
    }

    if (!FILE_TYPES.has(item.type)) return false;
    const buf = readFileSafe(item.mediaFileName);

    if (!buf) {
        const tb = readFileSafe(item.thumbFileName);       // نسخة مصغّرة لو الأصلي ما اتحمّلش
        if (!tb) return false;
        await sock.sendMessage(jid, { image: tb, caption: `${cap}\n\n⚠️ *نسخة مصغّرة فقط* (الأصلي ما اتحمّلش قبل ما يتمسح)` });
        return 'thumb';
    }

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
    return 'full';
}

/* ================= الشاشات ================= */
const idOf = (c, rest) => `${P()}المحذوف ${rest} ${c.digits}`.replace(/\s+/g, ' ').trim();

function navButtons(c, { texts = true, media = true, home = true } = {}) {
    const b = [];
    if (texts) b.push(qr(`📝 النصوص (${c.s.texts.length})`, idOf(c, 'نصوص')));
    if (media) b.push(qr(`🎬 الميديا (${c.s.mediaCount})`, idOf(c, 'ميديا')));
    if (home) b.push(qr('🏠 الرئيسية', idOf(c, '')));
    return b;
}

const memberLine = (c) => `*⌁ العضو* ${DOT} ${c.tagText}${c.name ? ` (${cut(c.name, 18)})` : ''}`;

function sendHome(c) {
    const last = c.items[c.items.length - 1];
    let t = `${FRAME_TOP}\n\n${poem()}\n\n${SEP}\n\n`;
    t += `${memberLine(c)}\n`;
    t += `*⌁ الإجمالي* ${DOT} *${c.items.length}*`;
    if (last) t += `\n*⌁ آخر حذف* ${DOT} ${fmtTime(last)}`;
    t += `\n\n${SEP}\n\n`;
    t += `*${TITLE} المحتوى*\n\n`;
    t += `📝 *النصوص* ${DOT} ${c.s.texts.length}\n`;
    t += `🎬 *الميديا* ${DOT} ${c.s.mediaCount}`;
    const kinds = Object.entries(MEDIA_GROUPS).filter(([k]) => c.s.groups[k]);
    if (kinds.length) {
        t += `\n`;
        for (const [k, g] of kinds) t += `      ⌲ ${g.icon} ${g.name} ${DOT} ${c.s.groups[k].length}\n`;
    }
    if (c.s.thumbs) t += `\n🖼️ *${c.s.thumbs}* متاحين كنسخة مصغّرة بس`;
    if (c.s.lost) t += `\n⚠️ *${c.s.lost}* ملف ما اتحفظ`;
    if (c.s.ghosts) t += `\n🕳️ *${c.s.ghosts}* اتحذفت لحظياً (ما وصلتش للبوت)`;
    if (c.s.unsupported) t += `\n🔇 *${c.s.unsupported}* رسالة غير مدعومة`;
    t += `\n\n${SEP}\n\n*${DOT} اختار القسم من الأزرار تحت*\n\n${FRAME_BOT}`;
    return sendFlow(c.sock, c.jid, t, navButtons(c, { home: false }), [c.tagJid]);
}

function buildTextPages(texts) {
    const blocks = [...texts].reverse().map(it =>
        `*⌛ ${fmtTime(it)}*\n${it.type === 'pollMessage' ? '' : '💬 '}${cut(it.content, TEXT_CUT)}`);
    const pages = [];
    let cur = [];
    let len = 0;
    for (const b of blocks) {
        if (cur.length && (len + b.length > TEXT_PAGE_CHARS || cur.length >= TEXT_PAGE_ITEMS)) {
            pages.push(cur); cur = []; len = 0;
        }
        cur.push(b);
        len += b.length;
    }
    if (cur.length) pages.push(cur);
    return pages;
}

function showTexts(c, page) {
    const pages = buildTextPages(c.s.texts);
    if (!pages.length) {
        const t = `${FRAME_TOP}\n\n*📭 مفيش نصوص محذوفة*\n\n${memberLine(c)}\n\n${FRAME_BOT}`;
        return sendFlow(c.sock, c.jid, t, navButtons(c, { texts: false }), [c.tagJid]);
    }
    page = Math.min(Math.max(1, page || 1), pages.length);
    const blocks = pages[page - 1].slice().reverse();      // داخل الصفحة: من الأقدم للأحدث
    let t = `${FRAME_TOP}\n\n`;
    t += `*${TITLE} النصوص المحذوفة*  ⌁  *${page}* من *${pages.length}*\n`;
    t += `${memberLine(c)}\n\n${SEP}\n\n`;
    t += blocks.join(`\n\n${SEP}\n\n`);
    t += `\n\n${FRAME_BOT}`;

    const buttons = [];
    if (page < pages.length) buttons.push(qr('⏭️ الأقدم', idOf(c, `نصوص ${page + 1}`)));
    if (page > 1) buttons.push(qr('⏮️ الأحدث', idOf(c, `نصوص ${page - 1}`)));
    buttons.push(qr(`🎬 الميديا (${c.s.mediaCount})`, idOf(c, 'ميديا')));
    buttons.push(qr('🏠 الرئيسية', idOf(c, '')));
    return sendFlow(c.sock, c.jid, t, buttons, [c.tagJid]);
}

function sendMediaMenu(c) {
    const rows = [];
    for (const [k, g] of Object.entries(MEDIA_GROUPS)) {
        const n = c.s.groups[k]?.length || 0;
        if (n) rows.push({ title: cut(`${g.icon} ${g.name} (${n})`, 24), description: `استرجاع آخر ${Math.min(MEDIA_PAGE, n)}`, id: idOf(c, `ميديا ${g.alias}`) });
    }
    if (!rows.length) {
        const t = `${FRAME_TOP}\n\n*📭 مفيش ميديا محذوفة*\n\n${memberLine(c)}\n\n${FRAME_BOT}`;
        return sendFlow(c.sock, c.jid, t, navButtons(c, { media: false }), [c.tagJid]);
    }
    rows.push({ title: cut(`📦 كل الميديا (${c.s.mediaCount})`, 24), description: 'كل الأنواع بالترتيب', id: idOf(c, 'ميديا الكل') });

    let t = `${FRAME_TOP}\n\n`;
    t += `*${TITLE} الميديا المحذوفة*\n${memberLine(c)}\n\n${SEP}\n\n`;
    for (const [k, g] of Object.entries(MEDIA_GROUPS)) {
        if (c.s.groups[k]) t += `${g.icon} *${g.name}* ${DOT} ${c.s.groups[k].length}\n`;
    }
    if (c.s.thumbs) t += `\n🖼️ *${c.s.thumbs}* متاحين كنسخة مصغّرة بس`;
    if (c.s.lost) t += `\n⚠️ *${c.s.lost}* ملف ما اتحفظ`;
    t += `\n\n${SEP}\n\n*${DOT} اختار النوع من الأزرار تحت*\n\n${FRAME_BOT}`;

    const buttons = [
        { name: 'single_select', params: { title: '🎬 اختار النوع', sections: [{ title: 'نوع الميديا', rows }] } },
        qr(`📝 النصوص (${c.s.texts.length})`, idOf(c, 'نصوص')),
        qr('🏠 الرئيسية', idOf(c, ''))
    ];
    return sendFlow(c.sock, c.jid, t, buttons, [c.tagJid]);
}

const restoring = new Set();

async function restoreMedia(c, key, page) {
    const g = key === 'media' ? null : MEDIA_GROUPS[key];
    const selected = c.items.filter(i => g ? g.types.includes(i.type) : ALL_MEDIA_TYPES.has(i.type));
    const title = g ? `${g.icon} ${g.name}` : '📦 كل الميديا';
    const alias = g ? g.alias : 'الكل';

    if (!selected.length) {
        const t = `${FRAME_TOP}\n\n*📭 مفيش ${g ? g.name : 'ميديا'} محذوفة*\n\n${memberLine(c)}\n\n${FRAME_BOT}`;
        return sendFlow(c.sock, c.jid, t, navButtons(c, { media: true }), [c.tagJid]);
    }

    if (restoring.has(c.jid)) return plain(c.sock, c.jid, '⏳ فيه استرجاع شغال في الجروب ده، استنى يخلص.', [], c.quoted);
    restoring.add(c.jid);

    try {
        const pages = Math.ceil(selected.length / MEDIA_PAGE);
        page = Math.min(Math.max(1, page || 1), pages);
        const end = selected.length - (page - 1) * MEDIA_PAGE;       // الصفحة 1 = الأحدث
        const start = Math.max(0, end - MEDIA_PAGE);
        const batch = selected.slice(start, end);

        let head = `${FRAME_TOP}\n\n*🚀 جاري استرجاع ${title}*\n${memberLine(c)}\n`;
        head += `*⌁ العدد* ${DOT} ${batch.length} من ${selected.length}   *⌁ الصفحة* ${DOT} ${page}/${pages}\n\n${FRAME_BOT}`;
        await plain(c.sock, c.jid, head, [c.tagJid], c.quoted);

        const failed = [];
        let sent = 0;
        let thumbsSent = 0;
        for (const item of batch) {
            let r = false;
            try { r = await resendItem(c.sock, c.jid, item); } catch (e) { console.error('[رادار] فشل إرسال:', item.type, e.message); }
            if (r) { sent++; if (r === 'thumb') thumbsSent++; await sleep(SEND_DELAY); }
            else failed.push(item);
        }

        if (failed.length) {
            const lines = failed.map(i => `${(TYPES[i.type] || TYPES.text).icon} ${fmtTime(i)}`).join('\n');
            await plain(c.sock, c.jid, `*⚠️ ما اتحفظش (${failed.length}):*\n${lines}\n\nالسبب: حجمه كبير أو فشل التحميل أو اتمسح من الذاكرة.`);
        }

        let t = `${FRAME_TOP}\n\n*✅ تم استرجاع ${sent} من ${batch.length}*\n${memberLine(c)}\n`;
        if (thumbsSent) t += `\n🖼️ ${thumbsSent} منهم نسخة مصغّرة بس`;
        if (start > 0) t += `\n📂 فيه ${start} أقدم لسه.`;
        t += `\n\n${FRAME_BOT}`;
        const buttons = [];
        if (start > 0) buttons.push(qr('⏭️ الأقدم', idOf(c, `ميديا ${alias} ${page + 1}`)));
        buttons.push(qr('🎬 قايمة الميديا', idOf(c, 'ميديا')));
        buttons.push(qr(`📝 النصوص (${c.s.texts.length})`, idOf(c, 'نصوص')));
        buttons.push(qr('🏠 الرئيسية', idOf(c, '')));
        return await sendFlow(c.sock, c.jid, t, buttons, [c.tagJid]);
    } finally {
        restoring.delete(c.jid);
    }
}

/* ================= قراءة الأمر ================= */
function parseArgs(tokens) {
    let explicit = '';
    let page = 1;
    const words = [];
    for (const raw of tokens) {
        const s = String(raw).trim();
        if (!s) continue;
        if (/^\d+$/.test(s)) {
            if (s.length >= 7) explicit = s;                        // رقم عضو (من الزرار)
            else page = Math.max(1, parseInt(s, 10) || 1);          // رقم صفحة
        } else words.push(norm(s));
    }
    return { explicit, page, words };
}

/* ================= الأمر ================= */
module.exports = {
    command: 'المحذوف',
    description: 'رادار المحذوفات: نصوص وميديا بأزرار (Reply على رسالة العضو)',
    category: 'tools',
    startListener,

    async execute(sock, msg, args) {
        const jid = msg.key.remoteJid;
        const m0 = msg.message || {};
        const isBtn = !!(m0.interactiveResponseMessage || m0.templateButtonReplyMessage || m0.buttonsResponseMessage || m0.listResponseMessage);
        const quoted = isBtn ? undefined : msg;

        try {
            startListener(sock);

            if (!jid.endsWith('@g.us')) {
                return await plain(sock, jid, '🚨 *عذراً، هذا الأمر مخصص للمجموعات فقط!*', [], quoted);
            }

            // الصلاحية: النخبة والمطور بس (الهوية بتتوسّع من بيانات الجروب: LID ورقم التليفون)
            if (!(await isAllowed(sock, msg, jid))) {
                const t = `${FRAME_TOP}\n\n⛔ *هذا الأمر مخصص للنخبة فقط*\n\n${poem()}\n\n${FRAME_BOT}`;
                return await plain(sock, jid, t, [], quoted);
            }

            /* ----- قراءة الأمر ----- */
            const { explicit, page, words } = parseArgs((msg.args || args || []).map(String));
            const has = (...ks) => ks.some(k => words.includes(norm(k)));
            let typeKey = null;
            for (const w of words) if (ALIAS_MAP[w]) { typeKey = ALIAS_MAP[w]; break; }

            let mode = 'home';
            if (has('حذف', 'مسح', 'تفريغ')) mode = 'clear';
            else if (has('نصوص', 'نص', 'رسايل', 'رسائل', 'نصيه')) mode = 'texts';
            else if (typeKey) mode = 'restore';
            else if (has('ميديا', 'media')) mode = has('كل', 'الكل', 'كله') ? 'restore' : 'mediamenu';
            else if (has('كل', 'الكل', 'كله')) mode = 'all';

            /* ----- العضو المستهدف ----- */
            const botIds = [dg(sock.user?.id), dg(sock.user?.lid)].filter(Boolean);
            let rawJid = '';
            if (!explicit) {
                const ctx = m0.extendedTextMessage?.contextInfo;
                if (ctx?.participant && !botIds.includes(dg(ctx.participant))) rawJid = ctx.participant;
                else rawJid = (ctx?.mentionedJid || []).find(x => !botIds.includes(dg(x))) || '';
            }
            const digits = explicit || dg(rawJid);

            if (!digits) {
                let t = `${FRAME_TOP}\n\n${poem()}\n\n${SEP}\n\n`;
                t += `*${TITLE} الطريقة*\n\n`;
                t += `اعمل *Reply* على رسالة من العضو، أو اعمله *Mention*، وبعدها اكتب الأمر.\n\n${SEP}\n\n`;
                t += `*${TITLE} الأوامر*\n\n`;
                t += `⌲ ${P()}المحذوف  ⌁  الشاشة الرئيسية بالأزرار\n`;
                t += `⌲ ${P()}المحذوف نصوص  ⌁  النصوص المحذوفة\n`;
                t += `⌲ ${P()}المحذوف ميديا  ⌁  قايمة الميديا\n`;
                t += `⌲ ${P()}المحذوف ستيكر / صور / فيديو / صوت / ملفات\n`;
                t += `⌲ ${P()}المحذوف حذف  ⌁  تفريغ سجل العضو\n\n`;
                t += FRAME_BOT;
                return await plain(sock, jid, t, [], quoted);
            }

            const set = await resolveIds(sock, jid, digits);

            /* ----- تفريغ السجل ----- */
            if (mode === 'clear') {
                const n = clearFor(jid, set);
                const tagJid = rawJid || `${digits}@s.whatsapp.net`;
                const t = `${FRAME_TOP}\n\n*🗑️ تم تفريغ السجل*\n\n*⌁ العضو* ${DOT} @${dg(tagJid)}\n*⌁ اتمسح* ${DOT} *${n}*\n\n${FRAME_BOT}`;
                return await plain(sock, jid, t, [tagJid], quoted);
            }

            const items = collect(jid, set);
            const tagJid = items.slice().reverse().find(i => i.jid)?.jid || rawJid || `${digits}@s.whatsapp.net`;

            if (!items.length) {
                let t = `${FRAME_TOP}\n\n*📭 لا يوجد شيء مسجّل*\n\n*⌁ العضو* ${DOT} @${dg(tagJid)}\n\n${SEP}\n\n`;
                t += `الرادار بيسجّل من لحظة تشغيل البوت، وبيمسك *حذف للجميع* بس.\n\n${FRAME_BOT}`;
                return await plain(sock, jid, t, [tagJid], quoted);
            }

            const c = {
                sock, jid, msg, quoted, digits, items, tagJid,
                tagText: `@${dg(tagJid)}`,
                name: items.slice().reverse().find(i => i.name)?.name || '',
                s: summarize(items)
            };

            /* ----- التنفيذ ----- */
            switch (mode) {
                case 'texts':     return await showTexts(c, page);
                case 'mediamenu': return await sendMediaMenu(c);
                case 'restore':   return await restoreMedia(c, typeKey || 'media', page);
                case 'all':
                    await showTexts(c, 1);
                    return await restoreMedia(c, 'media', 1);
                default:          return await sendHome(c);
            }
        } catch (err) {
            console.error('[رادار] خطأ:', err);
            await plain(sock, jid, '❌ حصل خطأ في أمر المحذوف.', [], quoted).catch(() => {});
        }
    }
};