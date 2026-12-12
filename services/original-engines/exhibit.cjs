// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* E588 ExHIBIT (Exhibit / Yuzusoft-era small brands; ~100 company releases: 白銀のソレイユ, プリンセスエヴァンジール, 桜の森ドリーマーズ …).
   Format references (read, not copied): jialiang/shirogane-analysis (format notes, round-tripped on 418 scripts of 白銀のソレイユ),
   regomne/chinesize ExHIBIT (decRld / extRld) and marcussacana/RLDManager with its MIT Python port DrSimp515/RLDManager-py (key
   table, known seeds -> rld-seeds.json).
     rld*.rld  loose files. Header (16 bytes, plain): "\0DLR", u32 version, u32 first instruction offset, u32 instruction count.
               Some titles XOR the dwords from 0x10 up to min(size, 0xFFCF) & ~3 with a key table made from one 32-bit seed
               (index & 0xFF into 256 of the 624 entries); the seed is per title and not recoverable, so only plain scripts and
               the known seeds are read
     code      self-describing instructions: u32 word, op = word & 0xFFFF, ints = (word >> 16) & 0xFF, strings = (word >> 24) & 0xF,
               then ints × i32, then the NUL-terminated strings. A script parses when its instruction count ends exactly at the
               end of the file; that is also how a seed is recognised
     text      op 0x1C: 7 ints, 2 strings: the speaker label and the line; op 0x15: choices (10 strings, "*" = unused);
               inside a line \n is a LF, 《base:reading》 is ruby (the base is kept)
   Lines come in instruction order (label before its line), so a GBK patch's rld pairs 1:1. */
const kit=require('./kit.cjs'),seeds=require('./rld-seeds.json');
const SEEDS=Object.values(seeds.seeds).map(s=>Number(s)>>>0);

/* the 624-entry key table (MSVC-style seed buffer, mixed twister-like), as in RLDManager */
function keyTable(seed){seed>>>=0;const keys=new Array(0x270);let st=seed;
 for(let i=0;i<0x270;i++){const prod=Math.imul(st,0x10dcd)>>>0;keys[i]=((st&0xffff0000)|(((prod+1)>>>0)>>>16))>>>0;st=(Math.imul(st,0x1c587629)+0x10dce)>>>0;}
 const ori=keys.slice();
 for(let i=0;i<keys.length;i++){const cur=keys[i],nxt=i+1>=keys.length?0:i+1;let m=((keys[nxt]^cur)&0x7fffffff)^cur;const carry=m&1;m=m>>>1;if(carry)m^=0x9908b0df;
  let idx=i+0x18d;if(idx>=keys.length)idx-=keys.length;m=(m^ori[idx])>>>0;ori[i]=m;
  m=(m^(m>>>11))>>>0;m=(m^((m&0xff3a58ad)<<7))>>>0;m=(m^((m&0xffffdf8c)<<15))>>>0;keys[i]=((((m>>>18)^m)>>>0)^seed)>>>0;}
 return keys;}
function crypt(buf,seed){const b=Buffer.from(buf),t=keyTable(seed);let n=Math.min(b.length,0xffcf);n-=n%4;
 for(let off=0x10,k=0;off<n;off+=4,k++)b.writeUInt32LE((b.readUInt32LE(off)^t[k&0xff])>>>0,off);return b;}

/* The seed is a constant of the game's exe. key0 (the key of the first dword) depends only on initial keys 0, 1 and 0x18d, which
   the LCG gives in closed form (state_j = A^j * seed + S_j), so every 4-byte window of the exe is tried against the first
   instruction word of a script cheaply; survivors are confirmed by parsing the whole file. */
const LA=0x1c587629,LC=0x10dce,LP=new Uint32Array(0x18e),LS=new Uint32Array(0x18e);
{let p=1,s=0;for(let j=0;j<0x18e;j++){LP[j]=p;LS[j]=s;s=(Math.imul(s,LA)+LC)>>>0;p=Math.imul(p,LA)>>>0;}}
const initKey=(seed,j)=>{const st=(Math.imul(LP[j],seed)+LS[j])>>>0,prod=Math.imul(st,0x10dcd)>>>0;return ((st&0xffff0000)|(((prod+1)>>>0)>>>16))>>>0;};
function key0(seed){const k0=initKey(seed,0),k1=initKey(seed,1),k2=initKey(seed,0x18d);let m=((k1^k0)&0x7fffffff)^k0;const c=m&1;m=m>>>1;if(c)m^=0x9908b0df;m=(m^k2)>>>0;
 m=(m^(m>>>11))>>>0;m=(m^((m&0xff3a58ad)<<7))>>>0;m=(m^((m&0xffffdf8c)<<15))>>>0;return ((((m>>>18)^m)>>>0)^seed)>>>0;}
