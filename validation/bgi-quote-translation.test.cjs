// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {HookNative} = require('../core/hook-native.cjs');
const {profileFor} = require('../core/profiles/index.cjs');
const original = require('../services/original-text.cjs');

function reader(t, profile, rows) {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'bgi-patch-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const config = path.join(root, 'data', 'config');
  fs.mkdirSync(config, {recursive:true});
  function save(name, value) {
    const file = path.join(config, name+'.json');
    fs.writeFileSync(file, JSON.stringify(value));
    return file;
  }
  const index = col => save(String(col), {schema:original.SCHEMA, engine:'bgi', lines:rows.map(row=>row[col])});
  save('original-text', {game:{status:'native-japanese', runtime:{engine:'bgi',file:root,index:index(0)},
    patchStatus:'ready', patch:{version:5,index:index(1)}}});
  const provider = original.provider(root, path.join(root,'BGI.exe'), {id:'game',indexOnly:true});
  const events = [];
  const hooks = Object.assign(Object.create(HookNative.prototype),
    {profile, originalText:provider, trace(){}, markScriptSource(){}, emit:e=>events.push(e)});
  return {hooks,events};
}

const on = profileFor({engine:'bgi',user:{source:{bgiQuoteSpans:true}}});
const split = [['「青い空と','「蓝天和'],['ev0001_l','ev0001_l'],['voice_02','voice_02'],
  ['白い雲、','白云，'],['それから','然后'],['……海も\n','……大海\n'],['voice_03','voice_03'],['見えたよ」','也看到了」']];

test('a growing BGI quotation keeps only the patch’s own line breaks in pushes and lookups', t => {
  const {hooks,events} = reader(t,on,split);
  const text = '「青い空と白い雲、それから……海も見えたよ」';
  hooks.originalTextFor('「青い空と白い雲、');
  hooks.originalTextFor(text);
  assert.deepEqual(events.map(e=>e.chinese), ['「蓝天和白云，','「蓝天和白云，然后……大海\n也看到了」']);
  assert.equal(hooks.scriptTranslation(text),events[1].chinese);
  assert.equal(hooks.originalText.position(),7);
});

test('a BGI version without the switch and a different engine keep row separators', t => {
  for (const p of [profileFor({engine:'bgi'}), {...on,engine:'artemis'}]) {
    const {hooks} = reader(t,p,split);
    assert.equal(hooks.scriptTranslation('「青い空と白い雲、'),'「蓝天和\n白云，');
  }
});

test('a BGI page of independent lines is not one quotation', t => {
  const {hooks} = reader(t,on,[['「朝だよ」','「早上啦」'],['「もう起きたよ」','「已经起床了」'],
    ['夜が明けた。','天亮了。'],['風が吹いた。','起风了。']]);
  assert.equal(hooks.scriptTranslation('「朝だよ」「もう起きたよ」'),'「早上啦」\n「已经起床了」');
  assert.equal(hooks.scriptTranslation('夜が明けた。風が吹いた。'),'天亮了。\n起风了。');
});
