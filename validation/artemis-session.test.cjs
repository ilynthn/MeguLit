// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/test-tmp.cjs');/* local runs keep temp files off C: (MEGULIT_TEST_TMP) */
process.env.MEGULIT_RELAY_BASE??='off';/* the service it starts never reaches the real relay (tools/no-live-relay.cjs) */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),Module=require('node:module'),{spawnSync}=require('node:child_process');
const actual=require('../core/artemis-session.cjs'),pf8=require('../core/artemis-language.cjs')._internal.pf8;
const root=path.resolve(__dirname,'..'),LUA=[process.env.MEGULIT_LUA51,'H:/MeguLit-Work/deps/lua/bin/lua51.exe'].find(p=>p&&fs.existsSync(p));
function temporary(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-artemis-session-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
function injected({allowed=()=>true,processes=async()=>[{pid:42,started:'638990000000000000'}]}={}){
 const file=path.join(root,'core/artemis-session.cjs'),m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));const native=m.require.bind(m);
 m.require=name=>name==='./owner-tests.cjs'?{allowed,bind:()=>true,revoke:()=>{},registerLaunch:async()=>true}:name==='../services/game-process.cjs'?{gameProcesses:processes}:native(name);m._compile(fs.readFileSync(file,'utf8'),file);return m.exports;
}
test('default-off actual prepare does not inspect executable or create shadow',async()=>{
 const r=await actual.prepare({root:'Z:/not-a-directory',exe:'Z:/absent.exe',ownerTestGrant:{enabled:true}});assert.equal(r,null);
});
test('effective Lua follows numbered archive order and rejects duplicate/path/range/index budgets',t=>{
 const dir=temporary(t),name='system/msg/message.lua';fs.writeFileSync(path.join(dir,'game.pfs'),pf8([{name,data:Buffer.from('base')}]));fs.writeFileSync(path.join(dir,'game.pfs.005'),pf8([{name,data:Buffer.from('last')}]));
 const a=actual._internal.effectiveModules(dir);assert.equal(a.patch,'game.pfs.006');assert.equal(a.modules[name].toString(),'last');
 fs.writeFileSync(path.join(dir,'game.pfs.006'),pf8([{name,data:Buffer.from('x')},{name:name.toUpperCase(),data:Buffer.from('y')}]));assert.throws(()=>actual._internal.effectiveModules(dir),/ARTEMIS_INDEX/);
 fs.writeFileSync(path.join(dir,'game.pfs.006'),pf8([{name:'../bad',data:Buffer.alloc(0)}]));assert.throws(()=>actual._internal.effectiveModules(dir),/ARTEMIS_INDEX/);
 const h=Buffer.from('706638ffffff7f','hex');fs.writeFileSync(path.join(dir,'game.pfs.006'),h);assert.throws(()=>actual._internal.effectiveModules(dir),/ARTEMIS_INDEX/);
});
test('shadow excludes saves/config/extra archives and copies resources without changing their identity',async t=>{
 const dir=temporary(t),game=path.join(dir,'game'),shadow=path.join(dir,'shadow');fs.mkdirSync(game);fs.mkdirSync(shadow);fs.mkdirSync(path.join(game,'savedata'));fs.writeFileSync(path.join(game,'savedata','system.dat'),'personal synthetic save');
 for(const n of ['game.exe','iarsys64.dll','game.pfs','script.ini','game.pfs.001.disabled'])fs.writeFileSync(path.join(game,n),n);
 const stamp=()=>{const s=fs.statSync(path.join(game,'game.pfs'),{bigint:true});return [s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs,s.nlink].join(':');},before=stamp();
 await actual._internal.shadowFiles(game,shadow,['game.pfs']);assert.equal(stamp(),before);assert.notEqual(fs.statSync(path.join(game,'game.pfs')).ino,fs.statSync(path.join(shadow,'game.pfs')).ino);assert.deepEqual(fs.readdirSync(path.join(shadow,'savedata')),[]);assert.equal(fs.existsSync(path.join(shadow,'script.ini')),false);assert.equal(fs.existsSync(path.join(shadow,'game.pfs.001.disabled')),false);assert.equal(fs.lstatSync(path.join(shadow,'savedata')).isSymbolicLink(),false);
 fs.writeFileSync(path.join(shadow,'game.exe'),'private changed');assert.equal(fs.readFileSync(path.join(game,'game.exe'),'utf8'),'game.exe');assert.equal(fs.readFileSync(path.join(game,'savedata','system.dat'),'utf8'),'personal synthetic save');
 fs.writeFileSync(path.join(shadow,'game.pfs'),'private resource changed');assert.equal(fs.readFileSync(path.join(game,'game.pfs'),'utf8'),'game.pfs');assert.equal(stamp(),before);
 fs.mkdirSync(path.join(game,'system'));await assert.rejects(actual._internal.shadowFiles(game,path.join(dir,'unused'),['game.pfs']),/ARTEMIS_DIRECTORY/);
});

