// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {UnityTextPath}=require('../core/text-paths-unity.cjs'),{HookNative}=require('../core/hook-native.cjs');
const {attach}=require('../core/text-paths-launch.cjs'),{PREFIX,SHA}=require('../core/unity-kemco-source.cjs');
const owner={pid:42,started:'638000000000000000'},text='実際の本文を受け取ります。';
const packet=(p,n=1)=>PREFIX+[p.kemco.scope,n,1,'full',SHA,owner.pid,owner.started,Buffer.from(text).toString('base64')].join('\t');
function rig(source){const p=new UnityTextPath(),hook={target:{...owner},state:{hookSequence:0},attachTextPath(s){this.textPath=s;},source(m){if(source)return source.call(this,m);Object.assign(this.state,{hookSequence:this.state.hookSequence+1,hookSource:m.text,hookSourceOrigin:m.origin});}};attach({path:'unity',session:p},hook);p.drawConfig({kemcoSprites:true});return {p,hook};}
test('production attach acknowledges only a new accepted source on the currently bound Unity session',()=>{
 const {p,hook}=rig();p.line(packet(p));assert.equal(hook.state.hookSource,text);assert.equal(p.blockSource({},owner),true);
 hook.textPath={};p.line(packet(p,2).replace('\t1\tfull','\t2\tfull'));assert.equal(p.blockSource({},owner),false);
});
test('old target, reused PID, stopped hooks and non-Unity paths cannot acquire source authority',()=>{
 for(const change of [h=>h.target={pid:41,started:owner.started},h=>h.target={...owner,started:'638000000000000001'},h=>h.disposed=true,h=>h.stopPending=Promise.resolve(),h=>h.stopError=Error('STOP')]){const {p,hook}=rig();change(hook);p.line(packet(p));assert.equal(p.kemco.current,null);assert.equal(hook.state.hookSequence,0);}
 const {p,hook}=rig();attach({path:'web',session:p},hook);p.line(packet(p));assert.equal(p.kemco.current,null);
});
test('duplicate prior receipts, origin mismatches, transformed text and reentrant rebinding do not grant a lease',()=>{
 const sources=[function(){},function(m){Object.assign(this.state,{hookSequence:1,hookSource:m.text,hookSourceOrigin:'live'});},function(m){Object.assign(this.state,{hookSequence:1,hookSource:m.text+'別',hookSourceOrigin:m.origin});},function(m){Object.assign(this.state,{hookSequence:1,hookSource:m.text,hookSourceOrigin:m.origin});this.target={pid:43,started:owner.started};}];
 for(const source of sources){const {p,hook}=rig(source);Object.assign(hook.state,{hookSource:text,hookSourceOrigin:'unity-kemco'});p.line(packet(p));assert.equal(p.kemco.current,null);}
});
test('actual HookNative source gate rejects late private copies and preserves ordinary fallback after a binding change',()=>{
 const {p}=rig();p.line(packet(p));const message={text,sourceName:'textrender'};
 const h=Object.assign(Object.create(HookNative.prototype),{target:{...owner},textPath:p,gamePid(){throw Error('NORMAL_FALLBACK');}});
 assert.doesNotThrow(()=>h.source(message));
 const old=p.kemco.current.token;let tagged;const capture=new UnityTextPath({onSource:m=>{tagged=m;return true;}});capture.drawConfig({kemcoSprites:true});capture.line(packet(capture));
 assert.ok(old);h.textPath=null;assert.doesNotThrow(()=>h.source({...tagged,sourceName:'textrender'}));
 assert.throws(()=>h.source(message),/NORMAL_FALLBACK/);h.textPath=p;h.target={pid:43,started:owner.started};assert.throws(()=>h.source(message),/NORMAL_FALLBACK/);
});
test('merged Unity stop revokes source authority and still waits for its socket to close',async()=>{
 const {EventEmitter}=require('node:events'),{p}=rig();p.line(packet(p));const sock=new EventEmitter();let ended='';sock.end=s=>{ended=s;queueMicrotask(()=>sock.emit('close'));};sock.destroy=()=>{};p.sock=sock;
 const stopped=p.stop();assert.equal(p.kemco.enabled,false);assert.match(ended,/HIDE 0/);await stopped;assert.equal(p.stopped,true);assert.equal(p.blockSource({},owner),false);p.line(packet(p,2));assert.equal(p.kemco.current,null);
});
test('from the component\'s first record on, menu and save screen text is neither the line nor hidden: no generic stream is taken',()=>{
 /* レイジングループ: 「読み込みますか？」 left its dialog on the load screen and came up at the bottom as a line (TextMesh.set_text was the dialogue stream) */
 const h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},()=>{},()=>{});h.trace=()=>{};
 const sent=[];h.process={stdin:{writable:true,write:s=>sent.push(JSON.parse(s))}};
 const taken=name=>!(h.bridgeProfile().autoSelectSkip||[]).some(r=>new RegExp(r).test(name)),streams=['TextMesh:TextMesh:UIText:t:g:String','String:String:String','UserHook1'];
 const p=new UnityTextPath();h.attachTextPath(p);p.drawConfig({kemcoSprites:true});
 assert.ok(streams.every(taken),'no component reported (another game, or the plugin is not in it): the ordinary route stays');
 sent.length=0;p.line(PREFIX+[p.kemco.scope,1,0,'gone',SHA,owner.pid,owner.started,''].join('\t'));
 assert.ok(!streams.some(taken));assert.equal(sent.filter(m=>m.type==='profile').length,1,'the running bridge hears it at once');
 p.line(PREFIX+[p.kemco.scope,2,0,'gone',SHA,owner.pid,owner.started,''].join('\t'));assert.equal(sent.filter(m=>m.type==='profile').length,1,'once, not with every record');
 p.negotiateKemco();assert.ok(streams.every(taken),'the plugin is gone: the ordinary route is back');assert.equal(sent.filter(m=>m.type==='profile').length,2);
 h.process=null;
});
/* 2026-12-23 (レイジングループ, learning mode: every line left the reader within two seconds while the game's own text stayed hidden) with no
   generic stream selected the bridge's heartbeat says hookActive:false; the component gives the line, so that does not retire it */
