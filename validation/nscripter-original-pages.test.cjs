// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ot = require('../services/original-text.cjs');
const {cases} = require('./helpers/align-sample-fixtures.cjs');
const {ja,zh,other} = cases(120);
const page = rows => '`'+rows.join('@')+'\\';
function scene(label,rows) {
  const pages = [];
  for (let i=0;i<rows.length;i+=3) pages.push(page(rows.slice(i,i+3)));
  return ['*'+label,...pages];
}
function imported(t,translated,original) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'nsc-pages-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const running = path.join(root,'running'), source = path.join(root,'original');
  for (const [dir,rows] of [[running,translated],[source,original]]) {
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir,'0.utf'),['*define','game','*start',...rows].join('\n'));
  }
  const executable = path.join(running,'story.exe');
  fs.writeFileSync(executable,'');
  const db = {prepare:()=>({get:()=>({id:'story',executable})})};
  const state = ot.importOriginal(root,db,'story',source,{activate:true});
  return {state,provider:ot.provider(root,executable)};
}

test('NScripter 导入日文时按标签找回对应页，汉化说明页不占用下一页的原文',t=>{
  const note = ['这是本版说明','只有这版才有','请继续阅读'];
  const translated = [...scene('intro',[...note,...zh.slice(0,60)]),...scene('later',zh.slice(60))];
  const original = [...scene('later',ja.slice(60)),'*empty','wait 100',...scene('Intro',ja.slice(0,60))];
  const {state,provider} = imported(t,translated,original);
  assert.equal(state.status,'ready');
  const lines = ot.readIndex(state.original.index).lines;
  assert.deepEqual(lines.slice(0,3),['','','']);
  assert.deepEqual(lines.slice(3),ja);
  assert.equal(state.alignment.pairing.unpaired,3);
  assert.equal(provider.resolve(zh[0]).japanese,ja[0]);
  assert.equal(provider.resolve(zh[62]).japanese,ja[62]);
});

test('NScripter 标签相同但内容不同，不能用场景和页数代替文本核对',t=>{
  const {state,provider} = imported(t,scene('intro',other),['*empty',...scene('intro',ja)]);
  assert.equal(state.status,'unreliable');
  assert.equal(provider,null);
});

test('NScripter 无法定位多出的页时整场留空，下一标签仍然对齐',t=>{
  const translated = [...scene('changed',zh.slice(0,3)),...scene('safe',zh.slice(6))];
  const original = ['*empty',...scene('changed',ja.slice(0,6)),...scene('safe',ja.slice(6))];
  const {state,provider} = imported(t,translated,original);
  assert.equal(state.status,'ready');
  const lines = ot.readIndex(state.original.index).lines;
  assert.deepEqual(lines.slice(0,3),['','','']);
  assert.deepEqual(lines.slice(3),ja.slice(6));
  assert.equal(provider.resolve(zh[10]).japanese,ja[10]);
});
