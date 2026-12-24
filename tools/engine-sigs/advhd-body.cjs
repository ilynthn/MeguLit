// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* AdvHD's text layer (docs/engine-advhd-embed.md): the reference for native/megulithook/AdvhdBodySig.h, which says what each part means
   and holds the patterns (read from there). Both must find the same in the same bytes. While looking, every byte range that decided
   something is noted: those ranges are the fixture, a sparse copy of the program.
     node tools/engine-sigs/advhd-body.cjs scan <exe>...       what a build gives, read only
     node tools/engine-sigs/advhd-body.cjs add <name> <exe>    its ranges go into the fixture
     node tools/engine-sigs/advhd-body.cjs header              the native self-test's copy of the fixture */
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..','..'),JSON_FILE=path.join(root,'validation','fixtures','engine-sigs','advhd-body.json'),HEADER=path.join(root,'native','megulithook','selftest','advhdbody-snippets.h');
const PATTERNS=Object.fromEntries([...fs.readFileSync(path.join(root,'native','megulithook','AdvhdBodySig.h'),'utf8').matchAll(/static const char (\w+)\[\] = "([^"]+)";/g)].map(m=>[m[1],m[2]]));
const compiled=name=>{const names=[],src=PATTERNS[name].split(' ').map(t=>t==='??'?'[\\s\\S]':t[0]==='{'?(names.push(t.slice(1,-1)),'([\\s\\S]{4})'):'\\x'+t).join('');return {names,rx:new RegExp(src,'g'),length:PATTERNS[name].split(' ').reduce((n,t)=>n+(t[0]==='{'?4:1),0)};};
const u32=s=>(s.charCodeAt(0)|s.charCodeAt(1)<<8|s.charCodeAt(2)<<16|s.charCodeAt(3)<<24)>>>0;
const DRAW_SLOT=8;
const FIRST=[['Typing',true,'no line records'],['Boxes',false,'no character boxes'],['Pad',false,'another line layout'],['Ink',false,'another line layout'],['Ruby',true,'another reading list'],['World',true,'another way to the screen'],['Camera',true,'another way to the screen']];
const LATER=[['LateTyping',true,'no line records'],['LateBoxes',false,'no character boxes'],['LateBlock',true,'another line layout'],['LateRow',false,'another line layout'],['LatePad',false,'another line layout'],['LateFade',true,'another line layout'],['LateFirst',true,'another line layout'],['LateRuby',true,'another reading list'],['LateWorld',true,'another way to the screen'],['LateCamera',false,'another way to the screen']];
/* the first argument, a number, of the call at i: the last thing pushed, one register may be loaded or put away after it */
const askedFor=(b,i)=>{for(const k of [0,2,3,6])if(b[i-k-2]===0x6a&&b[i-k-1]<=1&&(!k||(b[i-k]|2)===0x8b&&b[i-k+1]>>6===(k===2?3:k===3?1:2)))return b[i-k-1];return -1;};
/* image: {va, mem: Buffer, text, textSize} */
function find(image){
 const {va,mem,text,textSize}=image,r={ok:false,why:'',fields:{},ranges:[]},need=(a,n)=>r.ranges.push([a,a+n]),no=why=>{r.why=why;return r;};
 const U=a=>mem.readUInt32LE(a-va),has=(a,n)=>a>=va&&a-va+n<=mem.length,code=a=>a>=text&&a-text<textSize;
 const body=mem.subarray(text-va,text-va+textSize),latin=body.toString('latin1');
 const string=s=>{const i=mem.indexOf(Buffer.from('\0'+s+'\0','latin1'));if(i<0)return 0;need(va+i,s.length+2);return va+i+1;};
 const words=v=>{const out=[],b=Buffer.alloc(4);b.writeUInt32LE(v);for(let i=mem.indexOf(b);i>=0;i=mem.indexOf(b,i+1))if(!(i&3))out.push(va+i);return out;};
 const set=(k,v)=>{if(k in r.fields&&r.fields[k]!==v)return false;r.fields[k]=v;return true;};
 function pattern(name,once){const {names,rx,length}=compiled(name),at=[];rx.lastIndex=0;for(let m;(m=rx.exec(latin));rx.lastIndex=m.index+1){at.push(text+m.index);need(text+m.index,length);for(let i=0;i<names.length;i++)if(!set(names[i],u32(m[i+1])))return 0;}return (once?at.length===1:at.length)?at[0]:0;}
 function vtable(type){const name=string(type);if(!name)return 0;let found=0;
  for(const at of words(name-8)){if(!has(at-12,16)||U(at-12)||U(at-8))continue;
   for(const t of words(at-12))if(has(t+4,4*(DRAW_SLOT+1))&&code(U(t+4+4*DRAW_SLOT))){if(found)return 0;found=t+4;need(at-12,16);need(t,4);need(t+4+4*DRAW_SLOT,4);}}
  return found;}
 if(!(r.vtable=vtable('.?AVCTextLayer@@')))return no('no text layer class');
 const plain=vtable('.?AVLayerBase@@');if(!plain)return no('no layer class');
 r.draw=U(r.vtable+4*DRAW_SLOT);r.base=U(plain+4*DRAW_SLOT);if(r.draw===r.base)return no('no drawing of its own');
 const stands=name=>{const {rx,length}=compiled(name),s=latin.slice(r.draw-text,r.draw-text+0x60+length);rx.lastIndex=0;const m=rx.exec(s);if(!m)return false;need(r.draw+m.index,length);return set('changed',u32(m[1]));};
 const late=!stands('Draw');if(late&&!stands('LateDraw'))return no('another way of drawing');
 for(const [name,once,why] of late?LATER:FIRST)if(!pattern(name,once))return no(why);
 if(!(r.add=pattern(late?'LateAdd':'Add',true)))return no('no line writer');
 const at=pattern(late?'LateKey':'Key',true);if(!at||r.fields.nameKey!==string('getNameWindowKey')||r.fields.bodyKey!==string('getMessageWindowKey'))return no('no message layer key');
 const calls=[];for(let i=latin.indexOf('\xe8');i>=0&&i+5<=textSize;i=latin.indexOf('\xe8',i+1)){const to=(text+i+5+body.readUInt32LE(i+1))>>>0;if(code(to)&&!(to&15))calls.push({at:text+i,to});}
 const owner=a=>{let f=null;for(const c of calls)if(c.to<=a&&a-c.to<0x1000&&(!f||c.to>f.to))f=c;if(f)need(f.at,5);return f?f.to:0;};
 const key=owner(at);let choice=0;{const s=string('getSelectTextKey');if(s){const b=Buffer.alloc(5);b[0]=0x68;b.writeUInt32LE(s,1);for(let i=body.indexOf(b);i>=0;i=body.indexOf(b,i+1)){need(text+i,5);choice=owner(text+i);}}}
 if(!key)return no('no message layer key');
 if(!choice)return no('no option layer key');/* an option could not be told from the message */
 r.sites=[];
 for(const c of calls){if(c.to!==r.add)continue;need(c.at,5);const writer=owner(c.at);if(!writer)continue;
  for(const w of calls){if(w.to!==writer)continue;need(w.at,5);
   const asked=calls.filter(k=>(k.to===key||choice&&k.to===choice)&&k.at<w.at&&w.at-k.at<0xc00).at(-1);let role=0;
   if(asked){need(asked.at-8,w.at-asked.at+8);const i=asked.at-text;if(!latin.slice(i,w.at-text).includes('\xcc\xcc\xcc'))role=asked.to!==key?4:askedFor(body,i)===1?2:1;}
   r.sites.push([w.at+5,role]);}}
 if(!r.sites.some(s=>s[1]===1)||!r.sites.some(s=>s[1]===2))return no('no message writer');
 r.ok=true;return r;
}
const describe=r=>r.ok?{ok:true,vtable:r.vtable,draw:r.draw,base:r.base,add:r.add,fields:r.fields,sites:r.sites}:{ok:false,why:r.why};
/* a program file as it stands in memory, resources and relocations left out */
function load(buf){
 const pe=buf.readUInt32LE(0x3c);if(buf.readUInt32LE(pe)!==0x4550||buf.readUInt16LE(pe+4)!==0x14c)return null;
 const n=buf.readUInt16LE(pe+6),opt=buf.readUInt16LE(pe+20),va=buf.readUInt32LE(pe+52);let size=0,text=0,textSize=0;const list=[];
 for(let i=0;i<n;i++){const s=pe+24+opt+40*i,name=buf.toString('latin1',s,s+8).replace(/\0.*/s,''),at=buf.readUInt32LE(s+12),vs=buf.readUInt32LE(s+8),rs=buf.readUInt32LE(s+16),raw=buf.readUInt32LE(s+20);
  if(buf.readUInt32LE(s+36)&0x20000000&&!text){text=va+at;textSize=vs;}
  if(name!=='.rsrc'&&name!=='.reloc'){list.push([at,raw,Math.min(vs,rs)]);size=Math.max(size,at+vs);}}
 const mem=Buffer.alloc(size&~3);for(const [at,raw,len] of list)buf.copy(mem,at,raw,raw+len);
 return {va,mem,text,textSize};
}
const image=g=>{const va=g.va,mem=Buffer.alloc(g.size);for(const [a,hex] of g.segments)Buffer.from(hex,'hex').copy(mem,a-va);return {va,mem,text:g.text,textSize:g.textSize};};
const read=()=>fs.existsSync(JSON_FILE)?JSON.parse(fs.readFileSync(JSON_FILE,'utf8')):{note:'AdvHD text layer (tools/engine-sigs/advhd-body.cjs): the ranges that decide, static, read only',games:{}};
function header(fx=read()){
 const id=n=>n.replace(/-/g,'_'),FIELDS=['lines','linesEnd','typing','shown','cells','cellsEnd','boxes','boxesEnd','pad','ink','middleX','middleY','projection','changed',/* the later builds' only: 0 */'scale','vertical','top','gap','rubyHigh','rubyTimes','rowHigh','rowTimes','below','fade','first','edge'];
 const out=['// generated from validation/fixtures/engine-sigs/advhd-body.json (tools/engine-sigs/advhd-body.cjs header)','#pragma once','struct AdvhdWindow{unsigned va;const char*hex;};'];
 for(const [n,g] of Object.entries(fx.games)){out.push('static const AdvhdWindow AdvhdBody_'+id(n)+'[]={',g.segments.map(s=>' {'+s[0]+',"'+s[1]+'"}').join(',\n')+'};','static const unsigned AdvhdSites_'+id(n)+'[][2]={'+g.expect.sites.map(s=>'{'+s+'}').join(',')+'};');}
 out.push('static const char *const AdvhdFields[]={'+FIELDS.map(f=>'"'+f+'"').join(',')+'};');
 out.push('struct AdvhdBodyGame{const char*name;unsigned va,size,text,textSize;const AdvhdWindow*w;int n;unsigned vtable,draw,base,add;const unsigned(*sites)[2];int ns;unsigned f['+FIELDS.length+'];};','static const AdvhdBodyGame AdvhdBodyGames[]={');
 out.push(Object.entries(fx.games).map(([n,g])=>' {"'+n+'",'+[g.va,g.size,g.text,g.textSize,'AdvhdBody_'+id(n),g.segments.length,g.expect.vtable,g.expect.draw,g.expect.base,g.expect.add,'AdvhdSites_'+id(n),g.expect.sites.length].join(',')+',{'+FIELDS.map(f=>g.expect.fields[f]||0).join(',')+'}}').join(',\n')+'};');
 return out.join('\r\n').replace(/\r?\n/g,'\r\n')+'\r\n';
}
module.exports={find,describe,load,image,header,JSON_FILE,HEADER};
if(require.main===module){const [cmd,...a]=process.argv.slice(2);
 if(cmd==='scan')for(const f of a){const m=load(fs.readFileSync(f));console.log(JSON.stringify(m?describe(find(m)):null));}
 else if(cmd==='add'){const m=load(fs.readFileSync(a[1])),r=find(m);if(!r.ok)throw Error('no match: '+r.why);const fx=read(),merged=[];
  for(const x of r.ranges.sort((p,q)=>p[0]-q[0])){const last=merged.at(-1);if(last&&x[0]<=last[1]+8)last[1]=Math.max(last[1],x[1]);else merged.push([...x]);}
  fx.games[a[0]]={va:m.va,size:m.mem.length,text:m.text,textSize:m.textSize,segments:merged.map(([s,e])=>[s,m.mem.subarray(s-m.va,e-m.va).toString('hex')]),expect:describe(r)};
  if(JSON.stringify(describe(find(image(fx.games[a[0]]))))!==JSON.stringify(describe(r)))throw Error('the ranges alone give something else');
  fs.writeFileSync(JSON_FILE,JSON.stringify(fx,null,1).replace(/\[\s+(\d+),\s+("[0-9a-f]*"|\d+)\s+\]/g,'[$1,$2]')+'\n');}
 else if(cmd==='header')fs.writeFileSync(HEADER,header());
 else{console.error('usage: scan <exe>... | add <name> <exe> | header');process.exit(2);}}
