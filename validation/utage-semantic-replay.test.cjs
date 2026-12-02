// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {HookNative} = require('../core/hook-native.cjs');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const profiles = require('../core/profiles/index.cjs');
const {ScriptLineSync} = require('../core/script-line-sync.cjs');
const scriptModel = require('../services/script-model.cjs');
const {monoBook, serializedFile} = require('./helpers/utage-book.cjs');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'utage-bind-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const dir = require('./helpers/utage-model.cjs').install(root);
  const exe = path.join(dir, 'Demo.exe');
  const asset = path.join(dir, 'Demo_Data', 'resources.assets');
  const hooks = Object.create(HookNative.prototype);
  function book(rows) {
    fs.writeFileSync(asset, serializedFile([monoBook('story.book', [['Scene', [
      ['Command','Arg1','Japanese','SC'], ...rows
    ]]])]));
  }
  async function bind(profile, force = false) {
    await scriptModel.bind(hooks, root, exe, profile, force);
    while (hooks.semanticPending) await new Promise(resolve => setTimeout(resolve, 5));
  }
  return {root, dir, exe, asset, hooks, book, bind};
}

test('宴配置启用后拦下未知来源的文本，游戏层可关闭筛选', async t => {
  const {exe, hooks, bind} = fixture(t);
  const input = {engine:'unity', exe};
  await bind(profiles.profileFor(input));
  assert.equal(hooks.semanticTranslation('剧本外的新台词'), false);
  const off = profiles.profileFor({...input, officialGame:{source:{scriptSemantics:false}}});
  await bind(off);
  assert.equal(hooks.semanticTranslation('剧本外的新台词'), true);
  assert.equal(profiles.profileFor({engine:'unity'}).source.scriptSemantics, false);
  assert.equal(profiles.profileFor(input).source.inlineColors, true);
  assert.equal(off.rejected, '');
});

test('同文注释不遮住可执行台词的姓名和颜色', () => {
  const text = 'おはよう。';
  const sync = new ScriptLineSync([{records:[
    {index:0,kind:'comment',text},
    {index:1,kind:'dialogue',text,speaker:'夢羽',color:'#e44989'},
    {index:2,kind:'comment',text:'注释独有'}
  ]}]);
  const row = sync.observe(text);
  assert.deepEqual([row.kind, row.speaker, row.color, sync.position], ['dialogue','夢羽','#e44989',1]);
  assert.equal(sync.find('注释独有').row.kind, 'comment');
});

const literal = '春樹、今日は駅で待っているよ。';
const nextLine = '電車に乗ろう。';
const variants = [
  ['完全一致', literal, 'dialogue'],
  ['玩家改名', literal.replace('春樹','優斗')],
  ['姓名前缀', '【美咲】'+literal],
  ['截断', literal.slice(2,-3)],
  ['合并两句', literal+nextLine],
  ['半角标点', literal.replace('、','､')],
  ['补丁新增', '昨日、図書室の鍵を見つけたよ。'],
  // YU-RIS omits a WORD with a variable operand from its static model.
  ['YU-RIS dynamic WORD', '今日の得点は七十二点だよ。'],
];
function replay(rows) {
  const hooks = new HookNative('.',()=>{},undefined,()=>1000);
  clearInterval(hooks.timer);
  hooks.trace=()=>{};
  hooks.setScriptModel([{records:rows.map((row,index)=>({id:'scene:'+index,index,...row}))}]);
  return hooks;
}
for (const [label,text,kind='unknown'] of variants) test(label+'的正文送达并进入翻译', async () => {
  const hooks=replay([{kind:'dialogue',text:literal},{kind:'narration',text:nextLine}]);
  // The native selected-stream translation request can arrive before the source event.
  const reply=await require('./helpers/embedded-reply.cjs').embeddedReply(hooks,text,'译文');
  const packet={type:'hookSource',text,sourceName:label.startsWith('YU-RIS')?'YU-RIS':'Utage'};
  if(label.startsWith('YU-RIS'))hooks.sourcePage(packet,packet.sourceName);
  else hooks.deliverSource(text,'live','',0,packet);
  assert.equal(hooks.state.hookSource,text);
  assert.equal(hooks.state.hookObservationKind,kind);
  assert.equal(hooks.state.hookSourceKind,kind);
  assert.equal(hooks.semanticTranslation(text,false,true),true);
  assert.deepEqual(reply,{id:1,translated:'译文'});
});

test('同文 UI 不能借用当前正文流的翻译权限',async()=>{
  const hooks=replay([{kind:'narration',text:literal}]);
  const text='静かに扉を閉めた。';
  hooks.sourcePage({type:'hookSource',text,sourceName:'Utage'},'Utage');
  assert.equal(hooks.state.hookSource,text);
  assert.equal(hooks.semanticTranslation(text),false,'a caller without source information cannot inherit the line');
  const reader=Object.create(require('../services/reader.cjs').Reader.prototype);
  const events=[];
  reader.gal={hooks};
  reader.targetLanguage=()=>'zh';
  reader.emit=(_,message)=>events.push(message);
  await reader.artText({id:5,source:'engine',role:'ui',text,visible:true});
  assert.equal(events.at(-1).visible,false);
});

