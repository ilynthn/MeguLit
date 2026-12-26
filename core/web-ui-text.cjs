// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (owner: 「我不希望看到任何游戏原文在对话框，只希望看到我们 MeguLit 的」; web engines). With draw.webUiHide the
   web engine layers (core/text-paths-web.cjs for TyranoScript's DOM, core/text-paths-rpgm.cjs for RPG Maker MV/MZ's canvas)
   hide the speaker's name and the choices together with the dialogue while the original is hidden, and report them as
   ToMe_CHARS UI records with hidden=1 and one box per character (docs/engine-draw-protocol.md).

   Such a record is not an annotation beside visible text (core/engine-draw.cjs UiTracker -> art-text): nothing of the game is
   left to annotate. It is drawn by the reader in place, through the channel the font layer's blanked names and options use:
   state.hookGlyphExtras -> OverlayPlacement.extras -> the reader's textPlaceExtra (in the dialogue's style) and its choice
   overlay (readings and translation under each option, the click area stays the game's own). The boxes are the page's
   device pixels; the surface is the page itself (m<sw>x<sh>), which OverlayPlacement scales to the client.

   A group (role + the id's part before ':') is one snapshot, as for UiTracker: a record with another line number replaces
   the group's items, an empty one clears it. A record the game drew itself (hidden=0) takes the group's drawn items back and
   goes on to the annotation path as before. */
const ROLES={name:'n',choice:'o',log:'b'};
const BASE=910000000;

function state(h){return h.webUiText??={groups:new Map(),pending:new Map(),ids:new Map(),next:1,choices:false,options:new Map(),offered:false};}
/* 2026-12-22 (塩味の夢の中（在咸味的梦中）, TyranoScript: the game clears its message for a choice, the reader hid with the line and took
   its surface away, so the page never hid the choices nor reported them) the page's choices are choices on screen, hidden yet or not:
   the reader stays shown while they are (hookPlacedChoices, services/reader.cjs), as for options an engine placed on its canvas */
function choicesOn(h){return h.webUiText?.choices===true||h.n2system?.options===true;}
function placed(h){const on=choicesOn(h)||Object.values(h.state?.hookGlyphExtras||{}).some(v=>v.kind==='o'&&Array.isArray(v.rects));
 if(on!==(h.state?.hookPlacedChoices===true))h.notify?.({hookPlacedChoices:on});}
const grant=(h,key)=>require('./profiles/index.cjs').get(h.profile,key,false)===true;
/* KEMCO's Unity message component (draw.kemcoSprites, native/unitytext/MeguLitUnityText.Kemco.cs) hides its name plate and offered
   choices with the line and reports them the same way, one box per character; for Unity records that switch is the grant */
const kemco=(h,rec)=>rec.engine==='unity'&&grant(h,'draw.kemcoSprites');
const choiceGrant=(h,rec)=>rec?.engine==='unity'?kemco(h,rec):['draw.webChoiceHide','draw.webUiHide'].some(key=>grant(h,key));
const groupOf=rec=>rec.role+':'+(String(rec.id||'').includes(':')?String(rec.id).split(':')[0]:'');
/* 2026-12-22 (塩味の夢の中（在咸味的梦中）: the options were drawn in place without readings or translation) with the choice grant the
   hidden options are the choice list of the reader's choice overlay (readings and translation under each), as Naninovel's measured
   buttons are (core/naninovel-ui-source.cjs): the list is set before their boxes go out, which come back through OverlayPlacement's
   placeChoiceBoxes (HookNative.choiceBoxes), and it goes with the snapshot. */
function offer(h,S){
 /* review of #2684: a choice the game's script matched (its group, jump targets: HookNative.requestChoices) is the script's: the
    page's boxes reach it through choiceBoxes, matched by text; its lists are not rebuilt from the page */
 if(!S.offered&&(h.choiceScriptItems?.length||h.state?.hookChoices?.scriptGroup===true))return;
 const texts=[...S.options.values()];
 if(texts.length){h.naninovelOptions=texts;h.choiceOptions=texts;h.choiceDisplayOptions=texts;h.choiceScriptItems=null;h.choice??=h.newChoiceCapture?.();S.offered=true;}
 else if(S.offered){S.offered=false;h.clearChoices?.('web choices gone');}
}
function idOf(S,key){let id=S.ids.get(key);if(!id){id=BASE+S.next++;S.ids.set(key,id);}return id;}

/* one placeable entry, or null when a box is missing for any character (a guessed place is worse than none). An option keeps the
   colour the game gives it (accent): the reader draws it so on the game's own button, and the font size the page set (emBox) */
function entry(rec,id){
 const chars=[...String(rec.text||'')].filter(c=>c!=='\n'),rects=Array.isArray(rec.rects)?rec.rects:[];
 const sw=Math.round(Number(rec.sw)),sh=Math.round(Number(rec.sh));
 if(!chars.length||chars.length!==rects.length||chars.length>200||!(sw>0&&sh>0))return null;
 const space='m'+sw+'x'+sh,kind=ROLES[rec.role],dots=[];
 for(let i=0;i<chars.length;i++){const r=rects[i];if(!Array.isArray(r)||r.length<4||!r.every(Number.isFinite)||!(r[2]>0&&r[3]>0))return null;
  dots.push({i,ch:chars[i],h:Math.max(1,Math.round(r[3])),b:0,a:Math.max(1,Math.round(r[2])),x:0,y:0,s:0,k:kind,path:'web',at:{x:Math.round(r[0]),y:Math.round(r[1]),space}});}
 const accent=kind==='o'&&/^#[0-9a-f]{6}$/i.test(rec.color||'')?{accent:rec.color.toLowerCase()}:{},em=require('./text-paths.cjs').emBox(rec);
 /* an option's own box (the row the game lets the player pick: RPG Maker's item rect, Tyrano's button), in the page's pixels */
 const own=kind==='o'&&Array.isArray(rec.box)&&rec.box.length===4&&rec.box.every(Number.isFinite)&&rec.box[2]>0&&rec.box[3]>0?{box:rec.box.slice(),boxSpace:[sw,sh]}:{};
 return kind==='b'?{id,kind,text:chars.join(''),rects,canvas:[sw,sh]}:{id,kind,text:chars.join(''),dots,...accent,...(em?{emBox:em}:{}),...own};
}

function apply(h,change){
 const all={...(h.state?.hookGlyphExtras||{})};change(all);
 h.state={...h.state,hookGlyphExtras:all};h.emit({type:'hookGlyphExtra',state:'web'});
}
function drop(h,S,group){
 const g=S.groups.get(group);if(!g||!g.ids.size)return false;
 const ids=[...g.ids];g.ids.clear();apply(h,all=>{for(const id of ids)delete all[id];});return true;
}

/* 2026-12-25 (RPG Maker MZ on a real machine: moving the cursor redraws the whole choice list. Its six options were taken back and
   put again one record at a time, some 50 ms each in the reader: the list blinked with every key, and stood on the screen for a third of a
   second after the game had closed it) the page says how many items its snapshot has (of): they are taken together, once, and a
   snapshot that says what is already drawn changes nothing. */
function whole(h,S,group,line,rows,choice){
 const next=new Map();for(const r of rows){const id=idOf(S,group+'|'+String(r.id||'')),e=entry(r,id);if(e)next.set(id,e);}
 const old=[...(S.groups.get(group)?.ids||[])],all=h.state?.hookGlyphExtras||{};
 S.groups.set(group,{line,ids:new Set(next.keys())});
 const gone=old.filter(id=>!next.has(id)),lost=choice&&S.offered&&!h.choiceOptions;
 if(choice){S.options=new Map([...next].map(([id,e])=>[id,e.text]));offer(h,S);}
 if(gone.length||lost||[...next].some(([id,e])=>JSON.stringify(all[id])!==JSON.stringify(e)))
  apply(h,all=>{for(const id of gone)delete all[id];for(const[id,e]of next)all[id]=e;});
 return next.size;
}

/* true when the record was taken (a hidden name / choice): the caller does not annotate it */
function receive(h,rec){
 if(!rec||!ROLES[rec.role])return false;
 const log=rec.role==='log';
 if(!(log?['web','unity','rpgm','krkr']:['web','rpgm']).includes(rec.engine)&&!(!log&&kemco(h,rec)))return false;
 // KAG has its own page signal. A clipped or empty page still covers the dialogue.
 const signal=log&&rec.engine!=='krkr';
 const S=state(h),group=groupOf(rec),line=Number(rec.line)||0;
 let g=S.groups.get(group);
 const choice=rec.role==='choice'&&choiceGrant(h,rec);
 if(rec.of>1&&rec.hidden===true){
  let P=S.pending.get(group);if(!P||P.line!==line)S.pending.set(group,P={line,rows:new Map()});
  P.rows.set(String(rec.id||''),rec);if(P.rows.size<rec.of)return true;
  S.pending.delete(group);if(rec.role==='choice'){S.choices=true;placed(h);}
  if(whole(h,S,group,line,[...P.rows.values()],choice)&&signal)require('./engine-log.cjs').receive(h,'ToMe_ENGINE_LOG engine='+rec.engine+' ev=open');
  return true;
 }
 S.pending.delete(group);
 if(!g||g.line!==line){if(g)drop(h,S,group);if(choice)S.options.clear();g={line,ids:new Set()};S.groups.set(group,g);}
 if(rec.role==='choice'){S.choices=!!String(rec.text||'');placed(h);}
 if(rec.hidden!==true){
  drop(h,S,group);if(choice){S.options.clear();offer(h,S);}
  if(signal)require('./engine-log.cjs').receive(h,'ToMe_ENGINE_LOG engine='+rec.engine+' ev=close');
  /* with the choice grant a choice the game still draws is about to be hidden and drawn in place: never annotated beside */
  return log||rec.role==='choice'&&choiceGrant(h,rec);
 }
 const id=idOf(S,group+'|'+String(rec.id||'')),e=entry(rec,id);
 if(choice){if(e)S.options.set(id,e.text);else S.options.delete(id);offer(h,S);}
 if(!e){if(g.ids.delete(id))apply(h,all=>{delete all[id];});return true;}
 g.ids.add(id);
 if(signal)require('./engine-log.cjs').receive(h,'ToMe_ENGINE_LOG engine='+rec.engine+' ev=open');
 apply(h,all=>{if(e.kind==='n')for(const[k,v]of Object.entries(all))if(v.kind==='n'&&Number(k)!==id)delete all[k];all[id]=e;});
 return true;
}

/* the page went away (reader stopped, another process): every drawn item is taken back */
function reset(h){
 const S=h.webUiText;if(!S)return;h.webUiText=null;
 const ids=[...S.groups.values()].flatMap(g=>[...g.ids]);if(ids.length)apply(h,all=>{for(const id of ids)delete all[id];});
 if(S.choices)placed(h);
 if(S.offered)h.clearChoices?.('web page gone');
}

/* a row this module placed (not one of the font layer's) */
const owns=id=>Number(id)>=BASE;

module.exports={receive,reset,entry,choicesOn,placed,owns,ROLES};
