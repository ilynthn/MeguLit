// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (owner: 「我不希望看到任何游戏原文在对话框，只希望看到我们 MeguLit 的」). The dialogue stream's write-back hides the
   line and nothing else: the speaker's name and the labels of a choice are text of their own. An engine hook that knows from
   the game's own script commands which text is which hands the engine blanks for it while the dialogue line is hidden and
   says, through HookBridge 'hookEngineText':
     ToMe_ENGINE_TEXT engine=<id> ev=text role=name|choice|log|probe id=<row> x= y= size= [canvas=<w>x<h>] [half=<advance>] [crop=<hidden top pixels>] [center=<screen w>x<h>] hidden=0|1 text=<the row>
     ToMe_ENGINE_TEXT engine=<id> ev=show id=<row> value=0|1     the row's layer was switched off or on (a menu, "hide window")
     ToMe_ENGINE_TEXT engine=<id> ev=focus id=<row> color=rrggbb|off   the game changed the highlighted option
     ToMe_ENGINE_TEXT engine=<id> ev=gone id=<row>               the row was removed
     ToMe_ENGINE_TEXT engine=<id> ev=picture id=<row> box=<x>,<y>,<w>,<h> canvas=<w>x<h>   an option that is a picture, its words painted in (below)
     ToMe_ENGINE_TEXT engine=<id> ev=kept id=<row> box=<x>,<y>,<w>,<h> canvas=<w>x<h> text=<the option>   an option the game goes on drawing itself: only its readings and translation are added
   x / y / size are pixels of the game's own canvas. A row the engine was handed blanks for (hidden=1) and that is switched on
   is drawn by the reader at that place, through the channel the font layer's names and options already use
   (HookNative.glyphExtra 'placed' -> OverlayPlacement.extras -> the reader's textPlaceExtra and the choice overlay). A row the
   engine drew itself (hidden=0: the hide is off, a skip) is never drawn a second time. The role probe is only written to the
   trace: that is how a game's rows are found when it is adapted.

   The canvas is the hook's to say (canvas= on the row). An engine whose hook cannot know it registers a reader of the game's
   own files instead (canvasReader); without a canvas no row is placed.

   role=log (2026-12-08, docs/hide-layers.md "Backlog channel") is a row of the game's own backlog page; it is placed as kind b,
   one row per id, beside the names and options. Whether the backlog page is up is said apart (ToMe_ENGINE_LOG, core/engine-log.cjs).

   Nothing here is about one engine: the hook side decides what a row is (docs/engine-<name>-embed.md). */
/* rows kept per game process: a hook that never says gone (a build whose removal is not hooked, a crash between text and gone)
   cannot grow the table; the oldest row leaves, and leaves the screen */
const MAX=64;
const ID='[0-9A-Za-z._-]{1,23}';
const HEADER='^ToMe_ENGINE_TEXT engine=([a-z0-9]{2,12}) ev=';
const LINE=new RegExp(HEADER+'text role=(name|choice|log|probe) id=('+ID+') x=(-?\\d{1,6}) y=(-?\\d{1,6}) size=(\\d{1,3})'+
 '(?: canvas=(\\d{3,5})x(\\d{3,5}))?(?: half=(\\d{1,3}))?(?: crop=(\\d{1,3}))?(?: center=(\\d{3,5})x(\\d{3,5}))?'+
 ' hidden=([01]) text=([^\\u0000-\\u001f]{1,200})$','u');
const CHANGE=new RegExp(HEADER+'(?:(show) id=('+ID+') value=([01])|(gone) id=('+ID+')|(focus) id=('+ID+') color=([0-9a-f]{6}|off))$');
const PICTURE=new RegExp(HEADER+'picture id=('+ID+') box=(-?\\d{1,6}),(-?\\d{1,6}),(\\d{1,5}),(\\d{1,5}) canvas=(\\d{3,5})x(\\d{3,5})$');
const KEPT=new RegExp(PICTURE.source.slice(0,-1).replace('ev=picture','ev=kept')+' text=([^\\u0000-\\u001f]{1,200})$','u');
const screen=(w,h)=>w>=320&&w<=8192&&h>=240&&h<=8192;
function parse(line){
 const s=String(line||''),m=LINE.exec(s);
 if(!m){
  const p=PICTURE.exec(s);
  if(p)return screen(+p[7],+p[8])&&+p[5]>0&&+p[6]>0?{engine:p[1],ev:'picture',id:p[2],box:p.slice(3,7).map(Number),canvas:[+p[7],+p[8]]}:null;
  const k=KEPT.exec(s);
  if(k)return screen(+k[7],+k[8])&&+k[5]>0&&+k[6]>0?{engine:k[1],ev:'kept',id:k[2],box:k.slice(3,7).map(Number),canvas:[+k[7],+k[8]],text:k[9]}:null;
  const c=CHANGE.exec(s);if(!c)return null;
  if(c[2])return {engine:c[1],ev:'show',id:c[3],shown:c[4]==='1'};
  if(c[5])return {engine:c[1],ev:'gone',id:c[6]};
  return {engine:c[1],ev:'focus',id:c[8],accent:c[9]==='off'?'':'#'+c[9]};
 }
 const [,engine,role,id,x,y,em,w,h,halfWidth,cut,sw,sh,hidden,text]=m;
 const size=Number(em),advance=Number(halfWidth),crop=Number(cut);
 if(w&&!screen(+w,+h)||sw&&(!w||!screen(+sw,+sh)))return null;
 if(halfWidth&&!(advance>0&&advance<=size)||cut&&!(role==='log'&&crop>0&&crop<size))return null;
 return {engine,ev:'text',role,id,x:Number(x),y:Number(y),size,hidden:hidden==='1',text,
  ...(w?{canvas:[+w,+h]}:{}),...(advance?{advance}:{}),...(crop?{cropTop:crop/size}:{}),...(sw?{center:[+sw,+sh]}:{})};
}
/* engine id -> (game folder) => [w, h] | null, for an engine whose hook does not say the canvas */
const readers=new Map();
function canvasReader(engine,read){if(typeof read==='function')readers.set(String(engine),read);else readers.delete(String(engine));}
/* one box per character on the canvas: a character of the row's size, half as wide when it is half-width */
const half=c=>{const p=c.codePointAt(0);return p<0x80||p>=0xff61&&p<=0xff9f;};
function boxes(t){let x=t.x;return [...t.text].map(c=>{const w=half(c)?t.advance??t.size/2:t.size,r=[x,t.y,w,t.size];x+=w;return r;});}
function state(h){return h.engineTextRows??={rows:new Map(),ids:new Map(),next:1,placed:new Set(),pictures:new Map(),kept:new Map(),canvas:new Map(),folder:null};}
function readCanvas(h,S,engine){
 const folder=h.profileInput?.folder||null;
 if(S.folder!==folder){S.folder=folder;S.canvas.clear();}
 if(!S.canvas.has(engine)){let c=null;try{c=folder&&readers.has(engine)?readers.get(engine)(folder):null;}catch{}
  c=Array.isArray(c)&&screen(c[0],c[1])?[c[0],c[1]]:null;S.canvas.set(engine,c);h.trace?.(engine+' canvas '+(c?c.join('x'):'unknown'));}
 return S.canvas.get(engine);
}
/* the numeric id of a row in the extras table: above the font layer's own ids and the Artemis layers (900000000+), one per
   engine row for this process */
function idOf(S,key){let id=S.ids.get(key);if(!id){id=910000000+S.next++;S.ids.set(key,id);}return id;}
/* 2026-12-24 (クナド国記（久那土国记）, CMVS: a choice of one option was drawn in place without its translation) in a game nobody calibrated whose
   engine reports its text (draw.engineBody), the option rows are the choice on screen, one alone as well: guessing from the text streams needs
   two. The list is set before the boxes go out, which come back through OverlayPlacement's placeChoiceBoxes (HookNative.choiceBoxes) and open
   the reader's choice overlay (readings and translation under each option); it goes with the rows. */
function offer(h,S,engine){
 S.options=true;/* this engine reports its options: the picture is not searched for them (core/choice-look.cjs) */
 if(h.profile?.engine!==engine||!require('./engine-body.cjs').asked(h.profile))return;
 const texts=[...S.rows.values()].filter(t=>t.engine===engine&&t.role==='choice'&&t.hidden&&t.shown&&t.text.trim()).map(t=>t.text);
 if(texts.length){h.engineOptions=h.choiceOptions=h.choiceDisplayOptions=texts;h.choiceScriptItems=null;h.choice??=h.newChoiceCapture?.();}
 else if(h.engineOptions)h.clearChoices?.('the engine took its options away');
}
/* 2026-12-25 (S39, LiveMaker: two options without readings and translation) options that are pictures: the game holds no text of them, the
   engine says only where each one stands. The reader's window side reads the words off those places (PageLocator RequestPictures) and they are
   the options, with the place of their letters; the pictures stay the game's. Read again while one of them is not readable yet (fading in),
   and shown only when every one was read. */
const TRIES=3,AGAIN=2500;
function readPictures(h,S,tries=TRIES){
 clearTimeout(S.pictureTimer);const all=[...S.pictures.values()];
 if(!all.length||!tries||!require('./engine-body.cjs').asked(h.profile))return;
 S.pictureTimer=setTimeout(()=>{h.trace?.('choice pictures asked '+JSON.stringify(all.map(p=>p.box)));h.readChoicePictures?.(all.map(p=>p.box),all[0].canvas);S.pictureTimer=setTimeout(()=>readPictures(h,S,tries-1),AGAIN);S.pictureTimer.unref?.();},tries===TRIES?60:0);
 S.pictureTimer.unref?.();
}
function picturesRead(h,m){
 const S=h.engineTextRows,items=Array.isArray(m.items)?m.items:[],n=S?.pictures.size||0;
 h.trace?.('choice pictures '+String(m.status||'')+' '+items.length+'/'+n+' '+JSON.stringify(items.map(i=>i.text)));
 if(!n||items.length!==n)return;
 clearTimeout(S.pictureTimer);
 h.engineOptions=h.choiceOptions=h.choiceDisplayOptions=items.map(i=>String(i.text));h.choiceScriptItems=null;h.choice??=h.newChoiceCapture?.();
 h.choiceBoxes({...m,drawn:true});/* the boxes are the letters the player sees: a reading stays off them (choice-overlay.js rubyRows) */
}
/* options the game goes on drawing: all of a menu are said in one go, so they are shown together */
function keptChanged(h,S){
 clearImmediate(S.keptTimer);
 S.keptTimer=setImmediate(()=>{
  const all=[...S.kept.values()].filter(k=>/[\u3041-\u30ff\u3400-\u9fff]/.test(k.text));
  if(!all.length||!require('./engine-body.cjs').asked(h.profile)){if(S.keptShown){S.keptShown=false;h.clearChoices?.('the engine took its options away');}return;}
  S.keptShown=true;h.engineOptions=h.choiceOptions=h.choiceDisplayOptions=all.map(k=>k.text);h.choiceScriptItems=null;h.choice??=h.newChoiceCapture?.();
  h.choiceBoxes({status:'found',missed:[],drawn:true,sw:all[0].canvas[0],sh:all[0].canvas[1],items:all.map(({text,box:[x,y,w,g]})=>({text,x0:x,y0:y,x1:x+w,y1:y+g}))});
 });
}
/* the row is removed: its text leaves the screen and its id is free */
function drop(h,S,key){
 const t=S.rows.get(key);S.rows.delete(key);if(t?.role==='choice')offer(h,S,t.engine);
 const id=S.ids.get(key);if(id===undefined)return;
 S.ids.delete(key);if(S.placed.delete(id))h.glyphExtra({type:'hookGlyphExtra',state:'gone',id});
}
function publish(h,S,key){
 const t=S.rows.get(key);if(!t)return;
 const id=idOf(S,key),c=t.canvas||readCanvas(h,S,t.engine);
 if(t.role==='choice')offer(h,S,t.engine);
 const show=t.role!=='probe'&&t.hidden&&t.shown&&c&&t.text.trim();
 if(!show){if(S.placed.delete(id))h.glyphExtra({type:'hookGlyphExtra',state:'gone',id});return;}
 S.placed.add(id);
 h.glyphExtra({type:'hookGlyphExtra',state:'placed',id,kind:t.role==='name'?'n':t.role==='log'?'b':'o',text:t.text,rects:boxes(t),canvas:c.slice(),...(t.center?{center:t.center}:{}),...(t.cropTop?{cropTop:t.cropTop}:{}),...(t.accent?{accent:t.accent}:{})});
}
function receive(h,line){
 const m=parse(line);if(!m)return;
 const body=(m.role==='probe'||m.ev!=='text')&&require('./engine-body-row.cjs').receive(h,m);
 const S=state(h),key=m.engine+':'+m.id;
 if(m.ev==='text'){
  if(m.role==='probe'){if(body)return;h.trace?.(m.engine+' row '+m.id+' at '+m.x+','+m.y+' size '+m.size+': '+m.text.slice(0,60));return;}
  const old=S.rows.get(key);S.rows.delete(key);/* said again: the newest */
  S.rows.set(key,{...m,shown:old?old.shown:true});
  while(S.rows.size>MAX)drop(h,S,S.rows.keys().next().value);
 }else if(m.ev==='focus'){const t=S.rows.get(key);if(t?.role!=='choice'||t.accent===m.accent)return;t.accent=m.accent;}
 else if(m.ev==='show'){const t=S.rows.get(key);if(!t)return;t.shown=m.shown;}
 else if(m.ev==='picture'){S.options=true;if(S.pictures.size<12||S.pictures.has(key))S.pictures.set(key,m);readPictures(h,S);return;}
 else if(m.ev==='kept'){if(S.kept.size<12||S.kept.has(key))S.kept.set(key,m);keptChanged(h,S);return;}
 else{if(S.kept.delete(key)){keptChanged(h,S);return;}if(S.pictures.delete(key)){readPictures(h,S);if(!S.pictures.size&&h.engineOptions)h.clearChoices?.('the engine took its options away');}drop(h,S,key);return;}
 publish(h,S,key);
}
/* another process is bound, or the engine started over: no row is left */
function reset(h){
 require('./engine-body-row.cjs').reset(h);
 const S=h.engineTextRows;if(!S)return;
 clearTimeout(S.pictureTimer);clearImmediate(S.keptTimer);
 for(const id of S.placed)h.glyphExtra({type:'hookGlyphExtra',state:'gone',id});
 h.engineTextRows=null;if(h.engineOptions)h.clearChoices?.('another process');
}
/* A menu can remove an explicitly hidden name before a cached frame returns.
   Keep the row in this owner. A later native name always takes precedence. */
function rememberName(h,engine){
 const s=h.engineTextRows;
 if(!s)return;
 const names=[...s.rows].filter(([key,t])=>t.engine===engine&&t.role==='name'&&s.placed.has(s.ids.get(key)));
 if(names.length!==1)return;
 const [key,t]=names[0];
 return ()=>{
  if(h.engineTextRows!==s||s.rows.size)return;
  s.rows.set(key,t);publish(h,s,key);
  return ()=>{if(h.engineTextRows===s&&s.rows.get(key)===t)drop(h,s,key);};
 };
}
/* the canvas of the running game for an engine whose rows do not say it */
const canvasOf=(h,engine)=>readCanvas(h,state(h),engine);
module.exports={receive,picturesRead,canvasOf,reset,parse,boxes,canvasReader,rememberName,MAX};
