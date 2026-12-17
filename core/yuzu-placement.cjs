// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// A Switch title shares its emulator executable (and user layer) with every
// other title. Version and row identity are checked in YuzuGuestText.h.
// Index by the guest title, never the host exe. Rebuild when Seed reloads.
const Seed=require('./profiles/seed.cjs');
const indexes=new WeakMap();
function layouts(){
 const seed=Seed.seeds();
 if(indexes.has(seed))return indexes.get(seed);
 const index=new Map();
 const tuple=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite);
 for(const game of seed.games){
  const p=game.ext?.yuzuPlacement,box=a=>tuple(a,4)&&a[2]>0&&a[3]>0;
  if(game.engine!=='yuzu'||!p||!/^[A-F0-9]{16}$/.test(p.title)||!tuple(p.canvas,2)||!p.canvas.every(n=>n>0)||!box(p.text))continue;
  /* lines: a method the game's diff names (draw.yuzuGuestMethods) draws each line from its own start, its rows broken by the
     line's own \n (薄桜鬼異聞 ベレジンスキーの魔女): text = the dialogue box's first cell, center = a centred line's middle */
  if(p.lines===true){if(p.center!==undefined&&!box(p.center))continue;}
  else if(![p.name,p.choice].every(box)||!Number.isFinite(p.choiceOffset)||typeof p.choiceSource!=='string'||!p.choiceSource)continue;
  index.set(p.title,p);
 }
 indexes.set(seed,index);
 return index;
}
const NAME=91000001,CHOICE=NAME+1;
function options(title){
 if(!layouts().has(title))return [];
 const lines=layouts().get(title).lines===true;
 const byTitle=key=>({
  read:d=>Array.isArray(d[key])&&d[key].includes(title),
  write:(on,d)=>({[key]:on?[...new Set([...(d[key]||[]),title])]: (d[key]||[]).filter(t=>t!==title)})
 });
 return lines?[['text',byTitle('yuzuTextTitles')]]:[['text',byTitle('yuzuTextTitles')],['name',byTitle('yuzuNameTitles')],['choice',byTitle('yuzuChoiceTitles')]];
}
function settings(h){
 const d=h.profile?.draw;
 if(!d||(!d.yuzuTextTitles?.length&&!d.yuzuNameTitles?.length&&!d.yuzuChoiceTitles?.length)||!h.hidingWanted||h.preflight||h.ownTextFn?.()!==true)return;
 const titles={};
 for(const title of layouts().keys()){
  let roles='';
  if(d.yuzuTextTitles?.includes(title))roles+='t';
  if(h.namePlateHideWanted()&&d.yuzuNameTitles?.includes(title))roles+='n';
  if(d.yuzuChoiceTitles?.includes(title))roles+='o';
  if(roles)titles[title]=roles;
 }
 if(Object.keys(titles).length)return titles;
}
function bridgeSettings(h){
 const yuzuTitles=settings(h);
 if(!yuzuTitles)return;
 const sources={};
 for(const [title,roles] of Object.entries(yuzuTitles))if(roles.includes('o')&&layouts().get(title).choiceSource)sources[title]=layouts().get(title).choiceSource;
 return Object.keys(sources).length?{yuzuTitles,yuzuChoiceSources:sources}:{yuzuTitles};
}
function sync(h){
 const titles=bridgeSettings(h),key=titles?JSON.stringify(titles):'';
 if((h.guestSettings||'')===key)return;
 h.guestSettings=key;
 if(h.process)h.send({type:'profile',...h.bridgeProfile()});
}
/* the client and the emulator's render child in it: [w, h, left, top, width, height] -> the canvas origin and scale */
function viewOf(view,canvas){
 if(!Array.isArray(view)||view.length!==6||!view.every(Number.isInteger))return;
 const [w,h,left,top,width,height]=view;
 if(w<320||h<180||w>16384||h>16384||left<0||top<0||width<w*.75||height<h*.75||left+width>w||top+height>h)return;
 const [cw,ch]=canvas,scale=Math.min(width/cw,height/ch);
 return {w,h,scale,ox:left+(width-cw*scale)/2,oy:top+(height-ch*scale)/2};
}
/* a line of a lines table: the blanked string as the game got it (its markup is the source's: core/source-ruby.cjs), one cell per
   character on the rows its \n breaks; a centred line's rows are centred on table.center */
