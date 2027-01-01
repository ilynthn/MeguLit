// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* E450 The game's own voice for a line (user: example sentences from a voiced game played an AI voice).
   Two sources, both kept on this computer under data/voice-cache (never in the repository):
   - scan: the engine readers give each line the voice its script plays (scene.voices, voice-ref.cjs); the voice is
     found in the game's folder or archives (loose files, .xp3, AdvHD .arc, RealLive/Siglus .ovk) and copied out the
     first time it is asked for;
   - runtime: while the game runs, the clip recorded for a shown line (gal-native gameMedia) is kept for that line.
   A current script event can identify an exact take. A text-only lookup
   may use a clip only when the available evidence agrees. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const PROVIDERS=['./original-engines/npk.cjs','./original-engines/catsystem2.cjs','./original-engines/yuris.cjs','./original-engines/fvp.cjs','./original-engines/iga.cjs','./original-engines/paz.cjs','./original-engines/aquaplus.cjs','./original-engines/mages.cjs','./original-engines/aokana.cjs','./original-engines/ddsystem.cjs','./original-engines/arcg.cjs'];
/* 2026-12-31 archives whose clips keep their folders. A reference with a folder is never answered by a file of the same name
   in another folder. */
const PATH_PROVIDERS=['./original-engines/artemis.cjs','./original-engines/malie.cjs','./original-engines/majiro.cjs','./original-engines/nitro-npa.cjs','./original-engines/nitro-pak.cjs','./original-engines/luca.cjs','./original-engines/hunex.cjs'];
const DIR_PROVIDERS=['./original-engines/naninovel-voice.cjs'];
// Clips listed for a whole folder under their own paths: {name, read}, one inside an app bundle or a Unity player.
const BUNDLE_PROVIDERS=['./original-engines/tyrano.cjs','./original-engines/unity-audio.cjs'];
// BGI is an original-text adapter outside the general scenes registry.
const bgiVoice=require('./original-engines/bgi-voice.cjs');
function voiceEngine(dir){return bgiVoice.sources(dir)?'bgi':require('./original-engines/scenes.cjs').detect(dir);}
const AUDIO=/\.(?:ogg|opus|wav|mp3|m4a)$/i;
const sha1=s=>crypto.createHash('sha1').update(s).digest('hex');
// The text key: NFKC, no spaces or markup, no speaker name before a quote, no outer quote marks.
function norm(text){let t=String(text||'').replace(/<[^>]*>/g,'').normalize('NFKC').replace(/[\s　]+/g,'');
 const q=/^[^「『（(]{1,16}?[「『（(](.+)[」』）)]$/.exec(t);if(q)t=q[1];else{const w=/^[「『（(](.+)[」』）)]$/.exec(t);if(w)t=w[1];}
 t=t.replace(/^[^「『（(]{1,16}?[「『](?!.*[」』])/,'').replace(/^[「『（(]/,'').replace(/[」』）)]$/,'');
 return t.replace(/[。、！？!?…‥・〜～ー―─\-♪☆★.]+$/,'');}
const keyOf=text=>{const n=norm(text);return n.length>=1?sha1(n):null;};
// E461 raised when readers pair voices differently: every game is scanned again on its next start
const SCAN_VERSION=3;
const index=require('./voice-index.cjs');
const recording=require('./recording.cjs');
/* 2026-11-15 saved-line voice (user: a CV line of 沙耶の唄 played an AI voice): an engine reader that learned to pair
   voices after its games were scanned raises its revision here; only those games are scanned again (on their next
   start, or when one of their saved lines is played). Hits of an older revision stay valid. */
const ENGINE_REV={'nitroplus-n4':1,advhd:1,reallive:1,yuris:1,artemis:1,malie:1,majiro:1,tyrano:1,utage:1,arcg:1,'nitro-npa':1,'nitro-pak':1,fvp:1,luca:1,hunex:1};
/* 2026-11-15 (user: 有的例句和原配音不一致) quiet keys: the lines a game's script plays no voice for, and the pieces of a
   voiced line that the game shows one at a time (沙耶の唄 sy010: 「俺だって解らない。…思う。<k>お前だって…わけないよ」 is one
   clip, 3/003002; the second piece arrived as its own line and a card cut the game sound after it, music and no voice).
   A clip recorded from the game's sound is never kept or played for a quiet key: the script knows better. Kept in
   quiet/<game>.bin (6 bytes of each key, sorted), only for games whose script names voices. QUIET_REV raised = scan again. */
/* 2026-11-15 (user: 游戏里明明有配音，例句却是 AI 合成) a piece of a voiced line plays the clip of the whole line: that is the
   CV the game plays while the piece is on screen (QUIET_REV 2) */
const QUIET_REV=2;
const stale=g=>!g||g.v!==SCAN_VERSION||(g.rev||0)<(ENGINE_REV[g.engine]||0)||(g.voiced>0&&(g.q||0)<QUIET_REV);
const cacheDir=root=>path.join(root,'data','voice-cache');
function readJSON(file,fallback){try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch{return fallback;}}
function writeJSON(file,value){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file+'.tmp',JSON.stringify(value));fs.renameSync(file+'.tmp',file);}
const gameKey=dir=>sha1(path.resolve(String(dir)).toLowerCase()).slice(0,16);
// The content type of a clip from its first bytes; null when a browser could not play it.
function kind(b){if(!b||b.length<12)return null;const h=b.toString('latin1',0,4);
 if(h==='OggS')return {ext:'.ogg',mime:'audio/ogg'};if(h==='RIFF'&&b.toString('latin1',8,12)==='WAVE')return {ext:'.wav',mime:'audio/wav'};
 if(h.startsWith('ID3')||(b[0]===0xff&&(b[1]&0xe0)===0xe0))return {ext:'.mp3',mime:'audio/mpeg'};if(b.toString('latin1',4,8)==='ftyp')return {ext:'.m4a',mime:'audio/mp4'};return null;}

/* ---- where a voice name is stored in a game folder ---- */
/* E580 kit.walk: every file, these folders skipped */
const walk=(dir,depth=4,out=[])=>require('./original-engines/kit.cjs').walk(dir,depth,()=>true,out,/^(?:\.git|node_modules|savedata|save)$/i);
const base=name=>path.basename(String(name).replace(/\\/g,'/')).replace(/\.[^.]+$/,'').toLowerCase();
// AdvHD .arc: the AdvHD reader's index parser (E580)
const arcList=file=>{try{return require('./original-engines/advhd.cjs').listFile(file);}catch{return null;}};
// RealLive / Siglus .ovk: count, then {size, offset, id, samples} per clip; every clip is an Ogg stream.
function ovkList(file){let fd;try{fd=fs.openSync(file,'r');const size=fs.fstatSync(fd).size,h=Buffer.alloc(4);fs.readSync(fd,h,0,4,0);const n=h.readUInt32LE(0);if(!n||n>100000||4+n*16>size)return null;
 const t=Buffer.alloc(n*16);fs.readSync(fd,t,0,t.length,4);const out=[];for(let i=0;i<n;i++){const s=t.readUInt32LE(i*16),o=t.readUInt32LE(i*16+4),id=t.readUInt32LE(i*16+8);if(o+s>size)return null;out.push({id,size:s,offset:o});}return out;}catch{return null;}finally{if(fd!==undefined)try{fs.closeSync(fd);}catch{}}}
const slice=(file,offset,size)=>require('./original-engines/kit.cjs').readAt(file,offset,size);/* E580 */
// An archive may include a search prefix, or the script may supply it.
// Match complete directory segments. Old references omit the extension.
function matchesPath(file,ref,cold){
 const candidate=AUDIO.test(ref)?file:file.replace(/\.[^./]+$/,'');
 // A captured storage name has no implicit archive search prefix.
 return candidate===ref||candidate.endsWith('/'+ref)||!cold&&candidate.includes('/')&&ref.endsWith('/'+candidate);
}
// Keep the public catalog's short-name aliases. Playback and indexing use
// exact mode, where a repeated name must identify just one relative path.
function catalog(dir,exact=false){const map=new Map(),koe=new Map(),hashed=new Map(),paths=new Map(),strict=new Set();
 const add=(name,read,folders=false)=>{
  const k=base(name);if(!k)return;
  if(folders)strict.add(k);
  name=String(name);
  const relative=(path.isAbsolute(name)?path.relative(dir,name):name).replace(/\\/g,'/').toLowerCase();
  const folder=relative.split('/').at(-2)||'';
  if(!map.has(k)){map.set(k,read);if(exact)paths.set(k,relative);}
  else if(exact&&paths.has(k)){
   const first=paths.get(k);
   if(first!==relative){
    // Only allocate a group for a repeated basename. Two chapter folders
    // can each contain the same actor folder and voice number.
    const group=first instanceof Map?first:new Map([[first,map.get(k)]]);
    if(!group.has(relative))group.set(relative,read);
    paths.set(k,group);
    map.set(k,null);
   }
  }
  if(folder&&!map.has(folder+'/'+k))map.set(folder+'/'+k,read);
 };
 const bgi=bgiVoice.catalog(dir);
 if(bgi)return {map,koe,hashed,get:ref=>bgi.get(String(ref).toLowerCase())};
 const xp3=require('./original-engines/xp3.cjs');
 // clips a cold run read through the game (voice-cold.cjs) come first: they are what the game itself plays
 const vc=require('./voice-cold.cjs'),coldPaths=new Set();
 for(const d of vc.outDirs(dir)){
  let sources;
  try{sources=vc.sources(d);}catch{sources=new Map();}
  for(const file of walk(d,0))if(AUDIO.test(file)){
   const flat=path.basename(file).toLowerCase(),storage=sources.get(flat);
   const name=typeof storage==='string'&&path.posix.basename(storage)===flat?storage:flat;
   coldPaths.add(name);
   add(name,()=>fs.readFileSync(file));
  }
 }
 /* engines whose clips are found per folder rather than per archive (Unity bundles): {key, read} */
 for(const m of DIR_PROVIDERS){let l=null;try{l=require(m).audioDir?.(dir);}catch{}if(l)for(const e of l){const k=String(e.key).toLowerCase();if(!map.has(k))map.set(k,e.read);}}
 for(const m of BUNDLE_PROVIDERS){let l=null;try{l=require(m).audioDir(dir);}catch{}if(l)for(const e of l)add(e.name,e.read,true);}
 for(const file of walk(dir)){const low=file.toLowerCase();
  if(AUDIO.test(low)){add(file,()=>fs.readFileSync(file));continue;}
  if(low.endsWith('.xp3')){let t;try{t=xp3.list(file);}catch{}if(!t)continue;
   /* KiriKiri Z Steam releases (9-nine-, ATRI) name each entry by the MD5 of its lower-case UTF-16LE path (sf/sf0001.ogg,
      CAT_b101_001.opus); the script's voice names are looked up through that hash in get() */
   const named=t.files.filter(e=>/^[0-9a-f]{32}$/.test(e.name));if(named.length){let cx;const filter=()=>{if(cx===undefined){cx=null;try{cx=require('./original-engines/cx-filter.cjs').forArchive(file);}catch{}}return cx;};
    for(const e of named)if(!hashed.has(e.name))hashed.set(e.name,()=>xp3.read(file,e,e.encrypted?filter():null));}
   const audio=t.files.filter(e=>AUDIO.test(e.name));if(!audio.length)continue;
   /* an entry flagged protected can still be stored plain (女王蜂の王房, 赤ずきん): read one and look */
   const flagged=audio.find(e=>e.encrypted);let open=false;if(flagged){try{open=!!kind(xp3.read(file,flagged));}catch{}}
   let cx=null;if(flagged&&!open){try{cx=require('./original-engines/cx-filter.cjs').forArchive(file);}catch{}}
   for(const e of audio)if(!e.encrypted||open||cx)add(e.name,()=>xp3.read(file,e,open?null:cx));continue;}
  if(low.endsWith('.arc')){const l=arcList(file);if(l){for(const e of l)if(AUDIO.test(e.name))add(e.name,()=>slice(file,e.offset,e.size));continue;}}
  /* archives an engine reader knows: each lists its clips as {name, read} */
  if(/[.](?:npk|ypf|int|bin|pak|dat|pck|iga|mpk|paz|vpk|arc|npa|lib|hfa|pfs(?:[.]\d+)?)$/.test(low)){let l=null,m;for(m of [...PROVIDERS,...PATH_PROVIDERS]){try{l=require(m).audio?.(file);}catch{}if(l&&l.length)break;}if(l)for(const e of l)add(e.name,e.read,PATH_PROVIDERS.includes(m));continue;}
  if(low.endsWith('.nwk')){
   try{for(const e of require('./original-engines/reallive-nwk.cjs').clips(file))if(!koe.has(e.id))koe.set(e.id,e.read);}catch{}
   continue;
  }
  if(low.endsWith('.ovk')){const m=/(\d+)\.ovk$/.exec(low),l=ovkList(file);if(m&&l)for(const e of l){const id=Number(m[1])*100000+e.id;koe.set(id,()=>slice(file,e.offset,e.size));}continue;}}
 // Read the Ren'Py directory only for an actual Ren'Py file reference.
 // A missing exact path must never borrow a different take by basename.
 let renpy;
 return {map,koe,hashed,get(ref){
  if(/^koe:\d+$/.test(ref))return koe.get(Number(ref.slice(4)))||null;
  const r=String(ref).toLowerCase();
  if(r.startsWith('renpy:')){
   renpy??=require('./original-engines/renpy-rpyc.cjs').audioDir(dir,AUDIO);
   return renpy.get(r)||null;
  }
  const key=r.replace(AUDIO,''),parts=key.split('/'),bare=parts.at(-1);
  const group=paths.get(bare);
  if(typeof group==='string' && (parts.length>2 || parts.length>1&&(AUDIO.test(r)||strict.has(bare))||coldPaths.has(group))){
   return matchesPath(group,r,coldPaths.has(group))?map.get(bare):null;
  }
  if(group instanceof Map){
   if(parts.length===1)return null;
   let match=null;
   for(const [file,read] of group){
    if(!matchesPath(file,r,coldPaths.has(file)))continue;
    if(match)return null;
    match=read;
   }
   return match;
  }
  return map.get(r)||map.get(parts.slice(-2).join('/'))||map.get(bare)||(hashed.size?hashedClip(hashed,r):null)||null;
 }};
}
/* the paths a voice name may be stored under: as written, or in a folder named by its prefix (sf0001 -> sf/sf0001,
   CAT_b101_001 -> cat/CAT_b101_001, kr0085_ep1 -> ep1/kr0085_ep1), with or without its audio extension */
function hashedPaths(ref){const r=String(ref).replace(/\\/g,'/').toLowerCase(),name=r.slice(r.lastIndexOf('/')+1),stem=AUDIO.test(name)?name.replace(/\.[^.]+$/,''):name;
 const dirs=new Set([r.includes('/')?r.slice(0,r.lastIndexOf('/')+1):'','']);const letters=/^[a-z]+/.exec(stem),head=/^([^_]+)_/.exec(stem);if(letters)dirs.add(letters[0]+'/');const tail=/_([^_]+)$/.exec(stem);if(head)dirs.add(head[1]+'/');if(tail)dirs.add(tail[1]+'/');dirs.add('voice/');
 const exts=AUDIO.test(name)?[name.slice(stem.length)]:['.ogg','.opus','.wav','.m4a','.mp3'];const out=[];for(const d of dirs)for(const x of exts)out.push(d+stem+x);return out;}
function hashedClip(hashed,ref){const crypto=require('node:crypto');for(const p of hashedPaths(ref)){const k=crypto.createHash('md5').update(Buffer.from(p,'utf16le')).digest('hex');const read=hashed.get(k);if(read)return read;}return null;}

/* ---- the line index ---- */
const catalogs=new Map();
function catalogFor(dir){const k=gameKey(dir);let c=catalogs.get(k);if(!c){c=catalog(dir,true);catalogs.set(k,c);if(catalogs.size>4)catalogs.delete(catalogs.keys().next().value);}return c;}
function linesFile(root){return path.join(cacheDir(root),'lines.json');}
let memo=null;
function lines(root){if(!memo||memo.root!==root)memo={root,data:readJSON(linesFile(root),{schema:1,games:{},lines:{}})};return memo.data;}
// While a scan runs, its process is the one that writes the index: a write from here would undo it, or be undone. What is
// kept meanwhile is put into the new index when the scan ends (endScan).
function save(root){if(scanning?.job)scanning.dirty=true;else writeJSON(linesFile(root),lines(root));}
const short=k=>Buffer.from(String(k).slice(0,12),'hex');/* 6 bytes of the key */
/* quiet/<game>.bin: the sorted 6-byte keys of one game (a large library holds ~1 M lines; a Set of strings would be tens of MB) */
const quietDir=root=>path.join(cacheDir(root),'quiet');
let quietMemo=null;
function quiet(root){if(!quietMemo||quietMemo.root!==root){const lists=new Map();let names=[];try{names=fs.readdirSync(quietDir(root)).filter(n=>/^[0-9a-f]{16}\.bin$/.test(n));}catch{}
  for(const n of names){try{const b=fs.readFileSync(path.join(quietDir(root),n));if(b.length%6===0)lists.set(n.slice(0,16),b);}catch{}}
  quietMemo={root,has(key,game,except){const k=short(key);for(const [g,b] of lists){if((game!==undefined&&g!==game)||g===except)continue;let lo=0,hi=b.length/6-1;while(lo<=hi){const mid=(lo+hi)>>1,c=b.compare(k,0,6,mid*6,mid*6+6);if(c===0)return true;if(c<0)lo=mid+1;else hi=mid-1;}}return false;}};}return quietMemo;}
function writeQuiet(root,g,keys){const file=path.join(quietDir(root),g+'.bin');if(!keys.size){try{fs.unlinkSync(file);}catch{}return;}
 const list=[...keys].map(k=>short(k)).sort(Buffer.compare),out=Buffer.alloc(list.length*6);list.forEach((b,i)=>b.copy(out,i*6));fs.mkdirSync(quietDir(root),{recursive:true});fs.writeFileSync(file+'.tmp',out);fs.renameSync(file+'.tmp',file);}
// Keys of the pieces a line may be shown as: split after a sentence end (。？！…」), every prefix and suffix.
const PIECE_END=/[。？！?!…‥」』）)]/;
function pieceKeys(text){const t=String(text||'').replace(/<[^>]*>/g,''),out=[];for(let i=1;i<t.length-1;i++){if(!PIECE_END.test(t[i])||PIECE_END.test(t[i+1]))continue;for(const part of [t.slice(0,i+1),t.slice(i+1)]){if(norm(part).length<4)continue;const k=keyOf(part);if(k)out.push(k);}}return out;}
const JAPANESE=/[\u3040-\u30ff\u3400-\u9fff]/;
/* What MeguLit knows about a line's voice: 'script' (the script names a clip MeguLit holds), 'quiet' (the script plays
   none for it, or it is a piece of a voiced line), else 'unknown'. */
