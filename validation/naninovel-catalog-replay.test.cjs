// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {profileFor}=require('../core/profiles/index.cjs');
const {receive}=require('../core/naninovel-ui-source.cjs');
const {Reader}=require('../services/reader.cjs');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startEdge}=require('./library-views-perf.cjs');
const profile=profileFor({engine:'unity',exe:'manosaba.exe',
 exeSha256:'8bccd5415151accc86f2f6e093b45fac29da2a7bfdf06df953e62edf5b17c5be'});
const title='ヒロの万年筆',description='二階堂ヒロが持っていた万年筆。';
const tmp='HMF2@Unity.TextMeshPro:TMPro:TMP_Text:SetText:1:JIT:UNITY';

test('证物的标题和说明各自请求界面定位，其他 TMP 调用不进入阅读层',()=>{
 const requests=[],dialogue=[];
 const hooks={profile,windowState:{bound:true},stripHookAnnotations:t=>t,trace(){},
  emitSource:text=>dialogue.push(text),locateMenu:(slot,text)=>requests.push([slot,text])};
 receive(hooks,{code:'HMF2@Assembly-CSharp:WitchTrials.Views:WitchBookItemSubjectLabel:SetText:1:JIT:UNITY',text:title});
 receive(hooks,{code:tmp,ctx:'3707b7',text:description});
 receive(hooks,{code:tmp,ctx:'aa',text:'ここは別の画面です。'});
 assert.deepEqual(requests,[['title',title],['description',description]]);
 assert.deepEqual(dialogue,[]);
});

test('图鉴直接用 TMP 行和滚动视口定位，缺少几何才请求 OCR',()=>{
 const frames=[],locates=[];
 const hooks={profile,windowState:{bound:true},stripHookAnnotations:t=>t,
  showMenuGeometry:(slot,text,geometry)=>frames.push({slot,text,geometry}),
  locateMenu:(...args)=>locates.push(args)};
 const sw=800,sh=600;
 const fields=[
  ['376732','title',title,[[0,title.length,100,80,300,106]]],
  ['3707b7','description',description,[[0,description.length,110,160,480,188]]],
  ['378851','paragraphs','【規則一】開廷。\n【規則二】閉廷。',[[0,8,120,226,420,250],[9,17,120,290,420,314]]]
 ];
 const viewport=[100,210,500,330];
 for(const [ctx,slot,text,rows] of fields){
  const geometry={sw,sh,rows,viewport:slot==='paragraphs'?viewport:null};
  receive(hooks,{code:tmp,ctx,text,geometry});
 }
 assert.equal(locates.length,0);
 assert.deepEqual(frames.map(f=>[f.slot,f.text,f.geometry.rows]),fields.map(([,slot,text,rows])=>[slot,text,rows.map(([s,e,l,t,r,b])=>({text:text.slice(s,e),start:s,x:l,y:t,w:r-l,h:b-t}))]));
 assert.deepEqual(frames[2].geometry.viewport,viewport);
 receive(hooks,{code:tmp,ctx:'3707b7',text:description});
 assert.deepEqual(locates,[['description',description]]);
});

