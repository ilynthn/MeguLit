// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {startEdge}=require('./library-views-perf.cjs');
const {profileFor}=require('../core/profiles/index.cjs');
const engine=require('../core/profiles/engines/naninovel.cjs');
const {Reader}=require('../services/reader.cjs');
const profile=profileFor({engine:'unity',exe:'manosaba.exe',exeSha256:'8bccd5415151accc86f2f6e093b45fac29da2a7bfdf06df953e62edf5b17c5be'});
const {execFileSync}=require('node:child_process');
function compileLocatorReplay(dir){
 const fw=path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319');
 const meta=path.join(process.env.SystemRoot,'System32','WinMetadata');
 const refs=['System.dll','System.Core.dll','System.Drawing.dll','System.Windows.Forms.dll','System.Web.Extensions.dll',
  ...['System.Runtime.dll','System.Runtime.WindowsRuntime.dll','System.Runtime.InteropServices.WindowsRuntime.dll'].map(f=>path.join(fw,f)).filter(fs.existsSync),
  ...fs.readdirSync(meta).filter(f=>f.endsWith('.winmd')).map(f=>path.join(meta,f))];
 const root=path.join(__dirname,'..'),manifest=require('../native/native-builds.json');
 const sources=manifest.find(m=>m.name==='galwindowbridge').sources.filter(s=>s.endsWith('.cs'));
 const exe=path.join(dir,'RuleRows.exe');
 execFileSync(path.join(fw,'csc.exe'),['/nologo','/codepage:65001','/langversion:5','/platform:x64','/main:NaninovelRuleRows','/out:'+exe,
  ...refs.map(r=>'/reference:'+r),...sources.map(s=>path.join(root,s)),path.join(root,'native/GameStyleProbe.cs'),path.join(__dirname,'helpers/NaninovelRuleRows.cs')],{cwd:root,windowsHide:true});
 return exe;
}
const sections=[
 ['【監房滞在】','囚人は自由時間以外、','定められた監房に滞在すること。'],
 ['【監視体制】','監視を行う。'],
 ['【衣服の処理】','衣服を交換する。'],
];
test('規則的编号、副标题和完整的正文分别抵达定位器',()=>{
 const located=[],hooks={profile,windowState:{bound:true},stripHookAnnotations:t=>t,locateMenu:(...field)=>located.push(field)};
 const tmp='HMF2@Unity.TextMeshPro:TMPro:TMP_Text:SetText:1:JIT:UNITY';
 const body=sections.map(lines=>lines.join('\n')).join('\n');
 engine.receive(hooks,{code:tmp,ctx:'379ea0',text:'規則 I'});
 engine.receive(hooks,{code:tmp,ctx:'379f1f',text:'生活規則'});
 engine.receive(hooks,{code:'HMF2@379F89:GameAssembly.dll',text:body});
 assert.deepEqual(located,[['title','規則 I','left'],['detail','生活規則','left'],['paragraphs',body,'right']]);
});
test('図鑑打开时收起正文，滚动后各段仍在原栏逐行注音、段末翻译',{skip:process.platform!=='win32'},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rule-page-'));
 const browser=await startEdge(path.join(dir,'edge'));
 t.after(async()=>{await browser.stop();fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 await browser.send('Emulation.setDeviceMetricsOverride',{width:1000,height:700,deviceScaleFactor:1,mobile:false});
 await browser.evaluate(`document.body.className='megulit-ui-translation';document.body.innerHTML='<div class="sentence-window">マップで、通路の先が懲罰房だと確認する。<span>从地图确认前方是惩罚室</span></div>';window.__megulitChinese={rubyAnnotations:t=>{const words={監房:'かんぼう',囚人:'しゅうじん',定:'さだ',監視:'かんし',衣服:'いふく'};const key=Object.keys(words).find(w=>t.includes(w));return key?[{start:t.indexOf(key),end:t.indexOf(key)+key.length,reading:words[key]}]:[]}}`);
 for(const module of ['choice-overlay','art-text'])await browser.evaluate(fs.readFileSync(path.join(__dirname,'../web/reader/modules',module+'.js'),'utf8'));
 const draw=m=>browser.evaluate('window.__megulitChinese.artText('+JSON.stringify(m)+')');
 const visible=()=>browser.evaluate("document.querySelector('.sentence-window').getClientRects().length");
 const translations=['自由时间以外，囚犯须留在指定的监房内','执行监视','更换衣物'];
 const messages=[],reader=Object.assign(Object.create(Reader.prototype),{targetLanguage:()=> 'zh',localTranslation:text=>translations[sections.findIndex(lines=>lines.join('\n')===text)],emit:(_,m)=>messages.push(m)});
 const open=new Set(),pending=[],hooks={profile,windowState:{bound:true},menuVisibility:value=>pending.push({menuOpen:value})};
 async function visibility(component,visible){
  engine.menuVisibility?.(hooks,open,{panel:component,component:'WitchTrials.Views.'+component,visible});
  for(const msg of pending.splice(0))await draw(msg);
 }
 const shot=async name=>{
  if(process.env.MEGULIT_RULE_SHOTS){
   const {data}=await browser.send('Page.captureScreenshot',{format:'png'});
   fs.writeFileSync(path.join(process.env.MEGULIT_RULE_SHOTS,name+'.png'),Buffer.from(data,'base64'));
  }
 };
 const allRows=offset=>sections.flatMap((lines,i)=>lines.map((text,j)=>{
  const h=i===2?16:20;
  return {text,x:550,y:100+i*140+j*26+offset,w:[...text].length*h,h};
 }));
 const background=async rows=>browser.evaluate(`document.body.style.cssText='background:#2c2733;color:white;font:20px/1 serif';document.querySelector('.sentence-window').style.cssText='position:absolute;bottom:30px;left:200px';document.querySelectorAll('.original').forEach(n=>n.remove());for(const row of `+JSON.stringify(rows)+`){const n=document.createElement('div');n.className='original';n.style.cssText='position:absolute;left:'+row.x+'px;top:'+row.y+'px;width:'+row.w+'px;font-size:'+row.h+'px';n.textContent=row.text;document.body.append(n)}`);
 await background(allRows(0));await shot('before');
 await visibility('WitchBookUi',true);assert.equal(await visible(),0);
 const replay=compileLocatorReplay(dir);
 const frames=[];
 for(const offset of [0,-35]){
  const rows=allRows(offset);
  await background(rows);
  const frame=JSON.parse(execFileSync(replay,{input:JSON.stringify({text:sections.map(lines=>lines.join('\n')).join('\n'),rows}),encoding:'utf8',windowsHide:true}));
  for(const message of frame)await reader.artText(message);
  for(const m of messages.splice(0))await draw(m);
  frames.push(await browser.evaluate(`[...document.querySelectorAll('.megulit-art-item')].map(el=>{
   const cn=el.querySelector('.megulit-art-cn'),cs=getComputedStyle(cn);
   return {text:cn.textContent,box:cn.getBoundingClientRect().toJSON(),size:parseFloat(cs.fontSize),
    leading:parseFloat(cs.lineHeight),align:cs.textAlign,rows:[...el.querySelectorAll('.megulit-art-row')].map(row=>{
     const note=row.querySelector('rt,.megulit-art-reading');
     const original=[...document.querySelectorAll('.original')].find(n=>n.textContent===row.dataset.menuText);
     const copy=row.cloneNode(true);copy.querySelectorAll('rt,.megulit-art-reading').forEach(n=>n.remove());
     return {source:original.getBoundingClientRect().toJSON(),note:note.getBoundingClientRect().toJSON(),
      size:parseFloat(getComputedStyle(note).fontSize),reading:note.textContent,baseText:copy.textContent};
    })};
  })`));
 }
 await browser.evaluate('Promise.all(document.getAnimations().map(a=>a.finished))');await shot('after');
 await t.test('每行注音按实际空隙缩放并位于两行字身之间',()=>{
  for(const frame of frames)for(const [i,item] of frame.entries()){
   assert.equal(item.rows.length,sections[i].length);
   for(const [j,{source,note,size,reading}] of item.rows.entries()){
    assert.ok(note.height>0&&note.bottom<=source.top,reading+' 超出本行字顶');
    const gap=j?source.top-item.rows[j-1].source.bottom:Infinity;
    assert.ok(note.top>=source.top-gap,reading+' 压住上一行');
    assert.equal(size,Math.min(source.height*.5,gap));
   }
  }
 });
 await t.test('段末译文至少 0.72 倍且不小于 14px，左对齐并留出 4px',()=>{
  for(const frame of frames){
   assert.equal(frame.length,sections.length);
   for(const [i,{text,box,size,leading,align,rows}] of frame.entries()){
    const jp=rows.at(-1).source;
    assert.ok(size>=Math.max(14,jp.height*.72),text+' 字号 '+size);
    assert.deepEqual([text,align,box.left,box.right,box.top],[translations[i],'left',550,Math.max(...rows.map(r=>r.source.right)),jp.bottom+4]);
    assert.ok(Math.abs(leading-size*1.3)<.01);
   }
  }
 });
 await t.test('可见原文的阅读层没有日文字形',()=>{
  for(const frame of frames)for(const item of frame)for(const row of item.rows)assert.equal(row.baseText,'');
 });
 await visibility('OptionsUi',true);await visibility('WitchBookUi',false);assert.equal(await visible(),0);
 await visibility('OptionsUi',false);assert.equal(await visible(),1);
});

test('TMP row replay places visible catalog paragraphs inside the scroll viewport without starting OCR',{skip:process.platform!=='win32'},t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'catalog-tmp-rows-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const exe=compileLocatorReplay(dir),commands=[];
 const hooks={profile,windowState:{bound:true},stripHookAnnotations:text=>text,
  locateMenu(){assert.fail('native rows requested a screenshot');},
  showMenuGeometry:(slot,text,geometry)=>commands.push({type:'menuGeometry',slot,text,...geometry})};
 const parts=['【一】最初の規則。','【二】次の規則。','【三】最後の規則。'];
 const text='<color=red>'+parts.join('\r\n')+'</color>';
 const positions=offset=>parts.map((part,i)=>{
  const start=text.indexOf(part),y=100+i*100-offset;
  return [start,start+part.length,110,y,410,y+30];
 });
 for(const offset of [0,100]){
  engine.receive(hooks,{code:'HMF2@379F89:GameAssembly.dll',text,geometry:{sw:800,sh:600,viewport:[100,110,500,290],rows:positions(offset)}});
 }
 const messages=JSON.parse(execFileSync(exe,['--native-menu'],{input:JSON.stringify(commands),encoding:'utf8',windowsHide:true}));
 const shown=messages.filter(m=>m.visible).map(m=>[m.text,m.rows[0].text,m.rows[0].x,m.rows[0].y,m.rows[0].h]);
 assert.deepEqual(shown,[[parts[0],parts[0],110,110,20],[parts[1],parts[1],110,200,30],[parts[1],parts[1],110,110,20],[parts[2],parts[2],110,200,30]]);
 assert.ok(messages.some(m=>m.id==='menu:paragraph:0'&&!m.visible),'scrolled-out first paragraph is retired');
});

