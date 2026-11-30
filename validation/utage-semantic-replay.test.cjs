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

test('宴配置启用剧本筛选，游戏层关闭后继续接收剧本外正文', async t => {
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
  assert.equal(sync.find('注释独有'), null);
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
  assert.equal(hooks.scriptSync.find('注釈'), null);
  assert.deepEqual(hooks.scriptSync.choiceGroup(['直接递给她','摇晃后递给她']).options.map(o=>[o.text,o.target]),
    [['そのまま渡す','*a'],['振ってから渡す','*b']]);
});
