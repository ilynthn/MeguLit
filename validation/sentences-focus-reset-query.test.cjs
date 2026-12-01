// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const { startEdge, listenWeb } = require('./library-views-perf.cjs');

const ROOT = path.join(__dirname, '..');
const hasEdge = [
  process.env.MEGULIT_EDGE,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].some(p => p && fs.existsSync(p));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

function serve() {
  const harness = `<!doctype html>
<html>
<head><meta charset="utf-8"><link rel="stylesheet" href="/sentences-page.css"></head>
<body>
<div class="main"><div id="mount"></div></div>
<script type="module">
import { mountSentences, focusSentence } from '/sentences-page.js';
window.__mountSentences = mountSentences;
window.__focusSentence = focusSentence;
window.__esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
window.__ready = true;
</script>
</body>
</html>`;
  const server = http.createServer((req, res) => {
    const p = new URL(req.url, 'http://127.0.0.1').pathname;
    if (p === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(harness);
    }
    const file = path.join(ROOT, 'web', p.replace(/^\/+/, ''));
    if (fs.existsSync(file) && fs.statSync(file).isFile()) {
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
      return res.end(fs.readFileSync(file));
    }
    res.writeHead(404);
    res.end();
  });
  return listenWeb(server);
}

test('focusSentence clears previous search query so focused sentence is visible and highlighted', { skip: !hasEdge && 'Edge not installed', timeout: 180000 }, async () => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-sent-focus-'));
  let server, cdp;
  try {
    server = await serve();
    cdp = await startEdge(path.join(temp, 'edge'));
    const url = `http://127.0.0.1:${server.address().port}/`;
    await openAppPage(cdp, 'fixture', url);

    const res = await cdp.evaluate(`(async () => {
      const mount = document.getElementById('mount');
      const rows = [
        { id: 1, game_id: 'g1', title: 'G1', text: '雨が降っている。', translation: '正在下雨。', created_at: 1700000200, source: 'manual', words: [] },
        { id: 2, game_id: 'g1', title: 'G1', text: '晴れの日だった。', translation: '是个晴天。', created_at: 1700000100, source: 'manual', words: [] },
      ];
      const opts = {
        api: async action => action === 'sentences' ? rows : [],
        locale: 'zh',
        esc: window.__esc,
        toast: () => {},
        errorMessage: String,
        empty: msg => '<div>' + msg + '</div>',
        emptyLabel: '空',
        readTime: () => '今天',
        datetime: () => '今天',
        icon: () => '',
        isCurrent: () => true,
        rerender: () => {},
        lookup: () => {},
        openGame: () => {},
        games: [{ id: 'g1', title: 'G1' }],
        cover: () => '',
      };

      await window.__mountSentences(mount, opts);
      const input = mount.querySelector('.sp-q input');
      input.value = '雨';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 160));
      const filteredIds = [...mount.querySelectorAll('.sp-list [data-sentence-id]')].map(n => n.dataset.sentenceId);

      // Leave page and jump back via focusSentence('晴れの日だった。')
      mount.replaceChildren();
      window.__focusSentence('晴れの日だった。');
      await window.__mountSentences(mount, opts);
      await new Promise(r => setTimeout(r, 40));

      const afterInputValue = mount.querySelector('.sp-q input')?.value ?? null;
      const afterIds = [...mount.querySelectorAll('.sp-list [data-sentence-id]')].map(n => n.dataset.sentenceId);
      const focusedNode = mount.querySelector('.sp-list [data-sentence-id="2"]');
      return {
        filteredIds,
        afterInputValue,
        afterIds,
        hasFocusClass: focusedNode?.classList.contains('sentence-focus') ?? false,
      };
    })()`);

    assert.deepEqual(res.filteredIds, ['1']);
    assert.equal(res.afterInputValue, '', 'focusSentence must clear previous search query');
    assert.deepEqual(res.afterIds, ['1', '2'], 'focused sentence must not be hidden by stale search query');
    assert.equal(res.hasFocusClass, true, 'focused sentence row must receive sentence-focus highlight');
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    const long = await cdp.evaluate(`(async () => {
      const mount = document.getElementById('mount');
      const text = 'しかし病弱とは言っても、そこに貧弱というイメージは皆無だ。'.repeat(24);
      mount.style.width = '370px';
      mount.replaceChildren();
      await window.__mountSentences(mount, {
        api: async action => action === 'sentences'
          ? [{ id: 3, text, words: [] }, { id: 4, text: '短い文。', words: [] }] : [],
        locale: 'zh', esc: window.__esc, cover: () => '', icon: () => '',
        datetime: () => '', readTime: () => '', isCurrent: () => true
      });
      const big = mount.querySelector('.sp-big');
      const strip = mount.querySelector('.sp-strip');
      const before = [big.clientHeight, strip.offsetTop];
      if (big.firstChild.nodeType !== Node.TEXT_NODE) return { wraps: big.scrollWidth === big.clientWidth };
      const suffix = big.firstChild.splitText(3);
      const ruby = document.createElement('ruby');
      ruby.append(suffix.splitText(2).previousSibling);
      const rt = document.createElement('rt');
      rt.textContent = 'びょうじゃく';
      ruby.append(rt);
      big.firstChild.after(ruby);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const after = [big.clientHeight, strip.offsetTop];
      big.scrollTop = big.scrollHeight;
      const result = {
        wraps: big.scrollWidth === big.clientWidth,
        readsToEnd: big.scrollTop > 0 && big.textContent.endsWith('は皆無だ。'),
        stable: before.join() === after.join()
      };
      const waitForHeading = async match => {
        for (let frame = 0; frame < 100; frame++) {
          const heading = mount.querySelector('.sp-big');
          if (match(heading)) return heading;
          await new Promise(resolve => requestAnimationFrame(resolve));
        }
      };
      mount.querySelector('.sp-card[data-sp-pick="4"]').click();
      result.longExitAnimated = Boolean(window.gsap?.getTweensOf(big).length);
      await waitForHeading(heading => heading.textContent === '短い文。');
      mount.querySelector('.sp-card[data-sp-pick="3"]').click();
      const nextLong = await waitForHeading(heading => heading.classList.contains('sp-big-long'));
      result.longEnterAnimated = Boolean(nextLong && window.gsap?.getTweensOf(nextLong).length);
      return result;
    })()`);
    assert.deepEqual(long, { wraps: true, readsToEnd: true, stable: true, longExitAnimated: true, longEnterAnimated: true },
      'long saved sentences retain their scrollable layout and animate in both directions');
  } finally {
    await cdp?.stop();
    server?.close();
    await new Promise(r => setTimeout(r, 200));
    try { fs.rmSync(temp, { recursive: true, force: true }); } catch {}
  }
});
