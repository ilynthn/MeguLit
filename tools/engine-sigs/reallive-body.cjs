// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* RealLive's text window (docs/engine-reallive-embed.md): the reference for native/megulithook/RealliveBodySig.h, which says what each
   part means. Both must find the same fields in the same bytes. What reallive-draw.cjs finds (the typewriter, the name window) comes first.
     node tools/engine-sigs/reallive-body.cjs scan <exe>...       what a build gives, read only
     node tools/engine-sigs/reallive-body.cjs add <name> <exe>    its code windows go into the fixture
     node tools/engine-sigs/reallive-body.cjs header              the native self-test's copy of the fixture */
const fs=require('node:fs'),path=require('node:path');
const D=require('./reallive-draw.cjs');
const root=path.join(__dirname,'..','..'),JSON_FILE=path.join(root,'validation','fixtures','engine-sigs','reallive-body.json'),HEADER=path.join(root,'native','megulithook','selftest','reallivebody-snippets.h');
const re=p=>new RegExp(p.trim().split(/\s+/).map(b=>b==='??'?'[\\s\\S]':'\\x'+b).join(''),'g');
const COMPOSE=re('83 ec 1c 53 55 56 8b 74 24 2c 57 8b 5c 24 38 8b be ?? ?? ?? ?? 8b 86 60 03 00 00 8b 8e 64 03 00 00 03 c7 89 44 24 28 89 44 24 10 8b 86 ?? ?? ?? ?? 8b 2d ?? ?? ?? ?? 89 6c 24 20 8d 14 08 8b 0d');
const VISIBLE=re('8b 4e 7c 85 c9 0f 84 ?? ?? ?? ?? 8a 4e 78 84 c9 0f 84 ?? ?? ?? ?? 8a 0d ?? ?? ?? ?? 84 c9 0f 85');
const HIDDEN=re('8b 0d ?? ?? ?? ?? 85 c9 0f 85'),SIZE=re('8b 4c 24 ?? 8b 54 24 ?? 8a 43 74'),ADVANCE=re('8b 8e ?? ?? ?? ?? 8b 83 90 00 00 00 03 c1 89 83 90 00 00 00'),NAME=re('8b 46 1c 85 c0 74 ?? 8a 56 78'),REPAINT=re('52 51 50 e8 ?? ?? ?? ?? 8b 43 74');
function all(segs,rx){const out=[];for(const s of segs){const t=s.code.toString('latin1');rx.lastIndex=0;let m;while((m=rx.exec(t))){out.push({s,i:m.index,va:s.va+m.index});rx.lastIndex=m.index+1;}}return out;}
const startsAt=(buf,i,rx)=>{const r=new RegExp(rx.source,'y');r.lastIndex=i;return r.test(buf.toString('latin1'));};
const field=v=>v>=0x100&&v<0x10000&&!(v&3);
const at=(segs,va)=>{const s=segs.find(s=>va>=s.va&&va<s.va+s.code.length);return s&&{s,i:va-s.va};};
function nameOf(segs,d,r){
 const found=[];
 for(const {s,i} of all(segs,NAME)){
  const b=s.code.subarray(i,i+0x60);if(b.length<0x60)continue;
  const f=[];let mx=0,my=0,ff=0,cx=false,cy=false;
  for(let j=10;j+6<=0x58&&b[j]!==0xe8;j++){
   const m=b[j+1];
   if(b[j]===0x6a&&m===0xff){ff++;j++;}
   else if(b[j]===0x8b&&(m&0xc7)===0x86){f.push(b.readUInt32LE(j+2));j+=5;}
   else if(b[j]===0x8b&&(m&0xc7)===0x47){cx=cx||b[j+2]===0x70;cy=cy||b[j+2]===0x74;j+=2;}
   else if(b[j]===0x8d&&(m&0xc7)===0x44){if(cx)mx=b.readInt8(j+3);else my=b.readInt8(j+3);j+=3;}
  }
  if(ff!==4||f.length!==4||!cx||!cy)continue;
  const base=v=>v===r.winX-8||v===r.winX-4,lo=f.filter(v=>!base(v)).sort((a,b)=>a-b),hi=f.filter(base);
  if(lo.length!==2||hi[0]===hi[1]||lo[1]!==lo[0]+4||!field(lo[0]))continue;
  found.push({va:s.va+i,nameX:lo[0],nameWinX:r.winX-8,marginX:mx,marginY:my});
 }
 if(found.length!==1)return null;
 const first=Math.min(...d.sites.filter(v=>d.kinds[v]==='name'));
 for(let back=0x40;back<0x400;back++){const p=at(segs,first-back);if(!p||p.i+7>p.s.code.length)break;
  if(p.s.code[p.i]===0x8d&&p.s.code[p.i+1]===0x1c&&p.s.code[p.i+2]===0x8d)return {...found[0],cfg:p.s.code.readUInt32LE(p.i+3),cfgAt:first-back};}
 return null;
}
/* segs: [{va, code: Buffer}]; -> {ok, winX, penX, width, height, hidden, hiddenByte, name: null | {nameX, nameWinX, marginX, marginY, cfg}} */
function find(segs){
 const d=D.find(segs),r={ok:false,why:'',draw:d};
 if(!d.ok){r.why=d.why;return r;}
 let m=all(segs,COMPOSE);if(m.length!==1){r.why='no text window composition';return r;}
 {const {s,i,va}=m[0],u=k=>s.code.readUInt32LE(i+k);r.composeAt=va;r.winX=u(17);r.height=u(51);r.width=u(64);if(!field(r.winX)||u(45)!==r.winX+4){r.why='text window place';return r;}}
 m=all(segs,VISIBLE);if(m.length!==1){r.why='no text window visibility';return r;}
 {const {s,i,va}=m[0];r.visibleAt=va;r.hiddenByte=s.code.readUInt32LE(i+24);for(let back=14;back<=0x30&&!r.hidden;back++)if(i>=back&&startsAt(s.code,i-back,HIDDEN))r.hidden=s.code.readUInt32LE(i-back+2);}
 if(!r.hidden){r.why='no window switch';return r;}
 const type=d.sites.find(v=>d.kinds[v]==='type'),p=at(segs,type+5);
 if(!p||p.i+0x100>p.s.code.length||!startsAt(p.s.code,p.i,SIZE)){r.why='no glyph size';return r;}
 {const b=p.s.code.subarray(p.i,p.i+0x100);ADVANCE.lastIndex=0;const a=ADVANCE.exec(b.toString('latin1'));if(a)r.penX=b.readUInt32LE(a.index+2);REPAINT.lastIndex=0;const p2=REPAINT.exec(b.toString('latin1'));if(p2)r.repaint=type+5+p2.index+8+b.readInt32LE(p2.index+4);}
 if(!field(r.penX)){r.why='no pen advance';return r;}
 if(!r.repaint){r.why='no repaint';return r;}
 r.typeAt=type;r.name=nameOf(segs,d,r);r.ok=true;return r;
}
function windows(segs,r){
 const w=D.windows(segs,r.draw).map(x=>[x.va,x.va+x.code.length]);
 w.push([r.composeAt,r.composeAt+0x44],[r.visibleAt-0x30,r.visibleAt+0x22],[r.typeAt,r.typeAt+0x105]);
 if(r.name){const first=Math.min(...r.draw.sites.filter(v=>r.draw.kinds[v]==='name'));w.push([r.name.va,r.name.va+0x60],[r.name.cfgAt,first+8]);}
 w.sort((a,b)=>a[0]-b[0]);const merged=[];
 for(const x of w){const last=merged[merged.length-1];if(last&&x[0]<=last[1])last[1]=Math.max(last[1],x[1]);else merged.push(x);}
 return merged.map(([a,b])=>{const p=at(segs,a);return {va:a,code:p.s.code.subarray(p.i,p.i+b-a)};});
}
const describe=r=>r.ok?{ok:true,winX:r.winX,penX:r.penX,width:r.width,height:r.height,hidden:r.hidden,hiddenByte:r.hiddenByte,repaint:r.repaint,name:r.name&&{nameX:r.name.nameX,nameWinX:r.name.nameWinX,marginX:r.name.marginX,marginY:r.name.marginY,cfg:r.name.cfg}}:{ok:false,why:r.why};
const segsOf=file=>{const t=D.textOf(fs.readFileSync(file));return [{va:t.va,code:t.code}];};
const read=()=>fs.existsSync(JSON_FILE)?JSON.parse(fs.readFileSync(JSON_FILE,'utf8')):{note:'RealLive text window (tools/engine-sigs/reallive-body.cjs): code windows, static, read only',games:{}};
function header(fx=read()){
 const id=n=>n.replace(/-/g,'_'),out=['// generated from validation/fixtures/engine-sigs/reallive-body.json (tools/engine-sigs/reallive-body.cjs header)','#pragma once'];
 for(const [n,g] of Object.entries(fx.games))out.push('static const RealliveWindow RealliveBody_'+id(n)+'[]={',g.segments.map(s=>' {'+s.va+',"'+s.hex+'"}').join(',\n')+'};');
 out.push('struct RealliveBodyGame{const char*name;const RealliveWindow*w;int n;unsigned winX,penX,width,height,hidden,hiddenByte,repaint,nameX,nameWinX;int marginX,marginY;unsigned cfg;};','static const RealliveBodyGame RealliveBodyGames[]={');
 out.push(Object.entries(fx.games).map(([n,{expect:e}])=>' {"'+n+'",RealliveBody_'+id(n)+',REALLIVE_N(RealliveBody_'+id(n)+'),'+[e.winX,e.penX,e.width,e.height,e.hidden,e.hiddenByte,e.repaint,e.name.nameX,e.name.nameWinX,e.name.marginX,e.name.marginY,e.name.cfg].join(',')+'}').join(',\n')+'};');
 return out.join('\r\n').replace(/\r?\n/g,'\r\n')+'\r\n';
}
module.exports={find,windows,describe,header,JSON_FILE,HEADER};
if(require.main===module){const [cmd,...a]=process.argv.slice(2);
 if(cmd==='scan')for(const f of a)console.log(JSON.stringify(describe(find(segsOf(f)))));
 else if(cmd==='add'){const segs=segsOf(a[1]),r=find(segs);if(!r.ok||!r.name)throw Error('no match: '+r.why);const fx=read();
  fx.games[a[0]]={segments:windows(segs,r).map(w=>({va:'0x'+w.va.toString(16),hex:Buffer.from(w.code).toString('hex')})),expect:describe(r)};fs.writeFileSync(JSON_FILE,JSON.stringify(fx,null,1)+'\n');}
 else if(cmd==='header')fs.writeFileSync(HEADER,header());
 else{console.error('usage: scan <exe>... | add <name> <exe> | header');process.exit(2);}}
