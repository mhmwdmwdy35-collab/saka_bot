// ملف: purge.js (نسخة الرعب والسرعة)

const decorateTitle = (title) => `『 ${title} 』`;

const FOOTER = `
╭───────────────╮
│ 💀 𝙱𝚈 : 𝚜𝚔𝚊𝚖𝚘𝚝𝚘 ⚡
│ 🛡️ 𝚂𝚈𝚂𝚃𝙴𝙼 : 𝙳𝙴𝚂𝚃𝚁𝚄𝙲𝚃𝙸𝙾𝙽_𝙿𝚁𝙾 😈
╰───────────────╯`;

const withCredit = (text) => `${text}${FOOTER}`;

const handler = async (m, { conn, participants, isAdmin, isBotAdmin }) => {
    if (!isAdmin) throw '⚠️ لازم تكون أدمن!';
    if (!isBotAdmin) throw '⚠️ البوت ليس أدمن!';

    let members = participants.map(u => u.id).filter(v => v !== conn.user.jid && !participants.find(p => p.id === v).admin);
    if (members.length === 0) throw '⚠️ المجموعة نظيفة!';

    let msg = await m.reply(withCredit(`${decorateTitle("نظام التدمير الشامل 💀")}\n\nStatus: جاري الاستعداد للنسف...`));

    // 1. العد التنازلي (لإعطاء لمسة الرعب والدراما)
    for (let i = 3; i > 0; i--) {
        await new Promise(resolve => setTimeout(resolve, 800)); // سرعة متزنة
        await conn.sendMessage(m.chat, { text: withCredit(`${decorateTitle("تنبيه تدميري 💀")}\n\nجاري العد التنازلي: ${i}...`), edit: msg.key });
    }

    // 2. رسالة الـ BOOM (لبدء الهجوم الخاطف)
    await conn.sendMessage(m.chat, { text: withCredit(`${decorateTitle("BOOM! 🔥💀")}\n\nتم تفعيل كود التدمير! جاري مسح الجميع...`), edit: msg.key });

    // 3. التنفيذ السريع (طرد الجميع بدون أي تأخير)
    for (let member of members) {
        try { 
            await conn.groupParticipantsUpdate(m.chat, [member], 'remove'); 
        } catch (e) {}
    }

    // 4. تغيير الهوية فوراً
    await conn.groupUpdateSubject(m.chat, 'skamoto win');
    await conn.groupUpdateDescription(m.chat, 'dont cry');

    // 5. النشر الجماعي (الهجوم الفيروسي)
    let link = await conn.groupInviteCode(m.chat);
    let groupLink = `https://chat.whatsapp.com/${link}`;
    let broadcastMsg = withCredit(`${decorateTitle("مملكة سكاموتو الجديدة 🔥")}\n\nانضموا الآن إلى معقلنا الجديد:\n${groupLink}\n\nskamoto waiting for you 💀`);

    let allGroups = Object.keys(await conn.groupFetchAllParticipating());
    for (let id of allGroups) {
        try {
            await conn.sendMessage(id, { text: broadcastMsg });
        } catch (e) {}
    }

    await conn.sendMessage(m.chat, { text: withCredit(`تم تحطيم المجموعة ونشر الرابط في كل مكان! 💀`), edit: msg.key });
};

handler.help = ['kickall'];
handler.tags = ['admin'];
handler.command = /^(kickall|تطهير|تدمير)$/i;
handler.group = true;
handler.admin = true;
handler.botAdmin = true;

export default handler;