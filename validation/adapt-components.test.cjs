// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const crypto = require('node:crypto');
const sandbox = fs.mkdtempSync(path.join(os.tmpdir(),'adapt-env-'));
process.env.MEGULIT_ROOT = sandbox;
process.env.MEGULIT_WORK = sandbox;
process.env.MEGULIT_RELAY_BASE = 'off';
test.after(() => fs.rmSync(sandbox,{recursive:true,force:true}));
const components = require('../services/adapt-components.cjs');
const packs = require('../services/adapter-packs.cjs');
const engine = 'higurashi';
const profile = 'core/profiles/engines/higurashi.cjs';
const reader = 'services/original-engines/higurashi.cjs';
const helper = 'services/original-engines/higurashi-rows.cjs';
const shipped = "module.exports = '内置台词\\r\\n二行目';\r\n";

function put(file, content) {
  fs.mkdirSync(path.dirname(file), {recursive:true});
  fs.writeFileSync(file, content);
}
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'adapt-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const {privateKey, publicKey} = crypto.generateKeyPairSync('ed25519');
  const keys = [{id:'c1',alg:'ed25519',publicKey:publicKey.export({format:'der',type:'spki'}).toString('base64')}];
  const logs = [], options = {keys,app:'1.5.0',install:root,log:event=>logs.push(event)};
  const store = path.join(root,'data','adapt-components');
  put(path.join(root,reader),shipped);
  const publish = (version, files, edit=()=>{}, id=engine) => {
    const dir = path.join(store,id,version);
    const manifest = {schema:'megulit.adapt-component',engine:id,version,minApp:'1.0.0',maxApp:'2.0.0',requires:['engine-js'],files:[]};
    for (const [rel,bytes] of Object.entries(files)) {
      put(path.join(dir,'files',rel),bytes);
      manifest.files.push({path:rel,size:Buffer.byteLength(bytes),sha256:crypto.createHash('sha256').update(bytes).digest('hex')});
    }
    edit(manifest);
    put(path.join(dir,'manifest.json'),JSON.stringify(manifest,null,2));
    put(path.join(dir,'manifest.sig'),JSON.stringify(packs.sign(manifest,privateKey,'c1').signature));
    return dir;
  };
  return {root,store,options,publish,logs,begin:()=>components.beginGame(root,engine,options)};
}

test('without a package the installed module, filename, bytes and module cache survive game launch',t=>{
  const f=fixture(t), file=path.join(f.root,reader);
  const api=f.begin();
  assert.equal(api.snapshot,null);
  assert.equal(api.requireAdapt(reader),require(file));
  assert.deepEqual(fs.readFileSync(require.resolve(file)),Buffer.from(shipped));
  put(path.join(f.root,helper),'module.exports=Buffer.from(__filename)');
  assert.deepEqual(api.requireAdapt(helper),Buffer.from(path.join(f.root,helper)));
  assert.equal(fs.existsSync(f.store),false);
  assert.deepEqual(f.logs,[]);
});

test('settings can disable a locally installed signed package and restore the built-in reader',t=>{
  const f=fixture(t);
  f.publish('1',{[reader]:"module.exports='updated'"});
  const running=f.begin();
  const [pack]=components.status(f.root,f.options);
  assert.equal(pack.source,'local');assert.equal(pack.state,'applied');
  components.setEnabled(f.root,{engine,enabled:false});
  running.finish();
  assert.equal(running.requireAdapt(reader),'updated');
  assert.equal(f.begin().requireAdapt(reader),require(path.join(f.root,reader)));
  assert.equal(components.status(f.root,f.options)[0].state,'disabled');
});

