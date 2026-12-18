// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 (#2426 review: a game copy that keeps its progress in the registry shares that key with the original install, so copying
   the game folder isolates nothing) the registry half of the cold-test save guard, for runs whose saves have no folder the guard can
   find (MeguLit-Adapter on its own copy, saves:'unguarded').

   Before the run HKCU\Software is exported whole. After it, every vendor key (Software\<vendor>, or Wow6432Node\<vendor>) whose
   export differs from the one before is put back: removed and imported again from the copy, or only removed when it did not exist.
   Windows' own keys (Microsoft, Classes, Policies, …) are left alone: the shell writes them all the time and they hold no game
   progress. A last export must then match the one before for every vendor key, else the restore failed and the game is blocked. */
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');

const ROOT='HKEY_CURRENT_USER\\Software';
const WINDOWS=new Set(['microsoft','classes','policies','registeredapplications','clients','wow6432node\\microsoft','wow6432node\\classes']);
const HEADER='Windows Registry Editor Version 5.00\r\n\r\n';

/* .reg text -> Map(vendor group -> its sections, in export order) */
function groups(text,root=ROOT){const out=new Map(),prefix=root.toLowerCase()+'\\';
 const parts=String(text||'').replace(/^﻿/,'').split(/\r?\n(?=\[HKEY_)/);
 for(const part of parts){const m=/^\[(HKEY_[^\r\n]*)\]/.exec(part);if(!m)continue;const key=m[1];if(!key.toLowerCase().startsWith(prefix))continue;
  const rest=key.slice(prefix.length).split('\\');const group=(rest[0].toLowerCase()==='wow6432node'&&rest.length>1?rest.slice(0,2):rest.slice(0,1)).join('\\');
  if(WINDOWS.has(group.toLowerCase())||(rest.length===1&&rest[0].toLowerCase()==='wow6432node'))continue;
  out.set(group,(out.get(group)||'')+part.replace(/\s+$/,'')+'\r\n\r\n');}
 return out;}

/* vendor groups whose export differs between two .reg texts */
function changed(before,after,root=ROOT){const a=groups(before,root),b=groups(after,root);
 return [...new Set([...a.keys(),...b.keys()])].filter(g=>a.get(g)!==b.get(g)).sort();}

/* reg.exe: export(root) -> .reg text; remove(key); import(text) */
function system(dir){const file=n=>path.join(dir,n);const run=args=>execFileSync('reg',args,{windowsHide:true,stdio:'ignore'});
 return {
  export(root){const f=file('registry-now.reg');run(['export',root,f,'/y']);try{return fs.readFileSync(f).toString('utf16le');}finally{try{fs.unlinkSync(f);}catch{}}},
  remove(key){try{run(['delete',key,'/f']);}catch{}},
  import(text){const f=file('registry-import.reg');fs.writeFileSync(f,Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from(text,'utf16le')]));try{run(['import',f]);}finally{try{fs.unlinkSync(f);}catch{}}}};}

/* -> {groups[], errors[]}: puts back every vendor key the run changed, then checks the whole tree again */
function restore(reg,before,root=ROOT){const errors=[];let diff=[];
 try{diff=changed(before,reg.export(root),root);}catch(e){return {groups:[],errors:['registry export: '+String(e?.message||e).slice(0,80)]};}
 const old=groups(before,root);
 for(const g of diff){try{reg.remove(root+'\\'+g);if(old.has(g))reg.import(HEADER+old.get(g));}catch(e){errors.push('registry '+g+': '+String(e?.message||e).slice(0,80));}}
 try{const left=changed(before,reg.export(root),root);if(left.length)errors.push('registry differs after restore: '+left.join(', ').slice(0,160));}
 catch(e){errors.push('registry export: '+String(e?.message||e).slice(0,80));}
 return {groups:diff,errors};}

module.exports={ROOT,HEADER,groups,changed,restore,system};
