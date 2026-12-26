// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-14 (owner, WHITE ALBUM2（白色相簿2）序章: 「沉浸式自动隐藏megulit文本怎么又开始不隐藏了」). With immersion on and the default
   detection (the game's wait marker), the prologue's text went away after a click and the white screen, then the 序章 title card,
   kept MeguLit's line. The wait-marker probe reads the bridge's observation frames only, and since #1562 those were one per page and
   four after an input: never two pictures of the marker in a row, so no marker was ever reported and nothing hid the layer.
   The replay runs the bridge's frame plan on the real capture schedule (validation/helpers/MarkerWatchReplay.cs) and hands the
   marker reports to the reader's immersion (core/immersion.cjs) the way services/reader.cjs does. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {Immersion}=require('../core/immersion.cjs');

let exe='';
test.before(()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-marker-watch-'));exe=path.join(dir,'replay.exe');
 execFileSync(path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),
  ['/nologo','/out:'+exe,path.join(__dirname,'../native/CaptureSchedule.cs'),path.join(__dirname,'helpers/MarkerWatchReplay.cs')],{windowsHide:true});
});
test.after(()=>{try{fs.rmSync(path.dirname(exe),{recursive:true,force:true});}catch{}});
const replay=mode=>{const out=execFileSync(exe,[mode],{windowsHide:true,encoding:'utf8',timeout:20000}).trim();
 const [,before,after]=/^frames:(\d+)\/(\d+)/.exec(out);
 return {before:+before,after:+after,events:[...out.matchAll(/(present|gone)@(\d+)/g)].map(m=>({present:m[1]==='present',at:+m[2]}))};};

/* the reader side of one line: the line at 0 ms, the marker reports, the player's click at 4000 ms (readerInput complete) */
function reader(events,{clickAt=4000,end=7000}={}){
 let t=0;const shown=[];const im=new Immersion(m=>{if(typeof m.dialogVisible==='boolean'&&!m.choiceOnly)shown.push({at:t,visible:m.dialogVisible});},()=>t);
 im.configure({immersion:true,dialogDetection:'marker'});im.bind('wa2|1|1');
 im.source('黒く汚れ、ぐちゃぐちゃに踏み潰された泥のように。','leaf','');
 const queue=[...events];
 for(t=0;t<=end;t+=16){
  while(queue.length&&queue[0].at<=t)im.marker(queue.shift().present);
  if(t===clickAt)im.input();
  im.tick();
 }
 return shown;
}

test('marker detection: after the click that ends a line, MeguLit\'s line hides once the game\'s wait marker is gone',()=>{
 const {events}=replay('marker');
 assert.ok(events.some(e=>e.present&&e.at<4000),'the wait marker on screen before the click is reported: '+JSON.stringify(events));
 const shown=reader(events);
 assert.deepEqual(shown.filter(s=>s.at<4000),[],'the line stays while the player reads it');
 const hide=shown.find(s=>s.visible===false);
 assert.ok(hide,'the line is hidden after the dialogue left the screen: '+JSON.stringify({events,shown}));
 assert.ok(hide.at>4000&&hide.at<=5500,'hidden within 1.5 s of the click, at '+hide.at+' ms');
});

test('a slow marker feed hides within 1.5 s after advance but tolerates a blink without input',()=>{
 const {events}=replay('slow');
 const hidden=reader(events).find(s=>!s.visible);
 assert.ok(hidden&&hidden.at>=4600&&hidden.at<=5500,'stale line after advance with slow captures: '+JSON.stringify({events,hidden}));
 const blink=replay('blink').events;
 assert.ok(blink.some(e=>e.present&&e.at<4000),'the marker was visible before the blink');
 assert.deepEqual(blink.filter(e=>!e.present&&e.at>=4000),[],'a blink while reading still needs six misses');
});

test('a new line or a bouncing marker cancels the post-click hide before it fires',()=>{
 for(const next of ['marker','line']){
  let t=0;const shown=[];
  const im=new Immersion(m=>shown.push(m.dialogVisible),()=>t);
  im.configure({immersion:true,dialogDetection:'marker'});im.bind('game');
  im.source('前の台詞','hook');t=800;im.marker(true);t=4000;im.input();
  t=4300;im.marker(false);t=4880;im.tick();
  if(next==='marker')im.marker(true);else im.source('次の台詞','hook');
  t=5700;im.tick();
  assert.deepEqual(shown,[],next);
 }
});

test('the steady marker watch costs at most one frame per 100 ms, and nothing extra when no marker probe wants pictures',()=>{
 const watched=replay('marker');
 assert.ok(watched.before<=41,'frames while the line sits: '+watched.before);
 const plain=replay('none');
 assert.equal(plain.before,1,'a page without a marker probe keeps one frame');
 assert.ok(plain.after<=4,'an input without a marker probe keeps four frames: '+plain.after);
 assert.deepEqual(plain.events.filter(e=>e.present),[]);
});

