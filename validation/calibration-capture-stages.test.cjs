// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-03 (owner, test pack combined-1203b, ひぐらしのなく頃に奉 綿流し編): 校准当前句 ended 「本次校准未完成，已恢复阅读」. hook-events of that run
   has `replacement paused for baseline` at 08:17:04.714 and `replacement resumed` at 08:17:12.792 with no `manual calibration` line in
   between: the probe did not answer within the 8 s it is given and nothing said where the time went. Reproduced once on the same
   game: the probe was waiting for the Windows.Graphics.Capture helper, which took 0.4 to 0.6 s most times and 2 to 23 s a few.
   The log now names how far the helper got, also when no answer comes. The real GameStyleSync runs; the probe process is a
   stand-in that answers (or does not) like the real one, and the stage file is written as the helper writes it. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const {GameStyleSync}=require('../core/game-style-sync.cjs'),Profiles=require('../core/profiles/index.cjs');
const LINE='その時、階下からのお袋の呼び声がようやく耳に入った。';
/* what the helper wrote on that game's window in a normal read (ms since the helper process was created), and the probe's own line */
const STAGES=['launch 47','device 357','item 412','session 450','frame 455','copied 462','closed 467','saved 651','done 652','caller 688'];
function rig(t,profile){
 t.mock.timers.enable({apis:['setTimeout']});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-capture-stages-')),logs=path.join(dir,'logs');fs.mkdirSync(logs);fs.writeFileSync(path.join(dir,'GameStyleProbe.exe'),'fixture');
 const child=new EventEmitter();child.stdout=new PassThrough();child.stdin=new PassThrough();child.kill=()=>{child.killed=true;child.emit('exit',0);};
 const requests=[];child.stdin.on('data',d=>{for(const l of String(d).split('\n'))if(l.trim())requests.push(JSON.parse(l));});
 const events=[],lines=[],style=new GameStyleSync({native:dir,config:dir,logs},m=>events.push(m),()=>child);
 style.trace=m=>lines.push(m);style.gameProfile=profile;
 const state={bound:true,gameProcessId:123,gameStarted:'1',gameHwnd:'456'};
 style.configure({autoGameStyle:true},state);style.observe(LINE);
 t.after(()=>{style.stop();child.stdout.end();child.stdin.end();fs.rmSync(dir,{recursive:true,force:true});});
 const start=manual=>{style.calibrating=true;style.automatic=!manual;style.begin('text');style.request(true);};
 return {style,events,lines,requests,child,logs,start,states:()=>events.filter(m=>m.gameStyleState).map(m=>m.gameStyleState)};
}
const flush=()=>new Promise(done=>setImmediate(done));
const HIGURASHI=Profiles.profileFor({exeSha256:'ddccddb5679519199196854fe5020c73c79bcceceb3125c674dc1bfbbcbbb75c'});

test('a calibration the user starts on a WGC-read game: the log line of the read says what the capture helper spent its time on',async t=>{
 const r=rig(t,HIGURASHI);r.start(true);await flush();
 const request=r.requests[0];assert.equal(request.manual,true);assert.equal(request.windowPicture,'wgc');
 assert.equal(request.captureStages,path.join(r.logs,'calibration-capture-stages.txt'),'the probe is told where the helper writes its stages');
 fs.writeFileSync(request.captureStages,STAGES.join('\n')+'\n');
 r.child.stdout.write(JSON.stringify({id:request.id,capture:'wgc',elapsedMs:912.4,result:{valid:true,width:1280,height:720,inkLeft:232,inkTop:596,inkHeight:27,ocrRows:['raw そ の 時'],style:{x:18.1,y:82.7,width:48,japaneseSize:30,textColor:'#ffffff'}}})+'\n');await flush();
 const line=r.lines.find(l=>l.startsWith('manual calibration window'));
 assert.ok(line,'the read is logged');
 assert.match(line,/capture=wgc frame=1280x720/);
 assert.match(line,/ helper=\[launch 47, device 357, item 412, session 450, frame 455, copied 462, closed 467, saved 651, done 652, caller 688\]/);
 assert.match(line,/ probeMs=912$/);
 assert.ok(r.states().includes('measured'));
});
test('no answer within 8 s: a log line says so and how far the helper got (the 08:17:04 run had nothing between pause and give-up)',async t=>{
 const r=rig(t,HIGURASHI);r.start(true);await flush();
 const request=r.requests[0];
 /* the helper is alive but slow: created, 2.1 s to its first line, the device at 6.4 s, then the 8 s are over */
 fs.writeFileSync(request.captureStages,'launch 2100\ndevice 6400\n');
 t.mock.timers.tick(8000);await flush();
 assert.deepEqual(r.lines.filter(l=>l.startsWith('manual calibration')),['manual calibration window no answer within 8000 ms helper=[launch 2100, device 6400]']);
 assert.equal(r.states().at(-1),'timeout','the calibration ends as before');assert.equal(r.child.killed,true);
});
test('no answer and the helper never wrote a stage: the line says the helper was not started',async t=>{
 const r=rig(t,HIGURASHI);r.start(true);await flush();
 t.mock.timers.tick(8000);await flush();
 assert.deepEqual(r.lines.filter(l=>l.startsWith('manual calibration')),['manual calibration window no answer within 8000 ms helper=[not started]']);
});
test('a stage file left by an earlier read is not taken for this one',async t=>{
 const r=rig(t,HIGURASHI);fs.writeFileSync(path.join(r.logs,'calibration-capture-stages.txt'),'launch 30\ndone 500\n');
 r.start(true);await flush();
 assert.equal(typeof r.requests[0].captureStages,'string');
 assert.equal(fs.existsSync(r.requests[0].captureStages),false,'removed before the probe is asked');
});
test('only stage lines are logged: anything else in the file is left out',async t=>{
 const r=rig(t,HIGURASHI);r.start(true);await flush();const request=r.requests[0];
 fs.writeFileSync(request.captureStages,'launch 40\nC:\\Users\\someone\\secret 1\n<script>\nframe 400\n');
 r.child.stdout.write(JSON.stringify({id:request.id,capture:'wgc',result:{valid:false,reason:'source-not-found',width:1280,height:720,ocrRows:[]}})+'\n');await flush();
 assert.match(r.lines.find(l=>l.startsWith('manual calibration window')),/ helper=\[launch 40, frame 400\]$/);
});
test('a game read through the window DC, and an automatic read, name no stage file (as before)',async t=>{
 const dc=rig(t,Profiles.profileFor({engine:'kirikiri'}));dc.start(true);await flush();
 assert.equal(dc.requests[0].windowPicture,'dc');assert.equal('captureStages' in dc.requests[0],false);
 dc.child.stdout.write(JSON.stringify({id:dc.requests[0].id,capture:'window-dc',result:{valid:false,reason:'source-not-found',width:1280,height:720,ocrRows:[]}})+'\n');await flush();
 assert.doesNotMatch(dc.lines.find(l=>l.startsWith('manual calibration window')),/helper=/);
});