// undefined is the legacy text-only lookup. null means a game is known but
// cannot be resolved on this machine, so borrowing a different game is unsafe.
function scope(root,exe){
 if(!exe)return null;
 return gameKey(gameFor(root,exe)?.dir||path.dirname(exe));
}
function readerScope(root,reader){
 const exe=reader?.textExe||reader?.gameExe||reader?.gal?.hooks?.semanticBinding?.exe;
 return exe||reader?.gameId?scope(root,exe):undefined;
}
function indexed(root,key,game){
 const hit=index.pick(lines(root).lines[key],game);
 if(hit===null||hit?.[1]===null)return null;
 if(!game&&hit&&hit[1]!=='runtime'&&quiet(root).has(key,undefined,hit[0]))return null;
 return hit;
}
function verdict(root,text,game){
 const k=keyOf(text);return k?verdictKey(root,k,game):'unknown';
}
function verdictKey(root,k,game){
 const hit=indexed(root,k,game);
 if(hit===null)return 'ambiguous';
 if(hit&&hit[1]!=='runtime')return 'script';
 return quiet(root).has(k,game)?'quiet':'unknown';
}
/* A clip cut from the game's sound may stand for a line only when the script does not say otherwise and its length fits
   the text (Japanese speech runs about 4-12 characters a second; very slow lines and pauses get room). */
