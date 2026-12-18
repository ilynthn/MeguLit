// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-reader-dispatch-'));
process.env.MEGULIT_ROOT = root;
test.after(() => fs.rmSync(root, {recursive:true,force:true}));

const {dispatch} = require('../services/bridge.cjs');
const {Runtime} = require('../services/runtime.cjs');
const {Reader} = require('../services/reader.cjs');
const store = require('../services/store.cjs');

function setup() {
  const sent = [];
  const runtime = Object.assign(Object.create(Runtime.prototype), {
    root, folder:path.join(root,'data','config'), libraryOnly:() => false,
    readerStatus:() => ({ready:true})
  });
  runtime.reader = Object.assign(Object.create(Reader.prototype), {
    root, runtime, gal:{send:message => sent.push(message)}
  });
  return {sent,runtime};
}

test('作品库锁定时，阅读层仍能加载语言、外观、布局和界面状态，无需扫描游戏', async t => {
  const {runtime}=setup();
  fs.mkdirSync(path.join(root,'data'),{recursive:true});
  fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify({language:'ja',accent:'#345678'}));
  fs.writeFileSync(path.join(root,'data','ui-state.json'),JSON.stringify({'megulit-menu-tab':'learn'}));
  const whole=await dispatch({action:'home'},runtime);
  assert.ok(Array.isArray(whole.games));
  const open=t.mock.method(store,'openStore',() => { throw Error('database is locked'); });
  const database=t.mock.method(require('../services/brand-migration.cjs'),'databasePath');
  const config=t.mock.method(runtime,'config',() => ({}));
  const appearance=await dispatch({action:'home',preferencesOnly:true},runtime);
  const saved=await dispatch({action:'ui_state'},runtime);
  const bootstrap=await dispatch({action:'reader_bootstrap'},runtime);
  assert.deepEqual(appearance,{preferences:whole.preferences});
  assert.deepEqual(await dispatch({action:'preferences'},runtime),whole.preferences);
  assert.equal(appearance.preferences.language,'ja');
  assert.equal(appearance.preferences.accent,'#345678');
  assert.equal(saved['megulit-menu-tab'],'learn');
  assert.ok(bootstrap.readerLayout && bootstrap.native && bootstrap.engines);
  assert.equal(open.mock.callCount(),0);
  assert.equal(database.mock.callCount(),0);
  assert.equal(config.mock.callCount(),0);
  await assert.rejects(dispatch({action:'reader_bootstrap'}),/PERSISTENT_RUNTIME_REQUIRED/);
  await assert.rejects(dispatch({action:'home'}),/database is locked/);
});

test('有现行界面状态时不再读取历史副本，现行文件损坏时仍能读回旧状态', async t => {
  const file=path.join(root,'data','ui-state.json');
  const old=path.join(root,'migration','baseline-20261103','config','ui-state.json');
  fs.mkdirSync(path.dirname(old),{recursive:true});
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(old,JSON.stringify({'megulit-menu-tab':'legacy'}));
  fs.writeFileSync(file,JSON.stringify({'megulit-menu-tab':'current'}));
  const read=store.readJSON,seen=[];
  t.mock.method(store,'readJSON',function(name,...args){
    if(name===file||name===old)seen.push(name);
    return read(name,...args);
  });
  const state=()=>dispatch({action:'ui_state'});
  assert.equal((await state())['megulit-menu-tab'],'current');
  assert.deepEqual(seen,[file]);
  fs.writeFileSync(file,'{');
  assert.equal((await state())['megulit-menu-tab'],'legacy');
  assert.deepEqual(seen,[file,file,old]);
});