/* seeds hiding in an exe: every offset whose key0 turns the script's first instruction word into a plausible one */
function seedsFromExe(exe,script){if(script.length<0x14||script.readUInt32LE(8)!==0x10)return [];const enc=script.readUInt32LE(0x10),out=[];
 for(let i=0;i+4<=exe.length;i++){const sd=exe.readUInt32LE(i);if(!sd||sd===0xffffffff)continue;const w=(enc^key0(sd))>>>0;
  if((w&0xffff)<0x200&&((w>>>16)&0xff)<=16&&((w>>>24)&0xf)<=10&&(w>>>28)===0)out.push(sd);}return out;}
const exeTried=new Map();/* dir -> failed searches: an exe scan costs seconds, so a folder whose seed is not in its exe is searched twice at most */
function exeSeeds(dir,script){const tried=exeTried.get(dir)||0;if(tried>=3)return [];exeTried.set(dir,tried+1);const fs=require('node:fs'),path=require('node:path'),out=new Set();let names=[];try{names=fs.readdirSync(dir).filter(n=>/.exe$/i.test(n));}catch{}
 for(const n of names){let b;try{const f=path.join(dir,n);if(fs.statSync(f).size>96<<20)continue;b=fs.readFileSync(f);}catch{continue;}for(const sd of seedsFromExe(b,script))out.add(sd);}return [...out];}
/* [{op, ints, strs:[Buffer]}] when the whole file parses as the declared instruction count, else null */
function walk(b){if(b.length<0x14||b.toString('latin1',1,4)!=='DLR')return null;const first=b.readUInt32LE(8),count=b.readUInt32LE(12);if(first<0x10||first>b.length||!count||count>5e6)return null;
 const out=[];let p=first;
 for(let n=0;n<count;n++){if(p+4>b.length)return null;const w=b.readUInt32LE(p),ints=(w>>>16)&0xff,ns=(w>>>24)&0xf;p+=4;if(p+ints*4>b.length)return null;
  const iv=[];for(let i=0;i<ints;i++)iv.push(b.readInt32LE(p+i*4));p+=ints*4;const strs=[];
  for(let i=0;i<ns;i++){const z=b.indexOf(0,p);if(z<0)return null;strs.push(b.subarray(p,z));p=z+1;}
  out.push({op:w&0xffff,variant:w>>>28,ints:iv,strs});}
 return p===b.length?out:null;}
let lastSeed=null;
/* the plain script bytes and its instructions: plain first, then the seed that worked last, then every known seed */
function open(buf,dir){const tries=[null,lastSeed,...SEEDS].filter((s,i,a)=>(s!==null||i===0)&&a.indexOf(s)===i);
 for(const s of tries){const b=s===null?buf:crypt(buf,s),w=walk(b);if(w){if(s!==null)lastSeed=s;return {bytes:b,ins:w};}}
 if(dir&&looksRld(buf))for(const s of exeSeeds(dir,buf)){const b=crypt(buf,s),w=walk(b);if(w){lastSeed=s;return {bytes:b,ins:w};}}
 return null;}
