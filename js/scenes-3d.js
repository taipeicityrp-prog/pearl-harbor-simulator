/* ===== 3D 場景：瓦胡島 / 廣島街道 / 廣島上空（低多邊形示意） ===== */
(function(){
"use strict";
var B=window.Geo3D.Builder;
function rng(seed){var a=seed;return function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);
  t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function person(b,x,z,coat,skin){
  b.box(x,0.45,z,0.42,0.9,0.3,"#3a4149");
  b.box(x,1.25,z,0.58,0.85,0.36,coat||"#5a6b7a");
  b.box(x,1.95,z,0.42,0.42,0.42,skin||"#e0b48f");
  b.box(x,2.2,z,0.5,0.12,0.5,"#2e343b");
}
function tree(b,x,z,s,bare){
  b.cyl(x,0,z,0.16*s,1.6*s,"#5d4630",6);
  if(!bare)b.cone(x,1.4*s,z,1.15*s,2.6*s,"#4a7a4e",7);
}
function house(b,x,z,w,d,h,wall,roofC,rot){
  b.box(x,h/2,z,w,h,d,wall,rot||0);
  b.roof(x,h,z,w*1.08,Math.min(2.2,h*0.45),d*1.08,roofC,rot||0);
}
function beacon(b,x,z,color){b.box(x,9,z,0.9,18,0.9,color);}

/* ---------- 瓦胡島 ---------- */
var OAHU_BASES=[
  {id:"opana",name:"奧帕納雷達站",x:30,z:-251},{id:"wheeler",name:"惠勒機場",x:-23,z:-68},
  {id:"pearl",name:"珍珠港／福特島",x:-84,z:99},{id:"hickam",name:"希卡姆機場",x:-8,z:160},
  {id:"ewa",name:"埃瓦機場",x:-182,z:167},{id:"kaneohe",name:"卡內奧赫",x:228,z:-46},
  {id:"bellows",name:"貝洛斯機場",x:182,z:190}
];
function buildOahu(){
  var b=new B(),r=rng(1941);
  b.ground(0,0,2600,2600,-2,"#1d5a7a");                       /* ocean */
  /* island mass: overlapping flattened slabs */
  b.box(0,1,-40,760,6,560,"#5d8a52",0.32);
  b.box(-140,1,120,520,6,300,"#6b975c",0.18);
  b.box(190,1,-90,430,6,380,"#557f4c",-0.25);
  b.box(30,2,-235,420,7,150,"#7aa468",0.1);
  /* mountain ridges */
  for(var i=0;i<26;i++){
    var t=i/25,x=-300+t*620,z=-190+Math.sin(t*5.2)*55+t*120;
    b.cone(x,2,z,58+r()*44,32+r()*38,i%2?"#4c7350":"#587f57",7);
  }
  for(var j=0;j<14;j++)b.cone(-260+j*30,2,40-j*9,46+r()*28,24+r()*28,"#527a52",7);
  /* Pearl Harbor inlet + Ford Island */
  b.box(-96,4.6,112,150,1.2,96,"#1d5a7a",0.35);
  b.box(-84,6,99,64,3,34,"#8aa06a",0.35);
  /* ships at anchor */
  [[-118,84],[-102,122],[-62,86],[-52,124],[-132,104]].forEach(function(p,i){
    b.box(p[0],7,p[1],9,4,44,"#7d8891",0.35+(i%2)*0.5);
    b.box(p[0],10.5,p[1],5,4,10,"#98a3ab",0.35+(i%2)*0.5);
  });
  /* airfield runways + hangars */
  [["wheeler",-23,-68,0.2],["hickam",-8,168,0.05],["ewa",-182,167,0.5],
   ["kaneohe",228,-46,-0.4],["bellows",182,190,0.7]].forEach(function(a){
    b.box(a[1],4.8,a[2],26,1,120,"#4a4f55",a[3]);
    b.box(a[1]+24,8,a[2]-26,20,7,14,"#8a7f63",a[3]);
    b.box(a[1]+24,8,a[2]+8,20,7,14,"#7d735c",a[3]);
    for(var k=0;k<4;k++)b.box(a[1]-22,5.6,a[2]-36+k*22,7,1.2,2.4,"#a7b0b6",a[3]+1.2);
  });
  /* Opana radar */
  b.cyl(30,4,-251,3,22,"#6e7a81",6);
  b.box(30,29,-251,16,9,1.6,"#9aa7ad",0.4);
  /* town clusters */
  for(var n=0;n<130;n++){
    var x=-300+r()*620,z=-240+r()*470;
    if(Math.hypot(x+84,z-99)<95)continue;
    var h=5+r()*13;
    b.box(x,4+h/2,z,9+r()*10,h,9+r()*10,["#c9bda0","#b7a888","#a8b0a4","#c4a98e"][n%4],r()*0.8);
  }
  for(var m=0;m<90;m++)tree(b,-330+r()*680,-260+r()*500,2.6+r()*2,false);
  var markers=OAHU_BASES.map(function(d){
    beacon(b,d.x,d.z,"#f0c46c");
    return {id:d.id,name:d.name,x:d.x,y:26,z:d.z,done:false};
  });
  return {verts:b.data(),markers:markers,colliders:[]};
}

/* ---------- 廣島街道（步行） ---------- */
var HIRO_LOCS=[
  {id:"home",name:"家（紙屋町附近）",x:-8,z:66},
  {id:"kamiyacho",name:"紙屋町電車站",x:2,z:30},
  {id:"aioi",name:"相生橋",x:-48,z:-28},
  {id:"castle",name:"廣島城",x:-16,z:-96},
  {id:"river",name:"太田川河邊",x:-94,z:42},
  {id:"aid",name:"學校救護站",x:66,z:6},
  {id:"station",name:"廣島站方向",x:126,z:-40},
  {id:"cityhall",name:"市政府",x:24,z:58}
];
function buildHiroCity(after){
  var b=new B(),smoke=new B(),r=rng(after?815:806);
  var colliders=[];
  b.ground(0,0,900,900,-0.2,after?"#6d675c":"#7d8a68");
  /* rivers: west Ota branch + east branch */
  b.box(-70,0.05,0,30,0.3,620,"#3e6e8c");
  b.box(36,0.05,-10,24,0.3,600,"#44748f");
  b.box(0,0.02,238,900,0.3,190,"#2f6182");                    /* sea to the south */
  /* streets */
  [-140,-104,-36,0,66,102,140].forEach(function(x){b.box(x,0.12,0,9,0.24,430,after?"#57534c":"#5b6066");});
  [-118,-82,-46,-10,30,66,102].forEach(function(z){b.box(0,0.12,z,360,0.24,9,after?"#57534c":"#5b6066");});
  /* tram tracks along z=30 avenue */
  b.box(0,0.3,27.6,360,0.15,0.5,"#9aa3ab");b.box(0,0.3,32.4,360,0.15,0.5,"#9aa3ab");
  /* Aioi Bridge (T-shaped) */
  b.box(-48,1.1,-28,78,1.4,8,"#8d9299");
  b.box(-70,1.1,-46,8,1.4,30,"#8d9299");
  b.box(-48,2.4,-31.6,78,1.2,0.5,"#6e757c");b.box(-48,2.4,-24.4,78,1.2,0.5,"#6e757c");
  [-78,-62,-34,-18].forEach(function(x){b.cyl(x,-1,-28,1.6,2.4,"#7a8087",6);});
  /* east bridge to school */
  b.box(48,1.1,6,52,1.4,7,"#8d9299");
  b.box(48,2.4,2.8,52,1.2,0.5,"#6e757c");b.box(48,2.4,9.2,52,1.2,0.5,"#6e757c");
  /* Hiroshima Castle */
  b.box(-16,3,-104,44,6,36,"#8a8578");
  b.box(-16,9,-104,26,7,22,after?"#9a958a":"#e8e2d2");
  b.roof(-16,12.5,-104,30,4,25,"#3f5a52");
  b.box(-16,15,-104,17,5,15,after?"#9a958a":"#efe9da");
  b.roof(-16,17.5,-104,21,4.5,18,"#35504a");
  colliders.push({x1:-40,z1:-124,x2:8,z2:-84});
  /* school / aid station */
  b.box(78,5,-8,34,10,16,after?"#8f8a80":"#d8cbb2");
  b.roof(78,10,-8,37,3.4,19,after?"#5d5a54":"#7a4a3a");
  b.box(78,7,0.6,5,1.4,0.4,"#c23b31");b.box(78,7,0.6,1.4,4,0.4,"#c23b31");
  colliders.push({x1:60,z1:-17,x2:96,z2:1});
  /* city hall */
  b.box(24,6,74,26,12,16,after?"#8f8a80":"#cfc4ae");
  b.roof(24,12,74,29,3,19,after?"#5d5a54":"#5a6b62");
  colliders.push({x1:10,z1:65,x2:38,z2:83});
  /* tram */
  var tramC=after?"#5d625f":"#4e7a5e";
  b.box(14,2.1,30,15,3.4,3.6,tramC,after?0.06:0);
  b.box(14,2.9,30,15.2,1.1,3.8,"#d8e2e6",after?0.06:0);
  b.box(14,4.1,30,13,0.5,3.2,"#3c444b",after?0.06:0);
  colliders.push({x1:5,z1:27.5,x2:23,z2:32.5});
  /* buildings in blocks, avoiding rivers / roads / landmarks */
  var walls=after?["#7b766c","#6e6a62","#857f73","#655f57"]:["#e3d5ba","#d8c3a4","#cdb894","#e8dfca","#c9b49a"];
  var roofs=after?["#4f4c47","#5a564f","#45423e"]:["#7a4a3a","#5a6b62","#8a5a44","#4e5e6e"];
  for(var gx=-160;gx<=160;gx+=17){
    for(var gz=-140;gz<=140;gz+=17){
      var x=gx+(r()-0.5)*5,z=gz+(r()-0.5)*5;
      if(x>-88&&x<-52)continue;                 /* west river */
      if(x>22&&x<50)continue;                   /* east river */
      if(Math.abs(z-30)<11||Math.abs(z+28)<10||Math.abs(z-6)<10)continue;
      if([-140,-104,-36,0,66,102,140].some(function(rx){return Math.abs(x-rx)<9;}))continue;
      if([-118,-82,-46,-10,66,102].some(function(rz){return Math.abs(z-rz)<9;}))continue;
      if(Math.hypot(x+16,z+104)<34||Math.hypot(x-78,z+8)<27||Math.hypot(x-24,z-74)<22)continue;
      if(HIRO_LOCS.some(function(l){return Math.hypot(x-l.x,z-l.z)<13;}))continue;
      if(r()<0.22)continue;
      var w=8+r()*6,d=8+r()*6,h=(after?2.5:4.5)+r()*(after?5:8);
      house(b,x,z,w,d,h,walls[Math.floor(r()*walls.length)],roofs[Math.floor(r()*roofs.length)],0);
      colliders.push({x1:x-w/2,z1:z-d/2,x2:x+w/2,z2:z+d/2});
      if(after&&r()<0.3)smoke.cone(x,h+2,z,3.5+r()*3,16+r()*14,"#8b8b8b",7);
    }
  }
  for(var t=0;t<70;t++){
    var tx=-170+r()*340,tz=-150+r()*300;
    if(tx>-88&&tx<-52)continue;
    tree(b,tx,tz,1+r()*0.9,after);
  }
  if(after){ /* abstract rubble at street edges + smoke columns */
    for(var q=0;q<46;q++){
      var qx=-150+r()*300,qz=-130+r()*260;
      b.box(qx,0.5,qz,2+r()*3.4,0.8+r(),2+r()*3,"#6a655c",r()*1.4);
    }
    [[-30,-60],[40,-70],[-6,90],[90,40],[-110,-20]].forEach(function(p){
      smoke.cone(p[0],4,p[1],9,54,"#7d7d7d",8);
    });
  }
  /* people at locations (abstract figures) */
  var coats=["#5a6b7a","#7a5a4e","#4e6e5e","#6e5a7a","#8a7a4e"];
  HIRO_LOCS.forEach(function(l,i){
    person(b,l.x+2.4,l.z+2.2,coats[i%coats.length]);
    if(i%2===0)person(b,l.x-2.6,l.z+3.4,coats[(i+2)%coats.length]);
    beacon(b,l.x,l.z,after?"#e6dcc4":"#f0c46c");
  });
  var markers=HIRO_LOCS.map(function(l){
    return {id:l.id,name:l.name,x:l.x,y:23,z:l.z,done:false};
  });
  return {verts:b.data(),smoke:smoke.data(),markers:markers,colliders:colliders};
}

/* ---------- 廣島上空（B-29 接近） ---------- */
function buildHiroApproach(){
  var b=new B(),r=rng(450806);
  b.ground(0,0,2800,2800,-2,"#5d7a52");
  b.box(0,0,560,2800,2,760,"#2f6182");                        /* Inland Sea south */
  b.box(-120,0.4,60,64,1.4,900,"#3e6e8c",0.12);              /* Ota river */
  b.box(90,0.4,40,48,1.4,860,"#44748f",-0.08);
  b.box(300,0.4,80,40,1.4,800,"#3e6e8c",0.2);
  for(var i=0;i<30;i++){                                     /* mountains north */
    var x=-750+i*52,z=-430-Math.sin(i*0.7)*70-r()*60;
    b.cone(x,0,z,120+r()*80,130+r()*130,i%2?"#4c6e50":"#587a58",7);
  }
  for(var j=0;j<12;j++)b.cone(-640+j*30,0,-160+j*36,80+r()*50,80+r()*70,"#527452",7);
  /* city cluster around origin */
  for(var n=0;n<420;n++){
    var a=r()*Math.PI*2,rad=Math.pow(r(),0.6)*330;
    var x=Math.cos(a)*rad*1.15,z=Math.sin(a)*rad*0.82-10;
    if(x>-160&&x<-80)continue;if(x>60&&x<120)continue;
    var h=7+r()*22*(1-rad/420);
    b.box(x,h/2,z,10+r()*14,h,10+r()*14,
      ["#d8cbb2","#c9bda0","#b7a888","#cfc4ae"][n%4],r()*0.7);
  }
  /* Aioi Bridge + castle landmarks */
  b.box(-100,3,-40,110,3,10,"#a7b0b6");
  b.box(-120,3,-72,10,3,54,"#a7b0b6");
  b.box(-30,9,-150,44,18,36,"#e8e2d2");
  b.roof(-30,18,-150,50,9,42,"#3f5a52");
  beacon(b,-100,-40,"#f0c46c");
  var markers=[
    {id:"aioi",name:"相生橋（決策點）",x:-100,y:70,z:-40,done:false},
    {id:"castle",name:"廣島城",x:-30,y:52,z:-150,done:false},
    {id:"kamiyacho",name:"紙屋町",x:0,y:44,z:30,done:false}
  ];
  return {verts:b.data(),markers:markers,colliders:[]};
}

window.Scenes3D={buildOahu:buildOahu,buildHiroCity:buildHiroCity,
  buildHiroApproach:buildHiroApproach,HIRO_LOCS:HIRO_LOCS};
})();
