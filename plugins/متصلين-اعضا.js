/* ================= الإعدادات ================= */
const MAX_MEMBERS = 400;          // أقصى عدد أعضاء يتفحصوا
const SUB_DELAY_MS = 120;         // تأخير بين كل اشتراك
const WAIT_MS = 7000;             // وقت انتظار الردود بعد آخر اشتراك
const COOLDOWN_MS = 60000;        // تبريد الجروب بين فحصين
const MAX_LIST = 80;              // أقصى عدد أسماء في الرد
const ONLINE = new Set(['available', 'composing', 'recording', 'paused']);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const dg = j => String(j || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');

global.presenceSeen = global.presenceSeen || new Map();        // رقم → { status, t }
global.presenceCooldown = global.presenceCooldown || new Map();
global.presenceRunning = global.presenceRunning || new Set();

/* ---------- الاستماع لحالة الأعضاء (مرة واحدة لكل اتصال) ---------- */
function startListener(sock) {
  const ev = sock?.ev;
  if (!ev) return;
  globalThis.__presenceEvs = globalThis.__presenceEvs || new WeakSet();
  if (globalThis.__presenceEvs.has(ev)) return;
  globalThis.__presenceEvs.add(ev);

  ev.on('presence.update', ({ presences }) => {
    try {
      const now = Date.now();
      for (const [jid, data] of Object.entries(presences || {})) {
        const key = dg(jid);
        if (key) global.presenceSeen.set(key, { status: data?.lastKnownPresence || '', t: now });
      }
      if (global.presenceSeen.size > 5000) {            // تنظيف القديم
        for (const [k, v] of global.presenceSeen) if (now - v.t > 10 * 60000) global.presenceSeen.delete(k);
      }
    } catch (e) { console.error('[المتصلين]', e.message); }
  });
}

/* ---------- الأمر ---------- */
module.exports = {
  command: ['المتصلين'],
  category: 'ادارة',
  description: 'عرض الأعضاء المتصلين الآن (اللي ظهورهم مش مخفي)',
  usage: '.المتصلين',
  startListener,

  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const reply = (text, extra) => sock.sendMessage(jid, { text, ...(extra || {}) }, { quoted: msg });

    if (!jid.endsWith('@g.us')) return reply('🚨 الأمر ده للجروبات بس.');
    startListener(sock);

    if (global.presenceRunning.has(jid)) return reply('⏳ فيه فحص شغال في الجروب ده بالفعل، استنى يخلص.');
    const wait = COOLDOWN_MS - (Date.now() - (global.presenceCooldown.get(jid) || 0));
    if (wait > 0) return reply(`⏳ استنى ${Math.ceil(wait / 1000)} ثانية قبل الفحص الجاي.`);

    global.presenceRunning.add(jid);
    global.presenceCooldown.set(jid, Date.now());

    try {
      const meta = await sock.groupMetadata(jid);
      const botIds = [dg(sock.user?.id), dg(sock.user?.lid)].filter(Boolean);
      const idsOf = p => [p.id, p.lid, p.phoneNumber, p.jid].map(dg).filter(Boolean);

      let parts = (meta.participants || []).filter(p => !idsOf(p).some(d => botIds.includes(d)));
      const total = parts.length;
      if (parts.length > MAX_MEMBERS) parts = parts.slice(0, MAX_MEMBERS);

      const eta = Math.ceil((parts.length * SUB_DELAY_MS + WAIT_MS) / 1000);
      await reply(`🔎 بفحص ${parts.length} عضو... (حوالي ${eta} ثانية)` + (total > parts.length ? `\n⚠️ الجروب فيه ${total} عضو، هفحص أول ${MAX_MEMBERS} بس.` : ''));
      await sock.sendMessage(jid, { react: { text: '🔎', key: msg.key } }).catch(() => {});
      try { await sock.sendPresenceUpdate('available'); } catch (e) {}

      const start = Date.now();
      for (const p of parts) {
        // نفضّل رقم التليفون (@s.whatsapp.net) لو متاح
        const target = [p.phoneNumber, p.jid, p.id].find(x => String(x || '').endsWith('@s.whatsapp.net')) || p.id;
        try { await sock.presenceSubscribe(target); } catch (e) { /* عضو واحد فشل مش هيوقف الباقي */ }
        await sleep(SUB_DELAY_MS);
      }
      await sleep(WAIT_MS);

      let answered = 0;
      const online = [];
      for (const p of parts) {
        let rec = null;
        for (const k of idsOf(p)) {
          const r = global.presenceSeen.get(k);
          if (r && r.t >= start && (!rec || r.t > rec.t)) rec = r;
        }
        if (!rec) continue;
        answered++;
        if (ONLINE.has(rec.status)) online.push(p);
      }

      await sock.sendMessage(jid, { react: { text: online.length ? '🟢' : '🔴', key: msg.key } }).catch(() => {});

      if (!answered) {
        return reply(
          `⚠️ *مجاني رد من أي عضو.*\n\nده معناه إن الأعضاء مخفيين "آخر ظهور والأونلاين" من خصوصية واتساب، أو واتساب مش بيبعت الحالة للبوت. مقدرش أقول إن محدش أونلاين.`
        );
      }

      if (!online.length) {
        return reply(
          `🔴 *مفيش حد ظاهر أونلاين دلوقتي.*\n\n📊 ردّ علينا ${answered} من ${parts.length} عضو (الباقي مخفي ظهوره).`
        );
      }

      const shown = online.slice(0, MAX_LIST);
      const lines = shown.map((p, i) => `*${i + 1}.* @${dg(p.id)}`).join('\n');
      const more = online.length > shown.length ? `\n… وفيه ${online.length - shown.length} كمان.` : '';

      await sock.sendMessage(jid, {
        text:
          `🟢 *المتصلين حاليًا (${online.length}):*\n\n${lines}${more}\n\n` +
          `📊 ردّ علينا ${answered} من ${parts.length} عضو.\n` +
          `ℹ️ اللي مخفي ظهوره مش هيظهر هنا.`,
        mentions: shown.map(p => p.id)
      }, { quoted: msg });

    } catch (err) {
      console.error('❌ خطأ في أمر المتصلين:', err);
      await reply('⚠️ حدث خطأ أثناء محاولة التحقق من المتصلين.');
    } finally {
      global.presenceRunning.delete(jid);
    }
  }
};