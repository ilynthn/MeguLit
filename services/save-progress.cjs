// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-17 (owner: every game's detail page shows CG and ending progress) the CG gallery and the endings as the game's own system save
   records them. One reader per engine; each only reads (fs.readFileSync of the save and of the game's archives: never a write, a lock or
   a rename, so a running game keeps its files). Where the save lives and how it is laid out is the engine's; the gallery list comes
   from the game's own data (its gallery table or registration calls), so the total is the game's, or null when the game gives none.
     read(executable) -> {engine, cg, endings} or null
       cg       {total: number|null, entries: [{id, done, images?}]}   one entry per gallery slot, in the gallery's order; images: the
                pictures of the slot when they are not the id itself (KiriKiri rows, YU-RIS entries), for the thumbnails
       endings  {total: number|null, entries: [{id, name, done}]}
   Siglus, KiriKiri, YU-RIS and HuneX reuse the save parsers of the CG cards (services/game-cg.cjs); NScripter, CMVS, BGI, Artemis,
   CatSystem2 and Ren'Py are read here. Readers: kirikiri, siglus, yuris, hunex, nscripter, cmvsReader, bgiReader, artemisReader,
   catsystem2, renpy (READERS, first answer wins). endingTables(executable) gives the script's ending list without any save. */
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const cg=()=>require('./game-cg.cjs');
const positive=v=>v===true||typeof v==='number'&&v>0;
/* every save path a reader looks at (read or not there yet, and the save folders a reader lists), so services/progress-story.cjs can tell
   from their sizes and times that a save changed (or appeared) without reading it again */
let touched=null;
const touch=file=>{if(touched&&file)touched.add(path.resolve(String(file)));};
const read=file=>{touch(file);try{return fs.readFileSync(file);}catch{return null;}};
/* the identity of those paths now: a file by its size and time; a folder, or a file not there yet by its folder, by its time */
function stampOf(files){return (Array.isArray(files)?files:[]).map(f=>{try{const s=fs.statSync(f);return f+'|'+(s.isFile()?s.size:'d')+'|'+s.mtimeMs;}catch{}
 try{return f+'|-|'+fs.statSync(path.dirname(f)).mtimeMs;}catch{return f+'|none';}}).join(';');}
/* a gallery list read from the game's archives is kept by the archives' identities: in memory, and under <root>/cache/progress-gallery
   when a root is given, so a library of KiriKiri games opens each archive index once (8–12 s on 千恋＊万花 and サノバウィッチ) */
const galleries=new Map();
function remembered(root,kind,files,make){
 const stamp=files.map(f=>{try{const s=fs.statSync(f);return f.toLowerCase()+'|'+s.size+'|'+s.mtimeMs;}catch{return f;}}).join(';'),key=kind+'|'+stamp,hit=galleries.get(key);if(hit)return hit;
 const file=root&&path.join(root,'cache','progress-gallery',require('node:crypto').createHash('sha256').update(key).digest('hex').slice(0,24)+'.json');
 let value;if(file){try{value=JSON.parse(fs.readFileSync(file,'utf8'));}catch{}}
 if(value===undefined){value=make();if(file){try{for(const dir of [path.join(root,'cache'),path.dirname(file)])try{fs.mkdirSync(dir);}catch(e){if(e.code!=='EEXIST')throw e;}fs.writeFileSync(file+'.tmp',JSON.stringify(value));fs.renameSync(file+'.tmp',file);}catch{}}}
 galleries.set(key,value);if(galleries.size>32)galleries.delete(galleries.keys().next().value);return value;
}

/* KiriKiri / KAG: the system save (datasu.ksd, KSD text or KBAD) marks each image the gallery opens as "cg_<NAME>"; the gallery is
   every cglist.csv / cglist_<n>.csv (the append archives add their rows: 千恋＊万花 78 + 45; thum_<id>,…,<image>…: one entry per row,
   every image of the row a variant) or a KBAD array of {events:[images]}. Endings, first that gives any: an ending-list scenario
   (*ending*.ks) shows one entry per [if exp="sf.X==true"], named by the *label|title that sets it; else the compiled scenes' clear_<route>
   [sflag] names (Yuzusoft .scn), named by the scene file. */
/* the release's translations repeat the labels (ファタモルガーナの館 data_en / data_cn): the title nearest the original Japanese wins,
   kana before kanji-only before Latin */
const japanese=t=>/[\u3040-\u30ff]/.test(t)?2:/[\u4e00-\u9fff]/.test(t)?1:0;
/* the last lines of the scene that sets an ending's flag, as MeguLit's read-line hashes (services/read-progress.cjs lineHash): the
   endings read in MeguLit (services/script-endings.cjs) are the ones whose closing lines were shown; the scene setting the flag is
   often a bare one, so the lines are the last ones of the nearest scene before it that has text */
function closingLines(scenes){const {textsOf}=require('./original-engines/cx-worker.cjs'),{lineHash}=require('./read-progress.cjs');
 for(let i=scenes.length-1;i>=0;i--){const rows=(textsOf({root:{scenes:[scenes[i]]}})[0]?.rows||[]).map(r=>String(r[0]||'').replace(/\s+/g,'')).filter(t=>/[^\x00-\x7f]/.test(t));
  if(rows.length)return rows.slice(-3).map(lineHash);}
 return [];}
