// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync,spawn,spawnSync}=require('node:child_process'),{createInterface}=require('node:readline');
const {setTimeout:delay}=require('node:timers/promises'),{once}=require('node:events');
const root=path.join(__dirname,'..'),native=path.join(root,'native');
const wgc=path.join(native,'MeguLitWgcShot.exe');

function processLines(exe,env=process.env){
 const child=spawn(exe,[],{env,windowsHide:true,stdio:['pipe','pipe','inherit']});
 const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
 const exit=once(child,'exit');
 async function next(){const reply=await lines.next();assert.equal(reply.done,false,'unexpected end of '+path.basename(exe));return reply.value;}
 async function close(){
  child.stdin.end();
  const timer=setTimeout(()=>child.kill(),4000);
  try{await exit;}finally{clearTimeout(timer);}
 }
 return {pid:child.pid,next,close,send(line){child.stdin.write(line+'\n');},async ask(line){child.stdin.write(line+'\n');return next();}};
}

test('automatic style sees the two displayed sentences in order and reuses one actual WGC child',{skip:process.platform!=='win32'||!fs.existsSync(wgc)?'requires the Windows capture helper':false,timeout:120000},async t=>{
 // The OS deliberately disallows WGC on an isolated (non-input) desktop. Its native self-test also checks the fallback there.
 // Only its answer to "can WGC be used here" is taken. Its own verdict belongs to the native self-test step, which runs it alone:
 // in a test shard other windows and processes share the desktop, so a verdict that fails here is reported, not asserted.
 const self=spawnSync(wgc,['--selftest'],{encoding:'utf8',windowsHide:true,timeout:20000}),availability=String(self.stdout||'');
 if(availability.includes('"selftest":"skip:')){t.skip('Windows Graphics Capture unavailable on this desktop');return;}
 if(self.status!==0)t.diagnostic('MeguLitWgcShot --selftest exit '+self.status+(self.error?' '+self.error.message:'')+' '+availability+String(self.stderr||''));
 // The probe's built-in checks draw with Meiryo and the replay surface with Yu Gothic; a Windows without the Japanese fonts
 // (the CI image) has neither, nor Japanese OCR.
 const fonts=path.join(process.env.SystemRoot,'Fonts');
 if(!['meiryo.ttc','YuGothR.ttc'].every(f=>fs.existsSync(path.join(fonts,f)))){t.skip('Japanese fonts (Meiryo, Yu Gothic) are not installed');return;}
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-wgc-style-'));
 let surface,probe;
 t.after(async()=>{try{await probe?.close();}finally{try{await surface?.close();}finally{fs.rmSync(dir,{recursive:true,force:true});}}});
 const surfaceExe=path.join(dir,'surface.exe'),probeExe=path.join(dir,'GameStyleProbe.exe');
 const csc=path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe');
 execFileSync(csc,['/nologo','/codepage:65001','/r:System.Drawing.dll','/r:System.Windows.Forms.dll','/out:'+surfaceExe,path.join(__dirname,'helpers','StyleReplaySurface.cs'),path.join(native,'CaptureSchedule.cs')],{windowsHide:true});
 execFileSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(native,'Build-GameStyleProbe.ps1'),'-OutputPath',probeExe],{windowsHide:true,timeout:60000});
 fs.copyFileSync(wgc,path.join(dir,'MeguLitWgcShot.exe'));
 // A local recording may substitute dialogue crops with their original timestamps; CI draws its own sentences.
 const frames=process.env.MEGULIT_STYLE_REPLAY?JSON.parse(fs.readFileSync(process.env.MEGULIT_STYLE_REPLAY,'utf8')):[
  {image:'1',width:900,source:'空は青く澄んでいた。',time:0},{image:'2',width:780,source:'新しい教科書を開きましょう。',time:1500}
 ];
 surface=processLines(surfaceExe);const hwnd=await surface.next();
 probe=processLines(probeExe,{...process.env,MEGULIT_NO_HOTKEYS:'1'});
 assert.equal(await surface.ask('own '+probe.pid),'owned');
 let id=0;
 const sample=async(source,lineGeneration,at)=>JSON.parse(await probe.ask(JSON.stringify({id:++id,automatic:true,windowPicture:'wgc',source,hwnd,pid:surface.pid,gameStarted:'replay',
  lineGeneration,lineAgeMs:performance.now()-at,scanX:0,scanY:0,scanWidth:100,scanHeight:100})));
 const start=performance.now();await surface.ask('draw '+frames[0].image);
 await surface.ask('pause');
 const paused=await sample(frames[0].source,0,start);
 assert.notEqual(paused.result?.valid,true);assert.match(await surface.ask('count'),/^\d+\|$/,'paused capture starts no helper');
 await surface.ask('resume');
 const first=await sample(frames[0].source,1,start);
 if(first.error==='Japanese OCR unavailable'){t.skip(first.error);return;}
 assert.equal(first.result?.valid,true,'first displayed sentence: '+(first.error||first.result?.reason));
 assert.equal(first.capture,'wgc');
 const initial=await surface.ask('count');
 assert.match(initial,/^\d+\|\d+$/,'exactly one capture process after the first frame');
 const stale=await sample(frames[1].source,2,performance.now());
 assert.notEqual(stale.result?.valid,true,'a picture of the previous sentence cannot measure the next one');
 await delay(Math.max(0,frames[1].time-frames[0].time-(performance.now()-start)));
 const changed=performance.now();await surface.ask('draw '+frames[1].image);
 await delay(600); // same settle time as the reader's per-line sample
 let second=await sample(frames[1].source,3,changed);
 if(!second.result?.valid){await delay(900);second=await sample(frames[1].source,3,changed);}
 assert.equal(second.result?.valid,true,'second displayed sentence: '+(second.error||second.result?.reason));
 assert.equal(second.capture,'wgc');
 if(frames[1].width)assert.equal(second.result.width,frames[1].width,'the resized client supplies the second frame');
 assert.notEqual(first.result.style.japaneseSize,second.result.style.japaneseSize,'the two pictures have different glyph sizes');
 assert.equal(await surface.ask('count'),initial,'same capture PID and no further process starts for all requests');
 probe.send(JSON.stringify({type:'endWindowCapture'}));
 const ended=initial.split('|')[0]+'|';
 let count;for(let i=0;i<50;i++){count=await surface.ask('count');if(count===ended)break;await delay(50);}
 assert.equal(count,ended,'ending the capture released the child with the probe still running');
 t.diagnostic(JSON.stringify({sizes:[first.result.style.japaneseSize,second.result.style.japaneseSize],staleAccepted:false,helperStarts:1,helperReleased:true}));
});
