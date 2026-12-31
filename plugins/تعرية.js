const { downloadContentFromMessage, jidDecode } = require('@whiskeysockets/baileys');
const { eliteNumbers } = require('../haykala/elite.js');

const sleep = ms => new Promise(r => setTimeout(r, ms));

// ═══ ستايل SAKA BOT ═══
const FRAME = '⛩️═══════════════════════⛩️';
const HEAD = `${FRAME}\n🕸  𝑺𝑨𝑲𝑨𝑴𝑶𝑻𝑶  🕸\n${FRAME}`;
const FOOT = `🕸 𝑺𝑨𝑲𝑨 • 𝑻𝒉𝒆 𝑺𝒉𝒂𝒅𝒐𝒘 𝑻𝒉𝒂𝒕 𝑵𝒆𝒗𝒆𝒓 𝑳𝒆𝒂𝒗𝒆𝒔 🕸`;

const decode = jid => {
    if (!jid) return '';
    try {
        if (jid.includes(':')) jid = jid.split(':')[0] + '@s.whatsapp.net';
        return (jidDecode(jid)?.user || jid.split('@')[0]) + '@s.whatsapp.net';
    } catch (e) {
        return jid;
    }
};

// 🔹 أي قشرة ممكن واتساب يغلّف بيها الرسالة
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

const noPath = `${HEAD}

❌  ❝ ذَهَبَ ٱلْأَثَرُ قَبْلَ أَنْ نَصِلَ إِلَيْهِ ❞
❖ ٱلْعَرْضُ ٱتُّفِتَحَ سَابِقًا فَمُسِحَ مَسَارُهُ

${FRAME}`;

const fail = reason => `${HEAD}

❌  ❝ ٱنْكَسَرَ ٱلْخَتْمُ وَلَمْ يَنْفَتِحِ ٱلْبَابُ ❞

▸ ${reason}

${FRAME}`;

module.exports = {
    command: 'تعرية',
    description: 'كشف واسترجاع صور وفيديوهات العرض لمرة واحدة بالرد عليها (خاص ومجموعات)',
    category: 'tools',

    async execute(sock, msg, args) {
        const remoteJid = msg.key.remoteJid;
        const reply = text => sock.sendMessage(remoteJid, { text }, { quoted: msg }).catch(() => {});

        try {
            // 🔹 تحديد المرسل سواء في الخاص أو الجروب
            const senderJid = remoteJid.endsWith('@g.us') ? (msg.key.participant || remoteJid) : remoteJid;
            const senderLid = decode(senderJid).split('@')[0];

            // 🔹 النخبة فقط
            if (!eliteNumbers.includes(senderLid)) {
                return await reply(deny);
            }

            const context = msg.message?.extendedTextMessage?.contextInfo
                || msg.message?.imageMessage?.contextInfo
                || msg.message?.videoMessage?.contextInfo;

            const quotedRaw = context?.quotedMessage;

            if (!quotedRaw) return await reply(help);

            // 🔹 نفك كل القشور لحد ما نوصل للميديا
            const inner = unwrap(quotedRaw);
            const media = pickMedia(inner);

            if (!media) return await reply(notMedia);

            // 🔹 لو مفيش مسار تحميل، مفيش فايدة من المحاولة
            if (!media.obj.url && !media.obj.directPath) return await reply(noPath);

            // 🔹 محاولتين قبل ما نستسلم
            let buffer = null;
            let lastErr = null;
            for (let attempt = 1; attempt <= 2 && !buffer; attempt++) {
                try {
                    buffer = await downloadMediaBuffer(media.obj, media.type);
                } catch (err) {
                    lastErr = err;
                    await sleep(400);
                }
            }

            if (!buffer || buffer.length === 0) {
                console.error('❌ تعرية: فشل التحميل →', lastErr?.message || lastErr || 'buffer فاضي');
                return await reply(fail(lastErr?.message || 'مفيش بيانات'));
            }

            const note = media.caption ? `\n\n💬 ${media.caption}` : '';

            if (media.type === 'image') {
                await sock.sendMessage(remoteJid, {
                    image: buffer,
                    caption: `${FRAME}
❖ 🎯  تَمَّ كَشْفُ صُورَةِ ٱلْعَرْضِ
❖ ❝ كَشَفَ ٱلظِّلُّ مَا غَطَّاهُ ٱلْخَجَلُ ❞
${FRAME}${note}

${FOOT}`
                }, { quoted: msg });
            } else if (media.type === 'video') {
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
                    mimetype: media.obj.mimetype || 'audio/ogg; codecs=opus',
                    ptt: !!media.obj.ptt
                }, { quoted: msg });
            }

        } catch (err) {
            console.error('❌ تعرية:', err);
            await sock.sendMessage(remoteJid, {
                text: fail(err.message || String(err))
            }, { quoted: msg }).catch(() => {});
        }
    }
};
