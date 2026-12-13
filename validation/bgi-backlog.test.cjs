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
const hd = {engine:'bgi',exeSha256:require('../The Seed/bgi/subahibi/game.json').builds[0]};
const hdBacklog = profileFor({...hd,user:{page:{sideBacklog:true}}});
const storyHD = text => ({type:'hookSource',sourceName:'EmbedBGI',text});
const sideHD = (text,role=0) => ({type:'hookAuxText',sourceName:'EmbedBGI',role,text});
const reverseHD = sample => ({type:'hookThreads',hookThreads:[
 {id:'100:0:1',name:'EmbedBGI',selected:true},
 {id:'100:0:0',name:'EmbedBGI',sample}
]});
function playHD(messages,profile=hdBacklog){
 const {events,times}=replay(messages.map((m,i)=>({m,t:1000+i*2000})),{profile,name:'BGI.exe'});
 return {
  dialogs:events.flatMap((e,i)=>e.type==='hookDialog'?[[times[i],e.visible]]:[]),
  sources:events.filter(e=>e.hookSource).map(e=>e.hookSource)
 };
}

test('EmbedBGI keeps two sentences displayed together in the current text box',()=>{
 const lines=['春の朝だった。','窓の外は雨だった。'];
 const box='　'+lines.join('　');
 for(const sources of [lines,['昨日は晴れていた。',...lines]]){
  for(const text of [box,box+box,'　'+lines[0]+box,'　'+sources.slice(0,-1).join('')+'　'+lines[1]]){
   const messages=[...sources.map(storyHD),sideHD(text)];
   assert.deepEqual(playHD(messages),{dialogs:[],sources});
  }
 }
});

for(const count of [3,4,5])for(const resend of [false,true]){
 test(`EmbedBGI keeps ${count} sentences in one box (${resend?'resent after each line':'single batch'})`,()=>{
  const lines=['春の朝だった。','窓の外は雨だった。','濡れた道を歩いた。','青い傘を広げた。','電車の音が遠ざかった。'].slice(0,count);
  for(const named of [false,true])for(const long of [false,true]){
   const sources=named?lines.map(s=>'「'+s+'」'):lines, messages=[];
   for(const [i,s] of sources.entries()){
    messages.push(storyHD(s));
    if(resend||i===count-1){
     const text=sources.slice(0,i+1).map(t=>(named?'【春】':'　')+t).join('');
     messages.push(reverseHD(text),long?{type:'hookPageText',sourceName:'EmbedBGI',text}:sideHD(text));
    }
   }
   assert.deepEqual(playHD(messages),{dialogs:[],sources});
  }
 });
}

test('EmbedBGI hides the last reader line on a replayed page and restores a redraw without duplicating it',()=>{
 const lines=['春の朝だった。','窓の外は雨だった。','濡れた道を歩いた。'];
 const page=sideHD('　'+lines.join('　'));
 const reverse=reverseHD('　'+[...lines].reverse().join('　'));
 const messages=[...lines.map(storyHD),reverse,page,page,storyHD(lines.at(-1))];
 assert.deepEqual(playHD(messages),{dialogs:[[9000,false],[13000,true]],sources:lines});
 reverse.hookThreads[1].id='200:0:0';
 assert.deepEqual(playHD(messages).dialogs,[]);
 reverse.hookThreads[1].id='100:0:0';
 assert.deepEqual(playHD(messages,profileFor({...hd,user:{page:{sideBacklog:false}}})).dialogs,[]);
 assert.equal(profileFor({engine:'bgi'}).page.sideBacklog,false);
});

test('EmbedBGI also receives both draw directions in one history batch',()=>{
 const lines=['春の朝だった。','窓の外は雨だった。','濡れた道を歩いた。','青い傘を広げた。'];
 const forward='　'+lines.join('　'),reverse='　'+[...lines].reverse().join('　');
 const page=text=>({type:'hookPageText',sourceName:'EmbedBGI',text});
 assert.deepEqual(playHD([...lines.map(storyHD),page(reverse+forward)]).dialogs,[[9000,false]]);
 assert.deepEqual(playHD([...lines.map(storyHD),page(forward+forward)]).dialogs,[]);
});

for(const names of [['春','春','春'],['春','夏','秋']]){
 test(`EmbedBGI keeps both sides of the named history seam (${names.join(',')})`,()=>{
  const lines=['「春の朝だった。」','「窓の外は雨だった。」','「濡れた道を歩いた。」'];
  const entries=lines.map((s,i)=>'【'+names[i]+'】'+s);
  const reverse=[...entries].reverse().join('');
  for(const extra of [-1,0,1,2]){
   const forward=entries.map((s,i)=>s.repeat(i===extra?2:1)).join('');
   const text=reverse+forward;
   for(const page of [sideHD(text),{type:'hookPageText',sourceName:'EmbedBGI',text}]){
    assert.deepEqual(playHD([...lines.map(storyHD),page]).dialogs,[[7000,false]]);
   }
  }
 });
}

