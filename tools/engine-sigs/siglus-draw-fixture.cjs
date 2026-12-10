// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Keeps the SiglusEngine draw-signature fixture and the native self-test's copy of it in step
   (validation/fixtures/engine-sigs/siglus-draw.json -> native/megulithook/selftest/siglusdraw-snippets.h).
     node tools/engine-sigs/siglus-draw-fixture.cjs add <name> <exe>   read one exe (read only): its windows, SHA-256 and what
                                                                       siglus-draw.cjs finds on the whole file go into the JSON
     node tools/engine-sigs/siglus-draw-fixture.cjs header             write the header from the JSON
   The fixture holds only the code windows the matcher needs, never a whole program. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const S=require('./siglus-draw.cjs');
const root=path.join(__dirname,'..','..'),JSON_FILE=path.join(root,'validation','fixtures','engine-sigs','siglus-draw.json'),HEADER=path.join(root,'native','megulithook','selftest','siglusdraw-snippets.h');
const PUSH={print:0,ruby:1,name:2,msgsel:3,selbtn:4},ADD={line:0,namemsg:1,backlog:2};
const read=()=>JSON.parse(fs.readFileSync(JSON_FILE,'utf8'));
const write=fx=>fs.writeFileSync(JSON_FILE,JSON.stringify(fx,null,1).replace(/\n/g,'\r\n')+'\r\n');
function add(name,exe){
 if(!/^[a-z0-9-]{1,40}$/.test(name))throw Error('name: lower case letters, digits and -');
 const buf=fs.readFileSync(exe),t=S.textOf(buf),segs=[{va:t.va,code:t.code}],r=S.find(segs);
 if(!r.ok)throw Error('no match: '+r.why);
 const fx=read();
 fx.games[name]={sha256:crypto.createHash('sha256').update(buf).digest('hex'),exe:path.basename(exe),
  segments:S.windows(segs,r).map(w=>({va:'0x'+w.va.toString(16),hex:w.code.toString('hex')})),expect:S.describe(r)};
 write(fx);return fx.games[name];
}
function header(fx=read()){
 const id=n=>n.replace(/-/g,'_'),hex=v=>v,lines=["// generated from validation/fixtures/engine-sigs/siglus-draw.json (windows of the owner's exes, static, read only)",'#pragma once',
  'struct SiglusWindow{unsigned va;const char*hex;};','struct SiglusSite{unsigned va;int role;};'];
 const sites=(o,roles)=>Object.entries(o).flatMap(([k,v])=>v.map(a=>[parseInt(a,16),roles[k]])).sort((a,b)=>a[0]-b[0]).map(([a,r])=>'{0x'+a.toString(16)+','+r+'}').join(',');
 for(const [name,g] of Object.entries(fx.games)){
  lines.push('static const SiglusWindow Siglus_'+id(name)+'[]={');
  lines.push(g.segments.map(s=>' {'+hex(s.va)+',"'+s.hex+'"}').join(',\r\n')+'};');
  lines.push('static const SiglusSite SiglusPush_'+id(name)+'[]={'+sites(g.expect.sites,PUSH)+'};');
  lines.push('static const SiglusSite SiglusAdd_'+id(name)+'[]={'+sites(g.expect.adds,ADD)+'};');
 }
 lines.push('struct SiglusGame{const char*name;const SiglusWindow*w;int n;const SiglusSite*push;int np;const SiglusSite*add;int na;unsigned addMsg,pushFn,clear;int vec,penAdd,penX,rubyStr,rubyX,rubyY;unsigned frame,colorFn,colors;int frameX,frameY,frameArgX,frameArgY;};');
 lines.push('#define SIGLUS_N(a) (int)(sizeof(a)/sizeof(a[0]))');
 lines.push('static const SiglusGame SiglusGames[]={');
 lines.push(Object.entries(fx.games).map(([name,g])=>{const e=g.expect,o=e.off,n=id(name);
  return ' {"'+name+'",Siglus_'+n+',SIGLUS_N(Siglus_'+n+'),SiglusPush_'+n+',SIGLUS_N(SiglusPush_'+n+'),SiglusAdd_'+n+',SIGLUS_N(SiglusAdd_'+n+'),'+
   [e.addMsg,e.push,e.clear,e.vec,o.penAdd,o.penX,o.rubyStr,o.rubyX,o.rubyY,e.frame||0,e.colorFn||0,e.colors||0,o.frameX??-1,o.frameY??-1,o.frameArgX??-1,o.frameArgY??-1].join(',')+'}';}).join(',\r\n')+'};');
 return lines.join('\r\n')+'\r\n';
}
module.exports={add,header,JSON_FILE,HEADER};
if(require.main===module){const [cmd,a,b]=process.argv.slice(2);
 if(cmd==='add'){const g=add(a,b);console.log(JSON.stringify(g.expect));}
 else if(cmd==='header'){fs.writeFileSync(HEADER,header());console.log(HEADER);}
 else{console.error('usage: add <name> <exe> | header');process.exit(2);}}
