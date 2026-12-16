/* ===== 原生 WebGL 低多邊形 3D 引擎（自包含、無外部資源） ===== */
(function(){
"use strict";
function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
function hex(c){return [parseInt(c.slice(1,3),16)/255,parseInt(c.slice(3,5),16)/255,parseInt(c.slice(5,7),16)/255];}
function shade(col,f){return [clamp(col[0]*f,0,1),clamp(col[1]*f,0,1),clamp(col[2]*f,0,1)];}

/* ---- 幾何建造器 ---- */
function Builder(){this.v=[];}
Builder.prototype.tri=function(a,b,c,color){
  var ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
  var nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
  var len=Math.sqrt(nx*nx+ny*ny+nz*nz)||1;nx/=len;ny/=len;nz/=len;
  var light=0.62+0.38*Math.max(0,nx*0.45+ny*0.85+nz*0.3);
  var col=shade(typeof color==="string"?hex(color):color,light);
  var pts=[a,b,c];
  for(var i=0;i<3;i++)this.v.push(pts[i][0],pts[i][1],pts[i][2],col[0],col[1],col[2]);
};
Builder.prototype.quad=function(a,b,c,d,color){this.tri(a,b,c,color);this.tri(a,c,d,color);};
Builder.prototype.box=function(cx,cy,cz,w,h,d,color,rotY){
  var x=w/2,y=h/2,z=d/2,cs=Math.cos(rotY||0),sn=Math.sin(rotY||0),self=this;
  function P(px,py,pz){return [cx+px*cs+pz*sn,cy+py,cz-px*sn+pz*cs];}
  var A=P(-x,-y,-z),B=P(x,-y,-z),C=P(x,-y,z),D=P(-x,-y,z);
  var E=P(-x,y,-z),F=P(x,y,-z),G=P(x,y,z),H=P(-x,y,z);
  self.quad(E,F,G,H,color);            /* top */
  self.quad(D,C,B,A,color);            /* bottom */
  self.quad(A,B,F,E,color);            /* north */
  self.quad(C,D,H,G,color);            /* south */
  self.quad(B,C,G,F,color);            /* east */
  self.quad(D,A,E,H,color);            /* west */
};
Builder.prototype.roof=function(cx,cy,cz,w,h,d,color,rotY){
  var x=w/2,z=d/2,cs=Math.cos(rotY||0),sn=Math.sin(rotY||0),self=this;
  function P(px,py,pz){return [cx+px*cs+pz*sn,cy+py,cz-px*sn+pz*cs];}
  var A=P(-x,0,-z),B=P(x,0,-z),C=P(x,0,z),D=P(-x,0,z),R1=P(-x,h,0),R2=P(x,h,0);
  self.quad(A,B,R2,R1,color);self.quad(C,D,R1,R2,color);
  self.tri(B,C,R2,color);self.tri(D,A,R1,color);
};
Builder.prototype.cone=function(cx,cy,cz,r,h,color,seg){
  seg=seg||8;var top=[cx,cy+h,cz];
  for(var i=0;i<seg;i++){
    var a1=i/seg*Math.PI*2,a2=(i+1)/seg*Math.PI*2;
    this.tri([cx+Math.cos(a1)*r,cy,cz+Math.sin(a1)*r],
             [cx+Math.cos(a2)*r,cy,cz+Math.sin(a2)*r],top,color);
  }
};
Builder.prototype.cyl=function(cx,cy,cz,r,h,color,seg){
  seg=seg||8;
  for(var i=0;i<seg;i++){
    var a1=i/seg*Math.PI*2,a2=(i+1)/seg*Math.PI*2;
    var p1=[cx+Math.cos(a1)*r,cy,cz+Math.sin(a1)*r],p2=[cx+Math.cos(a2)*r,cy,cz+Math.sin(a2)*r];
    var p3=[p2[0],cy+h,p2[2]],p4=[p1[0],cy+h,p1[2]];
    this.quad(p1,p2,p3,p4,color);
    this.tri([cx,cy+h,cz],p4,p3,color);
  }
};
Builder.prototype.ground=function(cx,cz,w,d,y,color){
  this.quad([cx-w/2,y,cz-d/2],[cx+w/2,y,cz-d/2],[cx+w/2,y,cz+d/2],[cx-w/2,y,cz+d/2],color);
};
Builder.prototype.data=function(){return new Float32Array(this.v);};

/* ---- 矩陣 ---- */
function ident(){return [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];}
function mul(a,b){var o=new Array(16);for(var c=0;c<4;c++)for(var r=0;r<4;r++){
  o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];}return o;}
function persp(fov,asp,n,f){var t=1/Math.tan(fov/2);return [t/asp,0,0,0,0,t,0,0,0,0,(f+n)/(n-f),-1,0,0,2*f*n/(n-f),0];}
function lookAt(e,c,up){
  var zx=e[0]-c[0],zy=e[1]-c[1],zz=e[2]-c[2],zl=Math.hypot(zx,zy,zz)||1;zx/=zl;zy/=zl;zz/=zl;
  var xx=up[1]*zz-up[2]*zy,xy=up[2]*zx-up[0]*zz,xz=up[0]*zy-up[1]*zx,xl=Math.hypot(xx,xy,xz)||1;xx/=xl;xy/=xl;xz/=xl;
  var yx=zy*xz-zz*xy,yy=zz*xx-zx*xz,yz=zx*xy-zy*xx;
  return [xx,yx,zx,0,xy,yy,zy,0,xz,yz,zz,0,
    -(xx*e[0]+xy*e[1]+xz*e[2]),-(yx*e[0]+yy*e[1]+yz*e[2]),-(zx*e[0]+zy*e[1]+zz*e[2]),1];
}
function trans(x,y,z){var m=ident();m[12]=x;m[13]=y;m[14]=z;return m;}
function rotX(a){var c=Math.cos(a),s=Math.sin(a);return [1,0,0,0,0,c,s,0,0,-s,c,0,0,0,0,1];}
function rotY(a){var c=Math.cos(a),s=Math.sin(a);return [c,0,-s,0,0,1,0,0,s,0,c,0,0,0,0,1];}
function rotZ(a){var c=Math.cos(a),s=Math.sin(a);return [c,s,0,0,-s,c,0,0,0,0,1,0,0,0,0,1];}

var VS="attribute vec3 p;attribute vec3 c;uniform mat4 mvp;uniform vec3 cam;varying vec3 vc;varying float vd;"+
"void main(){vc=c;vec4 wp=vec4(p,1.0);vd=distance(cam,p);gl_Position=mvp*wp;}";
var FS="precision mediump float;varying vec3 vc;varying float vd;"+
"uniform vec3 fog;uniform vec2 fogRange;uniform float alpha;"+
"void main(){float f=smoothstep(fogRange.x,fogRange.y,vd);gl_FragColor=vec4(mix(vc,fog,f),alpha);}";

function planeGeometry(big){
  var b=new Builder(),s=big?1.35:1;
  b.box(0,0,0,2.2*s,2.2*s,17*s,"#9aa7ad");                 /* fuselage */
  b.box(0,0.15*s,-9.6*s,1.7*s,1.7*s,2.6*s,"#aeb9bf");     /* nose */
  b.box(0,1.25*s,-6.4*s,1.8*s,0.8*s,3.2*s,"#33414f");     /* cockpit */
  b.box(0,-0.2*s,-1.2*s,21*s,0.45*s,3.4*s,"#8b979e");     /* wing */
  b.box(0,0.5*s,8.2*s,7.5*s,0.4*s,2.2*s,"#8b979e");       /* tail wing */
  b.box(0,2.1*s,8.4*s,0.4*s,3.6*s,2.4*s,"#7e8b92");       /* fin */
  [-7.6,-3.4,3.4,7.6].forEach(function(x){
    b.box(x*s,-0.55*s,-3.1*s,1.15*s,1.15*s,3.4*s,"#6e7a81");
    b.box(x*s,-0.55*s,-5.0*s,3.1*s,0.18*s,0.18*s,"#2c343a");
    b.box(x*s,-0.55*s,-5.0*s,0.18*s,3.1*s,0.18*s,"#2c343a");
  });
  if(big)b.box(0,-1.35*s,0.6*s,1.5*s,0.7*s,4.6*s,"#7e8b92"); /* bomb bay fairing */
  return b.data();
}

function create(opts){
  var canvas=opts.canvas;
  var gl=null;
  try{gl=canvas.getContext("webgl",{antialias:true})||canvas.getContext("experimental-webgl");}catch(e){}
  if(!gl)return null;
  function shader(type,src){var sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(sh));return sh;}
  var prog;
  try{
    prog=gl.createProgram();
    gl.attachShader(prog,shader(gl.VERTEX_SHADER,VS));
    gl.attachShader(prog,shader(gl.FRAGMENT_SHADER,FS));
    gl.linkProgram(prog);
    if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw new Error("link");
  }catch(e){return null;}
  gl.useProgram(prog);
  var aP=gl.getAttribLocation(prog,"p"),aC=gl.getAttribLocation(prog,"c");
  var uMVP=gl.getUniformLocation(prog,"mvp"),uCam=gl.getUniformLocation(prog,"cam"),
      uFog=gl.getUniformLocation(prog,"fog"),uFogR=gl.getUniformLocation(prog,"fogRange"),
      uAlpha=gl.getUniformLocation(prog,"alpha");
  gl.enable(gl.DEPTH_TEST);

  var sceneBuf=gl.createBuffer(),smokeBuf=gl.createBuffer(),planeBuf=gl.createBuffer();
  var sceneCount=0,smokeCount=0,planeData=planeGeometry(opts.bigPlane);
  gl.bindBuffer(gl.ARRAY_BUFFER,planeBuf);
  gl.bufferData(gl.ARRAY_BUFFER,planeData,gl.STATIC_DRAW);

  var st={x:0,y:10,z:0,yaw:0,pitch:0,roll:0,pitchVis:0,speed:0,throttle:0.6,
          paused:false,active:false,lookYaw:0,lookPitch:0,autopilot:true};
  var scene={markers:[],colliders:[]};
  var keys={},joy={x:0,y:0,on:false},held={};
  var raf=null,lastT=0,hudT=0;

  function setScene(sc,start){
    scene=sc||scene;
    gl.bindBuffer(gl.ARRAY_BUFFER,sceneBuf);
    gl.bufferData(gl.ARRAY_BUFFER,sc.verts,gl.STATIC_DRAW);
    sceneCount=sc.verts.length/6;
    if(sc.smoke&&sc.smoke.length){
      gl.bindBuffer(gl.ARRAY_BUFFER,smokeBuf);
      gl.bufferData(gl.ARRAY_BUFFER,sc.smoke,gl.STATIC_DRAW);
      smokeCount=sc.smoke.length/6;
    }else smokeCount=0;
    if(start){st.x=start.x;st.y=start.y;st.z=start.z;st.yaw=start.yaw||0;
      st.pitch=start.pitch||0;st.lookYaw=0;st.lookPitch=0;st.roll=0;st.pitchVis=0;}
    buildLabels();
  }
  var labelEls=[];
  function buildLabels(){
    opts.labelsEl.innerHTML="";labelEls=[];
    (scene.markers||[]).forEach(function(m){
      var el=document.createElement("span");el.className="label3d";el.textContent=m.name;
      opts.labelsEl.appendChild(el);labelEls.push({m:m,el:el});
    });
  }
  function refreshLabels(){
    labelEls.forEach(function(o){o.el.classList.toggle("done",!!o.m.done);o.el.textContent=o.m.name;});
  }

  /* ---- 輸入 ---- */
  function onKey(down){
    return function(ev){
      if(!st.active)return;
      var k=ev.key.toLowerCase();
      if(["arrowup","arrowdown","arrowleft","arrowright"," "].indexOf(k)>=0)ev.preventDefault();
      keys[k]=down;
    };
  }
  var kd=onKey(true),ku=onKey(false);
  document.addEventListener("keydown",kd);
  document.addEventListener("keyup",ku);

  var joyEl=opts.joyEl,knob=joyEl.querySelector(".knob");
  function joyMove(ev){
    var r=joyEl.getBoundingClientRect();
    var dx=(ev.clientX-(r.left+r.width/2))/(r.width/2);
    var dy=(ev.clientY-(r.top+r.height/2))/(r.height/2);
    var len=Math.hypot(dx,dy);if(len>1){dx/=len;dy/=len;}
    joy.x=dx;joy.y=dy;
    knob.style.transform="translate(calc(-50% + "+(dx*34)+"px),calc(-50% + "+(dy*34)+"px))";
  }
  joyEl.addEventListener("pointerdown",function(ev){joy.on=true;joyEl.setPointerCapture(ev.pointerId);joyMove(ev);ev.preventDefault();});
  joyEl.addEventListener("pointermove",function(ev){if(joy.on)joyMove(ev);});
  function joyEnd(){joy.on=false;joy.x=0;joy.y=0;knob.style.transform="translate(-50%,-50%)";}
  joyEl.addEventListener("pointerup",joyEnd);
  joyEl.addEventListener("pointercancel",joyEnd);

  var drag=null;
  canvas.addEventListener("pointerdown",function(ev){drag={x:ev.clientX,y:ev.clientY};canvas.setPointerCapture(ev.pointerId);});
  canvas.addEventListener("pointermove",function(ev){
    if(!drag)return;
    var dx=ev.clientX-drag.x,dy=ev.clientY-drag.y;drag={x:ev.clientX,y:ev.clientY};
    if(opts.mode==="walk"){st.yaw+=dx*0.005;st.pitch=clamp(st.pitch-dy*0.004,-0.9,0.9);}
    else{st.lookYaw=clamp(st.lookYaw+dx*0.004,-1.2,1.2);st.lookPitch=clamp(st.lookPitch-dy*0.003,-0.6,0.6);}
  });
  canvas.addEventListener("pointerup",function(){drag=null;});
  canvas.addEventListener("pointercancel",function(){drag=null;});

  if(opts.pauseBtn)opts.pauseBtn.addEventListener("click",function(){
    st.paused=!st.paused;opts.pauseBtn.textContent=st.paused?"▶ 繼續":"⏸ 暫停";
  });
  if(opts.exitBtn)opts.exitBtn.addEventListener("click",function(){if(opts.onExit)opts.onExit();});
  if(opts.interactBtn)opts.interactBtn.addEventListener("click",function(){if(opts.onInteract)opts.onInteract();});
  function syncAutopilotBtn(){
    if(!opts.autopilotBtn)return;
    opts.autopilotBtn.textContent=st.autopilot?"🧭 自動導航：開":"🧭 自動導航：關";
    opts.autopilotBtn.classList.toggle("toggle-on",st.autopilot);
    opts.autopilotBtn.setAttribute("aria-pressed",st.autopilot?"true":"false");
  }
  if(opts.autopilotBtn)opts.autopilotBtn.addEventListener("click",function(){
    st.autopilot=!st.autopilot;syncAutopilotBtn();updateHud();
  });
  if(opts.skipBtn)opts.skipBtn.addEventListener("click",function(){if(opts.onSkip)opts.onSkip();});
  var toastTimer=null;
  function toast(text){
    if(!opts.toastEl)return;
    opts.toastEl.textContent=text;opts.toastEl.hidden=false;
    if(toastTimer)clearTimeout(toastTimer);
    toastTimer=setTimeout(function(){opts.toastEl.hidden=true;},3600);
  }
  function targetInfo(){
    if(!opts.target)return null;
    var t=opts.target(st);if(!t)return null;
    var dx=t.x-st.x,dz=t.z-st.z;
    t.dist=Math.hypot(dx,dz);
    var desired=Math.atan2(dx,-dz);
    var rel=desired-st.yaw;
    while(rel>Math.PI)rel-=Math.PI*2;
    while(rel<-Math.PI)rel+=Math.PI*2;
    t.rel=rel;t.desired=desired;
    return t;
  }

  function input(){
    var ix=joy.x,iy=joy.y;
    if(keys["a"]||keys["arrowleft"])ix-=1;
    if(keys["d"]||keys["arrowright"])ix+=1;
    if(keys["w"]||keys["arrowup"])iy-=1;
    if(keys["s"]||keys["arrowdown"])iy+=1;
    return {x:clamp(ix,-1,1),y:clamp(iy,-1,1)};
  }

  function step(dt){
    var inp=input();
    if(opts.mode==="flight"){
      if(opts.throttleEl)st.throttle=Number(opts.throttleEl.value)/100;
      var turn=inp.x,climb=-inp.y;
      var tgt=targetInfo();
      if(st.autopilot&&tgt&&Math.abs(turn)<0.18){
        /* 自動導航：玩家不操控時輕輕朝目標修正方向，玩家推搖桿即以玩家為準 */
        st.yaw+=clamp(tgt.rel,-0.4*dt,0.4*dt);
        turn=clamp(tgt.rel*1.4,-0.7,0.7);
      }else{
        st.yaw+=turn*0.62*dt;
      }
      if(st.autopilot&&tgt&&tgt.y!==undefined&&Math.abs(climb)<0.18){
        var dy=tgt.y-st.y;
        if(Math.abs(dy)>4)st.y=clamp(st.y+clamp(dy,-1,1)*(opts.climbRate||30)*0.45*dt,
          opts.minY||14,opts.maxY||320);
      }
      st.roll+=((-turn*0.55)-st.roll)*Math.min(1,dt*4);       /* 自動水平輔助 */
      st.pitchVis+=((climb*0.32)-st.pitchVis)*Math.min(1,dt*3.5);
      st.speed=(opts.minSpeed||26)+(opts.maxSpeed||80)*st.throttle;
      st.y=clamp(st.y+climb*(opts.climbRate||30)*dt,opts.minY||14,opts.maxY||320);
      st.x+=Math.sin(st.yaw)*st.speed*dt;
      st.z+=-Math.cos(st.yaw)*st.speed*dt;
    }else{
      var sp=keys["shift"]?11:6.2;
      var f=-inp.y,r=inp.x;
      var fx=Math.sin(st.yaw),fz=-Math.cos(st.yaw),rx=Math.cos(st.yaw),rz=Math.sin(st.yaw);
      var nx=st.x+(fx*f+rx*r)*sp*dt,nz=st.z+(fz*f+rz*r)*sp*dt;
      /* 碰撞：逐軸嘗試，不穿牆 */
      function blocked(x,z){
        var rad=0.75,list=scene.colliders||[];
        for(var i=0;i<list.length;i++){var c=list[i];
          if(x>c.x1-rad&&x<c.x2+rad&&z>c.z1-rad&&z<c.z2+rad)return true;}
        return false;
      }
      if(!blocked(nx,st.z))st.x=nx;
      if(!blocked(st.x,nz))st.z=nz;
      st.y=1.7;st.speed=Math.hypot(f,r)*sp;
    }
    var B=opts.bounds||500;
    st.x=clamp(st.x,-B,B);st.z=clamp(st.z,-B,B);
    if(opts.onTick)opts.onTick(dt,st);
    if(opts.onMarkerNear){
      (scene.markers||[]).forEach(function(m){
        var d=Math.hypot(st.x-m.x,st.z-m.z);
        if(d<(opts.markerRadius||60))opts.onMarkerNear(m,d,st);
      });
    }
  }

  function drawBuf(buf,count,mvp,cam,alpha){
    if(!count)return;
    gl.bindBuffer(gl.ARRAY_BUFFER,buf);
    gl.enableVertexAttribArray(aP);gl.enableVertexAttribArray(aC);
    gl.vertexAttribPointer(aP,3,gl.FLOAT,false,24,0);
    gl.vertexAttribPointer(aC,3,gl.FLOAT,false,24,12);
    gl.uniformMatrix4fv(uMVP,false,mvp);
    gl.uniform3fv(uCam,cam);
    gl.uniform1f(uAlpha,alpha);
    gl.drawArrays(gl.TRIANGLES,0,count);
  }

  function render(){
    var dpr=Math.min(window.devicePixelRatio||1,1.75);
    var w=Math.max(2,Math.floor(canvas.clientWidth*dpr)),h=Math.max(2,Math.floor(canvas.clientHeight*dpr));
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    gl.viewport(0,0,w,h);
    var sky=opts.sky||[0.55,0.68,0.78];
    gl.clearColor(sky[0],sky[1],sky[2],1);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform3fv(uFog,sky);
    gl.uniform2fv(uFogR,opts.fog||[260,950]);

    var cam,center;
    if(opts.mode==="flight"){
      var cy=st.yaw+st.lookYaw;
      var fx=Math.sin(cy),fz=-Math.cos(cy);
      cam=[st.x-fx*38,st.y+13+st.lookPitch*14,st.z-fz*38];
      center=[st.x+Math.sin(st.yaw)*58,st.y-6+st.lookPitch*30,st.z-Math.cos(st.yaw)*58];
    }else{
      cam=[st.x,1.7,st.z];
      var cp=Math.cos(st.pitch);
      center=[st.x+Math.sin(st.yaw)*cp*10,1.7+Math.sin(st.pitch)*10,st.z-Math.cos(st.yaw)*cp*10];
    }
    var proj=persp(opts.mode==="flight"?1.05:1.12,w/h,0.5,2400);
    var vp=mul(proj,lookAt(cam,center,[0,1,0]));
    drawBuf(sceneBuf,sceneCount,vp,cam,1);
    if(opts.mode==="flight"){
      var model=mul(trans(st.x,st.y,st.z),
                mul(rotY(-st.yaw),mul(rotX(st.pitchVis),rotZ(st.roll))));
      drawBuf(planeBuf,planeData.length/6,mul(vp,model),cam,1);
    }
    if(smokeCount){
      gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
      drawBuf(smokeBuf,smokeCount,vp,cam,0.34);
      gl.depthMask(true);gl.disable(gl.BLEND);
    }
    /* 地標標籤投影 */
    var cw=canvas.clientWidth,ch=canvas.clientHeight;
    labelEls.forEach(function(o){
      var m=o.m,x=m.x,y=m.y||14,z=m.z;
      var cx=vp[0]*x+vp[4]*y+vp[8]*z+vp[12];
      var cy2=vp[1]*x+vp[5]*y+vp[9]*z+vp[13];
      var cw2=vp[3]*x+vp[7]*y+vp[11]*z+vp[15];
      if(cw2<=0.1){o.el.style.display="none";return;}
      var sx=(cx/cw2*0.5+0.5)*cw,sy=(0.5-cy2/cw2*0.5)*ch;
      if(sx<-70||sx>cw+70||sy<-30||sy>ch+30){o.el.style.display="none";return;}
      o.el.style.display="block";o.el.style.left=clamp(sx,44,cw-44)+"px";o.el.style.top=clamp(sy,18,ch-18)+"px";
    });
  }

  function updateHud(){
    if(!opts.hudEl)return;
    var heading=((st.yaw*180/Math.PI)%360+360)%360;
    var html='<span class="obj">'+(opts.objective?opts.objective(st):"")+"</span>";
    var tgt=targetInfo();
    if(tgt){
      var distText=opts.formatDist?opts.formatDist(tgt.dist):Math.round(tgt.dist);
      var pct=tgt.progressPct!==undefined?clamp(tgt.progressPct,0,100):null;
      html+='<span class="target-bar">'+
        '<span class="target-arrow" style="transform:rotate('+(tgt.rel*180/Math.PI)+'deg)" aria-hidden="true">⬆</span>'+
        '<span class="target-main"><span class="target-name">目標：'+tgt.name+" · "+distText+"</span>"+
        '<span class="target-sub">'+(tgt.progressText||"跟住箭嘴方向飛")+
        (opts.mode==="flight"?(st.autopilot?" · 🧭 自動導航開":" · 自動導航關"):"")+"</span>"+
        (pct!==null?'<span class="target-progress"><i style="width:'+pct+'%"></i></span>':"")+
        "</span></span>";
    }
    if(opts.mode==="flight"){
      html+='<span class="hud-small">高度 <b>'+Math.round(st.y*(opts.altScale||30))+" 呎</b></span>"+
            '<span class="hud-small">速度 <b>'+Math.round(st.speed*(opts.speedScale||3.2))+" 節</b></span>"+
            '<span class="hud-small">航向 <b>'+String(Math.round(heading)).padStart(3,"0")+"°</b></span>";
    }else{
      html+='<span class="hud-small">位置 <b>'+(opts.placeName?opts.placeName(st):"街道")+"</b></span>"+
            '<span class="hud-small">方向 <b>'+["北","東北","東","東南","南","西南","西","西北"][Math.round(heading/45)%8]+"</b></span>";
    }
    if(opts.hudExtra)html+=opts.hudExtra(st);
    if(st.paused)html+="<span><b>已暫停</b></span>";
    opts.hudEl.innerHTML=html;
    if(opts.interactBtn&&opts.interactLabel){
      var lab=opts.interactLabel(st);
      opts.interactBtn.hidden=!lab;
      if(lab)opts.interactBtn.textContent=lab;
    }
  }

  function frame(t){
    if(!st.active)return;
    raf=requestAnimationFrame(frame);
    var dt=clamp((t-lastT)/1000,0,0.05);lastT=t;
    try{
      if(!st.paused)step(dt);
      render();
      hudT+=dt;if(hudT>0.12){hudT=0;updateHud();}
    }catch(e){/* 單幀錯誤不中斷遊戲 */}
  }

  return {
    state:st,
    setScene:setScene,
    refreshLabels:refreshLabels,
    open:function(){st.active=true;st.paused=false;lastT=performance.now();
      if(opts.pauseBtn)opts.pauseBtn.textContent="⏸ 暫停";
      updateHud();raf=requestAnimationFrame(frame);},
    close:function(){st.active=false;if(raf)cancelAnimationFrame(raf);keys={};joyEnd();},
    setPaused:function(p){st.paused=p;if(opts.pauseBtn)opts.pauseBtn.textContent=p?"▶ 繼續":"⏸ 暫停";updateHud();},
    configure:function(o){for(var k in o)opts[k]=o[k];syncAutopilotBtn();updateHud();},
    toast:toast,
    setAutopilot:function(on){st.autopilot=!!on;syncAutopilotBtn();updateHud();}
  };
}

window.Geo3D={Builder:Builder,clamp:clamp};
window.Stage3D={create:create};
})();
