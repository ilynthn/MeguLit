// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 which local translation model this computer can run, and how: on the graphics card, partly on it, or on the CPU,
   with which context window. Owner: 「也要看用户电脑内存啊 然后剩余内存多少和显存剩余多少推荐」, so what decides is what is
   free now (video memory and memory), not only what is installed.

   detect()      what the computer has and has free (read-only, no window, no administrator rights; cached 10 minutes)
   recommend()   every downloadable model (core/model-store.cjs) placed by the formula below, the best one first, with reasons in
                 plain words in three languages; anything that could not be read is said to be unreadable, never guessed
   serverArgs()  the -c and -ngl for llama-server (core/local-llm.cjs), from what is free right before it starts

   A model in a window needs: weights (the GGUF file) + KV cache (2 × layers × KV heads × head size × window × 2 bytes, the
   shape read from the GGUF header) + a compute buffer. It goes on the card when that fits the free video memory less a margin for
   the game; partly on the card (n layers, the rest in memory) when at least a quarter of the layers fit and the rest fits the free
   memory; on the CPU when weights and cache fit the free memory. Every constant marked GUESS is to be measured.

   Nothing here leaves this computer: the results are not part of diagnostics and are not uploaded. */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');

const MB=1024*1024;
/* GUESS (to be measured): llama-server's compute buffer; what a running game may still add (it already counts in "used" while
   it runs), and what one started later takes; what Windows and other programs need of the memory */
const COMPUTE_MB=600,GAME_RUNNING_MB=512,GAME_LATER_MB=1536,RAM_RESERVE_MB=3072,RAM_RESERVE_SMALL_MB=2048,COMMIT_RESERVE_MB=1024,UNKNOWN_FREE_MARGIN_MB=2048;
const WINDOWS=[16384,8192,4096],SPLIT_WINDOWS=[8192,4096],MIN_SPLIT=0.25,CACHE_MS=10*60*1000;
/* translation needs no more than 8k (40 previous lines and the game profile come to about 4k): a larger window would take video
   memory from the game for nothing (游戏优先). 16k only when chosen by hand, or for filling in a profile. */
const TRANSLATE_WINDOWS=[8192,4096];
/* 2026-12-12 the models, their shapes and their order come from the catalog (core/local-model-catalog.json, its owner): the shapes
   the KV cache follows are the base models' (Qwen2.5, Qwen3, Qwen1.5), used only until the downloaded file's own header is read
   (ggufShape). class: the quality step compared first (a larger model when it fits); rank: the order within a step, the GalTransl
   models first for Galgame lines (Sakura v1.0 is tuned on light novels). Qwen3 is a general model and the only one that follows
   instructions, so it alone can fill in a game profile (purpose 'memory'). */
const CATALOG=require('./local-model-catalog.cjs').MODELS;
const SHAPES=Object.fromEntries(CATALOG.map(m=>[m.id,m.shape]));
const NAMES=Object.fromEntries(CATALOG.map(m=>[m.id,m.name+' '+m.quant]));
const SIZE=Object.fromEntries(CATALOG.map(m=>[m.id,m.class]));
const byRank=CATALOG.slice().sort((x,y)=>y.rank-x.rank).map(m=>m.id);
const ORDER={translate:byRank,memory:[...byRank.filter(id=>CATALOG.find(m=>m.id===id).template==='chat'),...byRank.filter(id=>CATALOG.find(m=>m.id===id).template!=='chat')]};
const TRANSLATE_ONLY=new Set(CATALOG.filter(m=>m.template!=='chat').map(m=>m.id));

/* ---------- detection ---------- */

function run(file,args,{timeout=8000,exec}={}){
 if(exec)return Promise.resolve().then(()=>exec(file,args,{timeout}));
 return new Promise(resolve=>require('node:child_process').execFile(file,args,{windowsHide:true,timeout,maxBuffer:4*MB},(error,stdout)=>resolve(error?null:String(stdout||''))));
}
/* DXGI adapters, dedicated memory in use per adapter (performance counter by its English name) and the commit charge, from
   core/hardware-probe.cs compiled by PowerShell (about 1 s) */
