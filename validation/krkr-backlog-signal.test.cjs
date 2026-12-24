// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* draw.backlogSignal for KiriKiri (the backlog channel, docs/hide-layers.md「Backlog channel」). KAG keeps its own flag for its message history
   page, MainWindow.historyShowing (KAG3: ファタモルガーナの館's system/MainWindow.tjs; Yuzusoft's KAG: live reflection in 千恋＊万花 2026-12-08).
   With the key on (control file '#backlog') native/krkrtext/script.inc follows that flag every tick and says ToMe_ENGINE_LOG engine=krkr
   ev=open|close once per change; HookBridge hands the line to its EngineInfo parser (hookEngineLog) and core/engine-log.cjs turns it into the
   engine's text-window signal, so the reader's line goes away under the backlog page (live 千恋＊万花 on main: the reader drew lines over it).
   The producer runs through the TJS adapter of engine-draw-krkr.test.cjs; the kernel is the real HookNative fed the bridge's stdout. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),Module=require('node:module'),vm=require('node:vm');
const {PassThrough}=require('node:stream'),{EventEmitter}=require('node:events');
const ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs'),{HookNative}=require('../core/hook-native.cjs');
/* a game with a seed of its own: the kernel and the engine diff, without the engine file's advice for a game nobody calibrated */
const {seeded}=require('./helpers/kirikiri-seeded.cjs');
const file=path.join(__dirname,'engine-draw-krkr.test.cjs'),source=fs.readFileSync(file,'utf8'),rig=new Module(file,module);
rig.filename=file;rig.paths=Module._nodeModulePaths(path.dirname(file));rig._compile(source.slice(0,source.indexOf("test('"))+'\nmodule.exports={harness,toJs,script};',file);
const {harness,toJs,script}=rig.exports;

/* the stand-in KAG gets the flag; the script's own 100 ms tick (st.vis) drives the watcher */
function producer(ctl){
 const h=harness({ctl});h.kag.historyShowing=false;
 const a=script.indexOf('st.vis=function'),b=script.indexOf('   /* the face the latest',a);assert.ok(a>0&&b>a);
 vm.runInContext(toJs(script.slice(a,b)),h.sandbox);
 Object.assign(h.st,{ctlTick:0,recs:[],shown:()=>1,trHide(){},fade(){},trSample(){},embTry(){},nameScan(){},trLinkScan(){},btnScan(){}});h.st.ctl();
 const tick=n=>{for(let i=0;i<n;i++)h.st.vis();};
 return {h,tick,logs:()=>h.reports.filter(r=>r.startsWith('ToMe_ENGINE_LOG '))};
}