test('记录页从 TMP 字段到阅读层按原段落显示中文，正文中的【术语】留在原段',{skip:process.platform!=='win32'},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'catalog-note-')),commands=[],events=[];
 const gal=new(require('../core/gal-native.cjs').GalNative)({native:dir,config:dir,hook:dir,logs:dir},0,()=>{});
 t.after(async()=>{await gal.stop();fs.rmSync(dir,{recursive:true,force:true});});
 gal.send=command=>commands.push(command);
 const ja=['国に災厄をもたらす不死の存在。','物語では【魔法少女】と呼ばれる。','その姿は知られていない。'];
 const zh=['给国家带来灾难的不死造物。','故事里称之为【魔法少女】。','无人知晓其模样。'];
 const row={id:'entry',kind:'ui',index:0,text:ja.join('\n\n'),official:true,langs:{'zh-Hans':zh.join('\n\n')}};
 const hooks=gal.hooks;hooks.profile=profile;hooks.windowState={bound:true};
 hooks.setScriptModel([{name:'Notes',records:[row]}]);
 const text=ja.join('<br><br>'),rows=ja.map((part,i)=>{
  const start=text.indexOf(part),y=20+i*70;return [start,start+part.length,200,y,500,y+24];
 });
 engine.receive(hooks,{code:'HMF2@37679C:GameAssembly.dll',text,geometry:{sw:800,sh:600,rows}});
 const reader=Object.assign(Object.create(Reader.prototype),{gal,targetLanguage:()=> 'zh',prefs:()=>({}),
  baseOptions:()=>({}),emit:(_,m)=>events.push(m),chainTranslate:async()=>({text:''})});
 const replay=compileLocatorReplay(dir);
 const messages=JSON.parse(execFileSync(replay,['--native-menu'],{input:JSON.stringify(commands),encoding:'utf8',windowsHide:true}));
 for(const message of messages.filter(m=>m.visible))await reader.artText(message);
 if(process.env.MEGULIT_CATALOG_TRANSLATION_SHOT){
  const browser=await startEdge(path.join(dir,'edge'));
  try{
   await browser.send('Emulation.setDeviceMetricsOverride',{width:800,height:600,deviceScaleFactor:1,mobile:false});
   await browser.evaluate("window.__megulitChinese={};document.body.className='megulit-ui-translation';document.body.style.cssText='margin:0;color:#f8efdf;background:#302c31';");
   await browser.evaluate(fs.readFileSync(path.join(__dirname,'../web/reader/modules/art-text.js'),'utf8'));
   for(const [i,part] of ja.entries())await browser.evaluate("(()=>{const n=document.createElement('div');n.style.cssText='position:absolute;left:200px;top:"+rows[i][3]+"px;font:20px/24px serif';n.textContent="+JSON.stringify(part)+";document.body.append(n)})()");
   for(const message of events)await browser.evaluate('window.__megulitChinese.artText('+JSON.stringify(message)+')');
   await browser.evaluate('new Promise(requestAnimationFrame).then(()=>Promise.all(document.getAnimations().map(a=>a.finished)))');
   const {data}=await browser.send('Page.captureScreenshot',{format:'png',clip:{x:100,y:0,width:560,height:235,scale:1}});
   fs.writeFileSync(process.env.MEGULIT_CATALOG_TRANSLATION_SHOT,Buffer.from(data,'base64'));
  }finally{await browser.stop();}
 }
 assert.deepEqual(events.filter(m=>m.translation).map(m=>[m.rows[0].text,m.translation]),ja.map((part,i)=>[part,zh[i]]));
 // The Chinese edition can reflow a single entry. Keep every official sentence together in that case.
 hooks.setScriptModel([{name:'Notes',records:[{...row,langs:{'zh-Hans':zh.join('')}}]}]);
 commands.length=0;events.length=0;
 engine.receive(hooks,{code:'HMF2@37679C:GameAssembly.dll',text,geometry:{sw:800,sh:600,rows}});
 const reflow=JSON.parse(execFileSync(replay,['--native-menu'],{input:JSON.stringify(commands),encoding:'utf8',windowsHide:true}));
 for(const message of reflow.filter(m=>m.visible))await reader.artText(message);
 assert.deepEqual(events.filter(m=>m.translation).map(m=>m.translation),[zh.join('')]);
 events.length=0;commands.length=0;
 engine.receive(hooks,{code:'HMF2@37679C:GameAssembly.dll',text,geometry:{sw:800,sh:600,rows:rows.slice(0,1)}});
 const clipped=JSON.parse(execFileSync(replay,['--native-menu'],{input:JSON.stringify(commands),encoding:'utf8',windowsHide:true}));
 for(const message of clipped.filter(m=>m.visible))await reader.artText(message);
 const visible=events.find(m=>m.translation);
 assert.deepEqual([visible?.paragraphEnd,visible?.translationSource,visible?.translation],[false,'official',zh.join('')]);
});

