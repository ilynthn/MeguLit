// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
process.env.MEGULIT_RELAY_BASE??='off';/* the service started below never reaches the real relay */
/* 2026-11-29 the local model advisor (core/hardware-advisor.cjs): what this computer has free decides which model, where (card,
   partly card, CPU) and with which window. Owner: 「也要看用户电脑内存啊 然后剩余内存多少和显存剩余多少推荐」.
   The probe, reg.exe and nvidia-smi are replaced by fixtures; nothing is run on this computer. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const tmp=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-advisor-'));
test.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
const advisor=require('../core/hardware-advisor.cjs');
const GB=1024;

/* command outputs by program; null = the program failed or is missing */
function machine({probe=null,reg=null,smi=null}={}){
 const calls=[];
 const exec=(file,args)=>{calls.push(file);
  if(/powershell/i.test(file))return probe===null?null:JSON.stringify(probe);
  if(/reg\.exe/i.test(file)){if(reg===null)return null;const v=args.at(-1);return reg.filter(r=>r[v]!==undefined).map(r=>`\r\nHKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\${r.key}\r\n    ${v}    ${v==='DriverDesc'?'REG_SZ':'REG_QWORD'}    ${r[v]}\r\n`).join('')+'\r\nEnd of search\r\n';}
  if(/nvidia-smi/i.test(file))return smi;
  return null;};
 return {exec,calls};
}
const memory=(totalMB,freeMB)=>({totalmem:()=>totalMB*1024*1024,freemem:()=>freeMB*1024*1024,cpus:()=>Array.from({length:16},()=>({model:'Test CPU'}))});
const statfs=freeMB=>()=>({bavail:freeMB,bsize:1024*1024});
const detect=(m,{ram=[32*GB,18*GB],disk=200*GB}={})=>advisor.detect({exec:m.exec,memory:memory(...ram),statfs:statfs(disk),root:tmp,backend:null});
const hex=mb=>'0x'+(BigInt(mb)*1024n*1024n).toString(16);

test('detect: a 12 GB NVIDIA card with its free memory, a virtual display copy merged, the iGPU marked, names from the driver',async()=>{
 const m=machine({
  probe:{adapters:[
   {name:'NVIDIA GeForce RTX 4080',vendorId:0x10de,dedicatedMB:12282,sharedMB:16000,luid:'0x00000000_0x00001111',software:false},
   {name:'Intel(R) UHD Graphics',vendorId:0x8086,dedicatedMB:128,sharedMB:16000,luid:'0x00000000_0x00002222',software:false},
   {name:'NVIDIA GeForce RTX 4080',vendorId:0x10de,dedicatedMB:12282,sharedMB:16000,luid:'0x00000000_0x00003333',software:false},
   {name:'Microsoft Basic Render Driver',vendorId:0x1414,dedicatedMB:0,sharedMB:16000,luid:'0x00000000_0x00004444',software:true}],
   usedMB:{'0x00000000_0x00001111':3000,'0x00000000_0x00002222':0,'0x00000000_0x00003333':0},commitLimitMB:64000,commitFreeMB:40000},
  reg:[{key:'0000',DriverDesc:'NVIDIA GeForce RTX 4070 Ti',['HardwareInformation.qwMemorySize']:hex(12288)},{key:'0001',DriverDesc:'Intel(R) UHD Graphics'},{key:'0002',DriverDesc:'Parsec Virtual Display Adapter'}],
  smi:'NVIDIA GeForce RTX 4070 Ti, 12282, 9000\r\n'});
 const p=await detect(m);
 assert.equal(p.gpus.length,2,'the copy for a virtual display is one card');
 const [g,i]=p.gpus;
 assert.equal(g.name,'NVIDIA GeForce RTX 4070 Ti','the name NVIDIA\'s tool and the driver give, not the one DXGI showed');
 assert.equal(g.vramMB,12282);assert.equal(g.freeVramMB,9000-0,'the lower of counter (9282) and nvidia-smi (9000)');assert.equal(g.integrated,false);
 assert.equal(i.integrated,true,'Intel UHD with 128 MB');
 assert.equal(p.ramMB,32*GB);assert.equal(p.freeRamMB,18*GB);assert.equal(p.commitFreeMB,40000);assert.equal(p.freeDiskMB,200*GB);
 assert.deepEqual(p.sources,{probe:true,registry:true,counter:true,nvidiaSmi:true});
});