function kirikiriTables(dir){
 const g=cg(),xp3=require('./original-engines/xp3.cjs'),{decode}=require('./original-engines/scenes.cjs'),gallery=new Map(),kbad=[];
 const listed=[],sets=new Map(),titles=new Map(),clears=new Map();
 for(const file of g.xp3Archives(dir)){let list;try{list=xp3.list(file)?.files||[];}catch{continue;}
  let cx=null;if(list.some(e=>e.encrypted)){try{cx=require('./original-engines/cx-filter.cjs').forArchive(file);}catch{}if(!cx&&!g.plainDespiteFlag(xp3,file,list))continue;}
  for(const e of list){const name=String(e.name),size=e.size||0;
   const table=/cg/i.test(name)&&/\.(?:tjs|csv)$/i.test(name)&&size<1<<20,story=/\.ks$/i.test(name)&&size<4<<20,scene=/\.scn$/i.test(name)&&size<12<<20;
   if(!table&&!story&&!scene)continue;let raw;try{raw=xp3.read(file,e,cx);}catch{continue;}
   if(scene){let doc;try{doc=require('./story-content.cjs').psbDocument(raw);}catch{continue;}const storage=path.basename(String(doc?.root?.name||name)).replace(/\.ks(?:\.scn)?$/i,'');
    const all=doc?.root?.scenes||[];for(const [k,s] of all.entries())for(const line of s.lines||[])if(typeof line==='string'&&/^clear_\w+$/i.test(line)&&!clears.has(line))clears.set(line,{storage,closing:closingLines(all.slice(0,k+1))});continue;}
   if(table){const binary=(()=>{try{return g.kbad(raw)?.value;}catch{return undefined;}})();
    if(Array.isArray(binary)){for(const x of binary){const names=(Array.isArray(x?.events)?x.events:[]).filter(n=>typeof n==='string').map(g.base);if(names.length)kbad.push({id:'g'+(kbad.length+1),names});}continue;}
    if(/cglist(?:_\d+)?\.csv$/i.test(name))for(const row of g.galleryCsv(decode(raw)))if(!gallery.has(row.id.toLowerCase()))gallery.set(row.id.toLowerCase(),row);continue;}
   const text=raw[0]===0xfe&&raw[1]===0xfe?g.ksdText(raw):decode(raw);if(typeof text!=='string')continue;
   if(/ending/i.test(path.basename(name)))for(const m of text.matchAll(/sf\.(\w+)\s*==\s*(?:true|1)\b/g))if(!listed.includes(m[1]))listed.push(m[1]);
   let label=null;for(const line of text.split(/\r?\n/)){const l=/^\*\w+\|(.+)$/.exec(line);if(l)label=l[1].trim();
    for(const m of line.matchAll(/sf\.(\w+)\s*=\s*(?:true|1)\b/g)){if(!sets.has(m[1]))sets.set(m[1],path.basename(name).replace(/\.ks$/i,''));if(label&&(!titles.has(m[1])||japanese(label)>japanese(titles.get(m[1]))))titles.set(m[1],label);}}}}
 const scenes=gallery.size?[...gallery.values()]:kbad;
 const endings=listed.length?listed.map(id=>({id,name:titles.get(id)||sets.get(id)||id})):[...clears].map(([id,{storage,closing}])=>({id,name:storage,closing}));
 return {scenes,endings};
}
function kirikiri(dir,exe,{root}={}){
 const g=cg();for(const d of g.kirikiriSaveDirs(dir))touch(d);const saves=g.kirikiriSaves(dir);saves.forEach(touch);if(!saves.length)return null;
 const flags=g.progress(exe);if(flags.state!=='valid')return null;
 const marked=new Set();for(const [key,value] of flags.flags){const m=/^cg_(.+)$/i.exec(key);if(m&&positive(value))marked.add(g.base(m[1]));}
 const {scenes,endings}=remembered(root,'kirikiri',g.xp3Archives(dir),()=>kirikiriTables(dir));
 const cgTrack=scenes.length?{total:scenes.length,scenes:true,entries:scenes.map(s=>({id:s.id,images:s.names,done:s.names.some(n=>marked.has(n))}))}
  :marked.size?{total:null,entries:[...marked].map(id=>({id,done:true}))}:null;
 const endingTrack=endings.length?{total:endings.length,entries:endings.map(e=>({id:e.id,name:{ja:e.name},done:positive(flags.flags.get(e.id))}))}:null;
 return cgTrack||endingTrack?{engine:'kirikiri',cg:cgTrack,endings:endingTrack}:null;
}

function siglus(dir){
 const g=cg(),table=(()=>{const b=read(path.join(dir,'dat','mode.cgm'));return b&&g.siglusTable(b);})();if(!table?.size)return null;
 const flags=new Set(table.values()),top=Math.max(...flags),on=new Set();let valid=false;
 for(const file of g.siglusSaves(dir)){const b=read(file);if(!b)continue;const fit=g.siglusGlobalTables(b).filter(t=>t.count>top&&t.set.every(i=>flags.has(i))).sort((a,b)=>b.set.length-a.set.length)[0];
  if(fit){valid=true;for(const i of fit.set)on.add(i);}}
 if(!valid)return null;
 return {engine:'siglus',cg:{total:table.size,entries:[...table].map(([id,flag])=>({id,done:on.has(flag)}))}};
}

/* YU-RIS: the stock "es" gallery; each entry (DEF.SET) has its own slot then one per picture; save/gsd.sd holds the slot array */
function yuris(dir){
 const g=cg(),saves=g.yurisSaves(dir);if(!saves.length)return null;const archives=g.yurisArchives(dir);if(!archives.length)return null;
 const gallery=g.yurisGallery(dir,archives);if(!gallery?.slots.size)return null;
 const on=new Set();let valid=false;
 for(const file of saves){const b=read(file);if(!b)continue;const fit=g.yssdArrays(b).filter(a=>a.count>=gallery.size&&a.set.every(i=>gallery.slots.has(i))).sort((a,b)=>b.set.length-a.set.length)[0];
  if(fit){valid=true;for(const i of fit.set)on.add(i);}}
 if(!valid)return null;
 const entries=new Map();for(const head of [...gallery.heads].sort((a,b)=>a-b))entries.set(head,{done:false,images:[]});
 for(const [slot,head] of gallery.entry){const e=entries.get(head);if(!e)continue;if(on.has(slot))e.done=true;const name=gallery.slots.get(slot);if(typeof name==='string')e.images.push(g.base(name));}
 return {engine:'yuris',cg:{total:entries.size,scenes:true,entries:[...entries].map(([head,e])=>({id:'e'+head,images:e.images,done:e.done}))}};
}

