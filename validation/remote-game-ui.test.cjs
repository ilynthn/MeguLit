// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 外部网站 / NAS / 网盘（原「我的网盘 / NAS」）：游戏库工具栏和「添加游戏」都能打开；没有连接时是引导页，点类型直接进添加表单（选类型、填地址、测试、保存）；
   有连接时左边列连接和状态，右边面包屑能回上级，条目分文件夹 / 压缩包 / 程序并带大小和日期，下载队列能暂停、继续、取消，
   连接失败时说出原因和改法。第一个测试只加载模块（假数据，三种语言），第二个让真实服务和 web/ 在无头 Edge 里跑（临时数据目录）。 */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { startService,startWeb,startEdge } = require('./library-views-perf.cjs');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const edge = [process.env.MEGULIT_EDGE,...['ProgramFiles(x86)','ProgramFiles'].map(v => path.join(process.env[v] || '','Microsoft/Edge/Application/msedge.exe'))].some(p=>p && fs.existsSync(p));
const sleep = ms => new Promise(r => setTimeout(r, ms));

test('storage browser: empty guide leads to the add form, breadcrumbs go back up, rows download, the queue pauses and cancels, failures say why', { skip:!edge }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'remote-game-ui-'));
  let browser, web;
  t.after(async () => { await browser?.stop(); web?.close(); await fs.promises.rm(root,{ recursive:true,force:true,maxRetries:10,retryDelay:100 }); });
  web = await startWeb(); browser = await startEdge(path.join(root,'edge'));
  await browser.send('Page.navigate',{ url:'http://127.0.0.1:'+web.address().port+'/remote-games.js' });
  const records = await browser.evaluate(`(async () => {
    const { openRemoteGames,mountRemoteSettings } = await import('/remote-games.js');
    const out = [];
    const until = async (fn, what) => { for (let i=0;i<300;i++) { if (fn()) return; await new Promise(r=>setTimeout(r,10)); } throw Error('UI wait timed out: '+what); };
    const visible = el => !!el && !el.closest('[hidden]');
    for (const locale of ['zh','en','ja']) {
      document.body.replaceChildren();
      const operations = [], approvals = [], paths = [];
      let linked=false, job=null, destination='Games', signed=false, fail='';
      const api = async (action,req) => {
        operations.push(req.operation);
        switch (req.operation) {
          case 'groups': return { groups:['books','games'] };
          case 'list': return { libraries:linked ? [{ id:'drive', protocol:'webdav', name:'Fixture NAS' }] : [] };
          case 'test': case 'save':
            approvals.push(req.allowHttp);
            if (!req.allowHttp) throw Error('HOSTED_INSECURE');
            if (req.operation==='save') { linked=true; return { id:'drive', name:'Fixture NAS', protocol:'webdav' }; }
            return { connected:true };
          case 'http_origin': return { origin:'http://example.invalid' };
          case 'allow_http': signed=req.origin==='http://example.invalid'; return { allowed:signed };
          case 'browse':
            paths.push(req.path);
            if (fail) throw Error(fail);
            if (req.query==='Signed' && !signed) throw Error('HOSTED_INSECURE');
            if (req.query) return { items:[{ path:'/Games/Game.zip',name:req.query,dir:false,size:123,kind:'archive',modified:null }],cursor:null };
            if (req.path==='/') return { items:[{ path:'/Games',name:'Games',dir:true,size:null,kind:'folder',modified:Date.UTC(2026,10,3) }],cursor:null };
            return { items:[{ path:'/Games/Game.zip',name:'Game.zip',dir:false,size:3*1024**3,kind:'archive',modified:Date.UTC(2026,10,30) },
              { path:'/Games/setup.exe',name:'setup.exe',dir:false,size:4096,kind:'program',modified:null },
              { path:'/Games/readme.txt',name:'readme.txt',dir:false,size:10,kind:'file',modified:null }],cursor:null };
          case 'destination': destination=req.directory; return {};
          case 'state': return { jobs:job ? [job] : [],destination };
          case 'download': job={ id:'job',name:'Game.zip',status:'downloading',received:3,total:5 }; return job;
          case 'pause': job.status='paused'; return {};
          case 'resume': job.status='done'; job.directory='Games\\\\Game'; return {};
          case 'dismiss': job=null; return {};
        }
      };
      const ctx={ api,locale,invoke:async () => ['Chosen'] };
      const d=await openRemoteGames(ctx), r={ locale };
      await until(()=>d.dataset.mode==='empty','empty guide');
      const empty=d.querySelector('[data-pane=empty]');
      r.emptyGuide=visible(empty) && visible(d.querySelector('[data-start]')) && !visible(d.querySelector('.rg-side'));
      r.guideKinds=[...empty.querySelectorAll('[data-kind-start]')].map(b=>b.dataset.kindStart);
      d.querySelector('[data-kind-start=webdav]').click();
      await until(()=>visible(d.querySelector('[data-pane=add] form')),'add form');
      const form=d.querySelector('[data-pane=add] form'), f=form.elements;
      r.formType=f.protocol.value; r.checked=form.querySelector('[data-protocol][aria-checked=true]')?.dataset.protocol;
      r.example=form.querySelector('[data-example]').textContent; r.typeCards=[...form.querySelectorAll('.rc-types [data-protocol]')].map(b=>b.dataset.protocol);
      r.nativeSelects=d.querySelectorAll('select').length;
      form.querySelector('[data-protocol=smb]').click(); r.smbAuthHidden=!visible(form.querySelector('[data-auth-row]')); r.smbExample=form.querySelector('[data-example]').textContent;
      form.querySelector('[data-protocol=webdav]').click();
      f.address.value='http://example.invalid/'; form.querySelector('.rc-seg [data-value=basic]').click();
      f.username.value='reader'; f.secret.value='fixture';
      form.querySelector('[data-test]').click(); await until(()=>!form.querySelector('[data-consent]').hidden,'test consent');
      r.insecureShown=form.querySelector('.rc-result').dataset.state==='bad';
      form.querySelector('[data-consent]').click(); await until(()=>form.querySelector('.rc-result').dataset.state==='ok','test ok');
      f.address.value='http://another.invalid/'; f.address.dispatchEvent(new Event('input',{bubbles:true}));
      form.requestSubmit(); await until(()=>!form.querySelector('[data-consent]').hidden,'save consent');
      form.querySelector('[data-consent]').click();
      await until(()=>d.dataset.mode==='browse' && d.querySelector('.remote-entries li'),'browse after save');
      const source=d.querySelector('[data-source=drive]');
      r.source=[source?.getAttribute('aria-pressed'), source?.dataset.state, visible(d.querySelector('.rg-side'))];
      r.folderRow=[...d.querySelectorAll('.remote-entries li')].map(li=>[li.dataset.kind,!!li.querySelector('.rg-dl')]);
      [...d.querySelectorAll('.remote-entries .remote-folder')].find(b=>b.textContent==='Games').click();
      await until(()=>d.querySelectorAll('.remote-entries li').length===3,'folder listing');
      r.crumbs=[...d.querySelectorAll('[data-path] .rg-crumb')].map(n=>[n.textContent,n.tagName,n.hasAttribute('aria-current')]);
      r.kinds=[...d.querySelectorAll('.remote-entries li')].map(li=>[li.dataset.kind,!!li.querySelector('.rg-icon svg'),!!li.querySelector('.rg-dl')]);
      r.meta=d.querySelector('.remote-entries li small').textContent;
      r.folderOffer=visible(d.querySelector('[data-folder-offer]'));
      d.querySelector('[data-path] button.rg-crumb').click();
      await until(()=>paths.at(-1)==='/' && d.querySelectorAll('.remote-entries li').length===1,'crumb back to root');
      r.backToRoot=[...d.querySelectorAll('[data-path] .rg-crumb')].length;
      [...d.querySelectorAll('.remote-entries .remote-folder')].find(b=>b.textContent==='Games').click();
      await until(()=>d.querySelectorAll('.remote-entries li').length===3,'folder again');
      d.querySelector('.remote-entries li[data-kind=archive] .rg-dl').click(); await until(()=>!!d.querySelector('[data-jobs] progress'),'progress');
      r.first=d.querySelector('[data-jobs] progress').value; r.jobsVisible=visible(d.querySelector('[data-jobs]'));
      r.activeButtons=d.querySelectorAll('[data-jobs] button').length;
      d.querySelector('[data-jobs] button').click(); await until(()=>d.querySelector('.rg-job')?.dataset.status==='paused','paused');
      r.pausedButtons=d.querySelectorAll('[data-jobs] button').length;
      d.querySelector('[data-jobs] button').click(); await until(()=>d.querySelector('.rg-job')?.dataset.status==='done','done');
      r.doneNote=d.querySelector('[data-jobs-note]').textContent.includes('Game.zip');
      d.querySelector('[data-jobs] button').click(); await until(()=>!d.querySelector('.rg-job'),'removed');
      d.querySelector('[data-change]').click(); await until(()=>d.querySelector('[data-destination]').textContent==='Chosen','destination');
      const q=d.querySelector('input[type=search]'); q.value='Search result'; d.querySelector('form.rg-search').requestSubmit();
      await until(()=>d.querySelector('.remote-entries strong')?.textContent==='Search result','search');
      q.value='Signed'; d.querySelector('form.rg-search').requestSubmit(); await until(()=>d.querySelector('[data-notice] .rg-problem-actions button:nth-child(2)'),'browse consent');
      d.querySelector('[data-notice] .rg-problem-actions button:nth-child(2)').click(); await until(()=>d.querySelector('.remote-entries strong')?.textContent==='Signed','signed');
      fail='HOSTED_AUTH'; source.click();
      await until(()=>d.querySelector('[data-notice] .rg-problem'),'auth problem');
      r.problem=[d.querySelector('.rg-problem strong').textContent, d.querySelector('.rg-problem p').textContent.length>10, d.querySelector('[data-source=drive]').dataset.state];
      fail=''; d.querySelector('.rg-problem-actions button').click(); await until(()=>d.querySelector('.remote-entries li') && d.querySelector('[data-source=drive]').dataset.state==='ok','retry');
      d.querySelector('[data-close]').click(); await until(()=>!document.querySelector('.remote-games-dialog'),'closed');
      await mountRemoteSettings(document.body,ctx);
      /* 2026-12-07 the settings show one entry row per kind of connection; the first is 我的书库 */document.querySelector('.sc-nav-row').click(); await until(()=>document.querySelector('.remote-connections-dialog form'),'books form');
      r.bookProtocols=[...document.querySelectorAll('.remote-connections-dialog .rc-types [data-protocol]')].map(b=>b.dataset.protocol);
      document.querySelector('.remote-connections-dialog').close();
      await until(()=>!document.querySelector('.remote-connections-dialog'),'books closed');
      r.approvals=approvals; r.operations=operations;
      out.push(r);
    }
    return out;
  })()`);
  assert.equal(records.length,3);
  const auth = { zh:'账号或密码不对', en:'Wrong username or password', ja:'ユーザー名またはパスワードが違います' };
  for (const r of records) {
    assert.equal(r.emptyGuide,true,'no connection: the guide shows, without an empty side list');
    assert.deepEqual(r.guideKinds,['alist','webdav','smb','http-index']);
    assert.deepEqual([r.formType,r.checked],['webdav','webdav'],'a type card opens the form with that type');
    assert.equal(r.example,'http://192.168.1.10:5005'); assert.equal(r.smbExample,'\\\\NAS\\Games'); assert.equal(r.smbAuthHidden,true);
    assert.deepEqual(r.typeCards,['alist','webdav','smb','http-index']); assert.equal(r.nativeSelects,0,'no native drop-down');
    assert.equal(r.insecureShown,true);
    assert.deepEqual(r.approvals,[false,true,false,true]);
    assert.deepEqual(r.source,['true','ok',true],'the saved connection is listed, selected and marked connected');
    assert.deepEqual(r.crumbs,[['Fixture NAS','BUTTON',false],['Games','SPAN',true]]);
    // 2026-12-14 owner: shinnku's top folders (shinnku, galgame0) each had a 下载 button; a folder is opened, not downloaded
    assert.deepEqual(r.folderRow,[['folder',false]]);
    assert.deepEqual(r.kinds,[['archive',true,true],['program',true,true],['file',true,false]]);
    assert.match(r.meta,/3(\.00)? GiB · 2026[/.]11[/.]30|11\/30\/2026/);
    assert.equal(r.folderOffer,true,'a folder with an .exe offers to download the whole folder');
    assert.equal(r.backToRoot,1,'the root crumb goes back up');
    assert.equal(r.first,3); assert.equal(r.jobsVisible,true);
    assert.equal(r.activeButtons,2,'running: pause and cancel'); assert.equal(r.pausedButtons,2,'paused: resume and cancel');
    assert.equal(r.doneNote,true,'finishing says the game was added');
    assert.deepEqual(r.problem,[auth[r.locale],true,'bad'],'a failed connection names the cause and the fix');
    assert.deepEqual(r.bookProtocols,['opds','komga','lanraragi']);
    for (const op of ['save','test','browse','download','pause','resume','dismiss','destination','http_origin','allow_http']) assert(r.operations.includes(op), op);
  }
});

