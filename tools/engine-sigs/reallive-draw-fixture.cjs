// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Keeps the RealLive draw-signature fixture and the native self-test's copy of it in step
   (validation/fixtures/engine-sigs/reallive-draw.json -> native/megulithook/selftest/reallivedraw-snippets.h).
     node tools/engine-sigs/reallive-draw-fixture.cjs add <name> <exe>   read one exe (read only): its windows, SHA-256 and what
                                                                         reallive-draw.cjs finds on the whole file go into the JSON
     node tools/engine-sigs/reallive-draw-fixture.cjs header             write the header from the JSON
   The fixture holds only the code windows the matcher needs (the routine's head, the bytes before every call), never a whole program. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const S=require('./reallive-draw.cjs');
const root=path.join(__dirname,'..','..'),JSON_FILE=path.join(root,'validation','fixtures','engine-sigs','reallive-draw.json'),HEADER=path.join(root,'native','megulithook','selftest','reallivedraw-snippets.h');
/* RealliveDrawSig::Kind */
const KIND={type:1,page:2,string:3,name:4,pgname:5,none:0};
const read=()=>fs.existsSync(JSON_FILE)?JSON.parse(fs.readFileSync(JSON_FILE,'utf8')):{note:'RealLive draw signature (tools/engine-sigs/reallive-draw.cjs): code windows of the owner\'s exes, static, read only',games:{}};
const write=fx=>{fs.mkdirSync(path.dirname(JSON_FILE),{recursive:true});fs.writeFileSync(JSON_FILE,JSON.stringify(fx,null,1).replace(/\n/g,'\r\n')+'\r\n');};
function add(name,exe){
 if(!/^[a-z0-9-]{1,40}$/.test(name))throw Error('name: lower case letters, digits and -');
 const buf=fs.readFileSync(exe),t=S.textOf(buf),segs=[{va:t.va,code:t.code}],r=S.find(segs);
 if(!r.ok)throw Error('no match: '+r.why);
 const fx=read();
 fx.games[name]={sha256:crypto.createHash('sha256').update(buf).digest('hex'),exe:path.basename(exe),
  segments:S.windows(segs,r).map(w=>({va:'0x'+w.va.toString(16),hex:Buffer.from(w.code).toString('hex')})),expect:S.describe(r)};
 write(fx);return fx.games[name];
}
function header(fx=read()){
 const id=n=>n.replace(/-/g,'_'),lines=["// generated from validation/fixtures/engine-sigs/reallive-draw.json (windows of the owner's exes, static, read only)",'#pragma once',
  'struct RealliveWindow{unsigned va;const char*hex;};','struct RealliveSite{unsigned va;int kind;};'];
 for(const [name,g] of Object.entries(fx.games)){
  const e=g.expect,sites=e.sites.map(s=>{const k=Object.keys(KIND).find(k=>(e[k]||[]).includes(s));return '{'+s+','+KIND[k]+'}';});
  lines.push('static const RealliveWindow Reallive_'+id(name)+'[]={');
  lines.push(g.segments.map(s=>' {'+s.va+',"'+s.hex+'"}').join(',\r\n')+'};');
  lines.push('static const RealliveSite RealliveSites_'+id(name)+'[]={'+sites.join(',')+'};');
 }
 lines.push('struct RealliveGame{const char*name;const RealliveWindow*w;int n;const RealliveSite*sites;int ns;unsigned draw,hook;};');
 lines.push('#define REALLIVE_N(a) (int)(sizeof(a)/sizeof(a[0]))');
 lines.push('static const RealliveGame RealliveGames[]={');
 lines.push(Object.entries(fx.games).map(([name,g])=>{const n=id(name);
  return ' {"'+name+'",Reallive_'+n+',REALLIVE_N(Reallive_'+n+'),RealliveSites_'+n+',REALLIVE_N(RealliveSites_'+n+'),'+g.expect.draw+','+g.expect.hook+'}';}).join(',\r\n')+'};');
 return lines.join('\r\n')+'\r\n';
}
module.exports={add,header,JSON_FILE,HEADER};
if(require.main===module){const [cmd,a,b]=process.argv.slice(2);
 if(cmd==='add'){const g=add(a,b);console.log(JSON.stringify(g.expect));}
 else if(cmd==='header'){fs.writeFileSync(HEADER,header());console.log(HEADER);}
 else{console.error('usage: add <name> <exe> | header');process.exit(2);}}
