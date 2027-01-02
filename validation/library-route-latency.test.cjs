// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
const {hasEdge, waitFor} = require('./helpers/altt-reader.cjs');
const {startWeb, startEdge, startService} = require('./library-views-perf.cjs');
const {startupNoticeVersion} = require('../tools/bench/release.cjs');

test('库的书架和收藏夹先后返回，仍只打开一次选中的游戏，不打断详情', {skip:!hasEdge && !process.env.CI}, async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'library-route-'));
  const db = require('../services/store.cjs').openStore(dir);
  try {
    for (const id of ['game-a','game-b']) db.prepare('INSERT INTO games(id,title,original) VALUES(?,?,?)').run(id,id,1);
  } finally { db.close(); }
  const shelf = Promise.withResolvers(), folders = Promise.withResolvers();
  const calls = [], waiting = new Set(), failed = [], service = startService(dir);
  let server, edge;
  t.after(async () => {
    shelf.resolve({books:[]});
    folders.resolve({collections:[],imports:['manage-dynamic']});
    await edge?.stop();
    server?.close();
    await service.stop();
    await fs.promises.rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:150});
  });
  server = await startWeb({call:async request => {
    const {action,id} = request;
    if (action === 'library_collections') return folders.promise;
    if (action === 'novel_shelf') return shelf.promise;
    if (action === 'game_detail') calls.push(id);
    if (action === 'library_scan') throw Error('NO_STARTUP_SCAN');
    if (/^(seed_|game_enrich|game_developer|game_reviews|review_|reviews_|detail_banner|first_player|cn_version_guide|jp_fetch|text_source|remote_|launch|anki_|relay|account|profile_|community|online)/.test(action)) return null;
    /* what the service was still working on, for the message of a wait that ran out */
    const entry = {action,id,at:Date.now()};
    waiting.add(entry);
    try { return await service.call(request); } catch (error) { failed.push([action,id,String(error?.message || error)]); throw error; } finally { waiting.delete(entry); }
  }});
  edge = await startEdge(path.join(dir,'edge'));
  const version = startupNoticeVersion(fs.readFileSync(path.join(__dirname,'../web/about.js'),'utf8'));
  await edge.send('Page.addScriptToEvaluateOnNewDocument',{source:`
    localStorage.setItem('megulit.startupNoticeOff',${JSON.stringify(version)});
    localStorage.setItem('megulit-library-view','manage');
  `});
  await openAppPage(edge,'home','http://127.0.0.1:'+server.address().port+'/');
  const until = async expr => {
    try { return await waitFor(edge,expr,process.env.CI ? 90000 : 15000); } catch (error) {
      const page = await edge.evaluate(`JSON.stringify({route:document.querySelector('#main')?.dataset.route,hidden:document.hidden,focus:document.hasFocus(),detail:[...document.querySelectorAll('.lm-detail')].map(x=>[x.dataset.id,x.innerHTML.slice(0,600)]),current:[...document.querySelectorAll('.lm-item.is-current')].map(x=>x.dataset.openGame),dialogs:[...document.querySelectorAll('dialog[open]')].map(x=>x.className)})`).catch(e => String(e));
      error.message += '\n' + JSON.stringify({calls,waiting:[...waiting].map(x => [x.action,x.id,Date.now() - x.at]),failed:failed.slice(-8)}) + '\n' + page;
      throw error;
    }
  };
  await edge.evaluate(`(() => {
    const send = window.__MEGULIT_TEST_TRANSPORT__;
    window.startedOn = [];
    window.__MEGULIT_TEST_TRANSPORT__ = (command,args) => {
      /* 首页自己也读一次本地书架（peek），这里只看库页的两次 */
      if (['library_collections','novel_shelf'].includes(args?.request?.action) && !args.request.peek)
        startedOn.push(document.querySelector('#main').dataset.route);
      return send(command,args);
    };
    document.querySelector('button[data-route=library]').click();
  })()`);
  const open = async id => {
    const button = '.lm-side [data-open-game='+id+']';
    await until("!!document.querySelector('"+button+"')");
    await edge.evaluate("document.querySelector('"+button+"').click()");
    await until("!!document.querySelector('.lm-detail[data-id="+id+"] .dh-title')");
  };
  await open('game-a');
  await edge.evaluate('window.firstPane=document.querySelector(".lm-detail"); void 0');
  shelf.resolve({books:[{id:'late-book',title:'遅れて届く本',format:'epub',classification:{kind:'novel'}}], collections:[], categoryLabels:{}});
  await until("!!document.querySelector('.lm-side [data-open-book=late-book]')");
  folders.resolve({collections:[{id:'later',name:'追加',items:[]}],imports:['manage-dynamic']});
  await until("!!document.querySelector('.lm-side [data-folder=later]')");
  await until("!!document.querySelector('.lm-detail[data-id=game-a] .dh-title')");
  assert.deepEqual(calls,['game-a']);
  assert.equal(await edge.evaluate("firstPane===document.querySelector('.lm-detail')"),true);
  assert.deepEqual(await edge.evaluate('startedOn'),['home','home']);
  await open('game-b');
  assert.deepEqual(calls,['game-a','game-b']);
  assert.equal(await edge.evaluate("firstPane.isConnected"),false);
});