test('内嵌译文可回写到剧本选项，选项仍然不作为正文发送',async()=>{
  const text='駅へ戻る';
  const hooks=replay([{kind:'choice',text}]);
  const reply=await require('./helpers/embedded-reply.cjs').embeddedReply(hooks,text,'返回车站');
  assert.deepEqual(reply,{id:1,translated:'返回车站'});
  hooks.deliverSource(text,'live','',0,{type:'hookSource'});
  assert.equal(hooks.state.hookSource,undefined);
  assert.equal(hooks.state.hookObservationKind,'choice');
});

test('selected dialogue is still shown when an earlier menu used exactly the same text',async()=>{
 const text='はい';
 const hooks=replay([{kind:'choice',text},{kind:'dialogue',text,speaker:'凛'}]);
 hooks.deliverSource(text,'live','',0,{type:'hookSource',text});
 assert.equal(hooks.state.hookSource,text);
 assert.equal(hooks.state.hookSourceKind,'dialogue');
 assert.equal(hooks.state.hookSpeaker,'凛');
 assert.deepEqual(await require('./helpers/embedded-reply.cjs').embeddedReply(hooks,text,'是'),{id:1,translated:'是'});
});

test('未知 UI 与已选正文流分开，剧本姓名、选项、UI、系统和注释均不能作为正文',()=>{
  const kinds=['speaker-name','choice','ui','system','comment'];
  const rows=kinds.map((kind,i)=>({kind,text:'メニューの項目'+i}));
  const hooks=replay(rows);
  const missing='設定を開きます';
  hooks.deliverSource(missing,'naninovel-ui');
  assert.equal(hooks.state.hookSource,undefined);
  assert.equal(hooks.semanticTranslation(missing,true),false);
  for(const row of rows){
    hooks.deliverSource(row.text,'history','',0,{type:'hookSource',origin:'history'});
    assert.equal(hooks.state.hookSource,undefined);
    assert.equal(hooks.state.hookObservationKind,row.kind);
    assert.equal(hooks.semanticTranslation(row.text,false,true),false);
  }
});

test('同一 art ID 换成未知标签时隐藏旧选项，迟到的译文不能覆盖下一项', async () => {
  const {Reader} = require('../services/reader.cjs');
  const reader = Object.create(Reader.prototype), events = [], pending = [];
  Object.assign(reader, {
    gal:{hooks:{semanticTranslation:text => text !== '未知标签'}},
    emit:(_, message) => events.push(message), targetLanguage:() => 'zh',
    localTranslation:() => '', zeroLatencyEnabled:() => true, baseOptions:() => ({}),
    embedCached:() => {}, chainTranslate:() => new Promise(resolve => pending.push(resolve))
  });
  const item = {type:'artText',source:'engine',id:7,visible:true};
  const first = reader.artText({...item,text:'最初の選択肢'});
  await reader.artText({...item,text:'未知标签'});
  const next = reader.artText({...item,text:'次の選択肢'});
  pending[0]({text:'旧选项'});
  await first;
  pending[1]({text:'新选项'});
  await next;
  assert.deepEqual(events.map(e => [e.visible,e.translation]), [[true,''],[false,''],[true,''],[true,'新选项']]);
});

test('同一 exe 刷新后匹配新剧本，输入未变时保留读到的位置', async t => {
  const {exe, asset, hooks, book, bind} = fixture(t);
  const profile = profiles.profileFor({engine:'unity',exe});
  book([['','','古い台詞。']]);
  await bind(profile);
  hooks.scriptSync.observe('古い台詞。');
  await bind(profile);
  assert.equal(hooks.scriptSync.position, 0);
  book([['','','新しく追加した台詞。']]);
  const stamp = new Date(1700000000000);
  fs.utimesSync(asset, stamp, stamp);
  await bind(profile);
  assert.equal(hooks.semanticTranslation('新しく追加した台詞。'), true);
  assert.equal(hooks.semanticTranslation('古い台詞。'), false);
  book([['','','新しく復元した台詞。']]);
  fs.utimesSync(asset, stamp, stamp);
  await bind(profile, true);
  assert.equal(hooks.semanticTranslation('新しく復元した台詞。'), true);
  assert.equal(hooks.semanticTranslation('新しく追加した台詞。'), false);
});

test('中文格式与注音单元格按屏幕上的文字匹配日语台词', t => {
  const {dir, book} = fixture(t);
  book([['','','散歩しよう！','[一起去<b><ruby=>散步</ruby></b>吧！]'],
        ['','','帰ろう。','回去吧']]);
  const sync = new ScriptLineSync(require('../services/original-engines/utage.cjs').semanticScenes(dir));
  assert.equal(sync.observe('[一起去散步吧！]')?.text, '散歩しよう！');
  assert.equal(sync.observe('回去吧')?.text, '帰ろう。');
});