test('detect: without the probe the registry gives the 64-bit size (12 GB, where the old 32-bit field says 4 GB); free memory from nvidia-smi or unknown',async()=>{
 const reg=[{key:'0000',DriverDesc:'NVIDIA GeForce RTX 3060',['HardwareInformation.qwMemorySize']:hex(12288)}];
 const withSmi=await detect(machine({reg,smi:'NVIDIA GeForce RTX 3060, 12288, 10240\n'}));
 assert.equal(withSmi.gpus[0].vramMB,12288);assert.equal(withSmi.gpus[0].freeVramMB,10240);
 const without=await detect(machine({reg}));
 assert.equal(without.gpus[0].freeVramMB,null,'no counter, no nvidia-smi: unknown, not made up');
 const amd=await detect(machine({reg:[{key:'0000',DriverDesc:'AMD Radeon RX 7800 XT',['HardwareInformation.qwMemorySize']:hex(16368)}]}));
 assert.equal(amd.gpus[0].vendor,'amd');assert.equal(amd.gpus[0].integrated,false);
 const nothing=await detect(machine({}));
 assert.deepEqual(nothing.gpus,[]);assert.equal(nothing.ramMB,32*GB,'memory is still read');
});

test('detect: an AMD card read through the counter, with no nvidia-smi asked',async()=>{
 const m=machine({probe:{adapters:[{name:'AMD Radeon RX 6700 XT',vendorId:0x1002,dedicatedMB:12272,luid:'0x00000000_0x0000AAAA',software:false}],usedMB:{'0x00000000_0x0000AAAA':1272}}});
 const p=await detect(m);
 assert.equal(p.gpus[0].freeVramMB,11000);assert.ok(!m.calls.some(c=>/nvidia-smi/.test(c)),'not an NVIDIA card');
});

/* profiles for recommend(): one card (total, free), memory (total, free) */
const pc=({vram=0,free=null,ram=32*GB,freeRam=18*GB,disk=200*GB,name='Test GPU'}={})=>({gpus:vram?[{name,vendor:'nvidia',vramMB:vram,freeVramMB:free,integrated:false}]:[{name:'Intel(R) UHD Graphics',vendor:'intel',vramMB:128,freeVramMB:128,integrated:true}],
 ramMB:ram,freeRamMB:freeRam,commitFreeMB:null,freeDiskMB:disk});

test('8 GB card with 5 GB free while a game runs, 32 GB memory with 18 GB free: GalTransl 4B fully on the card with an 8k window; the 7B partly',()=>{
 const r=advisor.recommend(pc({vram:8*GB,free:5*GB}),{gameRunning:true});
 assert.equal(r.best,'galtransl4b');
 const best=r.choices[0];assert.equal(best.fits,'gpu');assert.equal(best.ctx,8192);assert.equal(best.ngl,99);
 const seven=r.choices.find(c=>c.id==='sakuragal7b');assert.equal(seven.fits,'partial');
 /* each layer takes its weights (4055/28 MB) and its share of the 8k KV cache (448/28 MB): (4608-600)/160.8 = 24 layers */
 assert.equal(seven.ngl,24);assert.equal(seven.ctx,8192);assert.equal(seven.ramMB,Math.ceil(4*(4055/28+16)));
 assert.match(r.reason.zh,/显存 8\.0 GB，现在剩 5\.0 GB/);assert.match(r.reason.zh,/内存 32 GB，剩 18 GB/);
 assert.match(r.reason.zh,/推荐 GalTransl v4 4B Q5_K_S：全部放在显卡上，窗口 8k/);assert.match(r.reason.zh,/想要质量更高可以选 Sakura-GalTransl 7B v3\.7 IQ4_XS：显卡放 \d+\/28 层/);
 assert.match(r.reason.en,/8\.0 GB of video memory, 5\.0 GB free now/);assert.match(r.reason.ja,/ビデオメモリ 8\.0 GB、いまの空き 5\.0 GB/);
 assert.equal(r.tier,'4g');assert.equal(r.cloud,false);
});

