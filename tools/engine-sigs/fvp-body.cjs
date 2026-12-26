// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* FVP's text slots (docs/engine-fvp-body.md): the reference for native/megulithook/FvpBodySig.h, which says what each part means and
   holds the patterns (read from there). Both must find the same in the same bytes. The ranges that decided something are the fixture,
   a sparse copy of the program.
     node tools/engine-sigs/fvp-body.cjs scan <exe>...       what a build gives, read only
     node tools/engine-sigs/fvp-body.cjs add <name> <exe>    its ranges go into the fixture
     node tools/engine-sigs/fvp-body.cjs header              the native self-test's copy of the fixture */
const fs=require('node:fs'),path=require('node:path');
const {load,image}=require('./advhd-body.cjs');
const root=path.join(__dirname,'..','..'),JSON_FILE=path.join(root,'validation','fixtures','engine-sigs','fvp-body.json'),HEADER=path.join(root,'native','megulithook','selftest','fvpbody-snippets.h');
const PATTERNS=Object.fromEntries([...fs.readFileSync(path.join(root,'native','megulithook','FvpBodySig.h'),'utf8').matchAll(/static const char (\w+)\[\] = "([^"]+)";/g)].map(m=>[m[1],m[2]]));
const FIELDS=['app','slots','words','wordsEnd','styles','stylesEnd','queue','queueEnd','width','height','penX','penY','originX','originY','waiting','skip','logSet','logGet','layout','put','again','clear','sprite'];
const HANDLER_BYTES=0x180,SPRITE_BYTES=0x900;
const compiled=name=>{const names=[],tokens=PATTERNS[name].split(' ');let length=0;
 const src=tokens.map(t=>{const at=length;length+=t[0]==='{'?4:1;if(t==='??')return '[\\s\\S]';if(t[0]!=='{')return '\\x'+t;const call=t[1]==='>';names.push({name:t.slice(call?2:1,-1),call,at});return '([\\s\\S]{4})';}).join('');
 return {names,src,length};};
const u32=s=>(s.charCodeAt(0)|s.charCodeAt(1)<<8|s.charCodeAt(2)<<16|s.charCodeAt(3)<<24)>>>0;
/* image: {va, mem: Buffer, text, textSize} */
function find({va,mem,text,textSize}){
 const r={ok:false,why:'',fields:{},ranges:[]},need=(a,n)=>r.ranges.push([a,a+n]),no=why=>{r.why=why;return r;};
 const body=mem.subarray(text-va,text-va+textSize),latin=body.toString('latin1'),code=a=>a>=text&&a-text<textSize;
 const set=(k,v)=>{if(k in r.fields&&r.fields[k]!==v)return false;r.fields[k]=v;return true;};
 const take=(c,m,a)=>{need(a,c.length);return c.names.every((n,i)=>set(n.name,n.call?(u32(m[i+1])+a+n.at+4)>>>0:u32(m[i+1])));};
 function pattern(name,once=true){const c=compiled(name),rx=new RegExp(c.src,'g'),at=[];for(let m;(m=rx.exec(latin));rx.lastIndex=m.index+1){at.push(text+m.index);if(!take(c,m,text+m.index))return 0;}return (once?at.length===1:at.length)?at[0]:0;}
 function at(a,name){const c=compiled(name),rx=new RegExp(c.src,'y');if(!code(a))return false;rx.lastIndex=a-text;const m=rx.exec(latin);return !!m&&take(c,m,a);}
 function handler(name){const i=mem.indexOf(Buffer.from('\0'+name+'\0','latin1'));if(i<0)return 0;need(va+i,name.length+2);const push=Buffer.alloc(5);push[0]=0x68;push.writeUInt32LE(va+i+1,1);let found=0;
  for(let p=body.indexOf(push,0x30);p>=0;p=body.indexOf(push,p+1))for(let k=p-5;k>p-0x30;k--){const h=body.readUInt32LE(k+1);if((body[k]&0xf8)!==0xb8||!code(h)||h&15)continue;if(found&&found!==h)return 0;found=h;need(text+k,p+5-k);break;}
  return found;}
 function within(h,bytes,name){if(!h)return false;const c=compiled(name),rx=new RegExp(c.src,'g');rx.lastIndex=h-text;const m=rx.exec(latin);return !!m&&m.index<h-text+bytes&&take(c,m,text+m.index);}
 const f=r.fields;let again;
 if(!within(handler('HistorySet'),HANDLER_BYTES,'LogSet')||!within(handler('HistoryGet'),HANDLER_BYTES,'LogGet'))return no('another backlog');
 if(!within(handler('TextPrint'),HANDLER_BYTES,'Print')||!at(f.append,'Append')||!pattern('AppendEnd'))return no('another way of printing');
 if(!pattern('WordList')||!pattern('StyleList',false)||!pattern('Colour',false))return no('another text slot');
 if(!['Reading','Pause','Picture','Row'].every(p=>pattern(p)))return no('another text syntax');
 if(!pattern('PutChar',false)||!pattern('PutReading')||!at(f.put,'Put')||!pattern('Point')||!pattern('Step'))return no('another way of drawing a character');
 if(!(again=pattern('Again'))||!set('again',again))return no('no way to draw a slot again');
 if(!within(handler('TextClear'),HANDLER_BYTES,'ClearOf')||!at(f.clear,'Clear')||!pattern('Queue'))return no('another way of clearing');
 if(!pattern('Tick')||!pattern('Skip'))return no('another typewriter');
 if(!pattern('Node')||!at(f.sprite,'Sprite'))return no('another scene');
 if(!['Turn','Depth','Scale','Middle','Place','Screen'].every(p=>within(f.sprite,SPRITE_BYTES,p)))return no('another way to the screen');
 if(!pattern('Charset'))return no('not a Shift-JIS font');
 /* optional: how a loaded save reads its backlog back */
 r.logLoad=0;for(const name of ['LogLoad','LogLoadOld']){const c=compiled(name),rx=new RegExp(c.src,'g'),hits=[...latin.matchAll(rx)];if(!r.logLoad&&hits.length===1){const a=text+hits[0].index,to=(u32(hits[0][1])+a+c.names[0].at+4)>>>0;if(code(to)){need(a,c.length);r.logLoad=to;}}}
 r.ok=true;return r;
}
const describe=r=>r.ok?{ok:true,fields:Object.fromEntries(FIELDS.map(k=>[k,r.fields[k]])),logLoad:r.logLoad}:{ok:false,why:r.why};
const read=()=>fs.existsSync(JSON_FILE)?JSON.parse(fs.readFileSync(JSON_FILE,'utf8')):{note:'FVP text slots (tools/engine-sigs/fvp-body.cjs): the ranges that decide, static, read only',games:{}};
function header(fx=read()){
 const id=n=>n.replace(/-/g,'_'),out=['// generated from validation/fixtures/engine-sigs/fvp-body.json (tools/engine-sigs/fvp-body.cjs header)','#pragma once','struct FvpWindow{unsigned va;const char*hex;};'];
 for(const [n,g] of Object.entries(fx.games))out.push('static const FvpWindow FvpBody_'+id(n)+'[]={',g.segments.map(s=>' {'+s[0]+',"'+s[1]+'"}').join(',\n')+'};');
 out.push('static const char *const FvpFields[]={'+FIELDS.map(f=>'"'+f+'"').join(',')+'};','struct FvpBodyGame{const char*name;unsigned va,size,text,textSize;const FvpWindow*w;int n;unsigned f['+FIELDS.length+'],logLoad;};','static const FvpBodyGame FvpBodyGames[]={');
 out.push(Object.entries(fx.games).map(([n,g])=>' {"'+n+'",'+[g.va,g.size,g.text,g.textSize,'FvpBody_'+id(n),g.segments.length].join(',')+',{'+FIELDS.map(f=>g.expect.fields[f]).join(',')+'},'+g.expect.logLoad+'}').join(',\n')+'};');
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