async function probe(options){
 const {runProbe,compilingLine,readyLine}=require('./powershell-probe.cjs');
 // Pass the literal source path separately. PowerShell need not parse the entire C# file
 // as interactive input, and a compile error stops before announcing query readiness.
 const env={...process.env,MEGULIT_PROBE_SOURCE:path.join(__dirname,'hardware-probe.cs')};
 const script=["$ErrorActionPreference='Stop'","$ProgressPreference='SilentlyContinue'",compilingLine,
  'Add-Type -LiteralPath $env:MEGULIT_PROBE_SOURCE',readyLine,'[Console]::Out.Write([MeguLitHardwareProbe]::Read())'].join(';');
 const out=await runProbe(['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-Command','-'],{timeout:15000,env,input:script+'\n',...options});
 const json=out&&out.slice(out.indexOf('{"'));try{return json?JSON.parse(json):null;}catch{return null;}
}
/* the display adapters' class key: the 64-bit memory size and the driver's name (Win32_VideoController.AdapterRAM is 32-bit and
   wrong above 4 GB) */
const DISPLAY_CLASS='HKLM\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}';
async function registry(options){
 /* two value searches: a full listing of the class key is slow (seconds) and large */
 const [names,sizes]=await Promise.all(['DriverDesc','HardwareInformation.qwMemorySize'].map(v=>run('reg.exe',['query',DISPLAY_CLASS,'/s','/v',v],{timeout:5000,...options})));
 if(!names&&!sizes)return null;const out=(names||'')+'\n'+(sizes||'');
 const cards=[];let card=null;
 for(const line of out.split(/\r?\n/)){
  /* the same subkey appears in both searches */
  if(/^HKEY_/i.test(line)){const key=line.trim();card=null;if(/\\\d{4}$/.test(key)){card=cards.find(c=>c.key===key);if(!card){card={key};cards.push(card);}}continue;}
  if(!card)continue;const m=line.match(/^\s+(\S[^\t]*?)\s+(REG_\w+)\s+(.*)$/);if(!m)continue;
  if(m[1]==='DriverDesc')card.name=m[3].trim();else if(m[1]==='ProviderName')card.provider=m[3].trim();
  else if(m[1]==='HardwareInformation.qwMemorySize'&&/^0x[0-9a-f]+$/i.test(m[3].trim()))card.vramMB=Math.round(Number(BigInt(m[3].trim())/BigInt(MB)));
  else if(m[1]==='MatchingDeviceId')card.device=m[3].trim();
 }
 return cards.filter(c=>c.name&&c.vramMB>0);
}
async function nvidiaSmi(options){
 const out=await run('nvidia-smi',['--query-gpu=name,memory.total,memory.free','--format=csv,noheader,nounits'],{timeout:3000,...options});if(!out)return null;
 const rows=out.split(/\r?\n/).map(l=>l.split(',').map(s=>s.trim())).filter(r=>r.length>=3&&Number(r[1])>0).map(([name,total,free])=>({name,totalMB:Number(total),freeMB:Number.isFinite(Number(free))?Number(free):null}));
 return rows.length?rows:null;
}
const vendorOf=(id,name='')=>id===0x10de||/nvidia|geforce|rtx|gtx|quadro/i.test(name)?'nvidia':id===0x1002||/\bamd\b|radeon/i.test(name)?'amd':id===0x8086||/intel/i.test(name)?'intel':'other';
/* an iGPU: Intel, or an AMD part without RX / Radeon Pro in its name, with under 2 GB of its own memory (Intel Arc has more) */
const integratedOf=(vendor,name,vramMB)=>(vendor==='intel'||(vendor==='amd'&&!/\bRX\b|Radeon Pro/i.test(name)))&&vramMB<2048;
/* virtual display drivers (remote desktop, streaming) show up as more adapters with a GPU's name and memory */
const VIRTUAL=/virtual|parsec|gameviewer|remote|basic render|basic display|idd|spacedesk|sunshine|citrix|vmware|virtualbox|hyper-v/i;