test('resource copies reject insufficient target space, expired deadline and revoked permission before copying',async t=>{
 const dir=temporary(t),game=path.join(dir,'game'),shadow=path.join(dir,'shadow');fs.mkdirSync(game);fs.mkdirSync(shadow);fs.writeFileSync(path.join(game,'game.exe'),'synthetic');
 const real=fs.statfsSync;t.mock.method(fs,'statfsSync',()=>({bavail:10n*1024n**3n+8n,bsize:1n}));
 await assert.rejects(actual._internal.shadowFiles(game,shadow,[]),/ARTEMIS_DISK_BUDGET/);assert.deepEqual(fs.readdirSync(shadow),[]);t.mock.restoreAll();assert.equal(fs.statfsSync,real);
 await assert.rejects(actual._internal.shadowFiles(game,shadow,[],{deadline:performance.now()-1}),/ARTEMIS_COPY_TIMEOUT/);assert.deepEqual(fs.readdirSync(shadow),[]);
 await assert.rejects(actual._internal.shadowFiles(game,shadow,[],{validate:()=>false}),/ARTEMIS_SESSION_REVOKED/);assert.deepEqual(fs.readdirSync(shadow),[]);
});

test('movie DAT support requires bounded ASF object framing; ordinary fake DAT and malformed headers stay unsupported',async t=>{
 const dir=temporary(t),game=path.join(dir,'game'),shadow=path.join(dir,'shadow');fs.mkdirSync(path.join(game,'movie'),{recursive:true});fs.writeFileSync(path.join(game,'game.exe'),'synthetic');
 const object=(guid,size)=>{const b=Buffer.alloc(size);Buffer.from(guid,'hex').copy(b);b.writeBigUInt64LE(BigInt(size),16);return b;};
 const properties=object('a1dcab8c47a9cf118ee400c00c205365',104),extension=object('b503bf5f2ea9cf118ee300c00c205365',46),stream=object('9107dcb7b7a9cf118ee600c00c205365',78),data=object('3626b2758e66cf11a6d900aa0062ce6c',50),head=object('3026b2758e66cf11a6d900aa0062ce6c',30);
 const id=Buffer.alloc(16,7);id.copy(properties,24);id.copy(data,24);const n=head.length+properties.length+extension.length+stream.length;head.writeBigUInt64LE(BigInt(n),16);head.writeUInt32LE(3,24);head[28]=1;head[29]=2;properties.writeBigUInt64LE(BigInt(n+data.length),40);
 const bytes=Buffer.concat([head,properties,extension,stream,data]),file=path.join(game,'movie/op1.dat');fs.writeFileSync(file,bytes);const plan=actual._internal.shadowPlan(game,shadow,[]);assert.equal(plan.movieProbes[0].container,'asf');assert.equal(fs.existsSync(shadow),false,'the plan is read-only');
 fs.mkdirSync(shadow);await actual._internal.shadowFiles(game,shadow,[]);assert.deepEqual(fs.readFileSync(path.join(shadow,'movie/op1.dat')),bytes);assert.deepEqual(fs.readFileSync(file),bytes);
 const bad=[Buffer.from('not a media container'),bytes.subarray(0,40),Buffer.from(bytes),Buffer.from(bytes),Buffer.from(bytes)];bad[2][28]=0;bad[3].writeBigUInt64LE(0n,46);bad[4][n]=0;
 for(const b of bad){fs.writeFileSync(file,b);assert.throws(()=>actual._internal.shadowPlan(game,shadow,[]),/ARTEMIS_MOVIE|ARTEMIS_TRUNCATED/);}
 fs.writeFileSync(file,bytes);assert.throws(()=>actual._internal.asfMovieHeader(file,bytes.length,100),/ARTEMIS_MOVIE/);
});
test('real Lua boot tail and actual Node session exchange bounded records, revoke in-flight and expire stopped owner heartbeat',{skip:!LUA&&'Lua 5.1 unavailable'},async t=>{
 const dir=temporary(t),control=path.join(dir,'megulit-artemis.ctl'),output=path.join(dir,'megulit-artemis.jsonl'),nonce='0123456789abcdef0123456789abcdef';
 const Observer=require('../core/artemis-observer.cjs'),factory=fs.readFileSync(path.join(root,'core/artemis-observer.lua'),'utf8');
 // Synthetic engine methods, real shipped boot/observer and real filesystem protocol. Not a commercial-game render claim.
 const prepared={script:'return (function()\n'+factory+'\nend)()'};
 const tail=actual._internal.bootTail(prepared,{nonce,control,output}).toString('utf8');
 let permitted=true;const S=injected({allowed:()=>permitted}).ArtemisSession,s=new S({root,exe:'synthetic.exe',shadow:dir,identity:Observer.variants[0].id,nonce,grant:{}});t.after(()=>s.stop());assert.equal(await s.connect(),true);clearInterval(s.timer);
 const source=String.raw`
local now=100; e={now=function()return now end,var=function()return 'savedata' end}
function getTextBlockFloat(p) return p.ja[1] end
function mw_textloop(p,...) getTextBlockFloat(p.text);if p.change then p.change()end;return nil,'tail',nil,... end
function message_name(...)return ... end
function ui_message(...)return ... end
function select_message(...)return ... end
function getMWID()return '1.80.120' end
__TAIL__
message_name('合成名')
local function pack(...)return {n=select('#',...),...}end
local r=pack(mw_textloop({lang='ja',text={ja={{'合成',{'ruby',text='かんじ'},'漢字',{'/ruby'},'😀'}}}},'arg',nil))
assert(r.n==5 and r[2]=='tail' and r[4]=='arg' and r[5]==nil)
now=4201
mw_textloop({lang='ja',text={ja={{'expired synthetic'}}}})
io.write('PASS boot filesystem, exact return tuple, stopped heartbeat\n')
`.replace('__TAIL__',()=>tail);
 const child=spawnSync(LUA,['-'],{input:source,encoding:'utf8',windowsHide:true,timeout:5000,maxBuffer:32768});assert.equal(child.status,0,child.stderr);assert.match(child.stdout,/PASS/);
 const lines=fs.readFileSync(output,'utf8').trim().split('\n');assert.equal(lines.length,3);const observed=[],status=[];s.onSource=m=>{observed.push(m);return true;};s.onStatus=x=>status.push(x);s.consume();assert.equal(status.length,1);assert.equal(observed.length,1);assert.equal(observed[0].text,'合成漢字😀');assert.deepEqual(observed[0].artemisRuby,[[2,2,'かんじ']]);assert.deepEqual(observed[0].artemisOwner,{pid:42,started:'638990000000000000'});
 permitted=false;assert.equal(s.accept(JSON.parse(lines[2])),false);permitted=true;await s.stop();assert.equal(s.accept(JSON.parse(lines[2])),false);assert.match(fs.readFileSync(control,'utf8'),/ 0\n$/);
});
test('source protocol rejects wrong nonce/generation/roles/ruby/text budgets and stop waits pending owned query',async t=>{
 const dir=temporary(t);let finish,queries=0;const S=injected({processes:async()=>{if(++queries===1)return [{pid:42,started:'638990000000000000'}];return await new Promise(r=>finish=r);}}).ArtemisSession;
 const s=new S({root,exe:'synthetic.exe',shadow:dir,identity:'synthetic',nonce:'abc',grant:{}});assert.equal(await s.connect(),true);clearInterval(s.timer);
 const valid={nonce:'abc',generation:s.generation,role:'line',text:'合成正文',ruby:[]};let n=0;s.onSource=()=>{n++;return true;};assert.equal(s.accept(valid),true);
 for(const patch of [{nonce:'wrong'},{generation:1},{role:'button'},{text:'x'.repeat(2049)},{text:'\ud800'},{ruby:[[0,99,'a']]},{ruby:[[0,1,'\ud800']]},{ruby:[[0,2,'a'],[1,1,'b']]}])assert.equal(s.accept({...valid,...patch}),false);assert.equal(n,1);
 s.query=s.tick();await new Promise(r=>setImmediate(r));let ended=false;const stopping=s.stop().then(()=>ended=true);await new Promise(r=>setImmediate(r));assert.equal(ended,false);assert.equal(s.accept(valid),false);finish([{pid:42,started:'638990000000000000'}]);await stopping;assert.equal(ended,true);
});
test('different or ambiguous process generation cannot activate the transport',async t=>{
 for(const p of [[],[{pid:42,started:''}],[{pid:1,started:'638990000000000000'},{pid:2,started:'638990000000000000'}]]){
  const dir=temporary(t),S=injected({processes:async()=>p}).ArtemisSession,s=new S({root,exe:'synthetic.exe',shadow:dir,identity:'synthetic',nonce:'abc',grant:{}});assert.equal(await s.connect(),false);assert.equal(s.on,false);await s.stop();
 }
});
test('actual attach/source/deliver/emit reject a stopped or rebound private source, including a delayed box callback',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const dir=temporary(t),S=injected(),file=path.join(root,'core/hook-native.cjs'),m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));const native=m.require.bind(m);m.require=name=>name==='./artemis-session.cjs'?S:native(name);m._compile(fs.readFileSync(file,'utf8'),file);
 let now=1000;const out=[],h=new m.exports.HookNative({native:dir,hook:dir,logs:dir},e=>out.push(e),()=>{throw Error('NO_NATIVE_SPAWN');},()=>now);h.trace=()=>{};
 const s=new S.ArtemisSession({root,exe:'synthetic.exe',shadow:dir,identity:'synthetic',nonce:'abc',grant:{}});assert.equal(await s.connect(),true);clearInterval(s.timer);h.target={...s.owner};require('../core/text-paths-launch.cjs').attach({path:'artemis',session:s},h);
 const packet=text=>({nonce:'abc',generation:s.generation,role:'line',text,ruby:[]});
 try{
  const reading='あ'.repeat(159)+'𠮷';assert.equal(s.accept({...packet('合成名'),role:'name'}),true);assert.equal(s.accept({...packet('最初の本文を読みます。'),ruby:[[0,2,reading]]}),true);assert.equal(h.state.hookSource,'最初の本文を読みます。');assert.equal(h.state.hookSpeaker,'合成名');
  assert.deepEqual(h.state.hookSourceRuby,[['最初',reading,0]]);const shown=await require('../services/example-ruby.cjs').exampleRuby(null,null,[{text:h.state.hookSource,ruby:h.sourceRuby.get(h.state.hookSource)}]);assert.equal(shown.items[0].spans[0].reading,reading);
  let held;const original=s.onSource;s.onSource=x=>{held=x;return original(x);};now+=20;h.engineDialog=false;h.engineDialogAt=now;
  assert.equal(s.accept(packet('遅れて届く本文を拒否します。')),false);assert.equal(h.boxBlink.lines.length,1);
  assert.deepEqual(h.sourceRuby.get('最初の本文を読みます。'),[['最初',reading,0]],'rejected pending input must not erase the accepted current native ruby');
  await s.stop();now+=1000;t.mock.timers.tick(1000);assert.equal(h.state.hookSource,null,'withdrawal clears its current Reader row and late callbacks cannot revive it');
  assert.equal(h.sourceRuby.has('最初の本文を読みます。'),false);
  const sequence=h.state.hookSequence;h.deliverSource('偽の本文です。','artemis-lua-input','',0,held);h.emitSource('偽の本文です。','artemis-lua-input');assert.equal(h.state.hookSequence,sequence);
  h.target={pid:43,started:'638990000000000001'};h.source({...held},'Artemis Lua input');assert.equal(h.state.hookSequence,sequence);
  assert.equal(S.shouldBlock(null,held,h.target),true);assert.equal(S.shouldBlock(null,{origin:'artemis-lua-input'},h.target),true);assert.equal(S.shouldBlock(null,{origin:'live'},h.target),false);
 }finally{await s.stop();await h.stop();}
});
test('a failed off control write is reported and a subsequent owned stop can retry',async t=>{
 const dir=temporary(t),S=injected().ArtemisSession,s=new S({root,exe:'synthetic.exe',shadow:dir,identity:'synthetic',nonce:'abc',grant:{}});assert.equal(await s.connect(),true);clearInterval(s.timer);
 fs.unlinkSync(s.control);fs.mkdirSync(s.control);await assert.rejects(s.stop(),/READER_STOP_INCOMPLETE/);assert.equal(s.stopped,true);fs.rmdirSync(s.control);await s.stop();assert.match(fs.readFileSync(s.control,'utf8'),/ 0\n$/);
});
test('concurrent connect is one actual query and stop joins the initial query before completing',async t=>{
 const dir=temporary(t);let release,n=0;const S=injected({processes:async()=>{n++;return await new Promise(r=>release=r);}}).ArtemisSession,s=new S({root,exe:'synthetic.exe',shadow:dir,identity:'synthetic',nonce:'abc',grant:{}});
 const a=s.connect(),b=s.connect();assert.equal(a,b);let ended=false;const stop=s.stop().then(()=>ended=true);await new Promise(r=>setImmediate(r));assert.equal(ended,false);release([{pid:42,started:'638990000000000000'}]);assert.equal(await a,false);await stop;assert.equal(n,1);assert.equal(ended,true);
});
test('production prepare builds an owned PF8 loader from exact local executable/Lua and compiles all three complete patched modules',{skip:(!LUA&&'Lua 5.1 unavailable')||(!fs.existsSync('H:/MeguLit-Work/samples/amakano3-trial/Amakano3_tr.exe')&&'known source fixture unavailable')},async t=>{
 const source='H:/MeguLit-Work/samples/amakano3-trial',dir=temporary(t),game=path.join(dir,'game'),exe=path.join(game,'Amakano3_tr.exe');fs.mkdirSync(game);
 const modules=actual._internal.effectiveModules(source).modules;fs.copyFileSync(path.join(source,'Amakano3_tr.exe'),exe);fs.writeFileSync(path.join(game,'fixture.pfs'),pf8(Object.entries(modules).map(([name,data])=>({name,data}))));
 fs.mkdirSync(path.join(game,'savedata'));fs.writeFileSync(path.join(game,'savedata','system.dat'),'private synthetic progress');const S=injected(),p=await S.prepare({root:dir,exe,ownerTestGrant:{}});assert.equal(p.path,'artemis');assert.notEqual(p.exe,exe);assert.ok(fs.readFileSync(p.exe).equals(fs.readFileSync(exe)));assert.equal(fs.readFileSync(path.join(game,'savedata','system.dat'),'utf8'),'private synthetic progress');assert.deepEqual(fs.readdirSync(path.join(p.cwd,'savedata')),[]);
 const manifest=JSON.parse(fs.readFileSync(path.join(p.cwd,'megulit-artemis-manifest.json'),'utf8'));assert.equal(manifest.identity,'amakano3-trial-lua-input-v1');assert.equal(manifest.patch,'fixture.pfs.000');
 const sc=require('../services/original-engines/scenes.cjs'),file=path.join(p.cwd,manifest.patch),index=sc.pfsList(file);assert.equal(index.files.length,3);
 let checks='';for(const entry of index.files){const bytes=sc.pfsRead(file,entry,index.key),text=bytes.toString('utf8');assert.match(text,/MeguLitArtemis1/);assert.ok(!/@(?:KEY|NONCE|CONTROL|OUTPUT|SAVE|OBSERVER)@/.test(text));let equals='=';while(text.includes(']'+equals+']'))equals+='=';checks+='assert(loadstring(['+equals+'['+text+']'+equals+']))\n';}
 const compiled=spawnSync(LUA,['-'],{input:checks+"io.write('PASS complete real Lua sources plus production loader\\n')",encoding:'utf8',windowsHide:true,timeout:5000,maxBuffer:32768});assert.equal(compiled.status,0,compiled.stderr);assert.match(compiled.stdout,/PASS/);await p.session.stop();
 const changed={...modules,'system/msg/ui.lua':Buffer.concat([modules['system/msg/ui.lua'],Buffer.from('\n-- changed')])};fs.writeFileSync(path.join(game,'fixture.pfs'),pf8(Object.entries(changed).map(([name,data])=>({name,data}))));assert.equal(await S.prepare({root:dir,exe,ownerTestGrant:{}}),null);
});
test('boot tails tolerate include order/reload and I/O errors without changing held original calls',{skip:!LUA&&'Lua 5.1 unavailable'},t=>{
 const dir=temporary(t),control=path.join(dir,'control'),output=path.join(dir,'output'),nonce='0123456789abcdef0123456789abcdef',prepared={script:'return (function()\n'+fs.readFileSync(path.join(root,'core/artemis-observer.lua'),'utf8')+'\nend)()'},tail=actual._internal.bootTail(prepared,{nonce,control,output}).toString('utf8');
 const source=String.raw`
local cpath=[=[__CONTROL__]=]
local function ctl(on)local f=assert(io.open(cpath,'wb'));assert(f:write('MeguLitArtemis1 __NONCE__ 2 2 '..on..'\n'));f:close()end
local calls=0;e={now=function()return 100 end,var=function()return 'savedata'end}
function getTextBlockFloat(p)return p.ja[1] end
function mw_textloop(p,...)calls=calls+1;getTextBlockFloat(p.text);return nil,'original',nil,... end
function message_name(...)return ...end
function ui_message(...)return ...end
function select_message(...)return ...end
function getMWID()return '1.80.120'end
ctl('0')
__TAIL__
local held=mw_textloop
local open=io.open;io.open=function()error('synthetic IO fault')end
local function pack(...)return {n=select('#',...),...}end
local p={lang='ja',text={ja={{'synthetic'}}}}
local r=pack(held(p,'tail',nil));assert(r.n==5 and r[2]=='original' and r[4]=='tail')
io.open=open;ctl('1')
__TAIL__
__TAIL__
r=pack(held(p,'late',nil));assert(r[2]=='original' and r[4]=='late')
r=pack(mw_textloop(p,'live',nil));assert(r[2]=='original' and r[4]=='live')
mw_textloop=function()error('foreign replacement must not receive old held calls')end
assert(select(2,held(p))=='original');assert(calls==4)
io.write('PASS include/reload, held original identity and instrumentation IO fault\n')
`.replace('__CONTROL__',control.replace(/\\/g,'/')).replace('__NONCE__',nonce).replaceAll('__TAIL__',()=>tail);
 const child=spawnSync(LUA,['-'],{input:source,encoding:'utf8',windowsHide:true,timeout:5000,maxBuffer:32768});assert.equal(child.status,0,child.stderr);const records=fs.readFileSync(output,'utf8').trim().split('\n').map(JSON.parse);assert.equal(records.filter(m=>m.role==='status').length,2);assert.equal(records.filter(m=>m.role==='line').length,1);
});
