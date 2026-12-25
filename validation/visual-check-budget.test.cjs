// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const root = path.join(__dirname, '..');

function buildReplay(t) {
 const work = fs.mkdtempSync(path.join(os.tmpdir(), 'visual-check-'));
 t.after(() => fs.rmSync(work, {recursive:true, force:true}));
 const rev=process.env.MEGULIT_CAPTURE_TEST_REV;
 const native=rev?path.join(work,'native'):path.join(root,'native');
 if(rev)fs.mkdirSync(native);
 const source=name=>rev?require('child_process').execFileSync('git',['show',rev+':native/'+name],{cwd:root,encoding:'utf8'}):fs.readFileSync(path.join(native,name),'utf8');

 const manifest = JSON.parse(source('native-builds.json'));
 const files = manifest.find(x => x.name === 'galwindowbridge').sources.filter(f => f.endsWith('.cs'));
 files.push('native/GameStyleProbe.cs');
 if(rev)for(const file of files)fs.writeFileSync(path.join(work,file),source(path.basename(file)));
 const gameCapture = path.join(work,'GameCapture.cs');
 let code = fs.readFileSync(path.join(native,'GameCapture.cs'),'utf8');
 for (const [name, args, values] of [
  ['BltOnly','IntPtr hwnd,Bitmap image','hwnd,image'],
  ['Into','IntPtr hwnd,Bitmap image,uint printFlags,bool screenFallback','hwnd,image,printFlags,screenFallback'],
 ]) {
  const signature = 'public static bool '+name+'('+args+')';
  assert.ok(code.includes(signature));
  const before=name==='BltOnly'?'VisualCheckReplay.BeforeBlt();':'';
  code = code.replace(signature, signature+'{ long t=System.Diagnostics.Stopwatch.GetTimestamp(); try{'+before+'return Timed'+name+'('+values+');}finally{VisualCheckReplay.Count(t);} } static bool Timed'+name+'('+args+')');
 }
 fs.writeFileSync(gameCapture,code);
 const gameTextMask = path.join(work,'GameTextMask.cs');
 const mask = source('GameTextMask.cs');
 const recognize = 'var ocr=Await<OcrResult>(engine.RecognizeAsync(software));var result=new ProbeResult();';
 assert.ok(mask.includes(recognize));
 fs.writeFileSync(gameTextMask,mask.replace(recognize,'VisualCheckReplay.BeforeRecognition(source);'+recognize));
 const fw = path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319');
 const meta = path.join(process.env.SystemRoot,'System32','WinMetadata');
 const exe = path.join(work,'VisualCheckReplay.exe');
 const refs = ['System.dll','System.Core.dll','System.Drawing.dll','System.Windows.Forms.dll','System.Web.Extensions.dll',
  ...['System.Runtime.dll','System.Runtime.WindowsRuntime.dll','System.Runtime.InteropServices.WindowsRuntime.dll'].map(f=>path.join(fw,f)).filter(fs.existsSync),
  ...fs.readdirSync(meta).filter(f=>f.endsWith('.winmd')).map(f=>path.join(meta,f))];
 const opts = {encoding:'utf8', timeout:240000, maxBuffer:4*1024*1024,env:{...process.env,MEGULIT_WORK:work,MEGULIT_ROOT:work}};
 const instrumented = {'native/GameCapture.cs':gameCapture,'native/GameTextMask.cs':gameTextMask};
 // Use the production choice worker and scheduler on hosts without Japanese OCR.
 const locatorSource=source('PageLocator.cs');
 const locate='bool LocateChoices(IntPtr target, List<string> options, int serial, bool loose = false) {';
 assert.ok(locatorSource.includes(locate));
 const replayLocator=path.join(work,'ReplayPageLocator.cs');
 fs.writeFileSync(replayLocator,locatorSource.replace(locate,locate+'if(VisualCheckReplay.PixelChoice!=null)return VisualCheckReplay.PixelChoice(target);'));
 instrumented['native/PageLocator.cs']=replayLocator;
 const bridgeSource=source('GalWindowBridge.cs');
 const foregroundRead='[DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();';
 assert.ok(bridgeSource.includes(foregroundRead));
 const replayBridge=path.join(work,'ReplayWindowBridge.cs');
 fs.writeFileSync(replayBridge,bridgeSource.replace(foregroundRead,'[DllImport("user32.dll", EntryPoint="GetForegroundWindow")] static extern IntPtr SystemForegroundWindow(); static IntPtr GetForegroundWindow(){return VisualCheckReplay.Foreground!=IntPtr.Zero?VisualCheckReplay.Foreground:SystemForegroundWindow();}'));
 instrumented['native/GalWindowBridge.cs']=replayBridge;
 const compiled = spawnSync(path.join(fw,'csc.exe'),['/nologo',...(files.includes('native/CaptureSchedule.cs')?['/define:CAPTURE_SCHEDULE']:[]),'/optimize+','/langversion:5','/codepage:65001','/platform:x64','/main:VisualCheckReplay','/out:'+exe,...refs.map(f=>'/reference:'+f), ...files.map(f=>instrumented[f]||path.join(rev?work:root,f)),path.join(__dirname,'helpers','VisualCheckReplay.cs')],{...opts,windowsHide:true});
 assert.equal(compiled.status,0,compiled.stdout+compiled.stderr);
 return {exe,work,opts};
}
test('stationary choices keep their measured rectangles without additional window captures', {skip:process.platform!=='win32'}, async t=>{
 const {exe,work,opts}=buildReplay(t);
 const {choiceReplay}=require('./helpers/choice-idle.cjs');
 for(const engine of ['Naninovel','SiglusEngine4'])await t.test(engine,async t=>{
  const {commands,hooks}=await choiceReplay(t,engine,()=>new Promise(r=>setTimeout(r,500)));
  const close=[];
  const start=commands.length;
  hooks.clearChoices('selected');
  close.push(...commands.splice(start));
  const tape=path.join(work,engine+'.json');
  fs.writeFileSync(tape,JSON.stringify(['明日へ進む','ここで休む']));
  fs.writeFileSync(tape+'.open',JSON.stringify(commands));
  fs.writeFileSync(tape+'.close',JSON.stringify(close));
  for(const mode of ['--choice-pixels','--choice-idle'])await t.test(mode,ct=>{
   const result=spawnSync(process.execPath,[path.join(root,'tools/run-isolated.cjs'),exe,tape,mode],opts);
   const metric=result.stdout.split(/\r?\n/).find(line=>line.startsWith('IDLE '));
   if(mode==='--choice-idle'&&result.status===77&&metric==='IDLE Japanese OCR unavailable'){
    ct.skip('Japanese Windows OCR language pack is unavailable');return;
   }
   ct.diagnostic(metric||result.stderr);
   assert.equal(result.status,0,metric||result.stdout+result.stderr);
  });
 });
});

