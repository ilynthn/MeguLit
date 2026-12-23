// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 上一版在用户电脑上留下的自动校准记录（data/config/auto-profiles）升级后还在。Siglus、BGI、旧版 Majiro、MAGES 现在由引擎藏正文并报位置：
   还没验证过的旧记录叠在未校准层上面，不能改掉隐藏方式、也不能让正文画两遍或画没；已经验证过的旧记录结束未校准层，和升级前完全一样
   （引擎一侧一个字都不藏，沿用原来的写回隐藏），不会两种隐藏同时开。 */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs'),Body=require('../core/engine-body.cjs'),auto=require('../core/auto-profile.cjs');
const {inputOf}=require('../services/self-check-live.cjs'),{seededFor}=require('./helpers/kirikiri-seeded.cjs'),{live}=require('./helpers/engine-body-live.cjs');
const HASH='ab'.repeat(32),SCRIPT='cd'.repeat(32),EXE='D:/g/NoSeed.exe';
const score={metrics:{dropRate:0,hideVisible:0,repeatRate:0,choiceMismatch:0,positionPx:2,pairRate:1},cost:0,lines:30};
/* what the version before wrote: a glyph anchor, a measured box, repainted lines taken as one (core/auto-profile.cjs calibrate) */
const settings=read=>({calibrate:{positionSource:read?null:'glyph',textBox:{x:90,y:400,w:800,h:120},hideMethod:read?'read':'hide'},page:{effectFrames:true},hide:{textEffectsRead:read},...(read?{}:{placement:{firstLineAnchor:'glyph'}})});
const old=(engine,read=false)=>{const {base,...rec}=auto.record({key:HASH,engine,exe:EXE,version:'1.4.46',source:'calibration',result:{mode:read?'read':'hide',settings:settings(read),score}});assert.equal(base,undefined);return rec;};
const profile=(engine,stored)=>Profiles.profileFor(inputOf({key:HASH,exe:EXE,input:{engine,exe:EXE},script:SCRIPT,stored,profile:Profiles.profileFor({engine,exe:EXE}),shared:null}));
const control=p=>ED.krkrControlText(ED.settings(p)).split('\r\n')[0];
const cells=(s,x,y)=>[...s].map((ch,i)=>({ch,rect:[x+24*i,y,24,24]}));

for(const engine of ['siglus','bgi','majiro','mages']){
 test(engine+'：没验证过的旧自动校准记录不改隐藏方式，两句各画一遍、画在引擎报的位置上，清页收走',t=>{
  const plain=Profiles.profileFor({engine,exe:EXE});
  for(const read of [false,true]){
   const p=profile(engine,old(engine,read));
   assert.match(p.layers,read?/engine-uncalibrated$/:/engine-uncalibrated\+auto$/,'an automatic read verdict is a diagnosis, no layer');
   assert.equal(control(p),control(plain));assert.match(control(p),/ srcHide=\d+ body=1/);
   for(const k of ['preflight','drawsHidden','glyphTrial','awayWithoutLine'])assert.equal(p.hide[k],plain.hide[k],k);
   const g=live(t,p),add=(message,text,y)=>Body.add(g.hook,{engine,message,canvas:[1280,720],cells:cells(text,100,y),color:'ffffff'});
   add(1,'春の風。',80);add(2,'夏の海。',130);
   assert.deepEqual(g.page().lines.map(l=>[l.text,l.rects[0].slice(0,2)]),[['春の風。',[100,80]],['夏の海。',[100,130]]]);
   Body.clear(g.hook);assert.deepEqual(g.page().lines,[]);
  }
 });
 test(engine+'：验证过的旧记录和升级前完全一样，引擎一侧不藏',()=>{
  const rec={...old(engine),verifiedScript:SCRIPT},p=profile(engine,rec);
  assert.doesNotMatch(p.layers,/engine-uncalibrated/);assert.match(p.layers,/verified-local$/);
  const before=seededFor(engine,inputOf({key:HASH,exe:EXE,input:{engine,exe:EXE},script:SCRIPT,stored:rec,profile:p,shared:null}));
  for(const k of Object.keys(Profiles.DEFAULTS))assert.deepEqual(p[k],before[k],k);
  assert.doesNotMatch(control(p),/srcHide|body=/);
 });
}
