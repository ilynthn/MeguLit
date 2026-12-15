'use strict';
/* E595 a Chinese patch laid over the Japanese release in the same folder (user 2026-11-15, 死に逝く君、館に芽吹く憎悪
   汉化硬盘版: data.xp3 + .sig are the Japanese release, patch.xp3 from a month later with no .sig is the translation,
   KiriKiri reads patch*.xp3 last so it wins). The restore check only saw the KiriKiri language switch and said "already
   Japanese"; importing the Japanese release from the same folder was refused. Read-only here: which files are the
   overlay and why. Turning it off is the import's "remove" step (core/japanese-import-original.cjs), backed up first.
   Overlays: the import's known Chinese overrides (patch*.xp3, update*.ypf, archives named cn/chs/汉化), when this folder
   also holds the release they lie over. Signs, any one is enough:
   - the overlay's own text is Chinese (lines with Han but no kana outnumber lines with kana)
   - every release archive carries a signature (.sig) and the overlay does not
   - the folder or a file beside it says 汉化 / 中文 (a translated "hard disk edition")

   2026-12-14 a patch that replaced the release's own files and left the Japanese ones beside them (沙耶の唄 with a fan
   patch: script.pak / system.pak / system.dll replaced, the originals in bakup\). Three ways a patch leaves them:
   - a backup folder (bak, bakup, backup, 备份, 原版, 还原 …) that mirrors the replaced files
   - a renamed copy next to the replaced file (X.bak, X.orig, X.old, X_bak.ext, and X.bak for X.ext)
   - its own restore pack (还原 / 恢复 / restore / uninstall / 原版 … .zip / .7z / .rar) holding the replaced files, or
     a program of that kind (uninstall.exe, 卸载.exe, 还原.exe) that is a self-extracting archive. The pack's
     directory is read (core/patch-pack.cjs); the program is never started. One that cannot be read as an archive
     (NSIS, Inno Setup) is only named, so the dialog can say MeguLit will not run it, and only when it is the patch's
     own (core/patch-pack.cjs uninstallers): the game's own uninstaller would remove the whole game
   A copy counts when its content differs from the file in use. The folder must also show a translation, so the
   backups an official updater leaves are never taken for one: a name that says 汉化 / 中文 / chs, a text file beside
   the game that speaks of the translation, or the kept copy reading as Japanese where the file in use reads as Chinese.
   A kept copy that reads as Chinese where the file in use reads as Japanese is the other way round and is left out.
   Putting them back is the import's "replace" step: the file in use moves to MeguLit's backup, the kept copy is
   copied in (the patch's own backup stays where it is), undo returns every byte. */