test('no dedicated card: with plenty of memory GalTransl 4B on the CPU; with little memory a hosted API',()=>{
 const big=advisor.recommend(pc({ram:32*GB,freeRam:20*GB}));
 assert.equal(big.best,'galtransl4b');assert.equal(big.choices[0].fits,'cpu');assert.equal(big.choices[0].ngl,0);assert.equal(big.cloud,false);assert.equal(big.tier,'cpu');
 assert.match(big.reason.zh,/没有找到独立显卡/);assert.match(big.reason.zh,/只用 CPU/);
 const small=advisor.recommend(pc({ram:8*GB,freeRam:5*GB}));
 assert.equal(small.cloud,true);assert.match(small.reason.zh,/建议用云端 API/);assert.equal(small.tier,'none');
});

test('every tier: the best model and where it goes follow the free video memory',()=>{
 /* translation takes at most 8k (TRANSLATE_WINDOWS): a larger window would only take video memory from the game */
 const cases=[[16*GB,15.5*GB,'sakuragal14b-q5ks','gpu',8192],[12*GB,11.5*GB,'sakuragal14b','gpu',8192],[8*GB,7.8*GB,'sakuragal7b','gpu',8192],[6*GB,5.8*GB,'galtransl4b','gpu',4096],[4*GB,3.9*GB,'galtransl4b','partial',8192]];
 for(const [vram,free,best,fits,ctx] of cases){const r=advisor.recommend(pc({vram,free:Math.round(free)}));
  assert.equal(r.best,best,vram/GB+' GB');assert.equal(r.choices[0].fits,fits,vram/GB+' GB');assert.equal(r.choices[0].ctx,ctx,vram/GB+' GB');
  const need=r.choices[0].needMB;assert.ok(need<=r.available.vramMB,'what it needs fits what is available');}
});

test('a model already downloaded comes first among its size; too little disk rules a download out; Qwen3 for filling in a profile',()=>{
 const p=pc({vram:8*GB,free:7.8*GB});
 assert.equal(advisor.recommend(p).best,'sakuragal7b');
 assert.equal(advisor.recommend(p,{installed:['sakura7b']}).best,'sakura7b','the installed 7B, not a second download of the same size');
 const tight=advisor.recommend(pc({vram:16*GB,free:15*GB,disk:5*GB}));
 const fourteen=tight.choices.find(c=>c.id==='sakuragal14b');assert.equal(fourteen.fits,'no');assert.equal(fourteen.blocked,'disk');assert.equal(fourteen.ngl,0);assert.match(fourteen.reason.zh,/硬盘剩 5\.0 GB/);
 assert.notEqual(tight.best,'sakuragal14b');
 const mem=advisor.recommend(p,{purpose:'memory'});
 assert.equal(mem.best,'qwen3_8b');assert.match(mem.choices.find(c=>c.id==='sakuragal7b').reason.zh,/只会翻译/);
});

test('unreadable free video memory is said to be unreadable and taken as the total less 2 GB, never guessed as free',()=>{
 const r=advisor.recommend(pc({vram:8*GB,free:null}));
 assert.match(r.reason.zh,/现在剩 读不到/);assert.match(r.reason.zh,/读不到剩余显存/);assert.match(r.reason.en,/unreadable/);assert.match(r.reason.ja,/読み取れません/);
 assert.equal(r.available.vramMB,8*GB-2048-advisor.GAME_LATER_MB);assert.equal(r.available.freeVramKnown,false);
});