test('the key reaches the control file as #backlog; the default profile writes nothing of it',()=>{
 const on=ED.settings(Profiles.apply(seeded(),{draw:{backlogSignal:true}},'test'));
 assert.equal(on.backlogSignal,true);assert.match(ED.krkrControlText(on,new Map()),/\r\n#backlog\r\n/);
 const off=ED.settings(seeded());
 assert.equal(Profiles.get(seeded(),'draw.backlogSignal',null),false);
 assert.ok(!('backlogSignal' in off));assert.doesNotMatch(ED.krkrControlText(off,new Map()),/backlog/);
 const writes=[];new ED.EngineDraw({profile:Profiles.apply(seeded(),{draw:{backlogSignal:true}},'test'),transport:{write:c=>writes.push(c),stop(){}}});
 assert.equal(writes.length,1,'a game that only wants the signal still gets its control file');
 /* 2026-12-22 a game no seed knows: the engine file advises the signal (core/profiles/engines/kirikiri.cjs uncalibrated) */
 assert.match(ED.krkrControlText(ED.settings(Profiles.profileFor({engine:'kirikiri'})),new Map()),/\r\n#backlog\r\n/);
});

test('KAG: the history page opened and closed is said once each, paging inside it says nothing; without the key nothing is said',()=>{
 const p=producer('#cfg roles=0 embed=0 zh=1\r\n#backlog\r\n');
 p.tick(3);assert.deepEqual(p.logs(),[]);
 p.h.kag.historyShowing=true;p.tick(1);assert.deepEqual(p.logs(),['ToMe_ENGINE_LOG engine=krkr ev=open']);
 p.tick(20);assert.equal(p.logs().length,1,'once while it stays up');
 p.h.kag.historyShowing=false;p.tick(1);assert.deepEqual(p.logs(),['ToMe_ENGINE_LOG engine=krkr ev=open','ToMe_ENGINE_LOG engine=krkr ev=close']);
 const q=producer('#cfg roles=0 embed=0 zh=1\r\n');q.h.kag.historyShowing=true;q.tick(10);assert.deepEqual(q.logs(),[],'kernel default: no signal');
 /* a game without the flag (not KAG) says nothing either */
 const r=producer('#cfg roles=0 embed=0 zh=1\r\n#backlog\r\n');delete r.h.kag.historyShowing;r.tick(10);assert.deepEqual(r.logs(),[]);
});

/* 2026-12-24, a KAGEX game of the cloud run: its history page never sets historyShowing, and the reader's line stood across it. KAGEX opens
   such pages as the window's dialog */
test('KAGEX, a game nobody calibrated: a page opened as the window\'s dialog is one too; a calibrated game is as before',()=>{
 const p=producer('#cfg roles=0 embed=0 zh=1\r\n#backlog\r\n#giveback\r\n');p.h.kag.currentDialog=undefined;
 p.tick(3);assert.deepEqual(p.logs(),[]);
 p.h.kag.currentDialog={};p.tick(3);assert.deepEqual(p.logs(),['ToMe_ENGINE_LOG engine=krkr ev=open']);
 p.h.kag.currentDialog=undefined;p.tick(3);assert.deepEqual(p.logs(),['ToMe_ENGINE_LOG engine=krkr ev=open','ToMe_ENGINE_LOG engine=krkr ev=close']);
 const q=producer('#cfg roles=0 embed=0 zh=1\r\n#backlog\r\n');q.h.kag.currentDialog={};q.tick(5);assert.deepEqual(q.logs(),[]);
});

test('KAG: the key leaving the control file while the history page is up says close once',()=>{
 const p=producer('#cfg roles=0 embed=0 zh=1\r\n#backlog\r\n');p.h.kag.historyShowing=true;p.tick(1);
 fs.writeFileSync(p.h.ctlFile,Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from('#cfg roles=0 embed=0 zh=1\r\n','utf16le')]));
 p.tick(10);assert.deepEqual(p.logs(),['ToMe_ENGINE_LOG engine=krkr ev=open','ToMe_ENGINE_LOG engine=krkr ev=close']);
 p.tick(10);assert.equal(p.logs().length,2);
});

test('the producer\'s lines through the real kernel: the reader\'s line goes under the backlog page and comes back after it',async t=>{
 const p=producer('#cfg roles=0 embed=0 zh=1\r\n#backlog\r\n');
 const out=new PassThrough(),child=Object.assign(new EventEmitter(),{stdout:out,stdin:{write:()=>true,on(){}},kill(){}});
 const dirs=['n-','h-','l-'].map(x=>fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),x)));t.after(()=>{for(const d of dirs)fs.rmSync(d,{recursive:true,force:true});});
 fs.writeFileSync(path.join(dirs[0],'HookBridge.exe'),'');for(const n of ['LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(dirs[1],n),'');
 const dialog=[];const h=new HookNative({native:dirs[0],hook:dirs[1],logs:dirs[2]},e=>{if(e.type==='hookDialog')dialog.push(e);},()=>child,()=>Date.now());
 clearInterval(h.timer);t.after(()=>{clearInterval(h.timer);clearTimeout(h.engineLog?.timer);});
 h.start({pid:process.pid,hwnd:'1',name:'SenrenBanka.exe',started:'1234567890123'});h.process=child;h.send=()=>{};h.trace=()=>{};
 /* HookBridge PagePipe: a ToMe_ENGINE_LOG line of the page DLL goes out as EngineInfo's {type:'hookEngineLog', line} */
 const bridge=async()=>{for(const line of p.logs().slice(sent))out.write(JSON.stringify({type:'hookEngineLog',line})+'\n');sent=p.logs().length;for(let i=0;i<3;i++)await new Promise(r=>setImmediate(r));};let sent=0;
 p.h.kag.historyShowing=true;p.tick(1);await bridge();
 assert.deepEqual(dialog.map(d=>[d.engine,d.visible,d.reason]),[['krkr',false,'backlog']]);
 p.h.kag.historyShowing=false;p.tick(1);await bridge();await new Promise(r=>setTimeout(r,400));
 assert.deepEqual(dialog.map(d=>[d.engine,d.visible]),[['krkr',false],['krkr',true]]);
});

