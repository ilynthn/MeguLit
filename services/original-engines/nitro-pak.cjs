// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const kit=require('./kit.cjs');/* E577 shared engine kit */
/* Nitro+ PAK v2/v3 (沙耶の唄 2003 and other early Nitro+ games), as in GARbro (MIT, ArcFormats/NitroPlus/ArcPAK.cs):
   version, count, unpacked index size, packed index size at 0xC; a zlib index from 0x118 (0x114 in version 2). Entry:
   name length, Shift-JIS name, offset (from the index end), unpacked size, unused, packed flag, packed size; packed
   entries are zlib. */
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const sj=kit.SJIS;
function list(file){const b=kit.head(file,0x118),total=kit.size(file);if(b.length<0x118)return null;const version=b.readInt32LE(0),count=b.readInt32LE(4),isz=b.readUInt32LE(12);
 const at=version===2?0x114:0x118;if(version<1||version>3||count<=0||count>100000||isz<2||at+isz>total)return null;let idx;try{idx=zlib.inflateSync(kit.readAt(file,at,isz));}catch{return null;}
 const base=at+isz,out=[];let p=0;
 for(let i=0;i<count;i++){const n=idx.readInt32LE(p);p+=4;if(n<=0||p+n>idx.length)return null;const name=sj.decode(idx.subarray(p,p+n)).replace(/\0[\s\S]*$/,'');p+=n;
  const offset=idx.readUInt32LE(p)+base,unpacked=idx.readUInt32LE(p+4),packed=idx.readUInt32LE(p+12)!==0&&idx.readUInt32LE(p+16)!==0,size=packed?idx.readUInt32LE(p+16):unpacked;p+=20;
  if(offset+size>total)return null;out.push({name,read:()=>packed?zlib.inflateSync(kit.readAt(file,offset,size)):kit.readAt(file,offset,size)});}
 return out;}
// The clips of one .pak, for the voice catalog (game-voice.cjs).
const audio=file=>/\.pak$/i.test(file)?(list(file)||[]).filter(e=>kit.AUDIO_FILE.test(e.name)):null;
/* The scenario (script/<title>.txt in script.pak) is markup: <k> waits for a click, <clear> clears the box,
   <R TEXT="よみ">漢字</R> is ruby, <VOICE NAME="名前" ...> names the speaker. Text between waits is one line.
   (沙耶の唄 writes what the hero hears from the "monsters" as deliberately garbled katakana; it is kept as is.)
   2026-12-14 its Chinese patch keeps the same markup in GBK; read as Shift-JIS it lost a sixth of its lines and could
   never pair after the Japanese files were put back, so the code page is chosen per script (kit.codepage). */
const decode=data=>new TextDecoder(kit.codepage(data)).decode(data);
function parseText(t){const lines=[],ruby=[];
 for(const part of t.split(/<k>|<clear>|<page>/i)){const name=(part.match(/<VOICE[^>]*NAME="([^"]*)"/i)||[])[1];
  const pairs=[...part.matchAll(/<R TEXT="([^"]*)">([\s\S]*?)<\/R>/gi)].filter(m=>m[1]&&m[2]).map(m=>[m[2],m[1]]);
  const text=part.replace(/<R TEXT="[^"]*">([\s\S]*?)<\/R>/gi,'$1').replace(/<[^>]*>/g,'').replace(/[\r\n]+/g,'').replace(/^[　\s]+|[　\s]+$/g,'');
  if(!text||!/[ぁ-ゖァ-ヺ一-龯]/.test(text))continue;if(name){lines.push(name);ruby.push(null);}lines.push(text);ruby.push(pairs.length?pairs:null);}
 return {lines,anchors:[],ruby};}
const parse=data=>parseText(decode(data));
function scriptPak(dir){const f=path.join(dir,'script.pak');try{const l=list(f);if(l&&l.some(e=>/\.txt$/i.test(e.name)))return f;}catch{}return null;}
/* 2026-12-14 沙耶の唄（沙耶之歌）汉化版: the translation moves some waits (<k>) inside a screen, so its script has as many
   lines as the original in only 459 of 469 screens and a whole-file count never matched. Screens (<clear>) are kept one
   for one, so a patch's script is paired screen by screen: a screen with the same number of lines takes the patch's,
   without a calibrated wait map any other keeps the running Japanese lines (translated ahead like an unpatched line). */