for (const [name,reason,edit,after] of [
  ['wrong signing key','UNKNOWN_KEY',null,dir=>put(path.join(dir,'manifest.sig'),JSON.stringify({alg:'ed25519',keyId:'k1',value:'AAAA'}))],
  ['invalid Ed25519 signature','BAD_SIGNATURE',null,dir=>put(path.join(dir,'manifest.sig'),JSON.stringify({alg:'ed25519',keyId:'c1',value:'AAAA'}))],
  ['file contents changed','HASH',null,dir=>put(path.join(dir,'files',helper),'different')],
  ['truncated file','HASH',null,dir=>put(path.join(dir,'files',helper),'')],
  ['future minimum','APP_TOO_OLD',m=>m.minApp='1.5.1'],
  ['expired maximum','APP_TOO_NEW',m=>m.maxApp='1.5.0-beta.1'],
  ['malformed app range','MANIFEST',m=>m.minApp='*'],
  ['unavailable capability','CAPABILITY',m=>m.requires=['future-capability']],
  ['parent directory','PATH',m=>m.files[1].path='services/original-engines/../runtime.cjs'],
  ['absolute path','PATH',m=>m.files[1].path='/services/original-engines/higurashi.cjs'],
  ['drive-relative path','PATH',m=>m.files[1].path='C:runtime.cjs'],
  ['other engine','PATH',m=>m.files[1].path='services/original-engines/naninovel.cjs'],
  ['kernel module','PATH',m=>m.files[1].path='core/profiles/defaults.cjs'],
  ['html file','PATH',m=>m.files[1].path='services/original-engines/higurashi.html'],
  ['duplicate path','PATH',m=>m.files[1]=m.files[0]],
  ['directory version mismatch','MANIFEST',m=>m.version='2'],
]) test(name+' leaves the whole game on its shipped reader',t=>{
  const f=fixture(t);
  const dir=f.publish('1',{[reader]:"module.exports='updated'",[helper]:'123456789'},edit || undefined);
  after?.(dir);
  const run=f.begin();
  assert.equal(run.snapshot,null);
  assert.equal(run.requireAdapt(reader),require(path.join(f.root,reader)));
  assert.equal(f.logs[0].reason,reason);
});

test('a native file in a package that does not declare native-components leaves the game on its shipped reader',t=>{
  const f=fixture(t), native='native/megulit-engine.exe';
  const dir=f.publish('1',{[reader]:"module.exports='updated'",[native]:'fixture'});
  assert.equal(f.begin().snapshot,null);
  assert.equal(f.logs.at(-1).reason,'MANIFEST');
  put(path.join(dir,'files',native),'changed');
  assert.equal(f.begin().snapshot,null);
  assert.equal(f.logs.at(-1).reason,'HASH');
  assert.equal(fs.existsSync(path.join(f.root,'adapt-native')),false);
});

test('a linked files directory cannot supply files from outside a package',t=>{
  const f=fixture(t), dir=f.publish('1',{[reader]:shipped});
  const files=path.join(dir,'files'), outside=path.join(f.root,'outside');
  fs.renameSync(files,outside);
  fs.symlinkSync(outside,files,process.platform==='win32'?'junction':'dir');
  assert.equal(f.begin().snapshot,null);
  assert.equal(f.logs[0].reason,'PATH');
});

test('a running game keeps verified bytes, dependencies and its module cache when another version arrives',t=>{
  const f=fixture(t), entry="module.exports=require('./higurashi-rows.cjs')+require('./file-key.cjs')";
  put(path.join(f.root,'services/original-engines/file-key.cjs'),"module.exports='!'");
  const dir=f.publish('1',{[reader]:entry,[helper]:"module.exports='一'"});
  const first=f.begin();
  put(path.join(dir,'files',helper),"module.exports='替'");
  put(path.join(dir,'files/services/original-engines/file-key.cjs'),"throw Error('unsigned')");
  f.publish('2',{[reader]:entry,[helper]:"module.exports='二'"});
  const second=f.begin();
  assert.equal(second.requireAdapt(reader),'二!');
  assert.equal(first.requireAdapt(reader),'一!');
  assert.equal(require(path.join(f.root,reader)),'内置台词\r\n二行目');
});

