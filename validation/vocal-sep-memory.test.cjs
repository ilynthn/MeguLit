// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-31: with less than 3 GB of memory free but not used up, every voiced line still started Python, which looked at the memory and
   ended after half a second. The bridge that recorded the line is asked first. What is asserted is which programs are started. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const cp=require('node:child_process'),{spawnSync}=cp,ROOT=path.join(__dirname,'..');
const {GalNative}=require('../core/gal-native.cjs');

/* a computer: its free memory, the bridge that tells it, and the separation program, which ends at once when there is too little */
function computer(t,{old=false}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-vs-mem-')),pc={freeMB:20000,python:0,mute:false},at=path.join(root,'data','vocal-sep');
 fs.mkdirSync(path.join(root,'logs'));fs.writeFileSync(path.join(root,'GalWindowBridge.exe'),'');
 for(const p of ['onnxruntime','numpy'])fs.mkdirSync(path.join(at,'pylib',p),{recursive:true});
 const kept=process.env.MEGULIT_VOCAL_PYTHON;process.env.MEGULIT_VOCAL_PYTHON='python-stand-in';
 t.mock.method(cp,'execFile',(file,args,options,done)=>{pc.python++;setImmediate(()=>{if(pc.freeMB<3072)return done(Error('exit 1'),'','not enough memory: '+pc.freeMB+' MB free, 3072 needed');fs.writeFileSync(args[5],Buffer.alloc(100,1));done(null,'','');});return {pid:0};});
 const file=require.resolve('../services/vocal-sep.cjs');delete require.cache[file];const v=require(file);delete require.cache[file];
 fs.closeSync(fs.openSync(path.join(at,v.MODEL.name),'w'));fs.truncateSync(path.join(at,v.MODEL.name),v.MODEL.size);
 const bridge=Object.assign(new EventEmitter(),{pid:4321,exitCode:null,stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough()});
 const say=m=>bridge.stdout.write(JSON.stringify(m)+'\n');
 bridge.end=()=>{if(bridge.exitCode!==null)return;bridge.exitCode=0;bridge.emit('exit',0,null);bridge.emit('close',0,null);};
 let text='';bridge.stdin.setEncoding('utf8').on('data',d=>{text+=d;for(let i;(i=text.indexOf('\n'))>=0;text=text.slice(i+1)){const m=JSON.parse(text.slice(0,i));if(m.type==='memory'&&!pc.mute)say({type:'memory',commitFreeMB:pc.freeMB});if(m.type==='quit')bridge.end();}});
 const gal=new GalNative({native:root,hook:root,config:root,logs:root,root},0,()=>{},()=>bridge);
 say({type:'ready',hotkey:true,coverEnabled:true,interfaceMode:'normal',...(!old&&{memory:true})});
 t.after(async()=>{await gal.stop();if(kept===undefined)delete process.env.MEGULIT_VOCAL_PYTHON;else process.env.MEGULIT_VOCAL_PYTHON=kept;fs.rmSync(root,{recursive:true,force:true});});
 let n=0;const clip=line=>v.isolate(root,Buffer.alloc(5000,++n),{line,calmMs:0,commitFree:()=>gal.commitFree?.()});
 return {pc,bridge,gal,v,line:()=>clip(true),card:()=>clip(false),log:()=>{try{return fs.readFileSync(path.join(root,'logs','vocal-sep.log'),'utf8');}catch{return '';}},settle:()=>new Promise(r=>setTimeout(r,30))};
}

test('without the memory for it no line and no card starts Python; the first one after the memory is back is separated',async t=>{
 const c=computer(t);await c.settle();
 assert.ok(await c.line());assert.equal(c.pc.python,1,'with memory it is separated as ever');
 c.pc.freeMB=2439;
 for(let i=0;i<13;i++)assert.equal(await c.line(),null,'the recording is kept as it is');
 assert.equal(await c.card(),null);
 assert.equal(c.pc.python,1,'nothing was started for them');
 assert.equal(c.log().match(/not started: 2439 MB/g)?.length,1,'said once, not for every line');
 c.pc.freeMB=8000;
 assert.ok(await c.line());assert.equal(c.pc.python,2);
});

test('a bridge that cannot tell, or that ends while it is asked, holds nothing up',async t=>{
 const before=computer(t,{old:true});await before.settle();
 assert.ok(await before.line(),'an older bridge: Python looks itself, as before');
 const c=computer(t);await c.settle();c.pc.mute=true;
 const waiting=c.line();await c.settle();c.bridge.end();
 assert.ok(await waiting);assert.ok(await c.line());
});

test('the reader hands the question on for lines and for cards, and both programs ask for the same amount',()=>{
 const reader=fs.readFileSync(path.join(ROOT,'services','reader.cjs'),'utf8');
 assert.equal(reader.match(/isolate\(this\.root,[^)]*commitFree:\(\)=>this\.gal\?\.commitFree/g)?.length,1,'lines');
 assert.match(fs.readFileSync(path.join(ROOT,'services','card-voice.cjs'),'utf8'),/isolate\(root,data,\{commitFree:\(\)=>runtime\?\.reader\?\.gal\?\.commitFree/,'cards');
 const py=fs.readFileSync(path.join(ROOT,'services','vocal-sep.py'),'utf8');
 assert.equal(Number(/^NEEDS_MB = (\d+)/m.exec(py)[1]),require('../services/vocal-sep.cjs').NEEDS_MB);
});

test('the bridge tells what Windows can still promise',{skip:process.platform!=='win32',timeout:300000},t=>{
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'bridge-memory-'));t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
 const fw=path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319'),meta=path.join(process.env.SystemRoot,'System32','WinMetadata');
 const files=JSON.parse(fs.readFileSync(path.join(ROOT,'native','native-builds.json'),'utf8')).find(x=>x.name==='galwindowbridge').sources.filter(f=>f.endsWith('.cs')).map(f=>path.join(ROOT,f));
 const refs=['System.dll','System.Core.dll','System.Drawing.dll','System.Windows.Forms.dll','System.Web.Extensions.dll',
  ...['System.Runtime.dll','System.Runtime.WindowsRuntime.dll','System.Runtime.InteropServices.WindowsRuntime.dll'].map(f=>path.join(fw,f)).filter(fs.existsSync),
  ...fs.readdirSync(meta).filter(f=>f.endsWith('.winmd')).map(f=>path.join(meta,f))];
 const exe=path.join(work,'BridgeMemory.exe');
 const built=spawnSync(path.join(fw,'csc.exe'),['/nologo','/langversion:5','/codepage:65001','/platform:x64','/main:BridgeMemory','/out:'+exe,...refs.map(f=>'/reference:'+f),...files,path.join(__dirname,'helpers','BridgeMemory.cs')],{encoding:'utf8',windowsHide:true,timeout:240000,maxBuffer:4<<20});
 assert.equal(built.status,0,built.stdout+built.stderr);
 const ran=spawnSync(exe,[],{encoding:'utf8',windowsHide:true,timeout:60000,env:{...process.env,MEGULIT_WORK:work,MEGULIT_ROOT:work,MEGULIT_NO_HOTKEYS:'1'}});
 const said=JSON.parse(ran.stdout.split(/\r?\n/).find(l=>l.includes('"memory"'))||'null');
 assert.ok(said?.commitFreeMB>0,ran.stdout+ran.stderr);
 /* what is promised to no one yet cannot be more than all memory with its page file */
 assert.ok(said.commitFreeMB<1024*1024*64,String(said.commitFreeMB));
});
