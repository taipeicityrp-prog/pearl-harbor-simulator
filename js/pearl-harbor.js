(function(){
  "use strict";
  function $(id){ return document.getElementById(id); }
  function clamp(v,a,b){ return Math.max(a,Math.min(b,v)); }
  function fmt(m){ m=Math.floor(m); var h=Math.floor(m/60), mm=m%60;
    return (h<10?"0":"")+h+":"+(mm<10?"0":"")+mm; }
  var T0 = 6*60; // 06:00

  /* ================= 角色 / RPG ================= */
  var SPECS = {
    intel:{name:"情報判讀", skill:"intel"},
    comms:{name:"通訊協調", skill:"comms"},
    lead:{name:"部隊領導", skill:"lead"}
  };
  var SKILL_NAMES = {intel:"情報", comms:"通訊", lead:"領導"};
  var selectedSpec = "intel";
  document.querySelectorAll("#spec-grid .spec").forEach(function(btn){
    btn.addEventListener("click", function(){
      selectedSpec = btn.getAttribute("data-spec");
      document.querySelectorAll("#spec-grid .spec").forEach(function(b){
        b.classList.toggle("sel", b===btn);
      });
    });
  });

  var G = null; // game state
  function freshGame(){
    return {
      char:{ name:"陳參謀", spec:"intel", level:1, xp:0, skillPoints:0,
             skills:{intel:1,comms:1,lead:1},
             trust:{short:50,kimmel:50,taylor:50,opana:60} },
      alloc:{recon:0,aa:0,disperse:0,sabotage:0,rest:0},
      deployPts:0, deployChoice:null, decision2:null, decision3:null,
      time:T0, speed:1, paused:false, modalOpen:false, simActive:false, ended:false,
      selected:"pearl", qtyFighter:2, qtyRescue:2,
      bases:{}, units:[], tasks:[], cooldowns:{},
      fatigue:10, fightersReady:6, fightersAir:0, patrolReady:3,
      localAlertAt:null, washingtonAt:null, islandAlertAt:null,
      checks:{north:false,b17:false,ward:false}, checkTimes:{},
      rescueArrivals:0, firstRescueAt:null, stabilized:0,
      readinessAtAttack:null, fatigueWarned:false, phoneFaultUntil:0,
      dialogueNotes:[], journal:[], fired:{}, randomUsed:{}, hands:{radar:0,wire:0,rescue:0},
      scoreParts:{}
    };
  }

  var BASE_DEFS = [
    {id:"opana",   name:"奧帕納雷達站", short:"奧帕納", x:.54, y:.17, rescue:0, airfield:false},
    {id:"wheeler", name:"惠勒機場",     short:"惠勒",   x:.47, y:.41, rescue:2, airfield:true},
    {id:"pearl",   name:"珍珠港／福特島", short:"珍珠港", x:.39, y:.63, rescue:3, airfield:false},
    {id:"hickam",  name:"希卡姆機場",   short:"希卡姆", x:.49, y:.71, rescue:2, airfield:true},
    {id:"ewa",     name:"埃瓦機場",     short:"埃瓦",   x:.26, y:.72, rescue:1, airfield:true},
    {id:"kaneohe", name:"卡內奧赫海軍航空站", short:"卡內奧赫", x:.80, y:.44, rescue:1, airfield:true},
    {id:"bellows", name:"貝洛斯機場",   short:"貝洛斯", x:.74, y:.75, rescue:1, airfield:true}
  ];
  function initBases(){
    G.bases = {};
    BASE_DEFS.forEach(function(d){
      G.bases[d.id] = { def:d, alert:1, aa:25, disperse:20, rescue:d.rescue,
        status:"normal", need:0, arrived:0, task:null };
    });
  }
  function baseList(){ return BASE_DEFS.map(function(d){ return G.bases[d.id]; }); }
  function readiness(b){
    return clamp(b.alert*14 + b.aa*.34 + b.disperse*.34 + (b.def.airfield?0:6), 0, 100);
  }
  function avgAlert(){
    var s=0; baseList().forEach(function(b){ s+=b.alert; }); return s/BASE_DEFS.length;
  }
  function skillFactor(skill){ return clamp(1 - .07*G.char.skills[skill], .55, 1); }

  /* ================= Feed / 日誌 / 任務 ================= */
  function addFeed(tag, text, kind){
    var li = document.createElement("li");
    if(kind) li.className = kind;
    li.classList.add("fresh");
    li.innerHTML = "<span class=\"f-time\">"+fmt(G.time)+"</span><span class=\"f-tag\">"+tag+"</span><p>"+text+"</p>";
    var feed = $("feed");
    feed.insertBefore(li, feed.firstChild);
    while(feed.children.length > 40) feed.removeChild(feed.lastChild);
    var badge = $("feed-badge"); badge.hidden = false;
    if(window.TabGuide) TabGuide.notify("pearl","feed");
    setTimeout(function(){ badge.hidden = true; li.classList.remove("fresh"); }, 2600);
  }
  function addJournal(text){
    G.journal.push({time:G.time, text:text});
    var li = document.createElement("li");
    li.innerHTML = "<span class=\"j-time\">"+fmt(G.time)+"</span>"+text;
    var j = $("journal");
    j.insertBefore(li, j.firstChild);
  }

  var QUESTS = [
    {id:"deploy", type:"main", name:"核對戰爭警告部署", desc:"完成階段一資源分配與最後命令。", xp:40, state:"active"},
    {id:"radar", type:"main", name:"判讀雷達接觸", desc:"核對北方機群或 B-17 資料，分辨不明接觸。", xp:50, state:"active"},
    {id:"alert", type:"main", name:"發出警報", desc:"向全島單位發出警報電文（越早越好，但誤報有代價）。", xp:50, state:"active"},
    {id:"rescue", type:"main", name:"組織救援", desc:"令至少兩個受襲據點得到足夠救援並穩定下來。", xp:60, state:"active"},
    {id:"ward", type:"side", name:"催促沃德號報告上報", desc:"在 07:40 前核實港外袖珍潛艇報告。", xp:35, state:"active"},
    {id:"b17", type:"side", name:"確認 B-17 抵達資料", desc:"在 07:55 前核對東方接觸是否為預定的 B-17。", xp:35, state:"active"},
    {id:"medical", type:"side", name:"確保醫療隊就位", desc:"在 08:30 前有救援／醫療隊抵達受襲據點。", xp:35, state:"active"}
  ];
  function renderQuests(){
    var box = $("quest-list"); box.innerHTML = "";
    QUESTS.forEach(function(q){
      var li = document.createElement("li");
      li.className = (q.type==="side"?"side":"") + (q.state==="done"?" done":q.state==="failed"?" failed":"");
      var stateText = q.state==="done" ? "✓ 已完成（+"+q.xp+" 經驗）"
        : q.state==="failed" ? "✗ 未能完成" : "進行中 · 獎勵 "+q.xp+" 經驗";
      li.innerHTML = "<span class=\"q-tag\">"+(q.type==="main"?"主線":"支線")+"</span>"+
        "<span class=\"q-name\">"+q.name+"</span><p class=\"q-desc\">"+q.desc+"</p>"+
        "<p class=\"q-state\">"+stateText+"</p>";
      box.appendChild(li);
    });
  }
  var QUEST_FACTS = {
    deploy:["1941年11月27日 · 兩份電文","史塔克致金梅爾的海軍電文明言「戰爭警告」；陸軍第472號電文致肖特，提醒敵對行動隨時可能爆發、偵察不要驚動平民。兩份電文都沒有指明珍珠港為目標，肖特以防範破壞為主，飛機集中停放。"],
    radar:["1941年12月7日 07:02 · 奧帕納雷達站","操作員洛克德與埃利奧特偵測到北方大型機群並上報，值班軍官泰勒中尉以為是預定抵達的 B-17，沒有發出警報。雷達偵測到的其實是日軍第一波攻擊機群（約183架）。"],
    alert:["1941年12月7日 約07:55 · 全面警報","空襲開始後，金梅爾發出著名電文：「珍珠港遭空襲，這不是演習。」警報傳遞的速度，直接影響防空、救援與全國得知真相的時間。"],
    rescue:["1941年12月7日 · 救援與醫療","希卡姆、惠勒等機場與珍珠港同樣遭受攻擊。空襲期間與之後，醫療人員、救援隊與平民義工不分晝夜救治傷者——紀念這段歷史，也包括記住這些救人的人。"]
  };
  function showFact(title, body){
    $("fact-title").textContent = title;
    $("fact-body").textContent = body;
    $("fact-card").hidden = false;
  }
  document.addEventListener("click", function(ev){
    if(ev.target && ev.target.id==="fact-close") $("fact-card").hidden = true;
  });
  function completeQuest(id){
    var q = QUESTS.filter(function(x){ return x.id===id; })[0];
    if(!q || q.state!=="active") return;
    q.state = "done"; renderQuests();
    if(window.TabGuide) TabGuide.notify("pearl","quest");
    addFeed("任務完成", "「"+q.name+"」完成，獲得 "+q.xp+" 經驗。", "good");
    addJournal("完成任務「"+q.name+"」。");
    gainXP(q.xp);
    if(q.type==="main" && QUEST_FACTS[id]) showFact(QUEST_FACTS[id][0], QUEST_FACTS[id][1]);
  }
  function failQuest(id){
    var q = QUESTS.filter(function(x){ return x.id===id; })[0];
    if(!q || q.state!=="active") return;
    q.state = "failed"; renderQuests();
  }

  function rankName(){
    return ["少校參謀","中校參謀","上校參謀","准將參謀"][clamp(G.char.level-1,0,3)];
  }
  function renderChar(){
    var c = G.char;
    $("char-title").textContent = c.name;
    $("char-rank").textContent = rankName()+" · "+SPECS[c.spec].name;
    var need = c.level*100;
    $("xp-level").textContent = "Lv."+c.level;
    $("xp-text").textContent = "經驗 "+c.xp+" / "+need;
    $("xp-fill").style.width = clamp(c.xp/need*100,0,100)+"%";
    $("skill-chips").innerHTML = ["intel","comms","lead"].map(function(k){
      return "<span class=\"skill-chip\">"+SKILL_NAMES[k]+" <b>"+c.skills[k]+"</b></span>";
    }).join("");
    var lu = $("levelup");
    if(c.skillPoints>0){
      lu.hidden = false;
      lu.innerHTML = "升級！你有 "+c.skillPoints+" 點技能點，揀一項加強："+
        "<div class=\"btn-row\">"+
        ["intel","comms","lead"].map(function(k){
          return "<button type=\"button\" data-skill=\""+k+"\">+1 "+SKILL_NAMES[k]+"</button>";
        }).join("")+"</div>"+
        (c.level>=2 ? "<p style=\"margin:8px 0 0\">已解鎖命令：全島警報"+(c.level>=3?"、跨據點增援":"")+"。</p>" : "");
      lu.querySelectorAll("button[data-skill]").forEach(function(btn){
        btn.addEventListener("click", function(){
          var k = btn.getAttribute("data-skill");
          c.skills[k]++; c.skillPoints--;
          addJournal("升級加點："+SKILL_NAMES[k]+"提升至 "+c.skills[k]+"。");
          renderChar(); renderCommands();
        });
      });
    } else lu.hidden = true;
  }
  function gainXP(n){
    var c = G.char; c.xp += n;
    while(c.xp >= c.level*100){
      c.xp -= c.level*100; c.level++; c.skillPoints++;
      addFeed("升級", c.name+" 升至 Lv."+c.level+"（"+rankName()+"），獲得 1 點技能點"+
        (c.level===2?"，解鎖「全島警報」":c.level===3?"，解鎖「跨據點增援」":"")+"。", "good");
      addJournal("升至 Lv."+c.level+"。");
      if(window.TabGuide) TabGuide.notify("pearl","status");
    }
    renderChar();
  }
  function changeTrust(who, delta, label){
    G.char.trust[who] = clamp(G.char.trust[who]+delta, 0, 100);
    if(label) addFeed("信任", label+"信任度 "+(delta>=0?"+":"")+delta+"（現為 "+G.char.trust[who]+"）。",
      delta>=0?"good":"urgent");
  }

  /* ================= 階段一：部署 ================= */
  var ALLOC_ITEMS = [
    {key:"recon",    name:"海上偵察",     desc:"巡邏機與艦艇向外搜索；影響情報核對速度。"},
    {key:"aa",       name:"防空崗位",     desc:"防空炮崗位人員與彈藥待命；影響各據點防空就緒。"},
    {key:"disperse", name:"分散停放飛機", desc:"飛機分散並保持部分待命；影響飛機分散程度。"},
    {key:"sabotage", name:"防範破壞",     desc:"地面警衛看守集中停放的飛機；押太多會令飛機更集中。"},
    {key:"rest",     name:"部隊休息",     desc:"官兵輪休；影響清晨值班時的疲勞程度。"}
  ];
  function buildDeploy(){
    var host = $("deploy-alloc"); host.innerHTML = "";
    var remain = document.createElement("div");
    remain.className = "remain";
    remain.innerHTML = "<span>尚餘可分配部署點數</span><span class=\"remain-num\"></span>";
    host.appendChild(remain);
    var rows = {};
    ALLOC_ITEMS.forEach(function(it){
      var row = document.createElement("div"); row.className = "alloc-row";
      row.innerHTML = "<div class=\"alloc-info\"><span class=\"alloc-name\">"+it.name+"</span>"+
        "<span class=\"alloc-desc\">"+it.desc+"</span></div>"+
        "<div class=\"stepper\"><button type=\"button\" class=\"step-btn\" data-act=\"minus\" aria-label=\"減少"+it.name+"\">−</button>"+
        "<span class=\"alloc-val\">0</span>"+
        "<button type=\"button\" class=\"step-btn\" data-act=\"plus\" aria-label=\"增加"+it.name+"\">+</button></div>";
      host.appendChild(row);
      rows[it.key] = { val:row.querySelector(".alloc-val"),
        minus:row.querySelector("[data-act=minus]"), plus:row.querySelector("[data-act=plus]") };
      rows[it.key].minus.addEventListener("click", function(){
        if(G.alloc[it.key]>0){ G.alloc[it.key]--; updateDeploy(rows, remain); }
      });
      rows[it.key].plus.addEventListener("click", function(){
        if(allocRemaining()>0){ G.alloc[it.key]++; updateDeploy(rows, remain); }
      });
    });
    G._deployRows = rows; G._deployRemain = remain;
    updateDeploy(rows, remain);
  }
  function allocRemaining(){
    var s=0; ALLOC_ITEMS.forEach(function(it){ s+=G.alloc[it.key]; }); return 10-s;
  }
  function updateDeploy(rows, remain){
    var r = allocRemaining();
    remain.querySelector(".remain-num").textContent = r+" / 10";
    remain.classList.toggle("done", r===0);
    ALLOC_ITEMS.forEach(function(it){
      rows[it.key].val.textContent = G.alloc[it.key];
      rows[it.key].minus.disabled = G.alloc[it.key]<=0;
      rows[it.key].plus.disabled = r<=0;
    });
    $("deploy-confirm").disabled = r!==0;
  }
  $("deploy-average").addEventListener("click", function(){
    ALLOC_ITEMS.forEach(function(it){ G.alloc[it.key]=2; });
    updateDeploy(G._deployRows, G._deployRemain);
  });
  $("deploy-reset").addEventListener("click", function(){
    ALLOC_ITEMS.forEach(function(it){ G.alloc[it.key]=0; });
    updateDeploy(G._deployRows, G._deployRemain);
  });
  $("deploy-confirm").addEventListener("click", function(){
    var v = G.alloc;
    function tier(x){ return x>=2?3:(x===1?1:0); }
    G.deployPts = tier(v.recon)+tier(v.aa)+tier(v.disperse)+(v.rest>=1?2:0)+
      (v.sabotage>=1&&v.sabotage<=3?1:0); // 滿分12，之後換算
    ["deploy-average","deploy-reset","deploy-confirm"].forEach(function(id){ $(id).disabled=true; });
    $("deploy-confirm").textContent = "部署已確認 ✓";
    ALLOC_ITEMS.forEach(function(it){
      G._deployRows[it.key].minus.disabled = true;
      G._deployRows[it.key].plus.disabled = true;
    });
    var lines = [];
    if(v.sabotage>=5) lines.push("你把大部分資源押在防範破壞——接近肖特將軍的歷史部署：飛機集中停放方便看守，但遇上空襲風險極高。肖特對你頗為滿意。");
    if(v.recon>=2&&v.aa>=2&&v.disperse>=2) lines.push("偵察、防空與分散飛機都有投入，部署較全面。");
    if(v.disperse===0) lines.push("你沒有分散飛機：停機坪上的飛機擠在一起，是空襲時最脆弱的目標。");
    if(v.recon===0) lines.push("海上偵察是空白：有機群接近時，你可能很遲才知道。");
    if(v.rest===0) lines.push("部隊完全沒有休息：清晨值班時疲勞會較高，命令執行較慢。");
    if(!lines.length) lines.push("你的分配有取有捨，每方面都留了一點餘地。");
    lines.push("無論怎樣分配，10 點都不足以覆蓋所有風險——這正是當時指揮官面對的現實。");
    var fb = $("deploy-feedback");
    fb.hidden = false;
    fb.innerHTML = "<p class=\"f-label\">部署結果</p><ul>"+
      lines.map(function(t){ return "<li>"+t+"</li>"; }).join("")+"</ul>"+
      "<p><b>歷史小知識：</b>肖特以防範破壞為主，飛機集中停放；金梅爾加強了部分海上巡邏，但範圍有限。兩人的部署都建基於「威脅主要來自破壞活動或南方」的假設。</p>";
    if(v.sabotage>=4) changeTrust("short", 8, "肖特將軍");
    if(v.recon>=2) changeTrust("kimmel", 5, "金梅爾上將");
    addJournal("階段一部署：偵察 "+v.recon+"、防空 "+v.aa+"、分散 "+v.disperse+"、防破壞 "+v.sabotage+"、休息 "+v.rest+"。");
    $("deploy-decision").hidden = false;
    buildDeployChoices();
    $("deploy-decision").scrollIntoView({behavior:"smooth",block:"start"});
  });

  function buildDeployChoices(){
    var box = $("deploy-choices"); box.innerHTML = "";
    var choices = [
      {letter:"A", title:"集中飛機防破壞，維持一般警戒",
       desc:"飛機集中停放以便看守，防範島內破壞；部隊維持日常作息。肖特會較支持，疲勞較低，但飛機更集中。",
       apply:function(){
         baseList().forEach(function(b){ if(b.def.airfield) b.disperse = clamp(b.disperse-12,0,100); });
         G.fatigue = clamp(G.fatigue-8,0,100);
         changeTrust("short",10,"肖特將軍");
         return "你選擇了 A：防範破壞優先。這在當時並非毫無道理——警告沒有指出空襲夏威夷的可能。但飛機擠在一起，準備度下降。歷史上肖特正是如此部署。";
       }},
      {letter:"B", title:"分散飛機，加強防空與海上偵察",
       desc:"飛機分散、部分待命，防空崗位加強，核對緊急通訊。準備較好，但部隊更疲累，肖特未必認同。",
       apply:function(){
         baseList().forEach(function(b){
           if(b.def.airfield){ b.disperse = clamp(b.disperse+12,0,100); b.alert = Math.max(b.alert,2); }
           b.aa = clamp(b.aa+8,0,100);
         });
         G.fatigue = clamp(G.fatigue+10,0,100);
         changeTrust("short",-5,"肖特將軍"); changeTrust("kimmel",5,"金梅爾上將");
         return "你選擇了 B：全面提高戒備。警戒、分散與防空都提升，但部隊開始疲累，也有人覺得小題大做——畢竟電文沒有指明珍珠港為目標。";
       }}
    ];
    choices.forEach(function(c){
      var btn = document.createElement("button");
      btn.type = "button"; btn.className = "choice";
      btn.innerHTML = "<span class=\"letter\" aria-hidden=\"true\">"+c.letter+"</span><span>"+
        "<span class=\"c-title\">"+c.title+"</span><span class=\"c-desc\">"+c.desc+"</span></span>";
      btn.addEventListener("click", function(){
        if(G.deployChoice) return;
        G.deployChoice = c.letter;
        box.querySelectorAll(".choice").forEach(function(b){
          b.disabled = true;
          b.classList.add(b===btn ? "picked" : "dim");
        });
        var text = c.apply();
        var res = $("deploy-result");
        res.hidden = false;
        res.innerHTML = "<p class=\"f-label\">階段一最後命令："+c.letter+"</p><p>"+text+"</p>";
        addJournal("階段一最後命令 "+c.letter+"："+c.title+"。");
        completeQuest("deploy");
        $("btn-enter-sim").hidden = false;
        $("btn-enter-sim").scrollIntoView({behavior:"smooth",block:"nearest"});
      });
      box.appendChild(btn);
    });
  }

  /* ================= 命令系統 ================= */
  function cooldownLeft(key){ return Math.max(0,(G.cooldowns[key]||0)-G.time); }
  function setCooldown(key, mins){ G.cooldowns[key] = G.time+mins; }
  function leadFactor(){ return skillFactor("lead") * (G.fatigue>=60?1.35:1); }
  function intelDuration(base, radarRelated){
    var d = base * skillFactor("intel") * (1 - G.alloc.recon*.04);
    if(radarRelated){
      if(G.char.trust.taylor<40) d*=1.3;
      else if(G.char.trust.taylor>65) d*=.85;
    }
    return Math.max(3,d);
  }
  function commsDuration(base){
    var d = base * skillFactor("comms");
    if(G.time < G.phoneFaultUntil) d*=1.6;
    return Math.max(2,d);
  }
  function startTask(task){ // {kind,label,remain,dur,baseId,onDone}
    task.dur = task.remain;
    G.tasks.push(task);
    renderCommands(); renderSel();
  }
  function taskForBase(id){
    return G.tasks.filter(function(t){ return t.baseId===id; })[0] || null;
  }

  function dispatchRescue(destId, qty, fast){
    var dest = G.bases[destId];
    var sources = baseList().filter(function(b){
      return b.def.id!==destId && b.rescue>0;
    }).sort(function(a,b){
      function dist(x){ var dx=x.def.x-dest.def.x, dy=x.def.y-dest.def.y; return dx*dx+dy*dy; }
      return dist(a)-dist(b);
    });
    var sent = 0, plan = [];
    for(var i=0;i<sources.length && sent<qty;i++){
      var take = Math.min(sources[i].rescue, qty-sent);
      if(fast && sources.length>1) take = Math.min(take, Math.ceil(qty/2));
      if(take<=0) continue;
      sources[i].rescue -= take; sent += take;
      plan.push({from:sources[i], qty:take});
      if(!fast) break; // 一般調度只從最近據點派出
    }
    if(sent<=0){
      addFeed("調度", "其他據點已沒有可派出的救援隊——先想想是否要從較遠處抽調，或等待隊伍完成任務。", "urgent");
      return 0;
    }
    plan.forEach(function(p){
      var dx=p.from.def.x-dest.def.x, dy=p.from.def.y-dest.def.y;
      var dist = Math.sqrt(dx*dx+dy*dy);
      var travel = clamp(6+dist*55, 8, 34) * (fast?.7:1);
      G.units.push({kind:"rescue", label:"救援×"+p.qty, qty:p.qty,
        from:p.from.def, to:dest.def, t:0, dur:travel,
        onArrive:function(){
          dest.rescue += p.qty;
          if(dest.status==="attack" || dest.status==="rescue"){
            dest.arrived += p.qty;
            G.rescueArrivals += p.qty;
            if(G.firstRescueAt===null) G.firstRescueAt = G.time;
            if(G.time<=8*60+30) completeQuest("medical");
            if(dest.arrived>=dest.need && dest.status!=="stable"){
              dest.status="stable"; G.stabilized++;
              addFeed("救援", dest.def.name+" 得到足夠救援與醫療支援，情況穩定下來。", "good");
              addJournal(dest.def.name+" 救援抵達並穩定。");
              gainXP(25);
              if(G.stabilized>=2) completeQuest("rescue");
            } else {
              addFeed("救援", p.qty+" 隊救援／醫療隊抵達"+dest.def.name+"，正在協助傷者與滅火。", "good");
            }
          } else {
            addFeed("調度", p.qty+" 隊救援／醫療隊抵達"+dest.def.name+"，預先就位。", "good");
            gainXP(8);
          }
          renderAll();
        }});
      addFeed("調度", "已從"+p.from.def.name+"派出 "+p.qty+" 隊救援／醫療隊前往"+dest.def.name+
        "，預計約 "+Math.round(travel)+" 分鐘後抵達（地圖上可見移動）。");
    });
    addJournal("派救援隊前往"+dest.def.name+"（共 "+sent+" 隊）。");
    renderAll();
    return sent;
  }

  function sendLocalAlert(sourceLabel){
    if(G.localAlertAt!==null) return;
    G.localAlertAt = G.time;
    var dur = commsDuration(6);
    startTask({kind:"alert", label:"警報電文傳遞中", remain:dur, onDone:function(){
      baseList().forEach(function(b){ b.alert = Math.max(b.alert,2); });
      addFeed("警報", "全島警報已傳到各據點：防空崗位就位、飛機準備升空、救援隊待命。", "good");
      gainXP(20); renderAll();
    }});
    addFeed("警報", sourceLabel+"：警報電文發出，正在傳遞到各據點（約 "+Math.round(dur)+" 分鐘）。", "urgent");
    addJournal(fmt(G.time)+" 發出全島警報電文。");
    completeQuest("alert");
    renderAll();
  }
  function sendWashington(){
    if(G.washingtonAt!==null) return;
    G.washingtonAt = G.time;
    var dur = commsDuration(G.time>=7*60+55?8:12);
    startTask({kind:"dc", label:"向華盛頓電文傳送中", remain:dur, onDone:function(){
      addFeed("通訊", "華盛頓已收到電文。"+
        (G.time>=7*60+55 ? "「珍珠港遭空襲，這不是演習。」" : "報告已記錄在案，華盛頓要求有新消息立即再報。"), "good");
      gainXP(20); renderAll();
    }});
    addFeed("通訊", "向華盛頓發出電文，傳送中（約 "+Math.round(dur)+" 分鐘）。");
    addJournal(fmt(G.time)+" 向華盛頓發出電文。");
    renderAll();
  }

  function intelCheck(kind){
    if(G.checks[kind]) return;
    if(G.tasks.some(function(t){ return t.kind==="check-"+kind; })) return;
    var conf = {
      north:{label:"巡邏機偵察北方機群", base:14, need:function(){ return G.time>=7*60+2; },
        waitMsg:"北方尚未有明確接觸，巡邏機先在北岸外海搜索。",
        done:function(){
          addFeed("情報核對", "巡邏回報：北方機群規模龐大、航向直指瓦胡島，絕不是一隊 B-17。這是來襲機群的可能性極高——立即戒備！", "urgent");
          changeTrust("opana",8,"奧帕納操作員"); changeTrust("taylor",6,"泰勒中尉");
        }},
      b17:{label:"核對 B-17 抵達資料", base:8, need:function(){ return true; },
        waitMsg:"",
        done:function(){
          addFeed("情報核對", "核對完成：預定抵達的 B-17 只有約一隊（十餘架），由東方接近。北方機群的規模遠大於此，兩者對不上——不要把北方接觸當成 B-17。", "urgent");
          if(G.time<7*60+55) completeQuest("b17");
        }},
      ward:{label:"核實沃德號潛艇報告", base:10, need:function(){ return G.time>=6*60+37; },
        waitMsg:"港外暫時未有潛艇報告可核實；先保持海上巡邏。",
        done:function(){
          addFeed("情報核對", "核實完成：沃德號確實在港外攻擊了一艘試圖潛入的日本袖珍潛艇。這與北方機群互相印證——威脅正在逼近。", "urgent");
          changeTrust("kimmel",8,"金梅爾上將");
          if(G.time<=7*60+40) completeQuest("ward");
        }}
    }[kind];
    if(!conf.need()){ addFeed("情報", conf.waitMsg); return; }
    if(kind==="north"){
      if(G.patrolReady<=0){ addFeed("調度","巡邏機已全部派出，等待回航後再偵察。","urgent"); return; }
      G.patrolReady--;
      var from = G.bases.kaneohe.def;
      G.units.push({kind:"patrol", label:"巡邏機", from:from, to:{x:.56,y:.05,name:"北方海域"},
        t:0, dur:intelDuration(conf.base,true)*.55, onArrive:function(){}});
    }
    var dur = intelDuration(conf.base, kind!=="ward");
    startTask({kind:"check-"+kind, label:conf.label+"中", remain:dur, onDone:function(){
      G.checks[kind]=true; G.checkTimes[kind]=G.time;
      conf.done(); gainXP(30);
      if(kind==="north"||kind==="b17") completeQuest("radar");
      addJournal("完成情報核對："+conf.label+"。");
      renderAll();
    }});
    addFeed("情報", conf.label+"開始，約 "+Math.round(dur)+" 分鐘後有結果。核對期間時鐘照常推進——要不要先戒備，由你判斷。");
    renderAll();
  }

  var COMMANDS = [
    {id:"alertUp", name:"提高警戒", sub:function(b){ return "警戒級別 +1（現為 "+b.alert+"／3）。太早全面警戒會令部隊疲勞。"; },
     disabled:function(b){ return b.alert>=3 || cooldownLeft("alert-"+b.def.id)>0; },
     run:function(b){ b.alert++; setCooldown("alert-"+b.def.id,5);
       addFeed("命令", b.def.name+"警戒提高至 "+b.alert+" 級。"); gainXP(4); }},
    {id:"alertDown", name:"降低警戒", sub:function(){ return "讓部隊稍作休息，疲勞下降；但反應會變慢。"; },
     disabled:function(b){ return b.alert<=0 || cooldownLeft("alert-"+b.def.id)>0; },
     run:function(b){ b.alert--; setCooldown("alert-"+b.def.id,5);
       addFeed("命令", b.def.name+"警戒降低至 "+b.alert+" 級，部隊輪休。"); }},
    {id:"disperse", name:"分散飛機", sub:function(b){ return b.def.airfield?
       "需時逐步完成（現分散 "+Math.round(b.disperse)+"%）。分散後較不易被一舉摧毀，但看守較難。":"此據點不是機場，無飛機可分散。"; },
     disabled:function(b){ return !b.def.airfield || b.disperse>=95 || !!taskForBase(b.def.id); },
     run:function(b){
       var dur = 34*leadFactor()*(G.char.trust.short<35&&b.def.id!=="pearl"?1.25:1);
       startTask({kind:"disperse", baseId:b.def.id, label:"分散飛機中", remain:dur,
         tick:function(dt){ b.disperse=clamp(b.disperse+dt/dur*48,0,100); },
         onDone:function(){ addFeed("命令", b.def.name+"飛機分散完成（"+Math.round(b.disperse)+"%）。","good"); gainXP(12); renderAll(); }});
       addFeed("命令", b.def.name+"開始分散飛機，約 "+Math.round(dur)+" 分鐘逐步完成。");
       addJournal("命令"+b.def.name+"分散飛機。");
     }},
    {id:"aa", name:"防空炮就位", sub:function(b){ return "人員與彈藥就位需時（現就緒 "+Math.round(b.aa)+"%）。就緒越高，空襲時反應越快。"; },
     disabled:function(b){ return b.aa>=95 || !!taskForBase(b.def.id); },
     run:function(b){
       var dur = 25*leadFactor();
       startTask({kind:"aa", baseId:b.def.id, label:"防空炮就位中", remain:dur,
         tick:function(dt){ b.aa=clamp(b.aa+dt/dur*48,0,100); },
         onDone:function(){ addFeed("命令", b.def.name+"防空炮就位完成（"+Math.round(b.aa)+"%）。","good"); gainXP(12); renderAll(); }});
       addFeed("命令", b.def.name+"防空人員與彈藥就位中，約 "+Math.round(dur)+" 分鐘。");
       addJournal("命令"+b.def.name+"防空炮就位。");
     }},
    {id:"scramble", name:"戰機升空待命", sub:function(){ return "用上方隊數派出（尚餘待命 "+G.fightersReady+" 隊，已升空 "+G.fightersAir+" 隊）。需準備時間，升空太早會耗油疲勞。"; },
     disabled:function(b){ return !b.def.airfield || G.fightersReady<=0; },
     run:function(b){
       var qty = Math.min(G.qtyFighter, G.fightersReady);
       G.fightersReady -= qty;
       var dur = 12*leadFactor();
       startTask({kind:"scramble", baseId:b.def.id, label:qty+" 隊戰機準備升空", remain:dur,
         onDone:function(){ G.fightersAir+=qty;
           addFeed("命令", b.def.name+" "+qty+" 隊戰機已升空待命，在島上空巡邏。","good"); gainXP(10); renderAll(); }});
       addFeed("命令", b.def.name+" "+qty+" 隊戰機準備升空，約 "+Math.round(dur)+" 分鐘。");
       addJournal("命令"+b.def.name+"派出 "+qty+" 隊戰機升空待命。");
     }},
    {id:"rescue", name:"派救援／醫療隊到此據點", sub:function(b){ return "用上方隊數，從最近據點派出，單位會在地圖上移動（此處現有 "+b.rescue+" 隊）。"; },
     disabled:function(){ return false; },
     run:function(b){ dispatchRescue(b.def.id, G.qtyRescue, false); }},
    {id:"north", name:"派巡邏機偵察北方接觸", sub:function(){ return G.time<7*60+2?
       "北方暫未有明確接觸（07:02 後才有雷達報告）。":"核對北方機群真偽，需時；巡邏機尚餘 "+G.patrolReady+" 隊。"; },
     disabled:function(){ return G.checks.north || G.tasks.some(function(t){return t.kind==="check-north";}); },
     run:function(){ intelCheck("north"); }},
    {id:"b17", name:"核對 B-17 抵達資料", sub:function(){ return "查預定抵達的 B-17 數量與方向，與雷達接觸對照。"; },
     disabled:function(){ return G.checks.b17 || G.tasks.some(function(t){return t.kind==="check-b17";}); },
     run:function(){ intelCheck("b17"); }},
    {id:"ward", name:"核實沃德號潛艇報告", sub:function(){ return G.time<6*60+37?
       "港外暫未有潛艇報告（約 06:37 後出現）。":"催促並核實港外袖珍潛艇報告，需時。"; },
     disabled:function(){ return G.checks.ward || G.tasks.some(function(t){return t.kind==="check-ward";}); },
     run:function(){ intelCheck("ward"); }},
    {id:"localAlert", name:"發出全島警報電文", sub:function(){ return G.localAlertAt!==null?
       "已於 "+fmt(G.localAlertAt)+" 發出。":"所有據點警戒至少升至 2 級。太早發出若是誤報，部隊會疲勞且信任下降。"; },
     disabled:function(){ return G.localAlertAt!==null; },
     run:function(){
       if(G.time<6*60+40 && !G.checks.north && !G.checks.ward){
         G.fatigue=clamp(G.fatigue+12,0,100);
         changeTrust("kimmel",-6,"金梅爾上將");
         addFeed("警報","在未有明確情報下發出全島警報：部隊被驚動，有人質疑是否誤報，疲勞上升。","urgent");
       }
       sendLocalAlert("全島警報");
     }},
    {id:"washington", name:"向華盛頓發電文", sub:function(){ return G.washingtonAt!==null?
       "已於 "+fmt(G.washingtonAt)+" 發出。":(G.time>=7*60+55?"「珍珠港遭空襲，這不是演習。」":"報告目前形勢；空襲開始後再發會更準確，但越遲全國越遲得知。"); },
     disabled:function(){ return G.washingtonAt!==null; },
     run:function(){ sendWashington(); }},
    {id:"islandAlert", name:"全島警報（Lv.2 解鎖）", wide:true,
     sub:function(){ return G.char.level<2?"升至 Lv.2 解鎖：一次令所有據點警戒 +1。":
       "所有據點警戒 +1，冷卻 "+Math.round(cooldownLeft("islandAlert"))+" 分鐘。全面警戒會加速疲勞。"; },
     disabled:function(){ return G.char.level<2 || cooldownLeft("islandAlert")>0; },
     run:function(){
       baseList().forEach(function(b){ b.alert=clamp(b.alert+1,0,3); });
       setCooldown("islandAlert", 40*skillFactor("comms"));
       G.fatigue=clamp(G.fatigue+6,0,100);
       if(G.localAlertAt===null) G.localAlertAt=G.time, completeQuest("alert");
       addFeed("命令","全島警報：所有據點警戒 +1。部隊全面就位，但疲勞開始累積。","urgent");
       addJournal(fmt(G.time)+" 發動全島警報（所有據點警戒 +1）。");
       gainXP(15);
     }},
    {id:"cross", name:"跨據點增援（Lv.3 解鎖）", wide:true,
     sub:function(){ return G.char.level<3?"升至 Lv.3 解鎖：同時從兩個最近據點派救援，抵達更快。":
       "用上方救援隊數，從兩個最近據點同時派往選定據點，行程較快。"; },
     disabled:function(){ return G.char.level<3; },
     run:function(b){ dispatchRescue(b.def.id, G.qtyRescue, true); }}
  ];

  function renderCommands(){
    if(!G || !G.simActive) return;
    var b = G.bases[G.selected];
    var grid = $("cmd-grid"); grid.innerHTML = "";
    COMMANDS.forEach(function(cmd){
      var btn = document.createElement("button");
      btn.type="button"; btn.className="cmd"+(cmd.wide?" wide":"")+
        ((cmd.id==="localAlert"||cmd.id==="islandAlert")?" danger":"");
      btn.innerHTML = cmd.name+"<span class=\"c-sub\">"+cmd.sub(b)+"</span>";
      btn.disabled = !!cmd.disabled(b);
      btn.addEventListener("click", function(){ cmd.run(b); renderAll(); });
      grid.appendChild(btn);
    });
  }
  function statusText(b){
    return {normal:b.alert>=2?"高度戒備":"一般值班", attack:"遭受攻擊 · 需要救援",
      rescue:"救援進行中", stable:"已穩定"}[b.status] || "一般值班";
  }
  function renderSel(){
    if(!G || !G.bases[G.selected]) return;
    var b = G.bases[G.selected];
    $("sel-name").textContent = b.def.name;
    var st = $("sel-status");
    st.textContent = statusText(b);
    st.className = "sub base-status"+(b.status==="attack"?" attack":b.status==="rescue"?" rescue":"");
    function stat(label,val,pct,cls){
      return "<div class=\"stat\"><div class=\"s-head\"><span>"+label+"</span><b>"+val+"</b></div>"+
        "<div class=\"bar\"><i class=\""+cls+"\" style=\"width:"+clamp(pct,0,100)+"%\"></i></div></div>";
    }
    $("sel-stats").innerHTML =
      stat("警戒級別", b.alert+" / 3", b.alert/3*100, "fill-alert")+
      stat("防空就緒", Math.round(b.aa)+"%", b.aa, "fill-aa")+
      stat("飛機分散程度", b.def.airfield?Math.round(b.disperse)+"%":"—", b.def.airfield?b.disperse:0, "fill-disp")+
      stat("救援／醫療隊", b.rescue+" 隊"+(b.need?"（已抵達增援 "+b.arrived+"／需要 "+b.need+"）":""),
        clamp(b.rescue/5*100,0,100), "fill-aa")+
      stat("綜合就緒（遊戲簡化）", Math.round(readiness(b))+"%", readiness(b), "fill-disp");
    var t = taskForBase(b.def.id);
    $("sel-task").textContent = t ? "執行中："+t.label+"（尚餘約 "+Math.ceil(t.remain)+" 分鐘）" : "";
    document.querySelectorAll("#base-chips .base-chip").forEach(function(chip){
      var bb = G.bases[chip.getAttribute("data-base")];
      chip.classList.toggle("sel", bb.def.id===G.selected);
      chip.classList.toggle("attack", bb.status==="attack");
      chip.classList.toggle("rescue", bb.status==="rescue"||bb.status==="stable");
      chip.classList.toggle("alert", bb.status==="normal"&&bb.alert>=2);
    });
  }
  function renderMeters(){
    var enroute = G.units.filter(function(u){ return u.kind==="rescue"; }).length;
    $("meters").innerHTML =
      "<span>部隊疲勞 <b class=\""+(G.fatigue>=60?"warn":"")+"\">"+Math.round(G.fatigue)+"%</b></span>"+
      "<span>戰機待命 <b>"+G.fightersReady+" 隊</b> · 已升空 <b>"+G.fightersAir+" 隊</b></span>"+
      "<span>巡邏機 <b>"+G.patrolReady+" 隊</b></span>"+
      "<span>救援移動中 <b>"+enroute+" 批</b></span>"+
      "<span>全島警報 <b>"+(G.localAlertAt!==null?fmt(G.localAlertAt)+" 已發":"未發")+"</b></span>"+
      "<span>華盛頓電文 <b>"+(G.washingtonAt!==null?fmt(G.washingtonAt)+" 已發":"未發")+"</b></span>"+
      "<span>信任 肖特 <b>"+G.char.trust.short+"</b> · 金梅爾 <b>"+G.char.trust.kimmel+
      "</b> · 泰勒 <b>"+G.char.trust.taylor+"</b> · 奧帕納 <b>"+G.char.trust.opana+"</b></span>";
    $("clock").textContent = fmt(G.time);
    var phase = $("phase");
    if(G.time>=7*60+55){ phase.textContent="階段三 · 空襲調度"; phase.classList.add("attack"); }
    else { phase.textContent="階段二 · 清晨判讀與戒備"; phase.classList.remove("attack"); }
    updateObjective();
  }
  function renderAll(){ renderMeters(); renderSel(); renderCommands(); renderChar(); }

  /* 常駐目標橫額：一句講明而家要做咩，跟劇情/任務狀態更新 */
  var lastObjective="";
  function updateObjective(){
    var el=$("pearl-objective-text"); if(!el||!G) return;
    var t=G.time, text;
    var attackBases=baseList().filter(function(b){return b.status==="attack";});
    if(!$("hands-panel").hidden){
      text="目標："+$("hands-goal").textContent.replace(/^目標：/,"");
    }else if(G.ended){
      text="目標：值班結束——閱讀值班報告，回顧真實歷史。";
    }else if(!$("decision-card").hidden){
      text="目標：親手操作緊——跟住操作段指示拖、撳、長按。";
    }else if(!$("dialogue-card").hidden){
      text="目標：聽完電話撳「收到」，然後去做任務——信任由表現決定。";
    }else if(G.char.skillPoints>0){
      text="目標：你升級了！去下方「狀態」分頁，揀一項技能加強。";
    }else if(t>=7*60+55&&attackBases.length){
      text="目標：拖「🚑 救援隊」牌去紅色受襲據點（"+attackBases.map(function(b){return b.def.short;}).join("、")+
        "）"+(G.washingtonAt===null?"；再拖「📡 華盛頓電文」牌去珍珠港報告":"")+"。";
    }else if(t>=7*60+55){
      text="目標：保持防空與救援就位，等待攻擊平息"+(G.washingtonAt===null?"；未向華盛頓報告的話現在發電文":"")+"。";
    }else if(t>=7*60+2&&!G.checks.north&&!G.checks.b17){
      text="目標：去雷達畫面撳光點追蹤北方機群，估數量、對 B-17 卡、長按發報告。";
    }else if(t>=7*60+2&&G.localAlertAt===null){
      text="目標：拖電線接通各基地警報，或者拖「📨 全島警報」牌去據點。";
    }else if(t>=6*60+37&&!G.checks.ward){
      text="目標：拖「✈ 戰機隊」／「🛡 防空炮」牌去據點做準備；沃德號報告可喺後備按鈕核實。";
    }else if(t>=6*60+55){
      text="目標：留意雷達與 B-17 抵達消息，檢查各據點警戒；情報進來時「情報」分頁會有紅點。";
    }else{
      text="目標：清晨值班——拖命令牌去據點提高準備（戰機／防空／分散），等待情報。";
    }
    if(text!==lastObjective){ lastObjective=text; el.textContent=text; }
  }

  /* ================= NPC 對話 ================= */
  function openDialogue(dlg){
    G.modalOpen = true;
    var card = $("dialogue-card"); card.hidden = false;
    $("npc-name").textContent = dlg.name;
    $("npc-role").textContent = dlg.role;
    $("npc-trust").textContent = "信任度 "+G.char.trust[dlg.who]+"／100（由任務表現決定）";
    $("npc-line").textContent = "「"+dlg.line+"」";
    var box = $("dlg-opts"); box.innerHTML = "";
    var btn = document.createElement("button");
    btn.type="button"; btn.className="dlg-opt"; btn.id="dlg-ack";
    btn.innerHTML = "收到，去做 →"+(dlg.task?"<span>任務："+dlg.task+"</span>":"");
    btn.addEventListener("click", function(){
      card.hidden = true; G.modalOpen = false;
      G.dialogueNotes.push(fmt(G.time)+" 與"+dlg.name+"：收到，"+(dlg.task||"繼續值班"));
      addJournal("與"+dlg.name+"通話後立即行動："+(dlg.task||"繼續值班")+"。");
      if(dlg.fact) showFact(dlg.fact[0], dlg.fact[1]);
      if(dlg.onAck) dlg.onAck();
      renderAll();
    });
    box.appendChild(btn);
    card.scrollIntoView({behavior:"smooth",block:"nearest"});
  }
  var DIALOGUES = {
    short:function(){ openDialogue({
      who:"short", name:"肖特中將", role:"夏威夷陸軍司令（電話）",
      fact:["肖特將軍與第472號電文","1941年11月27日，陸軍第472號電文致夏威夷陸軍司令肖特。肖特判斷主要威脅是島內破壞，命令飛機集中停放以便看守；空襲時許多飛機在地面被摧毀。"],
      line:"參謀，陸軍第472號電文說敵對行動隨時可能爆發，偵察不要驚動平民。我認為島內破壞才是主要威脅。基地準備就交給你——做得好，我自然信你。",
      task:"拖「🛩 分散飛機」同「🛡 防空炮」牌去機場據點，親手提高準備",
      onAck:function(){ addFeed("任務","肖特交低準備工作：拖命令牌去惠勒、希卡姆等機場分散飛機、防空就位。做得多，肖特信任升得快。"); }
    });},
    kimmel:function(){ openDialogue({
      who:"kimmel", name:"金梅爾上將", role:"太平洋艦隊司令（電話）",
      fact:["金梅爾上將與「戰爭警告」","1941年11月27日，海軍作戰部長史塔克致太平洋艦隊司令金梅爾的電文明言此為「戰爭警告」。12月7日清晨，沃德號攻擊袖珍潛艇的報告逐級上報，傳遞緩慢。"],
      line:"史塔克的電文是明言的「戰爭警告」。沃德號在港外攻擊袖珍潛艇的報告還在逐級上報——你去催、去核實，唔好等。",
      task:"核實沃德號報告（後備按鈕），同時拖戰機／防空牌去據點戒備",
      onAck:function(){ intelCheck("ward"); }
    });},
    taylor:function(){ openDialogue({
      who:"taylor", name:"泰勒中尉 ＋ 奧帕納操作員", role:"情報中心／洛克德與埃利奧特（電話）",
      fact:["07:02 · 奧帕納雷達站","操作員洛克德與埃利奧特報告北方大型機群，泰勒中尉以為是 B-17。情報的價值不在於有沒有，而在於能否被正確解讀與及時傳遞。"],
      line:"奧帕納報告北方有大型機群，洛克德說光點異常密集。我本來以為是 B-17——但你親自去雷達畫面睇清楚，追蹤佢、數清楚，再報告。",
      task:"去雷達畫面撳光點追蹤機群，估數量，對 B-17 卡，長按發報告",
      onAck:function(){ startRadarGame(); }
    });}
  };

  /* ================= 親手操作：拖放派兵 ================= */
  var armedToken=null;
  function disarmToken(){
    armedToken=null;
    document.querySelectorAll("#token-tray .token").forEach(function(t){ t.classList.remove("armed"); });
  }
  function executeToken(token, base){
    if(!G.simActive) return;
    G.selected=base.def.id;
    if(token==="alert"){
      if(G.localAlertAt!==null) addFeed("警報","全島警報已經發出。");
      else sendLocalAlert("拖放警報電文");
    }else if(token==="washington"){
      if(G.washingtonAt!==null) addFeed("通訊","華盛頓電文已經發出。");
      else sendWashington();
    }else{
      var cmd=COMMANDS.filter(function(c){ return c.id===token; })[0];
      if(cmd && !cmd.disabled(base)){ cmd.run(base); }
      else addFeed("調度", base.def.name+"而家做唔到呢個命令（可能已完成／執行中／唔適用），試吓拖去第二個據點。","urgent");
    }
    renderAll();
  }
  function baseFromPoint(x,y){
    var el=document.elementFromPoint(x,y);
    var chip=el&&el.closest?el.closest("[data-base]"):null;
    if(chip) return G.bases[chip.getAttribute("data-base")];
    var rect=canvas.getBoundingClientRect();
    if(x>=rect.left&&x<=rect.right&&y>=rect.top&&y<=rect.bottom){
      var nx=(x-rect.left)/rect.width, ny=(y-rect.top)/rect.height, best=null,bd=1e9;
      baseList().forEach(function(b){
        var dx=b.def.x-nx, dy=(b.def.y-ny)*1.25, d=dx*dx+dy*dy;
        if(d<bd){ bd=d; best=b; }
      });
      if(best&&bd<.03) return best;
    }
    return null;
  }
  (function initTokens(){
    document.querySelectorAll("#token-tray .token").forEach(function(tok){
      var drag=null;
      tok.addEventListener("pointerdown",function(ev){
        drag={x:ev.clientX,y:ev.clientY,moved:false,ghost:null};
        tok.setPointerCapture(ev.pointerId);
      });
      tok.addEventListener("pointermove",function(ev){
        if(!drag) return;
        if(Math.abs(ev.clientX-drag.x)+Math.abs(ev.clientY-drag.y)>14) drag.moved=true;
        if(drag.moved){
          if(!drag.ghost){
            drag.ghost=document.createElement("div");
            drag.ghost.className="drag-ghost"; drag.ghost.textContent=tok.textContent;
            document.body.appendChild(drag.ghost);
          }
          drag.ghost.style.left=ev.clientX+"px"; drag.ghost.style.top=ev.clientY+"px";
        }
      });
      tok.addEventListener("pointerup",function(ev){
        if(!drag) return;
        var wasDrag=drag.moved;
        if(drag.ghost) drag.ghost.remove();
        drag=null;
        if(wasDrag){
          var base=baseFromPoint(ev.clientX,ev.clientY);
          if(base){ executeToken(tok.getAttribute("data-token"),base); disarmToken(); }
          else addFeed("調度","拖到地圖據點或下方據點名牌先放手，先派到兵。");
        }else{
          if(armedToken===tok.getAttribute("data-token")) disarmToken();
          else{
            disarmToken();
            armedToken=tok.getAttribute("data-token");
            tok.classList.add("armed");
            addFeed("調度","已揀「"+tok.textContent.trim()+"」，而家點地圖據點或據點名牌派過去。");
          }
        }
      });
      tok.addEventListener("pointercancel",function(){
        if(drag&&drag.ghost) drag.ghost.remove();
        drag=null;
      });
    });
    /* 拖據點名牌去另一據點 = 派救援 */
    var chipDrag=null;
    document.addEventListener("pointerdown",function(ev){
      var chip=ev.target.closest?ev.target.closest("#base-chips .base-chip"):null;
      if(chip) chipDrag={id:chip.getAttribute("data-base"),x:ev.clientX,y:ev.clientY};
    });
    document.addEventListener("pointerup",function(ev){
      if(!chipDrag) return;
      var moved=Math.abs(ev.clientX-chipDrag.x)+Math.abs(ev.clientY-chipDrag.y)>36;
      if(moved&&G.simActive){
        var dest=baseFromPoint(ev.clientX,ev.clientY);
        var src=G.bases[chipDrag.id];
        if(dest&&dest.def.id!==src.def.id){
          if(src.rescue>0){
            var qty=Math.min(G.qtyRescue,src.rescue);
            src.rescue-=qty;
            var dx=src.def.x-dest.def.x, dy=src.def.y-dest.def.y;
            var travel=clamp(6+Math.sqrt(dx*dx+dy*dy)*55,8,34);
            (function(srcB,destB,q,travel){
              G.units.push({kind:"rescue",label:"救援×"+q,qty:q,from:srcB.def,to:destB.def,t:0,dur:travel,
                onArrive:function(){
                  destB.rescue+=q;
                  if(destB.status==="attack"||destB.status==="rescue"){
                    destB.arrived+=q; G.rescueArrivals+=q;
                    if(G.firstRescueAt===null) G.firstRescueAt=G.time;
                    if(G.time<=8*60+30) completeQuest("medical");
                    if(destB.arrived>=destB.need&&destB.status!=="stable"){
                      destB.status="stable"; G.stabilized++; gainXP(25);
                      addFeed("救援",destB.def.name+"得到足夠救援，情況穩定。","good");
                      if(G.stabilized>=2) completeQuest("rescue");
                    }
                  }
                  renderAll();
                }});
            })(src,dest,qty,travel);
            addFeed("調度","親手拖派："+qty+" 隊救援由"+src.def.name+"前往"+dest.def.name+"，約 "+Math.round(travel)+" 分鐘抵達。");
            addJournal("拖派救援隊："+src.def.name+" → "+dest.def.name+"（"+qty+" 隊）。");
            renderAll();
          }else addFeed("調度",src.def.name+"冇救援隊可派，試吓由第二個據點拖。","urgent");
        }
      }
      chipDrag=null;
    });
    /* 點據點名牌完成 tap-tap 派兵 */
    document.addEventListener("click",function(ev){
      if(!armedToken||!G.simActive) return;
      var chip=ev.target.closest?ev.target.closest("#base-chips .base-chip"):null;
      if(chip){
        executeToken(armedToken,G.bases[chip.getAttribute("data-base")]);
        disarmToken();
      }
    },true);
  })();

  /* ================= 親手操作小遊戲（通用面板） ================= */
  var handsCleanup=null;
  function openHands(kicker,title,goal,onSkip){
    G.modalOpen=true;
    var panel=$("hands-panel"); panel.hidden=false;
    panel.dataset.phase="start";
    $("hands-kicker").textContent=kicker;
    $("hands-title").textContent=title;
    $("hands-goal").textContent=goal;
    var stage=$("hands-stage"); stage.innerHTML="";
    $("hands-skip").onclick=function(){
      if(handsCleanup){ handsCleanup(); handsCleanup=null; }
      panel.hidden=true; G.modalOpen=false;
      if(onSkip) onSkip();
      renderAll();
    };
    panel.scrollIntoView({behavior:"smooth",block:"start"});
    return stage;
  }
  function closeHands(){
    if(handsCleanup){ handsCleanup(); handsCleanup=null; }
    $("hands-panel").hidden=true; G.modalOpen=false; renderAll();
  }
  function canvasPos(cv,ev){
    var r=cv.getBoundingClientRect();
    return {x:(ev.clientX-r.left)/r.width*cv.width, y:(ev.clientY-r.top)/r.height*cv.height};
  }

  /* ---- 小遊戲 A：07:02 奧帕納雷達追蹤 ---- */
  function startRadarGame(){
    if(G.hands.radar>0||G.checks.north) return;
    var started=Date.now();
    var stage=openHands("親手操作 A · 07:02 奧帕納雷達站","撳光點，追蹤北方機群",
      "目標：掃描掃過時光點最光——撳中北方紅色光點追蹤（要 8 個），唔好撳東方黃色 B-17。跟住估數量、拖 B-17 卡對照、長按發報告。",
      function(){
        G.checks.b17=true; G.checkTimes.b17=G.time;
        G.hands.radar=.3; gainXP(10);
        addFeed("雷達","你跳過雷達操作，泰勒按 B-17 解釋處理；北方機群未被親自核實。","urgent");
        addJournal("跳過雷達追蹤操作。");
        completeQuest("radar");
      });
    stage.innerHTML='<canvas class="hands-canvas" id="radar-cv" width="680" height="500" aria-label="雷達畫面：撳北方光點追蹤"></canvas>'+
      '<p class="hands-status" id="radar-status">已追蹤 0／8 · 撳北方紅色光點</p><div id="radar-next"></div>';
    var cv=$("radar-cv"), c=cv.getContext("2d");
    var north=[], east=[], i;
    for(i=0;i<16;i++) north.push({x:300+Math.random()*170-40,y:70+Math.random()*130,tracked:false,r:13});
    for(i=0;i<7;i++) east.push({x:520+Math.random()*110,y:300+Math.random()*80,r:11});
    var tracked=0, mistakes=0, phase="track", raf=null, sweep=0;
    $("hands-panel").dataset.phase="track";
    function draw(){
      sweep=(Date.now()/2600)*Math.PI*2;
      c.fillStyle="#071826"; c.fillRect(0,0,680,500);
      c.strokeStyle="rgba(111,199,154,.35)"; c.lineWidth=1.5;
      [70,140,210].forEach(function(r){ c.beginPath(); c.arc(340,470,r,Math.PI,Math.PI*2); c.stroke(); });
      c.fillStyle="rgba(111,199,154,.9)"; c.font="bold 16px sans-serif"; c.textAlign="center";
      c.fillText("奧帕納雷達站",340,492);
      c.fillStyle="#ff9a8a"; c.fillText("北方不明機群",340,34);
      c.fillStyle="#f0c46c"; c.fillText("東方接觸（B-17？）",575,282);
      var grad=c.createConicGradient?null:null;
      c.save(); c.translate(340,470); c.rotate(sweep);
      c.fillStyle="rgba(111,199,154,.20)";
      c.beginPath(); c.moveTo(0,0); c.arc(0,0,430,-.5,0); c.closePath(); c.fill();
      c.strokeStyle="rgba(111,199,154,.9)"; c.lineWidth=2.5;
      c.beginPath(); c.moveTo(0,0); c.lineTo(430,0); c.stroke(); c.restore();
      function blip(b,color){
        var ang=Math.atan2(b.y-470,b.x-340);
        var diff=Math.abs(((sweep-ang)%(Math.PI*2)+Math.PI*3)%(Math.PI*2)-Math.PI);
        var glow=clamp(1-diff/1.4,.25,1);
        c.globalAlpha=b.tracked?1:glow;
        c.beginPath(); c.arc(b.x,b.y,b.r,0,Math.PI*2); c.fillStyle=color; c.fill();
        c.globalAlpha=1;
        if(b.tracked){
          c.beginPath(); c.arc(b.x,b.y,b.r+8,0,Math.PI*2);
          c.strokeStyle="#6fc79a"; c.lineWidth=3; c.stroke();
          c.fillStyle="#6fc79a"; c.font="bold 15px sans-serif"; c.fillText("✓",b.x,b.y-b.r-12);
        }
      }
      north.forEach(function(b){ blip(b,"#e06a5e"); });
      east.forEach(function(b){ blip(b,"#f0c46c"); });
      if(phase==="track") raf=requestAnimationFrame(draw);
    }
    draw();
    handsCleanup=function(){ if(raf) cancelAnimationFrame(raf); };
    cv.addEventListener("pointerdown",function(ev){
      if(phase!=="track") return;
      var p=canvasPos(cv,ev), hit=null;
      north.forEach(function(b){
        if(!b.tracked&&Math.hypot(b.x-p.x,b.y-p.y)<42) hit=b;
      });
      if(hit){
        hit.tracked=true; tracked++;
        $("radar-status").textContent="已追蹤 "+tracked+"／8"+(tracked>=8?" · 追蹤完成！":" · 繼續撳北方光點");
        $("hands-panel").dataset.tracked=tracked;
        if(tracked>=8) estimatePhase();
        return;
      }
      var eastHit=east.some(function(b){ return Math.hypot(b.x-p.x,b.y-p.y)<40; });
      if(eastHit){
        mistakes++;
        $("radar-status").textContent="嗰啲係東方 B-17 方向，唔係北方目標——撳返北方紅色光點（已追蹤 "+tracked+"／8）";
      }
    });
    function estimatePhase(){
      phase="estimate"; $("hands-panel").dataset.phase="estimate";
      var box=$("radar-next");
      box.innerHTML='<p class="hands-status">光點咁密，機群大約有幾多架？拖滑桿估數量。</p>'+
        '<div class="estimate-row"><span>估計</span><input type="range" id="radar-est" min="5" max="220" value="20" aria-label="估計機群數量">'+
        '<span class="estimate-val" id="radar-est-val">20</span><span>架</span>'+
        '<button type="button" class="btn" id="radar-est-ok">確認估計</button></div>';
      var slider=$("radar-est");
      slider.addEventListener("input",function(){ $("radar-est-val").textContent=slider.value; });
      $("radar-est-ok").addEventListener("click",function(){ cardPhase(parseInt(slider.value,10)); });
      box.scrollIntoView({behavior:"smooth",block:"nearest"});
    }
    function cardPhase(estimate){
      phase="card"; $("hands-panel").dataset.phase="card";
      var box=$("radar-next");
      box.innerHTML='<p class="hands-status">你估約 '+estimate+' 架。而家拖下面張 B-17 資料卡，去對照格同北方機群比一比（或點卡再點格）。</p>'+
        '<div class="hands-card" id="b17-card" role="button" tabindex="0">🃏 B-17 資料卡：約 12 架 · 由東方接近 · 預定今日抵達</div>'+
        '<div class="hands-slot" id="b17-slot">拖張卡嚟呢度對照北方機群</div>';
      var card=$("b17-card"), slot=$("b17-slot"), armed=false, drag=null;
      function finishCard(){
        slot.classList.add("filled");
        slot.textContent="對照結果：北方機群規模遠超 12 架、方向亦唔同——唔係 B-17！";
        card.style.opacity=".45";
        sendPhase(estimate);
      }
      card.addEventListener("pointerdown",function(ev){
        drag={x:ev.clientX,y:ev.clientY,moved:false,ghost:null};
        card.setPointerCapture(ev.pointerId);
      });
      card.addEventListener("pointermove",function(ev){
        if(!drag) return;
        if(Math.abs(ev.clientX-drag.x)+Math.abs(ev.clientY-drag.y)>14) drag.moved=true;
        if(drag.moved){
          if(!drag.ghost){
            drag.ghost=document.createElement("div"); drag.ghost.className="drag-ghost";
            drag.ghost.textContent="🃏 B-17 資料卡"; document.body.appendChild(drag.ghost);
          }
          drag.ghost.style.left=ev.clientX+"px"; drag.ghost.style.top=ev.clientY+"px";
        }
      });
      card.addEventListener("pointerup",function(ev){
        if(!drag) return;
        var wasDrag=drag.moved;
        if(drag.ghost) drag.ghost.remove();
        drag=null;
        if(wasDrag){
          var r=slot.getBoundingClientRect();
          if(ev.clientX>=r.left&&ev.clientX<=r.right&&ev.clientY>=r.top&&ev.clientY<=r.bottom) finishCard();
          else $("radar-status").textContent="拖到下面對照格先放手。";
        }else{
          armed=!armed; card.classList.toggle("armed",armed);
        }
      });
      slot.addEventListener("click",function(){ if(armed) finishCard(); });
      box.scrollIntoView({behavior:"smooth",block:"nearest"});
    }
    function sendPhase(estimate){
      phase="send"; $("hands-panel").dataset.phase="send";
      var box=$("radar-next");
      box.innerHTML='<p class="hands-status">結論：北方係大型來襲機群。長按下面按鈕發報告畀指揮部（按住唔放）。</p>'+
        '<button type="button" class="hold-btn" id="radar-send"><i class="hold-fill"></i><span>📨 長按發送雷達報告</span></button>';
      var btn=$("radar-send"), fill=btn.querySelector(".hold-fill"), t0=null, timer=null;
      function start(ev){
        ev.preventDefault(); t0=Date.now();
        timer=setInterval(function(){
          var pct=clamp((Date.now()-t0)/1200*100,0,100);
          fill.style.width=pct+"%";
          if(pct>=100){ clearInterval(timer); finishRadar(estimate); }
        },30);
      }
      function stop(){
        if(timer) clearInterval(timer);
        if(fill.style.width!=="100%") fill.style.width="0";
      }
      btn.addEventListener("pointerdown",start);
      btn.addEventListener("pointerup",stop);
      btn.addEventListener("pointerleave",stop);
      btn.addEventListener("pointercancel",stop);
      box.scrollIntoView({behavior:"smooth",block:"nearest"});
    }
    function finishRadar(estimate){
      var secs=(Date.now()-started)/1000;
      var estScore=estimate>=50?1:estimate>=25?.6:.3;
      var speedScore=secs<50?1:secs<90?.7:.45;
      var quality=clamp(.45*estScore+.35*speedScore+.2*clamp(1-mistakes*.15,0,1),0,1);
      G.hands.radar=quality;
      G.checks.north=true; G.checkTimes.north=G.time;
      G.checks.b17=true; G.checkTimes.b17=G.time;
      changeTrust("opana",12,"奧帕納操作員");
      changeTrust("taylor",8,"泰勒中尉");
      baseList().forEach(function(b){ b.alert=Math.max(b.alert,2); });
      gainXP(Math.round(25+quality*25));
      addFeed("雷達報告","你親手追蹤北方機群（估約 "+estimate+" 架），對照 B-17 卡證實唔係 B-17，報告已發出。各據點警戒提升——跟住拖電線接通警報！","urgent");
      addJournal("親手追蹤雷達機群並發報告（估約 "+estimate+" 架，表現 "+Math.round(quality*100)+"%）。");
      completeQuest("radar");
      if(G.time<7*60+55) completeQuest("b17");
      closeHands();
    }
  }

  /* ---- 小遊戲 B：拖電線接通警報 ---- */
  function startWireGame(){
    if(G.hands.wire>0) return;
    var nodes=[
      {id:"wheeler",name:"惠勒機場",x:50,y:14},
      {id:"kaneohe",name:"卡內奧赫",x:84,y:30},
      {id:"pearl",name:"珍珠港",x:18,y:38},
      {id:"hickam",name:"希卡姆機場",x:30,y:78},
      {id:"ewa",name:"埃瓦機場",x:12,y:86},
      {id:"bellows",name:"貝洛斯機場",x:82,y:80},
      {id:"patrol",name:"✈ 巡邏區",x:68,y:56}
    ];
    var connected={}, count=0, remain=45, timer=null, finished=false;
    var stage=openHands("親手操作 B · 警報接線","拖電線，接通各基地",
      "目標：由「指揮部」拖一條線去每個基地放手接通（或點指揮部再點基地）。限時 45 秒，接得越多，警戒同防空升得越高；接通巡邏區會派戰機升空。",
      function(){
        G.hands.wire=.25;
        ["pearl","hickam"].forEach(function(id){ G.bases[id].alert=Math.max(G.bases[id].alert,2); });
        gainXP(5);
        addFeed("警報","你跳過接線，只接通珍珠港同希卡姆，其餘基地要靠拖警報牌慢慢通知。","urgent");
        addJournal("跳過警報接線操作。");
      });
    stage.innerHTML='<div class="wire-board" id="wire-board"><svg id="wire-svg"></svg>'+
      '<button type="button" class="wire-node hq" id="wire-hq" style="left:50%;top:48%">📞 指揮部</button>'+
      nodes.map(function(n){
        return '<button type="button" class="wire-node" data-wire="'+n.id+'" style="left:'+n.x+'%;top:'+n.y+'%">'+n.name+"</button>";
      }).join("")+"</div>"+
      '<p class="hands-status" id="wire-status">已接通 0／7 · 尚餘 45 秒</p>'+
      '<div class="btn-row"><button type="button" class="btn" id="wire-done">完成接線，繼續值班</button></div>';
    var board=$("wire-board"), svg=$("wire-svg"), hq=$("wire-hq");
    $("hands-panel").dataset.phase="wire";
    function nodeCenter(el){
      var br=board.getBoundingClientRect(), r=el.getBoundingClientRect();
      return {x:r.left+r.width/2-br.left, y:r.top+r.height/2-br.top, w:br.width, h:br.height};
    }
    function drawLine(x1,y1,x2,y2,color,width,dash){
      var line=document.createElementNS("http://www.w3.org/2000/svg","line");
      line.setAttribute("x1",x1); line.setAttribute("y1",y1);
      line.setAttribute("x2",x2); line.setAttribute("y2",y2);
      line.setAttribute("stroke",color); line.setAttribute("stroke-width",width);
      if(dash) line.setAttribute("stroke-dasharray","7 6");
      svg.appendChild(line);
      return line;
    }
    function connect(id,el){
      if(connected[id]||finished) return;
      connected[id]=true; count++;
      el.classList.add("done"); el.textContent="✓ "+el.textContent;
      var a=nodeCenter(hq), b=nodeCenter(el);
      svg.setAttribute("viewBox","0 0 "+a.w+" "+a.h);
      drawLine(a.x,a.y,b.x,b.y,"#6fc79a",4,false);
      if(id==="patrol"){
        var qty=Math.min(2,G.fightersReady);
        G.fightersReady-=qty; G.fightersAir+=qty;
        addFeed("警報","巡邏區接通："+qty+" 隊戰機升空待命。","good");
      }else{
        var base=G.bases[id];
        base.alert=Math.max(base.alert,2);
        base.aa=clamp(base.aa+8,0,100);
        addFeed("警報",base.def.name+"接通：警戒升至 "+base.alert+" 級，防空就位中。","good");
      }
      gainXP(5);
      $("wire-status").textContent="已接通 "+count+"／7 · 尚餘 "+remain+" 秒";
      $("hands-panel").dataset.connected=count;
      renderAll();
      if(count>=7) setTimeout(function(){ finishWire(); },600);
    }
    function finishWire(){
      if(finished) return; finished=true;
      if(timer) clearInterval(timer);
      G.hands.wire=count/7;
      if(count>=4&&G.localAlertAt===null) sendLocalAlert("接線警報");
      else if(count>0&&G.localAlertAt===null){
        G.localAlertAt=G.time; completeQuest("alert");
      }
      changeTrust("short",Math.round(count*1.5),"肖特將軍");
      addFeed("警報","接線完成：接通 "+count+"／7 個單位。"+(count>=5?"警報網絡大致完整，部隊迅速就位。":"未接通嘅基地要靠你拖警報牌逐個通知。"),count>=5?"good":"urgent");
      addJournal("親手接線警報：接通 "+count+"／7。");
      closeHands();
    }
    timer=setInterval(function(){
      remain--;
      var st=$("wire-status");
      if(st) st.textContent="已接通 "+count+"／7 · 尚餘 "+Math.max(0,remain)+" 秒";
      if(remain<=0) finishWire();
    },1000);
    handsCleanup=function(){ if(timer) clearInterval(timer); };
    $("wire-done").addEventListener("click",finishWire);
    var armed=false, dragLine=null;
    hq.addEventListener("pointerdown",function(ev){
      ev.preventDefault();
      hq.setPointerCapture(ev.pointerId);
      var a=nodeCenter(hq);
      svg.setAttribute("viewBox","0 0 "+a.w+" "+a.h);
      dragLine=drawLine(a.x,a.y,a.x,a.y,"#f0c46c",4,true);
      hq.dataset.dragging="1";
    });
    hq.addEventListener("pointermove",function(ev){
      if(!dragLine) return;
      var br=board.getBoundingClientRect();
      dragLine.setAttribute("x2",ev.clientX-br.left);
      dragLine.setAttribute("y2",ev.clientY-br.top);
    });
    hq.addEventListener("pointerup",function(ev){
      var wasLine=dragLine;
      if(dragLine){ dragLine.remove(); dragLine=null; }
      var el=document.elementFromPoint(ev.clientX,ev.clientY);
      var node=el&&el.closest?el.closest("[data-wire]"):null;
      if(node){ connect(node.getAttribute("data-wire"),node); armed=false; hq.classList.remove("armed"); return; }
      /* 冇拖到基地：當點選指揮部，之後點基地接通 */
      armed=!armed; hq.classList.toggle("armed",armed);
      if(armed) $("wire-status").textContent="已揀指揮部，而家點一個基地接通（已接通 "+count+"／7）";
    });
    board.querySelectorAll("[data-wire]").forEach(function(el){
      el.addEventListener("click",function(){
        if(armed){ connect(el.getAttribute("data-wire"),el); }
      });
    });
  }

  /* ---- 小遊戲 C：空襲救援滅火 + 防空干擾 ---- */
  function startRescueGame(){
    if(G.hands.rescue>0) return;
    var ships=[
      {id:"pearl",name:"珍珠港艦隻",fire:100,assigned:false},
      {id:"hickam",name:"希卡姆機場",fire:100,assigned:false},
      {id:"wheeler",name:"惠勒機場",fire:100,assigned:false}
    ];
    var phase="assign", current=0, locks=0, raf=null;
    var stage=openHands("親手操作 C · 空襲救援","拖救援隊，瞄水柱救火",
      "目標：先拖「🚑 救援隊」牌去三個起火位置（或點牌再點位置）；跟住拖住水柱瞄準火源救熄；最後按住追蹤來襲機群干擾佢偏離（唔計擊落）。",
      function(){
        G.hands.rescue=.25; gainXP(5);
        dispatchRescue("pearl",2,false);
        addFeed("救援","你跳過親手救援，改為調度救援隊前往珍珠港。","urgent");
        addJournal("跳過親手救援操作。");
        if(G.washingtonAt===null) sendWashington();
      });
    stage.innerHTML='<div class="token-tray" style="padding:0 0 12px"><button type="button" class="token" id="rescue-token">🚑 救援隊</button>'+
      '<span class="token-hint">拖去下面起火位置放手（要派齊三處），或點牌再點位置。</span></div>'+
      '<div class="ship-grid" id="ship-grid">'+
      ships.map(function(sh,i){
        return '<div class="ship-card" data-ship="'+i+'"><span class="fire">🔥</span><b>'+sh.name+'</b>'+
          '<span class="ship-state">未派救援</span><div class="fire-bar"><i style="width:100%"></i></div></div>';
      }).join("")+"</div>"+
      '<p class="hands-status" id="rescue-status">已派救援 0／3</p><div id="rescue-next"></div>';
    $("hands-panel").dataset.phase="assign";
    handsCleanup=function(){ if(raf) cancelAnimationFrame(raf); };
    var token=$("rescue-token"), armed=false, drag=null;
    function assign(i){
      var sh=ships[i];
      if(sh.assigned) return;
      sh.assigned=true; armed=false; token.classList.remove("armed");
      var card=stage.querySelector('[data-ship="'+i+'"]');
      card.classList.add("assigned");
      card.querySelector(".ship-state").textContent="救援隊已到，準備救火";
      var n=ships.filter(function(x){ return x.assigned; }).length;
      $("rescue-status").textContent="已派救援 "+n+"／3";
      $("hands-panel").dataset.assigned=n;
      gainXP(5);
      if(n>=3) hosePhase();
    }
    token.addEventListener("pointerdown",function(ev){
      drag={x:ev.clientX,y:ev.clientY,moved:false,ghost:null};
      token.setPointerCapture(ev.pointerId);
    });
    token.addEventListener("pointermove",function(ev){
      if(!drag) return;
      if(Math.abs(ev.clientX-drag.x)+Math.abs(ev.clientY-drag.y)>14) drag.moved=true;
      if(drag.moved){
        if(!drag.ghost){
          drag.ghost=document.createElement("div"); drag.ghost.className="drag-ghost";
          drag.ghost.textContent="🚑 救援隊"; document.body.appendChild(drag.ghost);
        }
        drag.ghost.style.left=ev.clientX+"px"; drag.ghost.style.top=ev.clientY+"px";
      }
    });
    token.addEventListener("pointerup",function(ev){
      if(!drag) return;
      var wasDrag=drag.moved;
      if(drag.ghost) drag.ghost.remove();
      drag=null;
      if(wasDrag){
        var el=document.elementFromPoint(ev.clientX,ev.clientY);
        var card=el&&el.closest?el.closest("[data-ship]"):null;
        if(card) assign(parseInt(card.getAttribute("data-ship"),10));
        else $("rescue-status").textContent="拖到起火位置張卡上面先放手。";
      }else{
        armed=!armed; token.classList.toggle("armed",armed);
      }
    });
    stage.querySelectorAll("[data-ship]").forEach(function(card){
      card.addEventListener("click",function(){
        if(armed) assign(parseInt(card.getAttribute("data-ship"),10));
      });
    });
    function hosePhase(){
      phase="hose"; current=0;
      $("hands-panel").dataset.phase="hose";
      var box=$("rescue-next");
      box.innerHTML='<p class="hands-status" id="hose-status">救火：拖住畫面瞄準火源，按住唔放，水柱對準火勢就會減。</p>'+
        '<canvas class="hands-canvas" id="hose-cv" width="680" height="420" aria-label="救火畫面：拖住瞄準火源"></canvas>';
      var cv=$("hose-cv"), c=cv.getContext("2d");
      var pointer=null, holding=false, last=Date.now();
      function firePos(t){
        return {x:340+Math.sin(t/900)*170, y:150+Math.cos(t/1300)*55};
      }
      function draw(){
        var now=Date.now(), dt=Math.min(.05,(now-last)/1000); last=now;
        var sh=ships[current];
        c.fillStyle="#10202f"; c.fillRect(0,0,680,420);
        c.fillStyle="#0e3049"; c.fillRect(0,330,680,90);
        c.fillStyle="#33414f"; c.fillRect(180,300,320,42);
        c.fillStyle="#eef3f6"; c.font="bold 18px sans-serif"; c.textAlign="center";
        c.fillText(sh.name,340,292);
        var f=firePos(now);
        var size=26+sh.fire*.45+Math.sin(now/90)*5;
        c.font=size+"px sans-serif"; c.fillText("🔥",f.x,f.y+size*.35);
        c.strokeStyle="rgba(255,154,138,.8)"; c.lineWidth=2; c.setLineDash([6,6]);
        c.beginPath(); c.arc(f.x,f.y,52,0,Math.PI*2); c.stroke(); c.setLineDash([]);
        /* 水柱 */
        var nx=pointer?pointer.x:340, ny=pointer?pointer.y:250;
        c.strokeStyle=holding?"rgba(125,179,232,.95)":"rgba(125,179,232,.4)";
        c.lineWidth=holding?9:5; c.lineCap="round";
        c.beginPath(); c.moveTo(340,408);
        c.quadraticCurveTo((340+nx)/2,Math.min(ny,300)-70,nx,ny); c.stroke();
        c.beginPath(); c.arc(nx,ny,16,0,Math.PI*2);
        c.strokeStyle="#7db3e8"; c.lineWidth=3; c.stroke();
        c.fillStyle="#7db3e8"; c.font="bold 15px sans-serif";
        c.fillText("水柱瞄準",nx,ny-26);
        if(holding&&pointer&&Math.hypot(pointer.x-f.x,pointer.y-f.y)<58){
          sh.fire=clamp(sh.fire-dt*34,0,100);
          var card=stage.querySelector('[data-ship="'+current+'"]');
          card.querySelector(".fire-bar>i").style.width=sh.fire+"%";
          $("hose-status").textContent="救緊"+sh.name+"：火勢 "+Math.round(sh.fire)+"%（保持瞄準）";
          if(sh.fire<=0){
            card.querySelector(".fire").textContent="✓";
            card.querySelector(".ship-state").textContent="火已救熄，救援進行中";
            var base=G.bases[sh.id];
            base.arrived+=1; G.rescueArrivals+=1;
            if(G.firstRescueAt===null) G.firstRescueAt=G.time;
            if(G.time<=8*60+30) completeQuest("medical");
            if(base.arrived>=base.need&&base.status!=="stable"){
              base.status="stable"; G.stabilized++;
              addFeed("救援",base.def.name+"火勢受控並得到足夠救援，情況穩定。","good");
              if(G.stabilized>=2) completeQuest("rescue");
            }
            gainXP(15);
            current++;
            if(current>=ships.length){ disruptPhase(); return; }
            $("hose-status").textContent="救熄一處！跟住救"+ships[current].name+"，拖住瞄準火源。";
          }
        }
        if(phase==="hose") raf=requestAnimationFrame(draw);
      }
      draw();
      cv.addEventListener("pointerdown",function(ev){
        holding=true; pointer=canvasPos(cv,ev);
        cv.setPointerCapture(ev.pointerId);
      });
      cv.addEventListener("pointermove",function(ev){ pointer=canvasPos(cv,ev); });
      ["pointerup","pointercancel","pointerleave"].forEach(function(t){
        cv.addEventListener(t,function(){ holding=false; });
      });
      box.scrollIntoView({behavior:"smooth",block:"nearest"});
    }
    function disruptPhase(){
      phase="disrupt"; locks=0;
      $("hands-panel").dataset.phase="disrupt";
      var box=$("rescue-next");
      box.innerHTML='<p class="hands-status" id="disrupt-status">防空干擾：按住追蹤來襲機群，保持鎖定令佢偏離航線（唔計擊落）。要成功 2 次。</p>'+
        '<canvas class="hands-canvas" id="disrupt-cv" width="680" height="380" aria-label="防空干擾畫面：按住追蹤機群"></canvas>';
      var cv=$("disrupt-cv"), c=cv.getContext("2d");
      var pointer=null, holding=false, lock=0, last=Date.now(), seed=Math.random()*10;
      function planePos(t){
        return {x:340+Math.sin(t/1100+seed)*250, y:150+Math.cos(t/800+seed)*80};
      }
      function draw(){
        var now=Date.now(), dt=Math.min(.05,(now-last)/1000); last=now;
        c.fillStyle="#0d2b3d"; c.fillRect(0,0,680,380);
        c.fillStyle="#2e5d4b"; c.beginPath();
        c.moveTo(60,380); c.lineTo(180,270); c.lineTo(420,240); c.lineTo(620,300); c.lineTo(680,380);
        c.closePath(); c.fill();
        c.fillStyle="#eef3f6"; c.font="bold 16px sans-serif"; c.textAlign="center";
        c.fillText("瓦胡島",340,350);
        var p=planePos(now);
        c.font="44px sans-serif"; c.fillText("✈",p.x,p.y);
        c.fillStyle="#ff9a8a"; c.font="bold 15px sans-serif";
        c.fillText("來襲機群",p.x,p.y-42);
        if(pointer){
          c.beginPath(); c.arc(pointer.x,pointer.y,34,0,Math.PI*2);
          c.strokeStyle="#f0c46c"; c.lineWidth=3; c.stroke();
          c.beginPath(); c.arc(pointer.x,pointer.y,34,-Math.PI/2,-Math.PI/2+lock*Math.PI*2);
          c.strokeStyle="#6fc79a"; c.lineWidth=7; c.stroke();
        }
        if(holding&&pointer&&Math.hypot(pointer.x-p.x,pointer.y-p.y)<88){
          lock=clamp(lock+dt/1.1,0,1);
          $("disrupt-status").textContent="鎖定中 "+Math.round(lock*100)+"%——跟住機群唔好放手（已干擾 "+locks+"／2）";
          if(lock>=1){
            locks++; lock=0; seed+=2.7;
            gainXP(12);
            $("hands-panel").dataset.locks=locks;
            addFeed("防空","防空火力干擾來襲機群，佢偏離原定航線，投彈準確度下降。（唔計擊落）","good");
            if(locks>=2){ finishRescue(); return; }
            $("disrupt-status").textContent="干擾成功一次！再追蹤下一隊機群（"+locks+"／2）。";
          }
        }else{
          lock=clamp(lock-dt*.5,0,1);
        }
        if(phase==="disrupt") raf=requestAnimationFrame(draw);
      }
      draw();
      cv.addEventListener("pointerdown",function(ev){
        holding=true; pointer=canvasPos(cv,ev);
        cv.setPointerCapture(ev.pointerId);
      });
      cv.addEventListener("pointermove",function(ev){ pointer=canvasPos(cv,ev); });
      ["pointerup","pointercancel","pointerleave"].forEach(function(t){
        cv.addEventListener(t,function(){ holding=false; });
      });
      box.scrollIntoView({behavior:"smooth",block:"nearest"});
    }
    function finishRescue(){
      phase="done";
      G.hands.rescue=1;
      if(G.washingtonAt===null) sendWashington();
      if(G.localAlertAt===null) sendLocalAlert("全面警報");
      addFeed("救援","三處火勢救熄，防空干擾令來襲機群偏離。救援隊繼續協助傷者——跟住拖救援牌去其他紅色據點。","good");
      addJournal("親手救援：救熄三處火勢，防空干擾兩次。");
      changeTrust("kimmel",8,"金梅爾上將");
      closeHands();
    }
  }

  /* ================= 事件時間表 ================= */
  function attackWave(wave){
    var targets = wave===1 ? ["pearl","hickam","wheeler","ewa","kaneohe"]
                           : ["pearl","hickam","bellows","wheeler"];
    targets.forEach(function(id){
      var b = G.bases[id];
      if(b.status!=="stable"){
        b.status = "attack";
        b.need = Math.max(b.need, wave===1?2:3);
      } else if(wave===2){
        b.status="attack"; b.need=b.arrived+1; G.stabilized=Math.max(0,G.stabilized-1);
      }
      b.alert = 3;
      // 就緒越高，狀態惡化越慢（以防空就緒下降呈現，不計傷亡）
      b.aa = clamp(b.aa - (readiness(b)>=60?8:18), 0, 100);
    });
    if(wave===1){
      var sum=0,n=0;
      ["pearl","hickam","wheeler","ewa","kaneohe","bellows"].forEach(function(id){
        sum+=readiness(G.bases[id]); n++;
      });
      G.readinessAtAttack = sum/n;
    }
    renderAll();
  }
  var RANDOM_EVENTS = [
    {id:"phone", run:function(){
      G.phoneFaultUntil = G.time+18;
      addFeed("突發","電話線路故障：部分據點通訊中斷，警報與電文傳遞變慢（約 18 分鐘）。通訊技能高可減輕影響。","urgent");
      addJournal("電話線路故障，通訊變慢。");
    }},
    {id:"conflict", run:function(){
      addFeed("突發","報告互相矛盾：有單位報告「只是演習」，另一單位報告「真有飛機接近」。你需要靠已核對的情報判斷，不要被單一報告牽着走。","urgent");
      addJournal("收到互相矛盾的報告。");
    }},
    {id:"tired", run:function(){
      G.fatigue=clamp(G.fatigue+10,0,100);
      addFeed("突發","人員疲累：長時間戒備令部分崗位反應變慢。降低部分據點警戒可恢復，但要冒反應變慢的風險。","urgent");
      addJournal("部隊疲勞上升。");
    }},
    {id:"rumor", run:function(){
      addFeed("突發","島上謠言四起，有平民致電查詢。陸軍第472號電文提醒不要驚動平民——發警報的時機與措辭都要拿捏。");
      addJournal("島上出現謠言，平民查詢增加。");
    }}
  ];
  function randomEvent(){
    var pool = RANDOM_EVENTS.filter(function(e){ return !G.randomUsed[e.id]; });
    if(!pool.length) return;
    var e = pool[Math.floor(Math.random()*pool.length)];
    G.randomUsed[e.id]=true; e.run();
  }
  var EVENTS = [
    {t:6*60+3, fn:function(){ addFeed("值班","清晨值班開始。巡邏機已在北岸與東岸外海巡邏，海上巡邏艇在港外航行（地圖上可見）。先點選據點檢查狀態，情報隨時會進來。"); }},
    {t:6*60+12, fn:function(){ DIALOGUES.short(); }},
    {t:6*60+20, fn:function(){ addFeed("巡邏","海上巡邏回報：港外海面平靜，未見艦隊。北方巡邏機亦未有異常報告——但偵察範圍有限，不能保證外海沒有艦隊。"); }},
    {t:6*60+28, fn:randomEvent},
    {t:6*60+37, fn:function(){ addFeed("緊急情報","驅逐艦沃德號報告：港外發現一艘試圖潛入珍珠港的日本袖珍潛艇，正在攻擊。報告正逐級上報，尚未送到司令部——你可以催促核實。","urgent"); }},
    {t:6*60+48, fn:function(){ DIALOGUES.kimmel(); }},
    {t:6*60+55, fn:function(){ addFeed("情報","預定消息：今天有一隊美國 B-17 轟炸機由本土飛抵夏威夷，預計由東方接近。雷達若偵測到東方機群，很可能就是它們——但數量要對得上。"); }},
    {t:7*60+2, fn:function(){ addFeed("雷達","奧帕納雷達站報告：北方約220公里外偵測到大型機群，正向瓦胡島接近，數量遠超以往所見。光點已出現在地圖北方！","urgent"); gainXP(10); }},
    {t:7*60+6, fn:function(){ DIALOGUES.taylor(); }},
    {t:7*60+14, fn:function(){ startWireGame(); }},
    {t:7*60+26, fn:randomEvent},
    {t:7*60+32, fn:function(){ addFeed("情報","沃德號報告終於送到司令部，上級要求確認。歷史上這份報告在層層傳遞中耗費了寶貴時間。","urgent"); }},
    {t:7*60+45, fn:function(){ addFeed("雷達","奧帕納雷達站：北方機群持續接近，距離瓦胡島越來越近。東方亦有較小機群接近（可能是 B-17）。兩個接觸要分開判讀！","urgent"); }},
    {t:7*60+55, fn:function(){
      attackWave(1);
      addFeed("空襲","第一波攻擊開始：珍珠港、希卡姆、惠勒、埃瓦與卡內奧赫遭受攻擊。據點狀態已變紅——立即組織防空與救援，派救援隊到受襲據點。","urgent");
      addJournal("07:55 第一波空襲開始。");
      gainXP(10);
    }},
    {t:7*60+57, fn:function(){ startRescueGame(); }},
    {t:8*60+2, fn:function(){ addFeed("歷史註記","（戰後得知）日軍第一波指揮官淵田美津雄當時向日軍航空母艦發出暗號「虎！虎！虎！」，表示奇襲成功。美軍當時並非靠截獲這句暗號得知空襲，而是靠前線報告。"); }},
    {t:8*60+10, fn:function(){ addFeed("情報","東方接近的 B-17 在空襲中抵達，正設法降落希卡姆一帶。事實證明：北方大型機群從來不是 B-17。","urgent"); failQuest("b17"); }},
    {t:8*60+22, fn:randomEvent},
    {t:8*60+32, fn:function(){ addFeed("戰況","第一波攻擊逐漸撤退。救援與醫療隊正在各據點協助傷者——第二波可能隨時再來，保持防空就位並繼續調度救援。"); failQuest("medical"); }},
    {t:8*60+50, fn:function(){
      attackWave(2);
      addFeed("空襲","第二波攻擊開始：珍珠港、希卡姆、貝洛斯與惠勒再次遭受攻擊。已穩定的據點也可能再次需要救援。","urgent");
      addJournal("08:50 第二波空襲開始。");
    }},
    {t:9*60+5, fn:function(){ addFeed("戰況","攻擊逐漸平息，各據點繼續救援與清點。值班即將結束，準備撰寫值班報告。"); }},
    {t:9*60+10, fn:function(){ endShift(); }}
  ];
  EVENTS.forEach(function(e,i){ e.idx=i; });

  /* ================= 地圖繪製 ================= */
  var canvas = $("map"), ctx = canvas.getContext("2d");
  var W = 760, H = 600;
  var ISLAND = [[.07,.56],[.14,.42],[.28,.30],[.42,.21],[.58,.16],[.72,.20],[.86,.33],
    [.90,.47],[.84,.62],[.74,.79],[.60,.87],[.44,.88],[.28,.85],[.15,.75],[.08,.66]];
  function px(p){ return [p.x!==undefined?p.x*W:p[0]*W, p.y!==undefined?p.y*H:p[1]*H]; }
  function drawPlane(x,y,ang,color,size){
    ctx.save(); ctx.translate(x,y); ctx.rotate(ang);
    ctx.fillStyle=color; ctx.beginPath();
    ctx.moveTo(size,0); ctx.lineTo(-size*.7,size*.55); ctx.lineTo(-size*.35,0);
    ctx.lineTo(-size*.7,-size*.55); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  function contactPos(){
    // 北方機群：07:02 出現，07:55 抵達島上空
    var t = clamp((G.time-(7*60+2))/53,0,1);
    var north = G.time>=7*60+2 ? {x:.56-(t*.08), y:.04+t*.5, t:t} : null;
    // 東方 B-17：06:55 後由東接近，08:10 抵達希卡姆
    var t2 = clamp((G.time-(6*60+55))/75,0,1);
    var east = G.time>=6*60+55 ? {x:.98-t2*.49, y:.58+t2*.13, t:t2} : null;
    return {north:north, east:east};
  }
  function drawMap(now){
    ctx.clearRect(0,0,W,H);
    var sea = ctx.createLinearGradient(0,0,0,H);
    sea.addColorStop(0,"#0e3049"); sea.addColorStop(1,"#0a2438");
    ctx.fillStyle=sea; ctx.fillRect(0,0,W,H);
    ctx.strokeStyle="rgba(125,179,232,.13)"; ctx.lineWidth=1;
    for(var gx=0;gx<=W;gx+=76){ ctx.beginPath();ctx.moveTo(gx,0);ctx.lineTo(gx,H);ctx.stroke(); }
    for(var gy=0;gy<=H;gy+=60){ ctx.beginPath();ctx.moveTo(0,gy);ctx.lineTo(W,gy);ctx.stroke(); }
    ctx.fillStyle="rgba(217,232,242,.75)"; ctx.font="bold 17px sans-serif"; ctx.textAlign="left";
    ctx.fillText("北 ↑",18,30);
    ctx.fillText("太平洋",W-92,H-18);

    // 島嶼
    ctx.beginPath();
    ISLAND.forEach(function(p,i){ var q=px(p); if(i===0)ctx.moveTo(q[0],q[1]); else ctx.lineTo(q[0],q[1]); });
    ctx.closePath();
    ctx.fillStyle="#2e5d4b"; ctx.fill();
    ctx.strokeStyle="#c9bda0"; ctx.lineWidth=3; ctx.stroke();
    // 山脊
    ctx.strokeStyle="rgba(255,255,255,.18)"; ctx.lineWidth=5; ctx.lineCap="round";
    ctx.beginPath(); ctx.moveTo(W*.24,H*.48); ctx.quadraticCurveTo(W*.5,H*.34,W*.78,H*.48); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(W*.3,H*.68); ctx.quadraticCurveTo(W*.52,H*.56,W*.72,H*.7); ctx.stroke();
    // 珍珠港海灣
    ctx.beginPath(); ctx.ellipse(W*.39,H*.66,W*.055,H*.045,-.4,0,Math.PI*2);
    ctx.fillStyle="#0e3049"; ctx.fill();
    ctx.fillStyle="rgba(238,243,246,.9)"; ctx.font="bold 19px sans-serif"; ctx.textAlign="center";
    ctx.fillText("瓦胡島 Oahu",W*.52,H*.55);

    var contacts = contactPos();
    var attack1 = G.time>=7*60+55 && G.time<8*60+35;
    var attack2 = G.time>=8*60+50 && G.time<9*60+8;

    // 攻擊航跡
    if(attack1||attack2){
      ctx.save();
      ctx.setLineDash([10,8]); ctx.lineDashOffset = -(now/40)%18;
      ctx.strokeStyle="rgba(224,106,94,.75)"; ctx.lineWidth=2.5;
      var src = attack1?[.56,.03]:[.72,.05];
      (attack1?["pearl","hickam","wheeler","ewa","kaneohe"]:["pearl","hickam","bellows","wheeler"])
        .forEach(function(id){
          var d=G.bases[id].def;
          ctx.beginPath(); ctx.moveTo(src[0]*W,src[1]*H);
          ctx.quadraticCurveTo(W*.55,H*.3,d.x*W,d.y*H); ctx.stroke();
        });
      ctx.restore();
      ctx.fillStyle="#ff9a8a"; ctx.font="bold 16px sans-serif"; ctx.textAlign="center";
      ctx.fillText(attack1?"第一波攻擊航跡":"第二波攻擊航跡",W*.56,26);
    }

    // 雷達掃描（奧帕納）
    var op = G.bases.opana.def, opx=op.x*W, opy=op.y*H;
    var sweepAng = (now/3600)*Math.PI*2;
    ctx.beginPath(); ctx.moveTo(opx,opy);
    ctx.arc(opx,opy,150,sweepAng,sweepAng+.6); ctx.closePath();
    ctx.fillStyle="rgba(111,199,154,.16)"; ctx.fill();
    ctx.beginPath(); ctx.arc(opx,opy,150,0,Math.PI*2);
    ctx.strokeStyle="rgba(111,199,154,.35)"; ctx.lineWidth=1.5; ctx.stroke();
    ctx.beginPath(); ctx.arc(opx,opy,95,0,Math.PI*2); ctx.stroke();

    // 巡邏機（環境單位，隨遊戲時間移動）
    var gt = G.time;
    var p1a = gt*.35, p1x=W*.5+Math.cos(p1a)*W*.3, p1y=H*.2+Math.sin(p1a)*H*.1;
    drawPlane(p1x,p1y,p1a+Math.PI/2,"#7db3e8",11);
    var p2a = -gt*.28+2, p2x=W*.72+Math.cos(p2a)*W*.16, p2y=H*.55+Math.sin(p2a)*H*.16;
    drawPlane(p2x,p2y,p2a-Math.PI/2,"#7db3e8",11);
    ctx.fillStyle="rgba(125,179,232,.9)"; ctx.font="13px sans-serif"; ctx.textAlign="center";
    ctx.fillText("巡邏機",p1x,p1y-16);
    // 海上巡邏
    var boatX = W*(.3+.25*Math.sin(gt*.06)), boatY=H*.93;
    ctx.fillStyle="#a9bcc9"; ctx.beginPath();
    ctx.moveTo(boatX-16,boatY); ctx.lineTo(boatX+16,boatY); ctx.lineTo(boatX+9,boatY+8);
    ctx.lineTo(boatX-9,boatY+8); ctx.closePath(); ctx.fill();
    ctx.fillText("海上巡邏",boatX,boatY-8);
    // 袖珍潛艇接觸
    if(G.time>=6*60+37 && G.time<8*60){
      ctx.fillStyle="#e0aa4e"; ctx.beginPath();
      ctx.ellipse(W*.39,H*.82,14,5,0,0,Math.PI*2); ctx.fill();
      ctx.fillText("沃德號接觸",W*.39,H*.82-12);
    }
    // 已升空戰機
    for(var fi=0;fi<G.fightersAir;fi++){
      var fa = gt*.5+fi*(Math.PI*2/Math.max(1,G.fightersAir));
      drawPlane(W*.46+Math.cos(fa)*W*.17,H*.52+Math.sin(fa)*H*.2,fa+Math.PI/2,"#6fc79a",10);
    }
    if(G.fightersAir>0){
      ctx.fillStyle="rgba(111,199,154,.95)"; ctx.font="bold 13px sans-serif";
      ctx.fillText("戰機待命 ×"+G.fightersAir,W*.46,H*.3);
    }

    // 不明接觸
    function drawContact(c,color,label,blips){
      if(!c) return;
      var cx=c.x*W, cy=c.y*H;
      for(var i=0;i<blips;i++){
        var a=i*2.39996, r=8+(i%5)*9;
        ctx.beginPath();
        ctx.arc(cx+Math.cos(a)*r*1.4,cy+Math.sin(a)*r*.75,3.6,0,Math.PI*2);
        ctx.fillStyle=color; ctx.fill();
      }
      ctx.beginPath(); ctx.ellipse(cx,cy,58,32,0,0,Math.PI*2);
      ctx.strokeStyle=color; ctx.setLineDash([7,6]); ctx.lineWidth=2; ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle=color; ctx.font="bold 15px sans-serif"; ctx.textAlign="center";
      ctx.fillText(label,cx,Math.max(20,cy-44));
    }
    if(!(attack1||attack2) || G.time<7*60+55){
      drawContact(contacts.north,"#ff9a8a",
        G.checks.north?"北方機群（已確認來襲）":"北方不明機群",18);
    }
    drawContact(contacts.east,"#f0c46c",
      G.checks.b17?"B-17（已核對）":"東方接觸（B-17？）",7);

    // 移動單位（救援／巡邏）
    G.units.forEach(function(u){
      var t = clamp(u.t/u.dur,0,1);
      var x = (u.from.x+(u.to.x-u.from.x)*t)*W;
      var y = (u.from.y+(u.to.y-u.from.y)*t)*H - Math.sin(t*Math.PI)*22;
      ctx.strokeStyle="rgba(255,255,255,.35)"; ctx.setLineDash([4,6]); ctx.lineWidth=1.5;
      ctx.beginPath(); ctx.moveTo(u.from.x*W,u.from.y*H); ctx.lineTo(u.to.x*W,u.to.y*H); ctx.stroke();
      ctx.setLineDash([]);
      if(u.kind==="rescue"){
        ctx.beginPath(); ctx.arc(x,y,11,0,Math.PI*2);
        ctx.fillStyle="#7db3e8"; ctx.fill();
        ctx.strokeStyle="#fff"; ctx.lineWidth=2; ctx.stroke();
        ctx.fillStyle="#0b1e30"; ctx.font="bold 12px sans-serif"; ctx.textAlign="center";
        ctx.fillText("救",x,y+4);
      } else {
        drawPlane(x,y,Math.atan2(u.to.y-u.from.y,u.to.x-u.from.x),"#5fc3cf",12);
      }
      ctx.fillStyle="#eef3f6"; ctx.font="bold 13px sans-serif"; ctx.textAlign="center";
      ctx.fillText(u.label,x,y-17);
    });

    // 據點
    baseList().forEach(function(b){
      var x=b.def.x*W, y=b.def.y*H;
      var color = b.status==="attack"?"#e06a5e":b.status==="stable"?"#6fc79a":
        b.status==="rescue"?"#7db3e8":b.alert>=2?"#f0c46c":"#6fc79a";
      if(b.status==="attack"){
        var pulse = 20+6*Math.sin(now/220);
        ctx.beginPath(); ctx.arc(x,y,pulse,0,Math.PI*2);
        ctx.strokeStyle="rgba(224,106,94,.7)"; ctx.lineWidth=3; ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(x,y,b.def.id===G.selected?15:12,0,Math.PI*2);
      ctx.fillStyle=color; ctx.fill();
      ctx.strokeStyle=b.def.id===G.selected?"#fff":"#0b1e30";
      ctx.lineWidth=b.def.id===G.selected?4:2.5; ctx.stroke();
      ctx.fillStyle="#0b1e30"; ctx.font="bold 12px sans-serif"; ctx.textAlign="center";
      ctx.fillText(String(b.alert),x,y+4);
      ctx.font="bold 15px sans-serif";
      ctx.fillStyle="rgba(11,30,48,.85)";
      var label=b.def.short, tw=ctx.measureText(label).width;
      ctx.fillRect(x-tw/2-6,y+17,tw+12,21);
      ctx.fillStyle="#eef3f6";
      ctx.fillText(label,x,y+33);
      if(b.rescue>0){
        ctx.fillStyle="#7db3e8"; ctx.font="bold 12px sans-serif";
        ctx.fillText("救援 "+b.rescue,x,y-22);
      }
    });
  }
  canvas.addEventListener("click", function(ev){
    if(!G.simActive) return;
    var rect = canvas.getBoundingClientRect();
    var x=(ev.clientX-rect.left)/rect.width, y=(ev.clientY-rect.top)/rect.height;
    var best=null,bestD=1e9;
    baseList().forEach(function(b){
      var dx=b.def.x-x, dy=(b.def.y-y)*1.25, d=dx*dx+dy*dy;
      if(d<bestD){ bestD=d; best=b; }
    });
    if(best && bestD<.02){
      if(armedToken){ executeToken(armedToken,best); disarmToken(); return; }
      G.selected=best.def.id; renderSel(); renderCommands();
    }
  });

  /* ================= 主循環 ================= */
  var lastNow=null, uiTimer=0;
  function loop(now){
    requestAnimationFrame(loop);
    if(!G || !G.simActive) { lastNow=now; return; }
    if(lastNow===null) lastNow=now;
    var dtSec = clamp((now-lastNow)/1000,0,.1);
    lastNow=now;
    if(!G.paused && !G.modalOpen && !G.ended){
      var dtMin = dtSec*2*G.speed; // 1x = 每秒推進2遊戲分鐘
      advance(dtMin);
    }
    drawMap(now);
    uiTimer+=dtSec;
    if(uiTimer>.3){ uiTimer=0; renderMeters(); renderSel(); }
  }
  function advance(dtMin){
    var target = G.time+dtMin;
    // 事件按時間觸發；對話／決策會暫停，餘下時間下幀再推進
    for(var i=0;i<EVENTS.length;i++){
      var e=EVENTS[i];
      if(!G.fired[e.idx] && e.t<=target){
        G.time=Math.max(G.time,e.t);
        G.fired[e.idx]=true;
        e.fn();
        if(G.modalOpen || G.ended) { renderAll(); return; }
      }
    }
    G.time=target;
    // 任務
    var finished=[];
    G.tasks.forEach(function(t){
      t.remain-=dtMin;
      if(t.tick) t.tick(dtMin);
      if(t.remain<=0) finished.push(t);
    });
    G.tasks=G.tasks.filter(function(t){ return t.remain>0; });
    finished.forEach(function(t){ if(t.onDone) t.onDone(); });
    // 移動單位
    var arrived=[];
    G.units.forEach(function(u){
      u.t+=dtMin;
      if(u.t>=u.dur) arrived.push(u);
    });
    G.units=G.units.filter(function(u){ return u.t<u.dur; });
    arrived.forEach(function(u){ if(u.onArrive) u.onArrive(); });
    // 疲勞
    if(avgAlert()>=2 && G.time<7*60+55){
      G.fatigue=clamp(G.fatigue+dtMin*.32*(G.char.skills.lead>=3?.7:1),0,100);
    } else if(avgAlert()<=1){
      G.fatigue=clamp(G.fatigue-dtMin*.25,0,100);
    }
    if(G.fatigue>=60 && !G.fatigueWarned){
      G.fatigueWarned=true;
      addFeed("警告","部隊疲勞已達 "+Math.round(G.fatigue)+"%：命令執行明顯變慢。考慮降低部分據點警戒讓人員輪休。","urgent");
    }
    if(G.time>=7*60+40) failQuest("ward");
    renderMeters();
  }

  /* ================= 速度控制 ================= */
  function setSpeed(s){
    G.speed=s; G.paused=(s===0);
    [["sp-pause",0],["sp-1",1],["sp-2",2],["sp-4",4]].forEach(function(pair){
      $(pair[0]).classList.toggle("on", pair[1]===s);
    });
    $("sp-pause").textContent = G.paused?"▶ 繼續":"⏸ 暫停";
  }
  $("sp-pause").addEventListener("click", function(){ setSpeed(G.paused?1:0); });
  $("sp-1").addEventListener("click", function(){ setSpeed(1); });
  $("sp-2").addEventListener("click", function(){ setSpeed(2); });
  $("sp-4").addEventListener("click", function(){ setSpeed(4); });
  function bindQty(minusId,plusId,valId,key){
    $(minusId).addEventListener("click", function(){
      G[key]=clamp(G[key]-1,1,6); $(valId).textContent=G[key];
    });
    $(plusId).addEventListener("click", function(){
      G[key]=clamp(G[key]+1,1,6); $(valId).textContent=G[key];
    });
  }
  bindQty("qty-fighter-minus","qty-fighter-plus","qty-fighter","qtyFighter");
  bindQty("qty-rescue-minus","qty-rescue-plus","qty-rescue","qtyRescue");

  /* ================= 開始 / 進入模擬 ================= */
  $("btn-start").addEventListener("click", function(){
    var name = $("char-name").value.trim();
    G = freshGame();
    initBases();
    if(name) G.char.name=name;
    G.char.spec=selectedSpec;
    G.char.skills[SPECS[selectedSpec].skill]+=2;
    QUESTS.forEach(function(q){ q.state="active"; });
    $("feed").innerHTML=""; $("journal").innerHTML="";
    renderQuests(); renderChar();
    $("screen-intro").hidden=true;
    $("screen-deploy").hidden=false;
    buildDeploy();
    addJournal(G.char.name+"（"+SPECS[selectedSpec].name+"）開始值班。");
    $("screen-deploy").scrollIntoView({behavior:"smooth",block:"start"});
  });
  $("btn-enter-sim").addEventListener("click", function(){
    var v=G.alloc;
    baseList().forEach(function(b){
      b.aa=clamp(18+v.aa*7+(b.def.id==="opana"?-10:0),5,95);
      b.disperse=b.def.airfield?clamp(12+v.disperse*8-v.sabotage*2,0,95):0;
      if(v.recon>=3 && b.def.id==="opana") b.alert=2;
    });
    G.fatigue=clamp(34-v.rest*9+(G.deployChoice==="B"?8:-4),0,90);
    G.patrolReady=2+(v.recon>=2?1:0)+(v.recon>=4?1:0);
    // 據點 chips
    var chips=$("base-chips"); chips.innerHTML="";
    BASE_DEFS.forEach(function(d){
      var btn=document.createElement("button");
      btn.type="button"; btn.className="base-chip"; btn.setAttribute("data-base",d.id);
      btn.innerHTML="<span class=\"dot\"></span>"+d.name;
      btn.addEventListener("click", function(){
        G.selected=d.id; renderSel(); renderCommands();
      });
      chips.appendChild(btn);
    });
    $("screen-deploy").hidden=true;
    $("screen-sim").hidden=false;
    G.simActive=true; G.time=T0; setSpeed(1);
    addFeed("值班", G.char.name+" 接管清晨值班。時鐘開始推進——情報會不斷進來，點選地圖據點即可下令，可隨時暫停思考。");
    addJournal("06:00 進入清晨即時值班。");
    renderAll();
    $("screen-sim").scrollIntoView({behavior:"smooth",block:"start"});
  });

  /* ================= 結局報告 ================= */
  function endShift(){
    if(G.ended) return;
    G.ended=true; G.simActive=false;
    ["radar","alert","rescue","ward","b17","medical"].forEach(failQuest);
    // 計分（滿分100，不以傷亡／擊落計分）
    var deployScore = Math.round(G.deployPts/12*15);
    var intelScore = (G.checks.north?6:0)+(G.checks.b17?5:0)+(G.checks.ward?4:0);
    var alertScore = G.localAlertAt===null?0:
      G.localAlertAt<=7*60+2?20:G.localAlertAt<=7*60+30?16:
      G.localAlertAt<=7*60+55?12:G.localAlertAt<=8*60+10?7:3;
    var readyScore = G.readinessAtAttack===null?0:Math.round(clamp(G.readinessAtAttack,0,100)/100*20);
    var rescueScore = clamp(G.stabilized*6+Math.min(G.rescueArrivals,6),0,15);
    var commScore = G.washingtonAt===null?0:
      G.washingtonAt<=8*60+10?10:G.washingtonAt<=8*60+50?7:4;
    var decisionScore = (G.deployChoice==="B"?5:2);
    var total = clamp(deployScore+intelScore+alertScore+readyScore+rescueScore+commScore+decisionScore,0,100);
    G.scoreParts={deployScore:deployScore,intelScore:intelScore,alertScore:alertScore,
      readyScore:readyScore,rescueScore:rescueScore,commScore:commScore,decisionScore:decisionScore};

    $("screen-sim").hidden=true;
    $("screen-ending").hidden=false;
    $("final-score").textContent=total;
    var band,note;
    if(total>=75){ band="判斷敏銳的值日參謀";
      note="你在有限情報下核對迅速、警報及時、救援有序，為部隊爭取了寶貴時間。但歷史告訴我們：即使判斷正確，制度、通訊與準備上的缺口，仍可能令悲劇發生。"; }
    else if(total>=50){ band="謹慎而務實的值日參謀";
      note="你的調度有對有錯，正如當時許多真實的決策者。對照下面的時間線想想：哪些訊息當時其實已經存在，只是未被串連起來？"; }
    else { band="被零碎情報困住的值日參謀";
      note="你的反應接近歷史上真實發生的情況——這並不丟人。當時的人同樣面對矛盾的訊息與和平時期的慣性思維。理解他們的處境，正是學習歷史的意義。"; }
    $("final-band").textContent=band;
    $("final-note").textContent=note;
    $("breakdown").innerHTML=[
      ["部署",deployScore+"/15"],["情報核對",intelScore+"/15"],["警報時機",alertScore+"/20"],
      ["07:55 就緒程度",readyScore+"/20"],["救援抵達",rescueScore+"/15"],
      ["通訊報告",commScore+"/10"],["部署最後命令",decisionScore+"/5"]
    ].map(function(p){ return "<div><b>"+p[1]+"</b><span>"+p[0]+"</span></div>"; }).join("");

    function yourAlert(){ return G.localAlertAt!==null?fmt(G.localAlertAt)+" 發出全島警報":"從未發出全島警報"; }
    function yourCheck(k,label){ return G.checks[k]?fmt(G.checkTimes[k])+" 完成"+label:"未完成"+label; }
    var rows=[
      ["11月27日","史塔克致金梅爾「戰爭警告」；陸軍第472號電文致肖特。肖特以防範破壞為主，飛機集中停放。",
        "部署偵察 "+G.alloc.recon+"、防空 "+G.alloc.aa+"、分散 "+G.alloc.disperse+"、防破壞 "+G.alloc.sabotage+"、休息 "+G.alloc.rest+"；最後命令 "+(G.deployChoice||"—")+"。"],
      ["06:37左右","沃德號在港外攻擊日本袖珍潛艇，報告逐級上報，傳遞緩慢。", yourCheck("ward","核實沃德號報告")+"。"],
      ["07:02","奧帕納雷達站偵測到大型機群；泰勒中尉以為是 B-17，回覆不用擔心。",
        yourCheck("north","追蹤北方機群")+"；"+yourCheck("b17","核對 B-17 資料")+"；雷達操作表現 "+Math.round(G.hands.radar*100)+"%，接線警報 "+Math.round(G.hands.wire*100)+"%。"],
      ["07:55左右","第一波約183架飛機突襲；淵田美津雄向日軍航空母艦發出「虎！虎！虎！」。金梅爾發出「珍珠港遭空襲，這不是演習」。",
        yourAlert()+"；07:55 平均就緒約 "+Math.round(G.readinessAtAttack||0)+"%；救援操作表現 "+Math.round(G.hands.rescue*100)+"%"+
        "；華盛頓電文 "+(G.washingtonAt!==null?fmt(G.washingtonAt)+" 發出":"未發出")+"。"],
      ["08:50左右","第二波約170架飛機再次攻擊。兩波共造成2,403人死亡、1,178人受傷。",
        "救援增援共抵達 "+G.rescueArrivals+" 隊，"+G.stabilized+" 個據點穩定下來"+
        (G.firstRescueAt!==null?"，首批增援 "+fmt(G.firstRescueAt)+" 抵達":"")+"。"],
      ["12月8日","羅斯福發表「遺臭萬年的日子」講話，美國向日本宣戰。航空母艦不在港，倖免於難。",
        G.char.name+" 完成值班，升至 Lv."+G.char.level+"（"+rankName()+"）。"]
    ];
    $("compare-body").innerHTML=rows.map(function(r){
      return "<tr><td>"+r[0]+"</td><td>"+r[1]+"</td><td>"+r[2]+"</td></tr>";
    }).join("");

    var c=G.char;
    $("char-report").innerHTML=
      "<p><b>"+c.name+"</b>（"+SPECS[c.spec].name+"）以 "+rankName()+" Lv."+c.level+" 完成值班："+
      "情報 "+c.skills.intel+"、通訊 "+c.skills.comms+"、領導 "+c.skills.lead+"。"+
      "NPC 信任——肖特 "+c.trust.short+"、金梅爾 "+c.trust.kimmel+"、泰勒 "+c.trust.taylor+"、奧帕納操作員 "+c.trust.opana+"。</p>"+
      (G.dialogueNotes.length?"<p>關鍵對話："+G.dialogueNotes.join("；")+"。</p>":"")+
      "<p>任務完成 "+QUESTS.filter(function(q){return q.state==="done";}).length+"／"+QUESTS.length+
      "。角色成長只代表你在模擬中學習調度與判讀，不代表歷史結局可以被改寫。</p>";
    $("journal-report").innerHTML=G.journal.map(function(j){
      return "<li><span class=\"j-time\">"+fmt(j.time)+"</span>"+j.text+"</li>";
    }).join("");
    $("screen-ending").scrollIntoView({behavior:"smooth",block:"start"});
  }
  $("btn-replay").addEventListener("click", function(){ location.reload(); });


  /* ================= Loading / 主畫面 ================= */
  (function(){
    var steps = ["接通奧帕納雷達站…","載入瓦胡島地圖…","核對情報電文…","各據點回報就緒…"];
    var pct = 0, done = false;
    var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    function finish(){
      if(done) return; done = true;
      $("loading").hidden = true;
      $("screen-title").hidden = false;
      window.scrollTo(0,0);
    }
    $("load-skip").addEventListener("click", finish);
    if(reduced){ finish(); return; }
    var timer = setInterval(function(){
      pct = Math.min(100, pct + 7 + Math.random()*9);
      $("load-fill").style.width = pct+"%";
      $("load-pct").textContent = Math.floor(pct)+"%";
      $("load-status").textContent = steps[Math.min(steps.length-1, Math.floor(pct/28))];
      if(pct>=100){ clearInterval(timer); setTimeout(finish, 220); }
    }, 130);
    $("btn-title-start").addEventListener("click", function(){
      if(window.__chapter === "hiro" && window.__startHiroshima){
        $("screen-title").hidden = true;
        window.__startHiroshima();
        return;
      }
      $("screen-title").hidden = true;
      $("board").hidden = false;
      $("screen-intro").hidden = false;
      $("page-footer").hidden = false;
      $("screen-intro").scrollIntoView({behavior:"smooth",block:"start"});
    });
  })();

  // 初始化（未開始前先建立狀態，避免地圖繪製出錯）
  G = freshGame(); initBases(); renderQuests();
  requestAnimationFrame(loop);
})();