{
  const stage='reader-crash';
  test('two consecutive '+stage+' outcomes on distinct launches restore the last working version',t=>{
    const f=fixture(t), make=v=>f.publish(v,{[reader]:'module.exports='+JSON.stringify(v)});
    make('1'); f.begin().finish('ok');
    make('2');
    const stale=f.begin(), first=f.begin();
    stale.finish(stage); first.finish(stage); first.finish(stage);
    const second=f.begin();
    assert.equal(second.requireAdapt(reader),'2');
    second.finish(stage);
    assert.equal(second.requireAdapt(reader),'2');
    assert.equal(f.begin().requireAdapt(reader),'1');
    assert.equal(JSON.parse(fs.readFileSync(path.join(f.store,'state.json')))[engine].current,'1');
    assert.equal(f.logs.filter(e=>e.event==='rollback').length,1);
    make('3'); assert.equal(f.begin().requireAdapt(reader),'3');
  });
}
test('hook and Unity plugin failures of a JS-only package never retire it, however often a game repeats them',t=>{
  const f=fixture(t);
  f.publish('1',{[reader]:"module.exports='trial'"});
  for (let launch=0;launch<4;launch++) {
    const s=f.begin(); assert.equal(s.requireAdapt(reader),'trial');
    s.finish('plugin-start'); s.finish('hook-connect');
  }
  assert.equal(f.begin().requireAdapt(reader),'trial');
  assert.deepEqual(f.logs.filter(e=>e.event==='rollback'),[]);
});

test('uncounted stages and a successful run interrupt a failure streak; a first release rolls back to shipped bytes',t=>{
  const f=fixture(t);
  f.publish('1',{[reader]:"module.exports='trial'"});
  for (const stage of ['reader-crash','plugin-start','reader-crash','ok','reader-crash']) {
    const s=f.begin(); assert.equal(s.requireAdapt(reader),'trial'); s.finish(stage);
  }
  const last=f.begin(); assert.equal(last.requireAdapt(reader),'trial'); last.finish('reader-crash');
  assert.equal(f.begin().requireAdapt(reader),require(path.join(f.root,reader)));
});

test('a script-model worker reads the pinned engine and keeps its disk cache separate across launches',async t=>{
  const f=fixture(t), exe=path.join(f.root,'game','Novel.exe');
  const script=require('../services/script-model.cjs');
  const profileSource="module.exports={engine:'higurashi',matches:()=>true,settings:{source:{scriptSemantics:true}}}";
  const publish=(v,text)=>f.publish(v,{[profile]:profileSource,[reader]:
    "module.exports={semanticSources:()=>[],semanticScenes:()=>[{records:[{kind:'dialogue',text:"+JSON.stringify(text)+"}]}]}"});
  const options={...f.options,install:undefined};
  const begin=()=>components.start(f.root,exe,'Unity (Higurashi)',options);
  const hooks={setScriptModel(value){this.model=value;}};
  const bind=()=>script.bind(hooks,f.root,exe,{engine:'unity',source:{scriptSemantics:true}});
  t.after(()=>components.end(components.forGame(exe)));
  publish('1','甲');const first=begin();
  await bind();assert.equal(hooks.model[0].records[0].text,'甲');
  publish('2','乙');
  await bind();assert.equal(hooks.model[0].records[0].text,'甲');
  begin();components.end(first);
  await bind();assert.equal(hooks.model[0].records[0].text,'乙');
  assert.equal(fs.readdirSync(path.join(f.root,'cache','script-model')).length,2);
});

test('reader worker crashes on two launches retire the trial without replacing an active game',async t=>{
  const f=fixture(t), exe=path.join(f.root,'game','Novel.exe');
  const profileSource="module.exports={matches:()=>true,settings:{}}";
  f.publish('1',{[profile]:profileSource,[reader]:"throw Error('trial reader failed')"});
  const script=require('../services/script-model.cjs');
  for(let attempt=0;attempt<2;attempt++) {
    const run=components.start(f.root,exe,'Unity (Higurashi)',{...f.options,install:undefined});
    const hooks={setScriptModel(value){this.model=value;}};
    await script.bind(hooks,f.root,exe,{engine:'unity',source:{scriptSemantics:true}});
    assert.equal(hooks.model,null);
    assert.equal(run.snapshot.version,'1');
    components.end(run);
  }
  assert.equal(f.begin().snapshot,null);
  assert.equal(f.logs.at(-1).stage,'reader-crash');
});

