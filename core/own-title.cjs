// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The title a game states itself, and whether a VNDB entry found by another name can be that game (2026-12-24: two games were listed
   as other works, because the name of their program is the first word, or the initials, of the other work's title).
     engine  the caption its engine data gives the window: the player reads it on every start
     program the program's version information, or Unity's product name: often the engine's or an internal name, so it only helps to
             find the work, and speaks against one only when it is written in Japanese
   Files are read once per state of the program, a few KiB each; nothing is started. */
const fs=require('node:fs'),path=require('node:path');
const {oneWord}=require('./library-title.cjs');
const ENGINE_NAME=/^(?:setting tyrano|loading.*|tyranoscript|game|untitled|new project|project\d*|cs2|siglus.*|reallive|.*script ?engine.*|.*general interpreter.*|tvp\(kirikiri\).*|.*(?:実行エンジン|吉里吉里).*|nw\.?js|electron|unity ?player|defaultproduct|main ?window)$/i;
const EDITION=/体験版|製品版|試遊版|無料版|フリー版|フリー体験版|完全版|パッケージ版|DL版|ダウンロード版|\btrial\b|\bdemo\b/i;
const VERSION=/\s*(?:ver(?:sion)?\.?\s*|v)\d+(?:\.\d+)*[a-z]?\s*$/i;
/* without what an edition adds: sugar*star*dream*(体験版ver1.00) -> sugar*star*dream* */
function clean(title){
 let t=String(title||'').normalize('NFC').replace(/[\0-\x1f]+/g,' ').trim();
 for(let last='';last!==t;){last=t;t=t.replace(VERSION,'').replace(/\s*[(（【［\[]([^()（）【】［］\[\]]*)[)）】］\]]\s*$/u,(m,inner)=>EDITION.test(inner)||VERSION.test(inner)?'':m).replace(/\s*[-－ー~～]\s*([^-－~～]{0,20}?)\s*[-－ー~～]\s*$/u,(m,inner)=>EDITION.test(inner)?'':m).trim();}
 return t.slice(0,120);
}
/* half-width kana and private-use characters are what another code page looks like when it is read as Japanese */
const broken=t=>/[｡-ﾟ-�]/.test(t);
const usable=t=>{const c=clean(t);return c.length>=2&&!broken(c)&&!ENGINE_NAME.test(c.normalize('NFKC'))?c:'';};
const sjis=bytes=>{try{return new TextDecoder('shift_jis',{fatal:true}).decode(bytes);}catch{return '';}};
const small=(file,limit=1<<20)=>{try{return fs.statSync(file).size<=limit?fs.readFileSync(file):null;}catch{return null;}};
const JAPANESE=/[ぁ-ゖァ-ヺ一-鿿]/;
/* the title the game states, in place of a folder or program name; not a Latin one where the folder has the Japanese or Chinese name */
const better=(own,name)=>{const t=own.engine[0]||'';return t&&(JAPANESE.test(t)||!JAPANESE.test(name))?t:'';};
const text=bytes=>{if(!bytes)return '';if(bytes[0]===0xff&&bytes[1]===0xfe)return bytes.toString('utf16le',2);try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{return sjis(bytes);}};
const parse=s=>{try{return JSON.parse(s.replace(/^﻿/,''));}catch{return {};}};

