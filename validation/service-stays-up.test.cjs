// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
process.env.MEGULIT_RELAY_BASE??='off';
/* #2832, #2891: 「MeguLit 断开」 while playing. The service is one Node process: an 'error' event without a listener, a throw in a timer or a
   rejected promise nobody waits for ends it, and with it the window. node --test fails a test on the same three things, so each test here
   makes one start, write or cleanup fail and asserts what the player gets instead.
   How a Windows refusal reaches us (Node, child_process): a missing or refused file is an 'error' event; every other one (no memory left,
   a damaged program: ENOMEM, UNKNOWN) is thrown by spawn itself. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {EventEmitter}=require('node:events'),{createHash}=require('node:crypto'),childProcess=require('node:child_process');
const turn=()=>new Promise(r=>setImmediate(r));
const settled=async()=>{for(let i=0;i<20;i++)await turn();};
const refused=code=>Object.assign(Error('spawn '+code),{code,syscall:'spawn'});
function temp(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-stays-up-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100}));return dir;}
function env(t,values){for(const [key,value]of Object.entries(values)){const before=process.env[key];process.env[key]=value;t.after(()=>{if(before===undefined)delete process.env[key];else process.env[key]=before;});}}
const quiet=t=>t.mock.method(console,'warn',()=>{});
const exeBytes=()=>{const pe=Buffer.alloc(4096);pe.write('MZ',0,'latin1');pe.writeUInt32LE(0x80,0x3c);pe.write('PE\0\0',0x80,'latin1');pe.writeUInt16LE(0x14c,0x84);return pe;};

/* ---- the game ---- */
function gameLaunch(t,code){
 const root=temp(t),exe=path.join(root,'game','fixture.exe');fs.mkdirSync(path.dirname(exe));fs.writeFileSync(exe,exeBytes());
 const {Library}=require('../core/library.cjs'),library=new Library({root,config:path.join(root,'config')});
 library.state={...library.state,games:[{key:'k',title:'Fixture',dir:path.dirname(exe),exe,variants:[]}]};
 library.localeInstance={root,processes:async()=>[],launch:async()=>({})};
 const opened=[];t.mock.method(require('../services/game-process.cjs'),'shellOpen',async(_root,file)=>{opened.push(file);});
 const spawnFails=()=>{const child=new EventEmitter();child.unref=()=>{};setImmediate(()=>child.emit('error',refused(code)));return child;};
 t.mock.method(childProcess,'spawn',spawnFails);
 /* game-readiness.cjs takes spawn when it is loaded */
 const id=require.resolve('../services/game-readiness.cjs');delete require.cache[id];t.after(()=>{delete require.cache[id];});
 return {library,exe,opened};
}
test('a game Windows cannot start is an error of that launch',async t=>{
 const {library,opened}=gameLaunch(t,'ENOENT');
 await assert.rejects(library.launch('k',undefined,{localeJapanese:false}),{message:'GAME_LAUNCH_FAILED',detail:'ENOENT'});
 await settled();assert.deepEqual(opened,[]);
});
test('a game that needs administrator rights is started through the Windows prompt',async t=>{
 const {library,exe,opened}=gameLaunch(t,'EACCES');
 assert.equal((await library.launch('k',undefined,{localeJapanese:false})).name,'fixture');
 await settled();assert.deepEqual(opened,[exe]);
});

/* ---- the two helpers started from timers during play ---- */
test('the hook bridge cannot be started: the reader says so and tries again later',t=>{
 const native=temp(t);for(const name of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(native,name),'');
 const {HookNative}=require('../core/hook-native.cjs'),said=[];let starts=0;
 const hook=new HookNative({native,hook:native,logs:path.join(native,'logs')},m=>said.push(m),()=>{starts++;throw refused('ENOMEM');});t.after(()=>hook.stop());
 hook.start({pid:process.pid,hwnd:'1',name:'fixture',started:'133800000000000000'});
 assert.equal(starts,1);assert.ok(hook.retryAt>Date.now(),'another try is due');
 assert.match(said.map(m=>m.hookMessage||'').join('\n'),/Hook 连接组件无法启动（ENOMEM）/);assert.equal(hook.state.hookActive,false);
});
test('the style helper cannot be started: the style is reported unavailable',t=>{
 const native=temp(t);fs.writeFileSync(path.join(native,'GameStyleProbe.exe'),'');
 const {GameStyleSync}=require('../core/game-style-sync.cjs'),said=[];
 const sync=new GameStyleSync({native},m=>said.push(m),()=>{throw refused('ENOMEM');});t.after(()=>sync.stop());
 assert.equal(sync.start(),false);assert.equal(said.at(-1).gameStyleState,'unavailable');assert.ok(!sync.child);
});
test('a helper that ends while a line is on its way to it does not take the service along',t=>{
 const root=temp(t),child=()=>Object.assign(new EventEmitter(),{stdin:Object.assign(new EventEmitter(),{write(){},end(){}}),stdout:Object.assign(new EventEmitter(),{setEncoding(){}})});
 const {CaptureCompositor}=require('../services/capture-compositor.cjs'),exe=path.join(root,'compositor.exe');fs.writeFileSync(exe,'');
 const compositor=child();assert.equal(new CaptureCompositor({root,exe,spawn:()=>compositor}).start({hwnd:1}),true);
 compositor.stdin.emit('error',Object.assign(Error('write EPIPE'),{code:'EPIPE'}));
 const cold=child();let finish;
 require('../services/background-games.cjs').capture({helper:'helper.exe',exe:path.join(root,'g.exe'),game:{}},['','','','1'],()=>{},{execute:(_file,_args,_options,done)=>{finish=done;return cold;}});
 cold.stdin.emit('error',Object.assign(Error('write EPIPE'),{code:'EPIPE'}));finish(null,'done');
});