for(const doubled of [0,1,2]){
 test(`EmbedBGI keeps a named box when entry ${doubled+1} is drawn twice without a reverse pass`,()=>{
  const lines=['「春の朝だった。」','「窓の外は雨だった。」','「濡れた道を歩いた。」'];
  const text=lines.map((s,i)=>('【春】'+s).repeat(i===doubled?2:1)).join('');
  for(const m of [sideHD(text),{type:'hookPageText',sourceName:'EmbedBGI',text}]){
   assert.deepEqual(playHD([...lines.map(storyHD),m]),{dialogs:[],sources:lines});
  }
 });
}

test('EmbedBGI can verify the end of a backlog page after a repeated voiced entry',()=>{
 const lines=['雪が降り始めた。','駅の前は静かだった。','今日は帰ろう。'];
 const voiced='【春】「ずっと前から\nここで待っていた。」';
 const page=sideHD('　'+[...lines].reverse().join('　')+voiced.repeat(2)+'　'+lines.join('　'));
 const next='次の電車が来た。';
 assert.deepEqual(playHD([...lines.map(storyHD),page,storyHD(next)]),
  {dialogs:[[7000,false],[9000,true]],sources:[...lines,next]});
});

test('EmbedBGI accepts the bridge multiline page channel and keeps the configured side-stream gate',()=>{
 const lines=['鳥の声が聞こえてきた。','山の稜線が明るくなった。','朝霧に町が隠れていた。'];
 const voice='【春】「遠い山の向こう側から\n小さな光が見え始めた。」';
 const page={type:'hookPageText',sourceName:'EmbedBGI',text:'　'+[...lines].reverse().join('　')+
  voice.repeat(2)+'　山の向こうから聞こえてきた足音が次第に大きくなり、町の灯りがひとつずつ消えていった。'+voice.repeat(2)+'　'+lines.join('　')};
 assert.ok(page.text.length>200);
 const messages=[...lines.map(storyHD),page,storyHD(lines.at(-1))];
 assert.deepEqual(playHD(messages),{dialogs:[[7000,false],[9000,true]],sources:lines});
 for(const other of [{...page,sourceName:'BGI'},{...page,role:2},{...page,type:'hookAuxText'}]){
  assert.deepEqual(playHD([...lines.map(storyHD),other]).dialogs,[]);
 }
 assert.deepEqual(playHD(messages,profileFor({...hd,user:{page:{sideBacklog:false}}})).dialogs,[]);
});

test('EmbedBGI skips the two identical voice passes of an incomplete source without counting them as evidence',()=>{
 const known='「見つけた。」',partial='「あの日から光を探した。」',long='霧のなかに明かりが見える。',short='朝の空。';
 const duplicate='【春】「あの日からずっと\n光を探した。」';
 const tail=duplicate.repeat(2)+'　'+long+'　'+short;
 const messages=[known,partial,long,short].map(storyHD);
 const reverse='　'+short+'　'+long+duplicate+'【春】'+known;
 const page=sideHD(reverse+('【春】'+known).repeat(2)+tail);
 assert.deepEqual(playHD([...messages,page,storyHD(short)]).dialogs,[[9000,false],[11000,true]]);
 assert.deepEqual(playHD([...messages,sideHD(reverse+tail)]).dialogs,[]);
 assert.deepEqual(playHD([...messages,sideHD(('【春】'+known).repeat(2)+tail)]).dialogs,[]);
 assert.deepEqual(playHD([...messages,sideHD(page.text.replace(duplicate,'【春】「別の内容だ。」'))]).dialogs,[]);
});

test('EmbedBGI requires the original side role and distinct recent dialogue including the current line',()=>{
 const lines=['海が見えてきた。','青空が広がった。','もうすぐ着く。'];
 const page='　'+lines.join('　');
 const others=[sideHD(page,2),sideHD(page,3),{...sideHD(page),sourceName:'BGI'},
  sideHD('　'+lines.slice(0,2).join('　')),sideHD(('　'+lines.at(-1)).repeat(3)),
  sideHD('　知らない台詞。　'+lines.at(-1)),sideHD(page+'　設定を変える。')];
 assert.deepEqual(playHD([...lines.map(storyHD),...others]),{dialogs:[],sources:lines});
});

test('a newer BGI stream with the same name can still switch and does not hide on a side page', () => {
 const newer = profileFor(hd);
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
