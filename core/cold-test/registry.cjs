// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 (#2426 review: a game copy that keeps its progress in the registry shares that key with the original install, so copying
   the game folder isolates nothing) the registry half of the cold-test save guard, for runs whose saves have no folder the guard can
   find (MeguLit-Adapter on its own copy, saves:'unguarded').

   The run happens on the owner's PC while Steam and everything else keep running, so only keys that belong to this game are ever
   put back (owner: 保护存档不能反过来破坏店主的其他数据). owned(game) lists them before the run, from
     - the Software\… strings in the game's exe and its own DLLs (redistributable runtimes such as steam_api are not the game's),
     - the exe's VersionInfo CompanyName / ProductName and a Unity build's app.info (PlayerPrefs: Software\<company>\<product>),
     - library.registrySaves of the game's seed or diff.
   snapshot exports only those keys; restore() puts back the ones the run changed (a key the run created is removed) and checks them
   again. Every other key of HKCU\Software written during the run (its LastWriteTime) is left as it is and reported as unknown: the
   game is then not cold-tested again. Windows' own keys (Microsoft, Classes, Policies, …) are never looked at. */
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');

const ROOT='HKEY_CURRENT_USER\\Software';
const WINDOWS=new Set(['microsoft','classes','policies','registeredapplications','clients','wow6432node','wow6432node\\microsoft','wow6432node\\classes']);
const HEADER='Windows Registry Editor Version 5.00\r\n\r\n';
const RUNTIME_DLL=/^(steam_api|steamworks|galaxy|eossdk|discord|d3d|dxgi|xinput|x3daudio|xaudio|msvc|vcruntime|ucrtbase|api-ms-|concrt|mfc|openal|fmod|bass|ogg|vorbis|libogg|libvorbis|zlib|libpng|sdl|libcef|chrome_elf|icu|mono|physx|avcodec|avformat|avutil|swscale|swresample|libegl|libgles|nvtt|lunahook|megulit)/i;
const FILE_MAX=96*1024*1024;