async function readGpus(options){
 const sources={};let gpus=[];
 const [p,reg]=await Promise.all([probe(options),registry(options)]);sources.probe=!!p?.adapters;sources.registry=!!reg?.length;
 const regNames=(reg||[]).filter(c=>!VIRTUAL.test(c.name));
 if(p?.adapters?.length){
  const counted=p.usedMB&&typeof p.usedMB==='object';
  for(const a of p.adapters){
   if(a.software||a.vendorId===0x1414||!(a.dedicatedMB>0))continue;
   const used=counted?(Number.isFinite(p.usedMB[a.luid])?p.usedMB[a.luid]:null):null;
   gpus.push({name:String(a.name||''),vendor:vendorOf(a.vendorId,a.name),vramMB:a.dedicatedMB,usedMB:used,freeVramMB:used===null?null:Math.max(0,a.dedicatedMB-used),luid:a.luid});
  }
  /* the same card listed again for a virtual display: one entry per name and size, the one with memory in use kept */
  const seen=new Map();for(const g of gpus){const k=g.name+'|'+g.vramMB,o=seen.get(k);if(!o||(g.usedMB||0)>(o.usedMB||0))seen.set(k,g);}gpus=[...seen.values()];
  /* the adapter names DXGI reports can be a virtual driver's; the registry has each physical card's driver name */
  for(const g of gpus){const r=regNames.filter(c=>vendorOf(0,c.name)===g.vendor&&Math.abs(c.vramMB-g.vramMB)<=Math.max(256,g.vramMB*0.05));if(r.length===1)g.name=r[0].name;}
  sources.counter=counted;
 }else if(regNames.length){
  gpus=regNames.map(c=>({name:c.name,vendor:vendorOf(0,c.name),vramMB:c.vramMB,usedMB:null,freeVramMB:null}));
 }
 /* NVIDIA's own tool, when present, for the free memory (the lower of the two is kept) and the name */
 if(gpus.some(g=>g.vendor==='nvidia')){
  const smi=await nvidiaSmi(options);sources.nvidiaSmi=!!smi;
  for(const row of smi||[]){
   const g=gpus.find(x=>x.vendor==='nvidia'&&Math.abs(x.vramMB-row.totalMB)<=Math.max(256,row.totalMB*0.05)&&!x.smi);if(!g)continue;
   g.smi=true;g.name=row.name;if(row.freeMB!==null)g.freeVramMB=g.freeVramMB===null?row.freeMB:Math.min(g.freeVramMB,row.freeMB);
  }
 }
 for(const g of gpus){g.integrated=integratedOf(g.vendor,g.name,g.vramMB);delete g.smi;}
 return {gpus,commitFreeMB:Number.isFinite(p?.commitFreeMB)?p.commitFreeMB:null,sources};
}

let cached=null;
/* root: MeguLit's folder (the models folder's drive is the one that must hold a download) */
async function detect({fresh=false,root=process.env.MEGULIT_ROOT||'',now=Date.now(),exec,memory=os,statfs=fs.statfsSync,backend}={}){
 if(!fresh&&cached&&now-cached.at<CACHE_MS&&cached.root===root&&!exec)return cached.value;
 const {gpus,commitFreeMB,sources}=await readGpus({exec});
 let freeDiskMB=null;try{const dir=root?path.join(root,'models'):os.homedir();let at=dir;while(!fs.existsSync(at)&&path.dirname(at)!==at)at=path.dirname(at);const s=statfs(at);freeDiskMB=Math.floor(Number(s.bavail)*Number(s.bsize)/MB);}catch{}
 const cpus=memory.cpus?.()||[];
 const value={gpus,ramMB:Math.round(memory.totalmem()/MB),freeRamMB:Math.round(memory.freemem()/MB),commitFreeMB,freeDiskMB,
  cpu:{name:String(cpus[0]?.model||'').trim(),threads:cpus.length},backend:backend===undefined?runtimeBackend(root):backend,sources,at:now};
 if(!exec)cached={at:now,root,value};
 return value;
}
/* which llama.cpp build core/local-llm.cjs downloads (its pinned file name says), when it is installed */
function runtimeBackend(root){
 try{const {RUNTIME}=require('./local-llm.cjs');const dir=path.join(root,'runtime','llama');if(!root||!fs.existsSync(dir))return null;
  return /cuda/i.test(RUNTIME.file)?'cuda':/vulkan/i.test(RUNTIME.file)?'vulkan':'cpu';}catch{return null;}
}

/* ---------- GGUF header ---------- */

/* the model's shape from its GGUF header (version 2 and 3): layers, KV heads, head size, training window. Reads only up to the
   keys it needs (they come before the tokenizer's lists); null when the file is not a GGUF it can read. */
