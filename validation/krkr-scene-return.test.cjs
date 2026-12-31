// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 blind run of an uncalibrated KiriKiri game: the settings page changed the whole picture, the layer left with it, and back on
   the page neither the game's text nor MeguLit's was there until the next line. The scene probe's captures were paused as for a skip, so
   nobody looked for the page's return, although the engine had never cleared the line. */
const test=require('node:test'),assert=require('node:assert/strict');
const {GalNative}=require('../core/gal-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs'),{Immersion}=require('../core/immersion.cjs');
const {profileFor}=require('../core/profiles/index.cjs');
const profile=profileFor({engine:'kirikiri',exe:'Z:/no/game.exe'});
const placement=(id,gone)=>Object.assign(Object.create(OverlayPlacement.prototype),{profile,current:{id,engine:'krkr'},engineSeen:true,goneId:gone});

test('KiriKiri: the scene probe goes on looking for the page while the engine still has the line on it',()=>{
 const run=(id,gone,p=profile)=>{const sent=[],gal={hooks:{profile:p},placement:Object.assign(placement(id,gone),{profile:p}),send:m=>sent.push(m),artScan(){}};
  GalNative.prototype.visualEvent.call(gal,{type:'dialogScene',visible:false});return sent.filter(m=>m.type==='visualActivity').at(-1);};
 assert.equal(run('krkr:17',null).lineStands,true);
 assert.equal(run('krkr:17','krkr:17').lineStands,undefined,'cleared by the game: nothing to come back to');
 assert.equal(run('krkr:17',null,require('./helpers/kirikiri-seeded.cjs').seeded()).lineStands,undefined,'a calibrated game: not for a line without its text');
});

/* 2026-12-26 live (千恋＊万花（千恋万花）, calibrated): back from the settings page the text box stood empty until the next click. */
test('a calibrated KiriKiri game: back from the settings page the line is there again',()=>{
 const line='電車も走っておらず、公共機関といえば路線バスだけ。',sample='サンプルテキストです。ゲーム中のマスターボリュームを調整します。';
 const PageLine=require('../core/page-line.cjs');
 const rig=(texts,placed=line)=>{const sent=[],said=[];const hooks={profile:{engine:'kirikiri'},state:{},lastSource:'',now:()=>hooks.t,t:0,emitSource:(...a)=>{said.push(a[0]);hooks.lastSource=hooks.state.hookSource=a[0];}};
  const place=Object.assign(Object.create(OverlayPlacement.prototype),{profile:hooks.profile,current:{id:'krkr:33',engine:'krkr',text:placed},engineSeen:true,goneId:''});
  const gal=Object.assign(Object.create(GalNative.prototype),{hooks,placement:place,send:m=>sent.push(m),artScan(){}});
  for(const [at,text] of texts){hooks.t=at;PageLine.read(hooks,[text,'live','krkr']);hooks.lastSource=hooks.state.hookSource=text;}
  gal.visualEvent({type:'dialogScene',visible:false,page:false,box:false,inputAt:5000,reason:'scene changed 87%, box 83%'});
  return {gal,place,said,hooks,looks:()=>sent.filter(m=>m.type==='visualActivity').at(-1).lineStands===true,back:()=>gal.visualEvent({type:'dialogScene',visible:true,page:false,box:false,inputAt:9000,reason:'scene back'})};};
 const first=rig([[1000,line],[5500,sample]]);
 assert.equal(first.looks(),true,'the probe looks for the page');first.back();
 assert.deepEqual(first.said,[line],'the sample text had taken the place of the line: it is read again');
 const again=rig([[1000,line]]);
 assert.equal(again.looks(),true);again.back();assert.deepEqual(again.said,[],'the reader still has the line');
 const next=rig([[1000,line]]);next.place.current={id:'krkr:34',engine:'krkr',text:'次の行。'};next.back();assert.deepEqual(next.said,[]);
 const own=rig([[1000,line],[2000,'エンジンが置かなかった行。']]);
 assert.equal(own.looks(),false,'a line of the story the engine placed nowhere, read before the click: nothing is looked for');own.back();assert.deepEqual(own.said,[]);
});

test('a page that is not found again after the player came back gives the game its text back',()=>{
 const rig=(page=true)=>{let now=1000;const im=new Immersion(()=>{},()=>now);im.configure({immersion:true,dialogDetection:'hook'});im.enginePage=()=>page;
  im.source('　――戦いのときは近い。','krkr','hook');const step=ms=>{for(let i=0;i<ms;i+=100){now+=100;im.tick();}};step(2000);im.input();step(300);im.scene(false,'scene changed 93%, box 100%');step(100);return {im,step};};
 const a=rig();a.step(20000);assert.equal(a.im.awayByDialog(),true,'the settings page is up and nobody did anything: hidden as before');
 a.im.input();a.step(2000);assert.equal(a.im.awayByDialog(),true,'the probe is still looking');
 a.step(600);assert.equal(a.im.awayByDialog(),false,'not found: the original goes back');
 a.im.scene(true,'scene back');assert.equal(a.im.visible,true);
 a.im.scene(false,'scene changed');assert.equal(a.im.awayByDialog(),true,'the next page starts over');
 const b=rig();b.im.input();b.step(1200);b.im.scene(true,'scene back');assert.equal(b.im.visible,true,'found: MeguLit draws the line again');
 const c=rig(false);c.im.input();c.step(9000);assert.equal(c.im.awayByDialog(),true,'the engine cleared the line: nothing to give back');
});

