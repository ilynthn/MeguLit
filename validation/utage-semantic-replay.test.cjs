// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {HookNative} = require('../core/hook-native.cjs');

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