function ggufShape(file){
 let fd;try{fd=fs.openSync(file,'r');}catch{return null;}
 try{
  const CHUNK=1<<20,LIMIT=256*MB;let base=0,buf=Buffer.alloc(0),pos=0;
  const need=n=>{if(pos+n<=base+buf.length)return;if(pos+n>LIMIT)throw Error('GGUF_TOO_FAR');const fresh=Buffer.alloc(Math.max(CHUNK,n));const got=fs.readSync(fd,fresh,0,fresh.length,pos);if(got<n)throw Error('GGUF_SHORT');buf=fresh.subarray(0,got);base=pos;};
  const u32=()=>{need(4);const v=buf.readUInt32LE(pos-base);pos+=4;return v;};
  const u64=()=>{need(8);const v=buf.readBigUInt64LE(pos-base);pos+=8;if(v>BigInt(Number.MAX_SAFE_INTEGER))throw Error('GGUF_BIG');return Number(v);};
  const str=()=>{const n=u64();if(n>1<<20)throw Error('GGUF_STRING');need(n);const v=buf.toString('utf8',pos-base,pos-base+n);pos+=n;return v;};
  const SIZES={0:1,1:1,2:2,3:2,4:4,5:4,6:4,7:1,10:8,11:8,12:8};
  const scalar=t=>{need(SIZES[t]);const o=pos-base;pos+=SIZES[t];switch(t){case 0:return buf.readUInt8(o);case 1:return buf.readInt8(o);case 2:return buf.readUInt16LE(o);case 3:return buf.readInt16LE(o);case 4:return buf.readUInt32LE(o);case 5:return buf.readInt32LE(o);case 6:return buf.readFloatLE(o);case 7:return buf.readUInt8(o)!==0;case 10:return Number(buf.readBigUInt64LE(o));case 11:return Number(buf.readBigInt64LE(o));case 12:return buf.readDoubleLE(o);}};
  const value=(t,keep)=>{
   if(t===8)return str();
   if(t===9){const it=u32(),n=u64();
    if(!keep){if(it===8){for(let i=0;i<n;i++){const len=u64();if(len>1<<20)throw Error('GGUF_STRING');pos+=len;}return null;}if(!SIZES[it])throw Error('GGUF_TYPE');pos+=n*SIZES[it];return null;}
    const out=[];for(let i=0;i<n&&i<4096;i++)out.push(value(it,true));if(n>4096)throw Error('GGUF_ARRAY');return out;}
   if(!SIZES[t])throw Error('GGUF_TYPE');return scalar(t);
  };
  need(4);if(buf.toString('latin1',0,4)!=='GGUF')return null;pos=4;
  const version=u32();if(version<2)return null;u64();const count=u64();
  const meta={};let arch='';
  const wanted=k=>k==='general.architecture'||(arch&&k.startsWith(arch+'.')&&/\.(block_count|context_length|embedding_length|attention\.head_count|attention\.head_count_kv|attention\.key_length)$/.test(k));
  for(let i=0;i<count;i++){
   const key=str(),type=u32(),keep=wanted(key);const v=value(type,keep);if(keep)meta[key]=v;if(key==='general.architecture')arch=String(v);
   if(arch&&[`${arch}.block_count`,`${arch}.attention.head_count_kv`,`${arch}.embedding_length`,`${arch}.attention.head_count`].every(k=>k in meta)&&(`${arch}.context_length` in meta)&&(`${arch}.attention.key_length` in meta||/^tokenizer\./.test(key)))break;
  }
  const n=v=>Array.isArray(v)?Math.max(...v.map(Number).filter(Number.isFinite)):Number(v);
  const layers=n(meta[arch+'.block_count']),heads=n(meta[arch+'.attention.head_count']),kv=n(meta[arch+'.attention.head_count_kv'])||heads;
  const headDim=n(meta[arch+'.attention.key_length'])||(n(meta[arch+'.embedding_length'])/heads);
  if(!(layers>0&&kv>0&&headDim>0))return null;
  return {arch,layers,kvHeads:kv,headDim:Math.round(headDim),trainCtx:n(meta[arch+'.context_length'])||0};
 }catch{return null;}finally{try{fs.closeSync(fd);}catch{}}
}

/* ---------- placement ---------- */

const kvMB=(shape,ctx)=>2*shape.layers*shape.kvHeads*shape.headDim*ctx*2/MB;
/* what one model needs at its best placement within the given free video memory and memory (both MB, after the margins). commit: what
   Windows can still promise to programs; what is put on the card counts against it as well (#2832: 'fits the card', then every start
   failed to load the model, with the page file used up) */
