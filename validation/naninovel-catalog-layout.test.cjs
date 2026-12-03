// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startEdge}=require('./library-views-perf.cjs');
const {profileFor}=require('../core/profiles/index.cjs');

test('紧排图鉴仍完整显示单行标题，注音跟随字身，译段避开下一段', {skip:process.platform!=='win32'}, async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'catalog-layout-'));
 const browser=await startEdge(path.join(dir,'edge'));
 t.after(async()=>{await browser.stop();fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 await browser.send('Emulation.setDeviceMetricsOverride',{width:940,height:460,deviceScaleFactor:1,mobile:false});
 const items=[
  {slot:'detail',rows:[{text:'生活規則',x:157,y:184,w:90,h:40}],translation:'生活规定'},
  {slot:'paragraph:0',rows:[{text:'【監房滞在】',x:540,y:82,w:111,h:20},{text:'ここで待つこと。',x:540,y:110,w:160,h:20}],
   translation:'【牢房滞留】\n须在此等候。'},
  {slot:'paragraph:1',rows:[{text:'【監視体制】',x:540,y:171,w:111,h:20},{text:'看守が巡回する。',x:540,y:200,w:160,h:20}],
   translation:'【监视体制】\n看守会巡逻。'}
 ];
 await browser.evaluate("document.body.className='megulit-ui-translation';document.body.style.cssText='margin:0;background:linear-gradient(90deg,#322e32 49.8%,#282529 50%,#322e32 50.2%);color:#f8efdf;--megulit-ruby-font:Meiryo,sans-serif;--megulit-gal-cn-font:Microsoft YaHei,sans-serif';window.__megulitChinese={rubyAnnotations(text){return text==='生活規則'?[{start:0,end:2,reading:'せいかつ'},{start:2,end:4,reading:'きそく'}]:[]}};");
 const profile=profileFor({engine:'Unity (Naninovel)',exe:'manosaba.exe'});
 await browser.evaluate('window.__megulitChinese.gameProfile='+JSON.stringify(profile));
 await browser.evaluate(fs.readFileSync(path.join(__dirname,'../web/reader/modules/art-text.js'),'utf8'));
 for(const item of items){
  for(const r of item.rows)await browser.evaluate("(()=>{const r="+JSON.stringify(r)+",n=document.createElement('div');n.style.cssText='position:absolute;display:flex;align-items:center;justify-content:space-between;left:'+r.x+'px;top:'+r.y+'px;width:'+r.w+'px;height:'+r.h+'px;font: '+Math.min(r.h,r.w/[...r.text].length)+'px/1 serif';for(const c of r.text){const s=document.createElement('span');s.textContent=c;n.append(s)}document.body.append(n)})()");
  const m={id:'menu:'+item.slot,role:'menu',source:'engine',visible:true,paragraph:item.slot.startsWith('paragraph:'),
   sw:940,sh:460,rows:item.rows,text:item.rows.map(r=>r.text).join('\n'),translation:item.translation};
  await browser.evaluate('window.__megulitChinese.artText('+JSON.stringify(m)+')');
 }
 await browser.evaluate('document.fonts.ready.then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))).then(()=>Promise.all(document.getAnimations().map(a=>a.finished)))');
 if(process.env.MEGULIT_CATALOG_LAYOUT_SHOT){
  const {data}=await browser.send('Page.captureScreenshot',{format:'png'});
  fs.writeFileSync(process.env.MEGULIT_CATALOG_LAYOUT_SHOT,Buffer.from(data,'base64'));
 }
 const result=await browser.evaluate("Array.from(document.querySelectorAll('.megulit-art-item'),item=>{const cn=item.querySelector('.megulit-art-cn');return {text:cn.textContent,cn:cn.getBoundingClientRect().toJSON(),line:parseFloat(getComputedStyle(cn).lineHeight),notes:[...item.querySelectorAll('.megulit-art-reading')].map(n=>({box:n.getBoundingClientRect().toJSON(),family:getComputedStyle(n).fontFamily}))}})");
 const [title,first,next]=result;
 await t.test('四字标题在原文中心下方保持一行',()=>{
  assert.equal(title.text,'生活规定');assert.ok(title.cn.height<=title.line+1,'标题折行');
  assert.ok(Math.abs((title.cn.left+title.cn.right)/2-202)<2);
 });
 await t.test('读音居中并使用注音字体，长读音不会盖到相邻词',()=>{
  assert.equal(title.notes.length,2);
  const [a,b]=title.notes;assert.match(a.family,/Meiryo/);assert.ok(a.box.right<=b.box.left+1);
  assert.ok(Math.abs(a.box.left+a.box.width/2-179.5)<3);assert.ok(Math.abs(b.box.left+b.box.width/2-224.5)<3);
 });
 await t.test('译文与下一段日文及两条译文之间均有间隙',()=>{
  const overlap=(a,b)=>a.left<b.right+2&&b.left<a.right+2&&a.top<b.bottom+2&&b.top<a.bottom+2;
  assert.deepEqual([first.text,next.text],items.slice(1).map(i=>i.translation));
  assert.ok(!overlap(first.cn,{left:540,right:651,top:161,bottom:191}),'第一段译文遮住下一段注音或原文');
  assert.ok(!overlap(first.cn,next.cn));
  for(const {cn} of [title,first,next])assert.ok(cn.left>=0&&cn.right<=940&&cn.top>=0&&cn.bottom<=460);
 });
 await t.test('右页标题靠近书脊时，译文留在右页',async()=>{
  const m={id:'menu:title:near-center',role:'menu',source:'engine',visible:true,sw:940,sh:460,
   rows:[{text:'記録',x:475,y:300,w:45,h:40}],translation:'关于审判的全部记录'};
  await browser.evaluate('window.__megulitChinese.artText('+JSON.stringify(m)+')');
  const box=await browser.evaluate("document.querySelector('[data-art-id=\"menu:title:near-center\"] .megulit-art-cn').getBoundingClientRect().toJSON()");
  assert.ok(box.left>=470&&box.right<=940,'译文越过了本页边缘');
 });
 await t.test('默认配置保留标题原宽和左对齐，不启用图鉴双页策略',async()=>{
  const ordinary=profileFor({engine:'Unity (Naninovel)',exe:'OtherBook.exe'});
  await browser.evaluate('window.__megulitChinese.gameProfile='+JSON.stringify(ordinary));
  const m={id:'menu:title:single',role:'menu',source:'engine',visible:true,sw:940,sh:460,
   rows:[{text:'章の記録',x:430,y:300,w:80,h:40}],translation:'章节记录与庭审中收集到的全部证据及有关人物'};
  await browser.evaluate('window.__megulitChinese.artText('+JSON.stringify(m)+')');
  const box=await browser.evaluate("(()=>{const n=document.querySelector('[data-art-id=\"menu:title:single\"] .megulit-art-cn');return [n.offsetLeft,n.offsetWidth,getComputedStyle(n).textAlign]})()");
  assert.deepEqual(box,[430,80,'left']);
 });
});
