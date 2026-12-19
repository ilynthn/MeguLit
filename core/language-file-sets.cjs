// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 a release that keeps each language in its own launcher and its own data files, side by side in one folder
   (ファタモルガーナの館, KiriKiri: fata_jp.exe / fata_cn.exe / fata_en.exe, data_jp.xp3 + dtjp.xp3 / data_zh.xp3 + dtcn.xp3 /
   data_en.xp3 + dten.xp3). Each launcher loads only its own set, so switching language means starting the other launcher:
   nothing in the game folder is written, moved or backed up; the library's program is the only thing that changes.
   One mechanism for every engine. An engine file (core/profiles/engines/*.cjs) declares the data files that can carry one
   language each with `languageFiles` (file extensions); engines that declare none take no part. A folder is such a release
   only when it holds those files tagged with a language (_jp, _zh, dtcn ...) and launchers of one family tagged the same way. */
const fs=require('node:fs'),path=require('node:path');
const {launcherLanguage,isGameProgram,family}=require('./launcher-language.cjs');
const ADAPTER='language-file-set';
/* every extension some engine file declares in languageFiles, lower case without the dot */
function declaredExtensions(){
 const P=require('./profiles/index.cjs'),out=new Set();
 for(const f of fs.readdirSync(P.ENGINE_DIR).filter(n=>n.endsWith('.cjs'))){const e=P.loadEngine(f.slice(0,-4));for(const x of Array.isArray(e?.languageFiles)?e.languageFiles:[])out.add(String(x).toLowerCase().replace(/^\./,''));}
 return out;
}
const TAG={jp:'ja',ja:'ja',jpn:'ja',cn:'zh',zh:'zh',chs:'zh',cht:'zh',sc:'zh',tc:'zh',en:'en',eng:'en'};
/* data_jp.xp3, patch_cn.xp3, dtjp.xp3: the language of a data file of a declared kind, or '' for a shared one (data.xp3) */
function archiveLanguage(name,extensions){
 const m=/^(?:.*[_. -]|dt)(jpn?|ja|cn|zh|chs|cht|sc|tc|eng?)\.([a-z0-9]+)$/i.exec(name);
 return m&&extensions.has(m[2].toLowerCase())?TAG[m[1].toLowerCase()]||'':'';
}
function detect(gameDir,executable){
 if(!executable)return null;
 let names;try{names=fs.readdirSync(gameDir,{withFileTypes:true}).filter(e=>e.isFile()).map(e=>e.name);}catch{return null;}
 const extensions=declaredExtensions();if(!extensions.size)return null;
 const archives={};
 for(const n of names){const l=archiveLanguage(n,extensions);if(l)(archives[l]??=[]).push(n);}
 if(!archives.ja||Object.keys(archives).length<2)return null;
 const programs=names.filter(isGameProgram).map(n=>path.join(gameDir,n));
 const selected=programs.find(p=>p.toLowerCase()===path.join(gameDir,path.basename(executable)).toLowerCase());
 if(!selected)return null;
 const stem=family(selected,programs),launchers={};
 for(const p of programs){const l=launcherLanguage(p,programs);if(l&&family(p,programs)===stem&&archives[l])launchers[l]??=p;}
 const current=launcherLanguage(selected,programs);
 if(!launchers.ja||!launchers[current]||Object.keys(launchers).length<2)return null;
 const other=launchers.zh||launchers.en||'';
 const base={adapter:ADAPTER,current,executable:selected,japanese:launchers.ja,translated:current==='ja'?other:selected,
  launchers:Object.fromEntries(Object.entries(launchers).map(([l,p])=>[l,path.basename(p)])),
  files:Object.fromEntries(Object.entries(archives).map(([l,list])=>[l,list.sort()])),cells:0,pending:0,bytes:0};
 if(current==='ja')return {...base,state:'applied'};
 return {...base,state:'restorable',pending:1};
}
/* the program to start for Japanese (apply) or for the translation again (undo); no file in the folder changes */
function target(gameDir,executable,japanese){
 const d=detect(gameDir,executable);if(!d)throw Error(japanese?'NOTHING_TO_RESTORE':'NOT_APPLIED');
 if(japanese&&d.state!=='restorable')throw Error('NOTHING_TO_RESTORE');
 if(!japanese&&(d.state!=='applied'||!d.translated))throw Error('NOT_APPLIED');
 const exe=japanese?d.japanese:d.translated;
 return {adapter:ADAPTER,exe,launcher:path.basename(exe),language:japanese?'ja':launcherLanguage(exe,[exe,d.japanese]),applied:0,restored:0,skipped:[]};
}
module.exports={ADAPTER,detect,target,_internal:{archiveLanguage}};
