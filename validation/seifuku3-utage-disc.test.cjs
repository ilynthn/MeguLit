// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Profiles = require('../core/profiles/index.cjs');
const Draw = require('../core/engine-draw.cjs');
const { UnityTextPath } = require('../core/text-paths-unity.cjs');

test('the Japanese disc asks Unity for choice and menu labels alongside the dialogue', () => {
 const exeSha256 = '6ea5057778ca3b2e1b87af7249a4ec18009726345d7398bc9f38959c5a359faf';
 const profile = Profiles.profileFor({exe:'SEIFUKU3.exe', exeSha256});
 const writes = [];
 const unity = new UnityTextPath({});
 unity.sock = {write:line => writes.push(line)};
 unity.drawConfig(Draw.settings(profile));
 assert.equal(profile.gameKey, 'seifuku-kanojo-3');
 assert.deepEqual(writes, ['DRAW roles=1 embed=0 zh=1\n']);
 assert.equal(Profiles.forLang(profile, 'ja').annotation, 'ruby');
 assert.equal(Profiles.forLang(profile, 'ja').pairing, 'machine');
});

// Offline replay of the retail prefab at 960x540. Its Zodiac/Name renders the selected value.
const screen=Profiles.findGame({exe:'SEIFUKU3.exe'}).game.ext.utageForm;
const frame='ToMe_UNITY form\t960,540\t0|0,0,960,540|NameChangeBase\t1|591,231,247.5,247|NameChangeStart\t2|0,520,420,20|HelpKeyconfigPC_E\t3|665,158,57,19|しし座';
const expected=['姓','名','星座','この名前で決定','左クリック 決定','しし座'];
const chinese=['姓氏','名字','星座','确认使用此名','左键确认','狮子座'];

test('name form replays only displayed controls, blocks menu setters and withdraws on exit',async t=>{
 const fs=require('node:fs'),path=require('node:path');
 const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'utage-form-'));
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const {GalNative}=require('../core/gal-native.cjs'),{Reader}=require('../services/reader.cjs');
 const {HookNative}=require('../core/hook-native.cjs'),{attach}=require('../core/text-paths-launch.cjs');
 const items=new Map(),dialogue=[],pending=[];
 const reader=Object.create(Reader.prototype);
 reader.targetLanguage=()=>'zh';
 reader.emit=(_,m)=>{if(m.visible)items.set(m.id,m);else items.delete(m.id);};
 const gal=Object.create(GalNative.prototype);
 gal.onEvent=m=>{if(m.type==='artText')pending.push(reader.artText(m));};
 const hook=gal.hooks=new HookNative({native:tmp,logs:tmp},m=>{if(m.type==='artText')gal.hookEvent(m);if(m.hookSource)dialogue.push(m.hookSource);},()=>{});
 const unity=new UnityTextPath({form:screen});
 unity.line(frame);
 attach({path:'unity',session:unity},hook);
 for(const text of ['てんびん座','入力中'])hook.sourcePage({text,sourceCode:'EXHMXF2@Unity.TextMeshPro:TMPro:TMP_Text:set_text:1:JIT:UNITY'},'');
 await Promise.all(pending);
 const shown=[...items.values()];
 assert.deepEqual(shown.map(m=>m.text),expected);
 assert.deepEqual(shown.map(m=>m.translation),chinese);
 assert.deepEqual(shown.map(m=>m.ruby.map(n=>n.reading)),[['せい'],['な'],['せいざ'],['なまえ','けってい'],['ひだり','けってい'],['ざ']]);
 assert.deepEqual(shown.map(m=>[m.rows[0].x,m.rows[0].y]),[[78.5,160],[325,159.5],[585.5,159.5],[660.5,312],[8,523],[665,158]]);
 assert.ok(unity.formActive);
 unity.line(frame.replace('しし座','かに座'));
 await Promise.all(pending);
 assert.equal(items.get(shown.at(-1).id).translation,'巨蟹座');
 assert.deepEqual(dialogue,[]);
 hook.wanted=false;
 unity.line('ToMe_UNITY form\toff');
 await Promise.all(pending);
 assert.equal(items.size,0);
 assert.equal(unity.formActive,false);
 await unity.stop();
});

