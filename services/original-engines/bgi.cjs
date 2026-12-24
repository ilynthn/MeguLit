// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const kit=require('./kit.cjs');/* E577 shared engine kit */
// BGI / Ethornell: "BURIKO ARC20" archives whose scenario entries are "DSC FORMAT 1.00" compressed
// (keyed Huffman + LZ) "BurikoCompiledScriptVer1.00" bytecode. Text is Shift-JIS, NUL terminated.
const fs=require('node:fs'),path=require('node:path');
// Voice banks can be hundreds of MB. Share the index with the script reader
// without retaining the archive while a single recording is played.
function arcIndex(file,data){
 const h=data||kit.head(file,16), magic=h.toString('latin1',0,12);
 if(h.length<16||!['PackFile    ','BURIKO ARC20'].includes(magic))return null;
 const old=magic==='PackFile    ',stride=old?32:128,width=old?16:96;
 const count=h.readUInt32LE(12),base=16+count*stride,length=data?.length??kit.size(file);
 if(!count||base>length||(!data&&base>64*1024*1024))return null;
 const index=data||kit.readAt(file,0,base),entries=[];
 if(index.length<base)throw Error('BGI_ARC_TRUNCATED');
 for(let at=16;at<base;at+=stride){
  const name=index.toString('latin1',at,at+width).replace(/\0[\s\S]*$/,'');
  const offset=base+index.readUInt32LE(at+width),size=index.readUInt32LE(at+width+4);
  if(offset+size>length)throw Error('BGI_ARC_TRUNCATED');
  entries.push({name,offset,size});
 }
 return entries;
}
function readArc(file){
 const data=fs.readFileSync(file);
 return arcIndex(file,data)?.map(e=>({name:e.name,data:data.subarray(e.offset,e.offset+e.size)}))||null;
}
function dsc(input,program=false){
 const strict=program===true;
 if(input.subarray(0,15).toString('latin1')!=='DSC FORMAT 1.00')return input;
 const magic=(input.readUInt16LE(0)<<16)>>>0;let key=input.readUInt32LE(0x10)>>>0;const size=input.readUInt32LE(0x14),count=input.readUInt32LE(0x18);
 const nextKey=()=>{const v0=Math.imul(20021,key&0xffff)>>>0;let v1=(magic|(key>>>16))>>>0;v1=(Math.imul(v1,20021)+Math.imul(key,346))>>>0;v1=(v1+(v0>>>16))&0xffff;key=(((v1<<16)>>>0)+(v0&0xffff)+1)>>>0;return v1&0xff;};
 const codes=[];for(let i=0;i<512;i++){const depth=(input[0x20+i]-nextKey())&0xff;if(depth)codes.push({depth,code:i});}
 codes.sort((a,b)=>a.depth-b.depth||a.code-b.code);
 const parent=new Uint8Array(1024),left=new Uint16Array(1024),right=new Uint16Array(1024),value=new Uint16Array(1024);
 let level=[0],next=1,depth=0,n=0,width=1;
 while(n<codes.length){const children=[];let used=0;while(n<codes.length&&codes[n].depth===depth){const index=level[used++];parent[index]=0;value[index]=codes[n++].code;}width-=used;
  // A complete Huffman tree with at most 512 leaves has at most 1023 nodes.
  if(strict&&(width<0||next+width*2>1023))throw Error('BGI_PROGRAM_TREE');
  for(let i=0;i<width;i++){const index=level[used+i];parent[index]=1;left[index]=next;children.push(next++);right[index]=next;children.push(next++);}level=children;depth++;width*=2;}
 const out=Buffer.alloc(size);let pos=0x220,bit=0,cur=0,dst=0;const getBit=()=>{if(!bit){if(strict&&pos>=input.length)throw Error('BGI_PROGRAM_EOF');cur=input[pos++];bit=8;}bit--;return (cur>>bit)&1;};
 for(let k=0;k<count&&dst<size;k++){let node=0;do{node=getBit()?right[node]:left[node];}while(parent[node]);const code=value[node];
  if(code>=256){let offset=0;for(let i=0;i<12;i++)offset=(offset<<1)|getBit();offset+=2;let run=(code&0xff)+2;const from=dst-offset;if(strict&&(from<0||dst+run>size))throw Error('BGI_PROGRAM_COPY');for(let i=0;i<run&&dst<size;i++)out[dst++]=out[from+i];}else out[dst++]=code;}
 if(strict&&dst!==size)throw Error('BGI_PROGRAM_SIZE');
 return out;
}
const KANA=/[ぁ-ゖァ-ヺ]/g;
/* E577 kit.codepageOf */
const codepage=buffers=>kit.codepageOf(buffers,{max:Infinity});
// Strings live after the bytecode; every text/name operand ("push string", 0x03, offset relative to the code start)
// points into that area. Lines are listed in the order the code uses them, so a patch that reorders or resizes the
// string area still lines up with the original operand for operand.
/* every push-string operand, in code order (the guard in validation/patch-auto.test.cjs: lines follow the code, not the string area):
   where the push is in the code (from the code start) and the string's bytes */
