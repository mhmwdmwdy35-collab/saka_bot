const fs = require('fs');
const os = require('os');
const path = require('path');
const { downloadContentFromMessage, jidDecode } = require('@whiskeysockets/baileys');
const { eliteNumbers } = require('../haykala/elite.js');

const sleep = ms => new Promise(r => setTimeout(r, ms));

// ═══ ستايل SAKA BOT ═══
const FRAME = '⛩️═══════════════════════⛩️';
const HEAD = `${FRAME}\n🕸  𝑺𝑨𝑲𝑨𝑴𝑶𝑻𝑶  🕸\n${FRAME}`;
const FOOT = `🕸 𝑺𝑨𝑲𝑨 • 𝑻𝒉𝒆 𝑺𝒉𝒂𝒅𝒐𝒘 𝑻𝒉𝒂𝒕 𝑵𝒆𝒗𝒆𝒓 𝑳𝒆𝒂𝒗𝒆𝒔 🕸`;

// ═══ مخزن العروض ═══
// 🔹 المخزن بره الريبو خالص، في مجلد مؤقت على السيرفر
const CACHE_DIR = path.join(os.tmpdir(), 'saka-viewonce');
const MAX_ITEMS = 300;                        // أقصى عدد عروض محفوظة
const MAX_BYTES = 200 * 1024 * 1024;          // أقصى حجم للمخزن كله 200 ميجا
const MAX_ONE = 25 * 1024 * 1024;             // مش بنحفظ ملف أكبر من 25 ميجا

const decode = jid => {
    if (!jid) return '';
    try {
        if (jid.includes(':')) jid = jid.split(':')[0] + '@s.whatsapp.net';
        return (jidDecode(jid)?.user || jid.split('@')[0]) + '@s.whatsapp.net';
    } catch (e) {
        return jid;
    }
};

const WRAPPERS = [
    'ephemeralMessage',
    'viewOnceMessage',
    'viewOnceMessageV2',
    'viewOnceMessageV2Extension',
    'documentWithCaptionMessage',
    'editedMessage',
    'deviceSentMessage'
];

function unwrap(m) {
    let cur = m;
    let guard = 0;
    while (cur && guard++ < 10) {
        const key = WRAPPERS.find(w => cur?.[w]?.message);
        if (!key) break;
        cur = cur[key].message;
    }
    return cur;
}

function hasViewOnce(m) {
    let cur = m;
    let guard = 0;
    while (cur && guard++ < 10) {
        if (cur.viewOnceMessage || cur.viewOnceMessageV2 || cur.viewOnceMessageV2Extension) return true;
        const key = WRAPPERS.find(w => cur?.[w]?.message);
        if (!key) break;
        cur = cur[key].message;
    }
    return false;
}

function inlineViewOnce(m) {
    const inner = unwrap(m) || {};
    return !!(inner.imageMessage?.viewOnce || inner.videoMessage?.viewOnce || inner.audioMessage?.viewOnce);
}

function pickMedia(inner) {
    if (!inner) return null;
    if (inner.imageMessage) return { type: 'image', obj: inner.imageMessage, caption: inner.imageMessage.caption || '' };
    if (inner.videoMessage) return { type: 'video', obj: inner.videoMessage, caption: inner.videoMessage.caption || '' };
    if (inner.audioMessage) return { type: 'audio', obj: inner.audioMessage, caption: '' };
    return null;
}

async function downloadMediaBuffer(mediaObj, mediaType) {
    const stream = await downloadContentFromMessage(mediaObj, mediaType);
    let buffer = Buffer.from([]);
    for await (const chunk of stream) {
        buffer = Buffer.concat([buffer, chunk]);
    }
    return buffer.length > 0 ? buffer : null;
}