test('the bridge takes its probe frames through the plan, marker watch frames included',()=>{
 const bridge=fs.readFileSync(path.join(__dirname,'../native/GalWindowBridge.cs'),'utf8');
 assert.ok(/ProbeFrames\.Take\(epoch,recovery,!options&&WaitMarker!=null&&WaitMarker\.WantsPicture\|\|looking,DateTime\.UtcNow,/.test(bridge),'ObserveWindow asks the plan for its frame, for the marker or the scene probe');
 assert.ok(/schedule\.Run\(use,delegate\{/.test(bridge),'the frame is taken for the use the plan chose');
});

// The game was on a black title card for this pulse. There was no new hook
// line for another 13.7 s. A temporary marker must not bring back the old line.
test('an advance followed by a short marker pulse stays hidden until the next source',()=>{
 let t=0;const shown=[];
 const im=new Immersion(m=>shown.push([t,m.dialogVisible]),()=>t);
 im.configure({immersion:true,dialogDetection:'marker'});im.bind('game');
 im.input();t=200;im.source('前の台詞','hook');t=1000;im.marker(true);
 t=10969;im.input();t=11174;im.marker(false);t=11774;im.tick();
 t=26922;im.marker(true);
 for(;t<27852;t+=10)im.tick();
 im.marker(false);t=41540;im.tick();
 assert.deepEqual(shown,[[11774,false]]);
 t=41541;im.source('次の台詞','hook');t+=100;im.marker(true);im.tick();
 assert.deepEqual(shown,[[11774,false],[41641,true]]);
});

test('returning to the current line after hover, reading or a sustained marker still works',()=>{
 for(const why of ['hover','reading','marker']){
  let t=0;const shown=[];
  const im=new Immersion(m=>shown.push(m.dialogVisible),()=>t);
  im.configure({immersion:true,dialogDetection:'marker'});im.bind('game');
  im.source('同じ台詞','hook');t=500;im.marker(true);t=3000;
  if(why!=='hover')im.input();
  im.marker(false);t+=why==='hover'?8000:600;im.tick();
  assert.deepEqual(shown,[false],why);
  t+=why==='marker'?3000:100;
  if(why==='reading')im.reading();else im.marker(true);
  if(why==='marker'){assert.deepEqual(shown,[false]);t+=1500;im.tick();}
  assert.deepEqual(shown,[false,true],why);
 }
});

/* 2026-12-26 (千恋＊万花（千恋万花）, a new install on a slow PC): the box stood empty for 5 s and more. The times are from that log */
function reading(steps,end){
 let t=0;const shown=[];const im=new Immersion(m=>{if(typeof m.dialogVisible==='boolean'&&!m.choiceOnly)shown.push([t,m.dialogVisible]);},()=>t);
 /* the engine's own report of the line in its text window, the way the reader service asks for it */
 const {OverlayPlacement}=require('../core/overlay-placement.cjs'),place=Object.assign(Object.create(OverlayPlacement.prototype),{engineSeen:true,goneId:'',current:null});
 im.enginePlaced=text=>place.placedText(text);
 im.places=text=>{place.current={id:'krkr:'+t,engine:'krkr',text};};
 im.configure({immersion:true,dialogDetection:'marker'});im.bind('senren|1|1');
 for(;t<=end;t+=10){for(const [at,what,value] of steps)if(at===t)im[what](...(what==='source'?[value,'krkr']:[value]));im.tick();}
 return shown;
}
test('the last line\'s wait marker leaving late does not take the new line away; the next click that leaves it still does',()=>{
 const steps=[[1000,'input'],[1200,'places','あの、すみません。'],[1300,'source','あの、すみません。'],[2300,'marker',true],
  [10000,'input'],[10200,'places','ありがとうございます。'],[10500,'source','ありがとう　ございます。'],[11120,'marker',false],[20000,'marker',true],[45000,'input'],[45200,'marker',false]];
 const shown=reading(steps,48000);
 assert.deepEqual(shown.filter(([at])=>at<45000),[],'the line stays for as long as it is read: '+JSON.stringify(shown));
 assert.deepEqual(shown.map(([,v])=>v),[false],'the click that ends it hides it');
 assert.ok(shown[0][0]<=46500,'within 1.5 s: '+shown[0][0]);
});
/* 2026-12-26, the same game: its settings page writes a sample sentence. It came like a new line and stood over the page's buttons */
test('a text the engine did not put in its text window (the settings page\'s sample) goes with the marker, as before',()=>{
 const shown=reading([[1000,'input'],[1200,'places','あの、すみません。'],[1300,'source','あの、すみません。'],[2300,'marker',true],
  [10000,'input'],[10430,'source','サンプルテキストです。'],[11000,'marker',false]],20000);
 assert.deepEqual(shown.map(([,v])=>v),[false]);assert.ok(shown[0][0]<=11700,'at '+shown[0][0]);
});
/* 2026-12-27, the installed 1.4.47 with 文字显示 = 阅读窗口: no places from the engine; the times are from that log */
test('without the engine\'s places too, a line\'s own marker leaving after the click that brought it keeps the line',()=>{
 const steps=[[1000,'input'],[1200,'source','前の台詞'],[2300,'marker',true],[8380,'input'],[8460,'source','運転手が言葉を続ける。'],[9600,'marker',true],[10700,'marker',false]];
 assert.deepEqual(reading(steps,60000),[],'nobody clicked: the line stays');
 const shown=reading([...steps,[20000,'marker',true],[30000,'input'],[30200,'marker',false]],33000);
 assert.deepEqual(shown.map(([,v])=>v),[false],'the click that ends it hides it');assert.ok(shown[0][0]<=31500,'at '+shown[0][0]);
});
test('one click that was not seen is not the game\'s auto mode: the line stays; two lines without a click are',()=>{
 const steps=[[1000,'input'],[1300,'source','一つ目。'],[2300,'marker',true],[10200,'places','電車を降りて、駅前で'],[10500,'source','電車を降りて、駅前で'],[16300,'marker',false]];
 assert.deepEqual(reading(steps,60000),[]);
 const auto=reading([...steps,[16900,'places','三つ目。'],[17000,'source','三つ目。'],[18000,'marker',true],[22000,'marker',false]],60000);
 assert.deepEqual(auto,[[30000,false]]);
});