test('connection manager: inline view, remove asks in the row and shows errors, a removed connection falls back to the next one at its root, extraction offers only cancel', { skip:!edge }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'remote-game-fixes-'));
  let browser, web;
  t.after(async () => { await browser?.stop(); web?.close(); await fs.promises.rm(root,{ recursive:true,force:true,maxRetries:10,retryDelay:100 }); });
  web = await startWeb(); browser = await startEdge(path.join(root,'edge'));
  await browser.send('Page.navigate',{ url:'http://127.0.0.1:'+web.address().port+'/remote-games.js' });
  const r = await browser.evaluate(`(async () => {
    const { openRemoteGames } = await import('/remote-games.js');
    const { openConnections } = await import('/remote-connections.js');
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/remote-connections.css';
    await new Promise(done => { css.onload = css.onerror = done; document.head.append(css); });
    const until = async (fn, what) => { for (let i=0;i<300;i++) { if (fn()) return; await new Promise(r=>setTimeout(r,10)); } throw Error('UI wait timed out: '+what); };
    const out = {};
    /* 1. removing a connection fails before the form was ever used */
    {
      const api = async (action,req) => {
        if (req.operation==='list') return { libraries:[{ id:'drive', protocol:'webdav', name:'Fixture NAS' }] };
        if (req.operation==='remove') throw Error('HOSTED_NETWORK');
      };
      const dialog = await openConnections('games',null,{ api,locale:'zh' });
      await until(()=>dialog.querySelector('.rc-row [data-remove]'),'connection row');
      /* removing asks first, in the row itself; 保留 backs out without a call */
      dialog.querySelector('.rc-row [data-remove]').click();
      await until(()=>dialog.querySelector('.rc-row [data-confirm-remove]'),'remove asks');
      out.ask = [dialog.querySelector('.rc-row-ask strong').textContent, !!document.querySelector('dialog .remote-connections-dialog, dialog dialog')];
      dialog.querySelector('.rc-row-keep').click();
      out.kept = [!!dialog.querySelector('.rc-row-ask'), document.activeElement === dialog.querySelector('.rc-row [data-remove]')];
      dialog.querySelector('.rc-row [data-remove]').click();
      dialog.querySelector('.rc-row [data-confirm-remove]').click();
      const result = dialog.querySelector('.rc-result');
      await until(()=>result.querySelector('strong').textContent,'remove error');
      out.removeError = [getComputedStyle(result).display!=='none', result.dataset.state, result.querySelector('strong').textContent, result.querySelector('span').textContent.length>0];
      dialog.close();
    }
    /* 2. browse a subfolder of A, remove A through Manage connections, B takes over */
    {
      document.body.replaceChildren();
      let libraries = [{ id:'a', protocol:'webdav', name:'A' },{ id:'b', protocol:'webdav', name:'B' }];
      const browsed = [];
      const api = async (action,req) => {
        switch (req.operation) {
          case 'list': return { libraries };
          case 'remove': libraries = libraries.filter(l => l.id!==req.libraryId); return {};
          case 'state': return { jobs:[],destination:'Games' };
          case 'browse':
            browsed.push(req.libraryId+':'+req.path);
            if (req.path==='/') return { items:[{ path:'/Deep',name:'Deep',dir:true,size:null,kind:'folder',modified:null }],cursor:null };
            return { items:[{ path:'/Deep/Game.zip',name:'Game.zip',dir:false,size:1,kind:'archive',modified:null }],cursor:null };
        }
        return {};
      };
      const d = await openRemoteGames({ api,locale:'zh',invoke:async () => [] });
      await until(()=>d.querySelector('.remote-entries .remote-folder'),'root of A');
      d.querySelector('.remote-entries .remote-folder').click();
      await until(()=>browsed.at(-1)==='a:/Deep' && d.querySelector('.remote-entries li[data-kind=archive]'),'subfolder of A');
      /* 管理连接 is a view inside the same window, not a second dialog on top */
      d.querySelector('[data-manage]').click();
      await until(()=>d.dataset.mode==='manage' && d.querySelector('[data-pane=manage] .rc-row [data-remove]'),'manager');
      out.manage = [document.querySelectorAll('dialog').length, d.querySelector('[data-manage]').getAttribute('aria-pressed'), [...d.querySelectorAll('[data-pane=manage] .rc-row strong')].map(n=>n.textContent)];
      d.querySelector('[data-pane=manage] .rc-row [data-remove]').click();
      d.querySelector('[data-pane=manage] [data-confirm-remove]').click();
      await until(()=>[...d.querySelectorAll('[data-pane=manage] .rc-row strong')].map(n=>n.textContent).join()==='B','A removed from the list');
      d.querySelector('[data-manage-done]').click();
      await until(()=>browsed.some(b=>b.startsWith('b:')) && d.querySelector('.remote-entries li'),'fallback to B');
      out.fallback = [browsed.filter(b=>b.startsWith('b:')), d.querySelector('[data-source=b]')?.getAttribute('aria-pressed'), d.querySelectorAll('[data-path] .rg-crumb').length];
      d.querySelector('[data-close]').click();
    }
    /* 3. a job that is extracting */
    {
      document.body.replaceChildren();
      let job = { id:'job',name:'Game.zip',status:'extracting',received:5,total:5 };
      const ops = [];
      const api = async (action,req) => {
        ops.push(req.operation);
        switch (req.operation) {
          case 'list': return { libraries:[{ id:'drive', protocol:'webdav', name:'Fixture NAS' }] };
          case 'browse': return { items:[],cursor:null };
          case 'state': return { jobs:job ? [job] : [],destination:'Games' };
          case 'pause': job.status='paused'; return {};
          case 'dismiss': job=null; return {};
        }
        return {};
      };
      const d = await openRemoteGames({ api,locale:'zh',invoke:async () => [] });
      await until(()=>d.querySelector('.rg-job[data-status=extracting]'),'extracting row');
      out.extractingButtons = [...d.querySelectorAll('[data-jobs] button')].map(b=>b.textContent);
      [...d.querySelectorAll('[data-jobs] button')].find(b=>b.textContent==='取消').click();
      await until(()=>!d.querySelector('.rg-job'),'cancelled');
      out.cancelOps = ops.filter(o=>['pause','dismiss'].includes(o));
      d.querySelector('[data-close]').click();
    }
    return out;
  })()`);
  assert.deepEqual(r.ask,['移除「Fixture NAS」？',false],'remove asks inside the row, no second dialog');
  assert.deepEqual(r.kept,[false,true],'保留 backs out and returns the focus');
  assert.deepEqual(r.removeError,[true,'bad','连不上服务器',true],'a failed remove is shown with its cause and fix');
  assert.deepEqual(r.manage,[1,'true',['A','B']],'管理连接 is a view in the same window listing every connection');
  assert.deepEqual(r.fallback,[['b:/'],'true',1],'the remaining connection opens at its root, not the removed one\'s folder');
  assert.deepEqual(r.extractingButtons,['取消'],'extracting: no pause, only cancel');
  assert.deepEqual(r.cancelOps,['pause','dismiss'],'cancel stops extraction, then removes the job');
});

