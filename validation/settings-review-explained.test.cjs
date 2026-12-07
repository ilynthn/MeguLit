// SPDX-License-Identifier: GPL-3.0-or-later
/* 设置 → 复习 says what review is (2026-12-08, owner: 「看不懂这边设置到底是干啥的 我知道是 anki 但是我也不知道 这东西到底咋设置好有啥用」
   「过滤也不该放在复习这边的，该放进常规」). The real web/ UI in headless Edge:
   - the page explains both kinds of review in 学习 → 复习 (Anki 复习, 本地复习): what, how often, where it is recorded, and links
     to 学习 → 复习 and to Anki 制卡;
   - the 本地复习 sample there is drawn by the same template as the real 本地复习 card (same element tree), with the newest saved
     word and the real count;
   - the controls nothing reads (round sizes, examples per word, 仅复习有译文, 词汇排序) are gone from the page and the search;
   - 全年龄例句 and 卡背过滤 R18 are under 界面与常规 → 内容过滤, each with a line on what it changes, found by the search, and still
     saved to the same keys; they are no longer on the 复习 page;
   - each 学习目标 option has a line on what it changes. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge,startService,startWeb}=require('./library-views-perf.cjs');

const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));
const RETIRED=['word_review_count','sentence_review_count','word_sentence_count','only_review_translated','default_dictionary_sort'];

test('设置 → 复习 explains both kinds of review; the filters live under 界面与常规',{skip:!hasEdge,timeout:300000},async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-review-settings-'));process.env.MEGULIT_WORK=root;
 fs.mkdirSync(path.join(root,'data'),{recursive:true});fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify({language:'zh'}));
 {const db=require('../services/store.cjs').openStore(root);
  db.prepare('INSERT INTO vocabulary(id,spelling,reading,definitions,status,created_at,original) VALUES(?,?,?,?,?,?,?)').run(1,'漆黒','しっこく','漆黑，乌黑',0,Math.floor(Date.now()/1000),1);db.close();}
 const service=startService(root);let server,browser;
 t.after(async()=>{await browser?.stop();server?.close();await service.stop();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 server=await startWeb(service);browser=await startEdge(path.join(root,'edge'));
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('megulit-settings-section','general')"});
 await openAppPage(browser,'home',`http://127.0.0.1:${server.address().port}/`);
 const got=await browser.evaluate(`(async()=>{const deadline=Date.now()+120000,sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const wait=async(read,what)=>{let v;while(!(v=read())){if(Date.now()>deadline)throw Error('Timed out waiting for '+what);await sleep(50);}return v;};
  const quiet=()=>document.querySelectorAll('dialog:not(.profile-panel)').forEach(d=>{try{d.close();}catch{}d.remove();});
  const open=async id=>{quiet();(await wait(()=>document.querySelector('.settings-nav [data-section="'+id+'"]'),id+' button')).click();
   await wait(()=>document.querySelector('.settings-nav [data-section="'+id+'"].active')&&document.querySelector('.settings-content [data-page-head="'+id+'"]')&&document.querySelector('.settings-content form'),id);await sleep(500);quiet();};
  const tree=el=>el.tagName.toLowerCase()+[...el.classList].sort().map(c=>'.'+c).join('')+(el.children.length?'('+[...el.children].map(tree).join(',')+')':'');
  const search=async label=>{quiet();const s=document.querySelector('.settings-search');s.value=label;s.dispatchEvent(new Event('input'));await sleep(150);
   return [...document.querySelectorAll('.settings-search-results [data-result]')].filter(b=>b.querySelector('span')?.textContent===label);};
  const out={};
  await window.__megulitTest.navigate('settings');await wait(()=>document.querySelector('.settings-nav [data-section].active'),'settings');
  await open('study');const c=document.querySelector('.settings-content'),form=c.querySelector('form');
  out.lede=c.querySelector('.sc-page-lede').textContent;
  out.studyControls=[...RETIRED_KEYS,'safe_examples','safe_cg'].filter(k=>form.elements.namedItem(k)||c.querySelector('[data-search-key="'+k+'"]'));
  const stage=c.querySelector('.sc-stage.pv-review');
  out.modes=[...stage.querySelectorAll('.pv-mode')].map(m=>({mode:m.dataset.mode,title:m.querySelector('.pv-mode-head b').textContent,
   facts:[...m.querySelectorAll('.pv-facts>div')].map(d=>[d.querySelector('dt').textContent,d.querySelector('dd').textContent.length>8])}));
  out.links=[...stage.querySelectorAll('[data-open]')].map(b=>b.dataset.open);
  /* the sample is the newest saved word with the real count, not a made-up 3 / 128 */
  const note=await wait(()=>stage.querySelector('.pv-real-note[data-real="true"]'),'the saved word on the sample');out.sampleNote=note.textContent;
  const sample=stage.querySelector('.pv-real>.review-card');out.sampleTree=tree(sample);out.sampleInert=stage.querySelector('.pv-real').inert;
  out.sampleCard=[sample.querySelector('.muted').textContent,sample.querySelector('h2').textContent,sample.querySelector('.word-def').textContent];
  const goal=await wait(()=>c.querySelectorAll('.lg-effects>li').length===4&&c.querySelectorAll('.lg-effects>li'),'goal effects');
  out.goals=[...goal].map(li=>[li.dataset.goal,li.querySelector('span').textContent.length>12]);
  out.retiredSearch=(await Promise.all(['每轮单词复习数','每轮句子复习数','每个词条显示例句数','仅复习有译文的句子','词汇排序'].map(search))).map(h=>h.length);
  /* the filters: found by the search, shown on 界面与常规 under 内容过滤 */
  (await search('全年龄例句（不出现露骨台词）'))[0].click();
  const row=await wait(()=>{const r=document.querySelector('.settings-content [data-search-key="safe_examples"]');return r?.checkVisibility()&&r;},'safe_examples row');
  out.searchPage=document.querySelector('.settings-content [data-page-head]')?.dataset.pageHead;
  const panel=row.closest('.sc-moved');out.filterTitle=panel.querySelector('.panel-title').textContent;
  out.filterRows=[...panel.querySelectorAll('.settings-row')].map(r=>[r.dataset.searchKey,r.querySelector('.settings-label').textContent,r.querySelector('.settings-help').textContent.length>12]);
  out.afterGeneral=!!panel.previousElementSibling?.querySelector?.('[name=closeToTray]')||!!panel.parentElement.querySelector('[name=closeToTray]');
  panel.querySelector('[name=safe_cg]').click();
  /* 打开复习 opens 学习 → 复习; the real 本地复习 card, answer shown, has the sample's element tree */
  await open('study');document.querySelector('.settings-content .pv-review [data-open=review]').click();
  (await wait(()=>document.querySelector('[data-review-source="local"]'),'local review tab')).click();
  (await wait(()=>document.querySelector('#review-content .review-card #review-next'),'local review card')).click();
  const real=await wait(()=>document.querySelector('#review-content .review-card .word-reading')&&document.querySelector('#review-content .review-card'),'revealed card');
  out.realTree=tree(real);out.realWord=real.querySelector('h2').textContent;
  return out;})()`.replace('RETIRED_KEYS',JSON.stringify(RETIRED)));
 assert.ok(!got.lede.includes('过滤'),got.lede);
 assert.deepEqual(got.studyControls,[]);
 assert.deepEqual(got.modes,[
  {mode:'anki',title:'Anki 复习',facts:[['复习什么',true],['多久一次',true],['记录',true],['需要',true]]},
  {mode:'local',title:'本地复习',facts:[['复习什么',true],['多久一次',true],['记录',true]]}]);
 assert.deepEqual(got.links,['review','anki']);
 assert.equal(got.sampleInert,true);
 assert.equal(got.sampleNote,'你的单词本里最新的一个，共 1 个');
 assert.deepEqual(got.sampleCard,['1 / 1','漆黒','漆黑，乌黑']);
 assert.deepEqual(got.goals,[['jlpt',true],['eju',true],['fun',true],['talk',true]]);
 assert.deepEqual(got.retiredSearch,[0,0,0,0,0]);
 assert.equal(got.searchPage,'general');
 assert.equal(got.filterTitle,'内容过滤');
 assert.deepEqual(got.filterRows,[['safe_examples','全年龄例句（不出现露骨台词）',true],['safe_cg','卡背过滤 R18 图片',true]]);
 assert.equal(got.afterGeneral,true);
 assert.equal(got.realWord,'漆黒');
 assert.equal(got.sampleTree,got.realTree);
 let values;for(let i=0;i<100;i++){values=(await service.call({action:'settings_get',profile:''})).values.study;if(values.safe_cg===true)break;await new Promise(r=>setTimeout(r,100));}
 assert.equal(values.safe_cg,true);
});