// Instrument a temporary build at the two actual window-capture entry points.
// Measure elapsed capture time separately from CPU time (which includes OCR).
test('dialogue is verified once per line, a cutscene takes no shots, and a stable page is scanned once', {
 skip: process.platform !== 'win32',
}, t => {
 const {exe,work,opts}=buildReplay(t);
 const foreground=spawnSync(process.execPath,[path.join(root,'tools/run-isolated.cjs'),exe,'--foreground-return'],opts);
 assert.equal(foreground.status,0,foreground.stdout+foreground.stderr);
 for(const line of foreground.stdout.split(/\r?\n/).filter(line=>line.startsWith('foreground '))) t.diagnostic(line);
 const {replay}=require('./helpers/hook-replay.cjs');
 const lines=replay(path.join(__dirname,'helpers/prologue-replay/clannad-prologue-adv.jsonl')).events.map(m=>m.hookSource).filter(v=>typeof v==='string'&&v.length>=6).slice(0,3);
 assert.equal(lines.length,3);
 const tape=path.join(work,'lines.json');fs.writeFileSync(tape,JSON.stringify(lines));
 const {GalNative}=require('../core/gal-native.cjs');
 const commands=[];
 const bridge={hooks:{},preferences:{artText:true},send:m=>commands.push(m)};
 const deliver=m=>GalNative.prototype.visualEvent.call(bridge,m);
 deliver({type:'hookDialog',visible:false});
 deliver({type:'readerInput',skipHeld:true});
 bridge.visualFlags={};bridge.visualPaused=false;bridge.visualSkip=false;
 deliver({hookActive:true,hookSource:lines[0],hookSequence:1});
 fs.writeFileSync(tape+'.commands',JSON.stringify(commands));
 opts.env.MEGULIT_NO_HOTKEYS='1';
 const result = spawnSync(process.execPath,[path.join(root,'tools','run-isolated.cjs'),exe,tape],{...opts,windowsHide:true});
 for(const line of result.stdout.split(/\r?\n/).filter(l=>/^(METRIC|OBSERVED|BACKOFF|SERIAL|CHOICES)/.test(l))) t.diagnostic(line);
 if (result.stdout.includes('系统日语 OCR 不可用')) { t.skip('Japanese Windows OCR language pack is unavailable'); return; }
 const evidence=result.stdout.split(/\r?\n/).filter(l=>/^(METRIC|OBSERVED|CHOICES|BACKOFF|SERIAL)/.test(l)).join('\n');
 assert.equal(result.status,0,evidence+'\n'+(result.error?.message||'')+'\n'+result.stderr);
});