function stringPushes(data){
 /* older BGI (キラ☆キラ, 2008): no magic, u32 header size (0x10), and the push-string operands are absolute file offsets */
 const modern=data.subarray(0,28).toString('latin1').startsWith('BurikoCompiledScriptVer1.00');
 if(!modern&&!(data.length>0x20&&data.readUInt32LE(0)>=0x10&&data.readUInt32LE(0)<=0x40&&data.readUInt32LE(0)%4===0))return null;
 const header=modern?28+data.readUInt32LE(28):data.readUInt32LE(0),base=modern?header:0,refs=[],pushedAt=[];let stringsAt=data.length;
 for(let p=header;p+8<=data.length;p+=4){if(data.readUInt32LE(p)===3){const off=data.readUInt32LE(p+4);if(off>0&&base+off<data.length&&base+off>p){stringsAt=Math.min(stringsAt,base+off);refs.push(off);pushedAt.push(p);}}}
 if(!modern&&stringsAt===data.length)return null;
 const out=[];refs.forEach((off,i)=>{const at=base+off;if(at<stringsAt)return;let end=data.indexOf(0,at);if(end<0)end=data.length;out.push({code:pushedAt[i]-header,bytes:data.subarray(at,end)});});
 return out;
}
/* a debug build keeps each line's source path (E:\BURIKOScriptSystem\…\Script\…): not text */
const sourcePath=b=>b.length>2&&/[A-Za-z]/.test(String.fromCharCode(b[0]))&&b[1]===0x3a&&b[2]===0x5c;
/* 2026-12-17 where each text line's push is in the code (from the code start), for the game's own read marks (BGI.gdb keeps one bit
   per code byte the game has run; services/save-progress.cjs readFlags). Text = a string with a non-ASCII byte, as read progress counts. */
function textPushes(data){const all=stringPushes(data);return all&&all.filter(x=>!sourcePath(x.bytes)&&x.bytes.some(c=>c>=0x80)).map(x=>x.code);}
function scriptLines(data){
 const pushes=stringPushes(data);if(!pushes)return null;
 const raw=pushes.map(x=>x.bytes);
 // Chinese patches store their text as GBK; pick the code page that decodes cleanly.
 /* a debug build keeps each line's source path (E:\BURIKOScriptSystem\…\Script\…): not text, and its Japanese folder
    names made a Japanese script look half Chinese */
 const dec=new TextDecoder(codepage(raw));return raw.map(b=>dec.decode(b)).filter(t=>!/^[A-Za-z]:\\/.test(t));
}
const isScript=data=>data.subarray(0,15).toString('latin1').startsWith('DSC FORMAT 1.00')||data.subarray(0,27).toString('latin1').startsWith('BurikoCompiled');
// overlay: scene name (lower case) -> replacement entry data, for patches that ship loose scene files.
/* Ruby in BGI text: <R よみ>漢字</R> (穢翼のユースティア). Lines keep the drawn text; the readings go to ruby[i] as
   [[漢字,よみ]] (null when a line has none), so game readings can come before dictionary ones. */
