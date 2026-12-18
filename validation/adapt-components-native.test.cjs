// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// #1628 second step: signed adapt component packages carry the engine program, the hook DLL and the Unity plugin.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const crypto = require('node:crypto');
const {EventEmitter} = require('node:events'), {PassThrough} = require('node:stream'), {execFileSync} = require('node:child_process');
const sandbox = fs.mkdtempSync(path.join(os.tmpdir(),'adapt-native-env-'));
process.env.MEGULIT_ROOT = sandbox;
process.env.MEGULIT_WORK = sandbox;
process.env.MEGULIT_RELAY_BASE = 'off';
test.after(() => fs.rmSync(sandbox,{recursive:true,force:true}));
const components = require('../services/adapt-components.cjs');
const packs = require('../services/adapter-packs.cjs');
const engine = 'kirikiri';
const reader = 'services/original-engines/kirikiri.cjs';
const engineExe = 'native/megulit-engine.exe';
const hook32 = 'runtime/megulithook/MeguLitHook32.dll';
const font = 'runtime/megulithook/LunaTmpFontLoader.dll';
const host = 'runtime/megulithook/MeguLitHost64.dll';
const plugin = 'runtime/unity-text/MeguLitUnityText.dll';
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const link = (target, at) => fs.symlinkSync(target, at, process.platform === 'win32' ? 'junction' : 'dir');

function put(file, content) {
  fs.mkdirSync(path.dirname(file), {recursive:true});
  fs.writeFileSync(file, content);
}
function fixture(t) {
  const root = fs.mkdtempSync(path.join(sandbox,'install-'));
  const {privateKey, publicKey} = crypto.generateKeyPairSync('ed25519');
  const keys = [{id:'m1',alg:'ed25519',publicKey:publicKey.export({format:'der',type:'spki'}).toString('base64')}];
  const logs = [], options = {keys,app:'1.5.0',install:root,log:event=>logs.push(event)};
  const store = path.join(root,'data','adapt-components');
  // The installed engine program, readers and hook runtime, as a release lays them out.
  put(path.join(root,engineExe),'installed engine');
  put(path.join(root,host),'installed host');
  put(path.join(root,font),'installed font loader');
  for (const rel of ['services/original-engines/rust-reader.cjs','services/original-engines/write-frame.cjs'])
    put(path.join(root,rel),fs.readFileSync(path.join(__dirname,'..',rel)));
  put(path.join(root,reader),"module.exports=require('./rust-reader.cjs')");
  // The signed catalog the feed keeps under adapt-native/ (services/adapt-component-feed.cjs).
  const entries = [];
  let revision = 0;
  const sign = () => components.keepCatalog(root,
    packs.sign({schema:'megulit.adapt-component-feed',format:1,revision:++revision,entries},privateKey,'m1'),keys);
  const publish = (version, files, {work, channel, hostSha = sha('installed host'), listed = true,
    requires = ['engine-js','native-components']} = {}) => {
    const dir = path.join(store,engine,version);
    const manifest = {schema:'megulit.adapt-component',engine,version,minApp:'1.0.0',maxApp:'2.0.0',...(work ? {work} : {}),requires,files:[]};
    for (const [rel,bytes] of Object.entries(files)) {
      put(path.join(dir,'files',rel),bytes);
      manifest.files.push({path:rel,size:Buffer.byteLength(bytes),sha256:sha(bytes)});
    }
    if (Object.keys(files).some(rel => rel.startsWith('runtime/megulithook/'))) manifest.host = {sha256:hostSha};
    put(path.join(dir,'manifest.json'),JSON.stringify(manifest));
    put(path.join(dir,'manifest.sig'),JSON.stringify(packs.sign(manifest,privateKey,'m1').signature));
    if (listed) {
      entries.push({engine,version,minApp:'1.0.0',maxApp:'2.0.0',...(work ? {work} : {}),...(channel ? {channel} : {}),size:1,sha256:'0'.repeat(64)});
      sign();
    }
    return {dir,manifest};
  };
  const revoke = version => { entries.find(e => e.version === version).revoked = true; sign(); };
  const started = [];
  t.after(() => { for (const run of started) components.end(run); });
  const launch = (exe, opts = {}) => {
    const file = path.join(root,'game',exe);
    put(file,'MZ');
    const run = components.start(root,file,'KiriKiri',{...options,...opts});
    started.push(run);
    return run;
  };
  return {root,store,options,publish,revoke,logs,launch,begin:(opts = {})=>components.beginGame(root,engine,{...options,...opts})};
}
const under = (parent, file) => !path.relative(parent,file).startsWith('..');