/* HuneX: <Title>.gdb (SDC) keeps every image the game has shown; the exe lists the gallery's images */
function hunex(dir,exe){
 const g=cg(),saves=g.hunexSaves(dir);if(!saves.length)return null;
 const seen=new Set();let valid=false;for(const file of saves){const b=read(file),raw=b&&g.sdcUnpack(b);if(raw){valid=true;for(const n of g.mzpNameSets(raw))seen.add(n);}}
 if(!valid)return null;
 const gallery=g.hunexGallery(exe);if(!gallery)return null;
 return {engine:'hunex',cg:{total:gallery.size,entries:[...gallery].map(id=>({id,done:seen.has(id)}))}};
}

/* NScripter / ONScripter: the gallery is the set of image names its gallery code assigns to the string variables it tests with fchk;
   an image counts as unlocked once it is in NScrflog.dat (the engine's log of every file read: a count line, then "name"s whose bytes are
   XORed with 0x84). Endings: the global variables the ending list label tests (if %clear_x>0 …, under a label such as *endinglist),
   read from gloval.sav (from variable 200 on: int32 LE then a NUL-terminated string each; the file must end exactly on a variable).
   Format knowledge only (ONScripter is GPL-2.0): our own reader. Checked on 月姫 (2.1 Japanese, v1.4 / v1.6 Chinese). */
function nscripterFlog(buf){const nl=buf.indexOf(10);if(nl<1)return null;const n=Number(buf.toString('latin1',0,nl).trim());if(!Number.isInteger(n))return null;
 const out=new Set();let p=nl+1;
 while(p<buf.length&&buf[p]===0x22){const e=buf.indexOf(0x22,p+1);if(e<0)return null;out.add(Buffer.from(buf.subarray(p+1,e).map(c=>c^0x84)).toString('latin1').replace(/\\/g,'/').toLowerCase());p=e+1;}
 return out.size===n&&p===buf.length?out:null;}
function nscripterGloval(buf,border=200){const nums=new Map();let p=0,i=border;
 while(p<buf.length){if(p+4>buf.length)return null;const n=buf.readInt32LE(p);p+=4;const e=buf.indexOf(0,p);if(e<0)return null;if(n)nums.set(i,n);p=e+1;i++;}
 return nums;}
function nscripterTables(text){
 const alias=new Map();for(const m of text.matchAll(/^[ \t]*numalias[ \t]+(\w+)[ \t]*,[ \t]*(\d+)/gim))alias.set(m[1].toLowerCase(),Number(m[2]));
 const tested=new Set();for(const m of text.matchAll(/\bfchk[ \t]+\$(\d+)/gi))tested.add(m[1]);
 const gallery=[];for(const m of text.matchAll(/^[ \t]*mov[ \t]+\$(\d+)[ \t]*,[ \t]*"([^"\r\n]+)"/gim))if(tested.has(m[1])){const n=m[2].replace(/\\/g,'/').toLowerCase();if(!gallery.includes(n))gallery.push(n);}
 const list=/^[ \t]*\*(\w*end\w*list\w*)[ \t]*$/im.exec(text),block=list?text.slice(list.index+list[0].length).split(/^[ \t]*\*\w+/m)[0]:'';
 const endings=[];for(const m of block.matchAll(/\bif[ \t]+%(\w+)[ \t]*>[ \t]*0/gi)){const v=alias.get(m[1].toLowerCase());if(v>=200&&!endings.some(e=>e.id===m[1]))endings.push({id:m[1],variable:v});}
 return {gallery,endings};}
function nscripter(dir,exe,{root}={}){
 const ns=require('./original-engines/nscripter.cjs')._internal,flogFile=path.join(dir,'NScrflog.dat'),glovalFile=path.join(dir,'gloval.sav');
 if(!fs.existsSync(flogFile)&&!fs.existsSync(glovalFile))return null;
 const text=ns.scriptText(dir);if(!text)return null;
 const t=nscripterTables(text),flogBytes=read(flogFile),log=flogBytes&&nscripterFlog(flogBytes),glovalBytes=read(glovalFile),vars=glovalBytes&&nscripterGloval(glovalBytes);
 const cg=log&&t.gallery.length?{total:t.gallery.length,entries:t.gallery.map(id=>({id,done:log.has(id)}))}:null;
 const endings=vars&&t.endings.length?{total:t.endings.length,entries:t.endings.map(e=>({id:e.id,name:{ja:e.id},done:(vars.get(e.variable)||0)>0}))}:null;
 return cg||endings?{engine:'nscripter',cg,endings}:null;
}

/* CMVS (Purple Software): save/system.dat is "CSS1": a 104-byte head (+76 mode 1, +78/+80/+82 the transform's words, +92 size, +96 packed
   size, +100 the checksum's offset = 360 + packed), the packed bytes from 360 each rotated right, less a byte, XORed with a key byte plus
   the fixed key, less 64, then LZSS (window 1024); the first 32512 bytes are bit flags numbered from 2048. The CG gallery is the image
   switch of the scripts: a case that assigns an event picture (.pb3) and sets bit[its case value]=1 registers that CG, so the bit is its
   unlock. One gallery entry per picture without its variant letter. Format from Shizuku-in/cmvs-rs docs (Apache-2.0), code ours.
   Checked on ハピメア's web trial (cmvs32 3.02); endings are not read yet (no full release with a save here). */