test('a Unity session reports abnormal exit before the first plugin response only; a JS-only package survives it',t=>{
  const f=fixture(t), {UnityTextPath}=require('../core/text-paths-unity.cjs');
  f.publish('1',{[reader]:"module.exports='trial'"});
  const reported=[];
  for (const [line,code] of [['',0],['ToMe_UNITY status ready',1],['',1],['',1]]) {
    const run=f.begin(); assert.equal(run.requireAdapt(reader),'trial');
    const unity=new UnityTextPath();
    unity.onStartupFailure=()=>{reported.push(code);run.finish('plugin-start');};
    if(line)unity.line(line);
    unity.exited(code);
  }
  assert.deepEqual(reported,[1,1]);
  assert.equal(f.begin().snapshot?.version,'1');
  assert.deepEqual(f.logs.filter(e=>e.event==='rollback'),[]);
});

test('the profile registry applies signed settings only to the running game that selected them',t=>{
  const f=fixture(t), exe=path.join(f.root,'novel.exe'), other=path.join(f.root,'other.exe');
  const options={...f.options, install:undefined};
  const choice=exe=>components.profileFor({exe,engine:'unity'}).choice.filters;
  const original=choice(exe);
  const publish=(version,filter)=>f.publish(version,{[profile]:
    "module.exports={engine:'higurashi',matches:()=>true,settings:{choice:{filters:["+JSON.stringify(filter)+"]}}}"});
  publish('1','signed-v1');
  const run=components.start(f.root,exe,'Unity (Higurashi)',options);
  t.after(()=>components.end(components.forGame(exe)));
  assert.deepEqual(choice(exe),['signed-v1']);
  assert.deepEqual(choice(other),original);
  publish('2','signed-v2'); assert.deepEqual(choice(exe),['signed-v1']);
  components.end(run); assert.deepEqual(choice(exe),original);
  components.start(f.root,exe,'Unity (Higurashi)',options);
  assert.deepEqual(choice(exe),['signed-v2']);
});

test('the installed status reader cannot replace a running component index',t=>{
  const f=fixture(t), dir=path.join(f.root,'novel'), exe=path.join(dir,'HigurashiEp01.exe');
  const script=path.join(dir,'HigurashiEp01_Data','StreamingAssets','Scripts','scene.txt');
  const text='今日はいい天気ですね';
  put(exe,'fixture'); put(script,'OutputLine(NULL,"'+text+'",NULL,"Good morning",Line_Normal);');
  const base=require('../services/original-text.cjs'), id='novel';
  const db={prepare:()=>({get:()=>({id,executable:exe})})};
  const before=base.scanRunning(f.root,id,exe), baseIndex=before.runtime.index;
  const installedBytes=fs.readFileSync(baseIndex);
  // Change only the parser result. The sources contributing to the game's fingerprint stay identical.
  const shippedReader=fs.readFileSync(require.resolve('../'+reader),'utf8');
  f.publish('1',{[reader]:shippedReader+"\nconst readScenes=module.exports.scenes;module.exports.scenes=dir=>readScenes(dir).map(scene=>({...scene,parse:()=>module.exports.parse(Buffer.from(scene.read().toString().replace('今日はいい天気ですね','こんばんは、夜ですね')),scene.name)}));"});
  const session=components.start(f.root,exe,'Unity (Higurashi)',{...f.options,install:undefined});
  t.after(()=>components.end(session));
  const active=session.requireAdapt('services/original-text.cjs');
  const line='こんばんは、夜ですね';
  const run=active.scanRunning(f.root,id,exe);
  assert.deepEqual(active.provider(f.root,exe,{id}).resolve(line).indices,[0]);
  const storedRuntime=()=>JSON.parse(fs.readFileSync(path.join(f.root,'data','config','original-text.json')))[id].runtime;
  assert.deepEqual(storedRuntime(),before.runtime);
  assert.notEqual(run.runtime.index,baseIndex);
  assert.deepEqual(active.readIndex(run.runtime.index).lines,['こんばんは、夜ですね']);
  const activeKey=active.providerKey(f.root,exe,id);
  base.status(f.root,db,id);
  assert.equal(active.providerKey(f.root,exe,id),activeKey);
  assert.deepEqual(active.provider(f.root,exe,{id}).resolve(line).indices,[0]);
  assert.deepEqual(fs.readFileSync(baseIndex),installedBytes);
  assert.equal(base.scanRunning(f.root,id,exe).runtime.reader,before.runtime.reader);
  assert.equal(active.scanRunning(f.root,id,exe).runtime.reader,run.runtime.reader);
  assert.deepEqual(active.readIndex(run.runtime.index).lines,['こんばんは、夜ですね']);
});