test('a signed native package runs from the installation, not from the user-writable data folder', t => {
  const f = fixture(t);
  f.publish('1',{[engineExe]:'pack engine',[hook32]:'pack hook',[plugin]:'pack plugin'});
  const run = f.begin();
  assert.ok(run.snapshot, f.logs.map(e=>e.reason).join());
  for (const [rel,bytes] of [[engineExe,'pack engine'],[hook32,'pack hook'],[plugin,'pack plugin'],[font,'installed font loader']]) {
    const file = components.nativeFile(run,rel);
    assert.ok(under(path.join(f.root,'adapt-native',engine,'all'),file), file);
    assert.ok(!under(path.join(f.root,'data'),file), file);
    assert.equal(fs.readFileSync(file,'utf8'),bytes);
  }
  assert.equal(path.dirname(components.nativeFile(run,font)),path.dirname(components.nativeFile(run,hook32)),
    'MeguLitHook loads LunaTmpFontLoader.dll from its own folder (Unity Mono TMP fonts)');
  assert.equal(components.nativeFile(run,'runtime/megulithook/MeguLitHook64.dll'),undefined,'a file the pack does not ship stays installed');
  // The reader of this launch spawns the package's engine program; others keep the installed one.
  assert.equal(run.hasReader,true);
  assert.equal(run.requireAdapt(reader).executable(f.root),components.nativeFile(run,engineExe));
  assert.equal(require(path.join(f.root,reader)).executable(f.root),path.join(f.root,engineExe));
});

test('a hook package built for another host never runs', t => {
  const f = fixture(t);
  f.publish('1',{[hook32]:'pack hook'},{hostSha:sha('another host')});
  assert.equal(f.begin().snapshot,null);
  assert.equal(f.logs.at(-1).reason,'HOST_ABI');
  assert.equal(fs.existsSync(path.join(f.root,'adapt-native',engine)),false);
});

test('a hook-only package keeps the installed readers instead of compiling them again', t => {
  const f = fixture(t);
  f.publish('1',{[hook32]:'pack hook'});
  const run = f.begin();
  assert.ok(run.snapshot);
  assert.equal(run.hasReader,false);
  assert.equal(run.requireAdapt(reader),require(path.join(f.root,reader)));
});

test('a damaged installed copy is rewritten from the verified bytes; a changed download is refused', t => {
  const f = fixture(t);
  const {dir} = f.publish('1',{[hook32]:'pack hook'});
  const file = components.nativeFile(f.begin(),hook32);
  fs.writeFileSync(file,'tampered');
  assert.equal(fs.readFileSync(components.nativeFile(f.begin(),hook32),'utf8'),'pack hook');
  put(path.join(dir,'files',hook32),'pack hooX');
  assert.equal(f.begin().snapshot,null);
  assert.equal(f.logs.at(-1).reason,'HASH');
});

test('a junction in place of adapt-native is not trusted, neither its catalog nor as a place to write', t => {
  const f = fixture(t);
  f.publish('1',{[hook32]:'pack hook'});
  const outside = path.join(f.root,'data','elsewhere');
  fs.renameSync(path.join(f.root,'adapt-native'),outside);
  link(outside,path.join(f.root,'adapt-native'));
  assert.equal(f.begin().snapshot,null);
  assert.equal(f.logs.at(-1).reason,'NATIVE_CATALOG');
  assert.deepEqual(fs.readdirSync(outside),['catalog.json']);
});

for (const [name, place] of [
  ['an engine folder', () => path.join('adapt-native',engine)],
  ['a scope folder', () => path.join('adapt-native',engine,'all')],
  ['a version folder', manifest => path.join('adapt-native',engine,'all','1-'+sha(packs.canonical(manifest)).slice(0,16))],
]) test('a junction at '+name+' leading into data/ is refused and the game keeps its installed files', t => {
  const f = fixture(t);
  const {manifest} = f.publish('1',{[hook32]:'pack hook'});
  const outside = path.join(f.root,'data','elsewhere'), at = path.join(f.root,place(manifest));
  fs.mkdirSync(outside,{recursive:true});
  fs.mkdirSync(path.dirname(at),{recursive:true});
  link(outside,at);
  assert.equal(f.begin().snapshot,null);
  assert.equal(f.logs.at(-1).reason,'PATH');
  assert.deepEqual(fs.readdirSync(outside),[]);
});

