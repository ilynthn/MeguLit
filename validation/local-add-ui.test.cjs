// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 「添加」窗口加本机的东西：真实的服务和 web/ 在无头 Edge 里跑，文件是临时目录里的假文件，选文件的系统窗口由测试代答。
   查片名要联网，由测试代答；不启动任何程序。 */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const { startService, startWeb, startEdge } = require('./library-views-perf.cjs');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hasEdge = [process.env.MEGULIT_EDGE, ...['ProgramFiles(x86)', 'ProgramFiles'].map(v => path.join(process.env[v] || '', 'Microsoft/Edge/Application/msedge.exe'))].some(p => p && fs.existsSync(p));

test('「添加」：点开就是窗口；选文件、选文件夹、粘路径、拖进来都直接进库；旧菜单的每件事都在', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-add-ui-')), root = path.join(temp, 'root'), at = name => path.join(temp, ...name.split('/'));
  const put = (name, data) => { fs.mkdirSync(path.dirname(at(name)), { recursive: true }); fs.writeFileSync(at(name), typeof data === 'number' ? Buffer.alloc(data, 1) : data); return at(name); };
  fs.mkdirSync(root);
  const text = '国境の長いトンネルを抜けると雪国であった。\n'.repeat(30), png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const exe = put('単品 作品/start.exe', 300000), bat = put('批处理/开始.bat', '@echo off\r\nstart "" "%~dp0game.exe"\r\n'); put('批处理/game.exe', 300000);
  const novel = put('混在/雪国.txt', text), movie = put('混在/ある日 第1話.mkv', Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  put('混在/漫画の巻/001.png', png); put('混在/漫画の巻/002.png', png);
  for (const name of ['甲', '乙', '丙']) put(`たくさん/${name}/${name}.exe`, 300000 + name.codePointAt(0));
  put('二つ/alpha.exe', 300000); put('二つ/beta.exe', 300010);
  const service = startService(root), real = service.call, asked = [];
  service.call = (request, ms) => { asked.push(request?.action);
    return request?.action === 'game_title_lookup' ? Promise.resolve({ title: path.basename(path.dirname(request.executable)), source: 'folder' }) : request?.action === 'remote_game_library' ? Promise.resolve({ groups: [], done: true, total: 0, completed: 0 }) : real(request, ms); };
  let web, edge;
  t.after(async () => { await edge?.stop(); web?.close(); await service.stop().catch(() => {}); await sleep(300); try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });
  web = await startWeb(service); edge = await startEdge(path.join(temp, 'edge'));
  await edge.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await openAppPage(edge, 'home', `http://127.0.0.1:${web.address().port}/#%7B%7D`);
  const ev = js => edge.evaluate(js), until = async (js, what) => { for (let i = 0; i < 160; i++) { if (await ev(js).catch(() => false)) return; await sleep(150); } assert.fail('没有等到：' + what + '\n' + await ev("document.querySelector('.rs-dialog')?.innerText")); };
  /* 系统的选择窗口和拖放 */
  await ev(`(()=>{const send=window.__MEGULIT_TEST_TRANSPORT__;window.picked={};window.picks=[];window.pickTitles=[];window.__MEGULIT_TEST_TRANSPORT__=async(command,args)=>{if(/^pick_/.test(command)){picks.push(command);pickTitles.push(args?.title);return command in picked?picked[command]:Promise.reject(Error('no '+command));}return send(command,args);};
    document.querySelectorAll('dialog[open]').forEach(d=>d.close());window.__megulitTest.navigate('library');return 1;})()`);
  const open = async () => { await ev("document.querySelector('#library-results [data-add]').click();1"); await until("document.querySelector('.rs-dialog')?.open", '添加窗口'); };
  const close = async () => { await ev("document.querySelector('.rs-dialog [data-close]').click();1"); await until("!document.querySelector('.rs-dialog')", '关掉'); };
  const rows = () => ev("[...document.querySelectorAll('.rs-dialog [data-local]')].map(r=>[r.querySelector('.rs-name').textContent,r.dataset.state,r.querySelector('.rs-meta').innerText.replace(/\\s+/g,' ')])");
  const idle = count => until(`document.querySelectorAll('.rs-dialog [data-local]').length===${count}&&!document.querySelector('.rs-dialog :is([data-state=wait],[data-state=adding])')&&document.querySelector('.rs-dialog [data-said]').hidden`, count + ' 条都加完');
  const games = async () => (await real({ action: 'home' })).games;

  await until("!!document.querySelector('#library-results [data-add]')", '库');
  assert.equal(await ev("document.querySelectorAll('#library-results .lm-empty-lib [data-add]').length"), 1, '空库里也有添加');
  await open();
  assert.equal(await ev("document.querySelector('.lm-menu')"), null, '中间没有菜单');
  assert.deepEqual(await ev("[...document.querySelectorAll('.rs-dialog .rs-line button, .rs-dialog [data-find] button')].filter(b=>b.offsetParent).map(b=>b.textContent)"), ['添加', '选文件', '选文件夹', '找游戏', '找小说和漫画'], '一眼看完，平时不问里面有什么');
  assert.equal(await ev("document.querySelector('.rs-dialog [data-options]').hidden"), true);

  /* 一个 exe：旧的窗口程序没有多选，退回只选一个 */
  await ev(`picked={pick_patch_file:${JSON.stringify(exe)}};document.querySelector('.rs-dialog [data-pick-files]').click();1`);
  await idle(1);
  assert.deepEqual(await rows(), [['単品 作品', 'done', '游戏 加好了']]); assert.deepEqual(await ev('picks'), ['pick_files', 'pick_patch_file']);
  assert.deepEqual((await games()).map(one => [one.title, one.executable]), [['単品 作品', exe]], '进了游戏库');
  /* 当场改名 */
  await ev("document.querySelector('.rs-dialog [data-name]').click();document.querySelector('.rs-rename input').value='自分の名前';document.querySelector('.rs-rename').requestSubmit();1");
  await until("document.querySelector('.rs-dialog [data-local] .rs-name')?.textContent==='自分の名前'", '改名'); assert.equal((await games())[0].title, '自分の名前');

  /* 混着选：bat、小说、视频、漫画文件夹，再加一个已经有的和一个不存在的 */
  await ev(`picked={pick_files:${JSON.stringify([bat, novel, movie, at('混在/漫画の巻'), exe, at('没有.epub')])}};document.querySelector('.rs-dialog [data-pick-files]').click();1`);
  await idle(6);
  const mixed = Object.fromEntries((await rows()).map(([name, state, meta]) => [name, [state, meta]]));
  assert.deepEqual(mixed['雪国'], ['done', '加好了']); assert.deepEqual(mixed['漫画の巻'], ['done', '加好了']); assert.deepEqual(mixed['ある日'], ['done', '影视 加好了']);
  assert.deepEqual(mixed['単品 作品'], ['done', '游戏 已经在库里了'], '不重复加'); assert.deepEqual(mixed['没有.epub'], ['bad', '找不到这个文件或文件夹']);
  assert.equal((await games()).length, 2); assert.ok((await games()).some(one => one.executable === at('批处理/game.exe')), '.bat 记的是它启动的程序');
  assert.equal(await ev("document.querySelectorAll('dialog[open]').length"), 1, '从头到尾一个窗口');
  /* 认错类型当场改 */
  await ev("[...document.querySelectorAll('.rs-dialog [data-local]')].find(r=>r.innerText.includes('雪国')).querySelector('[data-kindof]').click();1");
  await until("!!document.querySelector('.rs-dialog .lm-menu [data-menu=comic]')", '类型'); await ev("document.querySelector('.rs-dialog .lm-menu [data-menu=comic]').click();1");
  await until("[...document.querySelectorAll('.rs-dialog [data-local]')].find(r=>r.innerText.includes('雪国')).querySelector('[data-kindof]').textContent==='漫画'", '改成漫画');
  const shelf = (await real({ action: 'novel_shelf', peek: true })).books;
  assert.deepEqual(shelf.map(book => [book.title, book.classification?.kind]).sort(), [['漫画の巻', 'comic'], ['雪国', 'comic']].sort());
  await close(); assert.ok(fs.existsSync(novel), '原来的文件没动');

  /* 文件夹里有很多部：全部列出来默认勾好，一下加完 */
  await open();
  await ev(`picked={pick_directories:${JSON.stringify([at('たくさん')])}};document.querySelector('.rs-dialog [data-pick-folder]').click();1`);
  await until("!!document.querySelector('.rs-dialog [data-found-add]')", '列出来');
  assert.equal(await ev('pickTitles.at(-1)'), '选择要添加的文件夹', '系统的选择窗口也是这个界面的语言');
  assert.deepEqual(await ev("[document.querySelector('.rs-dialog .rs-found strong').textContent,document.querySelector('.rs-dialog [data-found-add]').textContent,document.querySelectorAll('.rs-dialog [data-found] input:checked').length]"), ['「たくさん」里有 3 部', '加这 3 部', 3]);
  await ev("document.querySelector('.rs-dialog [data-found-add]').click();1"); await idle(3);
  assert.equal((await games()).length, 5); await close();

  /* 粘一条带引号的路径；几个一样像的启动文件就地问 */
  await open();
  const paste = value => ev(`(()=>{const i=document.querySelector('.rs-dialog [name=address]');i.value=${JSON.stringify(value)};i.dispatchEvent(new Event('input'));document.querySelector('.rs-dialog .rs-form').requestSubmit();return 1;})()`);
  await paste('"' + at('二つ') + '"'); await until("document.querySelectorAll('.rs-dialog [data-exe]').length===2", '问用哪个启动');
  assert.equal((await games()).length, 5, '没选之前不加');
  await ev("[...document.querySelectorAll('.rs-dialog [data-exe]')].find(b=>b.textContent==='beta.exe').click();1"); await idle(1);
  assert.ok((await games()).some(one => one.executable === at('二つ/beta.exe')));
  /* 点过去 */
  await ev("document.querySelector('.rs-dialog [data-local] [data-open-local].rs-chip').click();1");
  await until("!document.querySelector('.rs-dialog')&&document.body.innerText.includes('二つ')", '打开那部游戏');

  /* 其余旧菜单项：视频链接、找小说和漫画；网址照旧进资源 */
  await ev("window.__megulitTest.navigate('library');1"); await until("!!document.querySelector('#library-results [data-add]')", '回到库'); await open();
  await ev("(()=>{const i=document.querySelector('.rs-dialog [name=address]');i.value='https://example.com/list';i.dispatchEvent(new Event('input'));return 1;})()");
  assert.deepEqual(await ev("[document.querySelector('.rs-dialog [data-options]').hidden,document.querySelector('.rs-dialog [data-find]').hidden]"), [false, true], '粘了网址才问里面有什么');
  asked.length = 0; await paste('https://example.com/a/%E7%AC%AC1%E8%A9%B1.mp4'); await until("!document.querySelector('.rs-dialog')", '视频链接直接去放');
  for (let i = 0; i < 60 && !asked.includes('video_open_link'); i++) await sleep(100);
  assert.ok(asked.includes('video_open_link'));
  assert.ok(!asked.includes('launch'), '没有启动任何游戏');
});
