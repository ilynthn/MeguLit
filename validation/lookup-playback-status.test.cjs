// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startEdge,startWeb}=require('./library-views-perf.cjs');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));

test("点读发音结束、失败或被替换时释放状态，保留后续操作反馈",{skip:!hasEdge},async t=>{
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-view-'));
 const server=await startWeb();let browser;
 t.after(async()=>{try{await browser?.stop();}finally{server.close();fs.rmSync(profile,{recursive:true,force:true,maxRetries:10,retryDelay:100});}});
 browser=await startEdge(path.join(profile,'edge'));
 await browser.send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/i18n.js'});
 const result=await browser.evaluate(`(async()=>{
  document.body.replaceChildren();
  document.documentElement.lang='zh';
  window.__megulitChinese={};
  let player,cached=false,lateWord,defer=false,syntheses=0,hold;
  window.Audio=class {constructor(){player=this;} async play(){} pause(){this.onpause?.();}};
  window.__megulitTranslateRequest=raw=>{
   const m=JSON.parse(raw);if(m.type!=='v4')return;
   const value=m.action==='word'?{surface:'朝',reading:'あさ',pitch:[],pitchSource:'辞書'}:
    m.action==='speak'?{data:'AA==',cached}:{};
   if(defer&&m.action==='word'){lateWord=()=>window.__megulitChinese.v4Deliver(m.id,value,'');return;}
   if(defer&&m.action==='speak'){syntheses++;hold=()=>window.__megulitChinese.v4Deliver(m.id,value,'');return;}
   queueMicrotask(()=>window.__megulitChinese.v4Deliver(m.id,value,''));
  };
  document.body.innerHTML='<article class="megulit-selection-card"><header>词典</header><div class="megulit-word-heading"><strong>朝</strong></div><p>あさ　清晨</p><div class="megulit-card-meta"></div><footer></footer></article>';
  const card=document.querySelector('article');
  card.style.cssText='width:320px;padding:15px;background:#222126;color:#eee;font:16px sans-serif';
  await import('/reader/modules/v4.js');
  window.__megulitChinese.decorateWordActions(card,{text:'朝',start:0,end:1},{entries:[{id:1}]});
  const tick=()=>new Promise(r=>setTimeout(r,0));await tick();
  const label=card.querySelector('.megulit-v4-status'),speak=card.querySelector('.megulit-speak-button');
  async function play(){speak.click();await tick();return label.textContent;}
  const playing=await play();player.onended();const ended=label.textContent;
  cached=true;await play();player.onerror();const error=label.textContent;
  await play();player.pause();const paused=label.textContent;
  await play();label.textContent='已加入 Anki';player.onended();const afterOther=label.textContent;
  cached=false;await play();player.onended();
  defer=true;
  const next=document.createElement('article');
  next.className='megulit-selection-card';next.innerHTML='<header>词典</header><div class="megulit-word-heading"><strong>空</strong></div><div class="megulit-card-meta"></div><footer></footer>';
  document.body.append(next);
  window.__megulitChinese.decorateWordActions(next,{text:'空',start:0,end:1},{entries:[{id:2}]});
  const trigger=next.querySelector('.megulit-speak-button'),progress=next.querySelector('.megulit-v4-status');
  trigger.click();await tick();lateWord();await tick();
  const busy=trigger.disabled,waiting=progress.textContent;
  trigger.click();await tick();
  window.Audio=class { async play(){this.onpause?.();throw new DOMException('interrupted by pause','AbortError');} };
  hold();await tick();
  return {playing,ended,error,paused,afterOther,busy,waiting,syntheses,interrupted:progress.textContent};
 })()`);
 assert.equal(result.busy,true,'迟到的词典数据不能在合成中解锁朗读按钮');
 assert.match(result.waiting,/合成/);
 assert.equal(result.syntheses,1);
 assert.equal(result.interrupted,'');
 assert.match(result.playing,/播放/);
 assert.deepEqual([result.ended,result.error,result.paused,result.afterOther],['','','','已加入 Anki']);
});
