/* ===== UX 引導：資訊分頁（一次顯示一個面板，新情報有提示點） ===== */
(function(){
"use strict";
function bar(group){ return document.querySelector('[data-tabs="'+group+'"]'); }
function panels(group){
  return document.querySelectorAll('[data-tabs-panel="'+group+'"]');
}
function show(group,tab){
  var b=bar(group); if(!b) return;
  b.querySelectorAll("[data-tab]").forEach(function(btn){
    var on=btn.getAttribute("data-tab")===tab;
    btn.setAttribute("aria-selected",on?"true":"false");
    if(on){ var d=btn.querySelector(".tab-dot"); if(d) d.hidden=true; }
  });
  panels(group).forEach(function(p){
    p.hidden=p.getAttribute("data-tab-panel")!==tab;
  });
}
function notify(group,tab){
  var b=bar(group); if(!b) return;
  var btn=b.querySelector('[data-tab="'+tab+'"]');
  if(!btn || btn.getAttribute("aria-selected")==="true") return;
  var d=btn.querySelector(".tab-dot"); if(d) d.hidden=false;
}
document.querySelectorAll("[data-tabs]").forEach(function(b){
  var group=b.getAttribute("data-tabs");
  b.querySelectorAll("[data-tab]").forEach(function(btn){
    btn.addEventListener("click",function(){ show(group,btn.getAttribute("data-tab")); });
  });
});
window.TabGuide={show:show,notify:notify};
})();
