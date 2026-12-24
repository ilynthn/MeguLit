// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The text windows of RealLive's last generation (docs/engine-reallive-embed.md): the reference for
   native/megulithook/RealliveMaxBodySig.h, which says what each part means and holds the patterns (read from there). Both must find the
   same in the same bytes. The ranges that decided something are the fixture, a sparse copy of the program.
     node tools/engine-sigs/reallive-max-body.cjs scan <exe>...       what a build gives, read only
     node tools/engine-sigs/reallive-max-body.cjs add <name> <exe>    its ranges go into the fixture
     node tools/engine-sigs/reallive-max-body.cjs header              the native self-test's copy of the fixture */
const fs=require('node:fs'),path=require('node:path');
const {load,image}=require('./advhd-body.cjs');
const root=path.join(__dirname,'..','..'),JSON_FILE=path.join(root,'validation','fixtures','engine-sigs','reallive-max-body.json'),HEADER=path.join(root,'native','megulithook','selftest','reallivemaxbody-snippets.h');
const PATTERNS=Object.fromEntries([...fs.readFileSync(path.join(root,'native','megulithook','RealliveMaxBodySig.h'),'utf8').matchAll(/static const char (\w+)\[\] = "([^"]+)";/g)].map(m=>[m[1],m[2]]));
const FIELDS=['update','layout','type','typed','windows','windowBytes','records','count','name','open','opacity','colours','hidden','covered','away','screenWidth','screenHeight'];
const UPDATE_BYTES=0x1000,LAYOUT_BYTES=0x240,TYPED_RETURN=0x13;
const compiled=name=>{const names=[];let length=0;
 const src=PATTERNS[name].split(' ').map(t=>{const at=length;length+=t[0]==='{'?4:1;if(t==='??')return '[\\s\\S]';if(t[0]!=='{')return '\\x'+t;const call=t[1]==='>';names.push({name:t.slice(call?2:1,-1),call,at});return '([\\s\\S]{4})';}).join('');
 return {names,src,length};};
const u32=s=>(s.charCodeAt(0)|s.charCodeAt(1)<<8|s.charCodeAt(2)<<16|s.charCodeAt(3)<<24)>>>0;
/* image: {va, mem: Buffer, text, textSize} */
function find({va,mem,text,textSize}){
 const r={ok:false,why:'',fields:{},ranges:[],at:{}},f=r.fields,no=why=>{r.why=why;return r;};
 const latin=mem.subarray(text-va,text-va+textSize).toString('latin1'),code=a=>a>=text&&a-text<textSize;
 const set=(k,v)=>{if(k in f&&f[k]!==v)return false;f[k]=v;return true;};
 const take=(name,c,m,a)=>{r.ranges.push([a,a+c.length]);r.at[name]=a;return c.names.every((n,i)=>set(n.name,n.call?(u32(m[i+1])+a+n.at+4)>>>0:u32(m[i+1])));};
 function once(name){const c=compiled(name),rx=new RegExp(c.src,'g');let n=0;for(let m;(m=rx.exec(latin));rx.lastIndex=m.index+1){n++;if(!take(name,c,m,text+m.index))return false;}return n===1;}
 function at(field,name){const c=compiled(name),rx=new RegExp(c.src,'y'),a=f[field];if(!code(a))return false;rx.lastIndex=a-text;const m=rx.exec(latin);return !!m&&take(name,c,m,a);}
 function within(field,bytes,name){const c=compiled(name),rx=new RegExp(c.src,'g'),h=f[field];if(!code(h))return false;rx.lastIndex=h-text;const m=rx.exec(latin);return !!m&&m.index<h-text+bytes&&take(name,c,m,text+m.index);}
 if(!once('Loop')||!at('update','Update')||!within('update',UPDATE_BYTES,'PlaceText')||!within('update',UPDATE_BYTES,'PlaceName')||!at('place','Place'))return no('another window');
 if(!once('Changed')||!at('same','Same')||!once('Paint')||!at('blit','Blit')||!once('Screen'))return no('another way to the screen');
 if(!once('Live')||!once('PageText')||r.at.PageText<f.page||r.at.PageText-f.page>0x100||!at('layout','Layout'))return no('another page');
 if(!['Colour','Palette','Kind','Character','Next'].every(p=>within('layout',LAYOUT_BYTES,p)))return no('another record');
 if(!once('Node')||!once('Visible')||!once('NameMode'))return no('another node');
 if(!once('Typed')||!set('typed',r.at.Typed+TYPED_RETURN)||!at('type','Type'))return no('another typewriter');
 r.ok=true;return r;
}
const describe=r=>r.ok?{ok:true,fields:Object.fromEntries(FIELDS.map(k=>[k,r.fields[k]]))}:{ok:false,why:r.why};
const read=()=>fs.existsSync(JSON_FILE)?JSON.parse(fs.readFileSync(JSON_FILE,'utf8')):{note:"text windows of RealLive's last generation (tools/engine-sigs/reallive-max-body.cjs): the ranges that decide, static, read only",games:{}};
function header(fx=read()){
 const id=n=>n.replace(/[^a-z0-9]/g,'_'),out=['// generated from validation/fixtures/engine-sigs/reallive-max-body.json (tools/engine-sigs/reallive-max-body.cjs header)','#pragma once','struct RealliveMaxWindow{unsigned va;const char*hex;};'];
 for(const [n,g] of Object.entries(fx.games))out.push('static const RealliveMaxWindow RealliveMax_'+id(n)+'[]={',g.segments.map(s=>' {'+s[0]+',"'+s[1]+'"}').join(',\n')+'};');
 out.push('static const char *const RealliveMaxFields[]={'+FIELDS.map(f=>'"'+f+'"').join(',')+'};','struct RealliveMaxGame{const char*name;unsigned va,size,text,textSize;const RealliveMaxWindow*w;int n;unsigned f['+FIELDS.length+'];};','static const RealliveMaxGame RealliveMaxGames[]={');
 out.push(Object.entries(fx.games).map(([n,g])=>' {"'+n+'",'+[g.va,g.size,g.text,g.textSize,'RealliveMax_'+id(n),g.segments.length].join(',')+',{'+FIELDS.map(f=>g.expect.fields[f]).join(',')+'}}').join(',\n')+'};');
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
