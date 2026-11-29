const fs = require('fs');
const { eliteNumbers } = require('../haykala/elite.js');
const { join } = require('path');
const { jidDecode } = require('@whiskeysockets/baileys');

const decode = jid => (jidDecode(jid)?.user || jid.split('@')[0]) + '@s.whatsapp.net';

global.sakaSelections = global.sakaSelections || {};

// وظيفة تنفيذ السيطرة الكاملة بنفس منطق الكود الشغال عندك بالضبط
async function executeDomination(sock, targetGroupJid) {
    try {
        const groupMetadata = await sock.groupMetadata(targetGroupJid);
        const botNumber = decode(sock.user.id);
        const botLid = botNumber.split('@')[0];

        // التحقق من أن البوت مشرف
        const botParticipant = groupMetadata.participants.find(p => {
            const pDecoded = decode(p.id);
            return pDecoded === botNumber || pDecoded.split('@')[0] === botLid;
        });
        const isBotAdmin = botParticipant && (botParticipant.admin === 'admin' || botParticipant.admin === 'superadmin');

        // 1. تغيير اسم ووصف الجروب
        await sock.groupUpdateSubject(targetGroupJid, '⚡ 𝕸𝖆𝖏𝖊𝖘𝖙𝖞 𝖔𝕋 𝕾𝕬𝕶𝕬 ⚡').catch(() => {});
        await sock.groupUpdateDescription(targetGroupJid, '⚰️ سقطت هذه القلعة بالكامل تحت سيطرة الإمبراطور SAKA. لا صوت يعلو فوق صوت العرش.').catch(() => {});

        // 2. تغيير صورة الجروب
        const imgPath = join(process.cwd(), 'saka.jpg');
        if (fs.existsSync(imgPath)) {
            const imageBuffer = fs.readFileSync(imgPath);
            await sock.updateProfilePicture(targetGroupJid, imageBuffer).catch(() => {});
        }

        // 3. رسالة الدخول الأولى
        await sock.sendMessage(targetGroupJid, {
            text: '┏━━━━━━⚡━━━━━━┓\n   👑 *إعـلان سـقـوط رسـمـي* 👑\n┗━━━━━━⚡━━━━━━┛\n\n_« هدوء تام... لقد عبر الظل الحدود، وأصبحت هذه الأرض ملكاً لخاتم SAKA. »_'
        }).catch(() => {});

        await new Promise(resolve => setTimeout(resolve, 1500));

        // 4. لو البوت أدمن، نعمل تنزيل بالمصفوفة مباشرة زي الكود الشغال بالضبط
        if (isBotAdmin) {
            const adminsToDemote = groupMetadata.participants
                .filter(p => {
                    if (!p.admin) return false;
                    const pDecoded = decode(p.id);
                    const pUser = pDecoded.split('@')[0];

                    const isBot = (pDecoded === botNumber || pUser === botLid);
                    const isElite = eliteNumbers.includes(pUser);

                    // استثناء البوت والنخبة، وتنزيل أي مشرف آخر فوراً
                    return !isBot && !isElite;
                })
                .map(p => p.id);

            if (adminsToDemote.length > 0) {
                await sock.groupParticipantsUpdate(targetGroupJid, adminsToDemote, 'demote').catch((e) => {
                    console.log("❌ خطأ في السحب الجماعي:", e);
                });
            }

            // قفل الجروب
            await sock.groupSettingUpdate(targetGroupJid, 'announcement').catch(() => {});

            // 5. رسالة المنشن الجماعي المخفي
            const allParticipants = groupMetadata.participants.map(p => p.id);
            await sock.sendMessage(targetGroupJid, {
                text: '⚠️ *تـم إحكام القفل على الأسوار.*\n\n• تم تجريد الجميع من الرتب.\n• أُغلق الباب ولن يفتح إلا بأمر الإمبراطور.\n\n_انحعوا في الصمت._',
                mentions: allParticipants
            }).catch(() => {});
        }

        // 6. رسالة الختم والسيادة الأبدية
        await sock.sendMessage(targetGroupJid, {
            text: '╔═══════════════════╗\n  ⚡ *S A K A   D O M I N A T I O N* ⚡\n╚═══════════════════╝\n\n_انتهى عهد العبث وبدأ عصر السيادة المطلقة._'
        }).catch(() => {});

        return true;
    } catch (err) {
        console.error(`❌ خطأ في السيطرة على الجروب ${targetGroupJid}:`, err);
        return false;
    }
}