const RUBY=/<R\s+([^>]*)>([^<]*)<\/R>/g;
function splitRuby(raw){const lines=[],ruby=[];for(const t of raw){const pairs=[];for(const m of t.matchAll(RUBY))if(m[1]&&m[2])pairs.push([m[2],m[1].trim()]);lines.push(pairs.length?t.replace(RUBY,'$2'):t);ruby.push(pairs.length?pairs:null);}return {lines,ruby};}
/* The scenario archives (data0NNNN.arc) beside the game, or in its Archive folder (放課後シンデレラ keeps them there,
   next to BGI.gdb and the exe). → full paths, sorted by name */
function arcFiles(dir){const find=d=>{try{return fs.readdirSync(d).filter(f=>/^data0\d{4}\.arc$/i.test(f)).sort().map(f=>path.join(d,f));}catch{return [];}};
 const here=find(dir);if(here.length)return here;let sub=null;try{sub=fs.readdirSync(dir,{withFileTypes:true}).find(e=>e.isDirectory()&&/^archive$/i.test(e.name));}catch{}
 return sub?find(path.join(dir,sub.name)):[];}
function scan(dir,overlay){
 const scenes=[];for(const file of arcFiles(dir)){const name=path.basename(file);let entries;try{entries=readArc(file);}catch{continue;}if(!entries)continue;
  for(const entry of entries){if(!isScript(entry.data))continue;const replaced=overlay?.get(entry.name.toLowerCase());let data;try{data=dsc(replaced||entry.data);}catch{continue;}const raw=scriptLines(data);if(raw){const {lines,ruby}=splitRuby(raw);scenes.push({archive:name,name:entry.name,lines,ruby,patched:!!replaced});}}}
 return scenes;
}
/* Line up an original (Japanese) build with the running (patched) one scene by scene, for builds whose scenes differ by
   a few lines (穢翼のユースティア: the Chinese patch is based on a later build). Scenes with the same line count map 1:1;
   otherwise the ASCII operands both keep (voice ids, bgm, sprites) are matched in order and the text between two
   matched operands maps 1:1 only when both sides have the same number of lines. Lines that cannot be placed stay ''. */
// field: 'lines' (default) or 'ruby' - the same placement, applied to the original's readings.
function alignLines(running,original,field='lines'){const empty=field==='lines'?'':null;
 const byName=new Map(original.map(s=>[s.name.toLowerCase(),s])),out=[],added=[],rewritten=[];
 const anchor=t=>!!t&&/^[!-~]+$/.test(t);
 for(const scene of running){const own=byName.get(scene.name.toLowerCase()),a=scene.lines,b=own?.lines||[],v=own?.[field]||b.map(()=>empty);
  if(a.length===b.length){out.push(...v);continue;}
  /* S9 a scene the Japanese release does not have at all: every line of it is the translation's own */
  const at=out.length,own_=[],re_=[];if(!own)a.forEach((t,i)=>{if(!anchor(t))own_.push(i);});
  const res=new Array(a.length).fill(empty);
  if(b.length){const ai=[],bi=[];a.forEach((t,i)=>{if(anchor(t))ai.push(i);});b.forEach((t,i)=>{if(anchor(t))bi.push(i);});
   const n=ai.length,m=bi.length,dp=Array.from({length:n+1},()=>new Uint16Array(m+1));
   for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)dp[i][j]=a[ai[i]]===b[bi[j]]?dp[i+1][j+1]+1:Math.max(dp[i+1][j],dp[i][j+1]);
   const pairs=[[-1,-1]];for(let i=0,j=0;i<n&&j<m;){if(a[ai[i]]===b[bi[j]]){pairs.push([ai[i],bi[j]]);i++;j++;}else if(dp[i+1][j]>=dp[i][j+1])i++;else j++;}
   pairs.push([a.length,b.length]);
   for(let k=1;k<pairs.length;k++){const [pa,pb]=pairs[k-1],[na,nb]=pairs[k];if(na<a.length)res[na]=v[nb];if(na-pa===nb-pb)for(let x=1;x<na-pa;x++)res[pa+x]=v[pb+x];else gapAlign(a,b,v,pa,pb,na,nb,res,own_,re_);}}
  out.push(...res);for(const i of own_)added.push(at+i);for(const i of re_)rewritten.push(at+i);}
 /* lines the translation added (no Japanese line exists for them): the pairing census counts them apart */
 if(field==='lines')Object.defineProperties(out,{added:{value:added},rewritten:{value:rewritten}});
 return out;
}
/* S9 (2026-11-19) between two shared operands the translation can add or merge lines (穢翼のユースティア: 102385 lines,
   44 left unpaired by the first version of this). Sound effects the translation spells out (咚, 喀啷喀啷) are set aside
   first when the Japanese run has none (its first line, the speaker slot after a voice id, is a name: ���), and so are speaker-name lines the Japanese run lacks. Then: equal runs map 1:1;
   otherwise pairs on clear evidence (align-sample score >= 0.8) split the run and each piece is filled the same way;
   a piece without clear pairs takes order-keeping pairs on weaker evidence (>= 0.3). A Chinese line left over where
   every Japanese line of its piece is used is the translation's own (added); one left over beside unused Japanese lines
   stays unpaired (a rewrite or a different split). */