function prune() {
    try {
        const files = fs.readdirSync(CACHE_DIR).filter(f => f.endsWith('.json'));
        let items = files
            .map(f => {
                const id = f.replace('.json', '');
                const bin = path.join(CACHE_DIR, id + '.bin');
                let size = 0, t = 0;
                try { size = fs.statSync(bin).size; } catch (e) {}
                try { t = fs.statSync(path.join(CACHE_DIR, f)).mtimeMs; } catch (e) {}
                return { id, size, t };
            })
            .sort((a, b) => a.t - b.t);

        let total = items.reduce((sum, it) => sum + it.size, 0);

        while (items.length > MAX_ITEMS || total > MAX_BYTES) {
            const old = items.shift();
            if (!old) break;
            fs.rmSync(path.join(CACHE_DIR, old.id + '.json'), { force: true });
            fs.rmSync(path.join(CACHE_DIR, old.id + '.bin'), { force: true });
            total -= old.size;
        }
    } catch (e) {}
}

// 🔹 بيتنادى من index.js مع كل رسالة: بيحفظ العرض لحظة وصوله
async function capture(sock, m) {
    try {
        if (!m?.key?.id) return;

        // 🔹 واتساب بيمنع وصول بعض الرسائل لأجهزة الويب (والبوت منها)
        if (m.key?.isViewOnce || (Array.isArray(m.messageStubParameters) && m.messageStubParameters.length)) {
            const reason = JSON.stringify(m.messageStubParameters || []);
            console.log('🕸 تعرية: واتساب منع وصول العرض →', reason, '| isViewOnce:', !!m.key?.isViewOnce);
            lastDiag = `❌ واتساب منع وصول العرض للبوت\n▸ السبب: ${reason}\n▸ isViewOnce: ${!!m.key?.isViewOnce}`;
            return;
        }

        if (!m.message) return;

        const isVO = hasViewOnce(m.message) || inlineViewOnce(m.message);
        if (!isVO) return;

        const media = pickMedia(unwrap(m.message));
        if (!media) return;
        if (!media.obj.url && !media.obj.directPath) {
            console.log('🕸 تعرية: العرض وصل من غير مسار تحميل');
            lastDiag = '❌ العرض وصل من غير مسار تحميل، يعني واتساب بعته ناقص.';
            return;
        }

        if (media.obj.fileLength && Number(media.obj.fileLength) > MAX_ONE) return;

        const buffer = await downloadMediaBuffer(media.obj, media.type);
        if (!buffer) return;
        if (buffer.length > MAX_ONE) return;

        fs.mkdirSync(CACHE_DIR, { recursive: true });
        fs.writeFileSync(path.join(CACHE_DIR, m.key.id + '.bin'), buffer);
        fs.writeFileSync(path.join(CACHE_DIR, m.key.id + '.json'), JSON.stringify({
            type: media.type,
            caption: media.caption,
            mimetype: media.obj.mimetype || '',
            ptt: !!media.obj.ptt,
            ts: Date.now()
        }));
        prune();
        console.log('🕸 تعرية: اتحفظ عرض', media.type, buffer.length, 'بايت');
        lastDiag = `✅ آخر عرض اتحفظ تمام\n▸ النوع: ${media.type}\n▸ الحجم: ${(buffer.length / 1024).toFixed(0)} كيلو`;
    } catch (e) {
        console.error('❌ تعرية capture:', e?.message || e);
    }
}

// 🔹 تسليح الرادار: بيتعلق على أول استخدام، من غير أي تعديل في index.js
const armedSocks = new WeakSet();

// 🔹 آخر تشخيص، بيتبعت في الواتساب لما تكتب .تعرية سبب
let lastDiag = 'لسه مفيش أي عرض وصل بعد ما الرادار اتسلح.';

function arm(sock) {
    try {
        if (!sock?.ev || armedSocks.has(sock)) return;
        armedSocks.add(sock);
        sock.ev.on('messages.upsert', ({ messages }) => {
            for (const m of messages || []) capture(sock, m).catch(() => {});
        });
        console.log('🕸 تعرية: الرادار اتسلح');
    } catch (e) {
        console.error('❌ تعرية arm:', e?.message || e);
    }
}

const deny = `${FRAME}
⛔  رَدُّ ٱلنِّظَام
${FRAME}

❖ هَذَا ٱلْأَمْرُ لِلنُّخْبَةِ فَقَطْ
❖ وَٱلظِّلُّ لَا يَفْتَحُ بَابَهُ لِأَحَدٍ

${FRAME}`;

