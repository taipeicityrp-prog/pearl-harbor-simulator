/* ===== 延伸章節：廣島，1945年8月6日 ===== */
(function(){
"use strict";
function $(id){return document.getElementById(id);}
function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
function fmt(m){m=Math.floor(m);var h=Math.floor(m/60),mm=m%60;return (h<10?"0":"")+h+":"+(mm<10?"0":"")+mm;}
function esc(s){return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;");}

/* ---------- 主畫面章節選擇 ---------- */
window.__chapter="pearl";
function selectChapter(ch){
  window.__chapter=ch;
  var pearl=ch==="pearl";
  $("chapter-pearl").classList.toggle("sel",pearl);
  $("chapter-hiro").classList.toggle("sel",!pearl);
  $("chapter-pearl").setAttribute("aria-pressed",pearl?"true":"false");
  $("chapter-hiro").setAttribute("aria-pressed",pearl?"false":"true");
  $("chapter-pearl-state").textContent=pearl?"● 已選擇":"○ 點選選擇";
  $("chapter-hiro-state").textContent=pearl?"○ 點選選擇":"● 已選擇";
  $("rules-pearl").hidden=!pearl;
  $("rules-hiro").hidden=pearl;
  $("btn-title-start").textContent=pearl?"開始遊戲":"開始延伸章節";
  $("title-start-note").textContent=pearl
    ?"開始後先建立你的參謀角色，再進入值班。完全自包含、離線可玩。"
    :"延伸反思章節：先選美國機長或日本市民視角。珍珠港主專題與評分對照不受影響。";
}
$("chapter-pearl").addEventListener("click",function(){selectChapter("pearl");});
$("chapter-hiro").addEventListener("click",function(){selectChapter("hiro");});

/* ---------- 狀態 ---------- */
var H=null;
function freshH(){
  return {mode:null,bg:null,time:0,phase:"",quests:[],journal:[],
    speed:1,modal:false,flightActive:false,altFt:8000,fuel:100,
    checks:{},eventsFired:{},crewChat:0,decision:null,consequence:"",
    loc:"home",jpStage:"",helpDone:{},stamina:100,after:false,
    approach3dDone:false,distTarget:null,started:false};
}
function setPhase(t){H.phase=t;$("hiro-phase").textContent=t;}
/* 常駐目標橫額 */
function refreshObjective(){
  var el=$("hiro-objective-text");if(!el||!H)return;
  var text=(!$("hiro-dialogue").hidden)
    ?"目標：聽完撳「收到」，然後親手去做——唔使揀回覆。"
    :(H.objectiveText||"目標：跟住畫面提示推進。");
  if(el.textContent!==text)el.textContent=text;
}
function setObjective(text){if(H)H.objectiveText=text;refreshObjective();}
function setClock(){$("hiro-clock").textContent=fmt(H.time);}
function addJournal(text){
  H.journal.push({time:H.time,text:text});
  var li=document.createElement("li");
  li.innerHTML='<span class="j-time">'+fmt(H.time)+"</span>"+esc(text);
  var list=$("h-journal");list.insertBefore(li,list.firstChild);
  if(window.TabGuide)TabGuide.notify("hiro","journal");
}
function setQuests(list){
  H.quests=list.map(function(q){return {id:q[0],tag:q[1],name:q[2],desc:q[3],state:q[4]||"active"};});
  renderQuests();
}
function questState(id,state){
  H.quests.forEach(function(q){if(q.id===id)q.state=state;});
  renderQuests();
  if(state==="done"&&window.TabGuide)TabGuide.notify("hiro","quest");
}
function renderQuests(){
  $("h-quest-list").innerHTML=H.quests.map(function(q){
    var st=q.state==="done"?"✓ 已完成":(q.state==="failed"?"— 未能完成":"進行中");
    return '<li class="'+(q.state==="done"?"done":"")+(q.tag==="支線"?" side":"")+'">'+
      '<span class="q-tag">'+q.tag+'</span><span class="q-name">'+esc(q.name)+"</span>"+
      '<p class="q-desc">'+esc(q.desc)+'</p><p class="q-state">'+st+"</p></li>";
  }).join("");
}
function showFact(title,body){
  $("h-fact-title").textContent=title;
  $("h-fact-body").textContent=body;
  $("hiro-fact").hidden=false;
}
$("h-fact-close").addEventListener("click",function(){$("hiro-fact").hidden=true;});

/* 對話：NPC 講一句，玩家撳「收到」就去做（唔揀回覆）；投彈決策先保留選擇 */
function showDialogue(cfg){
  var card=$("hiro-dialogue");card.hidden=false;
  $("h-npc-name").textContent=cfg.name;
  $("h-npc-role").textContent=cfg.role||"";
  $("h-npc-line").textContent=cfg.line;
  var box=$("h-dlg-opts");box.innerHTML="";
  var btn=document.createElement("button");
  btn.type="button";btn.className="dlg-opt";btn.id="h-dlg-ack";
  btn.innerHTML="收到，去做 →";
  btn.addEventListener("click",function(){
    var opt=(cfg.options&&cfg.options[0])||{};
    if(opt.journal)addJournal(opt.journal);
    card.hidden=true;refreshObjective();
    if(cfg.onDone)cfg.onDone(opt);
    refreshObjective();
  });
  box.appendChild(btn);
  refreshObjective();
  card.scrollIntoView({behavior:"smooth",block:"nearest"});
}
function showAction(html){
  var el=$("hiro-action");el.innerHTML=html;el.hidden=false;
  el.scrollIntoView({behavior:"smooth",block:"nearest"});
  return el;
}
function hideAction(){$("hiro-action").hidden=true;}

/* ---------- 2D 地圖 ---------- */
var mapCv=$("hiro-map"),mctx=mapCv.getContext("2d");
function drawRouteMap(){
  var W=mapCv.width,Hh=mapCv.height,c=mctx;
  c.fillStyle="#123a52";c.fillRect(0,0,W,Hh);
  c.fillStyle="#2e5d4b";c.strokeStyle="#c9bda0";c.lineWidth=2;
  /* Honshu / Kyushu stylised */
  c.beginPath();c.moveTo(60,300);c.lineTo(180,190);c.lineTo(300,150);c.lineTo(470,90);
  c.lineTo(640,60);c.lineTo(720,110);c.lineTo(560,170);c.lineTo(380,220);c.lineTo(220,290);
  c.lineTo(120,350);c.closePath();c.fill();c.stroke();
  c.beginPath();c.moveTo(70,330);c.lineTo(150,320);c.lineTo(170,410);c.lineTo(110,470);
  c.lineTo(60,420);c.closePath();c.fill();c.stroke();
  /* islands south */
  [[430,430,26],[520,500,20],[610,545,16]].forEach(function(p){
    c.beginPath();c.ellipse(p[0],p[1],p[2],p[2]*0.55,0.4,0,Math.PI*2);c.fill();c.stroke();
  });
  var pts={hiro:[238,238],kokura:[128,352],nagasaki:[92,424],iwo:[520,500],tinian:[640,548]};
  c.setLineDash([8,7]);c.strokeStyle="rgba(240,196,108,.85)";c.lineWidth=2.5;
  c.beginPath();c.moveTo(pts.tinian[0],pts.tinian[1]);c.lineTo(pts.iwo[0],pts.iwo[1]);
  c.lineTo(pts.hiro[0],pts.hiro[1]);c.stroke();c.setLineDash([]);
  function label(p,name,color,dx,dy,align){
    c.fillStyle=color;c.beginPath();c.arc(p[0],p[1],7,0,Math.PI*2);c.fill();
    c.strokeStyle="#0b1e30";c.lineWidth=2;c.stroke();
    c.fillStyle="#fff";c.font="bold 19px sans-serif";c.textAlign=align||"left";
    c.fillText(name,p[0]+(dx===undefined?13:dx),p[1]+(dy===undefined?6:dy));
  }
  label(pts.hiro,"廣島（主要目標）","#e06a5e");
  label(pts.kokura,"小倉（備用）","#f0c46c");
  label(pts.nagasaki,"長崎（備用）","#f0c46c");
  label(pts.iwo,"硫磺島會合","#5fc3cf",-13,-14,"right");
  label(pts.tinian,"提尼安島","#6fc79a",0,30,"center");
  c.fillStyle="rgba(238,243,246,.85)";c.font="bold 17px sans-serif";
  c.fillText("日本本土",430,140);c.fillText("太平洋",600,330);
  /* plane position by time */
  if(H&&H.flightActive||H&&H.time>=105){
    var t=clamp((H.time-105)/(489-105),0,1),x,y;
    if(t<0.5){var u=t/0.5;x=pts.tinian[0]+(pts.iwo[0]-pts.tinian[0])*u;y=pts.tinian[1]+(pts.iwo[1]-pts.tinian[1])*u;}
    else{var u2=(t-0.5)/0.5;x=pts.iwo[0]+(pts.hiro[0]-pts.iwo[0])*u2;y=pts.iwo[1]+(pts.hiro[1]-pts.iwo[1])*u2;}
    c.save();c.translate(x,y);c.rotate(-2.25);
    c.fillStyle="#f2ead6";c.beginPath();
    c.moveTo(0,-17);c.lineTo(5,6);c.lineTo(19,13);c.lineTo(19,17);c.lineTo(4,14);
    c.lineTo(4,20);c.lineTo(-4,20);c.lineTo(-4,14);c.lineTo(-19,17);c.lineTo(-19,13);
    c.lineTo(-5,6);c.closePath();c.fill();c.restore();
    c.fillStyle="#f0c46c";c.font="bold 16px sans-serif";c.textAlign="center";
    c.fillText("艾諾拉・蓋號",x,y-26);
  }
}
var CITY2D={home:[330,430],kamiyacho:[352,368],aioi:[238,268],castle:[300,150],
  river:[150,392],aid:[520,322],station:[640,238],cityhall:[404,416]};
function drawCityMap(){
  var W=mapCv.width,Hh=mapCv.height,c=mctx;
  c.fillStyle=H&&H.after?"#4c4a44":"#5d7355";c.fillRect(0,0,W,Hh);
  /* rivers */
  c.fillStyle="#2f6182";
  c.fillRect(196,0,58,Hh);c.fillRect(448,0,46,Hh);
  c.fillRect(0,548,W,52);
  c.fillStyle="rgba(255,255,255,.9)";c.font="bold 17px sans-serif";c.textAlign="center";
  c.save();c.translate(224,120);c.rotate(Math.PI/2);c.fillText("太田川",0,0);c.restore();
  c.fillText("瀨戶內海方向",W/2,582);
  /* streets */
  c.strokeStyle=H&&H.after?"#3f3d38":"#46505a";c.lineWidth=13;
  [120,330,404,560,660].forEach(function(x){c.beginPath();c.moveTo(x,0);c.lineTo(x,548);c.stroke();});
  [150,238,322,368,430].forEach(function(y){c.beginPath();c.moveTo(0,y);c.lineTo(W,y);c.stroke();});
  /* bridges */
  c.fillStyle="#a7b0b6";c.fillRect(180,258,132,20);c.fillRect(238,196,20,72);
  c.fillRect(430,312,110,18);
  /* castle */
  c.fillStyle=H&&H.after?"#8f8a80":"#efe9da";c.fillRect(272,104,58,44);
  c.fillStyle="#35504a";c.beginPath();c.moveTo(262,104);c.lineTo(301,74);c.lineTo(340,104);c.closePath();c.fill();
  var names={home:"家",kamiyacho:"紙屋町",aioi:"相生橋",castle:"廣島城",
    river:"太田川河邊",aid:"學校救護站",station:"廣島站方向",cityhall:"市政府"};
  Object.keys(CITY2D).forEach(function(id){
    var p=CITY2D[id];
    c.fillStyle=(H&&H.loc===id)?"#f0c46c":"#eef3f6";
    c.beginPath();c.arc(p[0],p[1],H&&H.loc===id?11:8,0,Math.PI*2);c.fill();
    c.strokeStyle="#0b1e30";c.lineWidth=2.5;c.stroke();
    c.fillStyle="#fff";c.font="bold 18px sans-serif";c.textAlign="center";
    c.fillText(names[id],p[0],p[1]-18);
  });
  if(H&&H.after){
    c.fillStyle="rgba(60,60,60,.35)";
    [[300,260,90],[470,200,70],[220,420,80]].forEach(function(p){
      c.beginPath();c.ellipse(p[0],p[1],p[2],p[2]*0.5,0,0,Math.PI*2);c.fill();
    });
  }
}
function drawMap(){
  if(!H)return;
  if(H.mode==="us")drawRouteMap();else if(H.mode==="jp")drawCityMap();
}

/* ---------- 進入 / 離開章節 ---------- */
function hideAllScreens(){
  ["screen-title","board","screen-intro","screen-deploy","screen-sim","screen-ending","screen-hiro"]
    .forEach(function(id){$(id).hidden=true;});
}
window.__startHiroshima=function(){
  H=freshH();H.started=true;
  hideAllScreens();
  $("screen-hiro").hidden=false;
  $("page-footer").hidden=false;
  $("hiro-persp").hidden=false;
  $("hiro-bg").hidden=true;
  $("hiro-main").hidden=true;
  $("hiro-ending").hidden=true;
  closeHiro3D();
  window.scrollTo(0,0);
};
$("hiro-back-title").addEventListener("click",function(){
  if(H)H.flightActive=false;
  closeHiro3D();
  hideAllScreens();
  $("screen-title").hidden=false;
  $("page-footer").hidden=true;
  window.scrollTo(0,0);
});
$("btn-ending-hiro").addEventListener("click",function(){
  selectChapter("hiro");
  window.__startHiroshima();
});
function beginMain(mode){
  H.mode=mode;
  $("hiro-persp").hidden=true;
  $("hiro-ending").hidden=true;
  $("hiro-main").hidden=false;
  $("h-journal").innerHTML="";
  $("hiro-fact").hidden=true;
  $("hiro-dialogue").hidden=true;
  hideAction();
  $("hiro-speed").hidden=mode!=="us";
  $("hiro-3d-toggle").hidden=false;
  $("hiro-3d-toggle").textContent=mode==="us"?"✈ 3D 駕駛":"🚶 3D 步行";
  $("hiro-map-title").textContent=mode==="us"?"航線地圖：提尼安 → 硫磺島 → 廣島":"廣島市地圖";
  $("hiro-map-note").textContent=mode==="us"
    ?"示意圖：按真實相對位置繪製，非比例尺地圖"
    :"示意圖：相生橋、廣島城、太田川、紙屋町按真實相對位置繪製";
  setClock();drawMap();refreshObjective();
  $("hiro-main").scrollIntoView({behavior:"smooth",block:"start"});
}
function whiteFade(cb){
  var el=$("white-fade");el.hidden=false;
  requestAnimationFrame(function(){el.classList.add("on");});
  setTimeout(function(){
    el.classList.remove("on");
    setTimeout(function(){el.hidden=true;if(cb)cb();},650);
  },2900);
}

/* ============================================================
   美國線
============================================================ */
var BRIEFING=[
 {name:"威廉・帕森斯上校",role:"武器官（Weapons Officer）",
  line:"機長，武器會在飛行途中才完成最後組裝，以減低起飛意外時的風險。我的工作是確保它在抵達目標前準備好——你的工作是把我們帶到那裡，再帶回來。",
  options:[
   {t:"「明白。任何異常，立即報告，不要自行處置。」",sub:"強調程序與通報",
    reply:"帕森斯點頭：「是，機長。組裝完成後我會親自向你報告。」",
    journal:"簡報：武器官帕森斯說明武器將於飛行途中完成組裝。"},
   {t:"「這件武器……真的只有一枚？」",sub:"問清楚任務的份量",
    reply:"帕森斯沉默片刻：「至少今次任務，只有一枚。上面說，它抵得上兩萬噸炸藥。」——這個數字，當時連機組也未必完全理解。",
    journal:"簡報：你向帕森斯確認武器數量；他提及威力估計。"}],
  fact:["史實：武器官帕森斯","海軍上校威廉・帕森斯是「小男孩」的武器官，飛行途中在彈艙內完成最後組裝，目的是避免起飛墜毀時引發核爆。"]},
 {name:"羅伯特・路易斯上尉",role:"副機長（Co-pilot）",
  line:"機長，機組都到齊了。說實話，大家只知道這是一件「特殊武器」，沒人告訴我們它到底是甚麼。你知道多少？",
  options:[
   {t:"「我知道的也不多。專注飛行，到了自然明白。」",sub:"維持保密，也安撫機組",
    reply:"路易斯苦笑：「好吧。反正這架飛機以你母親的名字命名，總不會太差。」——「艾諾拉・蓋」正是蒂貝茨母親的名字。",
    journal:"簡報：副機長路易斯詢問武器詳情，你以保密回應。"},
   {t:"「它可能一舉結束戰爭。也可能……我們要背負很久。」",sub:"坦白說出你的感受",
    reply:"路易斯收起笑容：「那就更要把飛機開好，機長。」駕駛艙安靜下來。",
    journal:"簡報：你向路易斯坦言這次任務的份量。"}],
  fact:["史實：艾諾拉・蓋號","B-29 編號 44-86292 以機長保羅・蒂貝茨母親 Enola Gay 的名字命名。機組共 12 人，多數人事前並不知道武器的真正性質。"]},
 {name:"托馬斯・費雷比少校",role:"投彈手（Bombardier）",
  line:"瞄準點已確認：相生橋，T 字形橋樑，在空中很容易辨認。進入投彈航線後，我需要飛機保持平穩——其餘交給我。",
  options:[
   {t:"「我會給你一條平穩的航線。投彈後立即急轉脫離。」",sub:"確認投彈與脫離程序",
    reply:"費雷比：「明白。投彈後 155 度急轉，全速離開。」這是預先演練過的脫離動作，為的是避開衝擊波。",
    journal:"簡報：與投彈手費雷比確認瞄準點（相生橋）與脫離程序。"},
   {t:"「橋下……是市中心。」",sub:"說出你心裡那句話",
    reply:"費雷比看著地圖，停頓了一下：「……是的，機長。命令如此。」兩人都沒有再說話。",
    journal:"簡報：你指出相生橋位於市中心，費雷比以命令回應。"}],
  fact:["史實：瞄準點相生橋","相生橋的 T 字形橋面在空中清晰可辨，被選為瞄準點；它位於廣島市中心，附近是人口稠密的商業與住宅區。"]},
 {name:"西奧多・范柯克上尉",role:"領航員（Navigator）",
  line:"航線：提尼安起飛，硫磺島上空與護航機「偉大藝術家號」和「必要之惡號」會合，再北上廣島。備用目標依次是小倉、長崎。天氣偵察機已先行出發。",
  options:[
   {t:"「好。油量要留足夠餘裕，備用機場也要核對。」",sub:"重視航程安全",
    reply:"范柯克：「已計算在內。硫磺島是回程的備降點。」",
    journal:"簡報：領航員范柯克報告航線、會合點與備用目標。"},
   {t:"「如果廣島被雲遮住呢？」",sub:"預先想好備案",
    reply:"范柯克：「命令要求目視投彈。看不見，就轉往小倉，再不行是長崎——三個城市的天氣報告會決定。」",
    journal:"簡報：你詢問天氣備案，范柯克說明目視投彈要求。"}],
  fact:["史實：命令的來源","投彈命令並非機長自作主張：總統杜魯門授權使用原子彈，命令經陸軍部與戰略空軍司令部下達至第509混合大隊。蒂貝茨是執行者——這正是本章要思考的權力關係。"]}
];
var briefingIdx=0;
function startUS(){
  H=freshH();beginMain("us");
  H.time=60; /* 01:00 簡報 */
  setPhase("美國視角 · 提尼安島出發前簡報");
  setClock();
  $("h-quest-sub").textContent="命令來自上級，你負責執行";
  setQuests([
    ["brief","主線","出發前簡報","與帕森斯、路易斯、費雷比、范柯克逐一確認"],
    ["preflight","主線","起飛前檢查","航線、油量、天氣偵察安排"],
    ["flight","主線","飛往廣島","提尼安 → 硫磺島會合 → 廣島"],
    ["weather","主線","判讀天氣報告","廣島／小倉／長崎"],
    ["decision","主線","決策點","執行、中止，還是拒絕命令？"]
  ]);
  $("hiro-locs").innerHTML="";
  updateUSMeters();
  addJournal("提尼安島，凌晨。你是保羅・蒂貝茨上校，B-29「艾諾拉・蓋號」機長。");
  showFact("史實：1945年8月6日","美軍在提尼安島集結第509混合大隊。目標名單依次為廣島、小倉、長崎，均為當時尚未遭大規模轟炸的城市；命令要求目視投彈。");
  setObjective("目標：出發前簡報——聽完每位機組撳「收到」，跟住親手撥開關檢查。");
  briefingIdx=0;nextBriefing();
}
function nextBriefing(){
  if(briefingIdx>=BRIEFING.length){
    questState("brief","done");
    preflight();
    return;
  }
  var cfg=BRIEFING[briefingIdx];
  setObjective("目標：出發前簡報（"+(briefingIdx+1)+"/"+BRIEFING.length+"）——聽"+cfg.name+"講完撳「收到」。");
  showDialogue({name:cfg.name,role:cfg.role,line:cfg.line,options:cfg.options,
    nextLabel:briefingIdx===BRIEFING.length-1?"完成簡報":"下一位機組",
    onDone:function(){
      showFact(cfg.fact[0],cfg.fact[1]);
      briefingIdx++;nextBriefing();
    }});
}
function preflight(){
  setPhase("美國視角 · 起飛前檢查");
  setObjective("目標：親手撥開關檢查——跟住亮起嗰盞燈，逐個撳開六個開關，撳錯會提示。");
  var steps=[
    ["route","1. 核對航線","提尼安 → 硫磺島會合 → 廣島"],
    ["rendezvous","2. 確認會合點","「偉大藝術家號」「必要之惡號」硫磺島上空"],
    ["fuel","3. 檢查油量","長途飛行油量充足"],
    ["alternate","4. 確認備降機場","硫磺島為回程備降點"],
    ["wx","5. 天氣偵察安排","偵察機先行報告廣島／小倉／長崎"],
    ["comms","6. 通訊檢查","機內通話與編隊頻道正常"]
  ];
  var idx=0;
  var el=showAction(
    "<h3>起飛前檢查：親手撥開關</h3><p>凌晨跑道燈一排排亮著。跟次序逐個撳開下面六個開關（亮燈嗰個先撳），全部亮起先可以起飛。</p>"+
    '<div class="switch-grid" id="switch-grid">'+
    steps.map(function(st,i){
      return '<button type="button" class="switch-btn'+(i===0?" next":"")+'" data-switch="'+st[0]+'"><span class="lamp"></span><span><b>'+st[1]+'</b><br><small>'+st[2]+'</small></span></button>';
    }).join("")+"</div>"+
    '<p class="hands-status" id="switch-status">撳第 1 個開關：核對航線</p>'+
    '<div class="btn-row"><button type="button" class="btn" id="us-takeoff" disabled>起飛 → 開始即時飛行</button></div>');
  el.querySelectorAll("[data-switch]").forEach(function(btn,i){
    btn.addEventListener("click",function(){
      if(i<idx)return;
      if(i!==idx){
        btn.classList.add("wrong");
        setTimeout(function(){btn.classList.remove("wrong");},400);
        $("switch-status").textContent="次序唔啱——先撳亮燈嗰個：「"+steps[idx][1]+"」。";
        return;
      }
      H.checks[steps[i][0]]=true;
      btn.classList.remove("next");btn.classList.add("on");
      idx++;
      addJournal("起飛前檢查："+steps[i][1]+" 完成。");
      if(idx<steps.length){
        el.querySelectorAll("[data-switch]")[idx].classList.add("next");
        $("switch-status").textContent="✓ 好，跟住撳：「"+steps[idx][1]+"」（"+idx+"／6）";
      }else{
        $("switch-status").textContent="✓ 六個開關全部亮起，檢查完成——可以起飛。";
        $("us-takeoff").disabled=false;
        setObjective("目標：檢查完成——撳「起飛」開始即時飛行。");
      }
    });
  });
  $("us-takeoff").addEventListener("click",takeoff);
}
function updateUSMeters(){
  $("hiro-meters").innerHTML=
    "<span>高度 <b>"+H.altFt.toLocaleString()+" 呎</b></span>"+
    "<span>油量 <b>"+Math.round(H.fuel)+"%</b></span>"+
    "<span>位置 <b>"+(H.time<295?"提尼安 → 硫磺島":H.time<450?"硫磺島 → 日本本土":"接近廣島")+"</b></span>"+
    (H.distTarget!==null?"<span>距決策點 <b>約 "+(Math.max(0,H.distTarget)*0.05).toFixed(1)+" 公里</b></span>":"");
}
function flightPanel(){
  setObjective("目標：飛往廣島途中——可調整高度、檢查油量或與機組交談；事件會自動出現，接近廣島時進入 3D 駕駛。");
  var el=showAction(
    "<h3>飛行管理</h3><p>時鐘推進中（可暫停／加速）。你可調整高度、檢查油量，或與機組交談。接近廣島時會進入 3D 駕駛。</p>"+
    '<div class="cmd-grid">'+
    '<button type="button" class="cmd" id="us-climb">爬升 1,000 呎<span class="c-sub">較耗油，較安全</span></button>'+
    '<button type="button" class="cmd" id="us-descend">下降 1,000 呎<span class="c-sub">省油，但更接近防空火力</span></button>'+
    '<button type="button" class="cmd" id="us-fuel">檢查油量<span class="c-sub">確認回程與備降餘裕</span></button>'+
    '<button type="button" class="cmd" id="us-chat">與機組交談<span class="c-sub">聽聽他們在想甚麼</span></button>'+
    "</div>");
  $("us-climb").addEventListener("click",function(){
    H.altFt=clamp(H.altFt+1000,6000,34000);H.fuel=clamp(H.fuel-0.8,0,100);
    addJournal("爬升至 "+H.altFt.toLocaleString()+" 呎。");updateUSMeters();
  });
  $("us-descend").addEventListener("click",function(){
    H.altFt=clamp(H.altFt-1000,6000,34000);
    addJournal("下降至 "+H.altFt.toLocaleString()+" 呎。");updateUSMeters();
  });
  $("us-fuel").addEventListener("click",function(){
    addJournal("檢查油量："+Math.round(H.fuel)+"%，足以返航或備降硫磺島。");
    showFact("油量管理","B-29 長途飛行需精確計算油量。艾諾拉・蓋號攜帶的燃油足以飛抵日本並返回提尼安，或在硫磺島備降；油量並非當日任務的限制因素。");
  });
  $("us-chat").addEventListener("click",crewChat);
}
var CREW_CHAT=[
 {name:"羅伯特・路易斯上尉",role:"副機長",line:"機長，你看下面——海面平靜得像甚麼事都不會發生。"},
 {name:"西奧多・范柯克上尉",role:"領航員",line:"航向正確，風速與預報接近。照這個速度，我們會準時抵達。"},
 {name:"托馬斯・費雷比少校",role:"投彈手",line:"瞄準鏡已校準。說真的，我希望今天天氣好——我不想再飛一趟。"},
 {name:"威廉・帕森斯上校",role:"武器官",line:"一切正常，機長。剩下的，就是你的決定了。"}
];
function crewChat(){
  var c=CREW_CHAT[H.crewChat%CREW_CHAT.length];H.crewChat++;
  H.modal=true;
  showDialogue({name:c.name,role:c.role,line:c.line,
    options:[{t:"「收到。保持警戒。」",reply:c.name.split("・")[1]||"對方點點頭，回到崗位。",
      journal:"飛行途中與"+c.name+"交談。"}],
    nextLabel:"回到飛行",
    onDone:function(){H.modal=false;}});
}
function takeoff(){
  questState("preflight","done");
  H.time=105;H.flightActive=true;H.speed=1;setSpeedUI(1);
  setPhase("美國視角 · 即時飛行（日本時間）");
  setClock();drawMap();updateUSMeters();flightPanel();
  addJournal("02:45（提尼安時間）起飛。跑道盡頭是黑暗的太平洋。");
  showFact("史實：起飛","艾諾拉・蓋號於提尼安時間 02:45 起飛（日本時間 01:45），同行有「偉大藝術家號」（測量儀器）與「必要之惡號」（攝影）。");
}
function setSpeedUI(s){
  [["h-sp-pause",0],["h-sp-1",1],["h-sp-2",2],["h-sp-4",4]].forEach(function(p){
    $(p[0]).classList.toggle("on",p[1]===s);
  });
  $("h-sp-pause").textContent=s===0?"▶ 繼續":"⏸ 暫停";
}
[["h-sp-pause",0],["h-sp-1",1],["h-sp-2",2],["h-sp-4",4]].forEach(function(p){
  $(p[0]).addEventListener("click",function(){
    if(!H)return;
    H.speed=(p[1]===0&&H.speed===0)?1:p[1];
    setSpeedUI(H.speed);
  });
});
var US_EVENTS=[
 {at:130,id:"parsons",fn:function(){
   H.modal=true;
   showDialogue({name:"威廉・帕森斯上校",role:"武器官",
     line:"機長，報告：武器已完成最後組裝。從現在起，這架飛機載著人類史上威力最大的武器。",
     options:[
      {t:"「收到。各位，保持冷靜，按計劃飛行。」",reply:"機內通話安靜了幾秒。沒有人歡呼。",
       journal:"帕森斯報告武器組裝完成。"},
      {t:"（沉默片刻）「……明白。繼續航程。」",reply:"你望向窗外漆黑的海面。命令、職責、後果——都在這架飛機上。",
       journal:"帕森斯報告武器組裝完成，你沉默片刻後下令繼續。"}],
     nextLabel:"繼續飛行",onDone:function(){H.modal=false;}});
 }},
 {at:295,id:"iwo",fn:function(){
   H.modal=true;questState("flight","active");
   showDialogue({name:"西奧多・范柯克上尉",role:"領航員",
     line:"硫磺島在下方，「偉大藝術家號」與「必要之惡號」已會合。編隊北上，目標廣島。機長，要爬升到巡航高度嗎？",
     options:[
      {t:"「爬升至 26,000 呎，編隊保持距離。」",reply:"三架 B-29 在晨光中爬升。硫磺島的跑道在下方縮小——那是回程的備降點。",
       journal:"硫磺島上空會合，爬升至 26,000 呎北上。"},
      {t:"「維持高度，節省燃油。」",reply:"范柯克：「明白。」編隊以較低高度北上，你把油量餘裕留給回程。",
       journal:"硫磺島上空會合，維持高度以節省燃油。"}],
     nextLabel:"繼續飛行",
     onDone:function(opt){if(opt.t.indexOf("爬升")>=0)H.altFt=26000;H.modal=false;updateUSMeters();}});
   showFact("史實：硫磺島會合","三架 B-29 於硫磺島上空會合後北上。硫磺島於 1945 年 3 月被美軍攻佔，成為轟炸日本本土的備降機場。");
 }},
 {at:390,id:"weather",fn:weatherEvent},
 {at:450,id:"climb",fn:climbEvent},
 {at:489,id:"approach",fn:approachEvent}
];
function weatherEvent(){
  H.modal=true;
  setObjective("目標：拖天氣報告卡去目標城市格——按命令優先次序同目視要求判讀。");
  var el=showAction(
    "<h3>天氣偵察報告判讀：拖卡去目標格</h3>"+
    "<p>偵察機先行飛抵三個目標城市。命令要求<b>目視投彈</b>，優先次序：廣島 → 小倉 → 長崎。拖啱嘅報告卡去下面目標格（或點卡再點格）。</p>"+
    '<div class="hands-targets" id="wx-cards">'+
    '<div class="hands-card" data-wx="hiro" role="button" tabindex="0">🃏 廣島報告：晴朗，雲量少，地面清晰可見</div>'+
    '<div class="hands-card" data-wx="kokura" role="button" tabindex="0">🃏 小倉報告：雲層較多，目視不穩定</div>'+
    '<div class="hands-card" data-wx="nagasaki" role="button" tabindex="0">🃏 長崎報告：有雲，目視受限</div>'+
    "</div>"+
    '<div class="hands-slot" id="wx-slot">拖目標城市報告卡嚟呢度</div>'+
    '<p class="hands-status" id="wx-status"></p>');
  var slot=$("wx-slot"), armed=null;
  function judge(v){
    if(v==="hiro"){
      slot.classList.add("filled");
      slot.textContent="✓ 廣島晴朗，符合目視要求——按命令前往主要目標：廣島。";
      addJournal("親手判讀天氣報告：拖廣島報告卡確認，前往主要目標。");
      questState("weather","done");
      setTimeout(function(){
        H.modal=false;flightPanel();
        showFact("史實：廣島的清晨","天氣偵察機報告廣島晴朗。廣島市當日曾發出防空警報，但因只見少數飛機，警報於 07:31 解除，許多市民回到日常活動。");
      },900);
    }else{
      $("wx-status").textContent="唔啱："+(v==="kokura"?"小倉雲層較多，目視不穩定，而且係備用目標。":"長崎有雲，而且係第三優先。")+"命令要求先睇主要目標天氣——拖廣島張卡試吓。";
      slot.classList.remove("filled");
    }
  }
  el.querySelectorAll("[data-wx]").forEach(function(card){
    var drag=null;
    card.addEventListener("pointerdown",function(ev){
      drag={x:ev.clientX,y:ev.clientY,moved:false,ghost:null};
      card.setPointerCapture(ev.pointerId);
    });
    card.addEventListener("pointermove",function(ev){
      if(!drag)return;
      if(Math.abs(ev.clientX-drag.x)+Math.abs(ev.clientY-drag.y)>14)drag.moved=true;
      if(drag.moved){
        if(!drag.ghost){
          drag.ghost=document.createElement("div");drag.ghost.className="drag-ghost";
          drag.ghost.textContent="🃏 天氣報告卡";document.body.appendChild(drag.ghost);
        }
        drag.ghost.style.left=ev.clientX+"px";drag.ghost.style.top=ev.clientY+"px";
      }
    });
    card.addEventListener("pointerup",function(ev){
      if(!drag)return;
      var wasDrag=drag.moved;
      if(drag.ghost)drag.ghost.remove();
      drag=null;
      if(wasDrag){
        var r=slot.getBoundingClientRect();
        if(ev.clientX>=r.left&&ev.clientX<=r.right&&ev.clientY>=r.top&&ev.clientY<=r.bottom)
          judge(card.getAttribute("data-wx"));
        else $("wx-status").textContent="拖到下面目標格先放手。";
      }else{
        el.querySelectorAll("[data-wx]").forEach(function(c){c.classList.remove("armed");});
        armed=card.getAttribute("data-wx");
        card.classList.add("armed");
        $("wx-status").textContent="已揀報告卡，而家點下面目標格。";
      }
    });
  });
  slot.addEventListener("click",function(){ if(armed)judge(armed); });
}
function climbEvent(){
  H.modal=true;
  setObjective("目標：調整高度至 29,000–32,000 呎並確認油量，然後進入投彈航線。");
  function render(){
    var el=showAction(
      "<h3>接近目標：高度與油量管理</h3>"+
      "<p>投彈高度約 <b>31,000 呎</b>。太低會更接近防空火力與衝擊波，太高則瞄準更困難。調整高度至 <b>29,000–32,000 呎</b>，並確認油量。</p>"+
      "<p>目前高度：<b>"+H.altFt.toLocaleString()+" 呎</b>　油量：<b>"+Math.round(H.fuel)+"%</b></p>"+
      '<div class="cmd-grid">'+
      '<button type="button" class="cmd" id="cl-up">爬升 1,000 呎</button>'+
      '<button type="button" class="cmd" id="cl-down">下降 1,000 呎</button>'+
      '<button type="button" class="cmd" id="cl-fuel">確認油量與備降</button>'+
      '<button type="button" class="cmd" id="cl-ok" '+(H.altFt>=29000&&H.altFt<=32000?"":"disabled")+'>高度就緒，進入投彈航線</button>'+
      "</div>");
    $("cl-up").addEventListener("click",function(){H.altFt=clamp(H.altFt+1000,6000,34000);H.fuel=clamp(H.fuel-0.8,0,100);updateUSMeters();render();});
    $("cl-down").addEventListener("click",function(){H.altFt=clamp(H.altFt-1000,6000,34000);updateUSMeters();render();});
    $("cl-fuel").addEventListener("click",function(){
      addJournal("確認油量 "+Math.round(H.fuel)+"%，回程與硫磺島備降均有餘裕。");
      showFact("油量確認","油量足以返航。換言之，「機械／油量理由」中止任務，在事實上並不成立——這一點在決策時很重要。");
    });
    var ok=$("cl-ok");
    if(ok)ok.addEventListener("click",function(){
      addJournal("調整至投彈高度 "+H.altFt.toLocaleString()+" 呎，進入投彈航線。");
      H.modal=false;flightPanel();
    });
  }
  render();
}
function approachEvent(){
  H.modal=true;H.flightActive=false;H.approachPending=true;hideAction();
  setObjective("目標：進入 3D 駕駛飛向相生橋決策點（可跳過飛行，直接去抉擇，不扣分）。");
  setPhase("美國視角 · 接近廣島");
  showDialogue({name:"托馬斯・費雷比少校",role:"投彈手",
    line:"機長，廣島在前方。相生橋清晰可見，城市在晨光下很平靜。進入投彈航線後，決定就在你手上——執行、中止，還是拒絕？",
    options:[{t:"「接管飛機。進入 3D 駕駛，飛向決策點。」",
      sub:"親自操控 B-29 接近廣島（搖桿／WASD＋油門）",
      reply:"你握緊操縱桿。下方是河流、海岸與城市——不是地圖上的標記，而是真實的人住的地方。",
      journal:"接近廣島，進入 3D 駕駛飛向決策點。"}],
    nextLabel:"睇飛行簡報",
    onDone:function(){showUSBrief();}});
}
function decisionPanel(){
  H.modal=true;H.approachPending=false;
  setObjective("目標：決策點——執行命令、以理由中止，還是拒絕？揀一個，後果會即時呈現。");
  questState("flight","done");
  setPhase("美國視角 · 決策點");
  var el=showAction(
    "<h3>決策點：命令來到你手上</h3>"+
    "<p>先看清權力關係：<b>投彈命令來自上級，經總統授權</b>；你是執行任務的機長，不是決策者。但在這一刻，飛機在你手上——你仍然有選擇，而每個選擇都有後果。</p>"+
    "<p>下方是廣島市中心：相生橋、紙屋町、學校、民居。清晨八時許，許多人正在上班、上學的路上。</p>"+
    '<div class="decision-opts">'+
    '<button type="button" class="decision-opt" data-dec="execute"><b>執行命令：投下「小男孩」</b><span>按計劃投彈，隨即急轉脫離。這是真實歷史中蒂貝茨的選擇。</span></button>'+
    '<button type="button" class="decision-opt" data-dec="abort"><b>以天氣／機械理由中止任務</b><span>報告無法投彈，帶彈返航或轉往備用目標。但天氣晴朗、油量充足，理由並不成立。</span></button>'+
    '<button type="button" class="decision-opt" data-dec="refuse"><b>拒絕命令</b><span>明言不執行投彈。後果可能是被解除職務、軍法審判——而任務可能由其他機組執行。</span></button>'+
    "</div>");
  el.scrollIntoView({behavior:"smooth",block:"start"});
  el.querySelectorAll("[data-dec]").forEach(function(btn){
    btn.addEventListener("click",function(){chooseDecision(btn.getAttribute("data-dec"));});
  });
}
function chooseDecision(dec){
  H.decision=dec;questState("decision","done");
  setObjective("目標：閱讀你的選擇帶來的後果，然後前往結局反思。");
  if(dec==="execute"){
    H.time=495;setClock();
    addJournal("08:15，你執行命令。費雷比投下「小男孩」，飛機立即急轉脫離。");
    H.consequence=
      "<p><b>你的選擇：執行命令。</b>08:15（日本時間），「小男孩」離開彈艙；約 43 秒後，在廣島市上空約 600 米爆炸，威力約 15 千噸。這與真實歷史相同。</p>"+
      "<p>蒂貝茨後來多次表示，他執行的是命令，並相信這結束了戰爭；也有機組員終身受這一天困擾。執行命令，不等於沒有道德重量——這正是歷史爭議的一部分。</p>";
    hideAction();
    whiteFade(function(){showEnding("us");});
  }else if(dec==="abort"){
    addJournal("你以天氣／機械理由中止任務，帶彈離開廣島上空。");
    H.consequence=
      "<p><b>你的選擇：以天氣／機械理由中止（假設情境）。</b>但天氣報告寫明廣島晴朗，油量與機械狀態亦無異常——返航後，你很可能面對調查；若理由被認定不成立，可被控違抗命令，面臨軍法處分。</p>"+
      "<p>更重要的是：<b>歷史不會因此簡單改變。</b>武器、命令與目標名單仍然存在，任務很可能由其他機組在另一日執行；戰爭、封鎖與常規轟炸亦會繼續。一個人的中止，改變的是自己的命運，未必改變城市的命運——這正是「個人責任」最沉重的地方。</p>";
    showAction("<h3>中止之後</h3>"+H.consequence+
      '<div class="btn-row"><button type="button" class="btn" id="dec-continue">前往結局反思</button></div>');
    $("dec-continue").addEventListener("click",function(){showEnding("us");});
  }else{
    addJournal("你拒絕執行投彈命令。");
    H.consequence=
      "<p><b>你的選擇：拒絕命令（假設情境）。</b>在戰時軍隊中，拒絕上級合法命令可被解除職務並送交軍法審判，刑罰嚴重。你可能保住了自己的良心，卻要付上前途甚至自由的代價。</p>"+
      "<p>而任務本身：命令來自總統授權與上級指揮鏈，<b>很可能改由其他機組執行</b>，目標名單上還有小倉與長崎。拒絕是否「阻止了悲劇」，史學上無法簡單回答——它提出的是另一個問題：當命令與良心衝突時，個人應該怎樣做？</p>";
    showAction("<h3>拒絕之後</h3>"+H.consequence+
      '<div class="btn-row"><button type="button" class="btn" id="dec-continue">前往結局反思</button></div>');
    $("dec-continue").addEventListener("click",function(){showEnding("us");});
  }
}
/* 飛行時鐘 */
setInterval(function(){
  if(!H||H.mode!=="us"||!H.flightActive||H.modal||H.speed===0)return;
  H.time+=0.55*H.speed;
  H.fuel=clamp(100-(H.time-105)/(495-105)*46,0,100);
  setClock();drawMap();updateUSMeters();
  for(var i=0;i<US_EVENTS.length;i++){
    var ev=US_EVENTS[i];
    if(H.time>=ev.at&&!H.eventsFired[ev.id]){
      H.eventsFired[ev.id]=true;ev.fn();break;
    }
  }
},100);

/* ============================================================
   日本線
============================================================ */
var BG_INFO={
  tram:{name:"電車司機",workLoc:"kamiyacho",workName:"到紙屋町交班開車",
    workLine:"交班的同事把電車鑰匙交給你：「警報解除了，乘客都回來了。今天也拜託你了。」車廂裡有學生、主婦、上班的人——平凡的星期一清晨。"},
  city:{name:"市政府職員",workLoc:"cityhall",workName:"到市政府辦公",
    workLine:"辦公室裡堆著疏散與配給的文書。同事說：「警報解除就好，工作還是要做。」窗外是市中心的街道，人來人往。"},
  medic:{name:"醫護人員",workLoc:"aid",workName:"到學校救護站值班",
    workLine:"救護站設在學校裡，藥品和繃帶都有限。同事說：「希望今天用不上這些。」操場上，學生正在集合。"}
};
var LOC_NAMES={home:"家（紙屋町附近）",kamiyacho:"紙屋町電車站",aioi:"相生橋",
  castle:"廣島城",river:"太田川河邊",aid:"學校救護站",station:"廣島站方向",cityhall:"市政府"};
function startJP(bg){
  H=freshH();H.bg=bg;beginMain("jp");
  H.time=405;H.loc="home";H.jpStage="family";
  setPhase("日本視角 · "+BG_INFO[bg].name+"的清晨");
  setClock();updateJPMeters();buildLocButtons();drawMap();
  $("h-quest-sub").textContent="生存與互助，不是戰鬥";
  setQuests([
    ["morning","主線","清晨日常","與家人道別、聽警報、"+BG_INFO[bg].workName],
    ["family","主線","尋找家人","閃光之後，回家確認家人安危"],
    ["water","主線","取水","到太田川河邊取水，給自己和傷者"],
    ["aidq","主線","到救護站幫忙","在學校救護站協助照顧傷者"],
    ["evac","主線","疏散互助","帶鄰居到廣島城空地集合點"]
  ]);
  setObjective("目標：清晨日常——先與家人道別，聽防空警報，然後"+BG_INFO[bg].workName+"。");
  addJournal("清晨 06:45，廣島。你是"+BG_INFO[bg].name+"，準備開始一天的工作。");
  showFact("史實：1945年8月的廣島","廣島是日本重要的軍事與工業城市，人口約 35 萬。1945 年夏，許多日本城市已遭轟炸，廣島卻相對完整——市民並不知道自己已被列為原子彈目標。");
  jpFamilyDialogue();
}
function updateJPMeters(){
  $("hiro-meters").innerHTML=
    "<span>身分 <b>"+(H.bg?BG_INFO[H.bg].name:"市民")+"</b></span>"+
    "<span>位置 <b>"+LOC_NAMES[H.loc]+"</b></span>"+
    "<span>體力 <b>"+Math.round(H.stamina)+"%</b></span>"+
    "<span>"+(H.after?"<b>閃光之後：互助求生</b>":"清晨日常")+"</span>";
}
function buildLocButtons(){
  var box=$("hiro-locs");box.innerHTML="";
  Object.keys(LOC_NAMES).forEach(function(id){
    var btn=document.createElement("button");
    btn.type="button";btn.className="loc-btn"+(H.loc===id?" here":"");
    btn.textContent=LOC_NAMES[id];
    btn.setAttribute("data-loc",id);
    btn.addEventListener("click",function(){travelTo(id);});
    box.appendChild(btn);
  });
}
function travelTo(id){
  if(H.loc===id){jpActionPanel();return;}
  H.loc=id;H.time+=7;H.stamina=clamp(H.stamina-2,20,100);
  setClock();updateJPMeters();buildLocButtons();drawMap();
  addJournal("前往"+LOC_NAMES[id]+"。");
  jpActionPanel();
}
function jpFamilyDialogue(){
  showDialogue({name:"家人",role:"家中（教學情境合成人物）",
    line:"「今天也要小心。聽說昨晚又有警報……早餐吃完了嗎？」家人把便當遞給你，門外是夏日清晨的街道。",
    options:[
     {t:"「我會小心的。你們也不要走太遠。」",reply:"家人點點頭：「中午見。」——這句平凡的道別，在那一天對許多家庭來說，成了最後一句話。",
      journal:"與家人道別，帶著便當出門。"},
     {t:"「如果有警報，就去河邊空地等我。」",reply:"家人記下了：「太田川河邊，對吧？」你們約好了集合地點。",
      journal:"與家人約定：有事就在太田川河邊集合。"}],
    nextLabel:"出門",
    onDone:function(){H.jpStage="neighbour";jpNeighbourDialogue();}});
}
function jpNeighbourDialogue(){
  H.time=429;setClock(); /* 07:09 */
  setObjective("目標：防空警報響起——跟鄰居入防空壕，警報解除後去工作。");
  showDialogue({name:"鄰居",role:"街口（教學情境合成人物）",
    line:"防空警報響起，鄰居抬頭望天：「又來了……只看到一兩架飛機，可能是偵察機吧？」人們陸續走進防空壕。",
    options:[
     {t:"跟大家進防空壕等待",reply:"壕裡很悶。約二十分鐘後，警報解除——「只是偵察機」，大家鬆一口氣，回到街道上。",
      journal:"07:09 防空警報，進防空壕；其後警報解除。"},
     {t:"站在街口觀察天空",reply:"高空只有少數飛機的影子。不久警報解除，電車重新開動，商店開門——城市回到日常。",
      journal:"07:09 防空警報，你在街口觀察；其後警報解除。"}],
    nextLabel:"警報解除，繼續清晨",
    onDone:function(){
      H.time=451;setClock(); /* 07:31 */
      showFact("史實：07:31 警報解除","天氣偵察機飛越廣島後，防空警報於 07:31 解除。許多市民離開防空壕，回到工作與學校——這正是 08:15 時市中心人潮密集的原因之一。");
      H.jpStage="work";
      addJournal("07:31 警報解除。前往工作地點："+LOC_NAMES[BG_INFO[H.bg].workLoc]+"。");
      jpActionPanel();
    }});
}
function jpActionPanel(){
  if(H.jpStage==="work"){
    var target=BG_INFO[H.bg].workLoc;
    setObjective(H.loc===target
      ?"目標：已到"+LOC_NAMES[target]+"——按「開始工作」。"
      :"目標：前往"+LOC_NAMES[target]+BG_INFO[H.bg].workName+"——用下方地點按鈕，或「🚶 3D 步行」親自走過去。");
    if(H.loc===target){
      var el=showAction("<h3>"+BG_INFO[H.bg].workName+"</h3><p>"+BG_INFO[H.bg].workLine+"</p>"+
        '<div class="btn-row"><button type="button" class="btn" id="jp-work">開始工作</button></div>');
      $("jp-work").addEventListener("click",jpWorkDone);
    }else{
      showAction("<h3>清晨日常</h3><p>前往<b>"+LOC_NAMES[target]+"</b>"+BG_INFO[H.bg].workName+"。可用下方地點按鈕移動，或按「🚶 3D 步行」親自走過去，走到標示地點按「互動」。</p>");
    }
    return;
  }
  if(H.jpStage==="help"){
    var tasks=[
      ["family","home","尋找家人","回到家，確認家人安危"],
      ["water","river","取水","在太田川河邊取水"],
      ["aidq","aid","到救護站幫忙","協助照顧傷者、分配水和繃帶"],
      ["evac","castle","疏散互助","帶鄰居到廣島城空地集合"]
    ];
    var remaining=tasks.filter(function(t){return !H.helpDone[t[0]];});
    if(remaining.length)setObjective("目標：閃光之後互助求生（已完成 "+(4-remaining.length)+"/4）——下一項：去"+LOC_NAMES[remaining[0][1]]+"「"+remaining[0][2]+"」。");
    else setObjective("目標：四項互助已完成——按「前往結局反思」。");
    if(!remaining.length){
      var el2=showAction("<h3>黃昏之前</h3><p>你找到了家人，取了水，在救護站幫過忙，也把鄰居帶到集合點。城市還在冒煙，但人與人之間互相扶持——這是被爆者回憶中反覆出現的畫面。</p>"+
        '<div class="btn-row"><button type="button" class="btn" id="jp-ending">前往結局反思</button></div>');
      $("jp-ending").addEventListener("click",function(){
        H.consequence="<p><b>你的經歷：廣島市民的一天。</b>清晨的日常在 08:15 被閃光打斷；之後你尋找家人、取水、救人、疏散。沒有勝利，只有生存與互助。</p>"+
          "<p>許多被爆者（hibakusha）在往後數十年承受輻射後遺症、失去親人的痛苦，以及社會歧視。他們的證言，是人類記住這一天最重要的聲音。</p>";
        showEnding("jp");
      });
      return;
    }
    var here=tasks.filter(function(t){return t[1]===H.loc&&!H.helpDone[t[0]];})[0];
    if(here){
      var el3=showAction("<h3>"+here[2]+"</h3><p>"+here[3]+"。</p>"+
        '<div class="btn-row"><button type="button" class="btn" id="jp-do">'+here[2]+"</button></div>");
      $("jp-do").addEventListener("click",function(){jpHelpTask(here[0]);});
    }else{
      showAction("<h3>閃光之後：互助求生</h3><p>待辦："+remaining.map(function(t){return t[2]+"（"+LOC_NAMES[t[1]]+"）";}).join("、")+
        "。用下方地點按鈕移動，或「🚶 3D 步行」親自走過去互動。避開煙塵，互相照應。</p>");
    }
    return;
  }
  hideAction();
}
function jpWorkDone(){
  H.time=490;setClock(); /* 08:10 */
  setObjective("目標：工作剛開始——按「繼續清晨日常」。");
  questState("morning","done");
  addJournal("08:10，工作剛開始不久。天空晴朗，城市如常運轉。");
  var el=showAction("<h3>08:10</h3><p>陽光很好。遠處傳來飛機聲——大概又是偵察機吧，人們這樣想。</p>"+
    '<div class="btn-row"><button type="button" class="btn" id="jp-flash">繼續清晨日常</button></div>');
  $("jp-flash").addEventListener("click",function(){
    H.time=495;setClock();hideAction();
    whiteFade(function(){
      H.after=true;H.jpStage="help";H.stamina=72;
      setPhase("日本視角 · 閃光之後");
      updateJPMeters();drawMap();refreshHiro3DScene();
      addJournal("08:15，強光。之後是寂靜與煙塵——你活下來了，要找家人、要水、要幫人。");
      showFact("史實：08:15","原子彈在廣島市上空約 600 米爆炸。市中心建築大規模倒塌起火；估計約 7 萬人即時死亡，至 1945 年底死亡估計約 9 萬至 14 萬以上，絕大多數是平民。數字為估計範圍，至今仍有不確定性。");
      jpActionPanel();
    });
  });
}
var HELP_DIALOGUES={
  family:{name:"家人",role:"家附近（教學情境合成人物）",
    line:"你在瓦礫與煙塵之間呼喊，終於聽到回應——家人受了傷，但還活著。「你回來了……水，有水嗎？」",
    options:[{t:"「我在這裡。先坐下，我去取水。」",reply:"家人握住你的手。你記下位置，準備去河邊取水，再回來接他們去集合點。",
      journal:"找到家人：受傷但活著，急需水。"}],
    fact:["被爆者的尋親","許多倖存者在廢墟中尋找家人，有人找到，有人永遠找不到。廣島和平紀念資料館保存了大量尋親留言與遺物。"]},
  water:{name:"河邊的市民",role:"太田川河邊（教學情境合成人物）",
    line:"河邊擠滿了人，有人浸在水裡降溫，有人用手捧水。你裝滿水壺，也幫旁邊的老人喝了一口。",
    options:[{t:"裝滿水，帶回去給家人和傷者",reply:"水很渾濁，但此刻每一口都珍貴。你也提醒大家：之後下的「黑雨」不要飲用。",
      journal:"在太田川取水，分給家人與身邊的人。"}],
    fact:["史實：「黑雨」","爆炸後不久，廣島部分地區下起帶放射性物質的「黑雨」。許多人因口渴飲用或淋雨，後來出現輻射病症狀；黑雨的影響範圍至今仍有研究與爭議。"]},
  aidq:{name:"救護站醫護",role:"學校救護站（教學情境合成人物）",
    line:"救護站擠滿傷者，藥品遠遠不夠。醫護人員說：「幫忙分配水和繃帶，安撫大家——我們只能盡力。」",
    options:[{t:"捲起袖子，幫忙照顧傷者",reply:"你遞水、包紮、記錄名字。能做的有限，但每一雙手都重要。",
      journal:"在學校救護站幫忙照顧傷者。"}],
    fact:["史實：醫療崩潰","廣島的醫院與醫護人員本身大量傷亡，醫療系統幾乎崩潰。許多傷者只能在學校、寺廟等臨時救護站接受簡單處理。"]},
  evac:{name:"鄰居們",role:"廣島城空地（教學情境合成人物）",
    line:"你帶著鄰居穿過煙塵，來到廣島城旁的空地。有人開始點名，有人分享僅有的食物。「先活過今晚，明天再想。」",
    options:[{t:"協助點名與安置鄰居",reply:"名單上有些名字沒有回應。大家沉默片刻，然後繼續互相照應。",
      journal:"帶鄰居疏散到廣島城空地，協助點名安置。"}],
    fact:["被爆者（hibakusha）","倖存者被稱為「被爆者」。他們往後面對輻射後遺症、失去親人與歧視；許多人一生致力於廢除核武與和平教育。每年 8 月 6 日，廣島舉行和平紀念儀式。"]}
};
function jpHelpTask(id){
  var cfg=HELP_DIALOGUES[id];
  var titles={family:"尋找家人：扶起家人",water:"取水：拖水桶去河邊",
    aidq:"救護站幫忙：逐個包紮",evac:"疏散互助：帶鄰居去集合點"};
  setObjective("目標：親手做——"+titles[id]+"。");
  var html="<h3>"+titles[id]+"</h3><p>"+esc(cfg.line)+"</p>";
  if(id==="family"){
    html+='<button type="button" class="hold-btn" id="jp-hold"><i class="hold-fill"></i><span>🤲 長按扶起家人（按住唔放）</span></button>';
  }else if(id==="water"){
    html+='<div class="hands-card" id="jp-drag" role="button" tabindex="0">🪣 水桶（拖去河邊）</div>'+
      '<div class="hands-slot" id="jp-slot">🌊 太田川河邊：拖水桶嚟呢度裝水</div>';
  }else if(id==="aidq"){
    html+='<p class="hands-status" id="jp-aid-status">逐個撳傷者幫佢包紮（0／3）</p><div class="ship-grid">'+
      [1,2,3].map(function(n){
        return '<button type="button" class="ship-card" data-aid="'+n+'"><span class="fire">🩹</span><b>傷者 '+n+'</b><span class="ship-state">撳嚟包紮</span></button>';
      }).join("")+"</div>";
  }else{
    html+='<div class="hands-card" id="jp-drag" role="button" tabindex="0">🧑‍🤝‍🧑 鄰居（拖去集合點）</div>'+
      '<div class="hands-slot" id="jp-slot">🏯 廣島城空地集合點：拖鄰居嚟呢度</div>';
  }
  html+='<p class="hands-status" id="jp-hands-status"></p>';
  var el=showAction(html);
  function done(){
    H.helpDone[id]=true;questState(id,"done");
    H.time+=35;H.stamina=clamp(H.stamina+(id==="water"?10:-8),25,100);
    setClock();updateJPMeters();drawMap();
    addJournal(cfg.options[0].journal);
    showFact(cfg.fact[0],cfg.fact[1]);
    jpActionPanel();
  }
  if(id==="family"){
    var btn=$("jp-hold"),fill=btn.querySelector(".hold-fill"),t0=null,timer=null;
    btn.addEventListener("pointerdown",function(ev){
      ev.preventDefault();t0=Date.now();
      timer=setInterval(function(){
        var pct=clamp((Date.now()-t0)/1600*100,0,100);
        fill.style.width=pct+"%";
        if(pct>=100){clearInterval(timer);done();}
      },30);
    });
    ["pointerup","pointerleave","pointercancel"].forEach(function(t){
      btn.addEventListener(t,function(){
        if(timer)clearInterval(timer);
        if(fill.style.width!=="100%")fill.style.width="0";
      });
    });
  }else if(id==="aidq"){
    var n=0;
    el.querySelectorAll("[data-aid]").forEach(function(card){
      card.addEventListener("click",function(){
        if(card.classList.contains("assigned"))return;
        card.classList.add("assigned");
        card.querySelector(".ship-state").textContent="✓ 已包紮、遞水";
        n++;$("jp-aid-status").textContent="逐個撳傷者幫佢包紮（"+n+"／3）";
        if(n>=3)setTimeout(done,500);
      });
    });
  }else{
    var card2=$("jp-drag"),slot=$("jp-slot"),armed=false,drag=null;
    card2.addEventListener("pointerdown",function(ev){
      drag={x:ev.clientX,y:ev.clientY,moved:false,ghost:null};
      card2.setPointerCapture(ev.pointerId);
    });
    card2.addEventListener("pointermove",function(ev){
      if(!drag)return;
      if(Math.abs(ev.clientX-drag.x)+Math.abs(ev.clientY-drag.y)>14)drag.moved=true;
      if(drag.moved){
        if(!drag.ghost){
          drag.ghost=document.createElement("div");drag.ghost.className="drag-ghost";
          drag.ghost.textContent=card2.textContent;document.body.appendChild(drag.ghost);
        }
        drag.ghost.style.left=ev.clientX+"px";drag.ghost.style.top=ev.clientY+"px";
      }
    });
    card2.addEventListener("pointerup",function(ev){
      if(!drag)return;
      var wasDrag=drag.moved;
      if(drag.ghost)drag.ghost.remove();
      drag=null;
      if(wasDrag){
        var r=slot.getBoundingClientRect();
        if(ev.clientX>=r.left&&ev.clientX<=r.right&&ev.clientY>=r.top&&ev.clientY<=r.bottom){
          slot.classList.add("filled");done();
        }else $("jp-hands-status").textContent="拖到目標格先放手。";
      }else{
        armed=!armed;card2.classList.toggle("armed",armed);
        $("jp-hands-status").textContent=armed?"已揀，而家點目標格。":"";
      }
    });
    slot.addEventListener("click",function(){
      if(armed){slot.classList.add("filled");done();}
    });
  }
}

/* ============================================================
   結局反思（兩線共通）
============================================================ */
function showEnding(mode){
  closeHiro3D();
  $("hiro-main").hidden=true;
  var body=$("hiro-ending-body");
  var title=mode==="us"?"結局反思：你會不會投下原子彈？":"結局反思：城市裡的人";
  body.innerHTML=
    '<p class="kicker">延伸章節結局 · 回到真實歷史</p>'+
    "<h2>"+title+"</h2>"+
    '<div class="scene">'+H.consequence+"</div>"+
    "<h3 style=\"margin-top:22px\">史實：1945年8月6日，廣島</h3>"+
    '<div class="scene"><p>1945年8月6日 <b>08:15</b>（日本時間），B-29「艾諾拉・蓋號」在廣島市上空投下鈾彈「小男孩」；約 <b>43 秒</b>後，炸彈在市中心上空約 <b>600 米</b>爆炸，威力約 <b>15 千噸</b>。估計約 <b>7 萬人即時死亡</b>，至 1945 年底死亡人數估計約 <b>9 萬至 14 萬以上</b>，絕大多數是平民——數字屬估計範圍，至今仍有不確定性。相生橋附近的產業獎勵館建築殘骸，後來成為「原爆圓頂館」，列入世界遺產。</p></div>'+
    "<h3 style=\"margin-top:22px\">之後的時間線</h3>"+
    '<table class="compare-table"><thead><tr><th scope="col">日期</th><th scope="col">事件</th></tr></thead><tbody>'+
    "<tr><td>8月6日</td><td>廣島原子彈爆炸。</td></tr>"+
    "<tr><td>8月8–9日</td><td>蘇聯對日宣戰，出兵中國東北（滿洲）。</td></tr>"+
    "<tr><td>8月9日</td><td>美軍在長崎投下第二枚原子彈「胖子」；原定目標小倉因雲層改往長崎。</td></tr>"+
    "<tr><td>8月15日</td><td>日本天皇廣播《終戰詔書》，宣布接受投降條件。</td></tr>"+
    "<tr><td>9月2日</td><td>日本代表在東京灣美軍戰艦「密蘇里號」上簽署投降文件，第二次世界大戰正式結束。</td></tr>"+
    "</tbody></table>"+
    "<h3 style=\"margin-top:22px\">歷史爭議：不同觀點</h3>"+
    "<p style=\"color:var(--muted)\">以下中立呈現主要觀點。史學界對原子彈是否必要、各因素的比重，至今仍有爭論——本遊戲不替你下定論。</p>"+
    '<div class="debate-grid">'+
    "<div><b>認為有助結束戰爭的觀點</b><ul>"+
    "<li>日本軍部仍主張本土決戰，原子彈的震撼促使天皇介入停戰。</li>"+
    "<li>登陸日本本土作戰預計造成美日雙方大量傷亡，投彈避免了登陸戰（傷亡估計數字本身有爭議）。</li>"+
    "<li>戰爭每延長一天，亞洲各地仍有平民與戰俘死亡。</li></ul></div>"+
    "<div><b>質疑與反對的觀點</b><ul>"+
    "<li>日本已透過外交渠道探求停戰，封鎖與常規轟炸可能已足以迫使投降。</li>"+
    "<li>蘇聯參戰可能是日本投降的關鍵因素，原子彈未必不可或缺。</li>"+
    "<li>曾有科學家建議先作示威爆炸或發出警告，給日本投降機會。</li>"+
    "<li>以平民為主要受害者的攻擊，涉及國際法與道德爭議，並開啟核武競賽。</li></ul></div>"+
    "<div><b>史學爭論焦點</b><ul>"+
    "<li>廣島、長崎、蘇聯參戰三者對日本決策的相對影響。</li>"+
    "<li>登陸作戰傷亡估計的可靠性與來源。</li>"+
    "<li>示威爆炸／警告在當時是否可行、會否被日本軍部忽視。</li>"+
    "<li>決策者當時掌握的情報，與事後回望之間的落差。</li></ul></div>"+
    "</div>"+
    "<h3 style=\"margin-top:22px\">你的日誌</h3>"+
    '<ol class="journal" style="max-height:none">'+
    H.journal.map(function(j){return '<li><span class="j-time">'+fmt(j.time)+"</span>"+esc(j.text)+"</li>";}).join("")+
    "</ol>"+
    "<h3 style=\"margin-top:22px\">反思</h3>"+
    '<div class="scene"><p>如果命令來到你手上，你會怎樣做？執行、中止、拒絕——每個選擇的代價是甚麼？如果站在城市街道上，你又希望握有命令的人怎樣想？把你的想法寫下來（只顯示在這一頁，不會上傳）。</p></div>'+
    '<label for="reflect-text" style="font-weight:900;display:block;margin-bottom:8px">我的反思</label>'+
    '<textarea class="reflect-box" id="reflect-text" placeholder="例如：如果命令來到我手上，我會……因為……"></textarea>'+
    '<div class="btn-row"><button type="button" class="btn ghost" id="reflect-save">把反思放進本頁報告</button></div>'+
    '<div class="feedback" id="reflect-out" hidden></div>'+
    '<div class="memorial"><p class="big">紀念廣島與長崎的受害者</p>'+
    "<p>數字背後是具體的人：上學的孩子、上班的父母、照顧傷者的醫護。記住他們，不是為了仇恨，而是為了理解戰爭的代價，並珍惜和平。</p></div>"+
    '<div class="btn-row">'+
    '<button type="button" class="btn" id="end-other">玩另一視角</button>'+
    '<button type="button" class="btn ghost" id="end-pearl">主專題：珍珠港事件</button>'+
    '<button type="button" class="btn ghost" id="end-title">返回主畫面</button>'+
    "</div>";
  $("hiro-ending").hidden=false;
  $("reflect-save").addEventListener("click",function(){
    var v=$("reflect-text").value.trim();
    var out=$("reflect-out");out.hidden=false;
    out.innerHTML='<p class="f-label">我的反思</p><p>'+(v?esc(v):"（尚未填寫——想一想再寫也可以。）")+"</p>";
  });
  $("end-other").addEventListener("click",function(){window.__startHiroshima();});
  $("end-pearl").addEventListener("click",function(){
    selectChapter("pearl");hideAllScreens();
    $("board").hidden=false;$("screen-intro").hidden=false;$("page-footer").hidden=false;
    window.scrollTo(0,0);
  });
  $("end-title").addEventListener("click",function(){
    hideAllScreens();$("screen-title").hidden=false;$("page-footer").hidden=true;
    window.scrollTo(0,0);
  });
  $("hiro-ending").scrollIntoView({behavior:"smooth",block:"start"});
}

/* ============================================================
   3D 整合：珍珠港巡邏 / 廣島駕駛與步行
============================================================ */
var pearl3d=null,pearl3dOpen=false,pearlPausedBy3d=false,pearlChecked={};
var PEARL_TARGETS={opana:{name:"奧帕納雷達站",x:30,z:-251,y:118},
  pearl:{name:"珍珠港／福特島",x:-84,z:99,y:118},
  hickam:{name:"希卡姆機場",x:-8,z:160,y:118}};
function pearlCheckedCount(){
  return Object.keys(PEARL_TARGETS).filter(function(k){return pearlChecked[k];}).length;
}
function pearlObjective(){
  if(pearlCheckedCount()>=3)return "✓ 巡邏完成：三個據點已確認。按「返回 2D 調度地圖」繼續值班。";
  return "3D 巡邏：跟住大箭嘴，飛近確認據點（已確認 "+pearlCheckedCount()+"/3）";
}
function pearlTarget(st){
  var best=null,bd=1e18;
  Object.keys(PEARL_TARGETS).forEach(function(k){
    if(pearlChecked[k])return;
    var t=PEARL_TARGETS[k],d=Math.hypot(st.x-t.x,st.z-t.z);
    if(d<bd){bd=d;best=t;}
  });
  if(!best)return null;
  return {name:best.name,x:best.x,z:best.z,y:best.y,
    progressText:"巡邏進度：已確認 "+pearlCheckedCount()+" / 3 個據點",
    progressPct:pearlCheckedCount()/3*100};
}
function openPearl3D(){
  if(!pearl3d){
    pearl3d=window.Stage3D.create({
      canvas:$("p3-gl"),labelsEl:$("p3-labels"),hudEl:$("p3-hud"),joyEl:$("p3-joy"),
      throttleEl:$("p3-throttle"),pauseBtn:$("p3-pause"),exitBtn:$("p3-exit"),
      autopilotBtn:$("p3-autopilot"),skipBtn:$("p3-skip"),toastEl:$("p3-toast"),
      target:pearlTarget,
      formatDist:function(d){return "約 "+(d*0.09).toFixed(1)+" 公里";},
      onSkip:function(){
        if(pearl3d)pearl3d.toast("已跳過飛行，不扣分——返回調度地圖。");
        setTimeout(closePearl3D,450);
      },
      mode:"flight",bounds:620,minY:26,maxY:300,altScale:38,speedScale:2.6,
      minSpeed:20,maxSpeed:62,climbRate:34,fog:[320,1150],
      objective:pearlObjective,
      onMarkerNear:function(m){
        if(["opana","pearl","hickam"].indexOf(m.id)>=0&&!pearlChecked[m.id]){
          pearlChecked[m.id]=true;m.done=true;pearl3d.refreshLabels();
          var nxt=pearlTarget(pearl3d.state);
          pearl3d.toast(nxt
            ?"✓ 已確認："+PEARL_TARGETS[m.id].name+"（"+pearlCheckedCount()+"/3）——下一個目標："+nxt.name
            :"✓ 已確認："+PEARL_TARGETS[m.id].name+"——巡邏完成！按「返回 2D 調度地圖」繼續值班。");
        }
      },
      onExit:closePearl3D
    });
    if(!pearl3d){$("pearl-3d-fallback").hidden=false;return;}
    pearl3d.setScene(window.Scenes3D.buildOahu(),{x:-60,y:118,z:330,yaw:0.12});
  }
  pearl3dOpen=true;$("p3-brief").hidden=true;
  $("map").hidden=true;$("pearl-3d").hidden=false;$("pearl-3d-help").hidden=false;
  $("pearl-map-title").textContent="瓦胡島 3D 巡邏飛行";
  $("pearl-3d-toggle").textContent="切換 2D 調度地圖";
  if($("sp-pause").textContent.indexOf("暫停")>=0){
    $("sp-pause").click();pearlPausedBy3d=true;
  }
  pearl3d.open();
  $("pearl-3d").scrollIntoView({behavior:"smooth",block:"nearest"});
}
function closePearl3D(){
  if(!pearl3dOpen)return;
  pearl3dOpen=false;
  if(pearl3d)pearl3d.close();
  $("map").hidden=false;$("pearl-3d").hidden=true;$("pearl-3d-help").hidden=true;
  $("pearl-map-title").textContent="瓦胡島即時地圖";
  $("pearl-3d-toggle").textContent="✈ 3D 巡邏飛行";
  var modalVisible=!$("decision-card").hidden||!$("dialogue-card").hidden;
  if(pearlPausedBy3d&&!modalVisible)$("sp-pause").click();
  pearlPausedBy3d=false;
}
$("pearl-3d-toggle").addEventListener("click",function(){
  if(pearl3dOpen){closePearl3D();return;}
  var brief=$("p3-brief");
  if(brief.hidden){brief.hidden=false;brief.scrollIntoView({behavior:"smooth",block:"nearest"});}
  else brief.hidden=true;
});
$("p3-brief-start").addEventListener("click",function(){
  $("p3-brief").hidden=true;openPearl3D();
});
$("p3-brief-cancel").addEventListener("click",function(){$("p3-brief").hidden=true;});

/* ---- 廣島 3D（駕駛 / 步行共用舞台） ---- */
var hiro3d=null,hiro3dOpen=false,hiro3dMode=null;
var LOC3D={home:[-8,66],kamiyacho:[2,30],aioi:[-48,-28],castle:[-16,-80],
  river:[-94,42],aid:[66,14],station:[126,-40],cityhall:[24,52]};
var LOC3D_SCENE={home:[-8,66],kamiyacho:[2,30],aioi:[-48,-28],castle:[-16,-96],
  river:[-94,42],aid:[66,6],station:[126,-40],cityhall:[24,58]};
function jpTargetLoc(){
  if(!H||H.mode!=="jp")return null;
  if(H.jpStage==="family")return "home";
  if(H.jpStage==="neighbour")return BG_INFO[H.bg].workLoc;
  if(H.jpStage==="work")return BG_INFO[H.bg].workLoc;
  if(H.jpStage==="help"){
    var order=[["family","home"],["water","river"],["aidq","aid"],["evac","castle"]];
    for(var i=0;i<order.length;i++)if(!H.helpDone[order[i][0]])return order[i][1];
    return null;
  }
  return null;
}
function hiroTarget(st){
  if(!H)return null;
  if(hiro3dMode==="flight"){
    if(H.approach3dDone)return null;
    var d=Math.hypot(st.x+100,st.z+40);
    if(!H.approachStartDist||H.approachStartDist<d)H.approachStartDist=d;
    return {name:"相生橋決策點",x:-100,z:-40,y:238,
      progressText:"飛近決策點即進入抉擇（唔係瞄準計分）",
      progressPct:clamp((1-d/H.approachStartDist)*100,0,100)};
  }
  if(hiro3dMode==="walk"){
    var loc=jpTargetLoc();if(!loc)return null;
    var p=LOC3D_SCENE[loc];
    var done=Object.keys(H.helpDone||{}).filter(function(k){return H.helpDone[k];}).length;
    return {name:LOC_NAMES[loc],x:p[0],z:p[1],
      progressText:H.jpStage==="help"
        ?"互助進度：已完成 "+done+" / 4——跟住箭嘴走，走近按「互動」"
        :"跟住箭嘴走，走近標示地點按「互動」",
      progressPct:H.jpStage==="help"?done/4*100:undefined};
  }
  return null;
}
function ensureHiro3D(){
  if(hiro3d)return hiro3d;
  hiro3d=window.Stage3D.create({
    canvas:$("h3-gl"),labelsEl:$("h3-labels"),hudEl:$("h3-hud"),joyEl:$("h3-joy"),
    throttleEl:$("h3-throttle"),pauseBtn:$("h3-pause"),exitBtn:$("h3-exit"),
    interactBtn:$("h3-interact"),mode:"walk",bigPlane:true,
    autopilotBtn:$("h3-autopilot"),skipBtn:$("h3-skip"),toastEl:$("h3-toast"),
    target:hiroTarget,
    formatDist:function(d){
      return hiro3dMode==="flight"?"約 "+(d*0.05).toFixed(1)+" 公里":"約 "+Math.round(d*5)+" 米";
    },
    onSkip:function(){skipUSFlight();},
    bounds:200,fog:[90,520],sky:[0.62,0.72,0.8],
    objective:function(st){
      if(!H)return "";
      if(hiro3dMode==="flight"){
        return H.approach3dDone?"✓ 已抵達決策點":"3D 駕駛 B-29：跟住大箭嘴飛向相生橋決策點";
      }
      var loc=jpTargetLoc();
      return loc?"3D 步行：跟住大箭嘴前往「"+LOC_NAMES[loc]+"」，走近按「互動」"
                :"3D 步行：搖桿移動、拖動轉視角（WASD 亦可），走近標示地點按「互動」";
    },
    hudExtra:function(st){
      if(!H)return "";
      if(hiro3dMode==="flight"){
        H.distTarget=Math.hypot(st.x+100,st.z+40);
        return '<span class="hud-small">時間 <b>08:09 後</b></span>';
      }
      return '<span class="hud-small">時間 <b>'+fmt(H.time)+'</b></span><span class="hud-small">體力 <b>'+Math.round(H.stamina)+"%</b></span>";
    },
    placeName:function(st){
      var best="街道",bd=1e9;
      Object.keys(LOC3D).forEach(function(id){
        var d=Math.hypot(st.x-LOC3D[id][0],st.z-LOC3D[id][1]);
        if(d<bd){bd=d;best=LOC_NAMES[id];}
      });
      return bd<26?best:"廣島街道";
    },
    interactLabel:function(st){
      if(hiro3dMode!=="walk"||!H)return null;
      var near=nearestLoc(st,17);
      var SHORT={home:"家",kamiyacho:"紙屋町",aioi:"相生橋",castle:"廣島城",river:"河邊",aid:"救護站",station:"廣島站",cityhall:"市政府"};
      return near?"互動："+SHORT[near]:null;
    },
    onInteract:function(){
      var near=nearestLoc(hiro3d.state,20);
      if(!near)return;
      closeHiro3D();
      travelTo(near);
    },
    onTick:function(dt,st){
      if(hiro3dMode==="flight"&&H&&!H.approach3dDone){
        var d=Math.hypot(st.x+100,st.z+40);H.distTarget=d;updateUSMeters();
        if(d<150){
          H.approach3dDone=true;H.time=492;setClock();
          addJournal("飛抵相生橋上空決策點。下方是廣島市中心。");
          closeHiro3D();
          decisionPanel();
        }
      }
    },
    onExit:function(){
      var wasFlight=hiro3dMode==="flight";
      closeHiro3D();
      if(wasFlight&&H&&!H.approach3dDone){
        var el=showAction("<h3>已返回 2D 航線地圖</h3><p>決策點仍在前方。準備好後重新進入 3D 駕駛，飛近相生橋。</p>"+
          '<div class="btn-row"><button type="button" class="btn" id="us-reenter3d">重新進入 3D 駕駛</button></div>');
        $("us-reenter3d").addEventListener("click",showUSBrief);
      }else if(H&&H.mode==="jp"){
        syncLocFrom3D();jpActionPanel();
      }
    }
  });
  return hiro3d;
}
function nearestLoc(st,maxD){
  var best=null,bd=maxD;
  Object.keys(LOC3D).forEach(function(id){
    var d=Math.hypot(st.x-LOC3D[id][0],st.z-LOC3D[id][1]);
    if(d<bd){bd=d;best=id;}
  });
  return best;
}
function syncLocFrom3D(){
  if(!hiro3d||!H||H.mode!=="jp")return;
  var near=nearestLoc(hiro3d.state,30);
  if(near&&near!==H.loc){
    H.loc=near;updateJPMeters();buildLocButtons();drawMap();
  }
}
function showHiro3DStage(helpHtml){
  $("hiro-map").hidden=true;$("hiro-3d").hidden=false;
  $("hiro-3d-help").hidden=false;$("hiro-3d-help").innerHTML=helpHtml;
  $("hiro-3d-toggle").textContent="返回 2D 地圖";
  hiro3dOpen=true;
  $("hiro-3d").scrollIntoView({behavior:"smooth",block:"nearest"});
}
function closeHiro3D(){
  if(hiro3d)hiro3d.close();
  var brief=$("h3-brief");if(brief)brief.hidden=true;
  hiro3dOpen=false;hiro3dMode=null;
  var stage=$("hiro-3d");if(stage)stage.hidden=true;
  var help=$("hiro-3d-help");if(help)help.hidden=true;
  var map=$("hiro-map");if(map)map.hidden=false;
  var tg=$("hiro-3d-toggle");
  if(tg&&H)tg.textContent=H.mode==="us"?"✈ 3D 駕駛":"🚶 3D 步行";
}
function skipUSFlight(){
  if(!H)return;
  if(H.approachPending||H.time>=489){
    H.approach3dDone=true;H.time=Math.max(H.time,492);setClock();
    addJournal("跳過 3D 駕駛（不扣分），直接抵達相生橋上空決策點。");
    closeHiro3D();decisionPanel();
  }else{
    closeHiro3D();flightPanel();
    showFact("已跳過試飛","不扣分。接近廣島（08:09）時會再進入 3D 駕駛，飛向相生橋決策點；到時也可以跳過。");
  }
}
var pendingBriefStart=null,pendingBriefCancel=null;
function showBrief(cfg){
  $("h3-brief-kicker").textContent=cfg.kicker;
  $("h3-brief-title").textContent=cfg.title;
  $("h3-brief-body").innerHTML=cfg.body;
  $("h3-brief-start").textContent=cfg.startLabel;
  $("h3-brief-cancel").textContent=cfg.cancelLabel||"返回";
  pendingBriefStart=cfg.onStart;pendingBriefCancel=cfg.onCancel||null;
  var brief=$("h3-brief");brief.hidden=false;
  brief.scrollIntoView({behavior:"smooth",block:"nearest"});
}
$("h3-brief-start").addEventListener("click",function(){
  $("h3-brief").hidden=true;
  if(pendingBriefStart)pendingBriefStart();
});
$("h3-brief-cancel").addEventListener("click",function(){
  $("h3-brief").hidden=true;
  if(pendingBriefCancel)pendingBriefCancel();
});
function showUSBrief(){
  var approach=H&&(H.approachPending||H.time>=489);
  showBrief({
    kicker:"飛行簡報 · B-29「艾諾拉・蓋號」",
    title:"今次飛去邊、要做咩？",
    body:'<ul class="brief-list">'+
      "<li><b>目的地：</b>廣島市中心上空的<b>相生橋決策點</b>。畫面大箭嘴會指向決策點，並顯示距離與進度。</li>"+
      "<li><b>點算完成：</b>飛近決策點就會自動進入抉擇——執行命令、以理由中止、還是拒絕。這不是瞄準遊戲，沒有投彈得分。</li>"+
      "<li><b>點操控：</b>左邊搖桿左右轉向、上下爬升／下降；油門滑桿控制速度；電腦用 WASD／方向鍵，拖動畫面環顧。</li>"+
      "<li><b>唔怕迷路：</b>「自動導航」預設開啟，你不操控時飛機會輕輕朝決策點修正；你推搖桿時以你為準。也可以按「跳過飛行」直接去抉擇，不扣分、劇情照行。</li>"+
      "</ul>",
    startLabel:"開始飛行",
    cancelLabel:approach?"唔飛，直接去決策點":"返回航線地圖",
    onStart:openUS3D,
    onCancel:function(){ if(approach)skipUSFlight(); }
  });
}
function showJPBrief(){
  var loc=jpTargetLoc();
  var dest=loc?LOC_NAMES[loc]:"標示地點";
  showBrief({
    kicker:"步行提示 · 廣島街道",
    title:"去邊、做咩？",
    body:'<ul class="brief-list">'+
      "<li><b>目的地：</b>"+dest+"。畫面大箭嘴會指向目的地，並顯示距離。</li>"+
      "<li><b>點做：</b>左邊搖桿移動，拖動畫面轉視角；電腦用 WASD／方向鍵＋滑鼠拖動。走近標示地點後按<b>「互動」</b>。</li>"+
      "<li>不想步行也可以返回 2D 地圖，用下方地點按鈕移動，劇情一樣。</li>"+
      "</ul>",
    startLabel:"開始步行",
    cancelLabel:"返回 2D 地圖",
    onStart:openJP3D
  });
}
function openUS3D(){
  var ctl=ensureHiro3D();
  if(!ctl){
    $("hiro-3d-fallback").hidden=false;
    addJournal("WebGL 不可用，退回 2D 地圖，直接進入決策點。");
    H.approach3dDone=true;decisionPanel();return;
  }
  hiro3dMode="flight";
  ctl.configure({mode:"flight",bounds:900,minY:70,maxY:300,altScale:112,
    speedScale:2.2,minSpeed:24,maxSpeed:66,climbRate:36,fog:[420,1500],
    markerRadius:150,sky:[0.6,0.71,0.8]});
  if(!H.approachSceneSet){
    ctl.setScene(window.Scenes3D.buildHiroApproach(),{x:330,y:238,z:430,yaw:-0.72});
    H.approachSceneSet=true;
  }
  $("h3-throttle-wrap").hidden=false;
  $("h3-interact").hidden=true;
  $("h3-autopilot").hidden=false;$("h3-skip").hidden=false;
  $("h3-joy-tag").textContent="搖桿 轉向／升降";
  showHiro3DStage("<b>點玩</b>：跟住畫面大箭嘴飛向<b>相生橋決策點</b>；搖桿轉向／升降，油門控制速度，電腦 WASD／方向鍵。自動導航預設開，不操控也會朝目標修正；「跳過飛行」可直接去抉擇，不扣分。");
  ctl.open();
}
function openJP3D(){
  var ctl=ensureHiro3D();
  if(!ctl){$("hiro-3d-fallback").hidden=false;return;}
  hiro3dMode="walk";
  ctl.configure({mode:"walk",bounds:185,fog:[80,460],
    sky:H.after?[0.55,0.55,0.53]:[0.62,0.72,0.8],markerRadius:17});
  var SPAWN={home:[0,56,0],kamiyacho:[0,44,0],aioi:[-30,-16,-1.2],castle:[-16,-64,0],
    river:[-90,54,-0.7],aid:[56,18,1.2],station:[108,-28,1.2],cityhall:[8,50,0.9]};
  var sp=SPAWN[H.loc]||[0,44,0];
  ctl.setScene(window.Scenes3D.buildHiroCity(H.after),
    {x:sp[0],y:1.7,z:sp[1],yaw:sp[2]});
  $("h3-throttle-wrap").hidden=true;
  $("h3-autopilot").hidden=true;$("h3-skip").hidden=true;
  $("h3-joy-tag").textContent="搖桿 移動";
  showHiro3DStage("<b>點玩</b>：跟住畫面大箭嘴前往目標地點；搖桿移動、拖動轉視角，電腦 WASD／方向鍵。走近後按<b>「互動」</b>。");
  ctl.open();
}
function refreshHiro3DScene(){
  /* 閃光後若正以 3D 步行，換成煙塵場景；否則下次開啟自動套用 */
  if(hiro3dOpen&&hiro3dMode==="walk"&&hiro3d){
    var st=hiro3d.state;
    hiro3d.setScene(window.Scenes3D.buildHiroCity(true),{x:st.x,y:1.7,z:st.z,yaw:st.yaw});
  }
}
$("hiro-3d-toggle").addEventListener("click",function(){
  if(!H)return;
  if(hiro3dOpen){
    var wasFlight=hiro3dMode==="flight";
    closeHiro3D();
    if(H.mode==="jp"){syncLocFrom3D();jpActionPanel();}
    else if(wasFlight&&!H.approach3dDone&&H.time>=489){
      var el=showAction("<h3>已返回 2D 航線地圖</h3><p>決策點仍在前方。準備好後重新進入 3D 駕駛。</p>"+
        '<div class="btn-row"><button type="button" class="btn" id="us-reenter3d">重新進入 3D 駕駛</button></div>');
      $("us-reenter3d").addEventListener("click",showUSBrief);
    }
    return;
  }
  if(H.mode==="us"){
    showUSBrief();
  }else if(H.mode==="jp"){
    showJPBrief();
  }
});

/* ---------- 視角選擇 ---------- */
$("persp-us").addEventListener("click",startUS);
$("persp-jp").addEventListener("click",function(){
  $("hiro-bg").hidden=false;
  $("hiro-bg").scrollIntoView({behavior:"smooth",block:"nearest"});
});
document.querySelectorAll("#hiro-bg [data-bg]").forEach(function(btn){
  btn.addEventListener("click",function(){startJP(btn.getAttribute("data-bg"));});
});
})();