/* 2026-11-15 when the script names a clip for the line (or for the voiced line a piece belongs to), that clip is the voice:
   a recording cut from the game sound does not stand in for it */
function recordedFits(root,text,audio,game){
 if(typeof audio==='string')audio=Buffer.from(audio,'base64');
 const clip=recording.whole(audio);
 if(!clip||verdict(root,text,game)!=='unknown')return false;
 const n=norm(text).length;
 return clip.seconds===null||!n||clip.seconds>=Math.min(0.6,n*0.05)&&clip.seconds<=2.5+n*0.45;
}
/* The name a script row gives its clip, as the catalog looks it up. The live row (current) and the scan share it. */
function rowRef(id,voice){
 const name=String(voice).replace(/\\/g,'/').replace(/^(\.\/)+/,'');
 if(path.isAbsolute(name)||name.split('/').includes('..'))return null;
 return id==='renpy'?require('./original-engines/renpy-rpyc.cjs').voiceRef(name):
  (id==='reallive'||id==='siglus-pck'||id==='siglus')&&/^\d+$/.test(name)?'koe:'+name:
  name.includes('/')?name:name.replace(AUDIO,'');
}
// Lines whose every occurrence in the instruction model plays the same clip, or null when it names none.
function instructionVoices(root,dir,id){
 let model=null;
 try{model=require('./script-model.cjs').read(root,path.join(dir,'game.exe'),id,{});}catch{}
 if(!model?.length)return null;
 // Some readers know a row is body text but not whether someone speaks it.
 model=model.map(s=>({records:s.records.map(r=>r.kind==='unknown'&&r.role==='body'?{...r,kind:'dialogue'}:r)}));
 const rows=require('./original-engines/voice-ref.cjs').exactScenes(model,keyOf,voice=>rowRef(id,voice));
 if(!rows[0].lines.length)return null;
 rows[0].silent=silentTexts(model);
 return rows;
}
// Lines for which no row names, or fails to name, a voice.
function silentTexts(model){
 const texts=new Map(),spoken=new Set();
 for(const scene of model)for(const row of scene.records){
  if(row.kind!=='dialogue'&&row.kind!=='narration')continue;
  const key=keyOf(row.text);
  if(!key)continue;
  if(row.voice||row.voiceTracks?.length||row.refs?.length||row.branches?.length)spoken.add(key);
  else texts.set(key,row.text);
 }
 for(const key of spoken)texts.delete(key);
 return [...texts.values()];
}
// Scan one game: every line whose script names a voice that the folder really holds. Returns counts per engine.
function scan(root,dir,{engine,scenes}={}){const sc=require('./original-engines/scenes.cjs');
 const id=engine||voiceEngine(dir);if(!id)return {engine:null,lines:0,voiced:0,found:0};
 let list=scenes||(id==='bgi'?bgiVoice.scenes(dir,root):sc.ENGINES[id]?.voiceScenes?.(dir,root,keyOf)||sc.read(id,dir));
 let extra=[];try{extra=sc.ENGINES[id]?.voiceLines?.(dir,{includeSilent:true})||[];}catch{}
 // The text-only reader of an engine may leave out the voices that its instruction reader names. An engine with its own
 // voiceScenes has read that model already: when it named no voice, it had a reason to (AdvHD, two tracks on one line).
 let shown=null;
 if(!scenes&&!sc.ENGINES[id]?.voiceScenes&&!extra.length&&!list.some(s=>s.voices?.some(Boolean))){
  const rows=instructionVoices(root,dir,id);
  if(rows){shown=list.reduce((n,s)=>n+(s.lines?.length||0),0);list=rows;}
 }
 const cat=catalogFor(dir),g=gameKey(dir),data=lines(root),missing=new Set();
 // Rescanning replaces this game's tuples only. Other games and recordings
 // remain available even when the same words occur in both scripts.
 for(const k in data.lines)index.remove(data.lines,k,v=>v[0]===g&&v[1]!=='runtime');
 const pool=index.collect(),quietKeys=new Set(),fragments=new Set(),inferred=new Set();
 let total=0,voiced=0,found=0;
 function take(text,ref,exact=false,estimated=false,extra=false){
  voiced++;
  const key=keyOf(text);
  if(key){
   pool.say(key,ref,estimated);
   if(!exact)for(const part of pieceKeys(text)){
    fragments.add(part);
    if(!extra)pool.piece(part,ref);
   }
  }
  if(cat.get(ref))found++;
  else if(!/^koe:/.test(ref))missing.add(/^kirikiri/.test(id)?ref:ref.slice(ref.lastIndexOf('/')+1));
 }
 for(const s of list){
  const v=s.voices||[];
  for(let i=0;i<(s.lines||[]).length;i++){
   total++;
   const text=s.lines[i];
   if(!v[i]){
    const k=keyOf(text);
    // A separate voice table (e.g. Siglus DBS) can supply this row later.
    if(k&&i<v.length)pool.silent.add(k);
    if(k&&(i<v.length||JAPANESE.test(text)))quietKeys.add(k);
    continue;
   }
   take(text,v[i],s.exactVoice);
   if(s.exactVoice)continue;
   // A speech spread over several script lines can be shown as one.
   let whole=text;
   for(let j=i+1;j<s.lines.length&&j<i+8&&!v[j]&&/^[「『]/.test(whole)&&!/[」』]$/.test(whole);j++)whole+=s.lines[j];
   if(whole!==text)pool.say(keyOf(whole),v[i]);
  }
 }
 // The model names no voice for these. They need no recording; one the player already has stays on the disk.
 for(const s of list)for(const text of s.silent||[]){
  const k=keyOf(text);
  if(!quietKeys.has(k)&&JAPANESE.test(text)){quietKeys.add(k);inferred.add(k);}
 }
 for(const x of extra){
  if(x.ref)take(x.text,x.ref,false,x.estimated,true);
  else{
   const k=keyOf(x.text);
   if(k){pool.silent.add(k);quietKeys.add(k);}
  }
 }
 if(shown!==null)total=Math.max(shown,total);
 if(voiced>0&&voiced>=total*0.05){
  for(const k of fragments)quietKeys.add(k);
  for(const k of pool.spoken.keys())quietKeys.delete(k);
 }else quietKeys.clear();
 writeQuiet(root,g,quietKeys);quietMemo=null;
 function discardRecording(k){
  index.remove(data.lines,k,([game,ref,ext])=>{
   if(ref!=='runtime'||game!==g&&game!=='runtime')return false;
   try{fs.unlinkSync(runtimeFile(root,recordingKey(k,game),ext));}catch{}
   return true;
  });
 }
 for(const k of quietKeys)if(!inferred.has(k))discardRecording(k);
 for(const [key,ref,tag] of pool.entries()){
  if(ref&&!cat.get(ref))continue;
  discardRecording(key);
  index.put(data.lines,key,tag?[g,ref,null,tag]:[g,ref]);
 }
 data.games[g]={...data.games[g],v:SCAN_VERSION,rev:ENGINE_REV[id]||0,q:QUIET_REV,dir:path.resolve(dir),engine:id,scanned:Date.now(),lines:total,voiced,found,missing:missing.size};save(root);return {engine:id,lines:total,voiced,found,missing:[...missing]};}
