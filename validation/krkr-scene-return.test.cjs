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
 assert.equal(run('krkr:17',null,require('./helpers/kirikiri-seeded.cjs').seeded()).lineStands,undefined,'a calibrated game stays as it was');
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