test('库被锁定时仍逐条上报模块状态，启动就绪可查且不读取语音配置', async t => {
  const {runtime}=setup(), events=[];
  runtime.emit=event => events.push([event,runtime.readerPhase]);
  const open=t.mock.method(store,'openStore',() => { throw Error('database is locked'); });
  const config=t.mock.method(runtime,'config',() => ({}));
  const phases=(await import('../web/reader/module-list.js')).modules.map(name=>'loading:'+name).concat('ready');
  for (const phase of phases) {
    assert.deepEqual(await dispatch({action:'reader_health',phase},runtime),{saved:true});
  }
  assert.deepEqual(events,phases.map(phase=>['reader-health',phase]));
  assert.equal(runtime.readerReady,true);
  assert.equal(open.mock.callCount(),0);
  assert.equal(config.mock.callCount(),0);
  const log=fs.readFileSync(path.join(root,'logs','reader-startup.log'),'utf8').trim().split('\n');
  assert.deepEqual(log.map(line=>line.split(' ')[1]),phases);
  runtime.libraryOnly=()=>true;
  assert.deepEqual(await dispatch({action:'reader_health',phase:'ready'},runtime),{saved:false,libraryOnly:true});
  await assert.rejects(dispatch({action:'reader_health'}),/PERSISTENT_RUNTIME_REQUIRED/);
});

test('启动日志反复越过上限只留当前和上一份，末条故障在返回前可见', async t => {
  const {runtime}=setup();
  runtime.emit=()=>{};
  runtime.reader.stop=async()=>{};
  const dir=path.join(root,'logs'),file=path.join(dir,'reader-startup.log');
  fs.mkdirSync(dir,{recursive:true});
  for (let n=0; n<3; n++) {
    const previous=String(n).repeat(512*1024);
    fs.writeFileSync(file,previous);
    await runtime.call({action:'reader_health',phase:'module:settings',error:'failure-'+n});
    const current=fs.readFileSync(file,'utf8');
    assert.ok(current.length<200);
    assert.ok(current.includes('failure-'+n));
    assert.equal(fs.readFileSync(file+'.previous','utf8'),previous);
    assert.deepEqual(fs.readdirSync(dir).filter(n=>n.startsWith('reader-startup.')).sort(),
      ['reader-startup.log','reader-startup.log.previous']);
  }
});

test('连续上报阅读层区域不持有额外数据库连接，也不读取语音配置', async t => {
  const {sent,runtime} = setup();
  let live=0, peak=0;
  t.mock.method(store,'openStore',() => {
    peak=Math.max(++live,peak);
    return {close(){ --live; }};
  });
  const config=t.mock.method(runtime,'config',() => ({}));
  const regions=[{x:100,y:200,width:800,height:80}];
  const batch=Array.from({length:128},(_,i) => dispatch({
    action:'reader_message',message:{type:'galHitRegions',regions,seq:i+1,dpr:1}
  },runtime));
  const responses=await Promise.all(batch);
  assert.ok(responses.every(r => r.replies.length===0));
  assert.deepEqual(sent.map(m => m.seq),Array.from({length:128},(_,i) => i+1));
  assert.ok(sent.every(m => m.type==='hitRegions' && m.regions===regions));
  assert.equal(live,0);
  assert.equal(peak,0,'转发每个区域都打开了一条数据库连接');
  assert.equal(config.mock.callCount(),0);
});

test('库数据库不可用时状态查询和阅读层调用仍返回结果，保留仅文库模式和停止检查', async t => {
  const {sent,runtime}=setup();
  t.mock.method(store,'openStore',() => { throw Error('database is locked'); });
  runtime.reader.invoke=(command,args) => ({command,args});
  const request={action:'reader_invoke',command:'lookup',args:{text:'桜'}};
  await dispatch({action:'reader_message',message:{type:'galHitRegions',regions:[],seq:37}},runtime);
  assert.equal(sent[0].seq,37);
  assert.deepEqual(await dispatch({action:'reader_status'},runtime),{ready:true});
  assert.deepEqual(await dispatch(request,runtime),{command:'lookup',args:{text:'桜'}});
  await assert.rejects(dispatch(request), /PERSISTENT_RUNTIME_REQUIRED/);
  runtime.libraryOnly=() => true;
  assert.deepEqual(await dispatch(request,runtime),{libraryOnly:true,attached:false,replies:[]});
  runtime.stopped=true;
  await assert.rejects(dispatch(request,runtime),/RUNTIME_STOPPED/);
});