test('wiring: the DLL forwards the line, HookBridge hands it to EngineInfo',()=>{
 const cpp=fs.readFileSync(path.join(__dirname,'..','native','krkrtext','KrkrText.cpp'),'utf8'),cs=fs.readFileSync(path.join(__dirname,'..','native','HookBridge.cs'),'utf8');
 assert.match(cpp,/wcsncmp\(text, L"ToMe_ENGINE_LOG ", 16\) == 0 && len < 64/);
 assert.match(cs,/if\(line\.StartsWith\("ToMe_ENGINE_LOG ",StringComparison\.Ordinal\)\)\{var log=EngineInfo\(line\);if\(log!=null\)Emit\(log\);continue;\}/);
});

/* what the kernel does with dialogue-stream lines while the backlog page is open is the backlog channel's: validation/backlog-open-no-read.test.cjs (#2096) */

test('KAG extended history: a standalone label layer follows the visible rows and restores on scroll, permission loss and close',()=>{
 const TP=require('../core/text-paths.cjs'),profile=Profiles.profileFor({engine:'kirikiri',user:{draw:{krkrBacklog:true}}});
 const p=producer(ED.krkrControlText(ED.settings(profile))),h=p.h;
 let hide=true;h.st.hideOn=()=>hide;
 const lines=['一行目','二行目','三行目'],H=new h.Layer(),M=new h.Layer();
 Object.assign(H,{parent:h.base,visible:true,left:12,top:20,width:800,height:540,dispLines:2,dataLines:3,
  dispStart:0,lineHeight:36,controlHeight:35,marginT:6,marginL:18,verticalView:false,everypage:false,
  messageLayer:M,getLine:i=>lines[i],getLineStart:i=>i===1?10:0});
 Object.assign(M,{parent:H,width:800,height:540,opacity:203,hitThreshold:256});
 const records=()=>h.reports.filter(l=>l.startsWith('ToMe_CHARS ')).map(TP.parseChars);
 h.kag.historyLayer=H;h.kag.historyShowing=true;p.tick(1);
 assert.equal(M.opacity,0);assert.equal(H.visible,true);assert.equal(M.hitThreshold,256);
 const reader=Object.assign(Object.create(HookNative.prototype),{state:{},drawLog(){},emit(){}});
 let sent=0;
 const rows=()=>{
  const reports=h.reports.filter(l=>l.startsWith('ToMe_CHARS '));
  for(const raw of reports.slice(sent))reader.charRects(raw);
  sent=reports.length;
  return Object.values(reader.state.hookGlyphExtras||{}).map(r=>[r.kind,r.text,...r.rects[0].slice(0,2)]);
 };
 assert.deepEqual(rows(),[['b','一行目',30,61],['b','二行目',40,97]]);
 p.tick(5);assert.equal(records().length,2);
 H.dispStart=1;p.tick(1);assert.deepEqual(records().slice(-2).map(r=>r.text),['二行目','三行目']);
 lines[2]='長'.repeat(40);p.tick(1);assert.deepEqual(rows(),[]);assert.equal(M.opacity,203);assert.equal(records().at(-1).text,'');
 H.everypage=true;H.repageLine=2;H.getPage=()=>['戻った','一頁'];H.getLineStart2=()=>8;
 p.tick(1);assert.equal(M.opacity,0);assert.deepEqual(records().slice(-2).map(r=>r.text),['戻った','一頁']);
 hide=false;p.tick(1);assert.equal(M.opacity,203);assert.equal(records().at(-1).id,'H:');
 hide=true;p.tick(1);assert.equal(M.opacity,0);
 h.kag.historyShowing=false;p.tick(1);assert.equal(M.opacity,203);
 h.kag.historyShowing=true;H.verticalView=true;p.tick(1);assert.equal(M.opacity,203);
 H.verticalView=false;p.tick(1);assert.equal(M.opacity,0);
 h.st.cfg={backlog:1};p.tick(1);assert.equal(M.opacity,203);
 assert.deepEqual(p.logs().map(l=>l.split('=').pop()),['open','close','open']);
});