test('an installation where adapt-native cannot be written skips the package whole', t => {
  const f = fixture(t);
  f.publish('1',{[reader]:"module.exports='js only'"});
  f.begin().finish('ok');
  f.publish('2',{[reader]:"module.exports='with hook'",[hook32]:'pack hook'});
  put(path.join(f.root,'adapt-native',engine),'a file where the folder goes');
  const run = f.begin();
  assert.equal(run.snapshot?.version,'1');
  assert.equal(run.requireAdapt(reader),'js only');
  assert.deepEqual(f.logs.filter(e=>e.event==='skip').map(e=>[e.version,e.reason]),[['2','PATH']]);
});

test('withdrawal is read from the protected catalog: resetting data/ cannot bring a withdrawn package back', t => {
  const f = fixture(t);
  f.publish('1',{[hook32]:'pack hook'});
  assert.ok(f.begin().snapshot);
  f.revoke('1');
  // data/adapt-components/state.json never learned of it (a user-writable file, edited or reset).
  assert.equal(JSON.parse(fs.readFileSync(path.join(f.store,'state.json'),'utf8')).$feed,undefined);
  assert.equal(f.begin().snapshot,null);
  assert.equal(f.logs.at(-1).reason,'REVOKED');
  assert.equal(components.status(f.root,f.options).length,0);
});

test('a native package the signed catalog does not list is never loaded', t => {
  const f = fixture(t);
  f.publish('1',{[hook32]:'pack hook'},{listed:false});
  assert.equal(f.begin().snapshot,null);
  assert.equal(f.logs.at(-1).reason,'NATIVE_CATALOG');
});

test('test-channel releases load only after the user joins early adaptation updates', t => {
  const f = fixture(t);
  f.publish('1',{[hook32]:'pack hook'},{channel:'test'});
  assert.deepEqual(components.channel(f.root),{test:false});
  assert.equal(f.begin().snapshot,null);
  assert.equal(f.logs.at(-1).reason,'CHANNEL');
  assert.deepEqual(components.channel(f.root,{test:true}),{test:true});
  assert.equal(f.begin().snapshot?.version,'1');
  components.channel(f.root,{test:false});
  assert.equal(f.begin().snapshot,null);
});

test('a game on the engine-wide package keeps its files when a work-specific package of the same engine starts', t => {
  const f = fixture(t), work = {vndb:'v123',title:'作品'};
  f.publish('1',{[hook32]:'common hook'});
  const common = f.launch('Common.exe',{vndb:'v999'});
  const commonFile = components.nativeFile(common,hook32);
  f.publish('2',{[hook32]:'work hook'},{work});
  const specific = f.launch('Work.exe',{vndb:'v123'});
  assert.equal(fs.readFileSync(components.nativeFile(specific,hook32),'utf8'),'work hook');
  assert.equal(fs.readFileSync(commonFile,'utf8'),'common hook');
  // A newer engine-wide release does not take files from the running game either.
  f.publish('3',{[hook32]:'newer common'});
  f.launch('Other.exe',{vndb:'v555'});
  assert.equal(fs.readFileSync(commonFile,'utf8'),'common hook');
});

test('an older version is cleared once no running game uses it', t => {
  const f = fixture(t);
  f.publish('1',{[hook32]:'one'});
  const first = components.nativeFile(f.begin(),hook32);
  f.publish('2',{[hook32]:'two'});
  const second = components.nativeFile(f.begin(),hook32);
  assert.equal(fs.readFileSync(second,'utf8'),'two');
  assert.equal(fs.existsSync(first),false);
  assert.equal(fs.readdirSync(path.join(f.root,'adapt-native',engine,'all')).length,1);
});

// The hook bridge as core/hook-native.cjs starts it, with only the child process faked.
function hookBridge(t, root) {
  const {HookNative} = require('../core/hook-native.cjs');
  const out = new PassThrough(), child = Object.assign(new EventEmitter(),{stdout:out,stdin:{write:()=>true,on(){}},kill(){}});
  const native = path.join(root,'native'), hookDir = path.join(root,'hook-runtime'), logs = path.join(root,'logs');
  put(path.join(native,'HookBridge.exe'),'');
  for (const n of ['LunaHost64.dll','LunaHook32.dll','LunaHook64.dll']) put(path.join(hookDir,n),'');
  const spawned = [];
  const h = new HookNative({native,hook:hookDir,logs},()=>{},(file,args,opts)=>{spawned.push(opts.env);return child;},()=>Date.now());
  clearInterval(h.timer); t.after(()=>{clearInterval(h.timer);h.disposed=true;});
  const emit = async m => { out.write(JSON.stringify(m)+'\n'); await new Promise(r=>setImmediate(r)); };
  return {h,spawned,emit};
}

