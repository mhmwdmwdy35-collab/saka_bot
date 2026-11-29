const fs = require('fs');
const path = require('path');
const { jidDecode } = require('@whiskeysockets/baileys');

// استيراد قائمة النخبة من المسار الصحيح
const { eliteNumbers } = require('../haykala/elite.js');

const dataDir = path.join(__dirname, '..', 'data');
const monitorFile = path.join(dataDir, 'monitorState.json');

if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
if (!fs.existsSync(monitorFile)) fs.writeFileSync(monitorFile, JSON.stringify({}));

const loadMonitorState = () => {
    try {
        return JSON.parse(fs.readFileSync(monitorFile));
    } catch (err) {
        console.error("خطأ في قراءة ملف المراقبة:", err);
        return {};
    }
};

const saveMonitorState = (data) => {
    try {
        fs.writeFileSync(monitorFile, JSON.stringify(data, null, 2));
    } catch (err) {
        console.error("خطأ في حفظ ملف المراقبة:", err);
    }
};

let handlerAttached = false;
const cooldowns = {};

module.exports = {
    command: 'حماية',
    description: 'تفعيل أو تعطيل نظام حماية النخبة التلقائي ضد إزالة الإشراف',
    category: 'owner',
    async execute(sock, m, args) {
        const groupId = m.key.remoteJid;
        const sender = m.key.participant || m.participant || m.key.remoteJid;
        const senderNumber = (sender || '').split('@')[0];

        if (!groupId.endsWith('@g.us')) {
            return sock.sendMessage(groupId, { text: '❌ *هذا الأمر يعمل فقط داخل المجموعات.*' }, { quoted: m });
        }

        // فحص ما إذا كان المرسل من النخبة
        if (!eliteNumbers.includes(senderNumber)) {
            return sock.sendMessage(groupId, { text: '⚠️ *عذراً، هذا الأمر مخصص فقط لأعضاء النخبة في البوت.*' }, { quoted: m });
        }

        // استخراج النص بالكامل لفحص كلمة تعطيل أو تفعيل بذكاء مطلق
        let fullText = '';
        if (args && args.length > 0) {
            fullText = args.join(' ').toLowerCase();
        } else if (m.message && m.message.conversation) {
            fullText = m.message.conversation.toLowerCase();
        } else if (m.message && m.message.extendedTextMessage) {
            fullText = m.message.extendedTextMessage.text.toLowerCase();
        }

        const state = loadMonitorState();

        // 🛑 معالجة أمر التعطيل بدقة تامة
        if (fullText.includes('تعطيل') || fullText.includes('off')) {
            if (state[groupId]) {
                delete state[groupId];
                saveMonitorState(state);
            }
            
            let replyText = '╔═══════════════════════════╗\n';
            replyText +=  '║     🛡️ SAKAbot Security 🛡️     ║\n';
            replyText +=  '╚═══════════════════════════╝\n\n';
            replyText +=  '╭───────────────────────────╮\n';
            replyText +=  '│  ❌ *تم تعطيل نظام الحماية*  │\n';
            replyText +=  '╰───────────────────────────╯\n\n';
            replyText +=  '◈ *الحالة:* متوقف في هذا الجروب.\n';
            replyText +=  '◈ *التأثير:* تم إيقاف المراقبة التلقائية.\n\n';
            replyText +=  '🏛️ *SAKAbot - حماية دائمة وذكية*';

            return sock.sendMessage(groupId, { text: replyText }, { quoted: m });
        }

        // ✅ معالجة أمر التفعيل
        if (fullText.includes('تفعيل') || fullText.includes('on') || !state[groupId]) {
            state[groupId] = true;
            saveMonitorState(state);

            let replyText = '╔═══════════════════════════╗\n';
            replyText +=  '║     🛡️ SAKAbot Security 🛡️     ║\n';
            replyText +=  '╚═══════════════════════════╝\n\n';
            replyText +=  '╭───────────────────────────╮\n';
            replyText +=  '│  ✅ *تم تفعيل نظام الحماية بنجاح* │\n';
            replyText +=  '╰───────────────────────────╯\n\n';
            replyText +=  '📌 *مميزات النظام المفعّلة الآن:*\n';
            replyText +=  '   🔸 *الرصد الفوري:* مراقبة الجروب 24 ساعة.\n';
            replyText +=  '   🔸 *إعادة الترقية:* رد الإشراف لعضو النخبة فوراً.\n';
            replyText +=  '   🔸 *سحب الصلاحيات:* تجريد أي شخص خارج النخبة من الإشراف.\n\n';
            replyText +=  '🏛️ *SAKAbot - الأقوى والأفضل تكنلوجياً*';

            await sock.sendMessage(groupId, { text: replyText }, { quoted: m });
        }

        // تفعيل مستمع الأحداث في الخلفية لو مش متعقب
        if (handlerAttached) return;

        sock.ev.on('group-participants.update', async (update) => {
            const currentState = loadMonitorState();
            const updateGroupId = update.id;

            // التحقق الدقيق هل الجروب مفعلة فيه الحماية من الملف أم لا
            if (!currentState[updateGroupId]) return;
            if (cooldowns[updateGroupId]) return;

            cooldowns[updateGroupId] = true;
            setTimeout(() => delete cooldowns[updateGroupId], 1000);

            try {
                const metadata = await sock.groupMetadata(updateGroupId);
                const botId = jidDecode(sock.user.id).user + '@s.whatsapp.net';
                const participants = metadata.participants;

                const toDemote = [];
                const toPromote = [];

                for (const p of participants) {
                    const num = p.id.split('@')[0];
                    const isEliteMember = eliteNumbers.includes(num);

                    if (p.admin && !isEliteMember && p.id !== botId && p.id !== metadata.owner) {
                        toDemote.push(p.id);
                    }

                    if (!p.admin && isEliteMember) {
                        toPromote.push(p.id);
                    }
                }

                if (toDemote.length === 0 && toPromote.length === 0) return;

                await sock.sendMessage(updateGroupId, {
                    text: '╔═══════════════════════════╗\n' +
                          '║   ⚠️ *تــحــذيــر أَمــنــي*   ⚠️   ║\n' +
                          '╚═══════════════════════════╝\n\n' +
                          '🚨 *تم رصد محاولة تلاعب أو تعديل في الإشراف!*\n\n' +
                          '⏳ *جاري اتخاذ الإجراءات الفورية والتصحيحية...*\n\n' +
                          '🏛️ *SAKAbot Elite Protection*'
                });

                if (toDemote.length > 0) {
                    for (let i = 0; i < toDemote.length; i += 1025) {
                        const chunk = toDemote.slice(i, i + 1025);
                        await sock.groupParticipantsUpdate(updateGroupId, chunk, 'demote').catch(console.error);
                        if (i + 1025 < toDemote.length) await new Promise(res => setTimeout(res, 10));
                    }
                }

                if (toPromote.length > 0) {
                    for (let i = 0; i < toPromote.length; i += 1025) {
                        const chunk = toPromote.slice(i, i + 1025);
                        await sock.groupParticipantsUpdate(updateGroupId, chunk, 'promote').catch(console.error);
                        if (i + 1025 < toPromote.length) await new Promise(res => setTimeout(res, 10));
                    }
                }

                await sock.sendMessage(updateGroupId, {
                    text: '╔═══════════════════════════╗\n' +
                          '║   🛡️ *تـم تـصـحـيـح الوضـع*   🛡️   ║\n' +
                          '╚═══════════════════════════╝\n\n' +
                          `📌 *نتائج المعالجة التلقائية:*\n` +
                          `  🔹 *تم سحب الإشراف من:* ${toDemote.length} عضو\n` +
                          `  🔸 *تمت ترقية أعضاء النخبة:* ${toPromote.length} عضو\n\n` +
                          '🚀 *الوضع الآن آمن تماماً وتحت السيطرة.*\n\n' +
                          '🏛️ *SAKAbot - حماية ذكية لا تُقهر*'
                });

            } catch (err) {
                console.error("خطأ أثناء تنفيذ حماية النخبة:", err);
            }
        });

        handlerAttached = true;
    }
};
