// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Reader } = require('../services/reader.cjs');
const Profiles = require('../core/profiles/index.cjs');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {spawnSync} = require('node:child_process');
const {compileRoslyn,findRoslynCompiler} = require('./helpers/roslyn-compile.cjs');

test('the existing art scan sends its named samples to the native reader; a blank frame matches none', {skip:!findRoslynCompiler()}, t => {
 const {GalNative} = require('../core/gal-native.cjs');
 const host = Object.create(GalNative.prototype);
 host.preferences = {ocrReadLines:true};
 host.state = {bound:true};
 host.hooks = {profile:Profiles.profileFor({exe:'HigurashiEp02.exe'}),artScanState:() => ({on:false,dialog:''})};
 let request;
 host.send = m => {request=m;};
 host.artScan(true);
 assert.equal(request.on,true);
 assert.equal(request.artPages.length,4);
 const dir = fs.mkdtempSync(path.join(os.tmpdir(),'megulit-page-art-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const data=path.join(dir,'pages.json'), runner=path.join(dir,'samples.exe');
 fs.writeFileSync(data,JSON.stringify(request.artPages));
 compileRoslyn(['/nologo','/langversion:5','/reference:System.Drawing.dll','/reference:System.Web.Extensions.dll',
  '/out:'+runner,path.join(__dirname,'../native/PageArtTemplate.cs'),path.join(__dirname,'helpers/page-art-samples.cs')]);
 const r=spawnSync(runner,[data],{encoding:'utf8',windowsHide:true});
 assert.ifError(r.error);
 assert.equal(r.status,0,r.stderr);
 assert.equal(r.stdout,'text/si_watanagasi_j.png');
});

test('the named picture supplies every row without OCR text, including the repeated verse and the chapter subtitle', async () => {
 const reader = Object.create(Reader.prototype), events = [];
 reader.runtime = {emit:(_, message) => events.push(message)};
 reader.gal = {profile:Profiles.profileFor({exe:'HigurashiEp02.exe'})};
 reader.targetLanguage = () => 'zh';
 const pictures = [
  ['text/si_watanagasi_j.png',6,'私なのだから。'],
  ['text/tyuui_j.png',3,'関係ありません。'],
  ['text/tyuui2_j.png',1,'初夏'],
  ['scenario_c_j.png',6,'非常に悪質です。']
 ];
 for (const [image,count,ending] of pictures) {
  const msg = {type:'artText',id:'seed-picture',source:'image',image,visible:true};
  await reader.artText(msg);
  const page = events.at(-1);
  assert.equal(page.rows?.length,count,image);
  assert.ok(page.text.endsWith(ending),image);
  assert.ok(page.rows.every(r => r.w>0 && r.h>0 && Object.keys(r.ruby).length), image);
  assert.equal(page.translation.split('\n').length,count,image);
  if (count===6 && image.startsWith('text/')) assert.equal(page.rows[0].text,page.rows[2].text);
  if (image==='scenario_c_j.png') assert.match(page.rows[1].text,/最多の可能性/);
  await reader.artText({...msg,visible:false});
  assert.equal(events.at(-1).visible,false);
 }
});

test('the four opening pictures show their preset Japanese readings and Chinese and clear on exit', async () => {
 const r = Object.create(Reader.prototype), events = [];
 r.runtime = {emit:(_, message) => events.push(message)};
 r.gal = {profile:Profiles.profileFor({exe:'HigurashiEp02.exe', steamAppId:'410890'})};
 r.targetLanguage = () => 'zh';
 r.localTranslation = () => '';
 r.chainTranslate = async () => ({text:''});
 r.baseOptions = () => ({});
 r.zeroLatencyEnabled = () => false;
 r.embedCached = () => {};
 const samples = [
  ['あなたの乾きを癒せない。','我无法解你的渴。','乾き','かわき'],
  ['この物語はフィクションです。','本故事纯属虚构。','物語','ものがたり'],
  ['昭和58年初夏','昭和五十八年初夏','初夏','しょか'],
  ['～最多可能性～','～ 最多的可能性 ～','可能性','かのうせい']
 ];
 for (const [text, zh, word, kana] of samples) {
  const row = {text,x:100,y:120,w:450,h:32};
  const m = {type:'artText',source:'ocr',id:2,visible:true,foreign:text.includes('最多')||text.includes('58'),rows:[row],text,sw:1280,sh:720};
  await r.artText(m);
  assert.equal(events.at(-1)?.translation, zh);
  assert.equal(events.at(-1).rows[0].ruby[word], kana);
  await r.artText({...m,visible:false,rows:[]});
  assert.equal(events.at(-1).visible, false);
 }
});

test('a chapter page gets one template scan when the dialogue disappears, and none while skipping', async t => {
 const {GalNative}=require('../core/gal-native.cjs');
 const host=Object.create(GalNative.prototype), sent=[];
 host.hooks={profile:Profiles.profileFor({exe:'HigurashiEp02.exe'}),artScanState:()=>({on:true,dialog:''})};
 host.state={bound:true};host.preferences={ocrReadLines:true};host.send=m=>sent.push(m);
 t.mock.timers.enable({apis:['setTimeout']});
 host.visualEvent({type:'dialogScene',visible:false});
 t.mock.timers.tick(800);
 assert.equal(sent.filter(m=>m.type==='artScan'&&m.artPages?.length===4&&m.namedOnly).length,1);
 host.visualEvent({type:'readerInput',skipHeld:true,complete:true});
 t.mock.timers.tick(800);
 assert.equal(sent.filter(m=>m.type==='artScan').length,1);
 const {HookNative}=require('../core/hook-native.cjs');
 const hook=new HookNative({},()=>{});hook.profile=host.hooks.profile;
 hook.ocrSchedule=()=>assert.fail('unmatched screen text entered the dialogue queue');
 hook.ocrLine({source:'ocr',id:1,visible:true,text:'0ア〒物匿)、ぐっ: 0 :りこれ'});
 assert.ok(!hook.ocr?.shown?.size);
});

test('patched chapter and opening scenes own the reader surface while the dialogue box is away', async () => {
 const {GalNative}=require('../core/gal-native.cjs');
 const gal=Object.create(GalNative.prototype), reader=Object.create(Reader.prototype);
 const surface=[], pages=[];
 gal.state={gameProcessId:42};
 gal.profile=Profiles.profileFor({exe:'HigurashiEp02.exe'});
 gal.hooks={profile:gal.profile};
 gal.send=m=>surface.push(m.visible);
 reader.gal=gal; reader.immersion={visible:false}; reader.targetLanguage=()=>'zh';
 reader.runtime={emit:(_,m)=>pages.push(m)};
 let delivery;
 gal.onEvent=m=>{delivery=reader.artText(m);};
 for(const [asset,visible,first] of [
  ['scenario/background',true,'綿流し編'],['black',false],['text/si_watanagasi',true,'あなたの乾きを癒せない。'],
  ['text/tyuui',true,'この物語はフィクションです。'],['text/tyuui2',true,'昭和58年　初夏'],['',false],
  ['scenario_c',true,'綿流し編']
 ]){
  gal.hookEvent({type:'hookArtScene',image:asset});
  await delivery;
  assert.equal(pages.at(-1).visible,visible,asset);
  assert.equal(surface.at(-1),visible,asset);
  if(visible)assert.equal(pages.at(-1).rows[0].text,first);
 }
 reader.clearGameVisuals();
 reader.syncDialogSurface();
 assert.equal(surface.at(-1),false);
});
