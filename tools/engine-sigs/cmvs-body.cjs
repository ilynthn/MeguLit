// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* CMVS' text objects (docs/engine-cmvs-embed.md): the reference for native/megulithook/CmvsBodySig.h, which says what each part means and
   holds the patterns (read from there). Both must find the same in the same bytes. The ranges that decided something are the fixture, a
   sparse copy of the program.
     node tools/engine-sigs/cmvs-body.cjs scan <exe>...       what a build gives, read only
     node tools/engine-sigs/cmvs-body.cjs add <name> <exe>    its ranges go into the fixture
     node tools/engine-sigs/cmvs-body.cjs header              the native self-test's copy of the fixture */
const fs=require('node:fs'),path=require('node:path');
const {load,image}=require('./advhd-body.cjs'),M=require('./cmvs-message.cjs');
const root=path.join(__dirname,'..','..'),JSON_FILE=path.join(root,'validation','fixtures','engine-sigs','cmvs-body.json'),HEADER=path.join(root,'native','megulithook','selftest','cmvsbody-snippets.h');
const PATTERNS=Object.fromEntries([...fs.readFileSync(path.join(root,'native','megulithook','CmvsBodySig.h'),'utf8').matchAll(/static const char (\w+)\[\] = "([^"]+)";/g)].map(m=>[m[1],m[2]]));
const FIELDS=['list','shown','flag','tick','append','sprite','show','typed','atOnce','level','line','option','release','window','restored'],TEXT_COMMANDS=[0x2101,0x2152,0x2154,0x2157,0x2159,0x215c,0x210a,0x210b];
const compiled=name=>{const names=[];let length=0;
 const src=PATTERNS[name].split(' ').map(t=>{const at=length;length+=t[0]==='{'?4:1;if(t==='??')return '[\\s\\S]';if(t[0]!=='{')return '\\x'+t;const call=t[1]==='>';names.push({name:t.slice(call?2:1,-1),call,at});return '([\\s\\S]{4})';}).join('');
 return {names,src,length};};
const u32=s=>(s.charCodeAt(0)|s.charCodeAt(1)<<8|s.charCodeAt(2)<<16|s.charCodeAt(3)<<24)>>>0;
/* image: {va, mem: Buffer, text, textSize} */
function find({va,mem,text,textSize}){
 const r={ok:false,why:'',fields:{},ranges:[],at:{}},f=r.fields,no=why=>{r.why=why;return r;};
 const latin=mem.subarray(text-va,text-va+textSize).toString('latin1');
 const set=(k,v)=>{if(k in f&&f[k]!==v)return false;f[k]=v;return true;};
 const take=(name,c,m,a)=>{r.ranges.push([a,a+c.length]);r.at[name]??=a;return c.names.every((n,i)=>set(n.name,n.call?(u32(m[i+1])+a+n.at+4)>>>0:u32(m[i+1])));};
 function each(name){const c=compiled(name),rx=new RegExp(c.src,'g');let n=0;for(let m;(m=rx.exec(latin));rx.lastIndex=m.index+1){n++;if(!take(name,c,m,text+m.index))return 0;}return n;}
 const once=name=>each(name)===1;
 function at(field,name){const c=compiled(name),rx=new RegExp(c.src,'y');rx.lastIndex=f[field]-text;const m=rx.lastIndex>=0&&rx.exec(latin);return !!m&&take(name,c,m,f[field]);}
 if(!once('Tick')||!set('tick',r.at.Tick)||!once('Due')||r.at.Due<f.tick||r.at.Due-f.tick>0x100)return no('another text object');
 if(!at('show','Show'))return no('another sprite');
 {const c=compiled('Shown'),rx=new RegExp(c.src,'g');let put=0;for(let m;(m=rx.exec(latin));rx.lastIndex=m.index+1){const a=text+m.index;if((u32(m[2])+a+c.names[1].at+4)>>>0!==f.show)continue;put++;r.at.Shown=a;r.ranges.push([a,a+c.length]);set('shown',u32(m[1]));}
  if(put!==1)return no('another way to put an object away');}
 if(!once('Append')||!set('append',r.at.Append)||!once('Fields_')||r.at.Fields_<f.append||r.at.Fields_-f.append>0x140)return no('another character');
 if(!['Look','Pen','Code'].every(p=>each(p)>0))return no('another way to a character');
 const lo=text-va,hi=lo+textSize,V=M.view(mem,va,lo,hi),writers=new Set(),calls=[];
 for(let p=lo;p+5<=hi;p++){const to=V.callAt(p);if(to&&V.inCode(to)&&!(to&15))calls.push([p,to]);}
 const starts=[...new Set(calls.map(c=>c[1]))].sort((x,y)=>x-y);
 for(const [p,to] of calls)if(to===f.append-va){let w=0;for(const s of starts){if(s>p)break;w=s;}if(w&&p-w<0x1000)writers.add(w);}
 const pairs=[];if(writers.size<=6)for(const typed of writers)for(const atOnce of writers)if(typed!==atOnce){const roles=M.build(mem,va,lo,hi,typed,atOnce);if(roles.ok)pairs.push({typed,atOnce,roles});}
 if(pairs.length!==1)return no('the script commands of the line and the name');
 const {typed,atOnce,roles}=pairs[0];r.roles=roles;f.typed=va+typed;f.atOnce=va+atOnce;
 const handler=c=>va+V.callAt(mem.readUInt32LE(roles.table+(c-0x2000)*4)-va);
 if(once('Level')){f.line=handler(0x2152);f.option=handler(0x210b);f.release=handler(0x2101);}else delete f.level;
 if(writers.size===3&&once('Window')){let w=0;for(const s of starts)if(va+s<=r.at.Window)w=s;f.window=va+w;for(const s of writers)if(s!==typed&&s!==atOnce)f.restored=va+s;
  for(const [p,to] of calls)if(to===w)r.ranges.push([va+p,va+p+5]);}
 /* for the fixture: the dispatcher, the table, the text commands' stubs and handlers, and every function between them and append */
 const need=(a,b)=>r.ranges.push([va+a,va+b]),whole=w=>need(w-4,V.end(w));
 for(const [p,to] of calls)if(writers.has(to)||to===f.append-va)need(p,p+5);
 for(let p=mem.indexOf(Buffer.from('0fb74508','hex'),lo);p>=0&&p<hi;p=mem.indexOf(Buffer.from('0fb74508','hex'),p+1)){const j=mem.indexOf(Buffer.from('ff2485','hex'),p);if(j>0&&j-p<24&&mem.readUInt32LE(j+3)-va===roles.table)need(p,j+7);}
 r.table=[roles.table,roles.count];
 for(const c of TEXT_COMMANDS){const stub=mem.readUInt32LE(roles.table+(c-0x2000)*4)-va,h=V.inCode(stub)?V.callAt(stub):0;if(h){need(stub,stub+5);whole(h);}}
 for(const s of roles.sites){const w=V.enclosing(s.ret-5);if(w)whole(w);}
 for(const w of writers)whole(w);
 r.ok=true;return r;
}
const describe=r=>r.ok?{ok:true,fields:Object.fromEntries(FIELDS.map(k=>[k,r.fields[k]||0])),sites:r.roles.sites.map(s=>[s.ret,s.draw,s.role])}:{ok:false,why:r.why};
const read=()=>fs.existsSync(JSON_FILE)?JSON.parse(fs.readFileSync(JSON_FILE,'utf8')):{note:'text objects of CMVS (tools/engine-sigs/cmvs-body.cjs): the ranges that decide, static, read only',games:{}};
function header(fx=read()){
 const id=n=>n.replace(/[^a-z0-9]/g,'_'),out=['// generated from validation/fixtures/engine-sigs/cmvs-body.json (tools/engine-sigs/cmvs-body.cjs header)','#pragma once','struct CmvsBodyWindow{unsigned va;const char*hex;};'];
 for(const [n,g] of Object.entries(fx.games))out.push('static const CmvsBodyWindow CmvsBody_'+id(n)+'[]={',g.segments.map(s=>' {'+s[0]+','+s[1].match(/.{1,4000}/g).map(p=>'"'+p+'"').join('\n  ')+'}').join(',\n')+'};');
 out.push('static const char *const CmvsBodyFields[]={'+FIELDS.map(f=>'"'+f+'"').join(',')+'};','struct CmvsBodyGame{const char*name;unsigned va,size,text,textSize;const CmvsBodyWindow*w;int n;unsigned f['+FIELDS.length+'];};','static const CmvsBodyGame CmvsBodyGames[]={');
 out.push(Object.entries(fx.games).map(([n,g])=>' {"'+n+'",'+[g.va,g.size,g.text,g.textSize,'CmvsBody_'+id(n),g.segments.length].join(',')+',{'+FIELDS.map(f=>g.expect.fields[f]).join(',')+'}}').join(',\n')+'};');
 return out.join('\r\n').replace(/\r?\n/g,'\r\n')+'\r\n';
}
module.exports={find,describe,image,header,JSON_FILE,HEADER};
if(require.main===module){const [cmd,...a]=process.argv.slice(2);
 if(cmd==='scan')for(const f of a){const m=load(fs.readFileSync(f));console.log(JSON.stringify(m?describe(find(m)):null));}
 else if(cmd==='add'){const m=load(fs.readFileSync(a[1])),r=find(m);if(!r.ok)throw Error('no match: '+r.why);const fx=read(),merged=[],mem=Buffer.from(m.mem);
  /* the table names every other command's stub too: cleared, so the sparse copy has no call into nothing */
  for(let i=0;i<r.table[1];i++)if(!TEXT_COMMANDS.includes(0x2000+i))mem.writeUInt32LE(0,r.table[0]+i*4);
  const first=0x2101-0x2000,last=0x215c-0x2000;r.ranges.push([m.va+r.table[0]+first*4,m.va+r.table[0]+last*4+4]);
  for(const x of r.ranges.sort((p,q)=>p[0]-q[0])){const prev=merged.at(-1);if(prev&&x[0]<=prev[1]+8)prev[1]=Math.max(prev[1],x[1]);else merged.push([...x]);}
  fx.games[a[0]]={va:m.va,size:m.mem.length,text:m.text,textSize:m.textSize,segments:merged.map(([s,e])=>[s,mem.subarray(s-m.va,e-m.va).toString('hex')]),expect:describe(r)};
  if(JSON.stringify(describe(find(image(fx.games[a[0]]))))!==JSON.stringify(describe(r)))throw Error('the ranges alone give something else');
  fs.writeFileSync(JSON_FILE,JSON.stringify(fx,null,1).replace(/\[\s+(\d+),\s+("[0-9a-f]*"|\d+)\s+\]/g,'[$1,$2]').replace(/\[\s+(\d+),\s+(\d+),\s+(\d+)\s+\]/g,'[$1,$2,$3]')+'\n');}
 else if(cmd==='header')fs.writeFileSync(HEADER,header());
 else{console.error('usage: scan <exe>... | add <name> <exe> | header');process.exit(2);}}