const CSS1_KEY=Buffer.from('YUKO_KAWAI_PURPLE_SYSTEM_SAVE_CHECK','latin1');
function cmvsSystem(buf){
 if(buf.length<362||buf.toString('latin1',0,4)!=='CSS1'||buf.readUInt32LE(4)!==104||buf.readUInt16LE(76)!==1)return null;
 const w78=buf.readUInt16LE(78),w80=buf.readUInt16LE(80),w82=buf.readUInt16LE(82),size=buf.readUInt32LE(92),packed=buf.readUInt32LE(96),sumAt=buf.readUInt32LE(100);
 if(sumAt!==360+packed||sumAt+2!==buf.length||size>1<<22)return null;
 const body=buf.subarray(360,360+packed);let sum=0;for(const b of body)sum=(sum+b)&0xffff;if(sum!==buf.readUInt16LE(sumAt))return null;
 const shift=((w82>>((w78>>1)&7))&3)+2,b78=w78&255,b80=w80&255,dec=Buffer.alloc(packed);
 for(let i=0;i<packed;i++){const c=body[i],r=((c>>shift)|(c<<(8-shift)))&255;dec[i]=((((r-b78)&255)^((b80+CSS1_KEY[i%CSS1_KEY.length])&255))-64)&255;}
 const raw=require('./original-engines/kit.cjs').lzss(dec,size,{window:1024,start:976,lenBits:6,minMatch:2});
 return raw.length===size?raw:null;}
const cmvsBit=(raw,i)=>i>=2048&&i<262144&&((raw[(i-2048)>>3]>>((i-2048)&7))&1)===1;
function cmvsGallery(dir){
 const cmvs=require('./original-engines/cmvs.cjs'),out=[],file=path.join(dir,'data','pack','script.cpz');if(!fs.existsSync(file))return out;
 const archive=cmvs.open(file);if(!archive)return out;
 for(const e of archive.entries){if(!/\.ps3$/i.test(e.name))continue;let d;try{d=cmvs.unpackPs2(cmvs.read(file,e));}catch{continue;}if(!d||d.length<0x30)continue;
  const n=d.readUInt32LE(0x10),code=0x30+n*4,len=d.readUInt32LE(0x14),text=0x30+len+4*n+d.readUInt32LE(0x18),end=Math.min(code+len,d.length);
  const str=o=>{const at=text+o,z=d.indexOf(0,at);return at<d.length&&z>at?d.toString('latin1',at,z):'';};
  for(let p=code;p+10<=end;p++){if(d[p]!==3||d[p+1]!==4)continue;let q=p;const rows=[];while(q+10<=end&&d[q]===3&&d[q+1]===4){rows.push([d.readUInt32LE(q+2),d.readUInt32LE(q+6)]);q+=10;}
   if(rows.length>=16)for(const [value,target] of rows){const h=code+target,seg=d.subarray(h,Math.min(h+96,end));
    const set=seg.indexOf(Buffer.from('00020201000200','hex'));if(set<0||seg[set+7]!==1||seg.readUInt32LE(set+8)!==value)continue;
    const named=seg.indexOf(Buffer.from('0f022001','hex'));const name=named>=0&&named<set?str(seg.readUInt32LE(named+4)):'';
    if(/\.pb3$/i.test(name)&&!out.some(x=>x.value===value))out.push({value,name:name.toLowerCase()});}
   p=q-1;}}
 return out;}
function cmvsReader(dir,exe,{root}={}){
 const bytes=read(path.join(dir,'save','system.dat'));if(!bytes)return null;const raw=cmvsSystem(bytes);if(!raw)return null;
 const table=remembered(root,'cmvs',[path.join(dir,'data','pack','script.cpz')],()=>cmvsGallery(dir));if(!table.length)return null;
 const groups=new Map();for(const {value,name} of table){const id=name.replace(/[a-z]?\.pb3$/,'');groups.set(id,groups.get(id)||cmvsBit(raw,value));}
 return {engine:'cmvs',cg:{total:groups.size,scenes:true,entries:[...groups].map(([id,done])=>({id,done}))}};
}

/* BGI / Ethornell: BGI.gdb is the same "SDC FORMAT 1.00" container as HuneX (services/game-cg.cjs sdcUnpack). Inside, the names of
   every image the game has shown: GDB 3.00 (素晴らしき日々 HD) after 0x100400 as a u32 count and NUL-terminated names, with the global
   flag bits at 0xC0 (flag n: byte 0xC0+(n>>3), bit n&7); the older headerless layout (穢翼のユースティア) in 32-byte slots from 0x40400
   (name at +8), its flag bits not located yet. The gallery is the game's own SetupForGallery script (data01*.arc): the image names it
   stores before each tum* thumbnail make one slot, unlocked when any of them was shown. Endings: the scripts named end* that set a
   global flag (push 1, push N, call 0xE6), read from the GDB 3.00 flag bits. */
function bgiEntries(dir,test){const bgi=require('./original-engines/bgi.cjs'),out=[];let arcs=[];try{arcs=fs.readdirSync(dir).filter(f=>/^data01\d+\.arc$/i.test(f)).sort();}catch{}
 for(const a of arcs){const file=path.join(dir,a);let index;try{index=bgi.arcIndex(file);}catch{continue;}if(!index)continue;
  for(const e of index){if(!test(e.name))continue;let fd;try{fd=fs.openSync(file,'r');const b=Buffer.alloc(e.size);fs.readSync(fd,b,0,e.size,e.offset);out.push({name:e.name,code:bgi.dsc(b)});}catch{}finally{if(fd!==undefined)fs.closeSync(fd);}}}
 return out;}
