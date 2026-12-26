// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Nitroplus N2System (装甲悪鬼村正（装甲恶鬼村正）; docs/engine-n2system.md). The observer in the game (native/megulithook/N2Text.h)
   reports what the engine keeps for a text block: the block's sprite as the script placed it (xf: its screen quad, and whether its
   font is a vertical one) and each paragraph's characters with their cells in the block's own image (par, ruby, end). Here the two
   are put together: a cell goes through the sprite's quad to the screen, so a vertical page (a block laid out as rows and turned a
   quarter) and a horizontal box come out of the same arithmetic. A paragraph is one sentence for the reader; the page keeps every
   paragraph until the engine wipes the block (clear), frees it (gone) or stops it (run=0: the backlog or a menu is open).
   A block is dialogue (talk=1) when its script waits for a click in it, whether the engine writes it to its backlog or not (some
   sixty paragraphs of 装甲悪鬼村正 are not logged), or when it is logged text of the text window that goes on by itself (a voiced
   prologue). Anything else is text of the screen and stays the game's own: not logged
   (the options of a choice, place names on a map) it is reported as a UI item and gets its translation beside it, logged (the
   captions of the save screen) it is left alone.
   The blocks also say whether there is dialogue on the screen at all (visible): the reader leaves with the text (the backlog, a
   menu, the player erasing the text window) and comes back with it, and what the picture looks like is not asked (windowKnown).
     ToMe_DRAWRUN engine=n2system on: ... | off: <why>
     ToMe_DRAWRUN engine=n2system xf id= v= a= log= talk= run= img=WxH pos=x,y scr=WxH q=<8 numbers>
     ToMe_DRAWRUN engine=n2system par id= line= at= n= hid= cells=x,y,w,h;... raw=<6 hex digits a character>
     ToMe_DRAWRUN engine=n2system ruby id= line= at= n= raw=...
     ToMe_DRAWRUN engine=n2system look id= line= sides= fill= side=
     ToMe_DRAWRUN engine=n2system end id= line= | clear id= | gone id= */
const {formatChars,rubyPairs}=require('./text-paths.cjs');
const Profiles=require('./profiles/index.cjs');
const WebUi=require('./web-ui-text.cjs');
const HEAD='ToMe_DRAWRUN engine=n2system ';
const INT='(-?\\d{1,6})',ID='(\\d{1,9})';
const XF=new RegExp('^xf id='+ID+' v=([01]) a=([01]) log=([01]) talk=([01]) run=([01]) img=(\\d{1,5})x(\\d{1,5}) pos='+INT+','+INT+' scr=(\\d{3,4})x(\\d{3,4}) q='+Array(8).fill(INT).join(',')+'$');
const PAR=new RegExp('^par id='+ID+' line='+ID+' at=(\\d{1,3}) n=(\\d{1,3}) hid=([01]) cells=([-\\d,;]{7,360}) raw=((?:[0-9a-f]{6}){1,12})$');
const RUBY=new RegExp('^ruby id='+ID+' line='+ID+' at=(\\d{1,3}) n=(\\d{1,3}) raw=((?:[0-9a-f]{6}){1,40})$');
const LOOK=new RegExp('^look id='+ID+' line='+ID+' sides=([0-9a-f]{4}) fill=([0-9a-f]{6}) side=([0-9a-f]{6})$');
const END=new RegExp('^end id='+ID+' line='+ID+'$'),DROP=new RegExp('^(clear|gone) id='+ID+'$');
const MAX=600,MAXBLOCKS=512;
const sjis=new TextDecoder('shift_jis');
const lead=b=>b>=0x81&&b<=0x9f||b>=0xe0&&b<=0xfc;
const one=(...b)=>sjis.decode(Uint8Array.from(b));
/* the engine's character numbers: a single byte, a Shift_JIS pair, or two bytes in the upper and the lower half: a pair again
   (the punctuation a vertical font draws in its own place) or two single-byte characters set side by side in one cell (!?) */