function lineLayout(m){
 const table=layouts().get(m.title);
 if(table?.lines!==true||typeof m.text!=='string'||m.text.length>600||(m.center===true&&!table.center))return;
 const v=viewOf(m.view,table.canvas);
 if(!v)return;
 const rows=require('./source-ruby.cjs').extractSourceRuby(m.text,false,true).text.split('\n').map(r=>[...r]);
 if(rows.length>4||rows.some(r=>r.length>40)||!rows.some(r=>r.join('').trim()))return;
 const center=m.center===true,[x,y,cell,step]=center?table.center:table.text,[cw,ch]=table.canvas,rects=[];
 for(let i=0;i<rows.length;i++)for(let j=0;j<rows[i].length;j++){
  const u=center?x-cell*rows[i].length/2+j*cell:x+j*cell,t=center?y-step*rows.length/2+(step-cell)/2+i*step:y+i*step;
  if(u<0||t<0||u+cell>cw||t+cell>ch)return;
  rects.push([v.ox+u*v.scale,v.oy+t*v.scale,cell*v.scale,cell*v.scale].map(Math.round));
 }
 return {text:rows.map(r=>r.join('')).join(''),rects,sw:v.w,sh:v.h};
}
function measure(m){
 const table=layouts().get(m.title),name=m.role==='n',choice=m.role==='o';
 if(!table||table.lines===true||(!name&&!choice&&m.role!=='t'))return;
 const view=viewOf(m.view,table.canvas);
 if(!view)return;
 const {x,y,rows,text}=m;
 if(!Number.isInteger(x)||!Number.isInteger(y)||!Array.isArray(rows)||rows.length!==3||!rows.every(n=>Number.isInteger(n)&&n>=0&&n<=24)||
    !rows[0]||(!rows[1]&&rows[2])||(name&&(rows[1]||rows[0]>6))||typeof text!=='string'||[...text].length!==rows[0]+rows[1]+rows[2])return;
 const [cw,ch]=table.canvas,{scale,ox,oy}=view;
 const [dx,dy,cell,step]=choice?table.choice:name?table.name:table.text,rects=[];
 let startX=x+dx,startY=y+dy,size=cell;
 if(choice){
  // Unlike dialogue coordinates, x/y here identify the option and the
  // number of buttons. Use the same centred, non-paged list as the game.
  if(y<2||y>4||x<0||x>=y||rows[1]||rows[0]>14)return;
  size=step;
  startX=dx-size*rows[0]/2;
  startY=dy+cell*(x-table.choiceOffset*y)-size/2;
 }
 for(let i=0;i<3;i++)for(let j=0;j<rows[i];j++){
  const u=startX+j*size,v=startY+i*step;
  if(u<0||v<0||u+size>cw||v+size>ch)return;
  rects.push([ox+u*scale,oy+v*scale,size*scale,size*scale].map(Math.round));
 }
 return {rects,sw:view.w,sh:view.h};
}
// The log is a different game surface. Retain the confirmed dialogue only
// until the game explicitly clears it, including while the log is on top.
function takeDown(h,role){
 if(role==='n')h.glyphExtra({type:'hookGlyphExtra',id:NAME,state:'gone'});
 else if(h.guestLine)h.emit({type:'hookCharRects',engine:'yuzu',line:h.guestLine,text:'',rects:[],hidden:false,retire:true});
}
function show(h,item){
 if(item.type==='hookGlyphExtra')return h.glyphExtra(item);
 h.guestLine=(h.guestLine||0)+1;
 h.emit({...item,line:h.guestLine,at:h.now()});
}
function dialog(h,visible){
 h.emit({type:'hookDialog',engine:'yuzu',visible});
}
// Rows are received separately. The focus renderer may refresh them in
// any order, including while the game's history is covering the buttons.
// Undo stops new blanks immediately. The game keeps each already-rendered
// bitmap across history. Retain its original until the game actually draws
// it again (clear), including when a single button changes focus.
const canRestore=h=>!h.preflight&&h.ownTextFn?.()===true;
function choices(h,page,visible){
 for(const item of page.choices?.values()||[]){
  if(visible)show(h,item);
  else h.glyphExtra({type:'hookGlyphExtra',id:item.id,state:'gone'});
 }
}
function clearChoices(h,page){
 if(!page?.choices)return;
 if(!page.hidden&&!page.choicesOff)choices(h,page,false);
 delete page.choices;
 delete page.count;
}
function reset(h){
 const page=h.guestPage;
 if(!page)return;
 clearChoices(h,page);
 h.guestPage=null;
 if(page.hidden)dialog(h,true);
 else for(const role of ['t','n'])if(page[role])takeDown(h,role);
}
function receive(h,m){
 if(m?.reset)return reset(h);
 const page=h.guestPage;
 if(typeof m?.optionVisible==='boolean'){
  if(!page?.choices||page.title!==m.title||Boolean(page.choicesOff)===!m.optionVisible)return;
  page.choicesOff=!m.optionVisible;
  if(!page.hidden){
   if(m.optionVisible&&!canRestore(h))clearChoices(h,page);
   else choices(h,page,m.optionVisible);
  }
  return;
 }
 if(typeof m?.history==='boolean'||typeof m?.confirmation==='boolean'){
  if(!page||page.title!==m.title)return;
  // A confirmation can open on top of history. Closing only one window
  // must not re-enable the underlying line or its lookup targets.
  if(typeof m.history==='boolean')page.history=m.history;
  if(typeof m.confirmation==='boolean')page.confirmation=m.confirmation;
  const hidden=!!(page.history||page.confirmation);
  if(page.hidden===hidden)return;
  if(!hidden&&!canRestore(h))return reset(h);
  page.hidden=hidden;
  if(page.hidden){
   dialog(h,false);
   if(!page.choicesOff)choices(h,page,false);
   for(const role of ['t','n'])if(page[role])takeDown(h,role);
  }else{
   for(const role of ['t','n'])if(page[role])show(h,page[role]);
   if(!page.choicesOff)choices(h,page,true);
   dialog(h,true);
  }
  return;
 }
 if(!['t','n','o'].includes(m?.role))return;
 if(m.clear){
  if(!page||(m.title&&page.title!==m.title))return;
  if(m.role==='o'){
   if(m.x!=null){
    if(page.count!==m.y||!page.choices?.delete(m.x))return;
    if(!page.hidden&&!page.choicesOff)h.glyphExtra({type:'hookGlyphExtra',id:CHOICE+m.x,state:'gone'});
    if(page.choices.size)return;
   }
   clearChoices(h,page);
   page.choicesOff=false;
  }else if(page[m.role]){
   delete page[m.role];
   if(!page.hidden)takeDown(h,m.role);
  }
  if(!page.t&&!page.n&&!page.choices&&!page.hidden)h.guestPage=null;
  return;
 }
 if(m.restored===true){
  if(m.role==='t'&&layouts().has(m.title)&&!page?.t&&!page?.hidden&&canRestore(h)&&
     typeof m.text==='string'&&m.text.length<=72&&m.text.trim()&&!settings(h)?.[m.title]?.includes('t'))
   show(h,{type:'hookCharRects',engine:'yuzu',role:'line',text:m.text,rects:[],hidden:false,restored:true});
  return;
 }
 if(m.line===true){
  const layout=m.role==='t'&&lineLayout(m);
  if(!layout||!settings(h)?.[m.title]?.includes('t'))return;
  if(page&&page.title!==m.title)reset(h);
  const current=h.guestPage??={title:m.title,hidden:false};
  current.t={type:'hookCharRects',engine:'yuzu',role:'line',text:layout.text,rects:layout.rects,sw:layout.sw,sh:layout.sh,hidden:true,currentOnly:true};
  if(!current.hidden)show(h,current.t);
  return;
 }
 const layout=measure(m);
 if(!layout||!settings(h)?.[m.title]?.includes(m.role))return;
 if(page&&page.title!==m.title)reset(h);
 const current=h.guestPage??={title:m.title,hidden:false};
 const {rects,sw,sh}=layout;
 if(m.role==='o'){
  if(current.count!==m.y)clearChoices(h,current);
  current.count=m.y;
  const item={type:'hookGlyphExtra',id:CHOICE+m.x,kind:'o',state:'placed',text:m.text,rects,canvas:[sw,sh]};
  (current.choices??=new Map()).set(m.x,item);
  if(!current.hidden&&!current.choicesOff)show(h,item);
  return;
 }
 const item=current[m.role]=m.role==='n'
  ?{type:'hookGlyphExtra',id:NAME,kind:'n',state:'placed',text:m.text,rects,canvas:[sw,sh]}
  :{type:'hookCharRects',engine:'yuzu',role:'line',text:m.text,rects,sw,sh,hidden:true,currentOnly:true};
 if(!current.hidden)show(h,item);
}
module.exports={options,settings,bridgeSettings,sync,measure,lineLayout,receive,reset};