// A game folder as the player picks it: the game may sit one or two folders down (an unpacked release).
function gameDir(dir,depth=2){let id=null;try{id=voiceEngine(dir);}catch{}if(id)return {dir,engine:id};if(depth<=0)return null;
 let list=[];try{list=fs.readdirSync(dir,{withFileTypes:true}).filter(e=>e.isDirectory()&&!/^(?:savedata|save|\.megulit)/i.test(e.name));}catch{}
 for(const e of list){const hit=gameDir(path.join(dir,e.name),depth-1);if(hit)return hit;}return null;}
// Keep a clip recorded while the game ran for this line (runtime source). Never replaces a scanned voice.
const recordingKey=(k,g)=>g==='runtime'?k:sha1(g+':'+k);
function remember(root,text,audio,{game='runtime',save:keep=true}={}){
 if(typeof audio==='string')audio=Buffer.from(audio,'base64');
 const k=keyOf(text),t=kind(audio);
 if(!k||!t||!recordedFits(root,text,audio,game==='runtime'?undefined:game))return false;
 const file=runtimeFile(root,recordingKey(k,game),t.ext);
 fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,audio);
 const item=[game,'runtime',t.ext];
 index.put(lines(root).lines,k,item);
 if(scanning?.job)scanning.kept.push({root,key:k,item});
 if(keep)save(root);
 return true;
}
// After remember(..., {save:false}) calls: writes the index once.
function flush(root){save(root);}
// The voice for a line: {data, mime, source:'scan'|'runtime'} or null. A scanned clip is copied to the cache the first time.
/* E461 a voice from a scan older than SCAN_VERSION may belong to another line: not played; that game is scanned again
   in the background (once) and the line has its voice when that is done */