/* 2026-12-18 live test (euphoria, cover mode off, the line drawn in place): the player hid the game's text window with a right
   click and showed it again with another; MeguLit's line stayed away until the player advanced to the next line. The bridge's
   scene probe hides the line when the box band alone goes away (E578), and the host then pauses every capture for the hidden box,
   the probe's own frames with them, so nothing ever saw the box come back. Replayed on the bridge built from these sources, in a
   hidden test desktop (a synthetic game window), with the host's real answers (core/gal-native.cjs) and the reader's real handling
   of what the bridge says (services/reader.cjs, core/immersion.cjs). */
test('the text window the player hides and shows again brings the line back, with the captures paused for the hidden box',{
 skip:process.platform!=='win32',timeout:240000,
},t=>{
 const {exe,work,opts}=buildReplay(t);
 const {GalNative}=require('../core/gal-native.cjs');
 const answer=(...events)=>{
  const sent=[],gal={hooks:{},send:m=>sent.push(m),artScan(){}};
  for(const m of events)GalNative.prototype.visualEvent.call(gal,m);
  return sent.filter(m=>m.type==='visualActivity').slice(-1);
 };
 const hide={type:'dialogScene',visible:false,box:true,reason:'text window hidden'};
 const host={hidden:answer(hide),resume:[{type:'visualActivity',paused:false,skip:false}],
  skip:answer(hide,{type:'readerInput',skipHeld:true})};
 assert.deepEqual(host.hidden,[{type:'visualActivity',paused:true,skip:false,hiddenBox:true}],'the host pauses the captures for the hidden box');
 assert.deepEqual(host.skip,[{type:'visualActivity',paused:true,skip:true}]);
 assert.deepEqual(answer(hide,{type:'dialogScene',visible:true,box:true,reason:'text window back'}),host.resume,'and resumes them when the probe sees the box back');
 const tape=path.join(work,'box-return.json');
 fs.writeFileSync(tape,JSON.stringify(['目に痛いほどの白い部屋が精神を圧迫するのか、呼吸が自然と浅くなっていく。']));
 fs.writeFileSync(tape+'.host',JSON.stringify(host));
 const result=spawnSync(process.execPath,[path.join(root,'tools/run-isolated.cjs'),exe,tape,'--box-return'],{...opts,windowsHide:true,env:{...opts.env,MEGULIT_NO_HOTKEYS:'1'}});
 const out=result.stdout.split(/\r?\n/);
 for(const line of out.filter(l=>l.startsWith('BOXRETURN')))t.diagnostic(line);
 assert.equal(result.status,0,out.filter(l=>/^(BOXRETURN|\{"type":"dialogScene")/.test(l)).join('\n')+result.stderr);
 /* what the bridge told the reader in each phase, through the reader service as it runs in the app */
 const {Immersion}=require('../core/immersion.cjs'),{Reader}=require('../services/reader.cjs');
 const phases={};let said=[];
 for(const line of out){
  if(line.startsWith('{"type":"dialogScene"'))said.push(JSON.parse(line));
  const m=/^BOXRETURN (\S+) hidden=(\w+) idle=(\d+) back=(\w+) ms=(-?\d+)/.exec(line);
  if(m){phases[m[1]]={hidden:m[2]==='True',idle:+m[3],back:m[4]==='True',ms:+m[5],said};said=[];}
 }
 const reader=(config,messages)=>{
  let now=100000;
  const immersion=new Immersion(()=>{},()=>now);immersion.configure(config);immersion.bind('game|1|1');
  const gal={preferences:{},state:{bound:true},hooks:{advance(){}},send(){}};
  const r=Object.assign(Object.create(Reader.prototype),{immersion,gal,root:path.join(__dirname,'no-such-root'),runtime:{config:()=>config,libraryOnly:()=>false,services:()=>({gameEvent:async()=>{}}),emit(){}}});
  const advance=ms=>{const end=now+ms;while(now<end){now=Math.min(end,now+100);immersion.tick();}};
  immersion.source('目に痛いほどの白い部屋が精神を圧迫するのか、呼吸が自然と浅くなっていく。','unknown');advance(800);
  const seen=[immersion.visible];
  for(const m of messages){r.event(m);advance(200);seen.push(immersion.visible);}
  return seen;
 };
 for(const [phase,config] of [['immersion-on',{immersion:true,dialogDetection:'marker'}],['immersion-off',{immersion:false}],['uncalibrated',{immersion:true,dialogDetection:'marker'}]]){
  const p=phases[phase];
  assert.ok(p?.hidden,phase+': the probe saw the text window hidden');
  assert.equal(p.idle,0,phase+': no capture while the box stays hidden and the player does nothing');
  assert.ok(p.back,phase+': the probe saw the text window back while the captures were paused (base: never, until the next line)');
  assert.ok(p.ms<1500,phase+': back '+p.ms+' ms after the box (the probe wants two pictures of it, 170 ms apart)');
  assert.deepEqual(reader(config,p.said),[true,false,true],phase+': MeguLit\'s line goes with the box and comes back with it');
 }
 const s=phases.skipping;
 assert.ok(s?.hidden&&s.idle===0&&!s.back,'while the player holds skip nothing is captured, the box hide included');
});

test('identical dialogue on successive lines starts a fresh capture page, but a redraw does not',()=>{
 const {GalNative}=require('../core/gal-native.cjs');
 const pages=[];
 const bridge={hooks:{},send:event=>pages.push(event)};
 for(const hookSequence of [1,1,2,2]){
  GalNative.prototype.visualEvent.call(bridge,{hookActive:true,hookSource:'そうだね',hookSequence});
 }
 assert.deepEqual(pages,[{type:'visualPage',settled:true},{type:'visualPage',settled:true}]);
});

test('only opted-in engine profiles may probe a hidden dialog, and skip overrides that permission',()=>{
 const {GalNative}=require('../core/gal-native.cjs');
 const sent=[];
 const bridge={hooks:{},send:event=>sent.push(event),visualEvent:GalNative.prototype.visualEvent};
 for(const [engine,allowed] of [['bruns',true],['kirikiri',false],['unknown',false]]){
  bridge.visualEvent({gameProfile:{engine}});
  assert.deepEqual(sent.pop(),{type:'captureProfile',recovery:allowed});
 }
 bridge.visualEvent({type:'hookDialog',visible:false});
 bridge.visualEvent({type:'readerInput',skipHeld:true});
 assert.deepEqual(sent.pop(),{type:'visualActivity',paused:true,skip:true});
 bridge.visualEvent({hookActive:true,hookSource:'新しい台詞'});
 assert.equal(sent.some(e=>e.type==='visualPage'),false);
});