test('library toolbar and the add game dialog open the storage browser, which guides to adding a connection', { skip:!edge, timeout:240000 }, async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'remote-game-entry-')), root = path.join(temp,'root');
  fs.mkdirSync(root);
  const service = startService(root);
  let web, browser;
  t.after(async () => { await browser?.stop(); web?.close(); await service.stop().catch(() => {}); await sleep(300);
    try { fs.rmSync(temp,{ recursive:true,force:true,maxRetries:10,retryDelay:300 }); } catch {} });
  web = await startWeb(service); browser = await startEdge(path.join(temp,'edge'));
  await openAppPage(browser,'home',`http://127.0.0.1:${web.address().port}/#%7B%7D`);
  const until = async (js, what) => { for (let i = 0; i < 120; i++) { if (await browser.evaluate(js).catch(() => false)) return; await sleep(250); } assert.fail('没有等到：' + what); };
  await until('!!window.__megulitTest','page ready');
  await browser.evaluate("document.querySelectorAll('dialog').forEach(d=>{try{d.close()}catch{}d.remove()});window.__megulitTest.navigate('library');1");
  await until("!!document.querySelector('.field-search #remote-storage')",'toolbar entry');
  assert.equal(await browser.evaluate("document.querySelector('#remote-storage').getAttribute('aria-label')"),'外部网站 / NAS / 网盘');
  assert.match(await browser.evaluate("document.querySelector('#remote-storage').title"),/NAS/);
  await browser.evaluate("document.querySelector('#remote-storage').click();1");
  await until("document.querySelector('.remote-games-dialog')?.open && document.querySelector('.remote-games-dialog').dataset.mode==='empty'",'browser opens on the guide');
  await browser.evaluate("document.querySelector('.remote-games-dialog [data-start]').click();1");
  await until("!!document.querySelector('.remote-games-dialog [data-pane=add]:not([hidden]) form [name=address]')",'add form');
  /* 表单变长（错误提示、认证字段）时，取消 / 测试 / 添加三个按钮仍在可见区域内，不被底部「下载到」栏压住；提交按钮是毛玻璃样式 */
  const actions = JSON.parse(await browser.evaluate(`(() => {
    const d = document.querySelector('.remote-games-dialog'), pane = d.querySelector('[data-pane=add]'), bar = pane.querySelector('.rc-actions');
    bar.before(Object.assign(document.createElement('div'), { style:'height:900px' }));
    pane.scrollTop = 0;
    const view = pane.getBoundingClientRect(), foot = d.querySelector('.rg-foot').getBoundingClientRect();
    const buttons = [...bar.querySelectorAll('button')].map(b => b.getBoundingClientRect());
    return JSON.stringify({ visible: buttons.every(r => r.top >= view.top && r.bottom <= Math.min(view.bottom, foot.top) + 0.5),
      glass: bar.querySelector('[type=submit]').classList.contains('rg-cta') });
  })()`));
  assert.deepEqual(actions, { visible:true, glass:true }, 'long add form keeps its action buttons visible above the footer');
  await browser.evaluate("document.querySelector('.remote-games-dialog [data-close]').click();1");
  await until("!document.querySelector('.remote-games-dialog')",'closed');
  await browser.evaluate("document.querySelector('#add-game').click();1");
  await until("!!document.querySelector('dialog.game-dialog #remote-game-storage')",'add game card');
  assert.match(await browser.evaluate("document.querySelector('#remote-game-storage').textContent"),/WebDAV/);
  await browser.evaluate("document.querySelector('#remote-game-storage').click();1");
  await until("document.querySelector('.remote-games-dialog')?.open && !document.querySelector('dialog.game-dialog[open]')",'add game card opens the browser');
});

