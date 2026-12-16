// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-05 (user: 主页这个双击抽卡为什么只会出现手牌里有的了 不是应该从游戏库抽吗) double-clicking the home cover draws from the whole library:
   games whose program was moved or deleted come up too (with their cover, and a click still opens their page), while games hidden in the
   library or hidden from the home showcase never do. Real double-clicks on the real home page in headless Edge. */
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs');
const {openHome,sleep}=require('./helpers/home-card-page.cjs');
const GREY=[[126,126,130],[132,132,136]];

test('double-click draws games from the whole library, deleted ones included, hidden ones never',async t=>{
 const names={};
 const page=await openHome(t,{covers:Array(7).fill(GREY),chips:2,async setup(service,games){
  for(const g of games)names[g.id]=g.title;
  const [, ,...rest]=games,deleted=rest.slice(0,3),[libraryHidden,showcaseHidden]=rest.slice(3);
  for(const g of deleted)fs.rmSync(g.executable);
  await service.call({action:'set_game_hidden',id:libraryHidden.id,hidden:true});
  await service.call({action:'save_preferences',values:{homeShowcase:{mode:'auto',order:[],pinned:[],hidden:[showcaseHidden.id]}}});
  Object.assign(names,{deleted:deleted.map(g=>g.title),hidden:[libraryHidden.title,showcaseHidden.title]});}});
 if(!page)return;const {evaluate}=page;
 const shown=()=>evaluate(`(()=>{const c=document.querySelector('.tv-cover');return {title:document.querySelector('.tv-h1')?.title||'',busy:!!c?.dataset.busy,
  art:document.querySelector('.tv-art')?.style.background||''};})()`);
 const hand=await evaluate(`[...document.querySelectorAll('.tv-chip')].map(b=>b.title)`);
 assert.equal(hand.length,2,'only the two games still on disk are in the hand: '+JSON.stringify(hand));
 const drawn=[];let last=(await shown()).title,deletedShown=null;
 for(let k=0;k<16;k++){
  const c=await page.cover();await page.glide(20,20,c.cx,c.cy,{steps:4});await sleep(150);await page.dblclick(c.cx,c.cy);
  const deadline=Date.now()+10_000;let now;
  do{await sleep(150);now=await shown();}while((now.title===last||now.busy)&&Date.now()<deadline);
  assert.notEqual(now.title,last,'a double-click draws another game');drawn.push(now.title);last=now.title;
  if(names.deleted.includes(now.title)){deletedShown=now;break;}
  await page.mouse('mouseMoved',20,20);await sleep(400);}
 for(const title of drawn)assert.ok(!names.hidden.includes(title),'a hidden game is never drawn: '+JSON.stringify(drawn));
 assert.ok(deletedShown,'a game outside the hand whose program is gone comes up: '+JSON.stringify({drawn,hand}));
 assert.ok(!hand.includes(deletedShown.title));
 assert.match(deletedShown.art,/url\("data:image\/png/,'the drawn game shows its own cover');
 /* a single click opens that game's page, which offers to pick its program again */
 const c=await page.cover();await page.click(c.cx,c.cy);
 const deadline=Date.now()+10_000;while(!await evaluate(`!!document.querySelector('.dtv-bg')&&!document.querySelector('.tv-home')`)){
  if(Date.now()>deadline)assert.fail('clicking the drawn game opens its page');await sleep(150);}
});

test('首页卡牌尊重库版本，新版定位对应游戏，即使先前只筛选了小说',async t=>{
 const ids={};
 const page=await openHome(t,{covers:[GREY,GREY],chips:2,async setup(service,games){for(const g of games)ids[g.title]=g.id;}});
 if(!page)return;
 const {evaluate}=page;
 async function until(expression){
  for(let n=0;n<80;n++){if(await evaluate(expression))return;await sleep(125);}
  assert.fail(expression);
 }
 await evaluate("import('./library-filters.js').then(m=>m.applyFilters({kind:['novel']}))");
 for(const edition of ['new','old']){
  await until("!!document.querySelector('.tv-h1')?.title && !document.querySelector('.tv-cover').dataset.busy");
  const id=ids[await evaluate("document.querySelector('.tv-h1').title")];
  assert.ok(id);
  await evaluate("localStorage.setItem('megulit-library-edition','"+edition+"');1");
  await sleep(550);
  const c=await page.cover();await page.click(c.cx,c.cy);
  if(edition==='new'){
   await until("!!document.querySelector('.lm-detail[data-type=game]')");
   assert.equal(await evaluate("document.querySelector('.lm-detail').dataset.id"),id);
   assert.equal(await evaluate("document.querySelector('.lm-list .lm-item.is-current')?.dataset.openGame||''"),id);
   await evaluate("window.__megulitTest.navigate('home');1");
  }else await until("!!document.querySelector('#main[data-route=game] .dtv-bg') && !document.querySelector('.lm-detail')");
 }
});
