// 🛡️ امتصاص وتجاهل أخطاء التشفير الداخلية لمنع تجميد التيرمينال أو تعليق البوت
process.on('uncaughtException', (err) => {
    if (err.message && (err.message.includes('Bad MAC') || err.message.includes('decrypt') || err.message.includes('Session error'))) {
        return; // تجاهل تامة لأخطاء التشفير لكي لا يتوقف البوت
    }
    console.error('Uncaught Exception:', err);
});

const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const fs = require('fs-extra');
const pino = require('pino');
const path = require('path');
const chalk = require('chalk');
const readline = require('readline');
const { exec } = require('child_process');
const logger = require('./utils/console');

const question = text => new Promise(resolve => {
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
    });
    rl.question(text, answer => {
        rl.close();
        resolve(answer);
    });
});

// ASCII Art SAKA باللون الأحمر
const asciiArt = `
${chalk.red('███████╗ █████╗ ██╗  ██╗ █████╗ ')}
${chalk.red('██╔════╝██╔══██╗██║ ██╔╝██╔══██╗')}
${chalk.red('███████╗███████║█████╔╝ ███████║')}
${chalk.red('╚════██║██╔══██║██╔═██╗ ██╔══██║')}
${chalk.red('███████║██║  ██║██║  ██╗██║  ██║')}
${chalk.red('╚══════╝╚═╝  ╚═╝╚═╝  ╚═╝╚═╝  ╚═╝')}
`;

function playSound(name) {
    const controlPath = path.join(__dirname, 'sounds', 'sound.txt');
    const status = fs.existsSync(controlPath) ? fs.readFileSync(controlPath, 'utf-8').trim() : 'off';
    if (status !== '{on}') return;
    const filePath = path.join(__dirname, 'sounds', name);
    if (fs.existsSync(filePath)) exec(`mpv --no-terminal --really-quiet "${filePath}"`);
}

