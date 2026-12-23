// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Nitroplus N2System (装甲悪鬼村正, CHAOS;HEAD; docs/engine-n2system.md). The observer in the game (native/megulithook/N2Text.h)
   reports what the engine keeps for a text block: the block's sprite as the script placed it (xf: its screen quad, and whether its
   font is a vertical one) and each paragraph's characters with their cells in the block's own image (par, ruby, end). Here the two
   are put together: a cell goes through the sprite's quad to the screen, so a vertical page (a block laid out as rows and turned a
   quarter) and a horizontal box come out of the same arithmetic. A paragraph is one sentence for the reader; the page keeps every
   paragraph until the engine wipes the block (clear) or frees it (gone).
     ToMe_DRAWRUN engine=n2system on: ... | off: <why>
     ToMe_DRAWRUN engine=n2system xf id= v= a= img=WxH pos=x,y clip=x,y,w,h q=<8 numbers>
     ToMe_DRAWRUN engine=n2system par id= line= at= n= hid= cells=x,y,w,h;... raw=<6 hex digits a character>
     ToMe_DRAWRUN engine=n2system ruby id= line= at= n= raw=...
     ToMe_DRAWRUN engine=n2system end id= line= | clear id= | gone id= */
const {formatChars}=require('./text-paths.cjs');
const Profiles=require('./profiles/index.cjs');
const HEAD='ToMe_DRAWRUN engine=n2system ';
const INT='(-?\\d{1,6})',ID='(\\d{1,9})';
const XF=new RegExp('^xf id='+ID+' v=([01]) a=([01]) img=(\\d{1,5})x(\\d{1,5}) pos='+INT+','+INT+' clip='+[INT,INT,INT,INT].join(',')+' q='+Array(8).fill(INT).join(',')+'$');
const PAR=new RegExp('^par id='+ID+' line='+ID+' at=(\\d{1,3}) n=(\\d{1,3}) hid=([01]) cells=([-\\d,;]{7,360}) raw=((?:[0-9a-f]{6}){1,12})$');
const RUBY=new RegExp('^ruby id='+ID+' line='+ID+' at=(\\d{1,3}) n=(\\d{1,3}) raw=((?:[0-9a-f]{6}){1,40})$');
const END=new RegExp('^end id='+ID+' line='+ID+'$'),DROP=new RegExp('^(clear|gone) id='+ID+'$');
const MAX=600;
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
 const [left,top,sw,sh]=xf.clip;
 if(!(sw>=320&&sh>=200&&sw<=8192&&sh<=8192&&xf.iw>0&&xf.ih>0))return null;
 const at=i=>[xf.q[2*i],xf.q[2*i+1]],o=at(ORIGIN),r=at(ROW),c=at(COLUMN);
 const ax=(r[0]-o[0])/xf.iw,ay=(r[1]-o[1])/xf.iw,bx=(c[0]-o[0])/xf.ih,by=(c[1]-o[1])/xf.ih;
 if(!(Math.abs(ax*by-ay*bx)>.01))return null;
 const point=(u,v)=>[o[0]+ax*u+bx*v-left,o[1]+ay*u+by*v-top];
 return {sw,sh,box([u,v,w,h]){
  const a=point(u,v),b=point(u+w,v+h);
  return [Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.abs(b[0]-a[0]),Math.abs(b[1]-a[1])].map(n=>Math.round(n*100)/100);
 }};
}
function state(h){
 const pid=h.gamePid();
 if(!h.n2system||h.n2system.pid!==pid)h.n2system={pid,on:false,blocks:new Map(),shown:0,canvas:null};
 return h.n2system;
}
/* who supplies the sentence changed: the bridge's text target, the control file and the hide follow */
function owner(h,st,on){
 if(st.on===on)return;
 st.on=on;
 h.drawSync?.();
 h.reapplyConfig?.();
}
function retire(h,st,p){
 if(!p.up)return;
 p.up=false;st.shown--;
 const [sw,sh]=st.canvas;
 h.charRects(formatChars({engine:'n2system',line:p.line,sw,sh,hidden:false,rects:[],text:''}));
}
function show(h,st,b,p){
 const g=p.done&&b.xf&&geometry(b.xf);
 if(!g)return;
 if(!b.xf.a){retire(h,st,p);return;}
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
 if(!shown||[...shown].length!==to-from)return;
 const ruby=p.ruby.map(([at,n,raw])=>{const a=first[at]-from,e=first[Math.min(at+n,p.n)]-from;return [a,e-a,raw.flatMap(glyphs).join('').trim()];})
  .filter(r=>r[0]>=0&&r[1]>0&&r[0]+r[1]<=to-from&&r[2]);
 st.canvas=[g.sw,g.sh];
 if(!p.up){p.up=true;st.shown++;}
 h.charRects(formatChars({engine:'n2system',line:p.line,sw:g.sw,sh:g.sh,hidden:p.hid,rects:rects.slice(from,to),text:shown,
  ...(b.xf.v?{vertical:true}:{}),...(ruby.length?{ruby}:{})}));
 if(p.sent)return;
 p.sent=true;
 if(ruby.length){
  const map=h.sourceRuby||(h.sourceRuby=new Map());
  map.set(shown,ruby);
  if(map.size>64)map.delete(map.keys().next().value);
 }
 h.emitSource(shown,'live','n2system',p.line);
}
function block(st,id){
 let b=st.blocks.get(id);
 if(!b){
  if(st.blocks.size>=16)st.blocks.delete(st.blocks.keys().next().value);
  st.blocks.set(id,b={xf:null,pars:new Map()});
 }
 return b;
}
function reset(h){
 const st=h.n2system;
 if(!st)return;
 for(const b of st.blocks.values())for(const p of b.pars.values())retire(h,st,p);
 st.blocks.clear();
}
function receive(h,raw){
 if(typeof raw!=='string'||raw.length>490||!raw.startsWith(HEAD)||Profiles.get(h.profile,'draw.n2systemText',false)!==true)return;
 const body=raw.slice(HEAD.length),st=state(h);
 if(body.startsWith('off: ')){h.trace?.('n2system '+body);reset(h);owner(h,st,false);return;}
 if(body.startsWith('on: ')){h.trace?.('n2system '+body);owner(h,st,true);return;}
 let m;
 if((m=XF.exec(body))){
  const n=m.slice(1).map(Number),b=block(st,n[0]);
  owner(h,st,true);
  b.xf={v:n[1]===1,a:n[2]===1,iw:n[3],ih:n[4],clip:n.slice(7,11),q:n.slice(11)};
  for(const p of b.pars.values())show(h,st,b,p);
  return;
 }
 if((m=PAR.exec(body))){
  const b=block(st,+m[1]),line=+m[2],at=+m[3],n=+m[4];
  if(!line||!n||n>MAX||at>=n)return;
  owner(h,st,true);
  let p=b.pars.get(line);
  /* a paragraph reported again (the hide was switched) keeps its place on the page and is not a new sentence */
  if(!at){const was=p;p={line,n,hid:m[5]==='1',cells:[],codes:[],ruby:[],done:false,sent:was?.sent===true,up:was?.up===true};b.pars.set(line,p);}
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
 if((m=END.exec(body))){
  const b=st.blocks.get(+m[1]),p=b?.pars.get(+m[2]);
  if(!p||p.done)return;
  if(p.cells.length!==p.n){b.pars.delete(p.line);return;}
  p.done=true;
  show(h,st,b,p);
  return;
 }
 if((m=DROP.exec(body))){
  const b=st.blocks.get(+m[2]);
  if(!b)return;
  for(const p of b.pars.values())retire(h,st,p);
  b.pars.clear();
  if(m[1]==='gone')st.blocks.delete(+m[2]);
 }
}
module.exports={receive,reset,geometry,glyphs};
