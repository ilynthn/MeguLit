// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {spawnSync} = require('node:child_process');
const {compileRoslyn} = require('./helpers/roslyn-compile.cjs');
const {HookNative} = require('../core/hook-native.cjs');
const {profileFor} = require('../core/profiles/index.cjs');
const {replay} = require('./helpers/hook-replay.cjs');

const retail = {engine:'bgi',exeSha256:require('../The Seed/bgi/aiyoku-no-eustia/game.json').builds[0]};
const profile = profileFor(retail);
test('a newer BGI stream with the same name can still switch and does not hide on a side page', () => {
 const newer = profileFor({engine:'bgi',exeSha256:require('../The Seed/bgi/subahibi/game.json').builds[0]});
 const host = new HookNative({},()=>{}), requests = [];
 host.profile = newer;
 host.process = {};
 host.trace = () => {};
 host.send = m => requests.push(m.id);
 host.state.hookThreads = [{id:'story',name:'BGI',selected:true},{id:'next',name:'EmbedBGI'}];
 host.select('next');
 assert.deepEqual(requests,['next']);
 const lines = ['遠くに街が見える。','夜が明けてきた。'];
 const messages = [...lines.map(text=>({type:'hookSource',sourceName:'BGI',text})),
  {type:'hookAuxText',sourceName:'WideCharToMultiByte',text:lines.join('')}];
 const {events} = replay(messages.map((m,i)=>({m,t:1000+i*2000})),{profile:newer,name:'BGI.exe'});
 assert.deepEqual(events.filter(e=>e.type==='hookDialog'),[]);
});

test('a game can opt out of the BGI side-stream backlog rule without changing the dialogue stream', () => {
 const off = profileFor({...retail,user:{page:{sideBacklog:false}}});
 const lines = ['遠くに街が見える。','夜が明けてきた。'];
 const messages = [...lines.map(text=>({type:'hookSource',sourceName:'BGI',text})),
  {type:'hookAuxText',sourceName:'WideCharToMultiByte',text:lines.join('')}];
 const {events} = replay(messages.map((m,i)=>({m,t:1000+i*2000})),{profile:off,name:'BGI.exe'});
 assert.deepEqual(events.filter(e=>e.type==='hookDialog'),[]);
 assert.deepEqual(events.filter(e=>e.hookSource).map(e=>e.hookSource),lines);
 assert.equal(profileFor({}).page.sideBacklog,false);
 assert.equal(profile.page.sideBacklog,true);
 assert.equal(off.page.sideBacklog,false);
 assert.deepEqual(off.source.keepStream,profile.source.keepStream);
});

test('a redraw with an inline speaker restores the same body without publishing it twice', () => {
 const first = '空が明るくなった。', body = '「やがて夜が明けた。」';
 const story = text => ({type:'hookSource',sourceName:'BGI',text});
 const spoken = '【太郎】'+body;
 const messages = [story(first),story(spoken),
  {type:'hookAuxText',sourceName:'WideCharToMultiByte',text:first+body},story(spoken)];
 const {events} = replay(messages.map((m,i)=>({m,t:1000+i*2000})),{profile,name:'BGI.exe'});
 assert.deepEqual(events.filter(e=>e.type==='hookDialog').map(e=>e.visible),[false,true]);
 assert.deepEqual(events.filter(e=>e.hookSource).map(e=>e.hookSource),[first,body]);
});

test('a page of old BGI lines hides the reader until the current dialogue is drawn again', () => {
 const lines = ['遠くに街が見える。','《特別被災地区》──','通称《牢獄》。'];
 const story = text => ({type:'hookSource',sourceName:'BGI',text});
 const aux = text => ({type:'hookAuxText',sourceName:'WideCharToMultiByte',text});
 const messages = [...lines.map(story),aux(lines[2].repeat(2)),aux(lines.join('')),
  aux(lines.slice(0,2).join('')),aux('ＭＳ 明朝ＭＳ 明朝'),story(lines[2]),story('やがて夜が明けた。')];
 const {events,times} = replay(messages.map((m,i)=>({m,t:1000+i*2000})),{profile,name:'BGI.exe'});
 assert.deepEqual(events.flatMap((e,i)=>e.type==='hookDialog'?[[times[i],e.visible]]:[]),
  [[9000,false],[15000,true]],'one doubled line is not a backlog, scrolling does not restore the reader');
 assert.deepEqual(events.filter(e=>e.hookSource).map(e=>e.hookSource),[...lines,'やがて夜が明けた。']);
});

