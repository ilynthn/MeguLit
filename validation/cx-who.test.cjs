// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* KiriKiri Z scene files (.scn PSB) keep each text as [name, display, [[speaker, text, ...] per language], ...]. The speaker slot was read
   and dropped; now cx-worker keeps the first (Japanese) slot's speaker and the kirikiri-cx reader gives it as who, like NeXAS. */
const test=require('node:test'),assert=require('node:assert/strict');
const psb=require('../services/original-engines/psb.cjs'),worker=require('../services/original-engines/cx-worker.cjs'),scenes=require('../services/original-engines/scenes.cjs');
const {buildPsb}=require('./helpers/psb-writer.cjs');
const multi={name:'001.ks',scenes:[{label:'start',texts:[
 [null,null,[[null,'電車も走っておらず。'],[null,'No trains.'],[null,'这里没有电车。'],[null,'這裡沒有電車。']]],
 ['将臣',null,[['将臣','「………」'],['Masaomi','......'],['将臣','「……」'],['將臣','「……」']]],
 ['芳乃',null,[['芳乃','「おはよう」'],['Yoshino','Morning.'],['芳乃','「早上好」'],['芳乃','「早安」']],[{voice:'yos_0001'}]]]}]};
const single={name:'002.ks',scenes:[{label:'a',texts:[['x',[['ムラサメ','「吾輩じゃ」',3,'',''] ]],['y',[[null,'雨が降る。',3,'','']]]]}]};

test('cx-worker: each text keeps its first slot speaker (narration has none), in multilingual and single-language scenes',()=>{
 const a=worker.textsOf(psb.parse(buildPsb(multi)));
 assert.deepEqual(a[0].who,['','将臣','芳乃']);assert.deepEqual(a[0].voices,[null,null,'yos_0001']);
 const b=worker.textsOf(psb.parse(buildPsb(single)));
 assert.deepEqual(b[0].rows.map(r=>r[0]),['「吾輩じゃ」','雨が降る。']);assert.deepEqual(b[0].who,['ムラサメ','']);
 const none=worker.textsOf(psb.parse(buildPsb({name:'n.ks',scenes:[{label:'n',texts:[[null,null,[[null,'雨。']]]]}]})));
 assert.equal(none[0].who,undefined,'a scene without speakers stores nothing');
});

test('kirikiri-cx: the cached scene gives who beside lines, which the script index keeps',()=>{
 const docs=[{entry:'001.scn',name:'001',scenes:worker.textsOf(psb.parse(buildPsb(multi)))}];
 const r=scenes.ENGINES['kirikiri-cx'].parse(Buffer.from(JSON.stringify({scenes:docs[0].scenes})));
 assert.deepEqual(r.lines,['電車も走っておらず。','「………」','「おはよう」']);
 assert.deepEqual(r.who,['','将臣','芳乃']);
 const old=scenes.ENGINES['kirikiri-cx'].parse(Buffer.from(JSON.stringify({scenes:docs[0].scenes.map(({who,...s})=>s)})));
 assert.equal(old.who,undefined,'a cache built before speakers were kept reads as before');
});