test('the hook bridge gets the launched game\'s package hook and its hashes; failures count once the bridge loaded it', async t => {
  const f = fixture(t);
  f.publish('1',{[hook32]:'pack hook'});
  const run = f.launch('Game.exe');
  const {h,spawned,emit} = hookBridge(t,f.root);
  h.start({pid:process.pid,hwnd:'1',name:'Game',started:'1234567890123'});
  assert.equal(spawned.length,1);
  assert.equal(spawned[0].MEGULIT_ADAPT_HOOK,path.dirname(components.nativeFile(run,hook32)));
  assert.equal(spawned[0].MEGULIT_ADAPT_HOOK_SHA256,'MeguLitHook32.dll='+sha('pack hook')+';LunaTmpFontLoader.dll='+sha('installed font loader'));
  // Before the bridge reports the injection, a hook failure is the game's, not the package's.
  run.finish('hook-connect');
  const again = f.launch('Game.exe');
  assert.equal(again.snapshot?.version,'1');
  again.finish('hook-connect');
  assert.equal(f.launch('Game.exe').snapshot?.version,'1');
  assert.deepEqual(f.logs.filter(e=>e.event==='rollback'),[]);
  // Two launches whose bridge injected the package DLL and then lost the game retire it.
  for (let launch = 0; launch < 2; launch++) {
    const loaded = f.launch('Game.exe');
    const bridge = hookBridge(t,f.root);
    bridge.h.start({pid:process.pid,hwnd:'1',name:'Game',started:'1234567890123'});
    await bridge.emit({type:'hookAdaptComponent',file:'MeguLitHook32.dll'});
    loaded.finish('hook-connect');
  }
  assert.equal(f.launch('Game.exe').snapshot,null);
  assert.deepEqual(f.logs.filter(e=>e.event==='rollback').map(e=>[e.version,e.stage]),[['1','hook-connect']]);
});

test('another process name, or none launched, gives the bridge empty values over anything inherited', async t => {
  const f = fixture(t);
  f.publish('1',{[hook32]:'pack hook'});
  f.launch('Game.exe');
  const was = process.env.MEGULIT_ADAPT_HOOK;
  process.env.MEGULIT_ADAPT_HOOK = path.join(f.root,'data');
  t.after(()=>{ if (was === undefined) delete process.env.MEGULIT_ADAPT_HOOK; else process.env.MEGULIT_ADAPT_HOOK = was; });
  const {h,spawned} = hookBridge(t,f.root);
  h.start({pid:process.pid,hwnd:'1',name:'Other',started:'1234567890123'});
  assert.equal(spawned[0].MEGULIT_ADAPT_HOOK,'');
  assert.equal(spawned[0].MEGULIT_ADAPT_HOOK_SHA256,'');
});

test('a Unity plugin package is charged with plugin start failures only on launches that copied its plugin', t => {
  const f = fixture(t);
  f.publish('1',{[plugin]:'pack plugin'});
  for (let launch = 0; launch < 3; launch++) f.begin().finish('plugin-start');
  assert.equal(f.begin().snapshot?.version,'1');
  for (let launch = 0; launch < 2; launch++) {
    const run = f.begin();
    assert.equal(components.useNative(run,plugin),components.nativeFile(run,plugin));
    run.finish('plugin-start');
  }
  assert.equal(f.begin().snapshot,null);
  assert.deepEqual(f.logs.filter(e=>e.event==='rollback').map(e=>[e.version,e.stage]),[['1','plugin-start']]);
});

const hookBridgeExe = process.env.MEGULIT_HOOKBRIDGE_EXE || path.join(__dirname,'..','native','HookBridge.exe');
test('HookBridge itself refuses a hook outside <install>\\adapt-native, behind a junction, or with other bytes',
  {skip:process.platform !== 'win32' || !fs.existsSync(hookBridgeExe)}, () => {
  const out = execFileSync(hookBridgeExe,['--adapt-hook-self-test'],{windowsHide:true,encoding:'utf8',timeout:60000});
  assert.match(out,/PASS adapt hook/,out);
});