test('the GGUF header gives the shape the KV cache follows',()=>{
 const parts=[];const u32=v=>{const b=Buffer.alloc(4);b.writeUInt32LE(v);parts.push(b);},u64=v=>{const b=Buffer.alloc(8);b.writeBigUInt64LE(BigInt(v));parts.push(b);};
 const str=s=>{const b=Buffer.from(s,'utf8');u64(b.length);parts.push(b);};
 const kv=[['general.architecture',8,'qwen2'],['qwen2.block_count',4,28],['qwen2.context_length',4,32768],['qwen2.embedding_length',4,3584],['qwen2.attention.head_count',4,28],['qwen2.attention.head_count_kv',4,4]];
 parts.push(Buffer.from('GGUF'));u32(3);u64(0);u64(kv.length+1);
 for(const [k,t,v] of kv){str(k);u32(t);if(t===8)str(v);else u32(v);}
 str('tokenizer.ggml.tokens');u32(9);u32(8);u64(3);for(const s of ['a','b','c'])str(s);
 const file=path.join(tmp,'model.gguf');fs.writeFileSync(file,Buffer.concat(parts));
 assert.deepEqual(advisor.ggufShape(file),{arch:'qwen2',layers:28,kvHeads:4,headDim:128,trainCtx:32768});
 assert.equal(Math.round(advisor.kvMB(advisor.ggufShape(file),8192)),448,'Qwen2.5-7B, 8k window: 448 MB of KV cache');
 fs.writeFileSync(path.join(tmp,'not.gguf'),'hello');assert.equal(advisor.ggufShape(path.join(tmp,'not.gguf')),null);
 assert.equal(advisor.ggufShape(path.join(tmp,'missing.gguf')),null);
});

test('serverArgs reads what is free right before the start: less free video memory, fewer layers on the card; a manual window is kept when it fits',async()=>{
 let free=11*GB;const detectNow=async()=>pc({vram:12*GB,free});
 const full=await advisor.serverArgs('sakuragal14b',{detectNow});
 assert.equal(full.fits,'gpu');assert.equal(full.ngl,99);
 free=6*GB;const less=await advisor.serverArgs('sakuragal14b',{detectNow});
 assert.equal(less.fits,'partial');assert.ok(less.ngl>0&&less.ngl<48,'layers: '+less.ngl);
 free=11*GB;assert.equal((await advisor.serverArgs('sakuragal7b',{detectNow,manualCtx:4096})).ctx,4096,'manual window');
 free=6*GB;const forced=await advisor.serverArgs('sakuragal14b',{detectNow,manualCtx:16384});
 const auto=await advisor.serverArgs('sakuragal14b',{detectNow});
 assert.equal(forced.manual,true);assert.equal(forced.ctx,16384);assert.equal(forced.fits,'partial');assert.ok(forced.ngl<auto.ngl,'the larger manual window leaves fewer layers on the card');
 free=3*GB;const cpu=await advisor.serverArgs('galtransl4b',{detectNow,manualCtx:16384});
 assert.equal(cpu.manual,false,'a manual window that would push the model onto the CPU gives way to the automatic choice');assert.equal(cpu.fits,'partial');
 assert.equal(await advisor.serverArgs('unknown-model',{detectNow}),null,'a model it does not know: the caller keeps its defaults');
 const none=await advisor.serverArgs('sakuragal14b',{detectNow:async()=>pc({ram:8*GB,freeRam:2*GB})});
 assert.equal(none.fits,'no');assert.equal(none.ngl,0);
});

