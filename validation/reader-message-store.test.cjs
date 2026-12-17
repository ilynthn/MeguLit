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
