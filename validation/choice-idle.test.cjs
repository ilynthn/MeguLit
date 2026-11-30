// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {choiceReplay}=require('./helpers/choice-idle.cjs');

for(const engine of ['Naninovel','SiglusEngine4'])test(engine+' keeps stationary choices without repeating capture',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const {commands}=await choiceReplay(t,engine,()=>t.mock.timers.tick(450));
 const requests=()=>commands.filter(m=>m.type==='choiceLocate'&&m.options?.length).length;
 const initial=requests();assert.ok(initial>0);
 for(const ms of [2000,4000,6000]){
  t.mock.timers.tick(ms);
  assert.equal(requests(),initial,'unchanged buttons must not request another screenshot');
 }
});

test('reporting the same choice group again only locates when a caption changes',async t=>{
 t.mock.timers.enable({apis:['Date','setTimeout'],now:10000});
 const {hooks,commands}=await choiceReplay(t,'SiglusEngine4',()=>t.mock.timers.tick(450));
 const located=()=>commands.filter(m=>m.type==='choiceLocate').map(m=>m.options);
 const first=['明日へ進む','ここで休む'],changed=['明日へ進む','家に帰る'];
 assert.deepEqual(located(),[first]);
 function report(options){
  // A later draw starts a fresh input burst while the same menu stays on screen.
  t.mock.timers.tick(2000);
  hooks.auxText({type:'hookAuxText',sourceName:'SiglusEngine4',role:0,text:options.join('／')});
  t.mock.timers.tick(450);
 }
 report(first);
 assert.deepEqual(located(),[first],'an identical report must not request a second location');
 report(changed);
 assert.deepEqual(located(),[first,changed],'a changed caption must locate the new group once');
});

test('repeated reader status keeps choice layout and translations until geometry changes',{skip:process.platform!=='win32'},async t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const {startEdge}=require('./library-views-perf.cjs');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'choice-status-'));
 const browser=await startEdge(dir);
 t.after(async()=>{await browser.stop();fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100});});
 await browser.evaluate(`window.reflows=0;window.requests=[];
  window.__megulitChinese={};window.__megulitHitRegionsRefresh=()=>reflows++;
  window.__megulitTranslateRequest=raw=>requests.push(JSON.parse(raw));`);
 await browser.evaluate(fs.readFileSync(path.join(__dirname,'../web/reader/modules/choice-overlay.js'),'utf8'));
 const metrics=await browser.evaluate(`(()=>{
  const input={items:[{text:'明日へ進む',x0:100,x1:200,y0:100,y1:125}],sw:800,sh:480};
  const update=()=>window.__megulitChinese.galStatus({hookChoices:{...input,at:performance.now()}});
  update();const first=reflows;
  for(let i=0;i<25;i++)update();
  const stationary=reflows-first;
  input.items[0].y0+=10;input.items[0].y1+=10;update();
  return [first,stationary,reflows-first-stationary,requests.filter(r=>r.type==='choiceTranslations').length];
 })()`);
 assert.deepEqual(metrics,[1,0,1,1],'initial layout, redundant layout, changed layout, translation requests');
});
