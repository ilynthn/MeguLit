// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startEdge,startWeb}=require('./library-views-perf.cjs');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));

test('kana index familiarity card shows counterpart script without duplicate reading and keeps row highlight and stage progress on level change',{skip:!hasEdge},async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-kana-index-'));
 let server,browser;
 t.after(async()=>{
  await browser?.stop();
  server?.close();
  await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});
 });
 server=await startWeb();
 browser=await startEdge(path.join(root,'edge'));
 const origin='http://127.0.0.1:'+server.address().port;
 await browser.send('Page.navigate',{url:origin+'/index.html'});

 const out=await browser.evaluate(`(async()=>{
  const [{view},D]=await Promise.all([import('/kana/views/index.js'),import('/kana/data.js')]);
  const state={m:{},b:{},r:[],a:[],l:{h0:Date.now()},p:{}};
  const store={
   KEY:{m:'m',b:'b',r:'r',a:'a',l:'l',p:'p'},DAY:864e5,
   get:(k,f)=>state[k]===undefined?f:JSON.parse(JSON.stringify(state[k])),
   put:(k,v)=>{state[k]=JSON.parse(JSON.stringify(v));}
  };
  const ctx={
   base:'/kana/',params:{},data:D,store,
   speech:{say(){},prefetch(){},stop(){}},
   go(){},onKey(){},onLeave(){},
   voicePicker:()=>document.createElement('div')
  };
  const el=document.createElement('div');
  document.body.append(el);
  const style=document.createElement('link');style.rel='stylesheet';style.href='/kana/kana.css';
  await new Promise((resolve,reject)=>{style.onload=resolve;style.onerror=reject;document.head.append(style);});
  view(el,ctx);

  /* 1. Hiragana kanji word still shows counterpart katakana and reading; pure-kana word omits duplicate reading */
  el.querySelector('[data-mk="あ"]').click();
  const hiraSmall=el.querySelector('.mk-head small').textContent;
  el.querySelector('[data-set="1"]').click();
  el.querySelector('[data-mk="ず"]').click();
  const pureKanaSmall=el.querySelector('.mk-head small').textContent;

  /* 2. Katakana cell shows hiragana counterpart and non-duplicated katakana example (2026-11-28: 平/片 is a switch, 清音 a tab) */
  el.querySelector('[data-script="k"]').click();
  el.querySelector('[data-set="0"]').click();
  const stageBefore=el.querySelector('.mg-prog .mg-num').textContent;
  const subBefore=el.querySelector('.mg-sub').textContent;
  const cellA=el.querySelector('[data-mk="ア"]');
  cellA.click();
  const kataSmall=el.querySelector('.mk-head small').textContent;

  /* 3. Clicking mastery level keeps .row highlight, updates aria-label, and refreshes stage progress */
  el.querySelector('[data-mk-lv="2"]').click();
  const cellAfter=el.querySelector('[data-mk="ア"]');
  const hasRowAfter=cellAfter.classList.contains('row');
  const hasSelAfter=cellAfter.classList.contains('sel');
  const hasM2After=cellAfter.classList.contains('m2');
  const ariaAfter=cellAfter.getAttribute('aria-label');
  const stageAfter=el.querySelector('.mg-prog .mg-num').textContent;
  const subAfter=el.querySelector('.mg-sub').textContent;
  const stageBigAfter=el.querySelector('.mg-stage-kana b').textContent;
  el.querySelector('[data-mk="ヲ"]').click();
  const kataWoSmall=el.querySelector('.mk-head small').textContent;

  const placeholder=getComputedStyle(el.querySelector('.kn-rest')).display;
  const progress=()=>Array.from(el.querySelectorAll('.kn-prog'),p=>[p.querySelector('b').textContent,p.getAttribute('aria-valuenow'),p.getAttribute('aria-label'),p.querySelector('i').style.getPropertyValue('--p')]);
  const bars=progress();
  el.querySelector('[data-mk="ア"]').click();
  el.querySelector('[data-mk-lv="1"]').click();
  const reverted=progress();
  el.remove();
  const host=document.createElement('div'),shadow=host.attachShadow({mode:'open'});
  document.body.append(host);
  const css=style.cloneNode();
  await new Promise((resolve,reject)=>{css.onload=resolve;css.onerror=reject;shadow.append(css);});
  shadow.append(el);
  const chart=await import('/kana/views/gojuon.js');
  chart.view(el,{...ctx,volumeHTML:()=>''});
  const look=q=>getComputedStyle(el.querySelector(q));
  const chartStyle={panel:look('.detail').backgroundColor,round:look('.cell.sel').borderRadius,sound:look('.sound').borderRadius};
  host.style.setProperty('--mgc-ink','rgb(17, 28, 39)');
  chartStyle.ink=look('.detail').color;
  host.remove();style.remove();
  return {
   chartStyle,placeholder,bars,reverted,hiraSmall,pureKanaSmall,kataSmall,kataWoSmall,
   stageBefore,stageAfter,subBefore,subAfter,stageBigAfter,
   hasRowAfter,hasSelAfter,hasM2After,ariaAfter
  };
 })()`);

 assert.deepEqual([out.placeholder,out.bars.map(b=>b[0]),out.bars[1][1],out.bars[1][3]],['none',['0','1'],'1','2.2%']);
 assert.match(out.bars[1][2],/1 \/ 46/);
 assert.deepEqual(out.reverted[1].slice(0,2),['0','0']);
 assert.match(out.reverted[1][2],/0 \/ 46/);
 assert.notEqual(out.chartStyle.panel,'rgb(0, 0, 0)');
 assert.equal(out.chartStyle.round,'12px');
 assert.equal(out.chartStyle.sound,'50%');
 assert.equal(out.chartStyle.ink,'rgb(17, 28, 39)');
 assert.equal(out.hiraSmall,'ア · 雨（あめ）');
 assert.equal(out.pureKanaSmall,'ズ · ずっと');
 assert.equal(out.kataSmall,'あ · アイス');
 assert.equal(out.kataWoSmall,'を');
 assert.equal(out.hasRowAfter,true,'setting mastery must preserve current-lesson .row class');
 assert.equal(out.hasSelAfter,true,'setting mastery must preserve .sel class');
 assert.equal(out.hasM2After,true,'setting mastery must update mastery class');
 assert.equal(out.ariaAfter,'ア a 熟悉');
 assert.equal(out.stageBefore,'00/46');
 assert.equal(out.stageAfter,'01/46','stage progress counter must refresh after setting mastery');
 assert.match(out.subBefore,/还有 5 个假名不熟/);
 assert.match(out.subAfter,/还有 4 个假名不熟/);
 assert.equal(out.stageBigAfter,'イ','stage preview kana should advance to next unfamiliar kana');
});
