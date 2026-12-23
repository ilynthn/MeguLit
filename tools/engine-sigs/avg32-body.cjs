// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* AVG32's message window (docs/engine-reallive-embed.md): the reference for native/megulithook/Avg32BodySig.h, which says what each part
   means and holds the patterns (read from there). Both must find the same in the same bytes. The ranges that decided something are the
   fixture, a sparse copy of the program.
     node tools/engine-sigs/avg32-body.cjs scan <exe>...       what a build gives, read only
     node tools/engine-sigs/avg32-body.cjs add <name> <exe>    its ranges go into the fixture
     node tools/engine-sigs/avg32-body.cjs header              the native self-test's copy of the fixture */
const fs=require('node:fs'),path=require('node:path');
const {load,image}=require('./advhd-body.cjs');
const root=path.join(__dirname,'..','..'),JSON_FILE=path.join(root,'validation','fixtures','engine-sigs','avg32-body.json'),HEADER=path.join(root,'native','megulithook','selftest','avg32body-snippets.h');
const PATTERNS=Object.fromEntries([...fs.readFileSync(path.join(root,'native','megulithook','Avg32BodySig.h'),'utf8').matchAll(/static const char (\w+)\[\] = "([^"]+)";/g)].map(m=>[m[1],m[2]]));
const FIELDS=['colours','chars','cellWidth','plateMode','naming','advance','recall','width','height','open','size','palette','emit','typed','put','draw','drawSmooth','redraw'];
const EMIT_BYTES=0x300;
function compiled(name){const names=[];let length=0;
 const src=PATTERNS[name].split(' ').map(t=>{const at=length;length+=t[0]==='{'?4:1;if(t==='??')return '[\\s\\S]';if(t[0]!=='{')return '\\x'+t;const call=t[1]==='>';names.push({name:t.slice(call?2:1,-1),call,at});return '([\\s\\S]{4})';}).join('');
 return {names,src,length};}
const u32=s=>(s.charCodeAt(0)|s.charCodeAt(1)<<8|s.charCodeAt(2)<<16|s.charCodeAt(3)<<24)>>>0;
/* image: {va, mem: Buffer, text, textSize} */
function find({va,mem,text,textSize}){
 const r={ok:false,why:'',fields:{},ranges:[]},f=r.fields,no=why=>{r.why=why;return r;},latin=mem.subarray(text-va,text-va+textSize).toString('latin1');
 const set=(k,v)=>{if(k in f&&f[k]!==v)return false;f[k]=v;return true;};
 function pattern(name,once=true){const c=compiled(name),rx=new RegExp(c.src,'g'),at=[];
  for(let m;(m=rx.exec(latin));rx.lastIndex=m.index+1){const a=text+m.index;at.push(a);r.ranges.push([a,a+c.length]);if(!c.names.every((n,i)=>set(n.name,n.call?(u32(m[i+1])+a+n.at+4)>>>0:u32(m[i+1]))))return 0;}
  return (once?at.length===1:at.length)?at[0]:0;}
 const emit=pattern('Emit');if(!emit)return no('no message window of this engine');
 const from=pattern('EmitPut'),on=from&&pattern('Advance');if(!on||from<=emit||from-emit>EMIT_BYTES||on<=from||on-emit>EMIT_BYTES)return no('another way of typing');
 for(const [k,p] of [['put','Put'],['putSmooth','PutSmooth'],['draw','Draw']]){const at=pattern(p);if(!at||!set(k,at))return no('another way of drawing a character');}
 const redraw=pattern('Redraw');if(!redraw||!pattern('Recall',false))return no('no way to draw a window again');set('redraw',redraw);
 if(!pattern('Text')||!pattern('Ink',false)||!pattern('Canvas')||!pattern('Close'))return no('another window');
 set('emit',emit);set('typed',from+compiled('EmitPut').length);r.ok=true;return r;
}
const describe=r=>r.ok?{ok:true,fields:Object.fromEntries(FIELDS.map(k=>[k,r.fields[k]]))}:{ok:false,why:r.why};
const read=()=>fs.existsSync(JSON_FILE)?JSON.parse(fs.readFileSync(JSON_FILE,'utf8')):{note:'AVG32 message window (tools/engine-sigs/avg32-body.cjs): the ranges that decide, static, read only',games:{}};
function header(fx=read()){
 const id=n=>n.replace(/-/g,'_'),out=['// generated from validation/fixtures/engine-sigs/avg32-body.json (tools/engine-sigs/avg32-body.cjs header)','#pragma once','struct Avg32Window{unsigned va;const char*hex;};'];
 for(const [n,g] of Object.entries(fx.games))out.push('static const Avg32Window Avg32Body_'+id(n)+'[]={',g.segments.map(s=>' {'+s[0]+',"'+s[1]+'"}').join(',\n')+'};');
 out.push('static const char *const Avg32Fields[]={'+FIELDS.map(f=>'"'+f+'"').join(',')+'};','struct Avg32BodyGame{const char*name;unsigned va,size,text,textSize;const Avg32Window*w;int n;unsigned f['+FIELDS.length+'];};','static const Avg32BodyGame Avg32BodyGames[]={');
 out.push(Object.entries(fx.games).map(([n,g])=>' {"'+n+'",'+[g.va,g.size,g.text,g.textSize,'Avg32Body_'+id(n),g.segments.length].join(',')+',{'+FIELDS.map(f=>g.expect.fields[f]).join(',')+'}}').join(',\n')+'};');
 return out.join('\r\n').replace(/\r?\n/g,'\r\n')+'\r\n';
}
module.exports={find,describe,image,header,JSON_FILE,HEADER};
if(require.main===module){const [cmd,...a]=process.argv.slice(2);
 if(cmd==='scan')for(const f of a){const m=load(fs.readFileSync(f));console.log(JSON.stringify(m?describe(find(m)):null));}
 else if(cmd==='add'){const m=load(fs.readFileSync(a[1])),r=find(m);if(!r.ok)throw Error('no match: '+r.why);const fx=read(),merged=[];
  for(const x of r.ranges.sort((p,q)=>p[0]-q[0])){const last=merged.at(-1);if(last&&x[0]<=last[1]+8)last[1]=Math.max(last[1],x[1]);else merged.push([...x]);}
  fx.games[a[0]]={va:m.va,size:m.mem.length,text:m.text,textSize:m.textSize,segments:merged.map(([s,e])=>[s,m.mem.subarray(s-m.va,e-m.va).toString('hex')]),expect:describe(r)};
  if(JSON.stringify(describe(find(image(fx.games[a[0]]))))!==JSON.stringify(describe(r)))throw Error('the ranges alone give something else');
  fs.writeFileSync(JSON_FILE,JSON.stringify(fx,null,1).replace(/\[\s+(\d+),\s+("[0-9a-f]*"|\d+)\s+\]/g,'[$1,$2]')+'\n');}
 else if(cmd==='header')fs.writeFileSync(HEADER,header());
 else{console.error('usage: scan <exe>... | add <name> <exe> | header');process.exit(2);}}