const bgiWords=s=>{const h=28+s.readUInt32LE(28),w=[];for(let p=h;p+4<=s.length;p+=4)w.push(s.readUInt32LE(p));return {h,w};};
const bgiCompiled=s=>Buffer.isBuffer(s)&&s.length>32&&s.toString('latin1',0,27)==='BurikoCompiledScriptVer1.00';
function bgiTables(dir){
 const gallery=[],setup=bgiEntries(dir,n=>/^SetupForGallery$/i.test(n))[0]?.code;
 if(bgiCompiled(setup)){const {h,w}=bgiWords(setup);let current=[];
  for(let i=0;i+2<w.length;i++){if(w[i]!==3)continue;const at=h+w[i+1];if(at>=setup.length)continue;const str=setup.toString('latin1',at,setup.indexOf(0,at));
   if(!/^[\x21-\x7e]+$/.test(str)||/\.(?:bss|h)$/i.test(str))continue;
   if(/^tum/i.test(str)){if(current.length)gallery.push({id:str.toLowerCase(),images:current});current=[];}else if(w[i+2]===9)current.push(str.toLowerCase());}}
 const endings=[];
 for(const {name,code} of bgiEntries(dir,n=>/^end\d/i.test(n))){if(!bgiCompiled(code))continue;const {w}=bgiWords(code);let flag=null;
  for(let i=4;i<w.length;i++)if(w[i]===0xe6&&w[i-4]===0&&w[i-3]===1&&w[i-2]===0)flag=w[i-1];
  if(flag!==null)endings.push({id:name,flag});}
 return {gallery,endings};}
function bgiSave(raw){
 if(raw.toString('latin1',0,15)==='BURIKO GDB 3.00'){
  let p=-1;for(let q=0x100400;q<Math.min(0x100600,raw.length-40);q++){const n=raw.readUInt32LE(q);if(n>0&&n<100000&&/^[\x21-\x7e]{2,}\0/.test(raw.toString('latin1',q+4,q+40))){p=q;break;}}
  if(p<0)return null;const seen=new Set(),n=raw.readUInt32LE(p);p+=4;
  for(let i=0;i<n&&p<raw.length;i++){const e=raw.indexOf(0,p);if(e<0)return null;seen.add(raw.toString('latin1',p,e).toLowerCase());p=e+1;}
  return {seen,flag:n=>((raw[0xc0+(n>>3)]>>(n&7))&1)===1};}
 const seen=new Set();for(let p=0x40400;p+32<=Math.min(raw.length,0xc0400);p+=32){const e=raw.indexOf(0,p+8);if(e>p+8&&e<p+32)seen.add(raw.toString('latin1',p+8,e).toLowerCase());}
 return seen.size?{seen,flag:null}:null;}
function bgiReader(dir,exe,{root}={}){
 const bytes=read(path.join(dir,'BGI.gdb'));if(!bytes)return null;const raw=cg().sdcUnpack(bytes);if(!raw)return null;const save=bgiSave(raw);if(!save)return null;
 let arcs=[];try{arcs=fs.readdirSync(dir).filter(f=>/^data01\d+\.arc$/i.test(f)).sort().map(f=>path.join(dir,f));}catch{}
 const t=remembered(root,'bgi',arcs,()=>bgiTables(dir));
 const cgTrack=t.gallery.length?{total:t.gallery.length,scenes:true,entries:t.gallery.map(slot=>({id:slot.id,done:slot.images.some(n=>save.seen.has(n))}))}:null;
 const endings=save.flag&&t.endings.length?{total:t.endings.length,entries:t.endings.map(e=>({id:e.id,name:{ja:e.id},done:save.flag(e.flag)}))}:null;
 return cgTrack||endings?{engine:'bgi',cg:cgTrack,endings}:null;
}

/* Artemis, the framework of ピオフィオーレの晩鐘 -Ricordo-: savedata/saveg.dat is "BOWG" (u32 version, u32 size, then zlib): a script
   head, then u32 pairs and {u32 length+key, u32 length+value}, keys spelled out ("g.bg_check.3.name"). CG: the TYPE_CG pictures of
   system/database/dblibpicture.lua, unlocked when g.bg_check has them at 1 (the game's own DB_PictureIsOpen). Endings: the *_end flags
   of system/database/dbprogress.lua, reached when g.S_SpFlag has them with num > 0. The Shell's framework (sys/gscr, pluto) differs. */
function artemisKv(buf){
 if(!buf||buf.length<12||buf.toString('latin1',0,4)!=='BOWG')return null;let d;try{d=zlib.inflateSync(buf.subarray(12),{maxOutputLength:64<<20});}catch{return null;}
 let at=0;const n0=d.readUInt32LE(0);at=4;for(let i=0;i<n0;i++){at+=4+d.readUInt32LE(at);at+=16;}
 const n=d.readUInt32LE(at),kv=new Map();at+=4;
 for(let i=0;i<n;i++){if(at+4>d.length)return null;const kl=d.readUInt32LE(at),k=d.toString('utf8',at+4,at+4+kl);at+=4+kl;const vl=d.readUInt32LE(at);kv.set(k,d.toString('utf8',at+4,at+4+vl));at+=4+vl;}
 return kv;}