test('a game started through a directory junction resolves and releases the same component session',t=>{
  const f=fixture(t), exe=path.join(f.root,'real','novel.exe'), alias=path.join(f.root,'alias');
  put(exe,'fixture');
  fs.symlinkSync(path.dirname(exe),alias,process.platform==='win32'?'junction':'dir');
  const launcher=path.join(alias,path.basename(exe));
  f.publish('1',{[reader]:shipped});
  const run=components.start(f.root,launcher,'Unity (Higurashi)',f.options);
  t.after(()=>components.end(run));
  assert.equal(components.forGame(exe),run);
  const shadow=path.join(f.root,'shadow','copy.exe');
  components.bindAlias(shadow,run);
  assert.equal(components.forGame(shadow),run);
  components.end(run);
  assert.equal(components.forGame(launcher),undefined);
  assert.equal(components.forGame(shadow),undefined);
});

test('a launch with no outcome interrupts the consecutive failure count',t=>{
  const f=fixture(t); f.publish('1',{[reader]:shipped});
  f.begin().finish('reader-crash');
  f.begin(); // Closed before any stage completed.
  f.begin().finish('reader-crash');
  const next=f.begin();
  assert.equal(next.snapshot?.version,'1'); next.finish('reader-crash');
  assert.equal(f.begin().snapshot,null);
});

test('equal numeric release names select the full version; a profile-only package reuses the installed text provider',t=>{
  const f=fixture(t), exe=path.join(f.root,'novel.exe');
  f.publish('1.0.0',{[profile]:"module.exports={engine:'higurashi'}"});
  f.publish('1',{[reader]:shipped});
  const run=components.start(f.root,exe,'Unity (Higurashi)',f.options);
  t.after(()=>components.end(run));
  assert.equal(run.snapshot.version,'1.0.0');
  assert.equal(components.originalTextFor(exe),require('../services/original-text.cjs'));
});

// A Higurashi folder whose signed reader turns its one line into another, so the two readers' indexes differ.
function signedReaderGame(t,f) {
  const dir=path.join(f.root,'novel'), exe=path.join(dir,'HigurashiEp01.exe');
  put(exe,'fixture');
  put(path.join(dir,'HigurashiEp01_Data','StreamingAssets','Scripts','scene.txt'),'OutputLine(NULL,"今日はいい天気ですね",NULL,"Good morning",Line_Normal);');
  const shippedReader=fs.readFileSync(require.resolve('../'+reader),'utf8');
  f.publish('1',{[reader]:shippedReader+"\nconst readScenes=module.exports.scenes;module.exports.scenes=dir=>readScenes(dir).map(scene=>({...scene,parse:()=>module.exports.parse(Buffer.from(scene.read().toString().replace('今日はいい天気ですね','こんばんは、夜ですね')),scene.name)}));"});
  const start=()=>{const s=components.start(f.root,exe,'Unity (Higurashi)',{...f.options,install:undefined});t.after(()=>components.end(s));return s;};
  return {dir,exe,id:'novel',line:'こんばんは、夜ですね',start,cache:s=>path.join(f.root,'cache','adapt-original-text',s.snapshot.digest,'state.json')};
}