const skip=t=>!t||t==='*'||t==='$noname$';
const rubyless=t=>t.replace(/《([^:》]*):[^》]*》/g,'$1');
let gameDir=null;
function annotated(value){
 const ruby=[],readings=[];
 let removed=0;
 const text=kit.trimBoth(value.replace(/\r\n?|\n/g,'\n')).replace(/《([^:》]*):([^》]*)》/g,(tag,base,reading,i)=>{
  const start=i-removed;
  removed+=tag.length-base.length;
  if(base&&reading){
   readings.push({start,end:start+base.length,reading});ruby.push([base,reading]);
  }
  return base;
 });
 return {text,...(ruby.length&&{readings,ruby})};
}
function readInstructions(buf,scene,settings){
 const o=open(Buffer.isBuffer(buf)?buf:Buffer.from(buf),settings?.dir??gameDir);
 if(!o)return {lines:[],anchors:[]};
 const items=[];
 for(const [pos,i] of o.ins.entries()){
  if(i.op===0x1c&&i.strs.length>=2)items.push({pos,k:'say',label:i.strs[0],text:i.strs[1]});
  // Preserve the original string slot. A nearby integer need not be a jump.
  else if(i.op===0x15){
   for(const [selection,text] of i.strs.entries())items.push({pos,k:'choice',text,selection});
  }
  // The 0C save-slot title and 71 overlay are independent of the dialogue.
  // 30's comma-separated character definition isn't a displayed name.
  else if(scene&&i.strs.length===1){
   if(i.op===0x0c)items.push({pos,k:'title',text:i.strs[0]});
   if(i.op===0x71&&i.strs[0].some(c=>c>=0x80))items.push({pos,k:'ui',text:i.strs[0]});
  }
 }
 const dec=kit.decoder(items.flatMap(x=>[x.label,x.text].filter(Boolean))),lines=[];
 let menu=null;
 function flush(){if(menu)scene.select(menu.pos,menu.options);menu=null;}
 for(const x of items){
  if(menu&&x.pos!==menu.pos)flush();
  const t=dec.decode(x.text);if(skip(t))continue;
  if(x.k==='say'){if(/^[\x20-\x7e]*$/.test(t)&&(t.match(/,/g)||[]).length>=2)continue;const l=dec.decode(x.label);if(!skip(l))lines.push(l);}
  const s=kit.trimBoth(rubyless(t).replace(/\r\n|\r/g,'\n'));if(!s)continue;
  lines.push(s);
  if(!scene)continue;
  const cmd=o.ins[x.pos],fields={...annotated(t),command:cmd.op};
  if(x.k==='choice'){
   menu??={pos:x.pos,options:[]};
   menu.options.push({...fields,selection:x.selection});
  }else if(x.k==='say'){
   const label=dec.decode(x.label),plate=skip(label)?null:annotated(label);
   const next=o.ins[x.pos+1];
   if(next?.op===0x1e&&!next.ints.length&&!next.strs.length){
    fields.controls=[{type:'clear',at:fields.text.length}];
   }
   // 0x520e001c identifies the actor in integer slot zero. Older
   // seven-integer messages and the displayed label are independent.
   if(cmd.variant===5&&cmd.ints.length===14&&cmd.strs.length===2&&o.bytes.readUInt32LE(8)===0x114){
    const key=settings?.characters?.get(cmd.ints[0]);
    if(key)fields.speakerId=key;
   }
   scene.message(x.pos,fields.text,plate?.text||'',null,fields);
   if(plate?.text&&scene.result().model)Object.assign(scene.result().model.records.at(-2),plate);
  }else require('./semantic-rows.cjs').add(scene.result().model,x.pos,x.k,'',fields);
 }
 flush();
 return {lines,anchors:[]};
}
/* titles that encrypt their scripts with a seed not in the table: say so */
function looksRld(buf){return buf.length>=0x14&&buf.toString('latin1',1,4)==='DLR';}
const parse=buf=>readInstructions(buf);
const engine=kit.engine({id:'exhibit',hint:'rld\*.rld',loose:{name:/\.rld$/i,subs:['','rld','dat']},parse,test:n=>/\.rld$/i.test(n)});
const baseScenes=engine.scenes;engine.scenes=dir=>{gameDir=dir;return baseScenes(dir);};
engine.unsupported=dir=>{let seen=false;for(const s of engine.scenes(dir).slice(0,40)){let b;try{b=s.read();}catch{continue;}if(!looksRld(b))continue;seen=true;if(open(b,dir))return '';}return seen?'EXHIBIT_SEED':'';};
engine.REASONS={EXHIBIT_SEED:'这个 ExHIBIT 游戏的 rld 脚本用了按作品不同的种子加密，种子不在已知表里，暂时读不了'};
function semanticScript(buf,name,settings){
 const scene=require('./scenario-events.cjs').scenario(name);
 readInstructions(buf,scene,settings);
 return scene.result().model;
}
// Only the explicit defChara table in this script's own directory can
// establish the internal name. Never join character data on display text.
function actorTable(file,dir){
 const names=new Map();
 if(!file||kit.size(file)>4<<20)return names;
 const o=open(require('node:fs').readFileSync(file),dir);
 if(!o||o.bytes.readUInt32LE(8)!==0x114)return names;
 const bytes=o.ins.filter(i=>i.op===0x30&&i.strs.length===1).map(i=>i.strs[0]);
 const dec=kit.decoder(bytes);
 for(const data of bytes){
  const fields=dec.decode(data).split(',');
  if(fields.length!==14||!/^\d+$/.test(fields[0])||!/^\d*$/.test(fields[1])||!/^\d*$/.test(fields[2]))continue;
  const id=Number(fields[0]),name=fields[3].trim();
  if(id<=0||id>0x7fffffff)continue;
  const unknown=skip(name)||/^[?？]+$/.test(name)||name.includes('\ufffd');
  names.set(id,names.has(id)||unknown?null:name);
 }
 return names;
}
function semanticScenes(dir){
 const path=require('node:path'),scripts=new Map(),tables=new Map(),cache=new Map();
 // kit.engine resolves duplicate loose filenames in source order.
 for(const file of engine.sources(dir)){
  const base=path.basename(file).toLowerCase(),folder=path.dirname(file);
  scripts.set(base,folder);
  if(base==='defchara.rld')tables.set(folder,tables.has(folder)?null:file);
 }
 return baseScenes(dir).map(scene=>{
  const folder=scripts.get(scene.name.toLowerCase());
  if(!cache.has(folder))cache.set(folder,actorTable(tables.get(folder),dir));
  return semanticScript(scene.read(),scene.name,{dir,characters:cache.get(folder)});
 }).filter(model=>model.records.length);
}
module.exports={semanticSources:engine.sources,semanticScenes,semanticScript,engine,parse,keyTable,crypt,walk,open,key0,seedsFromExe};