function gapAlign(a,b,v,pa,pb,na,nb,res,added,rewritten=[]){const n=na-pa-1,m=nb-pb-1;if(n<1)return;
 const all=[];for(let i=0;i<n;i++)if(!/^[!-~]+$/.test(a[pa+1+i]))all.push(i);if(m<1){for(const i of all)added.push(pa+1+i);return;}if(n*m>40000)return;
 let as;try{as=require('../align-sample.cjs');}catch{return;}const za=[],jb=[];for(let x=1;x<=n;x++)za.push(as.features(a[pa+x]));for(let y=1;y<=m;y++)jb.push(as.features(b[pb+y]));
 let zi=all;if(!jb.some((f,y)=>y>0&&as.soundLike(f)))zi=zi.filter(i=>!as.soundLike(za[i]));if(zi.length!==m&&!jb.some(f=>f.nameLine)){const kept=zi.filter(i=>!za[i].nameLine);for(const i of zi)if(za[i].nameLine)added.push(pa+1+i);zi=kept;}
 const put=(i,j)=>{res[pa+1+i]=v[pb+1+j];};
 const dp=(zs,js,th)=>{const p=zs.length,q=js.length,S=(x,y)=>{const t=as.score(za[zs[x]],jb[js[y]]);return t>=th?t:-Infinity;},d=Array.from({length:p+1},()=>new Float64Array(q+1));
  for(let x=p-1;x>=0;x--)for(let y=q-1;y>=0;y--)d[x][y]=Math.max(d[x+1][y],d[x][y+1],S(x,y)+d[x+1][y+1]);
  const out=[];for(let x=0,y=0;x<p&&y<q;){const t=S(x,y);if(t>-Infinity&&d[x][y]===t+d[x+1][y+1]){out.push([x,y]);x++;y++;}else if(d[x][y]===d[x+1][y])x++;else y++;}return out;};
 const fill=(zs,js)=>{if(!zs.length)return;if(!js.length){for(const i of zs)added.push(pa+1+i);return;}
  if(zs.length===js.length){zs.forEach((i,x)=>put(i,js[x]));return;}
  const h=dp(zs,js,.8);if(h.length){let x0=-1,y0=-1;for(const [x,y] of [...h,[zs.length,js.length]]){fill(zs.slice(x0+1,x),js.slice(y0+1,y));if(x<zs.length)put(zs[x],js[y]);x0=x;y0=y;}return;}
  const w=dp(zs,js,.3);for(const [x,y] of w)put(zs[x],js[y]);zs.forEach((i,x)=>{if(!w.some(p=>p[0]===x))(w.length===js.length?added:rewritten).push(pa+1+i);});};
 const js=[];for(let j=0;j<m;j++)js.push(j);fill(zi,js);}
