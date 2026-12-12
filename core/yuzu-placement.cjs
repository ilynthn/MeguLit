// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// A Switch title shares its emulator executable (and user layer) with every
// other title. Version and row identity are checked in YuzuGuestText.h.
// These offsets in the game's 960 x 540 canvas apply to its ADV window only.
const layouts=new Map([
 ['01005F700DC56000',{text:[48,54,25.6,32],name:[92,-12,24,24]}]
]);
const NAME=91000001;
function options(title){
 if(!layouts.has(title))return [];
 const byTitle=key=>({
  read:d=>Array.isArray(d[key])&&d[key].includes(title),
  write:(on,d)=>({[key]:on?[...new Set([...(d[key]||[]),title])]: (d[key]||[]).filter(t=>t!==title)})
 });
 return [['text',byTitle('yuzuTextTitles')],['name',byTitle('yuzuNameTitles')]];
}
function settings(h){
 const d=h.profile?.draw;
 if(!d||(!d.yuzuTextTitles?.length&&!d.yuzuNameTitles?.length)||!h.hidingWanted||h.preflight||h.ownTextFn?.()!==true)return;
 const titles={};
 for(const title of layouts.keys()){
  let roles='';
  if(d.yuzuTextTitles?.includes(title))roles+='t';
  if(h.namePlateHideWanted()&&d.yuzuNameTitles?.includes(title))roles+='n';
  if(roles)titles[title]=roles;
 }
 if(Object.keys(titles).length)return titles;
}
function sync(h){
 const titles=settings(h),key=titles?JSON.stringify(titles):'';
 if((h.guestSettings||'')===key)return;
 h.guestSettings=key;
 if(h.process)h.send({type:'profile',...h.bridgeProfile()});
}
function measure(m){
 const table=layouts.get(m.title),name=m.role==='n';
 if(!table||(!name&&m.role!=='t')||!Array.isArray(m.view)||m.view.length!==6||!m.view.every(Number.isInteger))return;
 const [w,h,left,top,width,height]=m.view;
 if(w<320||h<180||w>16384||h>16384||left<0||top<0||width<w*.75||height<h*.75||left+width>w||top+height>h)return;
 const {x,y,rows,text}=m;
 if(!Number.isInteger(x)||!Number.isInteger(y)||!Array.isArray(rows)||rows.length!==3||!rows.every(n=>Number.isInteger(n)&&n>=0&&n<=24)||
    !rows[0]||(!rows[1]&&rows[2])||(name&&(rows[1]||rows[0]>6))||typeof text!=='string'||[...text].length!==rows[0]+rows[1]+rows[2])return;
 const scale=Math.min(width/960,height/540),ox=left+(width-960*scale)/2,oy=top+(height-540*scale)/2;
 const [dx,dy,cell,step]=name?table.name:table.text,rects=[];
 for(let i=0;i<3;i++)for(let j=0;j<rows[i];j++){
  const u=x+dx+j*cell,v=y+dy+i*step;
  if(u<0||v<0||u+cell>960||v+cell>540)return;
  rects.push([ox+u*scale,oy+v*scale,cell*scale,cell*scale].map(Math.round));
 }
 return {rects,sw:w,sh:h};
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
function reset(h){
 const page=h.guestPage;
 if(!page)return;
 h.guestPage=null;
 if(page.hidden)dialog(h,true);
 else for(const role of ['t','n'])if(page[role])takeDown(h,role);
}
function receive(h,m){
 if(m?.reset)return reset(h);
 const page=h.guestPage;
 if(typeof m?.history==='boolean'){
  if(!page||page.title!==m.title||page.hidden===m.history)return;
  page.hidden=m.history;
  if(page.hidden){
   dialog(h,false);
   for(const role of ['t','n'])if(page[role])takeDown(h,role);
  }else{
   const enabled=settings(h)?.[page.title];
   for(const role of ['t','n']){
    if(!enabled?.includes(role))delete page[role];
    else if(page[role])show(h,page[role]);
   }
   dialog(h,true);
  }
  return;
 }
 if(m?.role!=='n'&&m?.role!=='t')return;
 if(m.clear){
  if(!page?.[m.role]||(m.title&&page.title!==m.title))return;
  delete page[m.role];
  if(!page.hidden)takeDown(h,m.role);
  if(!page.t&&!page.n&&!page.hidden)h.guestPage=null;
  return;
 }
 const layout=measure(m);
 if(!layout||!settings(h)?.[m.title]?.includes(m.role))return;
 if(page&&page.title!==m.title)reset(h);
 const current=h.guestPage??={title:m.title,hidden:false};
 const {rects,sw,sh}=layout;
 const item=current[m.role]=m.role==='n'
  ?{type:'hookGlyphExtra',id:NAME,kind:'n',state:'placed',text:m.text,rects,canvas:[sw,sh]}
  :{type:'hookCharRects',engine:'yuzu',role:'line',text:m.text,rects,sw,sh,hidden:true};
 if(!current.hidden)show(h,item);
}
module.exports={options,settings,sync,measure,receive,reset};
