// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Steam 成就在界面上：库卡片封面底边一条进度线（悬停说几分之几），详情页「进度」页签：解锁的在前、按时间从新到旧，未解锁的灰显，
   还锁着的隐藏成就不露名字和说明，点「显示」才出来；右栏有「进度 3 / 5」。
   真实的服务和 web/ 在无头 Edge 里运行：临时数据目录，Steam 目录是虚构夹具（validation/fixtures/steam-achievements），
   图标和其他联网的请求由测试代答。没装 Edge 时跳过。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startService,startWeb,startEdge}=require('./library-views-perf.cjs');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));
const STEAM=path.join(__dirname,'fixtures','steam-achievements');
const OFFLINE=/^(detail_banner|game_enrich|game_reviews|game_reception|synopsis_|remote_|online|relay|account|community|daily|update|seed_)/;

test('库卡片有成就进度线，详情页「进度」列出成就且隐藏成就不剧透',{skip:!hasEdge&&'Edge not installed',timeout:180000},async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-achievements-ui-')),root=path.join(temp,'root');
 fs.mkdirSync(path.join(root,'data','config'),{recursive:true});
 fs.writeFileSync(path.join(root,'data','config','library.json'),JSON.stringify({steamPath:STEAM}));
 {const store=require('../services/store.cjs'),db=store.openStore(root);
  db.prepare('INSERT INTO games(id,title,source,original) VALUES(?,?,?,?)').run('game-a','霧の館','steam',JSON.stringify({library:{appid:'480001',engine:'KiriKiri'}}));
  db.prepare('INSERT INTO games(id,title,original) VALUES(?,?,?)').run('game-b','春風のソナタ',JSON.stringify({library:{engine:'KiriKiri'}}));
  db.close();}
 const service=startService(root),real=service.call,asked=[];
 service.call=(request,ms)=>{const action=request?.action||'';
  if(action==='game_progress_icons'){asked.push(request.keys);return Promise.resolve({icons:{}});}
  if(action==='novel_shelf')return Promise.resolve({books:[],collections:[],totals:{},categoryLabels:{}});
  if(OFFLINE.test(action))return Promise.resolve({});
  return real(request,ms);};
 let server,edge;
 t.after(async()=>{await edge?.stop();server?.close();await service.stop().catch(()=>{});await sleep(300);try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:300});}catch{}});
 server=await startWeb(service);edge=await startEdge(path.join(temp,'edge'));
 await openAppPage(edge,'home',`http://127.0.0.1:${server.address().port}/#%7B%7D`);
 const until=async(js,what)=>{for(let i=0;i<120;i++){if(await edge.evaluate(js).catch(()=>false))return;await sleep(250);}assert.fail('没有等到：'+what);};
 const text=js=>edge.evaluate(js);
 await until('!!window.__megulitTest','页面就绪');
 await edge.evaluate("document.querySelectorAll('dialog').forEach(d=>{try{d.close()}catch{}});localStorage.removeItem('megulit-library-view');localStorage.removeItem('megulit-library-manage');window.__megulitTest.navigate('library');1");
 await until("document.querySelectorAll('#library-results .lm-grid .lm-card').length===2",'网格里两部游戏');
 const mark=await text(`(()=>{const m=document.querySelector('.lm-card[data-member-id="game-a"] .lm-cover .lm-progress');return m&&[m.getAttribute('title')||m.dataset.tooltip,m.firstElementChild.style.width]})()`);
 assert.deepEqual(mark,['Steam 成就 3 / 5','60%'],'封面底边的线按解锁比例，悬停说几分之几');
 assert.equal(await text(`!!document.querySelector('.lm-card[data-member-id="game-b"] .lm-progress')`),false,'不是 Steam 版就没有');

 await edge.evaluate(`document.querySelector('#library-results .lm-side [data-open-game="game-a"]').click();1`);
 await until(`!!document.querySelector('[data-detail-tab="progress"]')`,'详情页有「进度」页签');
 await until(`[...document.querySelectorAll('.work-meta .work-link')].some(b=>b.textContent==='进度3 / 5')`,'右栏写着进度 3 / 5');
 /* 详情页在资料到达时会重画一次：点到列表出现为止 */
 await until(`(()=>{if(document.querySelector('.gp-list'))return true;document.querySelector('[data-detail-tab="progress"]')?.click();return false})()`,'成就列表');
 assert.equal(await text(`document.querySelector('.gp-track .gp-count').textContent`),'3 / 5');
 assert.equal(await text(`document.querySelector('.gp-track .gp-track-name').textContent`),'Steam 成就');
 const rows=`JSON.stringify([...document.querySelectorAll('.gp-item')].map(li=>[li.querySelector('b').textContent,li.classList.contains('is-done')?'done':'locked',!!li.querySelector('time')]))`;
 await until(`${rows}.length>2`,'列表画好');
 assert.deepEqual(JSON.parse(await text(rows)),[['Collector','done',true],['夜行','done',true],['第一步','done',true],['舊信','locked',false]],'解锁的按时间从新到旧，未解锁的在后，已解锁的隐藏成就照常显示');
 const page=()=>text(`document.querySelector('.gp').textContent`);
 assert.ok(!/真结局|看到真结局/.test(await page()),'还锁着的隐藏成就不露名字和说明');
 assert.match(await page(),/还有 1 个隐藏成就/);
 await until(`(()=>{if(document.querySelector('.gp')?.textContent.includes('真结局'))return true;document.querySelector('[data-gp-reveal="1"]')?.click();return false})()`,'点「显示」后出现');
 assert.match(await page(),/看到真结局/);
 assert.ok(asked.length&&asked[0].includes('a'.repeat(40)+'.jpg')&&asked[0].includes('9'.repeat(40)+'.jpg'),'按解锁图标和灰图标要图');
});
