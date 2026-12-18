// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// #1628 second step: signed adapt component packages carry the engine program, the hook DLL and the Unity plugin.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const crypto = require('node:crypto');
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
const plugin = 'runtime/unity-text/MeguLitUnityText.dll';
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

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
  // The installed engine program and readers, as a release lays them out.
  put(path.join(root,engineExe),'installed engine');
  for (const rel of ['services/original-engines/rust-reader.cjs','services/original-engines/write-frame.cjs'])
    put(path.join(root,rel),fs.readFileSync(path.join(__dirname,'..',rel)));
  put(path.join(root,reader),"module.exports=require('./rust-reader.cjs')");
  const publish = (version, files, requires = ['engine-js','native-components']) => {
    const dir = path.join(store,engine,version);
    const manifest = {schema:'megulit.adapt-component',engine,version,minApp:'1.0.0',maxApp:'2.0.0',requires,files:[]};
    for (const [rel,bytes] of Object.entries(files)) {
      put(path.join(dir,'files',rel),bytes);
      manifest.files.push({path:rel,size:Buffer.byteLength(bytes),sha256:sha(bytes)});
    }
    put(path.join(dir,'manifest.json'),JSON.stringify(manifest));
    put(path.join(dir,'manifest.sig'),JSON.stringify(packs.sign(manifest,privateKey,'m1').signature));
    return {dir,manifest};
  };
  t.after(() => { for (const exe of ['Game.exe','Other.exe']) components.end(components.forGame(path.join(root,'game',exe))); });
  return {root,store,options,publish,logs,begin:()=>components.beginGame(root,engine,options)};
}
const under = (parent, file) => !path.relative(parent,file).startsWith('..');

test('a signed native package runs from the installation, not from the user-writable data folder', t => {
  const f = fixture(t);
  f.publish('1',{[engineExe]:'pack engine',[hook32]:'pack hook',[plugin]:'pack plugin'});
  const run = f.begin();
  assert.ok(run.snapshot, f.logs.map(e=>e.reason).join());
  for (const [rel,bytes] of [[engineExe,'pack engine'],[hook32,'pack hook'],[plugin,'pack plugin']]) {
    const file = components.nativeFile(run,rel);
    assert.ok(under(path.join(f.root,'adapt-native',engine),file), file);
    assert.ok(!under(path.join(f.root,'data'),file), file);
    assert.equal(fs.readFileSync(file,'utf8'),bytes);
  }
  assert.equal(components.nativeFile(run,'runtime/megulithook/MeguLitHook64.dll'),undefined,'a file the pack does not ship stays installed');
  assert.equal(components.nativeFile(null,engineExe),undefined,'a launch without a package keeps every installed file');
  // The reader of this launch spawns the package's engine program; others keep the installed one.
  assert.equal(run.hasReader,true);
  assert.equal(run.requireAdapt(reader).executable(f.root),components.nativeFile(run,engineExe));
  assert.equal(require(path.join(f.root,reader)).executable(f.root),path.join(f.root,engineExe));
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

test('an older version is cleared from the installation when a newer one is applied', t => {
  const f = fixture(t);
  f.publish('1',{[hook32]:'one'});
  const first = components.nativeFile(f.begin(),hook32);
  f.publish('2',{[hook32]:'two'});
  const second = components.nativeFile(f.begin(),hook32);
  assert.equal(fs.readFileSync(second,'utf8'),'two');
  assert.equal(fs.existsSync(first),false);
  assert.deepEqual(fs.readdirSync(path.join(f.root,'adapt-native',engine)).length,1);
});

test('a client without native-components skips the package whole (older MeguLit)', t => {
  const f = fixture(t);
  const {manifest} = f.publish('1',{[reader]:"module.exports='new'",[hook32]:'pack hook'});
  assert.equal(packs.compatible(manifest,{capabilities:['engine-js','signed-catalog']}).reason,'CAPABILITY');
});

test('the hook bridge receives the package hook only for the launched game, by its process name', t => {
  const f = fixture(t);
  f.publish('1',{[hook32]:'pack hook'});
  const game = path.join(f.root,'game','Game.exe');
  put(game,'MZ');
  const run = components.start(f.root,game,'KiriKiri',f.options);
  assert.ok(run?.snapshot, f.logs.map(e=>e.reason).join());
  assert.deepEqual(components.hookEnv('Game'),{MEGULIT_ADAPT_HOOK:path.dirname(components.nativeFile(run,hook32))});
  assert.deepEqual(components.hookEnv('Other'),{MEGULIT_ADAPT_HOOK:''});
  components.end(run);
  assert.deepEqual(components.hookEnv('Game'),{MEGULIT_ADAPT_HOOK:''});
  const spawn = fs.readFileSync(path.join(__dirname,'..','core','hook-native.cjs'),'utf8');
  assert.match(spawn,/env:\{\.\.\.process\.env,[^}]*\.\.\.require\('\.\.\/services\/adapt-components\.cjs'\)\.hookEnv\(name\)/);
});

test('two hook connection failures retire a hook package; they never retire an engine program package', t => {
  const f = fixture(t);
  f.publish('1',{[engineExe]:'pack engine'});
  for (let launch=0; launch<3; launch++) f.begin().finish('hook-connect');
  const working = f.begin(); assert.equal(working.snapshot?.version,'1'); working.finish('ok');
  f.publish('2',{[hook32]:'pack hook'});
  f.begin().finish('hook-connect'); f.begin().finish('hook-connect');
  assert.equal(f.begin().snapshot?.version,'1');
  assert.deepEqual(f.logs.filter(e=>e.event==='rollback').map(e=>[e.version,e.stage]),[['2','hook-connect']]);
  const exe = f.begin(); exe.finish('reader-crash'); f.begin().finish('reader-crash');
  assert.equal(f.begin().snapshot,null,'two reader crashes retire the engine program package too');
});