function screens(t){return t.split(/<clear>/i).map(parseText);}
const scripts=file=>(list(file)||[]).filter(e=>/\.txt$/i.test(e.name));
const byName=file=>new Map(scripts(file).map(e=>[path.posix.basename(e.name.replace(/\\/g,'/')).toLowerCase(),e]));
const samePak=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
// The translation sometimes copies the Japanese ruby next to the name in
// parentheses. It belongs above the Japanese word. Keeping a second copy
// in the translation makes the language detector reject the whole line.
function translationBody(text,pairs){
 for(const [base,reading] of pairs||[])text=text.replaceAll(base+'（'+reading+'）',base);
 return text;
}
// Waits moved by a particular translation. A pair of scenario digests
// pins every offset. Never interpolate by line count or shift later screens.
// Parts keep their original index, so both directions use the same join.
function parts(block,split,omit=[]){
 const out=[];
 if(!Array.isArray(omit)||split&&!Array.isArray(split))return out;
 for(const [i,text] of block.lines.entries()){
  if(omit.includes(i))continue;
  if(split?.[0]===i){
   const at=split[1];
   if(!Number.isInteger(at)||at<=0||at>=text.length)return [];
   out.push({i,text:text.slice(0,at).trim()},{i,text:text.slice(at).trim()});
  }else out.push({i,text});
 }
 return out;
}
// CHOICE labels belong to the buttons, never to the sequence of waits.
// The patch changed the encoding of TEXT but left the jump labels in SJIS.
function buttons(raw){
 const groups=[],decoder=new TextDecoder(kit.codepage(raw));
 const bytes=raw.toString('latin1');
 let end=-1;
 for(const m of bytes.matchAll(/<CHOICE HREF="([^"]+)" TEXT="([^"]+)"[^>]*><\/A>/gi)){
  if(end<0||bytes.slice(end,m.index).trim())groups.push([]);
  groups.at(-1).push({key:m[1],text:decoder.decode(Buffer.from(m[2],'latin1'))});
  end=m.index+m[0].length;
 }
 return groups;
}
function choicePairs(jaDir,zhDir){
 const out=[];
 if(!jaDir)return out;
 const zh=zhDir&&byName(path.join(zhDir,'script.pak'));
 for(const [name,entry] of byName(path.join(jaDir,'script.pak'))){
  const other=zh?.get(name),chinese=other?buttons(other.read()):[];
  for(const group of buttons(entry.read())){
   if(group.length<2||group.length>12)continue;
   const match=chinese.find(g=>g.length===group.length&&g.every((b,i)=>b.key===group[i].key));
   if(!match&&zhDir)continue;
   out.push(group.map((b,i)=>({japanese:b.text,chinese:match?.[i].text||''})));
  }
 }
 return out;
}
// Several waits contain two indented paragraphs. The engine can page between
// them. Only unambiguous paragraphs with the same split in both scripts pair.
function paragraphs(running,paired,original){
 const index=new Map();
 for(let i=0;i<running.length;i++){
  const a=running[i].split(/　+/);
  if(a.length<2)continue;
  const b=paired[i]?.split(/　+/);
  if(b?.length!==a.length)continue;
  for(const [j,text] of a.entries()){
   if(!text||!b[j])continue;
   const japanese=original?b[j]:text,chinese=original?text:b[j];
   index.set(text,index.has(text)?null:{status:'exact',indices:[i],japanese,captured:chinese,translation:chinese});
  }
 }
 return index;
}
function pairedScreens(jp,cn){
 const a=screens(decode(jp)),b=screens(decode(cn));
 if(a.length!==b.length)return null;
 const digest=bytes=>require('node:crypto').createHash('sha256').update(bytes).digest('hex');
 const ja=digest(jp),zh=digest(cn);
 const plan=require('../../core/profiles/seed.cjs').seeds().games.find(g=>g.engine==='nitropak'&&
  g.ext?.nitroWaits?.ja===ja&&g.ext.nitroWaits.zh===zh)?.ext.nitroWaits.screens;
 return a.map((j,k)=>{
  const z=b[k],rule=plan?.[k];
  const japanese=z.lines.map(()=>''),ruby=z.lines.map(()=>null),chinese=j.lines.slice();
  if(j.lines.length===z.lines.length||rule){
   const left=parts(j,rule?.splitJa,rule?.omitJa),right=parts(z,rule?.splitZh);
   if(left.length===right.length){
    const translations=new Map();
    left.forEach(({i,text},n)=>{
     const other=right[n],readings=j.ruby[i]?.filter(([base])=>text.includes(base));
     japanese[other.i]+=text;
     if(readings?.length)(ruby[other.i]??=[]).push(...readings);
     translations.set(i,(translations.get(i)||'')+translationBody(other.text,readings));
    });
    for(const [i,text] of translations)chinese[i]=text;
   }
  }
  return {japanese,ruby,chinese};
 });
}
function patchLines(base,found){
 const running=scriptPak(found.running);if(!running)return null;
 for(const dir of found.dirs){
  const file=scriptPak(dir);if(!file||samePak(file,running))continue;
  const theirs=byName(file),ours=byName(running);
  let any=false;
  const out=base.map(scene=>{
   const zh=theirs.get(scene.name.toLowerCase()),ja=ours.get(scene.name.toLowerCase());if(!zh||!ja)return scene;
   const pairs=pairedScreens(ja.read(),zh.read());if(!pairs)return scene;
   const lines=pairs.flatMap(block=>block.chinese);
   if(lines.length!==scene.lines.length)return scene;
   any=true;return {...scene,patched:true,lines};});
  if(any)return out;
 }
 return null;
}
/* 2026-12-14 the other way round: the Chinese build running, the Japanese script.pak kept aside (its bakup folder). A whole-file
   count drifted after the first moved wait and the pairing was refused as unrelated text (26 of 100 sampled), so Japanese
   lines are put in the running order screen by screen; a screen whose line counts differ needs a calibrated wait map. */