const edge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));
test('阅读层在图鉴原文旁显示两项注音和译文，关闭图鉴后两项都消失',{skip:!edge&&'requires headless Edge'},async t=>{
 const requests=[],messages=[],translation=new Map([[title,'希罗的钢笔'],[description,'二阶堂希罗持有的钢笔。']]);
 const reader=Object.assign(Object.create(Reader.prototype),{targetLanguage:()=> 'zh',active:()=>true,
  localTranslation:()=>'',baseOptions:()=>({}),zeroLatencyEnabled:()=>false,embedCached(){},
  emit:(_,m)=>messages.push(m),chainTranslate:async text=>{requests.push(text);return {text:translation.get(text)};}});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'naninovel-catalog-'));
 const browser=await startEdge(path.join(dir,'edge'));
 t.after(async()=>{await browser.stop();fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 await browser.send('Emulation.setDeviceMetricsOverride',{width:800,height:600,deviceScaleFactor:1,mobile:false});
 await browser.evaluate(`document.body.style.cssText='background:#282334;color:#fff;font:24px/1 "Yu Mincho",serif';
  document.body.innerHTML='<div style="position:absolute;left:140px;top:100px">'+${JSON.stringify(title)}+'</div><div style="position:absolute;left:140px;top:250px">'+${JSON.stringify(description)}+'</div>';
  document.body.classList.add('megulit-ui-translation');
  window.__megulitTranslateRequest=raw=>{const m=JSON.parse(raw);if(m.type==='galHitRegions')window.regionReport=m;};
  window.__megulitChinese={rubyAnnotations:text=>[{start:[...text].indexOf('万'),end:[...text].indexOf('万')+3,reading:'まんねんひつ'}]};`);
 const screenshot=async name=>{
  if(!process.env.MEGULIT_CATALOG_SHOTS)return;
  const shot=await browser.send('Page.captureScreenshot',{format:'png'});
  fs.writeFileSync(path.join(process.env.MEGULIT_CATALOG_SHOTS,name+'.png'),Buffer.from(shot.data,'base64'));
 };
 await screenshot('before');
 for(const name of ['choice-overlay','art-text','interaction'])await browser.evaluate(fs.readFileSync(path.join(__dirname,'../web/reader/modules',name+'.js'),'utf8'));
 for(const [i,text] of [title,description].entries())await reader.artText({type:'artText',source:'engine',role:'menu',id:'menu:'+i,
  visible:true,text,sw:800,sh:600,rows:[{text,x:140,y:100+150*i,w:24*[...text].length,h:24}]});
 const render=()=>browser.evaluate('for(const m of '+JSON.stringify(messages.splice(0))+') window.__megulitChinese.artText(m);');
 await render();
 assert.deepEqual(requests,[title,description]);
 assert.deepEqual(await browser.evaluate("[...document.querySelectorAll('.megulit-art-cn')].map(n=>n.textContent)"),[...translation.values()]);
 assert.deepEqual(await browser.evaluate("[...document.querySelectorAll('.megulit-art-reading')].filter(n=>getComputedStyle(n).color!=='rgba(0, 0, 0, 0)').map(n=>n.textContent)"),['まんねんひつ','まんねんひつ']);
 await t.test('catalog readings have pass-through native paint regions',async()=>{
  const covered=await browser.evaluate(`window.__megulitHitRegionsRefresh(true);
   new Promise(resolve=>requestAnimationFrame(()=>resolve([...document.querySelectorAll('.megulit-art-reading')].every(rt=>{
    const box=rt.getBoundingClientRect(),x=box.left+box.width/2,y=box.top+box.height/2;
    const covers=r=>r.x<=x&&x<r.x+r.width&&r.y<=y&&y<r.y+r.height;
    return window.regionReport?.regions.some(r=>r.pass&&covers(r))&&!window.regionReport.regions.some(r=>!r.pass&&covers(r));
   }))))`);
  assert.equal(covered,true);
 });
 await t.test('toggling furigana updates the same open entry',async()=>{
  const counts=await browser.evaluate(`(async()=>{
   const count=()=>document.querySelectorAll('.megulit-art-reading').length;
   const b=window.__megulitChinese;b.refreshArtRuby?.(false);const off=count();
   b.refreshArtRuby?.(true);await new Promise(requestAnimationFrame);return [off,count()];
  })()`);
  assert.deepEqual(counts,[0,2]);
 });
 if(process.env.MEGULIT_CATALOG_SHOTS){
  await browser.evaluate("Promise.all(document.getAnimations().map(a=>a.finished))");
  await screenshot('after');
 }
 for(const i of [0,1])await reader.artText({type:'artText',id:'menu:'+i,visible:false});
 await render();
 assert.equal(await browser.evaluate("document.querySelectorAll('.megulit-art-item.is-shown').length"),0);
});
