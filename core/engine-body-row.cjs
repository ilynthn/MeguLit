// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 (a game nobody calibrated, placement.engineBody): where the dialogue stands, from the engine's own text layers.
   The hook says every layer it lays a text out in, with the layer's place and character size (role=probe rows of
   core/engine-text-rows.cjs; draw.layerRoles gets "**=probe" from HookNative.layerRoleProfile). A probed text is never blanked and
   never drawn: the layer whose text is the line MeguLit was just given is the dialogue layer, and its place is the line's.

   - the row's text has to be the start of the line and at least half of it: a name, a button or an earlier page is not the line;
   - a layer that held a line before keeps its place for the next one when its text cannot be compared (a row only holds the
     first 200 bytes), never when that text is another one: on a page that keeps its earlier sentences the line starts lower
     down, and nothing here knows where;
   - the box runs from the layer's place to the same margin on the other side: the engine does not say how wide a layer is.
     A place in the right half of the canvas gives no box;
   - the dialogue layer switched off or removed (a menu, "hide window", the title after a reset) is said as the engine's own
     hookDialog, as core/artemis-dialog-layer.cjs does for a game whose window layer is declared. Only of a layer that held two
     lines in a row: one that happened to hold the words once (a caption, a preview) may go without taking the reader along. */
const SETTLE_MS=300,MAX=32,FULL=60;
const flat=s=>String(s||'').replace(/[\s\u200b\ufeff]/gu,'');
const on=h=>h.profile?.placement?.engineBody===true;
function state(h){return h.engineBodyRows??={rows:new Map(),id:null,lines:0,said:true,timer:null};}
function window(h,S,visible,engine){
 clearTimeout(S.timer);S.timer=null;
 if(S.said===visible)return;
 if(visible){S.said=true;h.emit({type:'hookDialog',engine,visible,settled:true});return;}
 S.timer=setTimeout(()=>{if(h.engineBodyRows!==S)return;S.said=false;h.emit({type:'hookDialog',engine,visible:false,settled:true});},SETTLE_MS);
 S.timer.unref?.();
}
/* one parsed row change (engine-text-rows.cjs parse) of a probed layer; true when it was one */
function receive(h,m){
 if(!on(h))return false;
 const S=state(h),key=m.engine+':'+m.id,old=S.rows.get(key);
 if(m.ev==='text'){
  S.rows.delete(key);S.rows.set(key,{...m,shown:old?old.shown:true});
  while(S.rows.size>MAX)S.rows.delete(S.rows.keys().next().value);
  if(key===S.id&&S.rows.get(key).shown)window(h,S,true,m.engine);
  return true;
 }
 if(!old)return false;
 if(m.ev==='gone')S.rows.delete(key);else if(m.ev==='show')old.shown=m.shown;else return true;
 if(key===S.id&&S.lines>1)window(h,S,m.ev==='show'&&m.shown,m.engine);
 return true;
}
/* the dialogue box of the line about to be shown, in canvas pixels {client,x,y,w,h}; null when no layer is known to hold it */
function layout(h,text,canvas){
 const S=on(h)?h.engineBodyRows:null,line=flat(text);if(!S||!line)return null;
 const rows=[...S.rows].filter(([,r])=>r.shown).reverse();
 const holds=r=>{const t=flat(r.text);return t&&line.startsWith(t)&&t.length*2>=line.length;};
 const hit=rows.find(([,r])=>holds(r))||rows.find(([key,r])=>key===S.id&&flat(r.text).length>=FULL&&line.startsWith(flat(r.text)));
 /* a line came although no layer is known to hold it: the reader is not kept away because of the last one's layer */
 if(!hit){window(h,S,true,rows[0]?.[1].engine||'engine-body');return null;}
 const [key,r]=hit;S.lines=key===S.id?S.lines+(line!==S.line):1;S.id=key;S.line=line;window(h,S,true,r.engine);
 const client=r.canvas||canvas(r.engine);
 if(!client||r.x<0||r.y<0||r.x*2>=client[0]||r.y+r.size>client[1])return null;
 return {client:client.slice(),x:r.x,y:r.y,w:client[0]-2*r.x,h:client[1]-r.y,size:r.size};
}
/* 2027-01-01 (S25, Artemis: 「クイックロードしますか？」 of the game's own box stood in the message window as the line for half a second): the engine
   has said which layer its message window writes in (the native hook's `learned ... line=<layer>`), and the words that came as a line stand,
   whole, in a layer of another window. They wait for the scene probe, which takes as long to see a page over the line. A page came, or the words
   left with their window: they were the game's own and are not read. Neither: this game has a second message window, the line is given and
   that window is not asked about again. Nothing is held before the message window is known. */
const ASIDE_MS=1500,rootOf=id=>String(id).split('.')[0];
function learned(h,engine,text){
 if(!on(h))return;
 const id=/(?:^| )line=([0-9A-Za-z._-]{1,23})(?: |$)/.exec(String(text))?.[1];state(h).home=id&&id!=='-'?{engine,root:rootOf(id)}:null;
}
const stands=(S,engine,line)=>[...S.rows.values()].find(r=>r.engine===engine&&r.shown&&!r.hidden&&flat(r.text)===line);
function aside(h,m,give){
 const S=on(h)?h.engineBodyRows:null;if(!S?.home||(m?.origin||'live')!=='live'||typeof m.text!=='string')return false;
 const held=S.aside,line=flat(m.text);if(held?.line===line)return true;
 const row=line?stands(S,S.home.engine,line):null,root=row&&rootOf(row.id);
 clearTimeout(held?.timer);S.aside=null;
 if(!row||root===S.home.root||S.windows?.has(root))return false;
 const mine=S.aside={line};h.trace?.('not the message window: '+row.id+' holds the words, they wait');
 mine.timer=setTimeout(()=>{
  if(h.engineBodyRows!==S||S.aside!==mine)return;S.aside=null;
  if(h.pageOver===true||h.sceneAway===true||!stands(S,row.engine,line)){h.trace?.('not the message window: a page of the game, not read');return;}
  (S.windows??=new Set()).add(root);give();
 },ASIDE_MS);mine.timer.unref?.();
 return true;
}
function reset(h){
 const S=h.engineBodyRows;h.engineBodyRows=null;if(!S)return;
 clearTimeout(S.timer);clearTimeout(S.aside?.timer);
 if(!S.said)h.emit({type:'hookDialog',engine:'engine-body',visible:true,settled:true});
}
module.exports={receive,layout,learned,aside,reset,SETTLE_MS,ASIDE_MS};