test('a signed reader reads the running script in the text-source worker once per launch, and an unready result is read again next launch',async t=>{
  const f=fixture(t), g=signedReaderGame(t,f);
  const worker=require('../services/text-source-worker.cjs'), realRun=worker.run, calls=[];
  t.mock.method(worker,'run',(...args)=>{calls.push(args);return new Promise(()=>{});});
  let session=g.start(), active=session.requireAdapt('services/original-text.cjs');
  active.providerKey(f.root,g.exe,g.id); active.providerKey(f.root,g.exe,g.id);
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].slice(0,3),[f.root,'scanRunning',[g.id,g.exe]]);
  assert.equal(calls[0][3].snapshot,session.snapshot);
  assert.equal(fs.existsSync(g.cache(session)),false);
  await realRun(f.root,'scanRunning',[g.id,g.exe],{snapshot:session.snapshot});
  assert.deepEqual(active.provider(f.root,g.exe,{id:g.id}).resolve(g.line).indices,[0]);
  components.end(session);
  session=g.start(); session.requireAdapt('services/original-text.cjs').providerKey(f.root,g.exe,g.id);
  assert.equal(calls.length,1);
  components.end(session);
  const cached=JSON.parse(fs.readFileSync(g.cache(session)));
  cached[g.id]={status:'preparing',error:'SCRIPT_PREPARING',runtime:null,gameDir:g.dir};
  fs.writeFileSync(g.cache(session),JSON.stringify(cached));
  session=g.start(); session.requireAdapt('services/original-text.cjs').providerKey(f.root,g.exe,g.id);
  assert.equal(calls.length,2);
});

test('the component cache keeps only reader-derived fields; a patch set on the game page is not overridden',t=>{
  const f=fixture(t), g=signedReaderGame(t,f), base=require('../services/original-text.cjs');
  base.scanRunning(f.root,g.id,g.exe);
  const session=g.start(), active=session.requireAdapt('services/original-text.cjs');
  active.scanRunning(f.root,g.id,g.exe);
  active.clearPatch(f.root,g.id);
  const installed=path.join(f.root,'data','config','original-text.json'), saved=JSON.parse(fs.readFileSync(installed));
  saved[g.id]={...saved[g.id],patch:{index:'zh-index.json',version:5},patchStatus:'ready',mode:'off'};
  fs.writeFileSync(installed,JSON.stringify(saved));
  const key=JSON.parse(active.providerKey(f.root,g.exe,g.id));
  assert.deepEqual([key[2],key[5],key[6]],['off','ready','zh-index.json']);
  const derived=['engine','runtime','status','error','detail','preparing','gameDir','alignment','patchAlignment','updatedAt'];
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(g.cache(session)))[g.id]).filter(k=>!derived.includes(k)),[]);
});

test('a state row without a working list and a short release name naming the same version still load the package',t=>{
  const f=fixture(t);
  f.publish('1.0.0',{[reader]:"module.exports='trial'"});
  fs.writeFileSync(path.join(f.store,'state.json'),JSON.stringify({[engine]:{current:'1.0.0'}}));
  assert.equal(f.begin().snapshot?.version,'1.0.0');
  fs.writeFileSync(path.join(f.store,'state.json'),JSON.stringify({[engine]:{working:['1'],blocked:'1'}}));
  assert.equal(f.begin().snapshot?.version,'1.0.0');
  assert.deepEqual(f.logs,[]);
});

