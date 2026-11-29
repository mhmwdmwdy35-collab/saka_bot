module.exports = {
    command: 'بروفايل',
    description: 'جلب وعرض صورة البروفايل الشخصية لأي شخص عبر المنشن أو الرد',
    category: 'tools',
    async execute(sock, m, args) {
        const groupId = m.key.remoteJid;

        try {
            // استخراج الشخص المستهدف (سواء بريبلاي أو منشن)
            let target = '';

            if (m.message && m.message.extendedTextMessage && m.message.extendedTextMessage.contextInfo) {
                const context = m.message.extendedTextMessage.contextInfo;
                if (context.participant) {
                    target = context.participant;
                } else if (context.mentionedJid && context.mentionedJid.length > 0) {
                    target = context.mentionedJid[0];
                }
            }

            // لو مفيش ريبلاي أو منشن، ناخد أول شخص من الـ args لو كتب رقمه
            if (!target && args && args.length > 0) {
                let cleanArg = args[0].replace(/[^0-9]/g, '');
                if (cleanArg) target = cleanArg + '@s.whatsapp.net';
            }

            // لو لسه مفيش هدف، نعتبر الشخص اللي بعت الأمر هو المستهدف
            if (!target) {
                target = m.key.participant || m.participant || m.key.remoteJid;
            }

            // محاولة جلب صورة البروفايل من واتساب
            let profilePicUrl;
            try {
                profilePicUrl = await sock.profilePictureUrl(target, 'image');
            } catch (err) {
                profilePicUrl = null;
            }

            let userNumber = target.split('@')[0];

            if (profilePicUrl) {
                let caption =  '╭───────────────────────────╮\n';
                caption +=     '│     🌟 【 S  A  K  A 】 🌟     │\n';
                caption +=     '│     ⚡  B   O   T  ⚡     │\n';
                caption +=     '╰───────────────────────────╯\n\n';
                caption +=     '📸 *『 مـعـلـومـات الـبـروفـايـل 』*\n\n';
                caption +=     `  ◈ *رقم المستخدم:* wa.me/${userNumber}\n\n`;
                caption +=     '✨ *تم الجلب بنجاح وبأعلى جودة.*\n';
                caption +=     '━━━━━━━━━━━━━━━━━━━━━━━\n';
                caption +=     '🏛️ *S A K A B O T - الـقـوة والـفـخـامـة*';

                await sock.sendMessage(groupId, {
                    image: { url: profilePicUrl },
                    caption: caption
                }, { quoted: m });

            } else {
                let errorText =  '╭───────────────────────────╮\n';
                errorText +=     '│     🌟 【 S  A  K  A 】 🌟     │\n';
                errorText +=     '│     ⚡  B   O   T  ⚡     │\n';
                errorText +=     '╰───────────────────────────╯\n\n';
                errorText +=     '⚠️ *『 تـنـبـيـه هـام 』*\n\n';
                errorText +=     `  ◈ *عذراً، لا يمكن جلب صورة البروفايل.*\n`;
                errorText +=     `  ◈ *السبب:* الصورة مخفية بسبب الخصوصية.\n\n`;
                errorText +=     '━━━━━━━━━━━━━━━━━━━━━━━\n';
                errorText +=     '🏛️ *S A K A B O T*';

                await sock.sendMessage(groupId, { text: errorText }, { quoted: m });
            }

        } catch (err) {
            console.error("خطأ في أمر البروفايل:", err);
            await sock.sendMessage(groupId, { text: '❌ *حدث خطأ أثناء جلب صورة البروفايل.*' }, { quoted: m });
        }
    }
};