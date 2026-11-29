module.exports = {
  command: "مزاد",
  async execute(sock, m) {
    const chatId = m.key.remoteJid;
    const sender = m.key.participant || m.key.remoteJid;
    const text = (m.message?.conversation || m.message?.extendedTextMessage?.text || "").toLowerCase();

    global.auctionData = global.auctionData || {};
    if (!global.auctionData[chatId]) {
      global.auctionData[chatId] = {
        stage: 'IDLE',
        teams: {},
        currentBid: 5,
        currentBidder: null,
        currentPlayer: null
      };
    }
    const game = global.auctionData[chatId];

    const send = (msg) => {
      const header = "╭─『 𝘴𝘬𝘢𝘮𝘰𝘵𝘰 𝘣𝘰𝘵 』─╮\n\n";
      const footer = "\n\n╰───────────────╯";
      return sock.sendMessage(chatId, { text: `${header}${msg}${footer}` }, { quoted: m });
    };

    // تقسيم اللاعبين حسب المركز
    const playersByPos = {
      'gk': [{ name: 'بوفون', pos: 'GK' }, { name: 'كاسياس', pos: 'GK' }, { name: 'نوير', pos: 'GK' }, { name: 'ياشين', pos: 'GK' }, { name: 'أوليفر كان', pos: 'GK' }, { name: 'بيتر شمايكل', pos: 'GK' }, { name: 'أليسون', pos: 'GK' }, { name: 'كورتوا', pos: 'GK' }, { name: 'دوناروما', pos: 'GK' }, { name: 'محمد الشناوي', pos: 'GK' }],
      'rb': [{ name: 'أرنولد', pos: 'RB' }, { name: 'كافو', pos: 'RB' }, { name: 'ألفيس', pos: 'RB' }, { name: 'كارفخال', pos: 'RB' }, { name: 'كانسيلو', pos: 'RB' }, { name: 'ريس جيمس', pos: 'RB' }, { name: 'حكيمي', pos: 'RB' }, { name: 'فيليب لام', pos: 'RB' }, { name: 'ووكر', pos: 'RB' }, { name: 'سلطان الغنام', pos: 'RB' }],
      'cb': [{ name: 'راموس', pos: 'CB' }, { name: 'فاندايك', pos: 'CB' }, { name: 'بويول', pos: 'CB' }, { name: 'مالديني', pos: 'CB' }, { name: 'بيكنباور', pos: 'CB' }, { name: 'ثياجو سيلفا', pos: 'CB' }, { name: 'بيكي', pos: 'CB' }, { name: 'روبن دياز', pos: 'CB' }, { name: 'نيستا', pos: 'CB' }, { name: 'علي البليهي', pos: 'CB' }],
      'lb': [{ name: 'روبرتو كارلوس', pos: 'LB' }, { name: 'روبرتسون', pos: 'LB' }, { name: 'مارسيلو', pos: 'LB' }, { name: 'أشلي كول', pos: 'LB' }, { name: 'إيفرا', pos: 'LB' }, { name: 'جوردي ألبا', pos: 'LB' }, { name: 'ثيو هيرنانديز', pos: 'LB' }, { name: 'ألفونسو ديفيز', pos: 'LB' }, { name: 'لوك شاو', pos: 'LB' }, { name: 'ياسر الشهراني', pos: 'LB' }],
      'dm': [{ name: 'كاسيميرو', pos: 'DM' }, { name: 'فابينيو', pos: 'DM' }, { name: 'كانتي', pos: 'DM' }, { name: 'بوسكيتس', pos: 'DM' }, { name: 'ماكيليلي', pos: 'DM' }, { name: 'رودري', pos: 'DM' }, { name: 'تشابي ألونسو', pos: 'DM' }, { name: 'باتريك فييرا', pos: 'DM' }, { name: 'ديكلان رايس', pos: 'DM' }, { name: 'محمد كنو', pos: 'DM' }],
      'cm': [{ name: 'توني كروس', pos: 'CM' }, { name: 'جيرارد', pos: 'CM' }, { name: 'لامبارد', pos: 'CM' }, { name: 'بيرلو', pos: 'CM' }, { name: 'نيدفيد', pos: 'CM' }, { name: 'بالاك', pos: 'CM' }, { name: 'كامافينجا', pos: 'CM' }, { name: 'سكولز', pos: 'CM' }, { name: 'يايا توريه', pos: 'CM' }, { name: 'محمد بركات', pos: 'CM' }],
      'am': [{ name: 'دي بروين', pos: 'AM' }, { name: 'زيدان', pos: 'AM' }, { name: 'مودريتش', pos: 'AM' }, { name: 'إنييستا', pos: 'AM' }, { name: 'تشافي', pos: 'AM' }, { name: 'أوزيل', pos: 'AM' }, { name: 'كاكا', pos: 'AM' }, { name: 'برناردو سيلفا', pos: 'AM' }, { name: 'بيليجهام', pos: 'AM' }, { name: 'عبد الله السعيد', pos: 'AM' }],
      'lw': [{ name: 'رونالدو', pos: 'LW' }, { name: 'نيمار', pos: 'LW' }, { name: 'فينيسيوس', pos: 'LW' }, { name: 'كفاراتسخيليا', pos: 'LW' }, { name: 'جيجز', pos: 'LW' }, { name: 'جريزمان', pos: 'LW' }, { name: 'رونالدينيو', pos: 'LW' }, { name: 'ساني', pos: 'LW' }, { name: 'لياو', pos: 'LW' }, { name: 'ماني', pos: 'LW' }],
      'rw': [{ name: 'ميسي', pos: 'RW' }, { name: 'محمد صلاح', pos: 'RW' }, { name: 'روبن', pos: 'RW' }, { name: 'جاريث بيل', pos: 'RW' }, { name: 'رياض محرز', pos: 'RW' }, { name: 'ساكا', pos: 'RW' }, { name: 'فودين', pos: 'RW' }, { name: 'لامين يامال', pos: 'RW' }, { name: 'عمر مرموش', pos: 'RW' }, { name: 'دي ماريا', pos: 'RW' }],
      'st': [{ name: 'هالاند', pos: 'ST' }, { name: 'مبابي', pos: 'ST' }, { name: 'رونالدو الظاهرة', pos: 'ST' }, { name: 'بنزيمة', pos: 'ST' }, { name: 'هاري كين', pos: 'ST' }, { name: 'سواريز', pos: 'ST' }, { name: 'ليفاندوفسكي', pos: 'ST' }, { name: 'فيرمينو', pos: 'AM' }, { name: 'ستيرلينج', pos: 'LW' }, { name: 'أنتوني', pos: 'RW' }]
    };

    // دمج اللاعبين للبحث العشوائي العام
    const allPlayers = Object.values(playersByPos).flat();

    if (text.includes("بدء")) {
      game.stage = 'JOINING';
      game.teams = {};
      return send("⚽ *تم فتح باب التسجيل!* \n💰 الميزانية: 200 مليون.\nاكتب `.مزاد انضمام`.");
    }

    if (text.includes("انضمام")) {
      if (game.teams[sender]) return send("⚠️ أنت مسجل بالفعل!");
      game.teams[sender] = { budget: 200, squad: [] };
      return send(`✅ *تم انضمامك!* \n👥 الفرق: ${Object.keys(game.teams).length}`);
    }

    if (text.includes("عرض")) {
      const posArg = text.split(" ")[2]; // للحصول على المركز إذا كتب ".مزاد عرض gk"
      game.stage = 'BIDDING';
      
      if (posArg && playersByPos[posArg]) {
        game.currentPlayer = playersByPos[posArg][Math.floor(Math.random() * playersByPos[posArg].length)];
      } else {
        game.currentPlayer = allPlayers[Math.floor(Math.random() * allPlayers.length)];
      }
      
      game.currentBid = 5;
      game.currentBidder = null;
      return send(`🔥 *لاعب جديد:* ${game.currentPlayer.name}\n📍 المركز: ${game.currentPlayer.pos}\n💵 سعر الافتتاح: 5 مليون\n\nأوامر المزايدة:\n.مزاد زايد [السعر]\n.مزاد بيع`);
    }

    if (text.includes("زايد")) {
      const bid = parseInt(text.split(" ")[2]);
      if (game.stage !== 'BIDDING') return send("❌ لا يوجد مزاد حالياً.");
      if (!game.teams[sender]) return send("❌ انضم أولاً!");
      if (bid > game.teams[sender].budget) return send("❌ رصيدك لا يسمح!");
      if (bid <= game.currentBid) return send(`❌ لازم تزود عن ${game.currentBid}.`);
      
      game.currentBid = bid;
      game.currentBidder = sender;
      return send(`💰 مزايدة من ${sender.split('@')[0].slice(-5)} بـ ${bid} مليون.`);
    }

    if (text.includes("بيع")) {
      if (game.stage !== 'BIDDING') return send("❌ لا يوجد مزاد حالياً.");
      const winner = game.currentBidder || sender;
      const team = game.teams[winner];
      if (team.squad.length >= 11) return send("❌ فريقك اكتمل (11 لاعب)!");
      
      team.budget -= game.currentBid;
      team.squad.push(game.currentPlayer.name);
      
      let res = `🎉 *تم البيع!*\n👤 اللاعب: ${game.currentPlayer.name}\n💵 السعر: ${game.currentBid} مليون\n🏦 رصيدك: ${team.budget} مليون\n⚽ تشكيلتك: ${team.squad.length}/11`;
      
      if (winner !== sender) {
        const randomBonus = allPlayers[Math.floor(Math.random() * allPlayers.length)];
        team.squad.push(randomBonus.name);
        res += `\n🎁 *مكافأة:* حصلت أيضاً على ${randomBonus.name} عشوائياً!`;
      }
      game.stage = 'IDLE';
      return send(res);
    }

    if (text.includes("انهاء")) {
      delete global.auctionData[chatId];
      return send("🛑 *تم إغلاق المزاد وتصفير البيانات.*");
    }

    send("⚽ *SKAMOTO BOT AUCTION*\n\nأوامر التحكم:\n- .مزاد بدء\n- .مزاد انضمام\n- .مزاد عرض [المركز اختياري]\n- .مزاد زايد [السعر]\n- .مزاد بيع\n- .مزاد انهاء");
  }
};