function place(shape,weightsMB,{vram,ram,commit=Infinity,windows=WINDOWS}){
 const fit=w=>w.filter(c=>!shape.trainCtx||c<=shape.trainCtx);
 for(const ctx of fit(windows)){const need=weightsMB+kvMB(shape,ctx)+COMPUTE_MB;if(need<=vram&&need<=commit)return {fits:'gpu',ctx,ngl:99,layersOnGpu:shape.layers,needMB:Math.ceil(need)};}
 const perLayer=weightsMB/shape.layers;
 for(const ctx of fit(windows.filter(w=>SPLIT_WINDOWS.includes(w)).length?windows.filter(w=>SPLIT_WINDOWS.includes(w)):windows)){
  /* llama.cpp keeps each layer's KV cache with the layer: the layers left on the CPU keep theirs in memory */
  const kvLayer=kvMB(shape,ctx)/shape.layers,n=Math.min(shape.layers-1,Math.floor((vram-COMPUTE_MB)/(perLayer+kvLayer))),rest=(shape.layers-n)*(perLayer+kvLayer);
  if(n>=Math.ceil(shape.layers*MIN_SPLIT)&&rest<=ram&&weightsMB+kvMB(shape,ctx)+COMPUTE_MB<=commit)return {fits:'partial',ctx,ngl:n,layersOnGpu:n,needMB:Math.ceil(n*(perLayer+kvLayer)+COMPUTE_MB),ramMB:Math.ceil(rest)};
 }
 for(const ctx of fit(windows.filter(w=>SPLIT_WINDOWS.includes(w)).length?windows.filter(w=>SPLIT_WINDOWS.includes(w)):windows)){
  const need=weightsMB+kvMB(shape,ctx)+COMPUTE_MB;if(need<=ram)return {fits:'cpu',ctx,ngl:0,layersOnGpu:0,needMB:0,ramMB:Math.ceil(need)};
 }
 return {fits:'no',ctx:0,ngl:0,layersOnGpu:0,needMB:Math.ceil(weightsMB+kvMB(shape,4096)+COMPUTE_MB)};
}
/* the card a model would run on: the dedicated one with the most memory */
const mainGpu=profile=>(profile?.gpus||[]).filter(g=>!g.integrated).sort((a,b)=>b.vramMB-a.vramMB)[0]||null;
/* free video memory and memory a model may use: what is free now, plus what MeguLit's own llama-server holds (freed when it
   restarts), less room for the game (GUESS); free video memory that could not be read is taken as the total less 2 GB */
function available(profile,{gameRunning=false,ownServerMB=0}={}){
 const gpu=mainGpu(profile);
 const free=gpu?(gpu.freeVramMB??Math.max(0,gpu.vramMB-UNKNOWN_FREE_MARGIN_MB)):0;
 const vram=gpu?Math.max(0,free+(Number(ownServerMB)||0)-(gameRunning?GAME_RUNNING_MB:GAME_LATER_MB)):0;
 const reserve=(profile?.ramMB||0)<16384?RAM_RESERVE_SMALL_MB:RAM_RESERVE_MB;
 let ram=Math.max(0,(profile?.freeRamMB||0)-reserve);
 /* with the page file nearly used up, memory that looks free cannot all be committed */
 if(Number.isFinite(profile?.commitFreeMB))ram=Math.min(ram,Math.max(0,profile.commitFreeMB-reserve));
 const commit=Number.isFinite(profile?.commitFreeMB)?Math.max(0,profile.commitFreeMB+(Number(ownServerMB)||0)-COMMIT_RESERVE_MB):Infinity;
 return {gpu,vram,ram,commit,freeKnown:!!gpu&&gpu.freeVramMB!==null&&gpu.freeVramMB!==undefined};
}
/* the tier is named after card sizes but follows the video memory available now (an 8 GB card with a game open can be '4g') */
function tierOf(gpu,{vram,ram}){
 if(!gpu||vram<3072)return ram>=6144?'cpu':'none';
 return vram<5120?'4g':vram<8192?'6g':vram<12288?'8g':vram<16384?'12g':'16g';
}
const RANK={gpu:0,partial:1,cpu:2,no:3};

/* ---------- words ---------- */