const REFRESH_COOLDOWN_MS=10*60*1000;
const refreshing=new Map();
function refresh(root,game){const k=gameKey(game.dir),until=refreshing.get(k)||0;if(until===Infinity||Date.now()<until||!fs.existsSync(game.dir))return;refreshing.set(k,Infinity);scanInWorker(root,game.dir,msg=>{if(msg?.g&&msg?.r)refreshing.delete(k);else refreshing.set(k,Date.now()+REFRESH_COOLDOWN_MS);},'now');}
// The same words can be recorded more than once. Use only the active
// binding's reference, never a file path supplied by the page. Do not
// rewrite the shared text index when the player advances or loads a save.
// undefined means no current cue. null means the script identified a
// conflict, so even a matching text index cannot select the right take.
function current(reader,text){
 // An unidentified debate line must not fall through to the recording index.
 if(reader?.gal?.hooks?.state?.hookSourceOrigin==='naninovel-ui'&&
    require('../core/profiles/engines/naninovel.cjs').unidentifiedDebate(reader.gal.hooks.state,text))return null;
 const h=reader?.gal?.hooks,s=h?.state,b=h?.semanticBinding,f=s?.hookScriptFields;
 if(!s?.hookSource||s.hookSource.trim()!==String(text||'').trim())return;
 if(!s.hookActive||s.hookSourcePreview||s.hookRecovering||s.hookSourceOrigin==='history'||h.semanticPending)return null;
 if(!b?.exe||!f)return;
 const exe=reader.textExe||reader.gameExe;
 if(exe&&path.resolve(exe).toLowerCase()!==path.resolve(b.exe).toLowerCase())return null;
 if(s.hookSource!==f.text||s.hookScriptId&&f.id!=='unknown'&&s.hookScriptId!==f.id)return null;
 const sync=h.scriptSync;
 // Some readers already bind an event model without changing how the text is
 // rendered. Only accept that route for the actual, identified body row.
 if(!s.hookScriptReading&&(!sync?.currentRow||!s.hookScriptId||sync.currentRow.id!==s.hookScriptId))return;
 if(f.voice===null||f.voice===''||f.voice==='unknown'&&(f.id==='unknown'||sync?.currentRow?.voice===null))return null;
 if(Array.isArray(f.voiceTracks)&&f.voiceTracks.length&&
    (f.voiceTracks.length!==1||f.voiceTracks[0].voice!==f.voice))return null;
 if(sync?.ambiguousVoice?.(f.text))return null;
 if(typeof f.voice!=='string'||f.voice==='unknown')return;
 const ref=rowRef(b.id,f.voice);
 if(!ref)return null;
 const dir=path.dirname(b.exe);
 const lineId=f.id!=='unknown'&&f.id;
 return {game:gameKey(dir),ref,dir,...(lineId&&{lineId})};
}
function lookup(root,text,reader,game=readerScope(root,reader)){
 const cue=current(reader,text);
 if(cue!==undefined)return cue;
 const k=keyOf(text);if(!k)return;
 const hit=indexed(root,k,game);
 if(hit===null)return null;
 if(!hit||hit[1]==='runtime'){
  if(quiet(root).has(k,game))return null;
  if(!hit)return;
 }else{
  const info=lines(root).games[hit[0]];
  if(info&&info.v!==SCAN_VERSION){try{refresh(root,info);}catch{}return;}
 }
 return describe(k,hit);
}
/* 2026-12-31 a line that needs no recording: the script plays nothing for it, or its own clip is in the game's files.
   The capture of the game's sound and the vocal separation are only for the others (core/gal-native.cjs settleVoice). */