function artemisDatabase(dir){
 const {pfsList,pfsRead}=require('./original-engines/scenes.cjs'),text={};let packs=[];try{packs=fs.readdirSync(dir).filter(f=>/\.pfs(?:\.\d+)?$/i.test(f)).sort();}catch{}
 for(const a of packs){const file=path.join(dir,a);let t;try{t=pfsList(file);}catch{continue;}if(!t)continue;
  for(const want of ['system/database/dblibpicture.lua','system/database/dbprogress.lua']){const e=t.files.find(x=>x.name.replace(/\\/g,'/').toLowerCase()===want);if(e)try{text[want]=pfsRead(file,e,t.key).toString('utf8');}catch{}}}
 const pictures=[...String(text['system/database/dblibpicture.lua']||'').matchAll(/type\s*=\s*TYPE_CG,[^}]*?name\s*=\s*"(\w+)"/g)].map(m=>m[1]);
 const endings=[...new Set([...String(text['system/database/dbprogress.lua']||'').matchAll(/flag\s*=\s*"(\w+_end)"/g)].map(m=>m[1]))];
 return {pictures:[...new Set(pictures)],endings};}
function artemisReader(dir,exe,{root}={}){
 const kv=artemisKv(read(path.join(dir,'savedata','saveg.dat')));if(!kv)return null;
 let packs=[];try{packs=fs.readdirSync(dir).filter(f=>/\.pfs(?:\.\d+)?$/i.test(f)).sort().map(f=>path.join(dir,f));}catch{}
 const db=remembered(root,'artemis',packs,()=>artemisDatabase(dir));if(!db.pictures.length&&!db.endings.length)return null;
 const list=name=>{const out=new Map(),n=Number(kv.get(name+'.size'))||0;for(let i=1;i<=n;i++)out.set(kv.get(name+'.'+i+'.name'),kv.get(name+'.'+i+'.data')??kv.get(name+'.'+i+'.num'));return out;};
 const seen=list('g.bg_check'),flags=list('g.S_SpFlag');
 return {engine:'artemis',
  cg:db.pictures.length?{total:db.pictures.length,entries:db.pictures.map(id=>({id,done:Number(seen.get(id))===1}))}:null,
  endings:db.endings.length?{total:db.endings.length,entries:db.endings.map(id=>({id,name:{ja:id},done:Number(flags.get(id))>0}))}:null};
}

/* CatSystem2: config.int startup.xml names the save folder (<FOLDER><save>%USERPROFILE%\%brand%\%title%, which the engine puts under
   %APPDATA%; a Chinese-locale exe writes the brand's Shift-JIS bytes read as GBK, so both spellings are read). savegen.dat is "CSS\0",
   u32, u32 size, u32, zlib: u32, u32, the global flags $512–$1023 as int32 from 8, then {u32, u32 bytes, 48-byte read-scene records},
   then {u32, u32 bytes, 76-byte registered-image records, name at +4}. The gallery is config.int cglist.dat {u32,u32,u32 n; n ×
   {u32, thumb[64], u32 k, k × name[64]}}: an entry is open when any of its images is registered. Endings: fes.int omake_ending.fes
   (zlib from 16, Shift-JIS) ENDINGMAX and the #SET_CLEARDATA tests ($F&(1<<b)) in order; their titles exist only as pictures. */
const cstr=(b,a,n)=>{const z=b.indexOf(0,a);return b.toString('latin1',a,z<0||z>a+n?a+n:z).toLowerCase();};
function cs2Tables(dir){
 const {kif,gameKey}=require('./original-engines/catsystem2.cjs')._internal,key=gameKey(dir),config=kif(path.join(dir,'config.int'),key);
 const xml=config.find(e=>/^startup\.xml$/i.test(e.name)),list=config.find(e=>/^cglist\.dat$/i.test(e.name));
 const app=xml?new TextDecoder('shift_jis').decode(xml.read()):'',tag=n=>new RegExp('<'+n+'>([^<]*)</'+n+'>','i').exec(app)?.[1]?.trim()||'';
 const gallery=[];if(list){const b=list.read(),n=b.readUInt32LE(8);let p=12;
  for(let i=0;i<n&&p+72<=b.length;i++){const thumb=cstr(b,p+4,64),k=b.readUInt32LE(p+68);p+=72;const images=[];for(let j=0;j<k;j++){images.push(cstr(b,p,64));p+=64;}gallery.push({id:thumb,images});}}
 let endings=[];try{const fes=kif(path.join(dir,'fes.int'),key).find(e=>/^omake_ending\.fes$/i.test(e.name));
  if(fes){const t=new TextDecoder('shift_jis').decode(zlib.inflateSync(fes.read().subarray(16))),max=Number(/ENDINGMAX\s+(\d+)/.exec(t)?.[1])||0;
   const block=t.split('#SET_CLEARDATA')[1]?.split(/\n#/)[0]||'';
   endings=[...block.matchAll(/\(\$(\d+)&(?:\(1<<(\d+)\)|1)\)!=0\)/g)].slice(0,max||undefined).map((m,i)=>({id:'ending'+(i+1),flag:+m[1],bit:m[2]===undefined?0:+m[2]}));}}catch{}
 return {save:tag('save'),brand:tag('brand'),title:tag('title'),gallery,endings};}
function cs2Folders(t,dir){
 if(!t.save)return [];const brands=[t.brand];try{brands.push(new TextDecoder('gbk').decode(Buffer.from(require('./original-engines/kit.cjs').encodeSjis(t.brand))));}catch{}
 return [...new Set(brands.filter(Boolean))].map(brand=>t.save.replace(/%USERPROFILE%/ig,process.env.APPDATA||'').replace(/%brand%/ig,brand).replace(/%title%/ig,t.title)).map(f=>path.isAbsolute(f)?f:path.join(dir,f));}