const gb=(mb,locale)=>mb===null||mb===undefined||!Number.isFinite(mb)?({zh:'读不到',en:'unreadable',ja:'読み取れません'})[locale]:(mb/1024).toFixed(mb<10240?1:0)+' GB';
const k=ctx=>Math.round(ctx/1024)+'k';
function hardwareText(profile,a){
 const g=a.gpu,ram=profile?.ramMB,free=profile?.freeRamMB;
 const out={};
 for(const l of ['zh','en','ja']){
  const card=g?({zh:`显卡 ${g.name}，显存 ${gb(g.vramMB,l)}，现在剩 ${gb(g.freeVramMB,l)}`,en:`Graphics card ${g.name}: ${gb(g.vramMB,l)} of video memory, ${gb(g.freeVramMB,l)} free now`,ja:`グラフィックカード ${g.name}：ビデオメモリ ${gb(g.vramMB,l)}、いまの空き ${gb(g.freeVramMB,l)}`})[l]
   :({zh:'没有找到独立显卡',en:'No dedicated graphics card found',ja:'専用のグラフィックカードが見つかりません'})[l];
  const memory=({zh:`内存 ${gb(ram,l)}，剩 ${gb(free,l)}`,en:`memory ${gb(ram,l)}, ${gb(free,l)} free`,ja:`メモリ ${gb(ram,l)}、空き ${gb(free,l)}`})[l];
  const unknown=g&&!a.freeKnown?({zh:'（读不到剩余显存，按总量少 2 GB 估算）',en:' (free video memory unreadable; taken as the total less 2 GB)',ja:'（空きビデオメモリが読み取れないため、総量から 2 GB 引いて見積もり）'})[l]:'';
  out[l]=l==='zh'?`${card}${unknown}；${memory}。`:l==='ja'?`${card}${unknown}。${memory}。`:`${card}${unknown}; ${memory}.`;
 }
 return out;
}
function placementText(c,{purpose,disk}={}){
 const out={};
 for(const l of ['zh','en','ja']){
  let s;
  if(c.fits==='gpu')s=({zh:`全部放在显卡上，窗口 ${k(c.ctx)}，翻译快`,en:`entirely on the graphics card, ${k(c.ctx)} window, fast`,ja:`すべてグラフィックカードに載せ、窓 ${k(c.ctx)}、高速`})[l];
  else if(c.fits==='partial')s=({zh:`显卡放 ${c.layersOnGpu}/${c.layers} 层，其余放内存，窗口 ${k(c.ctx)}，每句慢一些`,en:`${c.layersOnGpu} of ${c.layers} layers on the graphics card, the rest in memory, ${k(c.ctx)} window, slower per line`,ja:`${c.layers} 層のうち ${c.layersOnGpu} 層をグラフィックカードに、残りをメモリに。窓 ${k(c.ctx)}、1 文ごとに少し遅い`})[l];
  else if(c.fits==='cpu')s=({zh:`只用 CPU，窗口 ${k(c.ctx)}，每句大约要几秒到十几秒（推测）`,en:`CPU only, ${k(c.ctx)} window, roughly a few to over ten seconds per line (estimate)`,ja:`CPU のみ、窓 ${k(c.ctx)}、1 文に数秒〜十数秒ほど（推定）`})[l];
  else if(disk)s=({zh:`硬盘剩 ${gb(disk.free,l)}，放不下这个模型（${gb(disk.need,l)}）`,en:`only ${gb(disk.free,l)} free on the disk, not enough for this model (${gb(disk.need,l)})`,ja:`ディスクの空きが ${gb(disk.free,l)} で、このモデル（${gb(disk.need,l)}）が入りません`})[l];
  else s=({zh:'显存和内存现在都放不下',en:'does not fit the free video memory or memory now',ja:'いまの空きビデオメモリにもメモリにも入りません'})[l];
  if(purpose==='memory'&&TRANSLATE_ONLY.has(c.id))s+=({zh:'；只会翻译，不能用来完善游戏档案',en:'; translates only, cannot fill in a game profile',ja:'。翻訳専用で、ゲームプロファイルの補完には使えません'})[l];
  if(c.speed?.measured&&c.speed.msPerLine)s+=({zh:`；实测每句约 ${(c.speed.msPerLine/1000).toFixed(1)} 秒`,en:`; measured about ${(c.speed.msPerLine/1000).toFixed(1)} s per line`,ja:`。実測で 1 文約 ${(c.speed.msPerLine/1000).toFixed(1)} 秒`})[l];
  out[l]=s;
 }
 return out;
}

/* ---------- recommendation ---------- */

/* the three words the picker shows for a model: 能跑 (all on the card), 勉强 (at least half of it on the card, or a small model on
   the CPU, or a small model partly on it: slower per line) or 不够 (a larger model less than half on the card: a line takes too long
   to read along) */
function fitTier(c,size=2){return c.fits==='gpu'?'ok':(c.fits==='partial'&&(c.layersOnGpu*2>=c.layers||size<=1))||(c.fits==='cpu'&&size<=1)?'tight':'no';}
/* the same for a model a runtime lists with only its file size (Ollama /api/tags): its window and buffer taken as 1 GB (GUESS) */
function fitBySize(sizeMB,a){
 if(!(sizeMB>0)||!a)return null;
 if(sizeMB+1024<=a.vram)return 'ok';
 return a.vram-COMPUTE_MB>=sizeMB*0.5&&sizeMB<=a.vram+a.ram?'tight':'no';
}
/* what the picker shows of a catalog model */
function meta(id){const m=CATALOG.find(x=>x.id===id);if(!m)return {};
 return {model:m.name,version:m.version,params:m.params,quant:m.quant,use:m.use,template:m.template,license:m.license,repo:m.repo,vramGB:m.vramGB,sizeGB:m.sizeGB};}