/* ---- the voice ---- */
test('the voice model is checked piece by piece, never read into memory whole',async t=>{
 const root=temp(t);env(t,{APPDATA:root});
 const manifest=require('../core/speech-model.json'),data=Buffer.from('synthetic model'),name='fixture.safetensors',files=manifest.files;
 manifest.files=[{name,size:data.length,sha256:createHash('sha256').update(data).digest('hex')}];t.after(()=>{manifest.files=files;});
 const target=path.join(root,'AivisSpeech-Engine/BertModelCaches/models--'+manifest.repository.replace('/','--'),'snapshots',manifest.revision,name);
 fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,data);
 /* the cache as Hugging Face leaves it: a link to the file (making a real one takes administrator rights) */
 const lstat=fs.lstatSync;t.mock.method(fs,'lstatSync',(file,...rest)=>{const stat=lstat(file,...rest);if(String(file)===target)stat.isSymbolicLink=()=>true;return stat;});
 const read=fs.readFileSync;t.mock.method(fs,'readFileSync',(file,...rest)=>{if(String(file).includes(name))throw RangeError('Array buffer allocation failed');return read(file,...rest);});
 await require('../core/speech-setup.cjs').prepareSpeechModel();
 t.mock.restoreAll();assert.deepEqual(fs.readFileSync(target),data);
});
test('no memory to start the voice engine: the voice says so, and the next words do not try again',async t=>{
 const root=temp(t),exe=path.join(root,'run.exe');env(t,{APPDATA:root});fs.mkdirSync(path.join(root,'logs'));fs.mkdirSync(path.join(root,'cache'));fs.writeFileSync(exe,'');
 const Memory=require('../core/memory-pressure.cjs');Memory._reset();t.after(()=>Memory._reset());let starts=0;
 const {Services}=require('../core/services.cjs'),services=new Services(root,{exe,prepare:async()=>{},killTree:async()=>{},portOpen:async()=>false,fetch:async()=>({ok:false}),spawn:()=>{starts++;throw refused('ENOMEM');}});t.after(()=>services.stop());
 await assert.rejects(services.ensureSpeech(),{code:'SPEECH_OUT_OF_MEMORY'});assert.equal(starts,1);
 await assert.rejects(services.ensureSpeech(undefined,true,{background:true}),{code:'SPEECH_OUT_OF_MEMORY'});assert.equal(starts,1);
});