const help = `${HEAD}

❖ 👁️  رَادَارُ ٱلتَّعْرِيَة

▸ ٱعْمَلْ رَدًّا عَلَىٰ رِسَالَةِ ٱلْعَرْضِ لِمَرَّةٍ وَاحِدَة
▸ وَٱكْتُبْ  .تعرية
▸ وَسَيَنْكَشِفُ مَا أَخْفَاهُ ٱلظِّلُّ

${FRAME}

❝ مَا أَخْفَاهُ ٱلنَّاسُ فِي ٱلظُّلْمَةِ.. يَرَاهُ سَاكَا فِي ٱلنُّورِ ❞
❝ وَمَا ظَنَنْتَ أَنَّهُ مَاتَ.. يَحْيَا مَتَىٰ شَاءَ ٱلظِّلُّ ❞

${FRAME}`;

const notMedia = `${HEAD}

⚠️  ❝ مَا رَدَدْتَ عَلَيْهِ لَيْسَ مَا نَبْحَثُ عَنْهُ ❞
❖ ٱلْأَمْرُ يَعْمَلُ عَلَىٰ صُورَةٍ أَوْ فِيدْيُو أَوْ صَوْتٍ لِمَرَّةٍ وَاحِدَة

${FRAME}`;

const noCache = `${HEAD}

❌  ❝ ذَهَبَ ٱلْأَثَرُ قَبْلَ أَنْ نَصِلَ إِلَيْهِ ❞
❖ ٱلْعَرْضُ وَصَلَ قَبْلَ تَشْغِيلِ ٱلرَّادَارِ، أَوْ أَنَّ وَاتْسَابَ مَنَعَ وُصُولَهُ لِلْبُوتِ

${FRAME}`;

const fail = reason => `${HEAD}

❌  ❝ ٱنْكَسَرَ ٱلْخَتْمُ وَلَمْ يَنْفَتِحِ ٱلْبَابُ ❞

▸ ${reason}

${FRAME}`;