/* one line on top of the picker: the card and what it can run, or that a hosted API is the better way */
function headline(a,best,cloud){
 const out={},g=a.gpu;
 for(const l of ['zh','en','ja']){
  const card=g?({zh:`你的显卡 ${g.name} 有 ${gb(g.vramMB,l)} 显存`,en:`Your ${g.name} has ${gb(g.vramMB,l)} of video memory`,ja:`お使いの ${g.name} のビデオメモリは ${gb(g.vramMB,l)}`})[l]
   :({zh:'没有找到独立显卡',en:'No dedicated graphics card found',ja:'専用のグラフィックカードが見つかりません'})[l];
  const sep=({zh:'，',en:': ',ja:'。'})[l];
  if(best&&best.tier==='ok')out[l]=card+sep+({zh:`推荐 ${best.name}`,en:`${best.name} is recommended`,ja:`おすすめは ${best.name}`})[l];
  else if(best)out[l]=card+sep+({zh:`放不下整个模型，${best.name} 能跑但每句较慢；想要即时翻译建议用云翻译`,en:`not enough for a whole model: ${best.name} runs, slower per line; for instant translation use a cloud API`,ja:`モデル全体は載りません。${best.name} は動きますが 1 文ごとに遅めです。すぐに訳したいならクラウド翻訳をおすすめします`})[l];
  else out[l]=card+sep+({zh:'显存不够跑本地模型，建议用云翻译（上面的 API）',en:'not enough video memory for a local model; use a cloud API (above) instead',ja:'ローカルモデルにはビデオメモリが足りません。クラウド翻訳（上の API）をおすすめします'})[l];
 }
 return out;
}

/* installed: ids of the downloaded models; shapes: {id: ggufShape} read from those files; sizesMB: {id: file size}; speeds: {id:
   {msPerLine}} measured on this computer (core/local-llm.cjs, later); gameRunning: a game is open now (its memory already counts
   as used); ownServerMB: what MeguLit's llama-server holds now */
function recommend(profile,{installed=[],purpose='translate',gameRunning=false,ownServerMB=0,shapes={},sizesMB={},speeds={},models}={}){
 const list=models||require('./model-store.cjs').MODELS;
 const a=available(profile,{gameRunning,ownServerMB}),have=new Set(installed),order=ORDER[purpose]||ORDER.translate;
 const choices=list.filter(m=>SHAPES[m.id]||shapes[m.id]).map(m=>{
  const shape=shapes[m.id]||SHAPES[m.id],weights=sizesMB[m.id]||Math.round(m.size*1024);
  const p=place(shape,weights,{...a,windows:purpose==='memory'?WINDOWS:TRANSLATE_WINDOWS}),c={id:m.id,name:NAMES[m.id]||m.id,installed:have.has(m.id),...p,layers:shape.layers,sizeMB:weights,shapeFrom:shapes[m.id]?'file':'guess',
   speed:speeds[m.id]?.msPerLine?{msPerLine:speeds[m.id].msPerLine,measured:true}:{msPerLine:null,measured:false}};
  let disk=null;if(!c.installed&&Number.isFinite(profile?.freeDiskMB)&&profile.freeDiskMB<weights+1024){disk={free:profile.freeDiskMB,need:weights+1024};c.fits='no';c.ctx=0;c.ngl=0;c.layersOnGpu=0;c.blocked='disk';}
  if(purpose==='memory'&&TRANSLATE_ONLY.has(m.id))c.unsuitable=true;
  c.reason=placementText(c,{purpose,disk});c.tier=fitTier(c,SIZE[m.id]);Object.assign(c,meta(m.id));return c;
 });
 const sorted=choices.sort((x,y)=>(x.unsuitable===true)-(y.unsuitable===true)||RANK[x.fits]-RANK[y.fits]
  /* on the card: the larger model, then the larger window; partly on it: the least left to the CPU (that part sets the speed); on
     the CPU: the smaller one */
  ||(x.fits==='gpu'?SIZE[y.id]-SIZE[x.id]||y.ctx-x.ctx:x.fits==='partial'?x.ramMB-y.ramMB:x.fits==='cpu'?SIZE[x.id]-SIZE[y.id]:0)
  ||(y.installed-x.installed)||order.indexOf(x.id)-order.indexOf(y.id));
 const best=sorted.find(c=>c.fits!=='no'&&!c.unsuitable)||null;
 /* no card and too little memory for a quick CPU run: a hosted API is the better way */
 const cloud=!best||(best.fits==='cpu'&&a.ram<6144);
 const summary={},hw=hardwareText(profile,a);
 for(const l of ['zh','en','ja']){
  const pick=best?({zh:`推荐 ${best.name}：${best.reason.zh}。`,en:`Recommended: ${best.name}, ${best.reason.en}.`,ja:`おすすめは ${best.name}：${best.reason.ja}。`})[l]
   :purpose==='memory'?({zh:'现在的显存和内存放不下能完善游戏档案的模型（Qwen3 8B）。',en:'The model that can fill in a game profile (Qwen3 8B) does not fit the free video memory and memory now.',ja:'ゲームプロファイルを補完できるモデル（Qwen3 8B）が、いまの空きビデオメモリとメモリに入りません。'})[l]
   :({zh:'现在的显存和内存放不下任何一个本地模型。',en:'No local model fits the free video memory and memory now.',ja:'いまの空きビデオメモリとメモリにはどのローカルモデルも入りません。'})[l];
  const alt=best&&sorted.find(c=>c!==best&&c.fits!=='no'&&!c.unsuitable&&SIZE[c.id]>SIZE[best.id]);
  const better=alt?({zh:`想要质量更高可以选 ${alt.name}：${alt.reason.zh}。`,en:`For higher quality: ${alt.name}, ${alt.reason.en}.`,ja:`品質を上げるなら ${alt.name}：${alt.reason.ja}。`})[l]:'';
  const api=cloud?({zh:'想要即时翻译，建议用云端 API。',en:'For instant translation, a hosted API is recommended.',ja:'すぐに訳したいなら、クラウドの API をおすすめします。'})[l]:'';
  summary[l]=[hw[l],pick,better,api].filter(Boolean).join(l==='en'?' ':'');
 }
 return {tier:tierOf(a.gpu,a),gpu:a.gpu,available:{vramMB:a.vram,ramMB:a.ram,freeVramKnown:a.freeKnown},best:best?.id||null,choices:sorted,cloud,reason:summary,headline:headline(a,best,cloud),purpose};
}

