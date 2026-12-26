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