function settled(root,reader,text){
 const cue=current(reader,text);
 if(cue)return direct(root,cue.dir,cue.ref);
 if(silentRow(reader,text))return true;
 return cue===null?false:verdict(root,text,readerScope(root,reader))!=='unknown';
}
/* The live row plays nothing: the script says so, or it names voices for other lines and none for this one (the same
   measure as scan). A game read for the first time has no index yet, and its narration is known from here alone. */
const namesVoices=new WeakMap();
function silentRow(reader,text){
 const h=reader?.gal?.hooks,s=h?.state,sync=h?.scriptSync,row=sync?.currentRow;
 if(!row||!s?.hookSource||s.hookSource.trim()!==String(text||'').trim())return false;
 if(!s.hookActive||s.hookSourcePreview||s.hookRecovering||s.hookSourceOrigin==='history'||h.semanticPending)return false;
 if(!s.hookScriptId||s.hookScriptId!==row.id||s.hookScriptFields?.text!==s.hookSource)return false;
 if(row.voice||row.voiceTracks?.length||sync.ambiguousVoice?.(s.hookSource))return false;
 if(row.voice===null)return true;
 if(!namesVoices.has(sync)){
  let lines=0,voiced=0;
  for(const r of sync.rows||[]){
   if(!r||r.kind!=='dialogue'&&r.kind!=='narration'&&r.role!=='body')continue;
   lines++;
   if(r.voice&&r.voice!=='unknown')voiced++;
  }
  namesVoices.set(sync,voiced>0&&voiced>=lines*0.05);
 }
 return namesVoices.get(sync);
}
/* True when a game's clips can be read from its files: its scan found them, or (never scanned) a worker opened one just now. */
const opened=new Map();
function scannedDirect(root,dir){
 const g=lines(root).games[gameKey(dir)];
 return !!g&&!stale(g)&&g.voiced>0?g.found>=g.voiced*0.95:null;
}
function direct(root,dir,ref){
 const known=scannedDirect(root,dir);
 if(known!==null)return known;
 const k=gameKey(dir),seen=opened.get(k)||{ok:false,busy:false,tried:new Set()};
 opened.set(k,seen);
 if(seen.ok||seen.busy||seen.tried.has(ref)||seen.tried.size>=5)return seen.ok;
 seen.busy=true;seen.tried.add(ref);
 const done=ok=>{seen.busy=false;seen.ok||=ok===true;};
 try{
  const w=new (require('node:worker_threads').Worker)(path.join(__dirname,'game-voice-worker.cjs'),{workerData:{root,dir,ref}});
  w.once('message',m=>done(m?.ok));w.once('error',()=>done(false));w.once('exit',()=>{if(seen.busy)done(false);});w.unref?.();
 }catch{done(false);}
 return false;
}
// Whether this game's clips are known to come out of its files, so that nothing has to be recorded.
function gameDirect(root,exe){
 if(!exe)return false;
 const dir=gameFor(root,exe)?.dir||path.dirname(exe);
 return scannedDirect(root,dir)??opened.get(gameKey(dir))?.ok===true;
}
function audio(root,cue){
 if(!cue)return null;
 if(cue.ref!=='runtime')return clip(root,cue.game,cue.ref,cue.estimated,cue.dir);
 try{
  const data=fs.readFileSync(runtimeFile(root,cue.key,cue.ext)),t=kind(data);
  return t&&recording.whole(data)?{data,mime:t.mime,source:'runtime'}:null;
 }catch{return null;}
}
function find(root,text,reader,game){return audio(root,lookup(root,text,reader,game));}
/* 2026-11-15 one scanned clip by its game key and script reference (a saved line keeps these): from the cache, else read
   out of the game's archive and cached */
