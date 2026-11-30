// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {pathToFileURL} = require('node:url');
const {startEdge} = require('./library-views-perf.cjs');
const {presetArt} = require('../core/art-filter.cjs');
const draw = require('../The Seed/unity/higurashi-hou-ch2-watanagashi/game.json').settings.draw;
const edge = [process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));

test('the chapter-page reading layer fits the 1280 x 720 artwork', {skip:!edge}, async t=>{
 const dir = fs.mkdtempSync(path.join(os.tmpdir(),'megulit-art-layout-'));
 const cdp = await startEdge(path.join(dir,'edge'));
 t.after(async()=>{await cdp.stop();fs.rmSync(dir,{recursive:true,force:true});});
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
 const page = presetArt({type:'artText',source:'image',visible:true,id:1,image:'scenario_c_j.png'},draw);
 const file = path.join(dir,'reader.html');
 const module = fs.readFileSync(path.join(__dirname,'../web/reader/modules/art-text.js'),'utf8');
 fs.writeFileSync(file,`<meta charset="utf-8"><body class="megulit-ui-translation">
 <script>const prefs={furigana:true};window.__megulitChinese={galPreferences:()=>prefs};
 const page=${JSON.stringify(page)};page.translation=page.presetZh;</script>
 <script>${module}</script><script>__megulitChinese.artText(page)</script>`);
 await cdp.send('Page.navigate',{url:pathToFileURL(file).href});
 const frame=()=>cdp.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
 await frame();
 await t.test('tight readings stay between the printed bodies and headings keep their reading size',async()=>{
  const readings=await cdp.evaluate(`Object.fromEntries([...document.querySelectorAll('.megulit-art-item > span')].map(n=>{
   const r=n.getBoundingClientRect();return [n.textContent,[r.top,r.bottom,parseFloat(getComputedStyle(n).fontSize)]];}))`);
  for(const [kana,above,below] of [['たたり',289,298],['きしゅう',325,334]]){
   const [top,bottom,size]=readings[kana];
   assert.ok(top>=above && bottom<=below && size>=8.4,kana+' '+JSON.stringify(readings[kana]));
  }
  assert.ok(Math.abs(readings['わたながし'][2]-88*2/3*.48)<.1);
  assert.ok(Math.abs(readings['さいた'][2]-32*2/3*.48)<.1);
 });
 await t.test('the two translated headings are beside the Japanese and the body clears Start',async()=>{
  const blocks=await cdp.evaluate(`[...document.querySelectorAll('.megulit-art-cn')].map(n=>{
   const r=n.getBoundingClientRect(),s=getComputedStyle(n);
   return {text:n.textContent,x:r.left,y:r.top,right:r.right,bottom:r.bottom,size:parseFloat(s.fontSize),line:parseFloat(s.lineHeight),align:s.textAlign};})`);
  assert.equal(blocks.length,3,JSON.stringify(blocks));
  const [title,subtitle,body]=blocks;
  assert.equal(title.text,'棉流篇'); assert.ok(title.x>=439 && title.y<127);
  assert.match(subtitle.text,/最多的可能性/); assert.ok(subtitle.x>=380 && subtitle.y<168);
  assert.equal(body.text,page.rows.slice(2).map(r=>r.zh).join('\n'));
  assert.equal(body.align,'left'); assert.ok(Math.abs(body.x-241.33)<1&&body.right<=975);
  assert.ok(Math.abs(body.size-18)<.1&&Math.abs(body.line/body.size-1.35)<.01);
  assert.ok(body.y>=426&&body.bottom<=572-12,JSON.stringify(body));
 });
 await t.test('an overflowing body respects the 85% floor, the toggle and the button reserve',async()=>{
  for(const enabled of [true,false]){
   await cdp.evaluate(`(()=>{prefs.translationAutoShrink=${enabled};const rows=page.rows.map((r,i)=>i<2?r:{...r,zh:r.zh.repeat(8)});
    const text=rows.map(r=>r.zh).join('\\n');__megulitChinese.artText({...page,rows,presetZh:text,translation:text});})()`);
   await frame();
   const box=await cdp.evaluate(`(()=>{const n=[...document.querySelectorAll('.megulit-art-item .megulit-art-cn')].at(-1);
    return {size:parseFloat(getComputedStyle(n).fontSize),bottom:n.getBoundingClientRect().bottom};})()`);
   assert.equal(box.size,enabled?16:18);assert.ok(box.bottom<=560,JSON.stringify(box));
  }
 });
 await t.test('the first movie frame has no remaining picture text',async()=>{
  const count=await cdp.evaluate(`(()=>{__megulitChinese.artText({source:'image',id:page.id,visible:false});
   return document.querySelectorAll('.megulit-art-item').length;})()`);
  assert.equal(count,0);
 });
});