function catsystem2(dir,exe,{root}={}){
 if(!fs.existsSync(path.join(dir,'config.int'))||!fs.existsSync(path.join(dir,'fes.int')))return null;
 const t=remembered(root,'catsystem2',[path.join(dir,'config.int'),path.join(dir,'fes.int')],()=>cs2Tables(dir));
 const images=new Set(),flags=new Map();let found=false;
 for(const folder of cs2Folders(t,dir)){const b=read(path.join(folder,'savegen.dat'));if(!b||b.toString('latin1',0,4)!=='CSS\0')continue;let raw;try{raw=zlib.inflateSync(b.subarray(16));}catch{continue;}found=true;
  for(let f=512;f<1024;f++){const at=8+(f-512)*4;if(at+4<=raw.length)flags.set(f,(flags.get(f)||0)|raw.readInt32LE(at));}
  let p=8+2048;if(p+8>raw.length)continue;p+=8+raw.readUInt32LE(p+4);if(p+8>raw.length)continue;const end=Math.min(raw.length,p+8+raw.readUInt32LE(p+4));
  for(let q=p+8;q+76<=end;q+=76)images.add(cstr(raw,q+4,64));}
 if(!found)return null;
 return {engine:'catsystem2',
  cg:t.gallery.length?{total:t.gallery.length,scenes:true,entries:t.gallery.map(g=>({id:g.id,done:g.images.some(n=>images.has(n))}))}:null,
  endings:t.endings.length?{total:t.endings.length,entries:t.endings.map(e=>({id:e.id,name:null,done:((flags.get(e.flag)||0)>>e.bit&1)===1}))}:null};
}

/* Ren'Py: the persistent file (zlib + pickle; game/saves/persistent and %APPDATA%\RenPy\<config.save_directory>\persistent, read
   together) keeps _seen_ever, the labels reached: their names, or since 8.x FNV-1a 64 of the UTF-8 name. Endings are the script's
   labels named end_* / ending* / *_ending; a gallery has no standard shape in Ren'Py, so no CG total is claimed here. */
const FNV64=(1n<<64n)-1n;
const fnv64=s=>{let h=0xcbf29ce484222325n;for(const c of Buffer.from(s,'utf8')){h^=BigInt(c);h=(h*0x100000001b3n)&FNV64;}return h;};
function renpyTables(game){
 const rp=require('./original-engines/renpy-rpyc.cjs'),labels=[];let saveDirectory='';
 for(const [,script] of rp.scripts(game)){let stmts;try{stmts=rp.statements(script.read());}catch{continue;}const seen=new Set();
  const go=v=>{if(v===null||typeof v!=='object'||seen.has(v))return;seen.add(v);
   if(Array.isArray(v)){for(const x of v)go(x);return;}if(v instanceof Map){for(const x of v.values())go(x);return;}if(!(v instanceof rp.PyObj))return;
   if(/\.Label$/.test(v.__class||'')&&typeof v.name==='string'&&!labels.includes(v.name))labels.push(v.name);
   if(typeof v.source==='string'&&!saveDirectory){const m=/config\.save_directory\s*=\s*["']([^"']+)["']/.exec(v.source);if(m)saveDirectory=m[1];}
   for(const k of Object.keys(v))if(k!=='__class'&&k!=='__args')go(v[k]);};go(stmts);}
 return {saveDirectory,endings:labels.filter(l=>/^(?:end_\w+|ending\w*|\w+_ending)$/i.test(l))};}
function renpy(dir,exe,{root}={}){
 const game=path.join(dir,'game');if(!fs.existsSync(game))return null;
 /* every archive and compiled script renpyTables reads, sub-folders too (renpy-rpyc scripts() walks them) */
 let sources=[];try{sources=[...new Set([...require('./original-engines/renpy-rpyc.cjs').scripts(game).values()].map(s=>s.source))].sort();}catch{}
 const t=remembered(root,'renpy',sources,()=>renpyTables(game));if(!t.endings.length)return null;
 const rp=require('./original-engines/renpy-rpyc.cjs'),seen=new Set();let found=false;
 for(const file of [path.join(game,'saves','persistent'),t.saveDirectory&&path.join(process.env.APPDATA||'','RenPy',t.saveDirectory,'persistent')].filter(Boolean)){
  const b=read(file);if(!b)continue;let p;try{p=rp.unpickle(zlib.inflateSync(b));}catch{continue;}found=true;
  const ever=p?._seen_ever;if(ever instanceof Map)for(const k of ever.keys())seen.add(typeof k==='bigint'?k:typeof k==='number'?BigInt(k):String(k));}
 if(!found)return null;
 return {engine:'renpy',cg:null,endings:{total:t.endings.length,entries:t.endings.map(id=>({id,name:{ja:id},done:seen.has(id)||seen.has(fnv64(id))}))}};
}

/* the ending tables alone, without a save: the script's endings with their closing lines (KiriKiri compiled scenes so far) */
function endingTables(executable,{root}={}){
 const dir=path.dirname(String(executable||'')),g=cg(),archives=g.xp3Archives(dir);if(!archives.length)return [];
 return remembered(root,'kirikiri',archives,()=>kirikiriTables(dir)).endings.filter(e=>Array.isArray(e.closing)&&e.closing.length);
}