function clip(root,g,ref,estimated=false,activeDir){const more=estimated?{estimated:true}:{};
 const dir=path.join(cacheDir(root),g);for(const e of ['.ogg','.wav','.mp3','.m4a']){try{const data=fs.readFileSync(path.join(dir,sha1(ref)+e));const t=kind(data);if(t)return {data,mime:t.mime,source:'scan',...more};}catch{}}
 const gameDir=activeDir||lines(root).games[g]?.dir;if(!gameDir)return null;let data;try{data=catalogFor(gameDir).get(ref)?.();}catch{}const t=kind(data);if(!t)return null;
 try{fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,sha1(ref)+t.ext),data);}catch{}return {data,mime:t.mime,source:'scan',...more};}
// The index entry for a line: {key, game, ref, ext, estimated} or null (no clip read).
function describe(key,[game,ref,ext,type]){
 return {key:ref==='runtime'?recordingKey(key,game):key,game,ref,ext:ext||null,estimated:type==='estimated'};
}
function entry(root,text,game){
 const key=keyOf(text),hit=key&&indexed(root,key,game);
 return hit?describe(key,hit):null;
}
// The kept runtime clip file of a line key (game-voice remember), or null.
const runtimeFile=(root,key,ext)=>path.join(cacheDir(root),'runtime',key+(ext||'.wav'));
// The index entry of the game an executable starts (scanLater's from key, or the folder itself), or null.
function gameFor(root,executable){if(!executable)return null;const start=path.dirname(String(executable)),k=gameKey(start);const games=lines(root).games;return games[k]||Object.values(games).find(g=>g.from===k)||null;}
// Scan the game of an executable now (worker thread) unless its index is current; resolves when done.
function ensureScanned(root,executable){const g=gameFor(root,executable);if(g&&!stale(g))return Promise.resolve(false);const start=path.dirname(String(executable||''));if(!start||!fs.existsSync(start))return Promise.resolve(false);
 return new Promise(resolve=>scanInWorker(root,start,({g:found})=>{if(found){const e=lines(root).games[gameKey(found.dir)];if(e&&!e.from){e.from=gameKey(start);save(root);}}resolve(!!found);},'asked'));}
/* One scan at a time, in a process of its own (game-voice-scan.cjs). Its gate says when it may run:
   - asked: someone waits for it (a saved line, a card). First in line;
   - now: the game being played. Waiting for the PC to be left alone would mean never: the game itself keeps it busy, and some
     mice report input without being touched. It runs at once, at the lowest priority and with pauses;
   - free: a game of the library that has no index yet. Any time no game is played, with the same low priority and pauses;
   - idle: a game that has one, looked at again (new clips, a patch). Only when the PC is left alone.
   A game that is started takes the place of a free or idle scan, which is begun again later. */
const GATES=['asked','now','free','idle'],RETRY_MS=30000;
const scanQueue=[];let scanning=null,scanRetry=null;
const urgent=gate=>GATES.indexOf(gate)<2;
function scanInWorker(root,start,done,gate='free'){
 const same=job=>job&&job.root===root&&path.resolve(job.start)===path.resolve(start);
 let job=[scanning?.job,...scanQueue].find(same);
 if(job){
  job.done.push(done);
  if(GATES.indexOf(gate)<GATES.indexOf(job.gate))job.gate=gate;
 }else scanQueue.push(job={root,start,done:[done],gate});
 if(gate==='asked')scanning?.child?.ref();
 if(urgent(gate)&&scanning?.job&&scanning.job!==job&&!urgent(scanning.job.gate)&&!scanning.stopped){scanning.stopped=true;scanning.child.kill();}
 pump();
}
async function nextScan(){
 for(const gate of GATES){
  const job=scanQueue.find(j=>j.gate===gate);
  if(!job)continue;
  let allowed=urgent(gate);
  const games=require('./background-games.cjs');
  try{allowed||=gate==='free'?await games.free(job.root):await games.idle(job.root);}catch{}
  if(!urgent(gate)&&scanQueue.some(j=>urgent(j.gate)))return null;// asked for meanwhile: pump looks again
  if(allowed){scanQueue.splice(scanQueue.indexOf(job),1);return job;}
 }
 return null;
}
async function pump(){
 if(scanning||!scanQueue.length)return;
 clearTimeout(scanRetry);scanRetry=null;
 const own=scanning={job:null,child:null,stopped:false,dirty:false,kept:[]};// taken while the gate is asked
 const job=await nextScan();
 if(!job){
  scanning=null;
  if(scanQueue.some(j=>urgent(j.gate)))return pump();
  scanRetry=setTimeout(pump,RETRY_MS);scanRetry.unref?.();
  return;
 }
 own.job=job;
 const asked=job.gate==='asked';
 let ended=false;
 const end=message=>{if(!ended){ended=true;endScan(own,message);}};
 try{
  const {priority}=require('node:os').constants;
  const child=own.child=require('node:child_process').fork(path.join(__dirname,'game-voice-scan.cjs'),[JSON.stringify({root:job.root,start:job.start,rest:!asked})],
   {execPath:process.execPath,execArgv:[],stdio:'ignore',windowsHide:true,env:{...process.env,MEGULIT_NO_PREWARM:'1'}});
  try{require('node:os').setPriority(child.pid,asked?priority.PRIORITY_BELOW_NORMAL:priority.PRIORITY_LOW);}catch{}
  child.once('message',end);child.once('error',()=>end(null));child.once('exit',()=>end(null));
  if(!asked){child.unref();child.channel?.unref?.();}// a scan someone waits for keeps this process alive
 }catch{end(null);}
}
// The index the scan wrote is read again, with what was kept meanwhile, and everyone who waited is told.
function endScan(own,message){
 const {job}=own;
 scanning=null;memo=null;quietMemo=null;
 if(own.stopped&&!message)scanQueue.push(job);
 if(message?.g)catalogs.delete(gameKey(message.g.dir));
 for(const {root,key,item} of own.kept)if(verdictKey(root,key,item[0])==='unknown')index.put(lines(root).lines,key,item);
 if(own.dirty)save(job.root);
 if(!own.stopped||message)for(const done of job.done)try{done(message||{});}catch{}
 pump();
}

