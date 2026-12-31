// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 设置里的 Bangumi 一块和详情页那两行（web/bangumi-sync.js、web/bangumi-detail.js）：真的后端 + 本机假 Bangumi + 无头浏览器 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { chromium } = require('./helpers/playwright.cjs');
const { BangumiSync } = require('../services/bangumi-sync/index.cjs');
const { GameReviews } = require('../services/game-reviews.cjs');
const { setStatus } = require('../services/library-item-actions.cjs');
const { openStore } = require('../services/store.cjs');
const { startBangumi } = require('./helpers/bangumi-server.cjs');

const web = path.join(__dirname, '..', 'web');
const page = `<!doctype html><html lang="zh-CN" data-theme="black"><meta charset="utf-8"><link rel="stylesheet" href="/app.css"><link rel="stylesheet" href="/bangumi-sync.css">
<main class="main"><div class="settings-content"><section id="settings"></section></div><details id="detail" class="detail-technical" open><summary>x</summary></details></main>`;

async function setup(t) {
  require('../core/bangumi.cjs')._reset();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-bangumi-ui-'));
  const bangumi = await startBangumi();
  const reviews = new GameReviews(root, bangumi.fetcher);
  const sync = new BangumiSync(root, { runtime: { reviews: () => reviews, metadata: () => ({ enqueue() {}, saveCover: () => '' }), emit() {} }, fetcher: bangumi.fetcher, gap: 0, poke: 5,
    vault: (action, value) => Buffer.from(value, action === 'seal' ? 'utf8' : 'hex').toString(action === 'seal' ? 'hex' : 'utf8') });
  const opened = [];
  const server = http.createServer(async (req, res) => {
    if (req.url === '/') { res.setHeader('content-type', 'text/html'); return res.end(page); }
    if (req.url === '/api') {
      let raw = '';
      for await (const part of req) raw += part;
      const request = JSON.parse(raw);
      if (request.action === 'open_source') { opened.push(request.url); return res.end('{}'); }
      try { return res.end(JSON.stringify({ value: await sync.handle(request) })); }
      catch (error) { return res.end(JSON.stringify({ error: error.message })); }
    }
    const file = path.join(web, new URL(req.url, 'http://x').pathname);
    if (!fs.existsSync(file)) { res.statusCode = 404; return res.end(); }
    res.setHeader('content-type', { '.css': 'text/css', '.webp': 'image/webp' }[path.extname(file)] || 'text/javascript');
    res.end(fs.readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  t.after(async () => {
    await browser.close(); await sync.stop(); await bangumi.stop();
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  });
  const view = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  await view.goto('http://127.0.0.1:' + server.address().port + '/');
  const db = work => { const store = openStore(root); try { return work(store); } finally { store.close(); } };
  const game = (id, title, entry, status) => {
    db(store => store.prepare("INSERT INTO games(id,title,executable,source,original) VALUES (?,?,?,'manual','{}')").run(id, title, path.join(root, id + '.exe')));
    if (entry) reviews.chooseBangumi(id, { id: entry, title });
    if (status) db(store => setStatus(store, { items: ['game:' + id], status }));
  };
  const mount = (module, call, options = {}) => view.evaluate(async ([file, name, extra]) => {
    const esc = value => String(value).replace(/[&<>"]/g, char => '&#' + char.charCodeAt(0) + ';');
    window.toasts = [];
    const api = async (action, args = {}) => {
      const answer = await (await fetch('/api', { method: 'POST', body: JSON.stringify({ ...args, action }) })).json();
      if (answer.error) throw Error(answer.error);
      return answer.value;
    };
    const target = document.querySelector('#settings'), host = document.querySelector('#detail');
    await (await import('/' + file))[name]({ target, host, api, esc, locale: 'zh', toast: text => window.toasts.push(text), ...extra });
  }, [module, call, options]);
  return { ...bangumi, sync, view, game, db, opened, mount };
}

test('贴令牌连接 → 看两边的差别 → 逐条选 → 同步 → 撤回', async t => {
  const kit = await setup(t), { view } = kit;
  kit.subject({ id: 10, name: '海の庭' }); kit.collect(10, { type: 2, rate: 8 });
  kit.subject({ id: 11, name: '空の庭' }); kit.collect(11, { type: 2 });
  kit.subject({ id: 12, name: '森の庭' }); kit.collect(12, { type: 1 });
  kit.game('g1', '海の庭', 10, 'playing'); kit.game('g2', '空の庭', 11, 'playing');
  await kit.mount('bangumi-sync.js', 'mountBangumiSettings');
  await view.click('[data-act=page]');
  assert.deepEqual(kit.opened, ['https://next.bgm.tv/demo/access-token/create']);
  await view.fill('[name=bangumi-token]', 'wrong-token-0123456789');
  await view.click('[data-act=connect]');
  await view.getByText('这个令牌用不了').waitFor();
  assert.equal(await view.getAttribute('[name=bangumi-token]', 'type'), 'password');
  await view.fill('[name=bangumi-token]', kit.state.token);
  await view.click('[data-act=connect]');
  await view.getByText('有 2 部两边不一样').waitFor();
  assert.equal(await view.getByText(kit.state.user.nickname).count(), 1);
  assert.ok(!(await view.content()).includes(kit.state.token));
  assert.equal(kit.state.writes.length, 0);
  /* 只写有值的一项，不出现「在玩 · 没有」 */
  assert.deepEqual([await view.textContent('[data-side=bangumi][data-id="10"] span'), await view.textContent('[data-side=megulit][data-id="10"] span')], ['玩过 · 8 分', '在玩']);
  assert.equal(await view.getByText('刚刚同步过').count(), 1);
  await view.click('[data-side=megulit][data-id="10"]');
  assert.equal(await view.getAttribute('[data-side=megulit][data-id="10"]', 'aria-pressed'), 'true');
  await view.click('[data-act=apply]');
  await view.getByText('有 1 部两边不一样').waitFor();
  assert.deepEqual([10, 11].map(id => kit.state.collections.get(id).type), [3, 2]);
  /* 库里没有的：挑了才加 */
  await view.click('[data-act=look]');
  assert.equal(await view.isDisabled('[data-act=add]'), true);
  await view.check('[data-part=missing] [data-id="12"]');
  await view.click('[data-act=add]');
  await view.locator('[data-part=missing]').waitFor({ state: 'detached' });
  assert.equal(kit.db(store => store.prepare("SELECT COUNT(*) n FROM games WHERE title='森の庭'").get().n), 1);
  await view.click('[data-act=undo]');
  await view.waitForFunction(() => !document.querySelector('[data-act=undo]') && document.querySelector('[data-act=sync]'));
  assert.equal(kit.state.collections.get(10).type, 2);
  await view.click('[data-act=disconnect]');
  await view.locator('[name=bangumi-token]').waitFor();
});

test('生成令牌的步骤：没连接和过期时在，连上就收起；不像令牌的不发出去', async t => {
  const kit = await setup(t), { view } = kit;
  const guide = view.locator('.bgm-guide'), csrf = view.locator('.bgm-csrf');
  for (const [locale, words] of Object.entries({ zh: ['365 天', '「获取用户收藏」', '「修改用户收藏」', 'Submit', 'Passkey'], en: ['365天 (365 days)', '获取用户收藏 (', '修改用户收藏 (', 'Submit', 'Passkey'], ja: ['「365天」（365 日）', '「获取用户收藏」（', '「修改用户收藏」（', 'Submit', 'Passkey'] })) {
    await kit.mount('bangumi-sync.js', 'mountBangumiSettings', { locale });
    const text = await guide.innerText();
    for (const word of words) assert.ok(text.includes(word), locale + ' ' + word);
    /* 报错的原文收着时就看得到，办法点开才占地方 */
    assert.equal(await csrf.locator('summary').getByText('Invalid CSRF token').isVisible(), true);
    assert.equal(await csrf.locator('ol').isVisible(), false);
    await csrf.locator('summary').click();
    assert.match(await csrf.innerText(), /Ctrl\+Shift\+N[^]*Ctrl\+Shift\+P[^]*https:\/\/next\.bgm\.tv\/demo\/access-token\/create/);
  }
  assert.equal(await guide.locator('img').evaluate(async image => { await image.decode(); return image.naturalWidth; }), 320);
  await kit.mount('bangumi-sync.js', 'mountBangumiSettings');
  for (const wrong of ['https://next.bgm.tv/demo/access-token/create', 'token: ' + kit.state.token, '令牌已生成，请复制保存，离开后不再显示', 'Your new token is shown only once']) {
    await view.fill('[name=bangumi-token]', wrong);
    await view.click('[data-act=connect]');
    await view.getByText('这不像是令牌').waitFor();
    /* 换个样子再试，确认这句话是这一次的 */
    await view.evaluate(() => { [...document.querySelectorAll('.bgm-sync [role=status]')].at(-1).textContent = ''; });
  }
  assert.equal(kit.state.requests.length, 0);
  await view.fill('[name=bangumi-token]', ' “' + kit.state.token + '”  ');
  await view.click('[data-act=connect]');
  await view.locator('[data-act=disconnect]').waitFor();
  assert.deepEqual([await guide.count(), await csrf.count()], [0, 0]);
  await kit.sync.idle();
  kit.sync.save({ expired: true });
  await kit.mount('bangumi-sync.js', 'mountBangumiSettings');
  assert.deepEqual([await guide.count(), await csrf.count(), await view.locator('[name=bangumi-token]').count()], [1, 1, 1]);
});

test('详情页：没连接时不显示；连接后能看到对应的条目，能换、能打分、能设成不同步', async t => {
  const kit = await setup(t), { view } = kit;
  kit.subject({ id: 10, name: '海の庭' }); kit.subject({ id: 20, name: '星の庭', name_cn: '星之庭' });
  kit.game('g1', '海の庭', 10);
  const row = { item: 'game:g1', title: '海の庭' };
  await kit.mount('bangumi-detail.js', 'mountBangumiRow', row);
  assert.equal(await view.locator('[data-bangumi]').count(), 0);
  await kit.sync.connect(kit.state.token);
  await kit.sync.idle();
  await kit.mount('bangumi-detail.js', 'mountBangumiRow', row);
  await view.click('[data-open]');
  assert.deepEqual(kit.opened, ['https://bgm.tv/subject/10']);
  await view.selectOption('[data-rate]', '8');
  await view.waitForFunction(() => document.querySelector('[data-rate]').value === '8');
  assert.equal(kit.db(store => store.prepare('SELECT rate FROM library_ratings').get().rate), 8);
  await view.click('[data-act=find]');
  await view.fill('.bgm-search input', '星');
  await view.press('.bgm-search input', 'Enter');
  await view.click('.bgm-pick[data-id="20"]');
  await view.getByText('星之庭').waitFor();
  await view.click('[data-act=skip]');
  await view.getByText('继续同步').waitFor();
  assert.deepEqual(await view.evaluate(() => window.toasts), []);
});

test('三种语言的文字一样全', async () => {
  const { bangumiWords } = await import('../web/bangumi-sync.js');
  const shape = value => typeof value === 'string' ? (value ? value.match(/\{\w+\}/g)?.sort().join() || '' : 'empty') : Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, shape(inner)]));
  assert.deepEqual(shape(bangumiWords('en')), shape(bangumiWords('zh')));
  assert.deepEqual(shape(bangumiWords('ja')), shape(bangumiWords('zh')));
});