/* the real probe (PowerShell compiles core/hardware-probe.cs; read-only, hidden, about 1 s) through the service's model_advice */
test('model_advice: the service detects this computer and recommends, through the real probe',{skip:process.platform!=='win32',timeout:60000},async t=>{
 const {spawn}=require('node:child_process'),readline=require('node:readline');
 const root=fs.mkdtempSync(path.join(tmp,'service-'));require('../services/store.cjs').openStore(root).close();require('./helpers/test-service-root.cjs').quietAnki(root);
 const child=spawn(process.execPath,[path.resolve(__dirname,'../services/server.cjs')],{env:{...process.env,TOME_FINAL_ROOT:root,MEGULIT_ROOT:root,MEGULIT_RELAY_BASE:'off'},windowsHide:true,stdio:['pipe','pipe','pipe']});t.after(()=>{if(child.exitCode===null)child.kill();});
 const pending=new Map();let id=0;readline.createInterface({input:child.stdout}).on('line',line=>{try{const m=JSON.parse(line);pending.get(m.id)?.(m);pending.delete(m.id);}catch{}});
 const request=(action,values={})=>new Promise((resolve,reject)=>{const serial=++id,timer=setTimeout(()=>reject(Error('service timeout')),40000);pending.set(serial,r=>{clearTimeout(timer);resolve(r);});child.stdin.write(JSON.stringify({id:serial,request:{action,...values}})+'\n');});
 const reply=await request('model_advice',{fresh:true});
 assert.equal(reply.ok,true,JSON.stringify(reply.error||''));
 const data=reply.data;
 assert.equal(data.profile.sources.probe,true,'the probe compiled and ran');assert.ok(Array.isArray(data.profile.gpus));assert.ok(data.profile.ramMB>0);
 assert.equal(data.choices.length,require('../core/local-model-catalog.cjs').MODELS.length);for(const l of ['zh','en','ja'])assert.equal(typeof data.reason[l],'string');
 await request('__shutdown');
});

test('memory held by MeguLit own llama-server counts as free: a 7B running on an 8 GB card is not turned into a CPU recommendation',()=>{
 const p=pc({vram:8*GB,free:2000});
 assert.ok(advisor.recommend(p).choices.every(c=>c.fits!=='gpu'),'without it, nothing fits on the card');
 const own=advisor.serverHoldsMB({shape:advisor.SHAPES.sakuragal7b,sizeMB:4055,ctx:4096,ngl:99});
 assert.equal(own,Math.round(4055+224+advisor.COMPUTE_MB));
 const r=advisor.recommend(p,{ownServerMB:own});assert.equal(r.best,'sakuragal7b');assert.equal(r.choices[0].fits,'gpu');
 assert.equal(advisor.serverHoldsMB({shape:advisor.SHAPES.sakuragal7b,sizeMB:4055,ngl:0}),0,'a server that fell back to the CPU holds no video memory');
});

test('GGUF: key_length, KV heads given per layer, a version 2 file, and a long list before the architecture keys',()=>{
 const build=(version,kv)=>{const parts=[];const u32=v=>{const b=Buffer.alloc(4);b.writeUInt32LE(v);parts.push(b);},u64=v=>{const b=Buffer.alloc(8);b.writeBigUInt64LE(BigInt(v));parts.push(b);};
  const str=x=>{const b=Buffer.from(x,'utf8');u64(b.length);parts.push(b);};
  parts.push(Buffer.from('GGUF'));u32(version);u64(0);u64(kv.length);
  for(const [k,t,v] of kv){str(k);u32(t);if(t===8)str(v);else if(t===9){u32(v.type);u64(v.items.length);for(const x of v.items)v.type===8?str(x):u32(x);}else u32(v);}
  const file=path.join(tmp,'g'+Math.random().toString(36).slice(2)+'.gguf');fs.writeFileSync(file,Buffer.concat(parts));return file;};
 const qwen3=build(3,[['general.tags',9,{type:8,items:Array.from({length:2000},(_,i)=>'tag'+i)}],['general.architecture',8,'qwen3'],['qwen3.block_count',4,36],['qwen3.context_length',4,40960],
  ['qwen3.embedding_length',4,4096],['qwen3.attention.head_count',4,32],['qwen3.attention.head_count_kv',9,{type:4,items:Array(36).fill(8)}],['qwen3.attention.key_length',4,128]]);
 assert.deepEqual(advisor.ggufShape(qwen3),{arch:'qwen3',layers:36,kvHeads:8,headDim:128,trainCtx:40960});
 const v2=build(2,[['general.architecture',8,'llama'],['llama.block_count',4,32],['llama.context_length',4,4096],['llama.embedding_length',4,4096],['llama.attention.head_count',4,32],['llama.attention.head_count_kv',4,8]]);
 assert.deepEqual(advisor.ggufShape(v2),{arch:'llama',layers:32,kvHeads:8,headDim:128,trainCtx:4096});
});
