const fs = require('fs');
const { join } = require('path');
const { eliteNumbers } = require('../haykala/elite.js');
const { jidDecode } = require('@whiskeysockets/baileys');

const decode = jid => (jidDecode(jid)?.user || jid.split('@')[0]) + '@s.whatsapp.net';

module.exports = {
    command: 'ح',
    description: 'حماية المجموعة من التغييرات غير المصرح بها',
    usage: '.ح [شغل/طفي/حالة/مطلقة]',
    category: 'ادارة',

    async execute(sock, msg) {
        try {
            const groupJid = msg.key.remoteJid;
            const sender = decode(msg.key.participant || groupJid);
            const senderLid = sender.split('@')[0];
            const args = msg.message?.conversation?.split(' ') || msg.message?.extendedTextMessage?.text?.split(' ') || [];
            
            // التحقق من الصلاحيات
            if (!eliteNumbers.includes(senderLid)) {
                return await sock.sendMessage(groupJid, { 
                    text: '❗ لا تملك صلاحية استخدام هذا الأمر.' 
                }, { quoted: msg });
            }

            // التحقق من أن الأمر في مجموعة
            if (!groupJid.endsWith('@g.us')) {
                return await sock.sendMessage(groupJid, { 
                    text: '❗ هذا الأمر يعمل فقط داخل المجموعات.' 
                }, { quoted: msg });
            }

            // قراءة ملف الحماية أو إنشائه إذا لم يكن موجوداً
            const proJsonPath = join(process.cwd(), 'pro.json');
            let protectionData = { groups: {} };

            if (fs.existsSync(proJsonPath)) {
                protectionData = JSON.parse(fs.readFileSync(proJsonPath, 'utf8'));
            } else {
                fs.writeFileSync(proJsonPath, JSON.stringify(protectionData, null, 2));
            }

            // التحقق من أن البوت مشرف
            const groupMetadata = await sock.groupMetadata(groupJid);
            const botNumber = decode(sock.user.id);
            const isBotAdmin = groupMetadata.participants.some(p => 
                decode(p.id) === botNumber && (p.admin === 'admin' || p.admin === 'superadmin')
            );

            if (!isBotAdmin) {
                return await sock.sendMessage(groupJid, { 
                    text: '❌ يجب ترقية البوت إلى مشرف أولاً.' 
                }, { quoted: msg });
            }

            // تهيئة بيانات المجموعة إذا لم تكن موجودة
            if (!protectionData.groups[groupJid]) {
                protectionData.groups[groupJid] = {
                    enabled: false,
                    fullpro: false,
                    admins: [],
                    groupName: groupMetadata.subject,
                    groupId: groupJid,
                    lastUpdate: new Date().toISOString()
                };
            }

            // معالجة الأوامر
            if (!args[1] || args[0] === 'ح') {
                // تفعيل الحماية العادية
                const currentAdmins = groupMetadata.participants
                    .filter(p => p.admin === 'admin' || p.admin === 'superadmin')
                    .map(p => ({ id: p.id, admin: p.admin }));

                protectionData.groups[groupJid] = {
                    ...protectionData.groups[groupJid],
                    enabled: true,
                    fullpro: false,
                    admins: currentAdmins,
                    lastUpdate: new Date().toISOString()
                };

                fs.writeFileSync(proJsonPath, JSON.stringify(protectionData, null, 2));
                return await sock.sendMessage(groupJid, { 
                    text: '✅ تم تفعيل الحماية العادية' 
                }, { quoted: msg });
            }

            switch (args[1]) {
                case 'حالة':
                    const status = protectionData.groups[groupJid];
                    const statusMessage = [
                        '📊 *حالة الحماية في المجموعة:*',
                        `🛡️ الحماية العادية: ${status.enabled ? '✅ مفعلة' : '❌ معطلة'}`,
                        `⚜️ الحماية المطلقة: ${status.fullpro ? '✅ مفعلة' : '❌ معطلة'}`
                    ].join('\n');
                    return await sock.sendMessage(groupJid, { text: statusMessage }, { quoted: msg });

                case 'شغل':
                    protectionData.groups[groupJid].enabled = true;
                    protectionData.groups[groupJid].fullpro = false;
                    protectionData.groups[groupJid].lastUpdate = new Date().toISOString();
                    fs.writeFileSync(proJsonPath, JSON.stringify(protectionData, null, 2));
                    return await sock.sendMessage(groupJid, { 
                        text: '✅ تم تفعيل الحماية العادية\n❎ تم تعطيل الحماية المطلقة تلقائياً' 
                    }, { quoted: msg });

                case 'طفي':
                    protectionData.groups[groupJid].enabled = false;
                    protectionData.groups[groupJid].lastUpdate = new Date().toISOString();
                    fs.writeFileSync(proJsonPath, JSON.stringify(protectionData, null, 2));
                    return await sock.sendMessage(groupJid, { 
                        text: '✅ تم تعطيل الحماية' 
                    }, { quoted: msg });

                case 'مطلقة':
                    if (args[2] === 'شغل') {
                        protectionData.groups[groupJid].fullpro = true;
                        protectionData.groups[groupJid].enabled = false;
                        protectionData.groups[groupJid].lastUpdate = new Date().toISOString();
                        fs.writeFileSync(proJsonPath, JSON.stringify(protectionData, null, 2));
                        return await sock.sendMessage(groupJid, { 
                            text: '✅ تم تفعيل الحماية المطلقة\n❎ تم تعطيل الحماية العادية تلقائياً' 
                        }, { quoted: msg });
                    } else if (args[2] === 'طفي') {
                        protectionData.groups[groupJid].fullpro = false;
                        protectionData.groups[groupJid].lastUpdate = new Date().toISOString();
                        fs.writeFileSync(proJsonPath, JSON.stringify(protectionData, null, 2));
                        return await sock.sendMessage(groupJid, { 
                            text: '✅ تم تعطيل الحماية المطلقة' 
                        }, { quoted: msg });
                    }
                    return await sock.sendMessage(groupJid, { 
                        text: '❌ الرجاء تحديد الحالة: ح مطلقة شغل/طفي' 
                    }, { quoted: msg });

                default:
                    const helpMessage = [
                        '❌ أمر غير صالح',
                        '',
                        'استخدم:',
                        '.ح - تفعيل الحماية العادية',
                        '.ح شغل - تفعيل الحماية العادية',
                        '.ح طفي - تعطيل الحماية',
                        '.ح حالة - عرض حالة الحماية',
                        '.ح مطلقة شغل - تفعيل الحماية المطلقة',
                        '.ح مطلقة طفي - تعطيل الحماية المطلقة'
                    ].join('\n');
                    return await sock.sendMessage(groupJid, { text: helpMessage }, { quoted: msg });
            }

        } catch (error) {
            console.error('❌ خطأ في أمر الحماية:', error);
            await sock.sendMessage(msg.key.remoteJid, { 
                text: `❌ حدث خطأ أثناء تنفيذ الأمر:\n\n${error.message || error.toString()}` 
            }, { quoted: msg });
        }
    }
};