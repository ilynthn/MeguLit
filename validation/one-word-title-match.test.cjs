// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24: two games that VNDB does not list were shown in the library with another work's name, cover and page: their program and
   folder carry one plain word, and a work whose title begins with that word (or that has it as an alias) was taken for them.
   The search answers are VNDB's, cut to the fields the match reads. */
const test=require('node:test'),assert=require('node:assert/strict');
const vn=(id,title,alttitle,aliases=[])=>({id,title,alttitle,aliases,titles:[{title:alttitle||title}]});
const ANSWERS={
 ssd:[vn('v6638','Suki Suki Daisuki!','好き好き大好き！',['SSD']),vn('v57129','SSD Ore no Gakkou Seikatsu wa Kanojo ni Shihai Sarete Iru','SSD オレの学校生活は彼女に支配されている')],
 kyoumei:[vn('v35282','Kyoumei Lontano','共鳴ロンターノ'),vn('v44540','Kyoumei no Orgel','狂鳴のオルゴール')],
 atri:[vn('v27448','ATRI -My Dear Moments-',null)],
 wa2:[vn('v7771','White Album 2','WHITE ALBUM2',['WA2'])],
 'summer pockets':[vn('v20424','Summer Pockets',null),vn('v26000','Summer Pockets Reflection Blue',null)],
 '素晴らしき日々':[vn('v3144','Subarashiki Hibi ~Furenzoku Sonzai~','素晴らしき日々 ～不連続存在～')]};
const answer=async(url,options)=>{const f=JSON.parse(options.body).filters;return {ok:true,json:async()=>({results:f[0]==='search'?ANSWERS[String(f[2]).toLowerCase()]||[]:[]})};};
const {pickVn}=require('../services/game-enrichment.cjs');
const found=async word=>{const r=await answer('',{body:JSON.stringify({filters:['search','=',word]})});return pickVn((await r.json()).results,word)?.id||'';};

for(const word of ['ssd','Kyoumei'])test(`a game named only ${word} is not given another work's name`,async()=>{assert.equal(await found(word),'');});
test('names that do mean the work still find it: a marked subtitle, an alias of one work, a longer name, a Japanese name',async()=>{
 assert.equal(await found('ATRI'),'v27448');assert.equal(await found('WA2'),'v7771');assert.equal(await found('Summer Pockets'),'v20424');assert.equal(await found('素晴らしき日々'),'v3144');
});
test('the folder scan follows the same rule',async()=>{
 const vndb=name=>require('../core/library.cjs')._vndb(name,false,undefined,answer);
 assert.equal(await vndb('Kyoumei'),null);assert.equal((await vndb('Summer Pockets')).id,'v20424');assert.equal((await vndb('素晴らしき日々')).id,'v3144');
});
