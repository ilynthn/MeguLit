// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 升级前留下的自动校准记录（没有 base 标记）遇上新的未校准层：
   - 还没验证过的记录压在未校准层上面：引擎照样藏正文、报位置，阅读层照样原位画，每句只有一份；
   - 验证过的「藏原文」记录照旧结束未校准层：控制文件不要求引擎藏，游戏自己画，不会两边都空；
   - 「保留原文」的记录只是当时的诊断（自检不替用户切阅读模式），不管验证过没有都不参与，原位显示照旧。 */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs'),B=require('../core/engine-body.cjs'),auto=require('../core/auto-profile.cjs');
const {inputOf}=require('../services/self-check-live.cjs'),{live}=require('./helpers/engine-body-live.cjs');
const HASH='ef'.repeat(32),SCRIPT='cd'.repeat(32),EXE='D:/g/NoSeed.exe';
const metrics={dropRate:0,hideVisible:0,repeatRate:0,choiceMismatch:0,positionPx:2,pairRate:1};
const box={x:40,y:500,w:700,h:90,client:[1280,720]};
const RECORDS={
 '藏原文':{mode:'hide',settings:{calibrate:{positionSource:'glyph',textBox:box,hideMethod:'hide'},placement:{firstLineAnchor:'glyph'},page:{effectFrames:null},hide:{textEffectsRead:false}}},
 '保留原文':{mode:'read',settings:{calibrate:{positionSource:'ocr',textBox:box,hideMethod:'read'},placement:{firstLineAnchor:'box'},page:{effectFrames:true},hide:{textEffectsRead:true}}}
};
function profileOf(engine,record,extra={}){
 const {base,...old}=auto.record({key:HASH,engine,exe:EXE,version:'1.4.46',source:'calibration',result:{...record,score:{metrics,cost:0,lines:30}}});
 assert.equal(base,undefined);
 return Profiles.profileFor(inputOf({key:HASH,exe:EXE,input:{engine,exe:EXE},script:SCRIPT,stored:{...old,...extra},profile:Profiles.profileFor({engine,exe:EXE}),shared:null}));
}
for(const engine of ['reallive','softpal','advhd','fvp'])for(const [name,record] of Object.entries(RECORDS)){
 for(const extra of record.mode==='read'?[{},{verifiedScript:SCRIPT}]:[{}])test(`${engine}：旧版本的自动校准记录（${name}，${extra.verifiedScript?'验证过':'没验证过'}），原位显示照旧，一句只画一份`,t=>{
  const p=profileOf(engine,record,extra);
  assert.match(p.layers,record.mode==='read'?/engine-uncalibrated$/:/engine-uncalibrated\+auto$/);
  assert.match(ED.krkrControlText(ED.settings(p)),/ srcHide=\d+ body=1/);
  const g=live(t,p),row='canvas=1280,720 size=26 color=- pen=200,534,26;226,534,26 text=';
  B.receive(g.hook,`ToMe_DRAWRUN engine=${engine} body=1 at=0 ${row}夜。`);
  assert.deepEqual(g.page().lines.map(l=>[l.text,l.rects.map(r=>r.slice(0,2))]),[['夜。',[[200,534],[226,534]]]]);
  B.receive(g.hook,`ToMe_DRAWRUN engine=${engine} cleared=1`);
  B.receive(g.hook,`ToMe_DRAWRUN engine=${engine} body=2 at=0 ${row}朝。`);
  assert.deepEqual(g.page().lines.map(l=>l.text),['朝。']);
 });
 if(record.mode!=='read')test(`${engine}：旧版本验证过的自动校准记录（${name}）照旧由它说了算，引擎不藏`,()=>{
  const p=profileOf(engine,record,{verifiedScript:SCRIPT});
  assert.doesNotMatch(p.layers,/engine-uncalibrated/);
  assert.equal(B.asked(p),false);assert.doesNotMatch(ED.krkrControlText(ED.settings(p))||'',/ srcHide=[1-9]| body=1/);
 });
}