/* The voices of a game of the library (30 s after the start, one by one) or of the one just started (playing). A game is scanned
   once; then again when its readers learned something (stale), and after a week when the PC is idle. A folder no reader knows, or
   whose scan failed, is not tried again by the same version for a week. */
const WEEK=7*864e5,DAY=864e5,waiting=new Map();
/* Voices the scan could not open go to a cold run (voice-cold.cjs) when the setting allows it; the game is scanned again
   once that run ends, so the clips it read count. */
function scanLater(root,executable,delay=8000,{cold=false,playing=false}={}){
 if(!executable)return;
 const start=path.dirname(String(executable)),k=gameKey(start),again=waiting.get(k);
 if(again){if(playing)again(delay);return;}
 const data=lines(root),seen=Object.values(data.games).find(g=>g.from===k),age=at=>Date.now()-at;
 const known=seen&&!stale(seen),missed=data.missed?.[k];
 if(known&&age(seen.scanned)<WEEK)return;
 if(!known&&missed?.version===readersVersion()&&age(missed.at)<(playing?DAY:WEEK))return;
 const done=({g,r})=>{
  waiting.delete(k);
  const now=lines(root),entry=g&&r&&now.games[gameKey(g.dir)];
  if(!entry){(now.missed??={})[k]={at:Date.now(),version:readersVersion()};save(root);return;}
  entry.from=k;if(now.missed)delete now.missed[k];
  save(root);
  if(cold&&r.missing?.length){const vc=require('./voice-cold.cjs');const off=vc.onDone(job=>{if(job.game.dir===g.dir){off();scanInWorker(root,g.dir,()=>{});}});vc.consider(root,{executable:String(executable),dir:g.dir,engine:g.engine},r.missing);}
 };
 let timer=null,queued=false;
 const begin=(ms,gate)=>{
  clearTimeout(timer);
  timer=setTimeout(()=>{scanInWorker(root,start,queued?()=>{}:done,gate);queued=true;},ms);
  timer.unref?.();
 };
 waiting.set(k,ms=>{if(!known)begin(ms,'now');});
 begin(delay,known?'idle':playing?'now':'free');
}
// What the readers can do: a new version may read a folder the last one could not.
let readers=null;
function readersVersion(){
 if(readers===null){readers=SCAN_VERSION+' '+(require('./adapt-component-format.cjs').appVersion(path.join(__dirname,'..'))||'');}
 return readers;
}
/* 2026-11-15 every indexed game whose index is out of date (an engine reader or the quiet keys changed) is scanned again,
   once per process, one at a time in the worker; resolves when all are done. Anki review and saved lines wait for it
   briefly, so a card of a game not started since still gets its clips checked. */
const staleRuns=new Map();
function refreshStale(root){if(staleRuns.has(root))return staleRuns.get(root);const games=Object.values(lines(root).games).filter(g=>stale(g)&&g.dir&&fs.existsSync(g.dir)).sort((a,b)=>(a.lines||0)-(b.lines||0));
 const run=Promise.all(games.map(g=>new Promise(resolve=>scanInWorker(root,g.dir,()=>resolve(),'asked')))).then(()=>games.length);staleRuns.set(root,run);return run;}
function recordingExists(file){try{const s=fs.statSync(file);return s.isFile()&&s.size>=12;}catch{return false;}}
/* 2026-11-28 (owner: 点原声还是不发音) a button said 「原声」 for every line the index names a clip for, but the clip is read
   only when played: for a game uninstalled or moved since its scan (the folder gone, or left with a launcher and a log) it
   was not there, the line fell back to synthesis, and with the speech engine down nothing played. A scanned clip counts
   only when it is cached or the game's folder still holds it; otherwise the reason. BGI composite references also
   require the catalog to verify the segments can be joined. */
function clipState(root,g,ref){const dir=path.join(cacheDir(root),String(g));for(const e of ['.ogg','.wav','.mp3','.m4a'])if(recordingExists(path.join(dir,sha1(ref)+e)))return 'ok';
 const game=lines(root).games[g];if(!game?.dir||!fs.existsSync(game.dir))return 'GAME_VOICE_GONE';if(game.v!==SCAN_VERSION)return 'GAME_VOICE_STALE';
 let read=null;try{read=catalogFor(game.dir).get(ref);}catch{}return read?'ok':'GAME_VOICE_GONE';}
/* What playing this text's game voice would give: 'ok', null (no game voice known) or why the known one cannot play */
function voiceState(root,text,reader,game=readerScope(root,reader)){
 const cue=current(reader,text);
 if(cue===null)return null;
 if(cue){
  try{if(catalogFor(cue.dir).get(cue.ref))return 'ok';}catch{}
  return clipState(root,cue.game,cue.ref);
 }
 const hit=entry(root,text,game);if(!hit)return null;
 if(hit.ref==='runtime')return !quiet(root).has(keyOf(text),game)&&!!recording.wholeFile(runtimeFile(root,hit.key,hit.ext))?'ok':null;
 return clipState(root,hit.game,hit.ref);}
function has(root,text){return voiceState(root,text)==='ok';}
module.exports={settled,gameDirect,current,scope,readerScope,lookup,audio,clipState,voiceState,refreshStale,verdict,recordedFits,recordingExists,pieceKeys,QUIET_REV,flush,hashedPaths,scanLater,norm,keyOf,kind,catalog,arcList,ovkList,scan,gameDir,remember,find,has,gameKey,clip,entry,runtimeFile,gameFor,ensureScanned,stale,ENGINE_REV,_reset(){memo=null;quietMemo=null;catalogs.clear();}};