test('记录段尾滚出视口后，画面仍在可见原文旁显示资源中完整的官中',{skip:process.platform!=='win32'},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'catalog-scroll-'));
 const gal=new(require('../core/gal-native.cjs').GalNative)({native:dir,config:dir,hook:dir,logs:dir},0,()=>{});
 const browser=await startEdge(path.join(dir,'edge'));
 t.after(async()=>{await browser.stop();await gal.stop();fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 const exe=path.join(dir,'manosaba.exe');
 const bundleDir=path.join(dir,'manosaba_Data','StreamingAssets','aa','StandaloneWindows64');
 fs.mkdirSync(bundleDir,{recursive:true});
 const ja=['庭園の鍵はここにある。','誰にも知らせないで。'];
 const zh=['花园的钥匙就在这里。','请别告诉任何人。'];
 const text=ja.join('<br>'),expected=zh.join('\n');
 const {catalogBundle}=require('./helpers/naninovel-bundle.cjs');
 const bundle=catalogBundle([['NoteData',[['key',1,[[0,text],[2,zh.join('<br>')]]]]]]);
 fs.writeFileSync(path.join(bundleDir,'general-data_assets_all.bundle'),bundle);
 const profile=profileFor({engine:'Unity (Naninovel)',exe,exeSha256:'8bccd5415151accc86f2f6e093b45fac29da2a7bfdf06df953e62edf5b17c5be'});
 gal.hooks.profile=profile;gal.hooks.windowState={bound:true};
 await require('../services/script-model.cjs').bind(gal.hooks,dir,exe,profile);
 await browser.send('Emulation.setDeviceMetricsOverride',{width:940,height:460,deviceScaleFactor:1,mobile:false});
 await browser.evaluate("document.body.className='megulit-ui-translation';document.body.style.cssText='margin:0;background:#302c31;color:#f8efdf';window.__megulitChinese={gameProfile:"+JSON.stringify(profile)+"}");
 await browser.evaluate(fs.readFileSync(path.join(__dirname,'../web/reader/modules/art-text.js'),'utf8'));
 const commands=[],paints=[],machineRequests=[];
 gal.send=command=>commands.push(command);
 const reader=Object.assign(Object.create(Reader.prototype),{gal,targetLanguage:()=> 'zh',prefs:()=>({}),baseOptions:()=>({}),
  chainTranslate:async value=>{machineRequests.push(value);return {source:'machine',text:'机翻'};},
  emit:(_,message)=>paints.push(browser.evaluate('window.__megulitChinese.artText('+JSON.stringify(message)+')'))});
 await browser.evaluate("for(const [i,part] of "+JSON.stringify(ja)+".entries()){const n=document.createElement('div');n.className='source-row';n.style.cssText='position:absolute;width:max-content;left:540px;top:'+(100+i*48)+'px;font:16px/20px serif';n.textContent=part;document.body.append(n)}");
 const boxes=await browser.evaluate("document.fonts.ready.then(()=>[...document.querySelectorAll('.source-row')].map(n=>{const b=n.getBoundingClientRect();return [b.left,b.top,Math.ceil(b.right),b.bottom]}))");
 const rows=ja.map((part,i)=>[text.indexOf(part),text.indexOf(part)+part.length,...boxes[i]]);
 for(const lowerEdge of [200,130]){
  engine.receive(gal.hooks,{code:'HMF2@37679C:GameAssembly.dll',text,geometry:{sw:940,sh:460,viewport:[470,60,935,lowerEdge],rows,controls:[[880,10,930,50]]}});
 }
 const frames=JSON.parse(execFileSync(compileLocatorReplay(dir),['--native-menu'],{input:JSON.stringify(commands),encoding:'utf8',windowsHide:true}))
  .filter(message=>message.visible);
 assert.deepEqual(frames.map(m=>m.rows.map(r=>r.text)),[ja,[ja[0]]]);
 assert.deepEqual(frames.map(m=>[m.view,m.controls]),[[[470,60,935,200],[[880,10,930,50]]],[[470,60,935,130],[[880,10,930,50]]]],'滚动视口和按钮框没有随段落到达阅读层');
 let whole;for(const [i,frame] of frames.entries()){
  await browser.evaluate("document.querySelectorAll('.source-row').forEach((n,i)=>{n.hidden=i>="+frame.rows.length+"})");
  await reader.artText(frame);
  await Promise.all(paints.splice(0));
  await browser.evaluate('document.fonts.ready.then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))).then(()=>Promise.all(document.getAnimations().map(a=>a.finished)))');
  if(i&&process.env.MEGULIT_CATALOG_CLIPPED_SHOT){
   const {data}=await browser.send('Page.captureScreenshot',{format:'png',clip:{x:495,y:77,width:420,height:100,scale:1}});
   fs.writeFileSync(process.env.MEGULIT_CATALOG_CLIPPED_SHOT,Buffer.from(data,'base64'));
  }
  const visible=await browser.evaluate("(()=>{const n=document.querySelector('[data-art-id=\"menu:paragraph:0\"] .megulit-art-cn');const s=n&&getComputedStyle(n);return n&&n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&{text:n.textContent,box:n.getBoundingClientRect().toJSON(),style:[s.fontSize,s.lineHeight,s.color,s.fontFamily,s.textAlign,s.textShadow]}})()");
  assert.equal(visible?.text,expected,i?'段尾在视口外时缺少官中':'完整段落缺少官中');
  if(i)assert.deepEqual(visible.style,whole,'段尾滚出后的官中样式与完整段落不同');else whole=visible.style;
  if(i)assert.ok(Math.abs(visible.box.left-boxes[0][0])<1&&visible.box.right<=940&&visible.box.top>=boxes[0][3]&&visible.box.top<boxes[0][3]+8,'滚动后译文没有留在可见原文正下方');
 }
 assert.deepEqual(machineRequests,[]);
 const singlePage=profileFor({engine:'Unity (Naninovel)',exe:'OtherBook.exe'});
 await browser.evaluate('window.__megulitChinese.gameProfile='+JSON.stringify(singlePage));
 await reader.artText(frames.at(-1));
 await Promise.all(paints.splice(0));
 const originalLayout=await browser.evaluate("(()=>{const item=document.querySelector('[data-art-id=\"menu:paragraph:0\"]');return [item.querySelector('.megulit-art-row').dataset.menuText,!!item.querySelector('.megulit-art-cn')]})()");
 assert.deepEqual(originalLayout,[ja[0],false]);
});
