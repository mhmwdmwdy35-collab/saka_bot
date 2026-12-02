const { loadPlugins } = require('./plugins');
const config = require('../config');
const logger = require('../utils/console');
const fs = require('fs-extra');
const path = require('path');
const { isElite } = require('../haykala/elite');
const { playSound } = require('../main');
const { sendButtons } = require('../utils/buttons');

const commands = new Map();

const AUTO_FOOTER = 'SAKAbot - الأقوى والأفضل دائماً';
const MAX_AUTO_LEN = 1000;

// ✅ خيارات كل أمر (هتظهر كأزرار تحت رده)
// text: اللي مكتوب على الزرار | cmd: الأمر اللي بيتنفذ (بدون النقطة)
// target: true لو الأمر محتاج عضو (reply أو mention)
const COMMAND_OPTIONS = {
    'المحذوف': [
        { text: 'المحذوف',       cmd: 'المحذوف',       target: true },
        { text: 'المحذوف ميديا', cmd: 'المحذوف ميديا', target: true }
    ]
    // مثال لأمر تاني:
    // 'اسم_الأمر': [
    //     { text: 'الخيار الأول', cmd: 'اسم_الأمر خيار1' },
    //     { text: 'الخيار التاني', cmd: 'اسم_الأمر خيار2' }
    // ]
};

function autoButtonsSock(sock, commandName, targetDigits) {
    // تشغيل/إيقاف من Railway: AUTO_BUTTONS=1 للتشغيل، ومسحه للإيقاف
    if (process.env.AUTO_BUTTONS !== '1') return sock;

    const options = COMMAND_OPTIONS[commandName];
    if (!options || options.length === 0) return sock;                 // أمر من غير خيارات: رد عادي
    if (options.some(o => o.target) && !targetDigits) return sock;     // محتاج عضو ومفيش: رد عادي

    const P = config.prefix || '.';
    const buttons = options.map(o => ({
        name: 'quick_reply',
        params: {
            display_text: o.text,
            id: `${P}${o.cmd}${o.target && targetDigits ? ' ' + targetDigits : ''}`
        }
    }));

    return new Proxy(sock, {
        get(target, prop) {
            if (prop === 'sendMessage') {
                return async (jid, content, opts) => {
                    const keys = content ? Object.keys(content) : [];
                    const isPlainText = typeof content?.text === 'string'
                        && content.text.length > 0
                        && content.text.length <= MAX_AUTO_LEN
                        && keys.every(k => k === 'text' || k === 'mentions');
                    if (isPlainText) {
                        try {
                            return await sendButtons(target, jid, {
                                body: content.text,
                                footer: AUTO_FOOTER,
                                buttons,
                                mentions: content.mentions
                            }, opts?.quoted);
                        } catch (e) {
                            console.error('[auto-buttons] فشل، بيتبعت نص عادي:', e.message);
                        }
                    }
                    return target.sendMessage(jid, content, opts);
                };
            }
            const v = target[prop];
            return typeof v === 'function' ? v.bind(target) : v;
        }
    });
}

function cmd(options = {}) {
    if (!options.name || !options.exec) {
        throw new Error('يجب تحديد اسم الأمر ودالة التنفيذ');
    }

    commands.set(options.name.toLowerCase(), {
        name: options.name,
        exec: options.exec,
        description: options.description || '',
        usage: options.usage || '',
        category: options.category || 'عام',
        cooldown: options.cooldown || 0,
        owner: options.owner || false,
        group: options.group || false,
    });

    logger.info(`تم تسجيل الأمر: ${options.name}`);
}