test('confirming the name releases replacement and consecutive TMP dialogue while Window still exists',
 {skip:process.platform !== 'win32'}, async t=>{
 const fs = require('node:fs'), path = require('node:path');
 const {execFileSync} = require('node:child_process');
 const {HookNative} = require('../core/hook-native.cjs');
 const {attach} = require('../core/text-paths-launch.cjs');
 const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'utage-form-replay-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const compiler = path.join(process.env.SystemRoot, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
 const replay = path.join(dir,'form.exe');
 const plugin = fs.readFileSync(path.join(__dirname,'../native/unitytext/MeguLitUnityText.cs'),'utf8');
 const roleScan = plugin.match(/^ void RoleScan\([^\n]*\{[\s\S]*?^ \}/m);
 assert.ok(roleScan,'the replay compiles the production RoleScan method');
 const roleSource = path.join(dir,'RoleScan.cs');
 fs.writeFileSync(roleSource,'using System.Collections.Generic; using System.Text; using UnityEngine; internal sealed partial class UnityTextCore {\n'+roleScan[0]+'\n}');
 execFileSync(compiler, ['/nologo','/out:'+replay,roleSource,path.join(__dirname,'helpers/UtageFormReplay.cs'),
  path.join(__dirname,'../native/unitytext/MeguLitUnityText.Form.cs')], {windowsHide:true});
 const packets = execFileSync(replay,[screen.root,...screen.nodes],{encoding:'utf8',windowsHide:true}).trim().split(/\r?\n/);
 for(const role of ['name','choice','button']){
  const transitions = packets.flatMap(packet=>{
   if(packet.startsWith('scan '))return [packet];
   if(!packet.includes(' role='+role+' '))return [];
   return [packet.split(' text=').at(-1)];
  });
  assert.deepEqual(transitions,[role,'','scan True','scan False',role],role+' clears once on form entry and returns on exit');
 }
 let now = 17000;
 const lines = [], labels = new Map();
 const hook = new HookNative({native:dir,logs:dir}, m=>{
  if(m.hookSource)lines.push(m.hookSource);
  if(m.type==='artText'){if(m.visible)labels.set(m.id,m.text);else labels.delete(m.id);}
 },()=>{},()=>now);
 t.after(()=>clearInterval(hook.timer));
 hook.enabled = true;
 const unity = new UnityTextPath({form:screen});
 attach({path:'unity',session:unity},hook);
 const setter = text=>hook.sourcePage({text,sourceCode:'EXHMXF2@Unity.TextMeshPro:TMPro:TMP_Text:set_text:1:JIT:UNITY'},'TMP_Text');
 const body = ['「ここで待っているよ」','「それなら、一緒に行こう」'];
 let scans = 0;
 for(const packet of packets){
  if(!packet.startsWith('scan ')){unity.line(packet);continue;}
  if(++scans===1){
   assert.deepEqual([...labels.values()],['姓','名','星座']);
   assert.equal(unity.on,false);
   setter('てんびん座');
  }else{
   for(const text of body){now+=2000;setter(text);}
   assert.deepEqual(lines,body);
   assert.equal(labels.size,0);
   assert.equal(unity.on,true);
   assert.equal(packet,'scan False','Unity resumes scanning the dialogue component');
  }
 }
 assert.equal(scans,2);
 await unity.stop();
});

let chromium;
try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
test('all six labels paint horizontal ruby above and centered 70% Chinese below their own ink',{skip:!chromium},async t=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:960,height:540}});
 await page.setContent('<body class="megulit-ui-translation"><button style="position:fixed;inset:0">PLAYER NAME / INFO</button></body>');
 await page.evaluate(()=>{window.__megulitChinese={galPreferences:()=>({furigana:true})};});
 await page.addScriptTag({path:require.resolve('../web/reader/modules/art-text.js')});
 const items=[];
 new UnityTextPath({form:screen,onForm:m=>items.push({...m,translation:m.zh})}).line(frame);
 await page.evaluate(rows=>rows.forEach(row=>window.__megulitChinese.artText(row)),items);
 const labels=await page.locator('.megulit-form-label').evaluateAll(els=>els.map(el=>{
  const box=el.getBoundingClientRect(),translation=el.querySelector('.megulit-form-translation'),cn=translation.getBoundingClientRect();
  const ruby=[...el.querySelectorAll('.megulit-form-reading')];
  return {cn:translation.textContent,scale:parseFloat(getComputedStyle(translation).fontSize)/box.height,
   centered:Math.abs((cn.left+cn.right-box.left-box.right)/2)<1,
   below:Math.abs(cn.top-box.bottom)<1,above:ruby.length>0&&ruby.every(n=>Math.abs(n.getBoundingClientRect().bottom-box.top)<1&&getComputedStyle(n).writingMode==='horizontal-tb'),
   pass:document.elementFromPoint(box.left+box.width/2,box.top+box.height/2)?.tagName==='BUTTON'};
 }));
 assert.deepEqual(labels.map(label=>label.cn),chinese);
 for(const label of labels){assert.ok(label.centered&&label.above&&label.below&&label.pass,label.cn);assert.ok(Math.abs(label.scale-.7)<.01,label.cn);}
});

test('a retail form preset only joins an explicitly enabled Mono text path',async t=>{
 const fs=require('node:fs'),path=require('node:path'),root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'utage-launch-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const exe=path.join(root,'SEIFUKU3.exe'),plugin=path.join(root,'runtime','unity-text','MeguLitUnityText.dll');
 fs.writeFileSync(exe,'fake executable');fs.mkdirSync(path.dirname(plugin),{recursive:true});fs.writeFileSync(plugin,'fixture');
 const U=require('../core/text-paths-unity.cjs'),launch=require('../core/text-paths-launch.cjs');
 const hash=require('node:crypto').createHash('sha256').update('fake executable').digest('hex');
 t.mock.method(U,'unityGame',()=>'mono');t.mock.method(U,'makeShadow',()=>({exe,shadow:root}));
 t.mock.method(Profiles,'findGame',()=>({game:{ext:{framework:'utage',utageForm:screen},match:{exeSha256:[hash]}}}));
 const run=async enabled=>{
  const prepared=await launch.prepare({root,exe,enabled,profile:{source:{formLabels:true}}});
  if(prepared)t.after(()=>prepared.session.stop());
  return prepared;
 };
 assert.equal(await run(false),null);
 assert.equal((await run(true)).session.form,screen);
});
