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
 const allRows=offset=>sections.flatMap((lines,i)=>lines.map((text,j)=>({text,x:550,y:100+i*140+j*26+offset,w:[...text].length*20,h:20})));
 const background=async rows=>browser.evaluate(`document.body.style.cssText='background:#2c2733;color:white;font:20px/1 serif';document.querySelector('.sentence-window').style.cssText='position:absolute;bottom:30px;left:200px';document.querySelectorAll('.original').forEach(n=>n.remove());for(const row of `+JSON.stringify(rows)+`){const n=document.createElement('div');n.className='original';n.style.cssText='position:absolute;left:'+row.x+'px;top:'+row.y+'px';n.textContent=row.text;document.body.append(n)}`);
 await background(allRows(0));await shot('before');
 await visibility('WitchBookUi',true);assert.equal(await visible(),0);
 const replay=compileLocatorReplay(dir);
 for(const offset of [0,-35]){
  const rows=allRows(offset);
  await background(rows);
  const frame=JSON.parse(execFileSync(replay,{input:JSON.stringify({text:sections.map(lines=>lines.join('\n')).join('\n'),rows}),encoding:'utf8',windowsHide:true}));
  for(const message of frame)await reader.artText(message);
  for(const m of messages.splice(0))await draw(m);
  const items=await browser.evaluate(`[...document.querySelectorAll('.megulit-art-item')].map(el=>{const cn=el.querySelector('.megulit-art-cn'),r=cn.getBoundingClientRect();return [cn.textContent,r.left,r.right,r.top,parseFloat(getComputedStyle(cn).fontSize),el.querySelectorAll('rt').length]})`);
  for(const [i,[text,left,right,top,size,notes]] of items.entries()){
   assert.deepEqual([text,left,right,size,notes],[translations[i],550,550+Math.max(...sections[i].map(t=>[...t].length*20)),14,sections[i].length]);assert.ok(top>=100+i*140+(sections[i].length-1)*26+offset+20);
  }
  assert.equal(items.length,3);
  assert.equal(await browser.evaluate("Array.from(document.querySelectorAll('.megulit-art-row')).every(row=>row.querySelector('rt').getBoundingClientRect().bottom<=row.getBoundingClientRect().top+1)"),true);

 }
 await browser.evaluate('Promise.all(document.getAnimations().map(a=>a.finished))');await shot('after');
 await visibility('OptionsUi',true);await visibility('WitchBookUi',false);assert.equal(await visible(),0);
 await visibility('OptionsUi',false);assert.equal(await visible(),1);
});