/* 2026-12-26 live, one time in three: the sample text came 2 s before the probe had seen the page, and the page was taken for the picture of the line */
test('a text the engine did not put in its window does not become the picture the line is held against',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const rig=()=>{const sent=[],told=[];const place=Object.assign(Object.create(OverlayPlacement.prototype),{current:{id:'krkr:33',engine:'krkr',text:'前の行。'},engineSeen:true,goneId:''});
  const gal=Object.assign(Object.create(GalNative.prototype),{placement:place,visualFlags:{},hooks:{emit:m=>told.push(m)},send:m=>sent.push(m.type)});return {gal,place,sent,told};};
 const next={id:'krkr:34',engine:'krkr',text:'次の行。'};
 const page=rig();page.gal.sceneLineRead('サンプルテキストです。','前の行。');t.mock.timers.tick(1900);assert.deepEqual(page.sent,[]);
 page.gal.visualFlags.dialogScene=true;for(let i=0;i<30;i++)t.mock.timers.tick(100);assert.deepEqual(page.sent,[],'the page took the line away: the way back is still known');
 const first=rig();first.place.current=next;first.gal.sceneLineRead('次の行。','前の行。');assert.deepEqual(first.sent,['dialogSceneLine'],'placed before it was read: at once');
 const late=rig();late.gal.sceneLineRead('次の行。','前の行。');for(let i=0;i<16;i++)t.mock.timers.tick(100);late.place.current=next;t.mock.timers.tick(100);assert.deepEqual(late.sent,['dialogSceneLine'],'placed 1.6 s later');assert.deepEqual(late.told,[]);
 const gone=rig();gone.gal.sceneLineRead('次の行。','前の行。');gone.gal.visualFlags.dialogScene=true;gone.place.current=next;t.mock.timers.tick(100);assert.equal(gone.told[0]?.visible,true,'a real line brings the reader back');
 const other=rig();other.gal.sceneLineRead('別の描き方の行。','前の行。');for(let i=0;i<30;i++)t.mock.timers.tick(100);assert.deepEqual(other.sent,['dialogSceneLine'],'a line drawn another way');
 const none=rig();none.gal.sceneLineRead('次の行。','どこにもない行。');assert.deepEqual(none.sent,['dialogSceneLine'],'a game whose engine places nothing: as before');
});

/* 2026-12-26 live, the first settings page of every session (4 of 4): the page took longer to load than the probe looks after a click. Its sample text came,
   nobody had seen the scene go, and 3 s later the page became the picture of the line: back in the story the line's own picture counted as a new scene,
   and the text box stood empty until the next click */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const csc=path.join(process.env.SystemRoot||'','Microsoft.NET/Framework64/v4.0.30319/csc.exe');
test('the first settings page of a session loads slowly: back from it the line is still there',{skip:!fs.existsSync(csc)&&'requires the Windows .NET Framework compiler'},t=>{
 const work=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'scene-first-page-'));t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
 const exe=path.join(work,'replay.exe');
 execFileSync(csc,['/nologo','/target:exe','/platform:x64','/reference:System.Drawing.dll','/out:'+exe,...['../native/GameCapture.cs','../native/GameSceneProbe.cs','helpers/SceneFirstPageReplay.cs'].map(f=>path.join(__dirname,f))],{windowsHide:true});
 t.mock.timers.enable({apis:['setTimeout']});
 const told=(text,script)=>{const sent=[];const place=Object.assign(Object.create(OverlayPlacement.prototype),{current:{id:'krkr:33',engine:'krkr',text:'前の行。'},engineSeen:true,goneId:''});
  const hooks={originalText:script&&{},resolveSource:s=>({status:script.includes(s)?'exact':'none'}),emit(){}};
  const gal=Object.assign(Object.create(GalNative.prototype),{placement:place,visualFlags:{},hooks,send:m=>sent.push(m.type)});
  gal.sceneLineRead(text,'前の行。');for(let i=0;i<44;i++)t.mock.timers.tick(100);const first=sent[0];t.mock.timers.tick(100);return {first,sent};};
 const page=told('サンプルテキストです。',['前の行。','次の行。']);
 const run=how=>execFileSync(exe,[how],{windowsHide:true,encoding:'utf8',timeout:15000}).trim();
 assert.equal(run(page.first),'page:hidden click:True return:shown','the line leaves with the page and comes back with its own picture');
 assert.deepEqual(told('次の行。',['前の行。','次の行。']).sent,['dialogSceneLine'],'a line of the script drawn another way: as before');
 assert.deepEqual(told('次の行。',null).sent,['dialogSceneLine'],'no script to ask: as before');
 assert.deepEqual(told('次の行。',[]).sent,['dialogSceneLine'],'a script that was not found answers none to every line: as before');
 assert.deepEqual(page.sent,['dialogSceneLook','dialogSceneLine'],'the line\'s own picture is still up: a line drawn another way after all');
});