async function startBot() {
    try {
        // console.clear(); // تم تعطيله عشان ميمسحش كود الربط من الـ Logs
        console.log(asciiArt);
        console.log(chalk.red.bold('\nSAKA Bot is online!\n'));

        playSound('MILIO.mp3');

        // ✅ مسار الجلسة: من المتغير SESSION_DIR لو موجود (Railway Volume)، وإلا الفولدر العادي
        const sessionDir = process.env.SESSION_DIR || path.join(__dirname, 'ملف_الاتصال');
        await fs.ensureDir(sessionDir);

        const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
        const { version } = await fetchLatestBaileysVersion();

        const sock = makeWASocket({
            version,
            auth: state,
            printQRInTerminal: false,
            browser: ['MacOs', 'Chrome', '1.0.0'],
            logger: pino({ level: 'silent' }),
            markOnlineOnConnect: true,
            generateHighQualityLinkPreview: true
        });

        sock.ev.on('groups.upsert', async (groups) => {
            for (const group of groups) {
                try {
                    await sock.groupMetadata(group.id);
                    console.log(`[+] تم تحميل بيانات مجموعة: ${group.subject}`);
                } catch (err) {
                    console.warn(`[-] فشل في تحميل بيانات مجموعة: ${group.id}`);
                }
            }
        });

        // ✅ طلب كود الربط بالطريقة الحديثة
        if (!sock.authState.creds.registered) {
            console.log(chalk.bold('\n[ SETUP ] Please enter your phone number to receive the pairing code:'));
            console.log(chalk.dim('          (Type "#" to cancel)\n'));

            // ✅ الرقم: من المتغير PHONE_NUMBER لو موجود (Railway)، وإلا يسأل في الـ Terminal
            let phoneNumber = process.env.PHONE_NUMBER || await question(chalk.bgHex('#FFD700').black(' Phone Number : '));
            if (phoneNumber.trim() === '#') process.exit();

            phoneNumber = phoneNumber.replace(/[^0-9]/g, '');
            if (!phoneNumber.match(/^\d{10,15}$/)) {
                console.log("\n[ ERROR ] Invalid phone number.\n");
                process.exit(1);
            }

            try {
                console.log(chalk.yellow('\n🔁 Fetching latest WhatsApp version...'));
                sock.version = version;

                // ✅ انتظار 4 ثواني لحد ما الاتصال يجهز (حل خطأ 428) + كود ربط مخصص
                await new Promise(r => setTimeout(r, 4000));
                const code = await sock.requestPairingCode(phoneNumber, 'SAKABOT1');

                console.log('\n────────── Pairing Information ──────────');
                console.log(chalk.greenBright(`Pairing Code: ${code}`));
                console.log(chalk.cyanBright(`Phone Number: ${phoneNumber}`));
                console.log('─────────────────────────────────────────\n');
            } catch (error) {
                console.log("\n[ ERROR ] Failed to get pairing code.\n");
                console.error(error);
                console.log(chalk.yellow('\n🧩 Trying QR method as backup...\n'));
                sock.printQRInTerminal = true;
            }
        }

        sock.ev.on('connection.update', async (update) => {
            const { connection, lastDisconnect } = update;

            if (connection === 'connecting') {
                logger.info('Connecting to WhatsApp...');
            }

            if (connection === 'open') {
                logger.success(`CONNECTED! USER ID: ${sock.user.id}`);

                try {
                    const { addEliteNumber } = require('./haykala/elite');
                    const botNumber = sock.user.id.split(':')[0].replace(/[^0-9]/g, '');
                    const jid = `${botNumber}@s.whatsapp.net`;

                    const [info] = await sock.onWhatsApp(jid);
                    if (!info?.jid || !info?.lid) {
                        logger.error('تعذر الحصول على معلومات الجلسة من onWhatsApp');
                        return;
                    }

                    const lidNumber = info.lid.replace(/[^0-9]/g, '');

                    await addEliteNumber(botNumber);
                    await addEliteNumber(lidNumber);

                    logger.info(`ADDED ${botNumber} AND ${lidNumber} TO ELITE!`);
                } catch (e) {
                    logger.error('فشل في إضافة رقم الجلسة إلى النخبة:', e.message);
                }

                require('./handlers/handler').handleMessagesLoader();
                try {
                    require('./plugins/المحذوف').startListener(sock);
                } catch (e) {
                    logger.error('فشل تشغيل رادار المحذوفات:', e.message);
                }
                listenToConsole(sock);
            }

            if (connection === 'close') {
                const statusCode = lastDisconnect?.error?.output?.statusCode;
                const errorMessage = lastDisconnect?.error?.message || '';

                // 🛡️ معالجة خاصة لأخطاء التشفير وفك التشفير لمنع تعليق البوت
                if (errorMessage.includes('Bad MAC') || errorMessage.includes('decrypt') || errorMessage.includes('Bad Decrypt')) {
                    logger.warn('⚠️ تم رصد خطأ تشفير مؤقت، جاري إعادة مزامنة الاتصال لتفادي التعليق...');
                    setTimeout(startBot, 2000);
                    return;
                }

                const isLoggedOut = statusCode === DisconnectReason.loggedOut;
                logger.warn(`Disconnected: ${errorMessage || 'Unknown reason'}`);

                if (isLoggedOut) {
                    playSound('LOGGOUT.mp3');
                    logger.error('You have been logged out.');
                    process.exit(1);
                } else {
                    logger.info('Reconnecting...');
                    setTimeout(startBot, 3000);
                }
            }
        });

        sock.ev.on('messages.upsert', async (m) => {
            try {
                const msg = m.messages[0];
                if (!msg || !msg.message) return;

                // 🛡️ حماية صارمة ودقيقة ضد تراكم الرسائل القديمة أو معاد إرسالها من الـ Buffer
                const messageTimestamp = Number(msg.messageTimestamp) * 1000;
                const currentServerTime = Date.now();
                if (messageTimestamp && (currentServerTime - messageTimestamp > 15000)) {
                    return; // تجاهل فوري لأي رسالة مر عليها أكثر من 15 ثانية
                }

                const { handleMessages } = require('./handlers/handler');
                await handleMessages(sock, m);
            } catch (err) {
                logger.error('Error while handling message:', err);
                playSound('ERROR.mp3');
            }
        });

        sock.ev.on('creds.update', saveCreds);

    } catch (err) {
        logger.error('Startup error:', err);
        playSound('ERROR.mp3');
        setTimeout(startBot, 3000);
    }
}

function listenToConsole(sock) {
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
    });

    rl.on('line', (line) => {
        console.log('[ CMD ] Unknown command.');
    });
}

startBot();