const bridge=require('./rust-reader.cjs');
/* an archive of pictures or sound kept in a folder beside the game (a backup of the originals) does not make its scripts doubtful */
function holdsScripts(file){try{return (arcIndex(file)||[]).some(e=>isScript(kit.readAt(file,e.offset,Math.min(e.size,32))));}catch{return true;}}
function sources(dir,options){
 const arcs=arcFiles(dir), patches=require('../original-text.cjs').collect(dir,3,options?.exe);
 const loose=[...patches.files.values()].filter(f=>!path.extname(f.name));
 const extra=patches.dirs.flatMap(d=>arcFiles(d)).filter(f=>!arcs.includes(f)&&(!options?.exe||holdsScripts(f)));
 const programs=[];
 if(options?.fields){
  for(const d of new Set([dir,...arcs.map(f=>path.dirname(f))]))programs.push(...kit.files(d,{name:/^sysprg\.arc$/i}));
  // A loose replacement makes the installed handler ambiguous. Fingerprint
  // that file too, so adding or removing it cannot reuse old service flags.
  for(const key of ['scrmsg._bp','scrsnd._bp','logwnd._bp']){
   const file=patches.files.get(key);
   if(file?.path)programs.push(file.path);
  }
 }
 return {arcs,loose,extra:[...new Set(extra)],packed:patches.sources,programs};
}
/* 2026-12-17 the scripts the game really runs: each archive script, or the loose replacement of the same name a patch puts beside the
   game (sources: the extensionless files original-text collect finds, EVB-packed ones included). → {files: what they come from, for a
   cache key; scripts(): [{name, data, packed}] in archive order, packed = the archive's own when a replacement is run instead} */
function runningScripts(dir){
 const {arcs,loose}=sources(dir),byName=new Map(loose.map(f=>[f.name.toLowerCase(),f]));
 return {files:[...arcs,...loose.map(f=>f.path||f.packed)],scripts:()=>{const out=[];
  for(const file of arcs){let entries;try{entries=readArc(file);}catch{continue;}
   for(const e of entries||[]){if(!isScript(e.data))continue;let data=e.data;const own=byName.get(e.name.toLowerCase());if(own){try{const b=own.read();if(isScript(b))data=b;}catch{}}out.push({name:e.name,data,...(data!==e.data?{packed:e.data}:{})});}}
  return out;}};
}
function semanticSources(dir,root,options){
 const {arcs,loose,extra,packed,programs}=sources(dir,options);
 return [bridge.executable(root),...arcs,...loose.map(f=>f.path||f.packed),...extra,...packed,...programs];
}
function semanticScenes(dir,root,options){
 const {arcs,loose,extra,packed,programs}=sources(dir,options);
 if(extra.length || packed.length)return [];
 return readScenes(root,arcs,loose,options?.fields?programs:null);
}
function readScenes(root,arcs,loose,programs){
 const overrides=new Set(loose.map(f=>f.name.toLowerCase())), active=new Map();
 for(const arc of arcs){
  for(const entry of readArc(arc)||[]){
   if(!isScript(entry.data))continue;
   const key=entry.name.toLowerCase();
   if(overrides.has(key)||active.has(key))return [];
   active.set(key,{name:entry.name,read:()=>dsc(entry.data)});
  }
 }
 if(!programs)return bridge.framed(root,'bgi',active.values());
 const flags=require('./bgi-services.cjs').verifiedPrograms(programs,readArc,dsc);
 const header=Buffer.from([0x42,0x47,0x49,0x46,flags]); // BGIF and the proven service bits
 return bridge.framed(root,'bgi-fields',Array.from(active.values(),s=>({
  name:s.name,read:()=>Buffer.concat([header,s.read()])
 })));
}
module.exports={semanticSources,semanticScenes,readScenes,runningScripts,arcIndex,readArc,arcFiles,dsc,scriptLines,textPushes,scan,codepage,isScript,alignLines,splitRuby};
