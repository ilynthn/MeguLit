// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const kit=require('./kit.cjs');/* E577 shared engine kit */
/* Nitro+ PAK v2/v3 (沙耶の唄 2003 and other early Nitro+ games), as in GARbro (MIT, ArcFormats/NitroPlus/ArcPAK.cs):
   version, count, unpacked index size, packed index size at 0xC; a zlib index from 0x118 (0x114 in version 2). Entry:
   name length, Shift-JIS name, offset (from the index end), unpacked size, unused, packed flag, packed size; packed
   entries are zlib. */
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const sj=kit.SJIS;
function list(file){let b;try{b=fs.readFileSync(file);}catch{return null;}if(b.length<0x118)return null;const version=b.readInt32LE(0),count=b.readInt32LE(4),isz=b.readUInt32LE(12);
 const at=version===2?0x114:0x118;if(version<1||version>3||count<=0||count>100000||isz<2||at+isz>b.length)return null;let idx;try{idx=zlib.inflateSync(b.subarray(at,at+isz));}catch{return null;}
 const base=at+isz,out=[];let p=0;
 for(let i=0;i<count;i++){const n=idx.readInt32LE(p);p+=4;if(n<=0||p+n>idx.length)return null;const name=sj.decode(idx.subarray(p,p+n)).replace(/\0[\s\S]*$/,'');p+=n;
  const offset=idx.readUInt32LE(p)+base,unpacked=idx.readUInt32LE(p+4),packed=idx.readUInt32LE(p+12)!==0&&idx.readUInt32LE(p+16)!==0,size=packed?idx.readUInt32LE(p+16):unpacked;p+=20;
  if(offset+size>b.length)return null;out.push({name,read:()=>packed?zlib.inflateSync(b.subarray(offset,offset+size)):b.subarray(offset,offset+size)});}
 return out;}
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
   any other keeps the running Japanese lines (translated ahead like an unpatched line). */
function screens(t){return t.split(/<clear>/i).map(parseText);}
const scripts=file=>(list(file)||[]).filter(e=>/\.txt$/i.test(e.name));
const byName=file=>new Map(scripts(file).map(e=>[path.posix.basename(e.name.replace(/\\/g,'/')).toLowerCase(),e]));
const samePak=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
function patchLines(base,found){
 const running=scriptPak(found.running);if(!running)return null;
 for(const dir of found.dirs){
  const file=scriptPak(dir);if(!file||samePak(file,running))continue;
  const theirs=byName(file),ours=byName(running);
  let any=false;
  const out=base.map(scene=>{
   const zh=theirs.get(scene.name.toLowerCase()),ja=ours.get(scene.name.toLowerCase());if(!zh||!ja)return scene;
   const a=screens(decode(ja.read())),b=screens(decode(zh.read()));if(a.length!==b.length)return scene;
   const lines=a.flatMap((block,i)=>(b[i].lines.length===block.lines.length?b[i]:block).lines);
   if(lines.length!==scene.lines.length)return scene;
   any=true;return {...scene,patched:true,lines};});
  if(any)return out;
 }
 return null;
}
/* 2026-12-14 the other way round: the Chinese build running, the Japanese script.pak kept aside (its bakup folder). A whole-file
   count drifted after the first moved wait and the pairing was refused as unrelated text (26 of 100 sampled), so Japanese
   lines are put in the running order screen by screen; a screen whose line counts differ gives its lines no original. */
function realign(loc,ain,runtime,runningDir){
 const running=scriptPak(runningDir),own=fs.statSync(loc.target,{throwIfNoEntry:false})?.isFile()?loc.target:scriptPak(loc.target);
 if(!running||!own||samePak(running,own))return ain;
 const japanese=byName(own),lines=[],ruby=[];
 for(const e of scripts(running)){
  const zh=screens(decode(e.read())),ja=japanese.get(path.posix.basename(e.name.replace(/\\/g,'/')).toLowerCase());
  const js=ja?screens(decode(ja.read())):null,same=js?.length===zh.length;
  zh.forEach((block,i)=>{const o=same&&js[i].lines.length===block.lines.length?js[i]:null;
   block.lines.forEach((_,k)=>{lines.push(o?o.lines[k]:'');ruby.push(o?o.ruby[k]:null);});});
 }
 return lines.length===runtime.lines.length?{...ain,lines,ruby:ruby.some(Boolean)?ruby:undefined,structure:runtime.structure,realigned:true}:ain;
}
/* E577 kit.engine: one script archive, base names, archive order */
const engine=kit.engine({id:'nitro-pak',hint:'script.pak',overlay:false,archives:{find:dir=>scriptPak(dir),list,entry:/\.txt$/i,sort:false},parse,test:n=>/\.txt$/i.test(n),extra:{patchLines,realign}});
function scriptScene(buf,name){
 return require('./nitro-script-rows.cjs').markupScene(name,[{source:decode(buf)}]);
}
/* core/hook-codepage.cjs: the Chinese build's script is GBK and so is what the game hands its ANSI text calls */
function codepage(dir){const file=scriptPak(dir),entry=file&&scripts(file)[0];return entry?kit.codepage(entry.read()):'';}
module.exports={...require('./scenario-events.cjs').semanticReader(engine,scriptScene),list,parse,engine,codepage};
