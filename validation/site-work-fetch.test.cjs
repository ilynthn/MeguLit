// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/source-fixture.cjs');
/* 2026-12-19 店主实测（测试包 fb-3a8a89b73）：
   - 首页「下载」弹窗里点示例站丙的结果，弹出来的是网页一样的目录；要点了就在后台直接下载，用原生下载进度，不露网页、不跳浏览器。
     规则能读的站上的作品页（site-rules.cjs route）：服务在后台读这部的资源，挑所在那一栏（日文原版 / 中文）的、本体而不是补丁的，第一个文件进下载队列；
     网盘只肯在自己页面上给文件的（要账号）报 HOSTED_ACCOUNT，不去开那个网页。
   - 清单入口里点 board-c-alt.invalid 显示「连不上服务器」。根因：后台浏览器一次只读一页，前面的聚合搜索还在读时，连接测试的 20 秒就在排队里耗完了，
     站点根本没被问到就报成网络错误。浏览器读的站不再给整体 20 秒（每次读页本身有上限）。
   用真的 SiteBrowser 排队逻辑和一个假的浏览器会话（不联网、不启动浏览器）。 */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { SiteBrowser } = require('../services/browser/site-browser.cjs');
const { RemoteGames } = require('../services/remote-games/index.cjs');
const { pickResource } = require('../services/remote-games/aggregate.cjs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const crypt = (action, value) => action === 'seal' ? Buffer.from(value).toString('base64') : Buffer.from(value, 'base64').toString();
const temp = t => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-work-fetch-')); t.after(() => fs.rmSync(dir, { recursive:true, force:true, maxRetries:10, retryDelay:200 })); return dir; };

/* a background session that answers board-c's list page; a page on busy.example takes `busy` ms (another site's read in front) */
function fakeSession(busy) {
  let at = '';
  return { exited:() => false, onExit() {}, close:async () => {}, restoreCookies:async () => {},
    navigate:async url => { at = url; if (url.includes('busy.example')) await sleep(busy); return {}; },
    evaluate:async expression => {
      if (expression === 'location.origin') return new URL(at).origin;
      if (/readyState/.test(expression)) return true;
      if (/challenge/.test(expression)) return false;
      return { rows:[{ id:'39', title:'近月少女的礼仪' }] };
    } };
}

test('清单入口：前面的读页占着后台浏览器超过 20 秒，board-c 的连接测试照样连上，不报连不上服务器', { timeout:120000 }, async t => {
  const root = temp(t);
  const browser = new SiteBrowser(root, { start:async () => fakeSession(21000), binary:() => 'edge', downloads:false, fail:code => Error('HOSTED_' + code) });
  const games = new RemoteGames(root, { crypt, browser });
  await games.handle({ operation:'sites_consent', accepted:true });
  const busy = browser.read('https://busy.example/', '1').catch(() => {});
  const started = Date.now();
  const result = await games.handle({ operation:'test', address:'https://board-c-alt.invalid/' }).catch(e => ({ error:e.message }));
  t.diagnostic(JSON.stringify({ result, ms:Date.now() - started }));
  assert.deepEqual(result, { connected:true, protocol:'site-index' }, '排在别的读页后面也连得上');
  await busy;
});

test('作品页结果：后台挑资源进下载队列，按所在那一栏挑日文原版或中文、挑本体不挑补丁；网盘要账号的不开网页', async t => {
  const root = temp(t);
  const resources = [
    /* tags in the shape the rules read them (site-rules.cjs fields): [{ kind }] */
    { path:'/39/aaaaaaa1', name:'近月少女的礼仪 汉化补丁', dir:true, size:300 * 2 ** 20, tags:[{ kind:'translated' }] },
    { path:'/39/aaaaaaa2', name:'近月少女的礼仪 简体中文版', dir:true, size:4 * 2 ** 30, tags:[{ kind:'translated' }] },
    { path:'/39/aaaaaaa3', name:'月に寄りそう乙女の作法', dir:true, size:3 * 2 ** 30, tags:[{ kind:'original' }] },
    { path:'/39/aaaaaaa4', name:'全CG存档', dir:true, size:2 ** 20, tags:[] }];
  const contents = { '/39/aaaaaaa2':[{ path:'/39/aaaaaaa2/f0', name:'tsukiotsu.7z', dir:false, kind:'archive' }],
    '/39/aaaaaaa3':[{ path:'/39/aaaaaaa3/page', name:'pan.example', dir:false, kind:'page' }] };
  const listed = [];
  const open = async () => ({ site:'board-c', browser:true, async *list(key) { listed.push(key); yield* key === '/39' ? resources : contents[key] || []; } });
  const games = new RemoteGames(root, { crypt, open });
  const started = [];
  games.downloads.start = (libraryId, key, options) => { started.push({ key, install:options.install, work:options.work }); return { id:'job-' + started.length }; };
  await assert.rejects(games.handle({ operation:'aggregate_fetch', url:'https://www.board-c.invalid/galgame/39' }), /HOSTED_CONSENT/);
  await games.handle({ operation:'sites_consent', accepted:true });
  const zh = await games.handle({ operation:'aggregate_fetch', url:'https://www.board-c.invalid/galgame/39', translated:true, work:'近月少女的礼仪' });
  assert.equal(zh.job.id, 'job-1');
  assert.deepEqual(started, [{ key:'/39/aaaaaaa2/f0', install:true, work:'近月少女的礼仪' }], '中文那一栏：本体（不是汉化补丁）的文件进下载队列');
  await assert.rejects(games.handle({ operation:'aggregate_fetch', url:'https://www.board-c.invalid/galgame/39', translated:false }), /HOSTED_ACCOUNT/, '日文原版的网盘要账号：说明，不开网页');
  assert.equal(started.length, 1);
  await assert.rejects(games.handle({ operation:'aggregate_fetch', url:'https://www.board-c.invalid/' }), /HOSTED_ADDRESS/, '站点首页不是作品');
  /* 同一个站只建一个连接 */
  const { libraries } = await games.handle({ operation:'list' });
  assert.deepEqual(libraries.map(l => [l.name, l.protocol]), [['www.board-c.invalid', 'site-index']]);
  assert.equal(pickResource([], true), null);
  assert.equal(pickResource([resources[0],resources[2],resources[3]], true), null, 'do not download a patch or the other language');
  assert.equal(pickResource(resources, false)?.path, '/39/aaaaaaa3', '日文原版那一栏挑日文原版，不挑更大的中文版');
  assert.equal(pickResource(resources, true)?.path, '/39/aaaaaaa2');
  const {openResult}=await import('../web/remote-aggregate.js');
  const events=[];
  await openResult({fetch:true,name:'Example',url:'https://www.board-c.invalid/galgame/39'},{
    api:async (_,request)=>{events.push([request.operation,request.translated]);return {job:{id:'next'}};},
    locale:'zh',translated:true,askConsent:async()=>true,onDownload:job=>events.push(job.id)
  });
  assert.deepEqual(events,[['aggregate_fetch',true],'next']);

});