/* ---------- llama-server ---------- */

/* -c and -ngl for one model, from what is free right now (read again, not the cached profile): a manual window (settings) is
   tried first; nothing is forced onto a card that cannot hold it */
async function serverArgs(modelId,{file,sizeMB,manualCtx,ownServerMB=0,gameRunning=false,detectNow=()=>detect({fresh:true}),models}={}){
 const m=(models||require('./model-store.cjs').MODELS).find(x=>x.id===modelId);
 const shape=(file&&ggufShape(file))||SHAPES[modelId];if(!shape)return null;/* a model it knows nothing of: the caller keeps its own defaults */
 let weights=sizeMB||(m?Math.round(m.size*1024):0);if(file&&!sizeMB)try{weights=Math.round(fs.statSync(file).size/MB);}catch{}
 const profile=await detectNow(),a=available(profile,{gameRunning,ownServerMB});
 const manualWindow=[4096,8192,16384].includes(Number(manualCtx)),windows=manualWindow?[Number(manualCtx)]:TRANSLATE_WINDOWS;
 let p=place(shape,weights,{...a,windows}),manual=windows.length===1;
 /* a manual window that would push the model further off the card (onto the CPU, say) than the automatic choice gives way to it */
 if(manual){const auto=place(shape,weights,{...a,windows:TRANSLATE_WINDOWS});if(RANK[auto.fits]<RANK[p.fits]){p=auto;manual=false;}}
 /* commitShort: not even the CPU's cache and buffer can be promised (the weights are read from the file there): no start can work.
    cardShort: the card alone would have had the room */
 if(p.fits==='no'){const cache=kvMB(shape,4096)+COMPUTE_MB;return {ctx:4096,ngl:0,fits:'no',layers:shape.layers,available:a,commitShort:cache>a.commit,cardShort:weights+cache>a.commit};}
 return {ctx:p.ctx,ngl:p.fits==='gpu'?99:p.ngl,fits:p.fits,layers:shape.layers,layersOnGpu:p.layersOnGpu,manual,available:a};
}

/* the video memory MeguLit's own llama-server holds now (freed when it restarts with another model): weights and cache of the
   layers it put on the card, and the compute buffer. ngl 0 (it fell back to the CPU): nothing. */
function serverHoldsMB({shape,sizeMB,ctx=4096,ngl=99}){
 if(!shape||!(sizeMB>0)||!(ngl>0))return 0;const n=Math.min(shape.layers,ngl);
 return Math.round(n*(sizeMB/shape.layers+kvMB(shape,ctx)/shape.layers)+COMPUTE_MB);
}
module.exports={fitTier,fitBySize,serverHoldsMB,detect,recommend,serverArgs,ggufShape,place,available,kvMB,SHAPES,NAMES,WINDOWS,TRANSLATE_WINDOWS,COMPUTE_MB,GAME_RUNNING_MB,GAME_LATER_MB,RAM_RESERVE_MB,RAM_RESERVE_SMALL_MB,UNKNOWN_FREE_MARGIN_MB,
 _private:{readGpus,registry,nvidiaSmi,probe,integratedOf,vendorOf,tierOf}};