function glyphs(code){
 if(code<0x100)return [one(code)];
 if(code<0x10000)return [one(code>>8,code&0xff)];
 const a=code>>16,b=code&0xff;
 return lead(a)?[one(a,b)]:[one(a),one(b)];
}
const codes=raw=>raw.match(/.{6}/g).map(h=>parseInt(h,16));
/* the quad's corners in the order the engine keeps them: the image's origin, the end of its first row, the end of its first column */
const ORIGIN=0,ROW=1,COLUMN=3;
function geometry(xf){
 const [sw,sh]=xf.screen;
 if(!(sw>=320&&sh>=200&&xf.iw>0&&xf.ih>0))return null;
 const at=i=>[xf.q[2*i],xf.q[2*i+1]],o=at(ORIGIN),r=at(ROW),c=at(COLUMN);
 const ax=(r[0]-o[0])/xf.iw,ay=(r[1]-o[1])/xf.iw,bx=(c[0]-o[0])/xf.ih,by=(c[1]-o[1])/xf.ih;
 if(!(Math.abs(ax*by-ay*bx)>.01))return null;
 const point=(u,v)=>[o[0]+ax*u+bx*v,o[1]+ay*u+by*v];
 return {sw,sh,box([u,v,w,h]){
  const a=point(u,v),b=point(u+w,v+h);
  return [Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.abs(b[0]-a[0]),Math.abs(b[1]-a[1])].map(n=>Math.round(n*100)/100);
 }};
}
function state(h){
 const pid=h.gamePid();
 if(!h.n2system||h.n2system.pid!==pid)h.n2system={pid,on:false,blocks:new Map(),shown:0,ui:0,canvas:null,said:null,timer:null,skipping:false,skipTimer:null};
 return h.n2system;
}
/* who supplies the sentence changed: the bridge's text target, the control file and the hide follow. A build the observer does not
   know runs without the advice made for it (core/profiles/engines/nitroplus.cjs): the run's profile is made again */
function owner(h,st,on,unknown=false){
 if(unknown)h.runFact?.(h.profileRun??'','n2systemOff',true);
 if(st.on===on)return;
 st.on=on;
 h.drawSync?.();
 h.reapplyConfig?.();
}
/* the reader is told whether dialogue is on the screen: there at once, gone when it stays gone (between two pages the block is empty for
   a moment). settled: no second wait in the reader (core/immersion.cjs engine) */
const AWAY=300;
function say(h,st,shown){st.said=shown;h.emit?.({type:'hookDialog',engine:'n2system',visible:shown,settled:true});}
function visible(h,st){
 if(st.shown>0){clearTimeout(st.timer);st.timer=null;if(st.said===false)say(h,st,true);return;}
 if(st.said!==true||st.timer)return;
 st.timer=setTimeout(()=>{st.timer=null;if(h.n2system===st&&!st.shown)say(h,st,false);},AWAY);
 st.timer.unref?.();
}
/* the player holds the game's skip key: the reader leaves after a third of a second (core/immersion.cjs), so the game draws its own
   text again until the key is let go. A tap changes nothing */
const SKIP=100;
function skip(h,held){
 const st=h.n2system;
 if(!st)return;
 clearTimeout(st.skipTimer);st.skipTimer=null;
 if(held){st.skipTimer=setTimeout(()=>{if(h.n2system!==st)return;st.skipping=true;h.syncEngineHide?.();},SKIP);st.skipTimer.unref?.();return;}
 if(st.skipping){st.skipping=false;h.syncEngineHide?.();}
 if(st.shown>0)say(h,st,true);
}
/* the observer's game is let go: nothing keeps the reader away */
function end(h){
 const st=h.n2system;
 h.n2system=null;
 if(!st)return;
 clearTimeout(st.timer);clearTimeout(st.skipTimer);
 if(st.options)WebUi.placed(h);
 if(st.said===false)h.emit?.({type:'hookDialog',engine:'n2system',visible:true,settled:true});
}
/* a paragraph that comes back after it left the screen is a new line for the placement (it lets each line go once) */
const number=p=>p.line+p.back*1e6;
function retire(h,st,p){
 if(!p.up)return;
 p.up=false;st.shown--;
 const [sw,sh]=st.canvas;
 h.charRects(formatChars({engine:'n2system',line:number(p),sw,sh,hidden:false,rects:[],text:''}));
 p.back++;
}
/* draw.ownFill: the colours of the script's font and the copies it draws under the glyphs (SetFont's RIGHTDOWN: right, down and the corner
   between them, 2 px of the engine's screen; nothing around them: bare glyphs). In shares of the font's height, as the reader scales */