test('a release refuses the development component key and accepts a replaced one',t=>{
  const check=require('../tools/adapt-component-release-keys.cjs');
  const file=path.join(sandbox,'keys.json');
  const [devKey]=check.DEVELOPMENT_KEYS;
  fs.writeFileSync(file,JSON.stringify({keys:[{id:'c1',alg:'ed25519',publicKey:devKey}]}));
  assert.deepEqual(check.problems(file),['c1 is the development key']);
  const {publicKey}=crypto.generateKeyPairSync('ed25519');
  fs.writeFileSync(file,JSON.stringify({keys:[{id:'c1',alg:'ed25519',publicKey:publicKey.export({format:'der',type:'spki'}).toString('base64')}]}));
  assert.deepEqual(check.problems(file),[]);
  fs.writeFileSync(file,JSON.stringify({keys:[]}));
  assert.deepEqual(check.problems(file),['no active key']);
});

test('a Higurashi game the library only calls Unity selects the higurashi package through the framework check',t=>{
  const f=fixture(t), dir=path.join(f.root,'novel'), exe=path.join(dir,'HigurashiEp01.exe');
  put(exe,'fixture'); put(path.join(dir,'HigurashiEp01_Data','StreamingAssets','Scripts','scene.txt'),'');
  f.publish('1',{[reader]:"module.exports='trial'"});
  const run=components.start(f.root,exe,'Unity',f.options);
  t.after(()=>components.end(run));
  assert.equal(run?.snapshot?.version,'1');
  assert.equal(run.requireAdapt(reader),'trial');
});

test('a TyranoScript game selects the package named by its reader and replaces the installed static index after the worker scan',async t=>{
  const f=fixture(t), dir=path.join(f.root,'tyrano'), exe=path.join(dir,'Game.exe'), id='tyrano-game', tyrano='services/original-engines/tyrano.cjs';
  put(exe,'MZ'); put(path.join(dir,'index.html'),'<html>'); put(path.join(dir,'tyrano','tyrano.base.js'),'//');
  put(path.join(dir,'data','scenario','first.ks'),'*start\nこんにちは、元気ですか。[p]\n');
  const base=require('../services/original-text.cjs');
  assert.ok(base.scanRunning(f.root,id,exe).runtime?.index);
  const shippedReader=fs.readFileSync(require.resolve('../'+tyrano),'utf8');
  f.publish('1',{[tyrano]:shippedReader+"\nconst parseScript=engine.parse;engine.parse=(bytes,...rest)=>parseScript(Buffer.from(Buffer.from(bytes).toString().replace('こんにちは、元気ですか','こんばんは、夜ですね')),...rest);"},undefined,'tyrano');
  const worker=require('../services/text-source-worker.cjs'), realRun=worker.run, scans=[];
  t.mock.method(worker,'run',(...args)=>{const run=realRun(...args);scans.push(run);return run;});
  const session=components.start(f.root,exe,'TyranoScript',{...f.options,install:undefined});
  t.after(()=>components.end(session));
  assert.equal(session?.snapshot?.engine,'tyrano');
  const active=components.originalTextFor(exe);
  assert.deepEqual(active.provider(f.root,exe,{id}).resolve('こんにちは、元気ですか。').indices,[0]);
  assert.equal(scans.length,1); await scans[0];
  assert.deepEqual(active.provider(f.root,exe,{id}).resolve('こんばんは、夜ですね。').indices,[0]);
  assert.deepEqual(base.provider(f.root,exe,{id}).resolve('こんにちは、元気ですか。').indices,[0]);
});

test('a session\'s scoped modules are not kept by the long-lived loader module after the session ends',t=>{
  const f=fixture(t), loader=require.cache[require.resolve('../services/adapt-components.cjs')];
  f.publish('1',{[reader]:"module.exports=require('./higurashi-rows.cjs')",[helper]:"module.exports='一'"});
  const before=loader.children.length;
  for (let launch=0;launch<3;launch++) { const run=f.begin(); assert.equal(run.requireAdapt(reader),'一'); run.finish('ok'); }
  assert.equal(loader.children.length,before);
});