test('a line the component gave stays in the reader through the generic hook\'s idle heartbeats',async t=>{
 const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-kemco-beat-')),page={galStatus(){}};let child;
 for(const file of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(dir,file),'');
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../web/reader/modules/hook-reader.js'),'utf8'),{window:{__megulitChinese:page},document:{documentElement:{},body:{classList:{toggle(){}}},head:{append(){}},createElement:()=>({}),querySelectorAll:()=>[],querySelector:()=>null},Date,MutationObserver:class{observe(){}},setTimeout,clearTimeout,requestAnimationFrame(){}});
 const spawn=()=>{const c=child=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stdin:new PassThrough(),exitCode:null});c.stdin.on('data',()=>{});c.stdin.on('finish',()=>{if(c.exitCode===null){c.exitCode=0;c.emit('exit',0);c.emit('close',0);}});return c;};
 const h=new HookNative({native:dir,hook:dir,logs:dir},m=>page.galStatus(m),spawn);clearInterval(h.timer);h.trace=()=>{};t.after(()=>{h.stop();fs.rmSync(dir,{recursive:true,force:true});});
 h.configure({hookAutoStart:true,bindEnabled:true,hookProfile:'embed',hookHide:true},{bound:true,gameProcessId:owner.pid,gameStarted:owner.started,gameHwnd:'789',processName:'game'});
 const p=new UnityTextPath();attach({path:'unity',session:p},h);p.drawConfig({kemcoSprites:true});
 const beat=async()=>{child.stdout.write(JSON.stringify({type:'hookHeartbeat',processAttached:true,streamSelected:false,receivedText:false,hookActive:false})+'\n');await new Promise(r=>setImmediate(r));};
 p.line(packet(p));assert.equal(h.state.hookSource,text);
 await beat();await beat();
 assert.equal(h.state.hookActive,true);assert.equal(page.hookReaderStatus().chars,[...text].length,'the reader still shows the line');
});
/* 2026-12-23 (レイジングループ, live): on every fourth line or so the speaker's plate stayed empty. The script's strings beside the
   component (「りかこ」 and a piece of the line) passed for a two-option choice, and asking for that choice dropped the name */
test('the name the component gave stays drawn, and script strings beside it are no choice',()=>{
 const h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},()=>{},()=>{}),P=require('../core/profiles/index.cjs'),p=P.profileFor({});h.trace=()=>{};clearInterval(h.timer);
 h.profile={...p,draw:{...p.draw,kemcoSprites:true}};const located=[];h.locateChoices=o=>{located.push(o);h.setGlyphExtras({names:true,choices:o});};
 const names=()=>Object.values(h.state.hookGlyphExtras||{}).filter(v=>v.kind==='n').map(v=>v.text);
 const name={engine:'unity',role:'name',id:'Kname:0',line:7,hidden:true,sw:1600,sh:900,text:'りかこ',rects:[[262,513,39,54],[301,513,39,54],[340,513,39,54]],box:[262,513,117,54]};
 assert.equal(require('../core/web-ui-text.cjs').receive(h,name),true);assert.deepEqual(names(),['りかこ']);
 h.setGlyphExtras({names:true,choices:['りかこ','ノベルアドベンチャーゲーム']});assert.deepEqual(names(),['りかこ'],'the font layer\'s names go, not the component\'s');
 const path=new UnityTextPath();h.attachTextPath(path);path.drawConfig({kemcoSprites:true});path.line(PREFIX+[path.kemco.scope,1,0,'gone',SHA,owner.pid,owner.started,''].join('\t'));
 h.auxText({text:'りかこ\nVoice,-1\n20002_05,5\n',sourceName:'String:String:String'});h.auxText({text:'ノベルアドベンチャーゲームという',sourceName:'String:String:String'});
 assert.equal(h.choice||null,null,'no choice is collected');assert.deepEqual(located,[]);
 h.stop?.();
});
/* whether the original is hidden is decided once for every game (HookNative enable / disable: the hide switch, Alt+H, the floating box
   and the reading window, read mode); the component follows that message and has no say of its own */
