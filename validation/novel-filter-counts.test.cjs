// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { listenWeb, startEdge } = require('./library-views-perf.cjs');
const { openReaderFixture, waitForReader } = require('./helpers/novel-reader-test.cjs');
const { labels } = require('../services/novel/classification.cjs');
const web = path.resolve(__dirname,'../web');
const edge = [process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));

test('搜索、点击分类和后台查完资料都使用当前书卡', {skip:!edge && 'Edge not installed', timeout:60000}, async t => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'novel-counts-'));
  const rows=[['猫の話','novel','satire'],['猫の朝','comic','drama'],['雪の朝','comic','drama']];
  const books=rows.map(([title,kind,genre],index)=>({id:'book-'+index,title,author:'作家',format:'epub',
    classification:{kind,sub:kind==='novel'?'literature':'seinen',genres:[genre],themes:[]}, classificationPending:index===1}));
  const fixture=`import {mountNovel} from '/novel-page.js';
    const books=${JSON.stringify(books)};window.done=false;
    window.openShelf=()=>mountNovel(document.querySelector('main'),{api:async action=>action==='novel_shelf'?
      {books:books.map(b=>({...b,classificationPending:!window.done&&b.classificationPending})),categoryLabels:${JSON.stringify(labels)}}
        :action==='novel_search_sources'?{sources:[{id:'local',group:'local'}]}:action==='novel_search_all'||action==='novel_downloads'?{items:[],tasks:[]}:{},
      invoke:async()=>{},esc:String,toast:()=>{},locale:'zh'});
    window.searchBooks=word=>{const s=document.querySelector('[data-nv-search]');s.value=word;s.dispatchEvent(new Event('input',{bubbles:true}));};`;
  const server=http.createServer((req,res)=>{
    if(req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end('<main id="main"></main><script type="module" src="/test.mjs"></script>');}
    if(req.url==='/test.mjs'){res.setHeader('Content-Type','text/javascript');return res.end(fixture);}
    const file=path.join(web,req.url.split('?')[0]);
    if(!file.startsWith(web+path.sep)||!fs.existsSync(file)){res.statusCode=404;return res.end();}
    res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
  let browser;
  t.after(async()=>{await browser?.stop();server.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});});
  await listenWeb(server);
  browser=await startEdge(path.join(root,'edge'));
  await openReaderFixture(browser,'http://127.0.0.1:'+server.address().port,'/test.mjs');
  await browser.evaluate('openShelf();true');
  const cards="document.querySelectorAll('[data-nv-book]').length";
  const drama="[data-nv-facet=genres][data-nv-key=drama]";
  const count=`document.querySelector('${drama} small')?.textContent`;
  await waitForReader(browser,`${cards}===3`);
  assert.equal(await browser.evaluate(count),'…');
  /* 后台查完资料：计数按书架上的书卡更新 */
  await browser.evaluate("window.done=true");
  await waitForReader(browser,`${count}==='2'`);
  await browser.evaluate(`document.querySelector('${drama}').click()`);
  await waitForReader(browser,`${cards}===2`);
  assert.deepEqual(await browser.evaluate("[...document.querySelectorAll('[data-nv-book]')].map(card=>card.dataset.nvBook)"),['book-1','book-2']);
  /* 书架搜索框有字时换成统一搜索（本地、联网、自建来源一起出，见 novel-unified-search-ui.test.cjs）：
     书架的分类筛选让位给搜索自己的筛选，清空后回到原来的筛选 */
  await browser.evaluate("searchBooks('猫')");
  await waitForReader(browser,"!document.querySelector('.nv-usearch').hidden && document.querySelector('.nv-body').hidden");
  assert.equal(await browser.evaluate("document.querySelectorAll('.nv-filter-toggle:not([hidden])').length"),1,'只剩搜索的筛选按钮');
  await browser.evaluate("searchBooks('')");
  await waitForReader(browser,`${cards}===2 && document.querySelector('.nv-usearch').hidden`);
  assert.equal(await browser.evaluate(`document.querySelector('${drama}').getAttribute('aria-pressed')`),'true','书架筛选保留');
});