test('only a replay from old BGI counts, and a different line after loading restores the reader', () => {
 const a='空が明るくなった。',b='もう朝だった。';
 for(const [sourceName,side,expectLog] of [
  ['BGI','BGI',true],['BGI','MultiByteToWideChar',true],
  ['EmbedBGI','BGI',false],['BGI','TextOutW',false],
 ]){
  const line = text => ({type:'hookSource',sourceName,text});
  const page = text => ({type:'hookPageText',sourceName:side,text});
  const messages = [line(a),line(b),page(a+'\n新しい台詞です。'),page(a+'\n'+b),line('日はすでに沈んでいた。')];
  const {events,times} = replay(messages.map((m,i)=>({m,t:1000+i*2000})),{profile,name:'BGI.exe'});
  assert.deepEqual(events.flatMap((e,i)=>e.type==='hookDialog'?[[times[i],e.visible]]:[]),
   expectLog?[[7000,false],[9000,true]]:[],sourceName+' / '+side);
 }
});

test('the old BGI rule leaves manual picks and other BGI streams available', () => {
 const host = new HookNative({},()=>{}), requests = [];
 host.profile = profile;
 host.process = {};
 host.trace = () => {};
 host.send = m => requests.push(m.id);
 const story = {id:'story',selected:true,name:'BGI'};
 host.state.hookThreads = [story,{id:'api',name:'WideCharToMultiByte'}];
 host.select('api');
 host.select('api',true);
 assert.deepEqual(requests,['api']);
 for (const name of ['EmbedBGI','BGI4','BGI5','WideCharToMultiByte']) {
  assert.equal(host.keepsSource(name),false);
 }
});

test('old BGI keeps the story through backlog conversions and reads the next line instead of the font name', t => {
 const root = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'bgi-log-'));
 t.after(() => fs.rmSync(root, {recursive:true, force:true}));
 const exe = path.join(root,'Replay.exe');
 const sources = ['HookBridge','CaptureSchedule','EmbedTextPolicy','HookSourceFrames','WaitRenderHook','HookTarget','HookSignature','TextPathCanary','GpuHideLayer'];
 compileRoslyn(['/nologo','/codepage:65001','/langversion:5','/main:BgiBacklogReplay','/out:'+exe,
  ...['System','System.Core','System.Drawing','System.Web.Extensions','System.Windows.Forms'].map(name => '/reference:'+name+'.dll'),
  path.join(__dirname,'helpers','BgiBacklogReplay.cs'), ...sources.map(name => path.join(__dirname,'../native',name+'.cs'))]);
 const host = new HookNative({}, () => {});
 host.profile = profile;
 const run = spawnSync(exe,[JSON.stringify(host.bridgeProfile())],{cwd:root, windowsHide:true,timeout:15000,
  env:{...process.env,MEGULIT_ROOT:root,MEGULIT_WORK:root},encoding:'utf8'});
 assert.ifError(run.error);
 assert.equal(run.status,0,run.stderr);
 const frames = run.stdout.trim().split(/\r?\n/).map(line => JSON.parse(line));
 const rows = frames.map((m,i) => ({m,t:1000+i*500}));
 const {events} = replay(rows,{profile,name:'BGI.exe'});
 assert.deepEqual(events.filter(m=>m.hookSource).map(m=>m.hookSource),
  ['《特別被災地区》──','通称《牢獄》。','やがて夜が明けた。']);
});
