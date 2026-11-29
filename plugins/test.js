const fs = require('fs');
const path = require('path');

module.exports = {
  command: 't',
  description: 'اختبار قوة 𝑴𝒆𝒍𝒊𝒐𝒅𝒂𝒔 🌑 ',
  usage: '.تست',
  category: '𝕯𝖊𝖒𝖔𝖓 𝕿𝖔𝖔𝖑𝖘',

  async execute(sock, msg) {
    try {
      const demonicText = `
╗════════◇═══════╔
  
       𖤐 𝑬𝑽𝑰𝑳 𝑴𝒆𝒍𝒊𝒐𝒅𝒂𝒔 🌑  𖤐

╝════════◇═══════╚
┓━━━━━━━◆━━━━━━━━┏
   *« 𝐓𝐇𝐄 𝐃𝐄𝐌𝐎𝐍 𝐈𝐒 𝐖𝐀𝐓𝐂𝐇𝐈𝐍𝐆 »*

     *𝑴𝒆𝒍𝒊𝒐𝒅𝒂𝒔 𝑰𝑺 𝑯𝑬𝑹𝑬 🌑*     
┛━━━━━━━◆━━━━━━━━┗
            ✧⋄⋆⋅⋆⋄✧⋄⋆⋅⋆⋄✧⋄⋆⋅⋆⋄✧`;

      const imagePath = path.join(__dirname, '../image.jpeg');
      const hasImage = fs.existsSync(imagePath);
      const imageBuffer = hasImage ? fs.readFileSync(imagePath) : null;

      await sock.sendMessage(
        msg.key.remoteJid,
        {
          text: demonicText,
          contextInfo: {
            externalAdReply: {
              title: "𖤐 𝑴𝒆𝒍𝒊𝒐𝒅𝒂𝒔'𝒔 𝑫𝑶𝑴𝑨𝑰𝑵 𖤐",
              body: "𝐃𝐀𝐑𝐄 𝐓𝐨 𝐄𝐍𝐓𝐄𝐑? 𝐘𝐎𝐔'𝐋𝐋 𝐁𝐔𝐑𝐍 🌑",
              thumbnail: imageBuffer,
              mediaType: 1,
              sourceUrl: "https://t.me/ASHURA_Realm",
              renderLargerThumbnail: true,
              showAdAttribution: false
            }
          }
        },
        { quoted: msg }
      );

    } catch (err) {
      const errorDesign = `
╭─⚡| 𝑴𝒆𝒍𝒊𝒐𝒅𝒂𝒔🌑 '𝒔 𝑾𝑹𝑨𝑻𝑯 |⚡─╮
│
│ *« 𝐄𝐑𝐑𝐎𝐔𝐑 »* 
│ ${err.message || '𝐔𝐍𝐊𝐍𝐎𝐖𝐍 𝐃𝐄𝐌𝐎𝐍 𝐅𝐎𝐑𝐂𝐄'}
│
╰─────────────⚔️────────╯`;
      
      await sock.sendMessage(msg.key.remoteJid, {
        text: errorDesign
      }, { quoted: msg });
    }
  }
};