test('宴钩子按剧本显示姓名和颜色，星座下拉项不作为正文', () => {
  const events = [];
  const h = new HookNative({native: __dirname, hook: __dirname}, m => events.push(m), () => {}, () => 1000);
  clearInterval(h.timer);
  h.trace = () => {};
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'utage-replay-'));
  let scripts;
  try { scripts=require('./helpers/utage-model.cjs').dump(root); }
  finally { fs.rmSync(root,{recursive:true,force:true}); }
  const line=scripts.flatMap(s=>s.records).find(r=>r.text.includes('ライト、'));
  h.setScriptModel?.(scripts);
  h.emitSource(line.text, 'live');
  const shown = events.find(e => e.hookSource === line.text);
  assert.deepEqual([shown?.hookSpeaker, shown?.hookScriptColor, shown?.hookSourceKind], ['夢羽','#e44989','dialogue']);
  h.emitSource('てんびん座', 'live');
  assert.equal(events.some(e => e.hookSource === 'てんびん座'), false);
  assert.equal(h.state.hookObservationKind, 'unknown');
  h.naninovelOptions=['実桜','ゆい'];
  h.locateChoices=()=>{};
  h.requestChoices(0);
  h.choiceBoxes({sw:800,sh:600,items:[{text:'実桜',x0:10,y0:80,x1:50,y1:120},{text:'ゆい',x0:10,y0:20,x1:50,y1:60}]});
  assert.deepEqual(h.state.hookChoices.items.map(i=>[i.text,i.y0]),[['ゆい',20],['実桜',80]]);
  clearTimeout(h.choiceTimer);
});

test('IL2CPP 宴按中文正文及选项同步日文，保留旁白的长音线', async t => {
  const {dir, exe, hooks, book, bind} = fixture(t);
  const data = path.join(dir, 'Demo_Data');
  fs.unlinkSync(path.join(data, 'Managed', 'Utage.dll'));
  const meta = path.join(data, 'il2cpp_data', 'Metadata', 'global-metadata.dat');
  fs.mkdirSync(path.dirname(meta), {recursive:true});
  const names = Buffer.from('\0Utage\0AdvScenarioData\0AdvEngine\0');
  const header = Buffer.alloc(32);
  header.writeUInt32LE(0xfab11baf); header.writeUInt32LE(27, 4);
  header.writeUInt32LE(32, 24); header.writeUInt32LE(names.length, 28);
  fs.writeFileSync(meta, Buffer.concat([header, Buffer.alloc(names.length), names]));
  assert.equal(scriptModel.backend(exe), null, 'symbols outside the identifier table do not select Utage');
  fs.writeFileSync(meta, Buffer.concat([header, names]));
  book([['', 'ノワール', '……楽しい旅をします。', '……我将踏上一段愉快的旅程。'],
    ['', '', '<dash=2>カタン、コトン。', '哐当哐当。'],
    ['Selection','*a','そのまま渡す','直接递给她'], ['Selection','*b','振ってから渡す','摇晃后递给她'],
    ['//note','','注釈','']]);
  const profile = profiles.profileFor({engine:'unity', exe});
  assert.equal(profile.source.scriptSemantics, true);
  await bind(profile);
  const line = hooks.scriptSync.observe('……我将踏上一段愉快的旅程。');
  assert.deepEqual([line.kind, line.speaker, line.text], ['dialogue','ノワール','……楽しい旅をします。']);
  assert.equal(hooks.scriptSync.observe('哐当哐当。').text, '――カタン、コトン。');
  assert.equal(hooks.semanticTranslation('注釈', false, true), false);
  assert.deepEqual(hooks.scriptSync.choiceGroup(['直接递给她','摇晃后递给她']).options.map(o=>[o.text,o.target]),
    [['そのまま渡す','*a'],['振ってから渡す','*b']]);
});

test('星空列车在只知道发布版指纹时继承宴的正文语义和角色通道', () => {
  const profile = profiles.profileFor({
    engine:'unity', exe:'星空列车与白的旅行.exe',
    exeSha256:'515f47e498f7094c1345612b7d0d8e152a1b6d6e5cef59ba8589a8a2cdc3c1c9'
  });
  assert.equal(profile.match, 'exe');
  assert.equal(profile.source.scriptSemantics, true);
  const utage = require('../core/profiles/engines/utage.cjs');
  const inheritedRoles = utage.settings.draw?.roles ?? require('../core/profiles/defaults.cjs').draw.roles;
  assert.equal(profile.draw.roles, inheritedRoles);
  assert.equal(profile.application.layers.some(layer => layer.layer.startsWith('seed') && layer.keys.includes('draw.roles')), false);
  assert.equal(profiles.profileFor({engine:'unity', exe:'Neutral.exe'}).source.scriptSemantics, false);
});