function captions(dir){
 const out=[];const add=t=>{const c=usable(t);if(c)out.push(c);};
 const has=name=>fs.existsSync(path.join(dir,name));
 if(has('ysbin.ypf')||has('pac')||has('ysbin'))try{add(require('../services/original-engines/yuris.cjs').caption(dir));}catch{}
 for(const f of ['Gameexe.ini','REALLIVEDATA/Gameexe.ini'])add(/^#CAPTION\s*=\s*"([^"\r\n]+)"/mi.exec(sjis(small(path.join(dir,f))||Buffer.alloc(0)))?.[1]);
 add(/^\s*Title\s*=\s*(.+)$/mi.exec(text(small(path.join(dir,'Game.ini'),1<<16)))?.[1]);
 const tyrano=s=>/^;?\s*System\.title\s*=\s*"?([^"\r\n;]+)/mi.exec(s)?.[1];
 for(const f of ['data/Config.tjs','data/system/Config.tjs','resources/app/data/system/Config.tjs','www/data/system/Config.tjs'])add(tyrano(text(small(path.join(dir,f)))));
 for(const f of ['www/data/System.json','data/System.json','resources/app/data/System.json'])add(parse(text(small(path.join(dir,f),4<<20))).gameTitle);
 if(!out.length)try{const T=require('../services/original-engines/tyrano.cjs');for(const c of T.containers(dir).filter(c=>c.file))for(const [name,read] of T.texts(c,/(^|\/)data\/system\/Config\.tjs$/i)){void name;add(tyrano(text(read())));}}catch{}
 return [...new Set(out)];
}
/* ProductName and FileDescription from the program's version resource (UTF-16 strings behind their key) */
function versionNames(exe){
 const out=[];let fd;try{fd=fs.openSync(exe,'r');}catch{return out;}
 try{
  const head=Buffer.alloc(4096);fs.readSync(fd,head,0,4096,0);const pe=head.readUInt32LE(60);if(pe>3000||head.readUInt32LE(pe)!==0x4550)return out;
  const count=head.readUInt16LE(pe+6),table=pe+24+head.readUInt16LE(pe+20);
  for(let i=0;i<count&&table+i*40+40<=head.length;i++){const at=table+i*40;if(head.toString('latin1',at,at+5)!=='.rsrc')continue;
   const size=Math.min(head.readUInt32LE(at+16),24<<20),rsrc=Buffer.alloc(size),n=fs.readSync(fd,rsrc,0,size,head.readUInt32LE(at+20)),from=rsrc.subarray(0,n).lastIndexOf(Buffer.from('VS_VERSION_INFO','utf16le'));if(from<0)continue;
   const info=rsrc.subarray(from,Math.min(n,from+8192));
   for(const key of ['ProductName','FileDescription']){const k=Buffer.from(key+'\0','utf16le'),j=info.indexOf(k);if(j>=4&&info.readUInt16LE(j-4)){const value=info.toString('utf16le',j+k.length,Math.min(info.length,j+k.length+260)).replace(/^\0+/,'').split('\0')[0];if(!/^[\x01-\x1f]/.test(value))out.push(value);}}
  }
 }catch{}finally{fs.closeSync(fd);}
 return out;
}
const seen=new Map();
/* {engine:[titles], program:[titles]} */
function ownTitles(executable){
 const exe=String(executable||'');let stamp;try{const s=fs.statSync(exe);if(!s.isFile())throw 0;stamp=exe.toLowerCase()+'|'+s.size+'|'+s.mtimeMs;}catch{return {engine:[],program:[]};}
 if(seen.has(stamp))return seen.get(stamp);
 const dir=path.dirname(exe),program=versionNames(exe);
 const unity=text(small(path.join(dir,path.basename(exe,path.extname(exe))+'_Data','app.info'),4096)).split(/\r?\n/)[1];if(unity)program.push(unity);
 const value={engine:captions(dir),program:[...new Set(program.map(usable).filter(Boolean))]};
 if(seen.size>400)seen.clear();seen.set(stamp,value);return value;
}

const fold=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu,'');
const pairs=s=>{const c=[...s],out=new Set();for(let i=0;i+1<c.length;i++)out.add(c[i]+c[i+1]);return out;};
/* the same name, one inside the other, or mostly the same characters in the same order */
function alike(a,b){
 const x=fold(a),y=fold(b);if(!x||!y)return false;if(x===y)return true;
 const [s,l]=x.length<y.length?[x,y]:[y,x];if((s.length>=4||s.length>=2&&/[^\x00-\x7f]/.test(s))&&l.includes(s))return true;
 const p=pairs(x),q=pairs(y);let common=0;for(const k of p)if(q.has(k))common++;return p.size+q.size>0&&2*common/(p.size+q.size)>=.5;
}
const KANA=/[ぁ-ゖァ-ヺ]/;
const namesOf=vn=>[vn?.title,vn?.alttitle,...(vn?.titles||[]).flatMap(t=>[t?.title,t?.latin]),...(vn?.aliases||[])].filter(Boolean);
/* whether the game's own title says it is that work / is not that work. names: its folder and program names. A title without kana may
   be a translation VNDB does not have, so it speaks only against a work that no full name of the game points to */
const confirms=(own,vn)=>[...own.engine,...own.program].some(t=>namesOf(vn).some(n=>alike(t,n)));
function contradicts(own,vn,names=[]){
 const list=namesOf(vn);if(!list.length||confirms(own,vn))return false;
 if([...own.engine,...own.program].some(t=>KANA.test(t))&&list.some(n=>JAPANESE.test(n)))return true;
 return own.engine.length>0&&!names.some(n=>!oneWord(n)&&list.some(m=>alike(n,m)));
}
/* a name that says nothing about the work: an archive's number or date with the words of a build (windows_20201120_01343, RJ123456) */
function meaningless(name){
 const t=String(name||'').normalize('NFKC').toLowerCase();
 return /\d{5}/.test(t)&&!t.replace(/windows|win(?:32|64)?|x(?:86|64)|pc|ver(?:sion)?|build|release|game|trial|dl|(?:r|v|b)j|v|[\d\s_.\-()\[\]]+/g,'');
}
module.exports={ownTitles,better,contradicts,confirms,meaningless,clean,namesOf};