const lower=s=>String(s).toLowerCase();
const windowsKey=p=>{const parts=lower(p).split('\\');return WINDOWS.has(parts[0])||WINDOWS.has(parts.slice(0,2).join('\\'));};
/* 'Vendor\Product\Deeper' -> 'Vendor\Product' (at most two levels: everything deeper is under it), '' when it is not a game's key */
function keyOf(raw){const parts=[];for(const c of String(raw).split('\\')){const t=c.trim();if(!t||/[%{}*?<>|"]/.test(t)||t.length>80)break;parts.push(t);if(parts.length===2)break;}
 const p=parts.join('\\');return p&&!windowsKey(p)?p:'';}

function strings(buf){const out=new Set();
 /* ANSI (the system code page of a Japanese game: Shift-JIS) */
 const sjis=new TextDecoder('shift_jis');const latin=buf.toString('latin1');
 for(const m of latin.matchAll(/software\\/gi)){let e=m.index+m[0].length;while(e<buf.length&&buf[e]>=0x20&&buf[e]!==0x22&&e-m.index<200)e++;const k=keyOf(sjis.decode(buf.subarray(m.index+m[0].length,e)));if(k)out.add(k);}
 /* UTF-16 */
 for(const off of [0,1]){const wide=buf.subarray(off,off+((buf.length-off)&~1)).toString('utf16le');
  for(const m of wide.matchAll(/software\\([^\u0000-\u001f"]{1,200})/gi)){const k=keyOf(m[1]);if(k)out.add(k);}}
 return out;}

/* VS_VERSIONINFO strings: the UTF-16 key, padding, then the value */
function versionInfo(buf){const out={};for(const off of [0,1]){const wide=buf.subarray(off,off+((buf.length-off)&~1)).toString('utf16le');
 for(const name of ['CompanyName','ProductName']){if(out[name])continue;const m=new RegExp(name+'\\u0000+([^\\u0000]{1,80})\\u0000').exec(wide);if(m&&m[1].trim())out[name]=m[1].trim();}}return out;}

/* -> ['Vendor\Product', …] relative to HKCU\Software, before the run */
function owned(game,{seed=[]}={}){const exe=String(game?.exe||'');const out=new Set();const add=k=>{const p=keyOf(k);if(p)out.add(p);};
 const dir=path.dirname(exe);let files=[exe];try{files.push(...fs.readdirSync(dir).filter(n=>/\.dll$/i.test(n)&&!RUNTIME_DLL.test(n)).map(n=>path.join(dir,n)));}catch{}
 for(const f of files){let buf;try{if(fs.statSync(f).size>FILE_MAX)continue;buf=fs.readFileSync(f);}catch{continue;}
  for(const k of strings(buf))out.add(k);
  if(f===exe){const v=versionInfo(buf);if(v.CompanyName&&v.ProductName)add(v.CompanyName+'\\'+v.ProductName);if(v.ProductName)add(v.ProductName);if(v.CompanyName)add(v.CompanyName);}}
 try{const u=require('./saves.cjs').unityInfo(exe);if(u)add(u.company+'\\'+u.product);}catch{}
 for(const k of Array.isArray(seed)?seed:[])add(k);
 /* a key under another one is already covered */
 const list=[...out];return list.filter(k=>!list.some(o=>o!==k&&lower(k).startsWith(lower(o)+'\\'))).sort();}

const covers=(owned,key)=>{const k=lower(key);return owned.some(o=>{const l=lower(o);return k===l||k.startsWith(l+'\\')||l.startsWith(k+'\\');});};

/* reg.exe and the LastWriteTime walk: export(key) -> .reg text ('' when the key is missing); remove(key); import(text);
   writtenSince(root, ms) -> key paths under root (relative) written at or after ms */
function system(dir){const file=n=>path.join(dir,n);const run=args=>execFileSync('reg',args,{windowsHide:true,stdio:'ignore'});
 return {
  export(key){const f=file('registry-now.reg');try{run(['export',key,f,'/y']);}catch{return '';}try{return fs.readFileSync(f).toString('utf16le').replace(/^﻿/,'');}finally{try{fs.unlinkSync(f);}catch{}}},
  remove(key){try{run(['delete',key,'/f']);}catch{}},
  import(text){const f=file('registry-import.reg');fs.writeFileSync(f,Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from(text,'utf16le')]));try{run(['import',f]);}finally{try{fs.unlinkSync(f);}catch{}}},
  writtenSince(root,ms){const out=execFileSync('powershell',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'registry-written.ps1'),
   root.replace(/^HKEY_CURRENT_USER\\/,''),String(new Date(ms).toISOString())],{windowsHide:true,encoding:'utf8',maxBuffer:64*1024*1024});
   return out.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);}};}

/* before the run: {keys:[{key, text}]} of the game's keys ('' = not there) and the time the run starts */
function snapshot(reg,keys,root=ROOT){return {root,since:Date.now(),keys:keys.map(key=>({key,text:reg.export(root+'\\'+key)}))};}

/* after the run: -> {restored[], unknown[], errors[]} */
function restore(reg,snap){const {root,keys,since}=snap,errors=[],restored=[];const own=keys.map(k=>k.key);
 /* first, before our own writes: what else was written during the run (Windows' keys and the game's own keys left out) */
 let unknown=[];try{unknown=[...new Set(reg.writtenSince(root,since).filter(k=>!windowsKey(k)&&!covers(own,k)).map(k=>k.split('\\').slice(0,2).join('\\')))].sort();}
 catch(e){errors.push('registry scan: '+String(e?.message||e).slice(0,80));}
 for(const {key,text} of keys){const full=root+'\\'+key;try{
   if(reg.export(full)===text)continue;restored.push(key);reg.remove(full);if(text)reg.import(text.startsWith('Windows Registry')?text:HEADER+text);
   if(reg.export(full)!==text)errors.push('registry differs after restore: '+key);}
  catch(e){errors.push('registry '+key+': '+String(e?.message||e).slice(0,80));}}
 return {restored,unknown,errors};}

module.exports={ROOT,HEADER,owned,strings,versionInfo,snapshot,restore,system,covers};