const READERS=[kirikiri,siglus,yuris,hunex,nscripter,cmvsReader,bgiReader,artemisReader,catsystem2,renpy];
/* options.files: a Set that receives the save paths looked at (see touch) */
function readSaves(executable,options={}){
 const exe=String(executable||''),dir=path.dirname(exe);if(!exe||!fs.existsSync(dir))return null;
 touched=options.files instanceof Set?options.files:null;
 touch(dir);/* a save folder made beside the game changes the game folder's time */
 try{for(const reader of READERS){let r=null;try{r=reader(dir,exe,options);}catch{}if(r)return r;}return null;}finally{touched=null;}
}
/* ── 2026-12-17 the game's own read marks, for reading progress (services/read-progress.cjs): {engine, read, total} counted in the game's
   own read points, or null when the engine keeps none we can read.
   Siglus: read.sav in each savedata folder (the newest: each language has its folder). A 16-byte head (u32 version, u32 0, u32 payload size, u32 scene
   count), then the key XOR and LZ of global.sav; inside, per scene a u32 name length, the UTF-16 name, a u32 count and one byte per read
   point (non-zero = read). The walk must use the payload exactly and meet the scene count.
   BGI GDB 3.00: after the image names, one record per script the game has run, back to back to the end of the file: the name, NUL,
   a u32 code size and one bit per code byte, set where the code has run. A text line is read when the bit of its push is set, the
   game's own 既読 test; the lines are the text pushes (original-engines/bgi.cjs textPushes) of the scripts the game really runs (bgi.cjs
   runningScripts: a loose replacement from a patch before the archive's own, else the marks would not meet the pushes), kept per file set.
   A script's record keeps the size of the code that ran: when the archive's own copy has that size and the replacement does not (the
   patch came after those scenes were read; 素晴らしき日々 HD has both cases), its marks are counted against the archive's copy.
   The older headerless layout (穢翼のユースティア) is not read: where it keeps its run marks is not found yet. ── */
function siglusRead(dir){
 let files=[];try{files=fs.readdirSync(dir,{withFileTypes:true}).filter(e=>e.isDirectory()&&/^savedata/i.test(e.name)).map(e=>path.join(dir,e.name,'read.sav'));}catch{}
 const newest=files.map(f=>{try{return {f,t:fs.statSync(f).mtimeMs};}catch{return null;}}).filter(Boolean).sort((a,b)=>b.t-a.t)[0];
 const b=newest&&read(newest.f);if(!b||b.length<16||b.readUInt32LE(8)!==b.length-16)return null;
 const key=cg().SIGLUS_KEY,o=Buffer.from(b.subarray(16));for(let i=0;i<o.length;i++)o[i]^=key[i&255];
 let raw;try{raw=require('./cg-decoders.cjs').siglusLz(o);}catch{return null;}
 let p=0,scenes=0,total=0,done=0;
 while(p<raw.length){if(p+4>raw.length)return null;const len=raw.readInt32LE(p);p+=4;if(len<0||p+len*2+4>raw.length)return null;p+=len*2;
  const n=raw.readInt32LE(p);p+=4;if(n<0||p+n>raw.length)return null;for(let i=0;i<n;i++)if(raw[p+i])done++;total+=n;p+=n;scenes++;}
 return scenes===b.readUInt32LE(12)&&total>0?{engine:'siglus',read:done,total}:null;
}
/* the run marks of a GDB 3.00 save: script name (lower case) -> {size, bits}; null when the records do not end the file exactly */
function bgiRunMarks(raw){
 if(raw.toString('latin1',0,15)!=='BURIKO GDB 3.00')return null;
 const walk=start=>{const out=new Map();let p=start;while(p<raw.length){const e=raw.indexOf(0,p);if(e<=p||e+5>raw.length)return null;const name=raw.toString('latin1',p,e);if(!/^[\x21-\x7e]+$/.test(name))return null;
   const size=raw.readUInt32LE(e+1),end=e+5+Math.ceil(size/8);if(end>raw.length)return null;out.set(name.toLowerCase(),{size,bits:raw.subarray(e+5,end)});p=end;}return out.size?out:null;};
 for(let p=0x100400;p<raw.length;p++)if(raw[p-1]===0&&raw[p]>0x20&&raw[p]<0x7f){const marks=walk(p);if(marks)return marks;}
 return null;
}
function bgiRead(dir,{root}={}){
 const bytes=read(path.join(dir,'BGI.gdb'));if(!bytes)return null;const raw=cg().sdcUnpack(bytes),marks=raw&&bgiRunMarks(raw);if(!marks)return null;
 const bgi=require('./original-engines/bgi.cjs'),running=bgi.runningScripts(dir);
 /* per script: the text pushes of the copy run now, then of the archive's own when a replacement is run: [{size, at}] */
 const variant=data=>{try{const code=bgi.dsc(data),at=bgi.textPushes(code);if(!at)return null;const head=code.toString('latin1',0,27)==='BurikoCompiledScriptVer1.00'?28+code.readUInt32LE(28):code.readUInt32LE(0);
  return {size:code.length-head,at:Buffer.from(Uint32Array.from(at).buffer).toString('base64')};}catch{return null;}};
 const lines=remembered(root,'bgi-text-v2',running.files,()=>{const out={};for(const {name,data,packed} of running.scripts()){const key=name.toLowerCase();if(key in out)continue;
  const list=[variant(data),packed&&variant(packed)].filter(Boolean);if(list.length)out[key]=list;}return out;});
 let total=0,done=0;
 for(const [name,list] of Object.entries(lines)){const m=marks.get(name),pick=(m&&list.find(v=>v.size===m.size))||list[0],b=Buffer.from(pick.at,'base64'),at=new Uint32Array(b.buffer,b.byteOffset,b.length>>2);total+=at.length;
  if(m)for(const i of at)if(i<m.size&&(m.bits[i>>3]>>(i&7))&1)done++;}
 return total>0?{engine:'bgi',read:done,total}:null;
}
function readFlags(executable,options={}){
 const dir=path.dirname(String(executable||''));if(!executable||!fs.existsSync(dir))return null;
 for(const reader of [siglusRead,bgiRead]){let r=null;try{r=reader(dir,options);}catch{}if(r)return r;}return null;
}
module.exports={read:readSaves,readFlags,endingTables,stampOf,READERS,_internal:{kirikiriTables,bgiSave,bgiRunMarks,artemisKv,nscripterFlog,nscripterGloval,nscripterTables,cmvsSystem}};