/* ---- work in the background nobody waits for ---- */
test('the library is busy when the works are looked up: the look-up is left for the next time',async t=>{
 quiet(t);const root=temp(t),store=require('../services/store.cjs'),db=store.openStore(root);
 db.prepare('INSERT INTO games(id,title,original,hidden_at) VALUES(?,?,?,?)').run('a','星の約束',JSON.stringify({library:{vndbId:'v900001'}}),null);
 const metadata=require('../services/game-metadata.cjs'),options={fetcher:async()=>({ok:true,json:async()=>({results:[]})}),openStore:()=>{throw Error('database is locked');}};
 assert.ok(metadata.refreshInBackground(db,root,()=>{},options));await settled();
 assert.equal(metadata.pending(db,root),false);assert.ok(metadata.refreshInBackground(db,root,()=>{},options),'asked again');await settled();db.close();
});
test('the drive is full: the download ends with its reason and the next one starts',async t=>{
 quiet(t);const root=temp(t),{Downloads}=require('../services/remote-games/downloads.cjs'),downloads=new Downloads(root,async()=>{throw Error('unused');});
 const job=id=>({id,name:id+'.7z',base:path.join(root,'games'),status:'queued',received:0,total:0}),ran=[];downloads.jobs=[job('b'),job('a')];
 const full=()=>Object.assign(Error('no space left on device'),{code:'ENOSPC'});
 downloads.run=async j=>{ran.push(j.id);throw full();};downloads.save=()=>{throw full();};
 downloads.pump();await settled();
 assert.deepEqual(ran,['a','b']);assert.deepEqual(downloads.jobs.map(j=>[j.status,j.reason]),[['error','HOSTED_SPACE'],['error','HOSTED_SPACE']]);
});
test('a failed Japanese-original job whose files are still held keeps its reason',async t=>{
 quiet(t);const root=temp(t),{FetchJobs}=require('../services/japanese-fetch.cjs'),jobs=new FetchJobs(root),row={id:'g',executable:path.join(root,'game.exe')};
 jobs.options.set('g',[{candidateId:'c',file:path.join(root,'gone.zip')}]);
 t.mock.method(fs.promises,'rm',async()=>{throw Object.assign(Error('resource busy'),{code:'EBUSY'});});
 await jobs.handle(null,row,{action:'jp_fetch_start',candidateId:'c'},async()=>{});for(let i=0;i<500&&jobs.jobs.get('g').running;i++)await turn();await settled();
 assert.equal((await jobs.handle(null,row,{action:'jp_fetch_status'},async()=>{})).status,'error');t.mock.restoreAll();
});
test('the library cannot be opened for a novel download: that download fails',async t=>{
 const root=temp(t),store=require('../services/store.cjs'),id=require.resolve('../services/novel/source/downloads.cjs');
 t.mock.method(store,'openStore',()=>{throw Error('database is locked');});delete require.cache[id];t.after(()=>{delete require.cache[id];});
 const downloads=require(id),ctx={root,runtime:{},web:{}};t.after(()=>downloads.forget(root));
 downloads.dispatch({operation:'start',task:{kind:'catalog',title:'fixture'}},ctx);await settled();
 const {tasks:[task],active}=downloads.dispatch({operation:'list'},ctx);
 assert.equal(task.phase,'failed');assert.ok(task.error);assert.equal(active,0);
});
test('Windows cannot start a background helper: the game is marked failed and the queue goes on',{skip:process.platform!=='win32'},async t=>{
 const root=temp(t),dir=temp(t),out=temp(t),executable=path.join(dir,'game.exe');fs.writeFileSync(executable,exeBytes());env(t,{MEGULIT_SCN_CAPTURE:out});
 const voice=require('../services/voice-cold.cjs');voice.consider.anyPlatform=true;t.after(()=>{voice.consider.anyPlatform=false;});
 voice._setRunner(()=>{throw refused('ENOMEM');},()=>false);
 const result=new Promise(resolve=>{const off=voice.onDone((_job,word)=>{off();resolve(word);});});
 assert.equal(voice.consider(root,{executable,dir,engine:'kirikiri'},['a001']),true);assert.equal(await result,'failed');
});
test('Windows cannot start the picture decoder: the card wall still answers',async t=>{
 const root=temp(t),wall=require('../services/card-wall.cjs'),cg=require('../services/game-cg.cjs'),dir=path.join(root,'game'),exe=path.join(dir,'game.exe');
 for(const sub of ['savedata','image/evcg'])fs.mkdirSync(path.join(dir,sub),{recursive:true});fs.writeFileSync(exe,'');fs.writeFileSync(path.join(dir,'image/evcg/ev101a.png'),'picture');
 fs.writeFileSync(path.join(dir,'savedata/datasu.ksd'),Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from('%[ "cg_EV101A" => 1 ]','utf16le')]));assert.ok(cg.scan(exe).items.has('ev101a'));
 let child;t.mock.method(childProcess,'spawn',()=>child=Object.assign(new EventEmitter(),{pid:undefined,unref(){}}));
 const db={prepare:()=>({get:()=>({id:'g1',title:'sample',executable:exe}),all:()=>[]})};
 wall.handle(db,root,{action:'cards_pending',gameId:'g1'});assert.ok(child,'the decoder was asked for');
 child.emit('error',refused('EACCES'));assert.equal(wall.handle(db,root,{action:'cards_pending',gameId:'g1'}).pending,1);
});
test('no PowerShell to ask: the emulator window title is unknown',async t=>{
 t.mock.method(childProcess,'execFile',()=>{throw refused('ENOMEM');});
 assert.equal(await require('../services/emulator-games.cjs').windowCaption(1),null);
});
