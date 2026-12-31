// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The jp_ / anki_ / seed_ actions live outside bridge.cjs. dispatch must route every one of them, await it before the
   database closes, and hand over its own require and helpers. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const services=path.join(__dirname,'..','services'),read=f=>fs.readFileSync(path.join(services,f),'utf8');
const GROUPS={jp_:'japanese-actions.cjs',anki_:'anki-actions.cjs',seed_:'seed-actions.cjs'};
const DEPS={jp_:['require','fs','path','spawn','importedExecutable','scriptActivity','enableRestoredTranslation','pairRestoredTranslation'],anki_:['require','path','store','findAnki'],seed_:['require']};
function bridge(modules={}){
 const state={closed:0},db={close(){state.closed++;}},module={exports:{}};
 const store={openStore:()=>db},deps={'./store.cjs':store,'./relay-gate.cjs':{install(){}},...modules};
 const req=id=>{if(Object.hasOwn(deps,id))return deps[id];if(id.startsWith('node:'))return require(id);throw Error('UNEXPECTED_DEPENDENCY:'+id);};req.main=null;
 vm.runInNewContext('(function(require,module,exports,__dirname,process){'+read('bridge.cjs')+'\n})',{Buffer,console,setTimeout,clearTimeout},{filename:'bridge.cjs'})(req,module,module.exports,services,{env:{MEGULIT_ROOT:services}});
 return {dispatch:module.exports.dispatch,state,db,req,store};
}
const turn=()=>new Promise(r=>setImmediate(r));
for(const [prefix,file] of Object.entries(GROUPS)){
 test(prefix+' actions reach '+file+' with the request, the runtime and what they need, and hold the database open',async()=>{
  let seen,release;const gate=new Promise(r=>{release=r;});
  const b=bridge({['./'+file]:{async handle(...args){seen=args;await gate;return {done:true};}}});
  const request={action:prefix+'anything'},runtime={},pending=b.dispatch(request,runtime);await turn();
  assert.equal(b.state.closed,0,'the database stays open while the action runs');
  const [db,root,req,rt,deps]=seen;assert.equal(db,b.db);assert.equal(root,path.resolve(services));assert.equal(req,request);assert.equal(rt,runtime);
  assert.deepEqual(Object.keys(deps),DEPS[prefix]);const real={require:b.req,fs,path,spawn:require('node:child_process').spawn,store:b.store};
  for(const k of DEPS[prefix]){if(k in real)assert.equal(deps[k],real[k],k);else assert.equal(deps[k].name,k);}assert.equal(deps.require,b.req,'a module swapped inside bridge.cjs reaches the action');
  release();assert.equal((await pending).done,true);assert.equal(b.state.closed,1);
 });
 test(prefix+' failures close the database and keep their code',async()=>{
  const b=bridge({['./'+file]:{async handle(){await turn();throw Error('FIXTURE_FAILED');}}});
  await assert.rejects(b.dispatch({action:prefix+'x'}),/FIXTURE_FAILED/);assert.equal(b.state.closed,1);
 });
 test('an unknown '+prefix+' action is refused as before',async()=>{
  const b=bridge({['./'+file]:require('../services/'+file)});
  await assert.rejects(b.dispatch({action:prefix+'no_such_action'}),/^Error: UNKNOWN_ACTION$/);assert.equal(b.state.closed,1);
 });
 test('no '+prefix+' case is left in bridge.cjs, where the prefix route would hide it',()=>{
  assert.doesNotMatch(read('bridge.cjs'),new RegExp(`case ?['"\`]${prefix}`));
  const labels=[...read(file).matchAll(/case ?['"`]([^'"`]+)['"`]/g)].map(m=>m[1]);
  assert.ok(labels.length);assert.equal(new Set(labels).size,labels.length,'no label twice');for(const l of labels)assert.ok(l.startsWith(prefix),l);
 });
}
test('an action of another group does not reach these files',async()=>{
 const b=bridge();await assert.rejects(b.dispatch({action:'nope'}),/^Error: UNKNOWN_ACTION$/);
 for(const action of ['jp','anki','seed','jpx','xjp_auto_get'])await assert.rejects(b.dispatch({action}),/^Error: UNKNOWN_ACTION$/);
});
test('the actions ask for modules only through the require dispatch passes',async()=>{
 for(const [action,file,id,reply] of [['jp_auto_get','japanese-actions.cjs','../core/japanese-auto.cjs',{read:()=>({enabled:'fixture'})}],
  ['anki_install_status','anki-actions.cjs','../core/anki-installer.cjs',{status:()=>({enabled:'fixture'})}],
  ['seed_stats','seed-actions.cjs','./seed-stats.cjs',{stats:()=>({enabled:'fixture'})}]]){
  const r=await bridge({['./'+file]:require('../services/'+file),[id]:reply}).dispatch({action});assert.equal(r.enabled,'fixture',action);
 }
 for(const file of Object.values(GROUPS))assert.doesNotMatch(read(file).split('async function handle')[0],/require\(/,file+' loads nothing at the top');
});
test('the Japanese actions open Explorer and check files through what dispatch passes',async t=>{
 t.mock.method(require('../core/explorer.cjs'),'elevated',async()=>false);
 const {handle}=require('../services/japanese-actions.cjs'),spawned=[],checked=[];
 const modules={'node:path':path,'../core/explorer.cjs':require('../core/explorer.cjs'),'../core/japanese-restore.cjs':{},'../core/japanese-import.cjs':{detect:()=>null},'../core/japanese-import-original.cjs':{readManifest:()=>null},'./embedded-japanese-jobs.cjs':{},'./embedded-japanese.cjs':{manifest:()=>null},
  '../core/game-language-switch.cjs':{_internal:{steamApp:()=>({appid:'42'})}},'./japanese-restore-options.cjs':{forExecutable:()=>({})}};
 const db={prepare:()=>({get:()=>({executable:'H:/fixture/game.exe'})})};
 const run=request=>handle(db,'H:/fixture-root',{id:'g1',...request},null,{path,require:id=>{if(Object.hasOwn(modules,id))return modules[id];throw Error('UNEXPECTED_DEPENDENCY:'+id);},
  fs:{existsSync:f=>{checked.push(f);return f.endsWith('here.iso');}},spawn:(...args)=>{spawned.push(args);return {on(name,go){if(name==='spawn')queueMicrotask(go);},unref(){}};}});
 assert.deepEqual(await run({action:'jp_restore_steam'}),{ok:true,appid:'42'});assert.deepEqual(spawned.pop().slice(0,2),['explorer.exe',['steam://nav/games/details/42']]);
 assert.deepEqual(await run({action:'jp_import_reveal',path:'H:/fixture/here.iso'}),{ok:true});assert.equal(checked.length,1);assert.deepEqual(spawned.pop()[1],['/select,"'+path.resolve('H:/fixture/here.iso')+'"']);
 await assert.rejects(run({action:'jp_import_reveal',path:'H:/fixture/gone.iso'}),/IMPORT_SOURCE_MISSING/);assert.equal(spawned.length,0);
});
