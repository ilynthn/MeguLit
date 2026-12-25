// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-26 CLANNAD（克兰娜德），第二次启动：译文整局是 18px 的灰字，几乎看不清。页面读设置的请求还没回来，游戏先绑定了；
   随后到的那份旧设置写着 interfaceMode:'normal'，页面就把游戏样式摘掉，之后再没有消息把它加回来。
   真实阅读页（无头 Edge）：bound 先到，旧设置后到，断言译文仍是游戏样式的字号和颜色，设置里的字号照样生效。 */
const test=require('node:test'),assert=require('node:assert/strict');
const {withReader,waitFor,hasEdge}=require('./helpers/altt-reader.cjs');
const {clean}=require('../core/game-style.js');

test('settings asked for before the game was bound arrive after it: the translation keeps the game style',
 {skip:!hasEdge&&'Edge not installed',timeout:180000},()=>withReader(async(cdp,load)=>{
  await load();
  const old={...clean({}),interfaceMode:'normal',textColor:'#ffe0a0',translationSize:30};
  await cdp.evaluate(`(()=>{
   const held=Promise.withResolvers();window.__galPreferences=held.promise;window.__answer=held.resolve;
   window.__megulitChinese.galStatus({bound:false,interfaceMode:'normal'});
   window.__megulitTranslateRequest(JSON.stringify({type:'loadGalPreferences'}));
   window.__hostEvent({type:'bound',bound:true,interfaceMode:'translation'});
   window.__hostEvent({type:'hookSource',hookActive:true,hookSource:'一面、白い世界…',hookSequence:1});
   const out=document.querySelector('.megulit-cn-output');out.textContent='一片雪白的世界…';out.dataset.state='ready';
  })()`);
  await cdp.evaluate(`window.__answer({replies:[{method:'restoreGalSettings',args:[${JSON.stringify(old)}]},{method:'galStatus',args:[{bound:false,interfaceMode:'normal'}]}]})`);
  await waitFor(cdp,`window.__megulitChinese.galPreferences().textColor==='#ffe0a0'`);
  const seen=await cdp.evaluate(`(()=>{const style=getComputedStyle(document.querySelector('.megulit-cn-output')),root=getComputedStyle(document.documentElement);
   return {mode:window.__megulitChinese.galPreferences().interfaceMode,color:style.color,size:parseFloat(style.fontSize),set:parseFloat(root.getPropertyValue('--megulit-gal-cn-size'))};})()`);
  assert.equal(seen.color,'rgb(255, 224, 160)','the colour of the settings that came late, not the grey of a page without a game');
  assert.ok(seen.set>18&&Math.abs(seen.size-seen.set)<.1,JSON.stringify(seen));
  assert.equal(seen.mode,'translation');
 }));