const fs=require('node:fs'),path=require('node:path');
const KANA=/[ぁ-ゖァ-ヺ]/,HAN=/[一-鿿]/,MARK=/汉化|漢化|中文|简体|繁體|簡體/;
const NAMED=/汉化|漢化|中文|简体|繁體|簡體|(?:^|[^a-z])(?:chs|cht)(?![a-z])/i,SPOKEN=/汉化|漢化|中文化|中文版|中文补丁|中文補丁|简体中文|簡體中文|繁體中文/;
const KEPT_DIR=/bak|back[ _-]?up|bkup|(?:^|[^a-z])(?:old|orig(?:inal)?|restore|uninstall)(?![a-z])|备份|備份|原版|原文件|原档|原檔|还原|還原|恢复|恢復|日文|日版|日本語|バックアップ/i;
const KEPT_EXT=/\.(?:bak\d*|backup|bk|orig|org|old|原版|备份|備份)$/i;
const KEPT_INFIX=/^(.+?)[ ._-]*[[(（]?(?:bak|backup|orig|original|old|备份|備份|原版)[\])）]?(\.[^.]+)$/i;
const PACK=/\.(?:zip|7z|rar)$/i,PACK_NAME=/还原|還原|恢复|恢復|卸载|卸載|原版|日文|备份|備份|restore|uninstall|back[ _-]?up|bak/i;
const UNINSTALLER=/卸载|卸載|还原|還原|恢复|恢復|復元|アンインストール|uninst|unins\d|restore/i;
const HIRA=/[ぁ-ゖ]/g,HANS=/[一-鿿]/g,TEXT_PER_KB=20,MAX_KEPT=2000;
function importer(){return require('./japanese-import-original.cjs');}
const stat=f=>{try{return fs.statSync(f);}catch{return null;}};
/* Chinese share of an xp3's readable text (.ks / .txt / .csv / .tjs), or null when nothing could be read */
function xp3Chinese(file){
 let x,l;try{x=require('../services/original-engines/xp3.cjs');l=x.list(file)?.files;}catch{return null;}if(!l)return null;
 let han=0,kana=0;const td=new TextDecoder('gbk'),sj=new TextDecoder('shift_jis');
 for(const e of l.filter(e=>!e.encrypted&&/\.(ks|txt|csv|tjs)$/i.test(e.name)&&e.size<2e6).slice(0,60)){let b;try{b=x.read(file,e);}catch{continue;}if(!Buffer.isBuffer(b))continue;
  let t;if(b[0]===0xff&&b[1]===0xfe)t=b.toString('utf16le');else{const u=b.toString('utf8');if(!u.includes('�'))t=u;else{const g=td.decode(b),s=sj.decode(b);t=(g.match(/�/g)||[]).length<=(s.match(/�/g)||[]).length?g:s;}}
  for(const line of t.split(/\r?\n/)){if(/^\s*(;|\/\/|@|\[)/.test(line)&&!/[「」]/.test(line))continue;if(KANA.test(line))kana++;else if(HAN.test(line))han++;}}
 return han+kana<10?null:han/(han+kana);
}
function head(file,max){
 let fd;try{fd=fs.openSync(file,'r');const b=Buffer.alloc(Math.min(fs.fstatSync(fd).size,max));fs.readSync(fd,b,0,b.length,0);return b;}catch{return null;}
 finally{if(fd!==undefined)fs.closeSync(fd);}
}
/* Do two files differ? Large files of one size are compared at the start, the middle and the end. */
function differs(a,b){
 const x=stat(a),y=stat(b);if(!x||!y||!x.isFile()||!y.isFile())return false;if(x.size!==y.size)return true;
 const step=1<<20,spots=x.size>64*step?[0,Math.floor(x.size/2),x.size-step]:Array.from({length:Math.ceil(x.size/step)},(_,i)=>i*step);
 let fa,fb;
 try{fa=fs.openSync(a,'r');fb=fs.openSync(b,'r');const ba=Buffer.alloc(step),bb=Buffer.alloc(step);
  for(const at of spots){const n=fs.readSync(fa,ba,0,step,at),m=fs.readSync(fb,bb,0,step,at);if(n!==m||ba.compare(bb,0,n,0,n))return true;}
  return false;}
 catch{return false;}
 finally{if(fa!==undefined)fs.closeSync(fa);if(fb!==undefined)fs.closeSync(fb);}
}
/* How a file reads when it is plain text: hiragana and Han per KB of its first 512 KB. A packed or encrypted file has
   neither. Hiragana is counted in the encoding the bytes are valid in, so Chinese text never scores as Japanese. */
function reading(file){
 const b=head(file,1<<19);if(!b||b.length<64)return {hira:0,han:0};
 const kb=b.length/1024,per=(t,re)=>(t.match(re)||[]).length/kb;
 if(b[0]===0xff&&b[1]===0xfe){const t=b.toString('utf16le');return {hira:per(t,HIRA),han:per(t,HANS)};}
 let control=0;for(const x of b)if(x<9||x>13&&x<32&&x!==27)control++;
 const u=b.toString('utf8'),utf=!u.slice(0,-3).includes('�');
 return {hira:per(utf?u:new TextDecoder('shift_jis').decode(b),HIRA),han:control/b.length<.01?per(utf?u:new TextDecoder('gbk').decode(b),HANS):0};
}
/* 'chinese-text': the kept copy reads as Japanese and the file in use as Chinese; 'reversed': the other way round */
function compare(kept,current){
 const k=reading(kept),c=reading(current);
 if(k.hira>=TEXT_PER_KB&&c.hira<k.hira/4&&c.han>=TEXT_PER_KB)return 'chinese-text';
 if(c.hira>=TEXT_PER_KB&&k.hira<c.hira/4)return 'reversed';
 return '';
}
/* a text file beside the game that speaks of the translation (the patch's readme) */
function spoken(gameDir,names){
 for(const n of names.filter(n=>/\.(?:txt|nfo|md)$/i.test(n)).slice(0,24)){
  const f=path.join(gameDir,n),s=stat(f);if(!s?.isFile()||s.size>262144)continue;const b=head(f,262144);if(!b)continue;
  const texts=b[0]===0xff&&b[1]===0xfe?[b.toString('utf16le')]:[b.toString('utf8'),new TextDecoder('gbk').decode(b),new TextDecoder('big5').decode(b)];
  if(texts.some(t=>SPOKEN.test(t)))return true;}
 return false;
}
/* the file a renamed copy stands for, among the names of its own folder */
function standsFor(name,lower){
 if(!KEPT_EXT.test(name)){const m=KEPT_INFIX.exec(name),target=m&&lower.get((m[1]+m[2]).toLowerCase());return target&&target!==name?target:'';}
 const base=name.replace(KEPT_EXT,''),exact=lower.get(base.toLowerCase());if(exact)return exact;
 const same=[...lower.values()].filter(n=>n!==name&&!KEPT_EXT.test(n)&&n.slice(0,n.length-path.extname(n).length).toLowerCase()===base.toLowerCase());
 return same.length===1?same[0]:'';
}
function list(dir){try{return fs.readdirSync(dir,{withFileTypes:true});}catch{return [];}}
/* the Japanese files a patch kept: {file (the one in use), from (the kept copy), both relative to the game folder} */
function keptFiles(gameDir){
 const {walk,skipDir,skipFile,protectedPath}=importer()._internal,out=new Map(),packs=[],uninstallers=[];
 const add=(file,from,kind)=>{const key=file.toLowerCase();if(out.size>=MAX_KEPT||out.has(key)||protectedPath(file)||skipFile(path.basename(file)))return;
  if(differs(path.join(gameDir,from),path.join(gameDir,file)))out.set(key,{file,from,size:stat(path.join(gameDir,from))?.size||0,kind});};
 const renamed=(rel,entries)=>{const lower=new Map(entries.filter(e=>e.isFile()).map(e=>[e.name.toLowerCase(),e.name]));
  for(const n of lower.values()){const target=standsFor(n,lower);if(target)add(path.join(rel,target),path.join(rel,n),'renamed');}};
 const top=list(gameDir),dirs=top.filter(e=>e.isDirectory()&&!skipDir(e.name));
 const own=require('./patch-pack.cjs').uninstallers(gameDir,top.filter(e=>e.isFile()).map(e=>e.name)),theirs=new Set([...own.named,...own.inno]);
 for(const d of dirs.filter(d=>KEPT_DIR.test(d.name))){let files=[];try{files=walk(path.join(gameDir,d.name),MAX_KEPT);}catch{}
  for(const rel of files)if(stat(path.join(gameDir,rel))?.isFile())add(rel,path.join(d.name,rel),'folder');}
 renamed('',top);for(const d of dirs.filter(d=>!KEPT_DIR.test(d.name)))renamed(d.name,list(path.join(gameDir,d.name)));
 /* a restore pack, or a program that is one: its members that the game has under the same name with other content */
 for(const e of top.filter(e=>e.isFile())){const exe=/\.exe$/i.test(e.name);
  if(exe?!UNINSTALLER.test(e.name.replace(/\.exe$/i,'')):!(PACK.test(e.name)&&PACK_NAME.test(e.name.replace(PACK,''))))continue;
  const files=require('./patch-pack.cjs').changed(path.join(gameDir,e.name),name=>{
   const parts=name.replace(/\\/g,'/').split('/').filter(Boolean);if(!parts.length||parts.includes('..'))return null;
   const rel=[parts,parts.slice(1)].map(p=>p.join(path.sep)).find(r=>r&&stat(path.join(gameDir,r))?.isFile());
   return !rel||out.has(rel.toLowerCase())||protectedPath(rel)||skipFile(path.basename(rel))?null:{rel,file:path.join(gameDir,rel)};});
  if(files?.length)packs.push({archive:e.name,files});else if(exe&&theirs.has(e.name))uninstallers.push(e.name);}
 return {files:[...out.values()],packs,uninstallers};
}
/* the replaced files with a Japanese copy kept beside them, when the folder shows a translation */
function kept(gameDir,names){
 const none={backups:[],packs:[],uninstallers:[],evidence:[]};
 if(fs.existsSync(path.join(gameDir,importer().BACKUP_DIR)))return none; /* already put back by the import */
 const found=keptFiles(gameDir);if(!found.files.length&&!found.packs.length&&!found.uninstallers.length)return none;
 const evidence=[],backups=[];
 if(NAMED.test(path.basename(gameDir))||names.some(n=>NAMED.test(n)))evidence.push('marked');
 if(spoken(gameDir,names))evidence.push('readme');
 for(const f of found.files){const text=compare(path.join(gameDir,f.from),path.join(gameDir,f.file));if(text==='reversed')continue;
  if(text&&!evidence.includes(text))evidence.push(text);backups.push(f);}
 /* a program that cannot be read is named only where the folder itself shows a translation */
 return evidence.length?{backups,packs:found.packs,uninstallers:evidence.some(e=>e==='marked'||e==='readme')?found.uninstallers:[],evidence}:none;
}
function overlaid(gameDir,names){
 const none={overlays:[],release:[],evidence:[]};
 const isOverride=importer()._internal.OVERRIDE,lower=new Set(names.map(n=>n.toLowerCase()));
 const overlays=names.filter(n=>isOverride(n)&&stat(path.join(gameDir,n))?.isFile());
 if(!overlays.length)return none;
 /* the release they lie over: other archives of the same kind that are not overrides */
 const kinds=new Set(overlays.map(n=>path.extname(n).toLowerCase()));
 const release=names.filter(n=>kinds.has(path.extname(n).toLowerCase())&&!isOverride(n));
 if(!release.length)return none;
 const evidence=[],out=[];
 const signed=release.every(n=>lower.has(n.toLowerCase()+'.sig'));
 const marked=MARK.test(path.basename(gameDir))||names.some(n=>MARK.test(n)&&!/\.exe$/i.test(n));
 for(const n of overlays){const why=[];
  const zh=/\.xp3$/i.test(n)?xp3Chinese(path.join(gameDir,n)):null;
  if(zh!==null&&zh>=.5)why.push('chinese-text');
  if(signed&&!lower.has(n.toLowerCase()+'.sig'))why.push('unsigned');
  if(marked)why.push('marked');
  if(zh!==null&&zh<.2)continue; /* its text is Japanese: an official patch, never moved */
  if(why.length)out.push({file:n,size:stat(path.join(gameDir,n))?.size||0,why,chinese:zh});}
 for(const o of out)for(const w of o.why)if(!evidence.includes(w))evidence.push(w);
 return {overlays:out,release,evidence};
}
function detect(gameDir){
 gameDir=path.resolve(String(gameDir||''));let names=[];try{names=fs.readdirSync(gameDir);}catch{return {translated:false,overlays:[],backups:[],packs:[],uninstallers:[]};}
 const o=overlaid(gameDir,names),k=kept(gameDir,names);
 return {translated:o.overlays.length+k.backups.length+k.packs.length>0,overlays:o.overlays,backups:k.backups,packs:k.packs,uninstallers:k.uninstallers,release:o.release,evidence:[...new Set([...o.evidence,...k.evidence])]};
}
module.exports={detect,_internal:{xp3Chinese,reading,standsFor}};
