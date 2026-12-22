// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 五十音结算页「接下来」：错题再挑战和薄弱假名专项前面的假名串被截在 96px，十个错题只看得到「る へ つ …」，
   中英日都一样。假名串要整个看得到（在假名之间换行，不裁、不出省略号）；结算页的版心和其他五十音子页面一样居中。
   在真实的库页面里打开 学习 → 五十音 → 结算页（服务用临时数据目录，里面一局十题全错），1280×720、1920×1080、2560×1440 三种视口，中英日各量一次。 */
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startEdge,startService,startWeb}=require('./library-views-perf.cjs');

const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));
const MISSED=['る','へ','つ','わ','め','ま','て','そ','こ','り'];
const RUN={id:Date.now()-60000,G:'conv',D:'intro',script:'h',secs:40,best:0,ended:'答完',score:0,log:MISSED.map(k=>({k,show:k,ok:false,why:'选错',t:2}))};

for(const language of ['zh','en','ja'])test(`${language}: 五十音结算页「接下来」的假名串整个看得到，版心和练习页一样居中`,{skip:!hasEdge&&'Edge not installed',timeout:240000},async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-kana-next-'));process.env.MEGULIT_WORK=root;
 fs.mkdirSync(path.join(root,'data'),{recursive:true});
 fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify({language}));
 fs.writeFileSync(path.join(root,'data','kana-progress.json'),JSON.stringify({runs:[RUN],mastery:{},boxes:{},applied:[],lessons:{},prefs:{volume:0}}));
 const service=startService(root);let server,browser;
 t.after(async()=>{await browser?.stop();server?.close();await service.stop();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 server=await startWeb(service);browser=await startEdge(path.join(root,'edge'));
 await openAppPage(browser,'home',`http://127.0.0.1:${server.address().port}/`);
 for(const [width,height] of [[1280,720],[1920,1080],[2560,1440]]){
  await browser.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  const at=`${language} ${width}×${height}`;
  const out=await browser.evaluate(`(async()=>{document.querySelectorAll('dialog[open]').forEach(d=>d.close());await window.__megulitTest.navigate('learning','kana');
   const wait=async(f,what)=>{for(let i=0;i<300;i++){const v=f();if(v)return v;await new Promise(r=>setTimeout(r,50));}throw Error('没有等到：'+what);};
   const host=await wait(()=>document.querySelector('.kana-host')?.shadowRoot?.querySelector('.kn-view > div')&&document.querySelector('.kana-host'),'五十音');
   const s=host.shadowRoot;
   /* 模块里的链接在模块内部换页（和点结算页里的链接一样） */
   const open=async(url,ready)=>{const a=document.createElement('a');a.href=url;s.querySelector('.kana-root').append(a);a.click();a.remove();return wait(()=>s.querySelector(ready),url);};
   const margins=wrap=>{const h=host.getBoundingClientRect(),w=wrap.getBoundingClientRect();return [Math.round(w.left-h.left),Math.round(h.right-w.right)];};
   await open('results.html','.v-results .act .ks');await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   const next=[...s.querySelectorAll('.act a')].map(a=>{const k=a.querySelector('.ks'),kr=k.getBoundingClientRect(),ar=a.getBoundingClientRect();
    return {text:k.textContent,cut:k.scrollWidth>k.clientWidth+1||k.scrollHeight>k.clientHeight+1,ellipsis:getComputedStyle(k).textOverflow==='ellipsis',
     inside:kr.left>=ar.left-1&&kr.right<=ar.right+1&&kr.top>=ar.top-1&&kr.bottom<=ar.bottom+1};});
   const results=margins(s.querySelector('.v-results .wrap'));
   await open('games.html','.v-games .wrap');
   const games=margins(s.querySelector('.v-games .wrap'));
   return {next,results,games};})()`);
  assert.equal(out.next[0].text,MISSED.join(' '),at+': 错题再挑战列出全部十个错题');
  for(const row of out.next){
   assert.equal(row.cut,false,`${at}: 「${row.text}」整个看得到，没有被裁`);
   assert.equal(row.ellipsis,false,`${at}: 「${row.text}」没有省略号`);
   assert.equal(row.inside,true,`${at}: 「${row.text}」在那一行里`);
  }
  assert.ok(Math.abs(out.results[0]-out.results[1])<=1,`${at}: 结算页左右边距相等（${out.results}）`);
  assert.deepEqual(out.results,out.games,`${at}: 结算页的版心和练习页一样`);
 }
});
