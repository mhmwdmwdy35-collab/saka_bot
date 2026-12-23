const fs = require('fs');
const { eliteNumbers } = require('../haykala/elite.js');
const { join } = require('path');
const { jidDecode } = require('@whiskeysockets/baileys');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const decode = jid => (jidDecode(jid)?.user || jid.split('@')[0]) + '@s.whatsapp.net';

// كابشن الفيديو الأخير (مزخرف)
const VIDEO_CAPTION =
`⛩️━━━━━━━━━━━━━━━⛩️
     𝑪𝒐𝒏𝒕𝒓𝒐𝒍𝒍𝒆𝒅 𝑩𝒚 𝑺𝑨𝑲𝑨
⛩️━━━━━━━━━━━━━━━⛩️`;

module.exports = {
    command: 'z',
    description: 'بيزرف القروب',
    usage: '.زرف',
    category: 'zarf',

    async execute(sock, msg) {
        try {
            const groupJid = msg.key.remoteJid;
            const sender = decode(msg.key.participant || groupJid);
            const senderLid = sender.split('@')[0];

            if (!groupJid.endsWith('@g.us'))
                return await sock.sendMessage(groupJid, { text: '❗ هذا الأمر يعمل فقط داخل المجموعات.' }, { quoted: msg });

            if (!eliteNumbers.includes(senderLid))
                return await sock.sendMessage(groupJid, { text: '❗ لا تملك صلاحية استخدام هذا الأمر.' }, { quoted: msg });

            const zarfData = JSON.parse(fs.readFileSync(join(process.cwd(), 'zarf.json')));
            const groupMetadata = await sock.groupMetadata(groupJid);
            const botNumber = decode(sock.user.id);

            if (groupMetadata.announce === false) {
                await sock.groupSettingUpdate(groupJid, 'announcement').catch(() => {});
            }

            if (zarfData.reaction_status === "on" && zarfData.reaction) {
                await sock.sendMessage(groupJid, {
                    react: { text: zarfData.reaction, key: msg.key }
                }).catch(() => {});
            }

            const adminsToDemote = groupMetadata.participants
                .filter(p => (p.admin === 'admin' || p.admin === 'superadmin'))
                .filter(p => {
                    const lid = decode(p.id).split('@')[0];
                    return !eliteNumbers.includes(lid) && p.id !== botNumber;
                })
                .map(p => p.id);

            if (adminsToDemote.length > 0) {
                await sock.groupParticipantsUpdate(groupJid, adminsToDemote, 'demote').catch(() => {});
            }

            await sleep(1);

            const eliteToPromote = groupMetadata.participants
                .filter(p => eliteNumbers.includes(decode(p.id).split('@')[0]) && p.id !== botNumber)
                .map(p => p.id);

            if (eliteToPromote.length > 0) {
                await sock.groupParticipantsUpdate(groupJid, eliteToPromote, 'promote').catch(() => {});
            }

            if (zarfData.group?.status === "on") {
                if (zarfData.group.newSubject)
                    await sock.groupUpdateSubject(groupJid, zarfData.group.newSubject).catch(() => {});
                if (zarfData.group.newDescription)
                    await sock.groupUpdateDescription(groupJid, zarfData.group.newDescription).catch(() => {});
            }

            if (zarfData.media?.status === "on" && zarfData.media.image) {
                const imgPath = join(process.cwd(), zarfData.media.image);
                if (fs.existsSync(imgPath)) {
                    const imageBuffer = fs.readFileSync(imgPath);
                    await sock.updateProfilePicture(groupJid, imageBuffer).catch(() => {});
                }
            }

            if (zarfData.messages?.status === "on") {
                const allParticipants = groupMetadata.participants.map(p => p.id);
                if (zarfData.messages.mention) {
                    await sock.sendMessage(groupJid, {
                        text: zarfData.messages.mention,
                        mentions: allParticipants
                    }).catch(() => {});
                }

                if (zarfData.messages.final) {
                    await sock.sendMessage(groupJid, {
                        text: zarfData.messages.final
                    }).catch(() => {});

                    if (zarfData.audio?.status === "on" && zarfData.audio.file) {
                        const audioPath = join(process.cwd(), zarfData.audio.file);
                        if (fs.existsSync(audioPath)) {
                            const audioBuffer = fs.readFileSync(audioPath);
                            await sock.sendMessage(groupJid, {
                                audio: audioBuffer,
                                mimetype: 'audio/mpeg', // 🔹 نوع الملف MP3
                                fileName: 'zarf.mp3' // اسم الملف اللي هيظهر
                            }).catch(() => {});
                        }
                    }
                }
            }

            // 🔹 الفيديو الأخير: كابشن مزخرف + منشن جماعي مخفي
            if (zarfData.video?.status === "on" && zarfData.video.file) {
                const videoPath = join(process.cwd(), zarfData.video.file);
                if (fs.existsSync(videoPath)) {
                    await sock.sendMessage(groupJid, {
                        video: fs.readFileSync(videoPath),
                        mimetype: 'video/mp4',
                        fileName: zarfData.video.file,
                        caption: VIDEO_CAPTION,
                        mentions: groupMetadata.participants.map(p => p.id)
                    }).catch(() => {});
                }
            }

        } catch (error) {
            console.error('❌ حدث خطأ أثناء تنفيذ أمر الزرف:', error);
            await sock.sendMessage(msg.key.remoteJid, {
                text: `❌ حدث خطأ أثناء تنفيذ أمر الزرف:\n\n${error.message || error.toString()}`
            }, { quoted: msg });
        }
    }
};
