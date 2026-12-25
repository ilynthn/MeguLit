// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* YU-RIS: the hidden message's characters where the engine put them (draw.yurisBody; native/megulithook/YurisBody.h).
   The glyph loop reports every character of the message it draws blank, with its pen on the game's canvas (layer origin +
   pen) and the font's cell: the body's characters become one ToMe_CHARS record at the game's own positions, so the reader
   draws the line where the game would have, from the first line, with no calibration.
   A script draws a character more than once (a shadow or an outline first, the glyph last) and draws the ruby readings
   with the same call (the name too, which stays the game's own: YurisMessageHide.h NameRuns): the last draw at a place is the glyph, and the body is the characters of the hook's line in
   order, in one layer and one font size. While the game is still typing the line, the part drawn so far goes out as a
   typing prefix (painting only, as RealLive: core/reallive-draw.cjs). */
const path=require('path');
const Profiles=require('./profiles/index.cjs');
const {formatChars}=require('./text-paths.cjs');
const RUN=/^ToMe_DRAWRUN engine=yuris body=(\d{1,10}) at=(\d{1,5}) layer=([0-9a-f]{1,8}) size=(\d{1,3}),(\d{1,3}) canvas=(\d{3,4}),(\d{3,4})(?: ink=([0-9a-f]{6}(?:,[0-9a-f]{6}){0,3}):([0-3]{1,16}))? pen=([-\d,;]{3,300}) text=([^\u0000-\u001f]{1,80})$/u;
const strip=s=>String(s||'').replace(/[\s　\u001f]/g,'');
const half=c=>/^[\x20-\x7e｡-ﾟ]$/.test(c);
function allowed(h){
 const d=h.profile?.draw;
 return h.profile?.engine==='yuris'&&d?.yurisBody===true&&d.yurisMessage===true&&h.hidingWanted===true;
}
/* the control file's table for a game whose profile asks for the positions: CG's instruction number and its X / Y arguments
   (this build's ysc.ybn) and the canvas (yscfg.ybn), read once a game. Data that does not say them: the key is off for this run */
function profile(h,p){
 if(p?.draw?.yurisBody!==true)return p;
 if(h.yurisBodyOff&&h.yurisBodyOff===h.identity)return Profiles.apply(p,{draw:{yurisBody:false}},'yuris-body-off');
 const exe=String(h.profileInput?.exe||'');
 if(!h.yurisTable||h.yurisTable.exe!==exe){
  let table=null;
  try{table=exe?require('../services/original-engines/yuris.cjs').drawTable(path.dirname(exe)):null;}catch{table=null;}
  h.yurisTable={exe,table};
  h.trace?.(table?'yuris body: CG='+table.cg+' X='+table.cgX+' Y='+table.cgY+' canvas='+table.canvas.join('x'):'yuris body off: the game data names no CG instruction with X / Y');
 }
 const t=h.yurisTable.table;
 if(!t)return Profiles.apply(p,{draw:{yurisBody:false}},'yuris-body-off');
 const own=p.draw.engineTable&&p.draw.engineTable.engine==='yuris'?p.draw.engineTable:{};
 return Profiles.apply(p,{draw:{engineTable:{...t,...own,engine:'yuris'}}},'yuris-body');
}
/* what the control file asks the hook for. The hook hides the message ahead of any answer; with another stream picked by hand the
   reader never gets the message, so the hook waits for an answer again and the game's text stays */
function drawn(h,p){
 const out=profile(h,p);
 if(out?.draw?.yurisBody!==true||!h.manualThread)return out;
 const picked=(h.state?.hookThreads||[]).find(t=>t.id===h.manualThread);
 return picked&&picked.name!=='EmbedYURISMessage'?Profiles.apply(out,{draw:{yurisBody:false}},'yuris-body-off'):out;
}
/* the middle of the cell is on the canvas (native/megulithook/YurisBody.h OnCanvas) */
const onCanvas=(c,[w,h])=>{const x=c.x+c.sx/2,y=c.y+c.sy/2;return x>=0&&y>=0&&x<w&&y<h;};
/* the draws of one message -> its glyph cells: a draw of the same character at (nearly) the same place replaces the earlier one */
function cells(draws){
 const out=[];
 for(const d of draws){
  const near=Math.max(2,Math.round(d.sx/5));
  const old=out.find(c=>c.ch===d.ch&&c.layer===d.layer&&c.sx===d.sx&&c.sy===d.sy&&Math.abs(c.x-d.x)<=near&&Math.abs(c.y-d.y)<=near);
  if(old)Object.assign(old,{x:d.x,y:d.y,ink:d.ink,under:old.ink&&old.ink!==d.ink?{ink:old.ink,x:old.x-d.x,y:old.y-d.y,twice:old.under?.ink===old.ink}:old.under});else out.push({...d});
 }
 return out;
}
/* the body's characters among the cells, in order: the first cell that is the body's first character names the layer and the
   font, every later one is the next character there. Returns the cells of the longest prefix of `body` */
function align(list,body){
 const chars=[...body];
 if(!chars.length)return [];
 let best=[];
 for(let start=0;start<list.length;start++){
  const first=list[start];
  if(first.ch!==chars[0])continue;
  const got=[first];
  for(let i=start+1;i<list.length&&got.length<chars.length;i++){
   const c=list[i];
   if(c.layer===first.layer&&c.sx===first.sx&&c.sy===first.sy&&c.ch===chars[got.length])got.push(c);
  }
  if(got.length>best.length)best=got;
  if(best.length===chars.length)break;
 }
 return best;
}
/* the line the hook delivered last, without its speaker: what the engine draws in the message layer */
function bodyOf(h,said=h.lastSource){
 const source=String(said||'');
 if(!source||source.length>2000)return '';
 let text=source;
 try{const sp=Profiles.loadEngine('yuris').splitSpeaker(source,'EmbedYURISMessage');if(sp&&sp.text)text=sp.text;}catch{}
 return strip(text);
}
/* A message can wait for a click in the middle (a pause command): the engine has drawn the first part, the reader has the whole line.
   Once nothing was drawn for PAUSE_MS the rest is set where the engine will most likely put it, so the line stands in the game's
   place, with its readings and its words to click; the engine's own positions replace it when the message is finished. Known from
   the drawn part: the start, the pitch. From the last message with two rows: the row height and the right edge; before one was seen,
   the margin on the right is the one on the left */
const PAUSE_MS=450;
const rowsOf=cells=>{const rows=[];for(const c of cells){const r=rows.at(-1);if(r&&Math.abs(r[0].y-c.y)<c.sy/2)r.push(c);else rows.push([c]);}return rows;};
function learnRows(h,got){
 const rows=rowsOf(got);
 if(rows.length>1)h.yurisRows={sx:got[0].sx,sy:got[0].sy,x:got[0].x,height:rows[1][0].y-rows[0][0].y,right:Math.max(...rows.slice(0,-1).map(r=>r.at(-1).x+r.at(-1).sx))};
}
function paused(h,page,got,body){
 const first=got[0],last=got.at(-1),rows=rowsOf(got),chars=[...body],own=h.yurisRows,known=own&&own.sx===first.sx&&own.sy===first.sy&&own.x===first.x?own:null;
 const wide=got.findIndex((c,i)=>i&&c.y===got[i-1].y&&!half(got[i-1].ch)),step=wide>0?got[wide].x-got[wide-1].x:first.sx;
 const height=rows.length>1?rows[1][0].y-rows[0][0].y:known?.height||Math.round(first.sy*1.4);
 const right=Math.max(known?.right||page.canvas[0]-first.x,...got.map(c=>c.x+c.sx));
 let x=last.x+(half(last.ch)?Math.round(step/2):step),y=last.y;
 const out=got.map(c=>({ch:c.ch,x:c.x,y:c.y}));
 for(const ch of chars.slice(got.length)){
  const w=half(ch)?Math.round(first.sx/2):first.sx;
  if(x+w>right){x=first.x;y+=height;}
  out.push({ch,x,y});x+=half(ch)?Math.round(step/2):step;
 }
 return out.map(c=>[c.x,c.y,half(c.ch)?Math.max(1,Math.round(first.sx/2)):first.sx,first.sy]);
}
function waited(h,page){
 if(h.yurisBody!==page||page.done||page.broken||page.lineAt!==h.lastSourceAt||!allowed(h))return;
 const body=bodyOf(h),got=body?align(cells(page.draws),body):[];
 if(!got.length||got.length>=[...body].length)return;
 page.guessed=true;
 const [sw,sh]=page.canvas;
 h.charRects(formatChars({engine:'yuris',line:page.serial,hidden:true,sw,sh,rects:paused(h,page,got,body),text:body}));
}
/* the colour the engine draws most of the line in. What it drew under it in another colour goes along: at the glyph's own place, or more
   than once, it is an outline; once and beside it, a shadow. Without either, dark text gets no outline here (draw.inkIsText) */
function colour(h,page,got){
 const count=new Map();
 for(const c of got)if(c.ink)count.set(c.ink,(count.get(c.ink)||0)+1);
 const ink=[...count].sort((a,b)=>b[1]-a[1])[0]?.[0],under=got.find(c=>c.ink===ink&&c.under)?.under,ring=under&&(under.twice||!under.x&&!under.y),key=h.lastSourceAt+'|'+ink+'|'+(under?.ink||'')+ring;
 if(!ink||page.ink===key)return;
 page.ink=key;
 h.emit({type:'lineStyleSample',text:h.lastSource,style:{fill:'#'+ink,alpha:1,own:true,...(ring?{edge:'#'+under.ink,edgeAlpha:1}:under?{shadow:'#'+under.ink,shadowAlpha:1,shadowX:under.x,shadowY:under.y}:{})},origin:'draw-yuris'});
}
function place(h){
 const page=h.yurisBody;
 // draws that came before their line did: the hook's last line is still the message before this one
 if(!page||page.broken||!page.draws.length||page.before===h.lastSourceAt||!allowed(h))return;
 const body=bodyOf(h);
 if(!body)return;
 const got=align(cells(page.draws),body);
 if(!got.length)return;
 // the line comes before its own draws (native/HookBridge.cs HandWhole): what is left of the message before it is no part of it, also where
 // both open with the same bracket
 if(page.body&&page.body!==body)return;page.body=body;
 if(got.some(c=>!onCanvas(c,page.canvas))){page.broken=true;return;}
 const text=[...body].slice(0,got.length).join('');
 const rects=got.map(c=>[c.x,c.y,half(c.ch)?Math.max(1,Math.round(c.sx/2)):c.sx,c.sy]);
 colour(h,page,got);
 h.yurisAt={serial:page.serial,x:got[0].x,y:got[0].y,canvas:page.canvas.join()};
 const key=text+'|'+rects.map(r=>r.join(',')).join(';');
 const done=got.length===[...body].length;
 if(page.sent===key&&page.done===done)return;
 page.sent=key;page.done=done;page.lineAt=h.lastSourceAt;
 const [sw,sh]=page.canvas;
 // A prefix is for painting only (core/reallive-draw.cjs): it never enters recognition, history or the hidden-line gate.
 clearTimeout(page.wait);
 if(!done){page.wait=setTimeout(()=>waited(h,page),PAUSE_MS);page.wait.unref?.();if(page.guessed)return;const part={type:'hookCharRects',engine:'yuris',line:page.serial,hidden:true,typing:true,sw,sh,viewport:[0,0,0,0],rects,text};
  /* 2026-12-25 (cloud run: after a scene change the reader stayed away until the sentence was typed out, 0.15 s) as HookNative.charRects does with a prefix */
  if(h.profile?.page?.rowsAsTyped===true)h.lineOnPage?.(part);
  h.emit(part);return;}
 learnRows(h,got);
 h.charRects(formatChars({engine:'yuris',line:page.serial,hidden:true,sw,sh,rects,text}));
}
/* the message being drawn now, whose line has not been taken yet, is this text and begins where the last placed line began */
function turnedTo(h,text){
 const page=h.yurisBody,was=h.yurisAt;
 if(!page||page.broken||!was||page.serial===was.serial||page.canvas.join()!==was.canvas||!allowed(h))return false;
 const first=align(cells(page.draws),bodyOf(h,text))[0];
 return !!first&&Math.abs(first.x-was.x)<=2&&Math.abs(first.y-was.y)<=2;
}
const OFF='ToMe_DRAWRUN engine=yuris body=off';
/* the hook read something at a character that cannot be its cell, its layer or its place, and stopped (YurisMessage.h LeaveBody). The
   game showed that the uncalibrated layer does not fit its build: the run's profile is made without it, as before the layer */
function left(h){
 if(h.profile?.draw?.yurisBody!==true||!h.identity||h.yurisBodyOff===h.identity)return;
 h.yurisBodyOff=h.identity;h.yurisBody=null;
 h.trace?.('yuris body off: this build keeps no positions where they are read');
 h.runFact?.(h.identity,'advice',false);
 h.drawSync?.();
}
function receive(h,raw){
 if(raw===OFF)return left(h);
 if(typeof raw!=='string'||raw.length>490||!allowed(h))return;
 const m=RUN.exec(raw);
 if(!m)return;
 const serial=Number(m[1]),at=Number(m[2]),sx=Number(m[4]),sy=Number(m[5]),canvas=[Number(m[6]),Number(m[7])];
 if(!serial||serial>0x7fffffff||sx<4||sy<4||canvas[0]<320||canvas[1]<240)return;
 if(!h.yurisBody||h.yurisBody.serial!==serial)h.yurisBody={serial,canvas,draws:[],broken:false,sent:'',done:false,before:h.yurisBody?.lineAt};
 const page=h.yurisBody;
 // told again from its first character: the message was shown and is hidden again while it stands there (native/megulithook/YurisRedraw.h)
 if(at===0&&page.draws.length)Object.assign(page,{draws:[],broken:false,sent:'',done:false,guessed:false});
 if(page.broken)return;
 // a record that does not continue the last one: part of this message's draws is missing, nothing of it is placed
 if(at!==page.draws.length||page.canvas[0]!==canvas[0]||page.canvas[1]!==canvas[1]){page.broken=true;return;}
 const pens=m[10].split(';'),chars=[...m[11]],inks=m[8]?.split(',');
 if(pens.length!==chars.length||page.draws.length+chars.length>4000){page.broken=true;return;}
 for(let i=0;i<pens.length;i++){
  const pen=/^(-?\d{1,5}),(-?\d{1,5})$/.exec(pens[i]);
  if(!pen){page.broken=true;return;}
  page.draws.push({ch:chars[i],x:Number(pen[1]),y:Number(pen[2]),sx,sy,layer:m[3],ink:inks?.[Number(m[9][i])]||''});
 }
 h.boxDrawn?.();
 place(h);
}
/* the hook delivered a line: draws that came before it (a line shown at once) are placed now */
function source(h){if(h.yurisBody&&!h.yurisBody.done)place(h);}
module.exports={profile,drawn,receive,source,turnedTo,cells,align,RUN};