/* 2026-12-12 (user screenshot, 1100 x 788): before the connection list came back every pane showed at once, so the empty guide,
   a stray 添加连接 heading and the 搜索当前目录及子目录 box stood together, half of it under the footer, the pane did not scroll and
   下载到 was blank. The real page and service, with list and state held back until the test lets them go. */
test('storage browser: while loading only a loading line shows, the empty guide then scrolls above the footer, 下载到 is never blank', { skip:!edge, timeout:240000 }, async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'remote-game-pending-')), root = path.join(temp,'root');
  fs.mkdirSync(root);
  const service = startService(root), held = [];
  let hold = false;
  const gated = { warm:service.warm, call:(request, ms) => hold && request.action === 'remote_game_library' && ['list','state'].includes(request.operation)
    ? new Promise((resolve, reject) => held.push(() => service.call(request, ms).then(resolve, reject))) : service.call(request, ms) };
  let web, browser;
  t.after(async () => { await browser?.stop(); web?.close(); await service.stop().catch(() => {}); await sleep(300);
    try { fs.rmSync(temp,{ recursive:true,force:true,maxRetries:10,retryDelay:300 }); } catch {} });
  web = await startWeb(gated); browser = await startEdge(path.join(temp,'edge'));
  await browser.send('Emulation.setDeviceMetricsOverride',{ width:1100,height:788,deviceScaleFactor:1,mobile:false });
  await openAppPage(browser,'home',`http://127.0.0.1:${web.address().port}/#%7B%7D`);
  const until = async (js, what) => { for (let i = 0; i < 120; i++) { if (await browser.evaluate(js).catch(() => false)) return; await sleep(250); } assert.fail('没有等到：' + what); };
  await until('!!window.__megulitTest','page ready');
  await browser.evaluate("document.querySelectorAll('dialog').forEach(d=>{try{d.close()}catch{}d.remove()});window.__megulitTest.navigate('library');1");
  await until("!!document.querySelector('#remote-storage')",'toolbar entry');
  hold = true;
  await browser.evaluate("document.querySelector('#remote-storage').click();1");
  await until("document.querySelector('.remote-games-dialog')?.open",'dialog open');
  await sleep(800);
  const shown = () => browser.evaluate(`JSON.stringify((() => { const d = document.querySelector('.remote-games-dialog'), seen = el => !!el && el.getClientRects().length > 0;
    return { panes:[...d.querySelectorAll('[data-pane]')].filter(seen).map(p => p.dataset.pane), search:seen(d.querySelector('.rg-search')),
      side:seen(d.querySelector('.rg-side')), destination:d.querySelector('[data-destination]').textContent.trim() }; })())`).then(JSON.parse);
  const pending = await shown();
  assert.deepEqual(pending,{ panes:['loading'],search:false,side:false,destination:'正在读取…' },'waiting for the list: one loading line, no guide, no add heading, no search box');
  hold = false; for (const go of held.splice(0)) go();
  await until("document.querySelector('.remote-games-dialog').dataset.mode==='empty'",'empty guide');
  /* the connection list and the download state are two answers: 下载到 fills in when the second one lands */
  await until("document.querySelector('[data-destination]').textContent.trim()!=='正在读取…'",'download folder');
  const empty = await shown();
  assert.deepEqual(empty.panes,['empty']); assert.equal(empty.search,false,'no connection: no search box');
  assert.match(empty.destination,/[\\/]games$/,'下载到 shows the default download folder');
  const geometry = JSON.parse(await browser.evaluate(`(async () => {
    const d = document.querySelector('.remote-games-dialog'), pane = d.querySelector('[data-pane=empty]'), foot = d.querySelector('.rg-foot').getBoundingClientRect();
    pane.scrollTop = 0; const box = pane.getBoundingClientRect();
    const before = pane.scrollTop;
    pane.dispatchEvent(new WheelEvent('wheel',{ deltaY:400,bubbles:true,cancelable:true }));
    pane.scrollBy(0, 400); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const scrolled = pane.scrollTop > before;
    pane.scrollTop = pane.scrollHeight; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const last = d.querySelector('[data-pane=empty] [data-start]').getBoundingClientRect();
    return JSON.stringify({ overflow:pane.scrollHeight > pane.clientHeight, scrolled, paneAboveFoot:box.bottom <= foot.top + 0.5,
      lastInside:last.bottom <= Math.min(box.bottom, foot.top) + 0.5 && last.top >= box.top - 0.5, overflowY:getComputedStyle(pane).overflowY });
  })()`));
  assert.equal(geometry.paneAboveFoot,true,'the pane ends where the footer starts');
  assert.equal(geometry.lastInside,true,'scrolled to the end, 添加连接 is fully visible above the footer');
  assert.equal(geometry.overflowY,'auto');
  if (geometry.overflow) assert.equal(geometry.scrolled,true,'at 788 px the guide is taller than the pane and scrolls');
});