test('the component hides and shows the original with the same message as every other game',()=>{
 const h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},()=>{},()=>{});h.trace=()=>{};clearInterval(h.timer);
 const toGame=[],toHook=[];h.process={stdin:{writable:true,write:s=>toHook.push(JSON.parse(s).type)}};
 const path=new UnityTextPath();h.attachTextPath(path);path.drawConfig({kemcoSprites:true});path.sock={write:s=>toGame.push(...s.split('\n').filter(l=>l.startsWith('HIDE ')))};
 const last=()=>toGame.at(-1);
 path.push();assert.equal(last(),'HIDE 0','nothing is hidden before the decision');
 h.send({type:'enable'});assert.equal(last(),'HIDE 1');h.send({type:'disable',reason:'user'});assert.equal(last(),'HIDE 0');
 assert.deepEqual(toHook.filter(t=>t==='enable'||t==='disable'),['enable','disable']);
 path.want('次の行');assert.equal(last(),'HIDE 0','a new line does not hide it again');h.process=null;
});
test('a line that comes back from under the game\'s menu is the line the reader has, not a repeat to drop',async t=>{
 /* レイジングループ（人狼村之谜）: MENU opened and closed on a line left the reader hidden, the same page refused every 100 ms */
 t.mock.timers.enable({apis:['setTimeout','setInterval']});let clock=1000,seq=0;const out=[];
 const h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>out.push(m),()=>{},()=>clock);h.trace=()=>{};h.target={...owner};
 const p=new UnityTextPath();p.kemco.now=()=>clock;attach({path:'unity',session:p},h);p.drawConfig({kemcoSprites:true});
 const say=(kind,text='',page=0)=>{clock+=100;p.line(PREFIX+[p.kemco.scope,++seq,page,kind,SHA,owner.pid,owner.started,Buffer.from(text).toString('base64')].join('\t'));};
 try{
  const line='『レイジングループ』は\nノベルアドベンチャーゲームでございます';
  say('full',line,7);assert.equal(h.state.hookSource,line);const at=h.state.hookSequence;
  for(let i=0;i<20;i++)say('gone');
  say('full',line,7);assert.equal(p.kemco.current?.accepted,true,'accepted at once');
  assert.equal(h.state.hookSequence,at,'the same line, not a new one');assert.equal(h.state.hookSource,line);
  say('gone');say('full','次の台詞でございます。',8);assert.equal(h.state.hookSource,'次の台詞でございます。');assert.ok(h.state.hookSequence>at);
 }finally{await p.stop();await h.stop();}
});
/* 2026-12-26 (レイジングループ, first launch): the bridge took no stream, but the reader's own ranking did, on the save list */
test('hiding starts without a generic stream: the save list\'s text setter is not picked as the dialogue; a stream the user picked stays',()=>{
 const {HookControl}=require('../core/hook-control.cjs'),setter={id:'t',name:'TextMesh:TextMesh:UIText:t:g:String',code:'EXHMF2@TextMesh:set_text:JIT:UNITY',sample:'「（ぺこり）」……',selected:false,embeddable:true};
 const run=(hooks,threads)=>{const picked=[],h={preferences:{hookHide:true,hookFast:true},state:{gameProcessId:7,gameStarted:'t',bound:true},save(v){this.preferences=v;},send(){},hooks:{state:{hookThreads:threads},select:id=>picked.push(id),probeHide(){},...hooks}};
  const c=new HookControl(h,()=>0);c.plan='read';c.running=true;c.status=()=>{};c.apply();const plan=c.plan;c.apply();return {plan,prefers:h.hooks.preferredThread,picked};};
 for(const threads of [[],[setter],[{...setter,selected:true}]])assert.deepEqual(run({kemcoOwnsText:true},threads),{plan:'embed',prefers:undefined,picked:[]});
 assert.equal(run({},[setter]).prefers,'t','another Unity game takes it as before');
 assert.equal(run({kemcoOwnsText:true,manualThread:'t'},[setter]).prefers,'t');
});
test('the backlog\'s 「戻る」 button, read off the picture, is not a line of a game whose component tells every line',()=>{
 /* レイジングループ: with the backlog open the component shows no page, and the button's caption stood there translated */
 const read=profile=>{const h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},()=>{},()=>{}),got=[];h.trace=()=>{};h.source=m=>got.push(m.text);h.profile=profile;
  h.ocrLine({source:'ocr',id:1,visible:true,text:'戻る',rows:[{text:'戻る',x:150,y:640,w:80,h:40}],sw:1600,sh:900});if(h.ocr){clearTimeout(h.ocr.timer);for(const it of h.ocr.shown.values())it.changedAt=-1e9;h.ocrFlush();}h.stop();return got;};
 assert.deepEqual(read({source:{}}),['戻る'],'a game without the component is read as before');
 assert.deepEqual(read(require('../core/profiles/engines/kemco.cjs').uncalibrated),[]);
});