function realign(loc,ain,runtime,runningDir){
 const running=scriptPak(runningDir),own=fs.statSync(loc.target,{throwIfNoEntry:false})?.isFile()?loc.target:scriptPak(loc.target);
 if(!running||!own||samePak(running,own))return ain;
 const japanese=byName(own),lines=[],ruby=[];
 for(const e of scripts(running)){
  const ja=japanese.get(path.posix.basename(e.name.replace(/\\/g,'/')).toLowerCase());
  const raw=e.read(),pairs=ja&&pairedScreens(ja.read(),raw);
  if(!pairs){for(const _ of parse(raw).lines){lines.push('');ruby.push(null);}continue;}
  for(const block of pairs){lines.push(...block.japanese);ruby.push(...block.ruby);}
 }
 return lines.length===runtime.lines.length?{...ain,lines,ruby:ruby.some(Boolean)?ruby:undefined,structure:runtime.structure,realigned:true}:ain;
}
/* E577 kit.engine: one script archive, base names, archive order */
const engine=kit.engine({id:'nitro-pak',hint:'script.pak',overlay:false,archives:{find:dir=>scriptPak(dir),list,entry:/\.txt$/i,sort:false},parse,test:n=>/\.txt$/i.test(n),extra:{patchLines,realign,refreshScreenPairs:true}});
function scriptScene(buf,name){
 return require('./nitro-script-rows.cjs').markupScene(name,[{source:decode(buf)}]);
}
/* core/hook-codepage.cjs: the Chinese build's script is GBK and so is what the game hands its ANSI text calls */
function codepage(dir){const file=scriptPak(dir),entry=file&&scripts(file)[0];return entry?kit.codepage(entry.read()):'';}
module.exports={audio,...require('./scenario-events.cjs').semanticReader(engine,scriptScene),list,parse,engine,codepage,translationBody,choicePairs,paragraphs};