async function handleMessages(sock, { messages }) {
    let message;
    try {
        message = messages[0];
        if (!message) return;

        // ✅ قراءة ضغطات الأزرار (Native Flow / Buttons / List)
        let buttonId = '';
        try {
            const ir = message.message?.interactiveResponseMessage;
            if (ir?.nativeFlowResponseMessage?.paramsJson) {
                buttonId = JSON.parse(ir.nativeFlowResponseMessage.paramsJson).id || '';
            }
        } catch (e) {}

        const body = buttonId ||
                     message.message?.buttonsResponseMessage?.selectedButtonId ||
                     message.message?.listResponseMessage?.singleSelectReply?.selectedRowId ||
                     message.message?.conversation ||
                     message.message?.extendedTextMessage?.text ||
                     message.message?.imageMessage?.caption ||
                     message.message?.videoMessage?.caption || '';

        if (!body) return;

        const currentPrefix = config.prefix;
        if (!body.toLowerCase().startsWith(currentPrefix.toLowerCase())) return;

        const parts = body.slice(currentPrefix.length).trim().split(/\s+/);
        const command = parts[0]?.toLowerCase();
        const args = parts.slice(1);
        if (!command) return;

        const commandWithoutPrefix = command.replace(currentPrefix, '');
        logger.info(`تم استلام أمر: ${commandWithoutPrefix} من: ${message.key.remoteJid}`);

        const botPath = path.join(__dirname, '../data/bot.txt');
        let botStatus = '[on]';
        try {
            if (fs.existsSync(botPath)) {
                botStatus = fs.readFileSync(botPath, 'utf8').trim();
            }
        } catch (err) {
            logger.warn('تعذر قراءة ملف bot.txt:', err.message);
        }

      
        if (botStatus === '[off]' && commandWithoutPrefix !== 'bot') {
            logger.warn(`البوت موقوف. تجاهل الأمر: ${commandWithoutPrefix}`);
            return;
        }

        
        let senderNumber;
        if (message.key.remoteJid.endsWith('@g.us')) {
            senderNumber = message.key.participant?.split('@')[0] || '';
        } else {
            senderNumber = message.key.remoteJid.split('@')[0];
        }

        // التحقق من وضع النخبة
        const modePath = path.join(__dirname, '../data/mode.txt');
        let eliteMode = false;
        try {
            if (fs.existsSync(modePath)) {
                const modeValue = fs.readFileSync(modePath, 'utf8').trim();
                eliteMode = modeValue === '[on]';
            }
        } catch (err) {
            logger.warn('تعذر قراءة ملف mode.txt:', err.message);
        }

        if (eliteMode && !isElite(senderNumber)) {
            logger.warn(`تجاهل من غير النخبة: ${senderNumber}`);
            return;
        }

        const plugins = await loadPlugins();
        const handler = plugins[commandWithoutPrefix];
        if (!handler) {
            logger.warn(`أمر غير معروف: ${commandWithoutPrefix}`);
            return;
        }

        message.args = args;
        message.command = command;
        message.prefix = currentPrefix;

        if (handler.elite && !config.owners.includes(senderNumber)) {
            logger.warn(`محاولة أمر نخبة من غير مصرح: ${senderNumber}`);
            await sock.sendMessage(message.key.remoteJid, {
                text: config.messages.ownerOnly
            });
            return;
        }

        if (handler.group && !message.key.remoteJid.endsWith('@g.us')) {
            await sock.sendMessage(message.key.remoteJid, {
                text: config.messages.groupOnly
            });
            return;
        }

        // ✅ العضو المستهدف (reply / mention / رقم في الأمر) عشان يتحط جوه الأزرار
        const ctx = message.message?.extendedTextMessage?.contextInfo;
        const targetRaw = ctx?.participant || ctx?.mentionedJid?.[0] || args.find(a => /^\d+$/.test(a)) || '';
        const targetDigits = String(targetRaw).replace(/[^0-9]/g, '');

        const cmdSock = autoButtonsSock(sock, commandWithoutPrefix, targetDigits);

        if (typeof handler === 'function') {
            await handler(cmdSock, message, args);
        } else if (typeof handler.execute === 'function') {
            await handler.execute(cmdSock, message, args);
        } else {
            throw new Error('المعالج غير صالح: لا توجد دالة execute');
        }

        logger.success(`تم تنفيذ الأمر: ${command}`);
    } catch (error) {
        logger.error(`✗ خطأ في معالجة الرسالة: ${error.stack}`);
        playSound('ERROR');
        if (message?.key?.remoteJid) {
            await sock.sendMessage(message.key.remoteJid, {
                text: config.messages.error
            }).catch(() => {});
        }
    }
}

async function handleCommand(sock, msg, command, args) {
    const cmd = commands.get(command.toLowerCase());
    if (!cmd) return;

    try {
        if (cmd.owner && !config.owners.includes(msg.sender)) {
            return msg.reply(config.messages.ownerOnly);
        }

        if (cmd.group && !msg.isGroup) {
            return msg.reply(config.messages.groupOnly);
        }

        if (msg.isGroup && config.allowedGroups.length > 0 && !config.allowedGroups.includes(msg.chat)) {
            return msg.reply(config.messages.notAllowedGroup);
        }

        await cmd.exec(sock, msg, args);
    } catch (error) {
        logger.error(`✗ خطأ في تنفيذ الأمر ${command}:`, error);
        playSound('ERROR');
        msg.reply(config.messages.error);
    }
}

function createPluginHandler(options = {}) {
    const pluginHandler = options.execute || (() => {});
    pluginHandler.elite = options.elite || false;
    pluginHandler.group = options.group || false;
    pluginHandler.desc = options.desc || 'لا يوجد وصف';
    pluginHandler.command = options.command || 'لا يوجد أمر محدد';
    pluginHandler.usage = options.usage || 'لا توجد معلومات استخدام';
    return pluginHandler;
}

function handleMessagesLoader() {
    logger.info("تم تهيئة نظام الرسائل بنجاح.");
}

module.exports = {
    handleMessages,
    handleCommand,
    cmd,
    commands,
    createPluginHandler,
    handleMessagesLoader
};