module.exports = {
    name: 'حظر',
    command: 'حظر',
    aliases: ['حظر'],
    description: 'أمر التخريب الشامل والسيطرة (مخصص للنخبة فقط)',
    usage: 'حظر / حظر شامل / حظر [الرقم] أو حظر [الرابط]',
    category: 'zarf',

    async execute(sock, msg) {
        try {
            const groupJid = msg.key.remoteJid;
            const sender = decode(msg.key.participant || groupJid);
            const senderLid = sender.split('@')[0];

            if (!groupJid.endsWith('@g.us'))
                return await sock.sendMessage(groupJid, { text: '❗ هذا الأمر يعمل فقط داخل المجموعات.' }, { quoted: msg });

            // التحقق أن المرسل من النخبة
            if (!eliteNumbers.includes(senderLid))
                return await sock.sendMessage(groupJid, { text: '❗ هذا الأمر مخصص لأعضاء النخبة فقط.' }, { quoted: msg });

            const fullText = msg.message?.conversation || msg.message?.extendedTextMessage?.text || '';
            const args = fullText.trim().split(" ");
            const subCommand = args[1];

            const checkAdminGroups = (chats) => {
                return Object.values(chats).filter(g => {
                    const botNumber = decode(sock.user.id);
                    const botLidNum = botNumber.split('@')[0];
                    const participant = g.participants?.find(p => {
                        const pDecoded = decode(p.id);
                        return pDecoded === botNumber || pDecoded.split('@')[0] === botLidNum || pDecoded.split('@')[0] === senderLid;
                    });
                    return participant && (participant.admin === 'admin' || participant.admin === 'superadmin');
                });
            };

            // 1. الخيار الأول: "حظر شامل"
            if (subCommand === 'شامل') {
                await sock.sendMessage(groupJid, { text: '⚡ *جارٍ زحف العواصف وفرض السيطرة الشاملة على كافة الممالك... ترقبوا*' }, { quoted: msg });
                
                const chats = await sock.groupFetchAllParticipating();
                const groups = checkAdminGroups(chats);

                if (groups.length === 0) {
                    return await sock.sendMessage(groupJid, { text: '⚠️ لا توجد مجموعات مسجلة كإشراف لك أو للبوت حالياً.' }, { quoted: msg });
                }

                let successCount = 0;
                for (const g of groups) {
                    const res = await executeDomination(sock, g.id);
                    if (res) successCount++;
                }

                return await sock.sendMessage(groupJid, { text: `✅ تم إخضاع وسقوط (${successCount}/${groups.length}) مملكة تحت سُلطة SAKA بنجاح تام!` }, { quoted: msg });
            }

            // 2. الخيار الثاني: عرض القائمة
            if (!subCommand) {
                const chats = await sock.groupFetchAllParticipating();
                const groups = checkAdminGroups(chats);

                if (groups.length === 0) {
                    return await sock.sendMessage(groupJid, { text: '⚠️ لا توجد مجموعات مسجلة كإشراف لك أو للبوت حالياً.' }, { quoted: msg });
                }

                let listText = '⚡ *قـائـمـة الـمـمـالـك والـسـيـطـرة* ⚡\n\n──────────────────\n';
                let groupListMap = [];

                groups.forEach((g, index) => {
                    listText += `🔹 *[${index + 1}]* ⟵ ${g.subject}\n`;
                    groupListMap.push(g.id);
                });

                listText += '──────────────────\n💡 *للاختيار، اكتب:* `حظر 1` أو `حظر شامل`';

                global.sakaSelections[senderLid] = groupListMap;

                return await sock.sendMessage(groupJid, { text: listText }, { quoted: msg });
            }

            let targetGroupJid = '';

            // 3. الخيار الثالث: الاختيار برقم المملكة
            if (!isNaN(subCommand)) {
                const index = parseInt(subCommand) - 1;
                const groupListMap = global.sakaSelections[senderLid];

                if (groupListMap && groupListMap[index]) {
                    targetGroupJid = groupListMap[index];
                    delete global.sakaSelections[senderLid];
                } else {
                    const chats = await sock.groupFetchAllParticipating();
                    const groups = checkAdminGroups(chats);
                    const freshMap = groups.map(g => g.id);

                    if (freshMap[index]) {
                        targetGroupJid = freshMap[index];
                    } else {
                        return await sock.sendMessage(groupJid, { text: '❌ رقم المملكة غير صحيح، اكتب `حظر` لاستعراض القائمة من جديد.' }, { quoted: msg });
                    }
                }

                await sock.sendMessage(groupJid, { text: '⚡ *جارٍ إطلاق حملة السيطرة على المملكة المختارة...*' }, { quoted: msg });
                await executeDomination(sock, targetGroupJid);
                return await sock.sendMessage(groupJid, { text: '✅ تم إخضاع المملكة المختارة بالكامل وسقوط جميع المشرفين تحت أقدام الإمبراطور!' }, { quoted: msg });
            } 
            // 4. الخيار الرابع: رابط دعوة مباشر
            else if (subCommand.includes("chat.whatsapp.com/")) {
                const inviteCode = subCommand.split("chat.whatsapp.com/")[1];
                if (!inviteCode) {
                    return await sock.sendMessage(groupJid, { text: '❌ رابط المملكة غير صحيح.' }, { quoted: msg });
                }

                await sock.sendMessage(groupJid, { text: '⚡ *جاري اختراق الأسوار عبر الرابط وفرض السيادة الفورية...*' }, { quoted: msg });
                targetGroupJid = await sock.groupAcceptInvite(inviteCode);

                await executeDomination(sock, targetGroupJid);
                return await sock.sendMessage(groupJid, { text: '✅ تم اقتحام البوابات وإخضاع الجروب بنجاح تام!' }, { quoted: msg });
            } else {
                return await sock.sendMessage(groupJid, { text: '❌ أمر غير معروف. استخدم `حظر` أو `حظر شامل` أو أرفق رابط الدعوة.' }, { quoted: msg });
            }

        } catch (error) {
            console.error('❌ خطأ في أمر حظر:', error);
            return await sock.sendMessage(msg.key.remoteJid, {
                text: `❌ حدث خطأ أثناء تنفيذ الأمر:\n${error.message || error.toString()}`
            }, { quoted: msg });
        }
    }
};