const SHIFT=2;
function look(p){
 if(!p.look)return null;
 const [sides,fill,side]=p.look,em=p.cells[0][3],at=[];
 const x=[...(sides&1?[-SHIFT]:[]),...(sides&0x10?[SHIFT]:[])],y=[...(sides&0x100?[SHIFT]:[]),...(sides&0x1000?[-SHIFT]:[])];
 for(const dx of x)at.push([dx,0]);
 for(const dy of y)at.push([0,dy]);
 for(const dx of x)for(const dy of y)at.push([dx,dy]);
 return {fill:'#'+fill,alpha:1,own:true,copies:{color:'#'+side,at:at.map(a=>a.map(n=>Math.round(n/em*1000)/1000))}};
}
/* one paragraph on the screen: its characters without the blanks at its ends, a box for each, its ruby */
function layout(b,p){
 const g=p.done&&b.xf&&geometry(b.xf);
 if(!g)return null;
 const text=[],rects=[],first=[];
 for(let i=0;i<p.n;i++){
  const cs=glyphs(p.codes[i]),r=g.box(p.cells[i]);
  first.push(text.length);
  if(cs.length===2){const w=r[2]/2;text.push(...cs);rects.push([r[0],r[1],w,r[3]],[r[0]+w,r[1],w,r[3]]);}
  else{text.push(cs[0]);rects.push(r);}
 }
 first.push(text.length);
 let from=0,to=text.length;
 while(from<to&&!text[from].trim())from++;
 while(to>from&&!text[to-1].trim())to--;
 const shown=text.slice(from,to).join('');
 if(!shown||[...shown].length!==to-from)return null;
 const ruby=p.ruby.map(([at,n,raw])=>{const a=first[at]-from,e=first[Math.min(at+n,p.n)]-from;return [a,e-a,raw.flatMap(glyphs).join('').trim()];})
  .filter(r=>r[0]>=0&&r[1]>0&&r[0]+r[1]<=to-from&&r[2]);
 return {shown,rects:rects.slice(from,to),ruby,sw:g.sw,sh:g.sh,box:g.box([0,0,b.xf.iw,b.xf.ih])};
}
/* a block of text that is no dialogue: one UI group a block, a new snapshot whenever something of it changed */
function item(h,st,id,b){
 /* run=0: a menu or the backlog came in front of it, as in front of the dialogue */
 const rows=b.xf?.a&&b.xf.run?[...b.pars.values()].map(p=>[p.line,layout(b,p)]).filter(r=>r[1]):[];
 const sig=JSON.stringify(rows);
 if(sig===(b.sig||'[]'))return;
 b.sig=sig;st.ui++;
 const base={engine:'n2system',line:st.ui,role:'choice',hidden:false};
 if(!rows.length)h.charRects(formatChars({...base,id:'b'+id+':',sw:0,sh:0,box:[0,0,0,0],rects:[],text:'',gone:true}));
 for(const [line,l] of rows)h.charRects(formatChars({...base,id:'b'+id+':'+line,sw:l.sw,sh:l.sh,rects:l.rects,text:l.shown,...(b.xf.v?{vertical:true}:{})}));
 options(h,st);
}
/* 2026-12-23 (装甲悪鬼村正 live): the game empties its text window for a choice, "no dialogue" hid the whole reader and the options'
   translations with it. Text of the picture is on the screen: the reader stays shown for it, as for the choices of a web page */
function options(h,st){
 st.options=[...st.blocks.values()].some(b=>b.sig&&b.sig!=='[]');
 WebUi.placed(h);
}
function show(h,st,b,p){
 if(b.xf&&!(b.xf.a&&b.xf.run)){retire(h,st,p);return;}
 const l=layout(b,p);
 if(!l)return;
 const {shown,rects,ruby,sw,sh,box}=l;
 st.canvas=[sw,sh];st.framed=h.n2systemFramed===true;
 /* 隐藏游戏原文 went off with the paragraph on the screen: the game draws it again, so MeguLit's page of it goes. The placement takes a line
    it already placed for hidden still (an engine that repaints from its cache says so by mistake), and the text stood there twice */
 const hidden=p.hid||st.framed;
 if(p.up&&p.mine&&!hidden)for(const q of b.pars.values())if(q.up&&q.mine){retire(h,st,q);q.mine=false;}
 p.mine=hidden;
 if(!p.up){p.up=true;st.shown++;}
 h.charRects(formatChars({engine:'n2system',line:number(p),sw,sh,hidden,rects,text:shown,box,
  ...(b.xf.v?{vertical:true}:{}),...(ruby.length?{ruby}:{})}));
 if(p.sent)return;
 p.sent=true;
 if(ruby.length){
  const map=h.sourceRuby||(h.sourceRuby=new Map());
  map.set(shown,rubyPairs({ruby,text:shown,rects}));
  if(map.size>64)map.delete(map.keys().next().value);
 }
 const style=Profiles.get(h.profile,'draw.ownFill',false)===true&&look(p);
 if(style)h.emit?.({type:'lineStyleSample',text:shown,style,origin:'draw-n2system'});
 h.emitSource(shown,'live','n2system',p.line);
 /* said for every sentence: the reader takes the engine's word only while it is as new as the line */
 say(h,st,true);
}
/* 悬浮框 (cover mode): the game keeps its text and the frame lies over it, so for the page the paragraphs are the reader's own to draw,
   as when they are hidden. Reported as the game's own they left the frame empty (装甲悪鬼村正 live, 2026-12-23) */
