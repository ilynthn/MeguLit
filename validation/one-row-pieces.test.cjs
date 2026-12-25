// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 云端实测一部没校准过的 Siglus 游戏：剧本把一句分三次打印（开引号、带注音的人名、后面的话），相隔约 0.1 秒，都接在同一行。
   以前阅读层把它当三句：先只有「“」，后两段又被当成快进扣住 0.4 秒，译文也是半句的。这里照记录的先后走真实的 HookNative。 */
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),S=require('../core/siglus-draw.cjs'),body=require('./helpers/engine-body-live.cjs');
const UNSEEDED=Profiles.profileFor({engine:'siglus',exe:'SiglusEngine.exe'});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let msg=0;
const run=(text,x,y=0)=>`run=${++msg} role=line id=print:5 n=${[...text].length} x0=${x} y0=${y} x1=${x+[...text].length*28} y1=${y+28} size=28 color=0 msg=${msg} rgb=ffffff ox=30 oy=628 hid=1 ${[...text].length>1?`gw=28x${[...text].length-1} `:''}text=${text}`;
async function play(t,pieces){
 const g=body.live(t,UNSEEDED,{client:[1024,768]}),said=[];let from=0;
 g.hook.enabled=true;g.hook.siglusDraw={pid:g.hook.gamePid(),folder:null,tracker:new S.SiglusTracker({canvas:[1024,768]})};
 for(const [ms,text,x,y] of pieces){await wait(ms);S.receive(g.hook,'ToMe_DRAWRUN engine=siglus '+run(text,x,y));g.hook.deliverSource(text,'live');}
 /* 不到快进扣住的 0.4 秒就该有整句 */
 await wait(60);for(;from<g.events.length;from++)if(typeof g.events[from].hookSource==='string'&&g.events[from].hookSource!==said.at(-1))said.push(g.events[from].hookSource);
 return said;
}
test('一句分三次接在同一行打印：阅读层的句子逐段接长，不当成三句，也不当快进扣住',async t=>{
 assert.deepEqual(await play(t,[[0,'“',0],[100,'山田花子',28],[100,'”というのが、名前だ。',140]]),['“','“山田花子','“山田花子”というのが、名前だ。']);
});
test('过了一会儿（按过一下）才接在同一行的，仍是单独一句',async t=>{
 assert.deepEqual(await play(t,[[0,'そうだ。',0],[1000,'でも。',112]]),['そうだ。','でも。']);
});
test('下一行的话不因此接上',async t=>{
 assert.deepEqual(await play(t,[[0,'そうだ。',0],[400,'でも。',0,40]]),['そうだ。','でも。']);
});
