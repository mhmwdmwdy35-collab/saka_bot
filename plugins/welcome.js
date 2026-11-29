const fs = require('fs');
const path = require('path');

const activePath = path.join(__dirname, '..', 'data', 'activeWelcome.json');
if (!fs.existsSync(activePath)) fs.writeFileSync(activePath, JSON.stringify([]));

const welcomed = new Set();
let welcomeListenerAdded = false;

module.exports = {
  command: 'ترحيب',
  category: 'group',
  description: 'تفعيل أو تعطيل الترحيب في المجموعة',

  async execute(sock, msg) {
    const groupJid = msg.key.remoteJid;
    const text = msg.message?.conversation || msg.message?.extendedTextMessage?.text || '';

    let activeGroups = JSON.parse(fs.readFileSync(activePath, 'utf8'));

    if (text.includes('قفل')) {
      if (!activeGroups.includes(groupJid)) {
        return await sock.sendMessage(groupJid, {
          text: '⚠️ الترحيب معطل بالفعل في هذه المجموعة.'
        }, { quoted: msg });
      }

      activeGroups = activeGroups.filter(jid => jid !== groupJid);
      fs.writeFileSync(activePath, JSON.stringify(activeGroups, null, 2));

      return await sock.sendMessage(groupJid, {
        text: '⛔ تم تعطيل الترحيب في هذه المجموعة.'
      }, { quoted: msg });
    }

    if (activeGroups.includes(groupJid)) {
      return await sock.sendMessage(groupJid, {
        text: '✅ الترحيب مفعل مسبقاً في هذه المجموعة.'
      }, { quoted: msg });
    }

    activeGroups.push(groupJid);
    fs.writeFileSync(activePath, JSON.stringify(activeGroups, null, 2));

    await sock.sendMessage(groupJid, {
      text: '✅ تم تفعيل الترحيب في هذه المجموعة.'
    }, { quoted: msg });

    if (!welcomeListenerAdded) {
      welcomeListenerAdded = true;

      sock.ev.on('group-participants.update', async (update) => {
        const groupId = update.id;
        const joined = update.participants;
        if (update.action !== 'add') return;

        const activeGroups = JSON.parse(fs.readFileSync(activePath, 'utf8'));
        if (!activeGroups.includes(groupId)) return;

        for (const participant of joined) {
          const key = `${groupId}:${participant}`;
          if (welcomed.has(key)) continue;

          welcomed.add(key);

          let ppUrl = await sock.profilePictureUrl(participant, 'image').catch(() => null);
          if (!ppUrl) {
            ppUrl = await sock.profilePictureUrl(groupId, 'image').catch(() => null);
          }

          const msg = `
*❛ ━━━━━━･❪ ❁ ❫ ･━━━━━━ ❜*
❒ *╭┈⊰* 🍷𝑾𝑬𝑳𝑪𝑶𝑴𝑬❄ *⊰┈ ✦*
*┊˹🌑˼┊ 𝑯𝑬𝒀*
┊˹🔱˼┊ @${participant.split('@')[0]}
┊📩 *𝑾𝑬𝑳𝑪𝑶𝑴𝑬 𝑻𝑶 𝑴𝒆𝒍𝒊𝒐𝒅𝒂𝒔 𝒁𝑶𝑵𝑬*

> *𝑾𝑬’𝑹𝑬 𝑷𝑹𝑶𝑼𝑫 𝑶𝑭 𝒀𝑶𝑼┊˹🌑˼┊*
*❛ ━━━━━━･❪ ❁ ❫ ･━━━━━━ ❜*
> 𝑴𝒆𝒍𝒊𝒐𝒅𝒂𝒔 𝑩𝒐𝒕
`;

          const media = ppUrl
            ? { image: { url: ppUrl }, caption: msg }
            : { text: msg };

          await sock.sendMessage(groupId, {
            ...media,
            mentions: [participant]
          });
        }
      });
    }
  }
};