function framed(h){
 const st=h.n2system,on=h.n2systemFramed===true;
 if(!st?.blocks||!st.shown||st.framed===on)return;
 for(const b of st.blocks.values())if(!b.xf||b.xf.talk)for(const p of b.pars.values())if(p.up)show(h,st,b,p);
}
function block(st,id){
 let b=st.blocks.get(id);
 if(!b){
  if(st.blocks.size>=MAXBLOCKS)st.blocks.delete(([...st.blocks].find(e=>!e[1].xf?.talk)||[st.blocks.keys().next().value])[0]);
  st.blocks.set(id,b={xf:null,pars:new Map()});
 }
 return b;
}
/* a paragraph (one: only that one) or the whole block goes where its text belongs */
function refresh(h,st,id,b,one){
 if(b.xf&&!b.xf.talk){if(!b.xf.log)item(h,st,id,b);return;}
 for(const p of one?[one]:b.pars.values())show(h,st,b,p);
 visible(h,st);
}
/* a block's paragraphs leave the screen */
function wipe(h,st,id,b){
 for(const p of b.pars.values())retire(h,st,p);
 b.pars.clear();
 if(b.sig)item(h,st,id,b);
 visible(h,st);
}
function reset(h){
 const st=h.n2system;
 if(!st)return;
 for(const [id,b] of st.blocks)wipe(h,st,id,b);
 st.blocks.clear();
}
function receive(h,raw){
 if(typeof raw!=='string'||raw.length>490||!raw.startsWith(HEAD)||Profiles.get(h.profile,'draw.n2systemText',false)!==true)return;
 const body=raw.slice(HEAD.length),st=state(h);
 if(body.startsWith('off: ')){h.trace?.('n2system '+body);reset(h);owner(h,st,false,true);return;}
 if(body.startsWith('on: ')){h.trace?.('n2system '+body);owner(h,st,true);return;}
 let m;
 if((m=XF.exec(body))){
  const n=m.slice(1).map(Number),b=block(st,n[0]);
  owner(h,st,true);
  b.xf={v:n[1]===1,a:n[2]===1,log:n[3]===1,talk:n[4]===1,run:n[5]===1,iw:n[6],ih:n[7],screen:n.slice(10,12),q:n.slice(12)};
  refresh(h,st,n[0],b);
  return;
 }
 if((m=PAR.exec(body))){
  const b=block(st,+m[1]),line=+m[2],at=+m[3],n=+m[4];
  if(!line||!n||n>MAX||at>=n)return;
  owner(h,st,true);
  let p=b.pars.get(line);
  /* a paragraph reported again (the hide was switched) keeps its place on the page and is not a new sentence */
  if(!at){const was=p;p={line,n,hid:m[5]==='1',cells:[],codes:[],ruby:[],done:false,sent:was?.sent===true,up:was?.up===true,mine:was?.mine===true,back:was?.back||0};b.pars.set(line,p);}
  if(!p||p.done||p.n!==n||p.cells.length!==at)return;
  const cells=m[6].split(';').map(c=>c.split(',').map(Number)),cs=codes(m[7]);
  if(cells.length!==cs.length||at+cs.length>n||!cells.every(c=>c.length===4&&c.every(Number.isInteger)&&c[2]>=0&&c[3]>0)){b.pars.delete(line);return;}
  p.cells.push(...cells);p.codes.push(...cs);
  return;
 }
 if((m=RUBY.exec(body))){
  const p=st.blocks.get(+m[1])?.pars.get(+m[2]),at=+m[3],n=+m[4];
  if(p&&!p.done&&n>0&&at+n<=p.n&&p.ruby.length<64)p.ruby.push([at,n,codes(m[5])]);
  return;
 }
 if((m=LOOK.exec(body))){
  const p=st.blocks.get(+m[1])?.pars.get(+m[2]);
  if(p&&!p.done)p.look=[parseInt(m[3],16),m[4],m[5]];
  return;
 }
 if((m=END.exec(body))){
  const b=st.blocks.get(+m[1]),p=b?.pars.get(+m[2]);
  if(!p||p.done)return;
  if(p.cells.length!==p.n){b.pars.delete(p.line);return;}
  p.done=true;
  refresh(h,st,+m[1],b,p);
  return;
 }
 if((m=DROP.exec(body))){
  const b=st.blocks.get(+m[2]);
  if(!b)return;
  wipe(h,st,+m[2],b);
  if(m[1]==='gone')st.blocks.delete(+m[2]);
 }
}
module.exports={receive,reset,framed,skip,end,geometry,glyphs,AWAY,SKIP};
