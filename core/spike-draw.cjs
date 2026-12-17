// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// PC WAD dialogue only. The native side knows the displayed glyphs, the
// selected text stream remains the only source for the reader and history.
const engine='spikechunsoft';
function edition(p){
 const t=p?.draw?.engineTable;
 return p?.engine===engine&&t?.engine===engine&&[1,2].includes(t.dialogue)&&p.draw.roles===true?t.dialogue:0;
}
// The only text stream of these games cannot write back, so the controller
// never leaves its 'read' plan: with 隐藏游戏原文 on that plan is no read mode.
// `enabled` is the reader owning the text; the user's read mode is hookHide off.
function live(h){
 if(!h.process||h.enabled!==true||h.preflight||h.preferences?.hookHide===false||h.ownTextFn?.()!==true||
    !h.state.hookActive||['history','ocr'].includes(h.state.hookSourceOrigin))return '';
 return String(h.state.hookSource||'').replace(/[\r\n \t\u3000]/g,'');
}
function current(h){
 const text=live(h);
 return text.length<=320&&/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)&&!/[\u0000-\u001f\ud800-\udfff]/.test(text)?text:'';
}
// Same UTF-16 FNV-1a as the laid-out cells. No sentence or translation is
// written to the control file. The version table cannot supply its own tag.
function tag(text){
 let v=2166136261;
 for(let i=0;i<text.length;i++)v=Math.imul(v^text.charCodeAt(i),16777619);
 return (v>>>0).toString(16).padStart(8,'0');
}
// The game holds a new page back until the reader answers for it, so every
// sentence the reader owns gets an answer: tag = the reader draws it, keep =
// the game does (no kana, another language).
function answer(h,on){
 const text=on?live(h):'';
 return !text?{}:text===current(h)?{tag:tag(text)}:{keep:tag(text)};
}
function profile(h,p){
 const dialogue=edition(p);
 return dialogue?{...p,draw:{...p.draw,engineTable:{engine,dialogue,...answer(h,p.draw.sourceHide&1)}}}:p;
}
// Window binding already carries the executable hash. The library may finish
// resolving the profile after the bridge has read its initial control file.
// Publish only the verified version's table, never a sentence grant.
function start(h,pid){
 if(edition(h.profile))return sync(h,pid);
 const s=h.windowState;
 if(h.profile?.engine!=='unknown'||!s?.bound||Number(s.gameProcessId)!==pid||
    s.gameStarted!==h.target?.started||!s.gameStyleKey)return;
 const v=require('./profiles/seed.cjs').versionOf(String(s.gameStyleKey).toLowerCase());
 if(v?.engine!==engine||!edition({engine,draw:v.settings?.draw}))return;
 const draw=h.ensureEngineDraw(pid);
 draw.setProfile(profile({},{engine,draw:v.settings.draw}));
 draw.transport.flush(draw.cfg);
}
function sync(h,pid){
 const starting=pid!==undefined;
 if(!starting)pid=h.gamePid();
 if(!pid||!edition(h.profile)||h.disposed||h.stopPending||h.stopError)return;
 if(!starting&&h.engineDraw?.pid===pid&&!h.engineDraw.transport.timer){
  const next=answer(h,h.sourceHideWanted()&1),last=h.engineDraw.profile.draw.engineTable;
  if(last?.tag===next.tag&&last?.keep===next.keep)return;
 }
 const draw=h.ensureEngineDraw(pid);
 draw.transport.flush(draw.cfg);
}
function receive(h,raw){
 if(!edition(h.profile)||typeof raw!=='string'||raw.length>420)return;
 const clear=/^ToMe_DRAWRUN engine=spikechunsoft clear=([1-9]\d{0,9})$/.exec(raw);
 if(clear){
  if(h.spikePending?.line===+clear[1])h.spikePending=null;
  if(h.spikeVisible?.line!==+clear[1])return;
  h.spikeRetired=h.spikeVisible.line;h.spikeVisible=null;
  h.emit({type:'hookCharRects',engine,line:+clear[1],hidden:false,rects:[],text:'',retire:true});
  return;
 }
 const m=/^ToMe_DRAWRUN engine=spikechunsoft line=([1-9]\d{0,9}) tag=([a-f0-9]{8}) n=([1-9]\d{0,2}) at=(\d{1,3}) cells=([\d,;]+)$/.exec(raw);
 if(!m||!(h.sourceHideWanted()&1))return;
 const text=current(h),line=+m[1],n=+m[3],at=+m[4];
 if(!text||line<=(h.spikeRetired||0)||n>text.length||m[2]!==tag(text))return;
 const page=at?h.spikePending:{line,n,text,rects:[],cells:''};
 if(!page||page.line!==line||page.n!==n||page.text!==text||page.rects.length!==at)return;
 h.spikePending=null;
 for(const q of m[5].split(';')){
  if(!/^\d{1,3},\d{1,3},\d{1,3},\d{1,3}$/.test(q))return;
  const [x,y,w,height]=q.split(',').map(Number);
  if(!w||!height||x>=960||y>=544||w>128||height>128||page.rects.length>=n)return;
  // The PC port presents its 960×544 logical canvas in a 16:9 frame.
  // Keep fractional Y until the reader rounds to actual client pixels.
  page.rects.push([x,y*540/544,w,height*540/544]);
 }
 page.cells+=(at?';':'')+m[5];
 if(page.rects.length<n){h.spikePending=page;return;}
 // Only a fully assembled report can suppress a later retry. A real change
 // to the pen positions or the typewriter prefix still goes to the reader.
 const last=h.spikeVisible;
 if(last?.line===line&&last.text===text&&last.cells===page.cells)return;
 h.spikeVisible={line,text,cells:page.cells};
 h.emit({type:'hookCharRects',engine,line,hidden:true,reproject:true,sw:960,sh:540,viewport:[0,0,0,0],
   text,rects:page.rects,...(n<text.length?{typing:true}:{})});
}
// The adapter reports when the game clears a hidden page. Until then that
// line is on screen, whatever the game's other text streams carry.
function shown(h){return edition(h.profile)>0&&!!h.spikeVisible;}
module.exports={edition,profile,start,sync,receive,shown};
