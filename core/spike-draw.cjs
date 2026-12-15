// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// PC WAD dialogue only. The native side knows the displayed glyphs, the
// selected text stream remains the only source for the reader and history.
const engine='spikechunsoft';
function edition(p){
 const t=p?.draw?.engineTable;
 return p?.engine===engine&&t?.engine===engine&&[1,2].includes(t.dialogue)&&p.draw.roles===true?t.dialogue:0;
}
function current(h){
 if(!h.process||!h.hidingWanted||h.preflight||h.preferences?.hookHide===false||h.ownTextFn?.()!==true||
    !h.state.hookActive||['history','ocr'].includes(h.state.hookSourceOrigin))return '';
 const text=String(h.state.hookSource||'').replace(/[\r\n \t\u3000]/g,'');
 return text.length<=320&&!/[\u0000-\u001f\ud800-\udfff]/.test(text)?text:'';
}
// Same UTF-16 FNV-1a as the laid-out cells. No sentence or translation is
// written to the control file. The version table cannot supply its own tag.
function tag(text){
 let v=2166136261;
 for(let i=0;i<text.length;i++)v=Math.imul(v^text.charCodeAt(i),16777619);
 return (v>>>0).toString(16).padStart(8,'0');
}
function profile(h,p){
 const dialogue=edition(p);
 if(!dialogue)return p;
 const text=(p.draw.sourceHide&1)?current(h):'';
 return {...p,draw:{...p.draw,engineTable:{engine,dialogue,...(text?{tag:tag(text)}:{})}}};
}
function sync(h,pid){
 const starting=pid!==undefined;
 if(!starting)pid=h.gamePid();
 if(!pid||!edition(h.profile)||h.disposed||h.stopPending||h.stopError)return;
 if(!starting&&h.engineDraw?.pid===pid&&!h.engineDraw.transport.timer){
  const text=(h.sourceHideWanted()&1)?current(h):'';
  if(h.engineDraw.profile.draw.engineTable?.tag===(text?tag(text):undefined))return;
 }
 const draw=h.ensureEngineDraw(pid);
 draw.transport.flush(draw.cfg);
}
function receive(h,raw){
 if(!edition(h.profile)||typeof raw!=='string'||raw.length>420)return;
 const clear=/^ToMe_DRAWRUN engine=spikechunsoft clear=([1-9]\d{0,9})$/.exec(raw);
 if(clear){
  if(h.spikePending?.line===+clear[1])h.spikePending=null;
  if(h.spikeVisible!==+clear[1])return;
  h.spikeRetired=h.spikeVisible;h.spikeVisible=null;
  h.emit({type:'hookCharRects',engine,line:+clear[1],hidden:false,rects:[],text:'',retire:true});
  return;
 }
 const m=/^ToMe_DRAWRUN engine=spikechunsoft line=([1-9]\d{0,9}) tag=([a-f0-9]{8}) n=([1-9]\d{0,2}) at=(\d{1,3}) cells=([\d,;]+)$/.exec(raw);
 if(!m||!(h.sourceHideWanted()&1))return;
 const text=current(h),line=+m[1],n=+m[3],at=+m[4];
 if(!text||line<=(h.spikeRetired||0)||n>text.length||m[2]!==tag(text))return;
 const page=at?h.spikePending:{line,n,text,rects:[]};
 if(!page||page.line!==line||page.n!==n||page.text!==text||page.rects.length!==at)return;
 h.spikePending=null;
 for(const q of m[5].split(';')){
  if(!/^\d{1,3},\d{1,3},\d{1,3},\d{1,3}$/.test(q))return;
  const [x,y,w,height]=q.split(',').map(Number);
  if(!w||!height||x>=960||y>=544||w>128||height>128||page.rects.length>=n)return;
  page.rects.push([x,y,w,height]);
 }
 if(page.rects.length<n){h.spikePending=page;return;}
 h.spikeVisible=line;
 h.emit({type:'hookCharRects',engine,line,hidden:true,sw:960,sh:544,viewport:[0,0,0,0],
   text,rects:page.rects,...(n<text.length?{typing:true}:{})});
}
module.exports={edition,profile,sync,receive};