module.exports = {
    command: 'تعرية',
    description: 'كشف واسترجاع صور وفيديوهات العرض لمرة واحدة بالرد عليها (خاص ومجموعات)',
    category: 'tools',
    capture,

    async execute(sock, msg, args) {
        const remoteJid = msg.key.remoteJid;
        const reply = text => sock.sendMessage(remoteJid, { text }, { quoted: msg }).catch(() => {});

        // أول استخدام بعد كل تشغيل بيسلّح الرادار
        arm(sock);

        try {
            const senderJid = remoteJid.endsWith('@g.us') ? (msg.key.participant || remoteJid) : remoteJid;
            const senderLid = decode(senderJid).split('@')[0];

            if (!eliteNumbers.includes(senderLid)) return await reply(deny);

            // 🔹 أمر مخفي: تفريغ المخزن (مكتوب مش زرار)
            const rawText = String(msg.message?.conversation || msg.message?.extendedTextMessage?.text || '').trim();
            const sub = rawText.replace(/^\S+\s*/, '').trim();

            if (sub === 'سبب') {
                return await reply(`${FRAME}
🕸  𝑺𝑨𝑲𝑨𝑴𝑶𝑻𝑶  🕸
${FRAME}

❖ 🔎  آخِرُ تَشْخِيصٍ لِلرَّادَار

${lastDiag}

${FRAME}`);
            }

            if (sub === 'حذف') {
                let count = 0;
                let bytes = 0;
                try {
                    if (fs.existsSync(CACHE_DIR)) {
                        for (const f of fs.readdirSync(CACHE_DIR)) {
                            const fp = path.join(CACHE_DIR, f);
                            try { bytes += fs.statSync(fp).size; } catch (e) {}
                            fs.rmSync(fp, { force: true });
                            count++;
                        }
                    }
                } catch (e) {}

                const mb = (bytes / (1024 * 1024)).toFixed(1);
                return await reply(`${FRAME}
🕸  𝑺𝑨𝑲𝑨𝑴𝑶𝑻𝑶  🕸
${FRAME}

❖ 🗑️  تَمَّ تَفْرِيغُ ٱلْمَخْزَن

▸ ٱلْمَلَفَّاتُ ٱلْمَحْذُوفَة: ${count}
▸ ٱلْمَسَاحَةُ ٱلْمُسْتَرَدَّة: ${mb} ميجا

❝ لَا يَبْقَىٰ أَثَرٌ لِمَا مَضَىٰ ❞

${FRAME}`);
            }

            const context = msg.message?.extendedTextMessage?.contextInfo
                || msg.message?.imageMessage?.contextInfo
                || msg.message?.videoMessage?.contextInfo;

            const quotedRaw = context?.quotedMessage;
            if (!quotedRaw) return await reply(help);

            // 🔹 الأولوية للمخزن: بنجيب العرض بالمعرف بتاع الرسالة
            const stanzaId = context?.stanzaId;
            const binPath = stanzaId ? path.join(CACHE_DIR, stanzaId + '.bin') : null;
            const jsonPath = stanzaId ? path.join(CACHE_DIR, stanzaId + '.json') : null;

            let buffer = null;
            let mediaType = null;
            let caption = '';
            let mimetype = '';
            let ptt = false;

            if (binPath && fs.existsSync(binPath) && fs.existsSync(jsonPath)) {
                buffer = fs.readFileSync(binPath);
                try {
                    const meta = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
                    mediaType = meta.type;
                    caption = meta.caption || '';
                    mimetype = meta.mimetype || '';
                    ptt = !!meta.ptt;
                } catch (e) {
                    mediaType = 'image';
                }
            }

            // 🔹 لو مش في المخزن، نجرب من الرسالة نفسها
            if (!buffer) {
                const media = pickMedia(unwrap(quotedRaw));
                if (!media) return await reply(notMedia);
                if (!media.obj.url && !media.obj.directPath) return await reply(noCache);

                let lastErr = null;
                for (let attempt = 1; attempt <= 2 && !buffer; attempt++) {
                    try {
                        buffer = await downloadMediaBuffer(media.obj, media.type);
                    } catch (err) {
                        lastErr = err;
                        await sleep(400);
                    }
                }
                if (!buffer) {
                    console.error('❌ تعرية: فشل التحميل →', lastErr?.message || lastErr || 'buffer فاضي');
                    return await reply(fail(lastErr?.message || 'مفيش بيانات'));
                }
                mediaType = media.type;
                caption = media.caption;
                mimetype = media.obj.mimetype || '';
                ptt = !!media.obj.ptt;
            }

            const note = caption ? `\n\n💬 ${caption}` : '';

            if (mediaType === 'image') {
                await sock.sendMessage(remoteJid, {
                    image: buffer,
                    caption: `${FRAME}
❖ 🎯  تَمَّ كَشْفُ صُورَةِ ٱلْعَرْضِ
❖ ❝ كَشَفَ ٱلظِّلُّ مَا غَطَّاهُ ٱلْخَجَلُ ❞
${FRAME}${note}

${FOOT}`
                }, { quoted: msg });
            } else if (mediaType === 'video') {
                await sock.sendMessage(remoteJid, {
                    video: buffer,
                    caption: `${FRAME}
❖ 🎯  تَمَّ كَشْفُ فِيدْيُو ٱلْعَرْضِ
❖ ❝ مَا سَتَرَهُ ٱللَّيْلُ.. جَاءَ بِهِ ٱلظِّلُّ نَهَارًا ❞
${FRAME}${note}

${FOOT}`
                }, { quoted: msg });
            } else {
                await sock.sendMessage(remoteJid, {
                    audio: buffer,
                    mimetype: mimetype || 'audio/ogg; codecs=opus',
                    ptt
                }, { quoted: msg });
            }

        } catch (err) {
            console.error('❌ تعرية:', err);
            await sock.sendMessage(remoteJid, { text: fail(err.message || String(err)) }, { quoted: msg }).catch(() => {});
        }
    }
};
