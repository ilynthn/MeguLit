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
<head><meta charset="utf-8"><link rel="stylesheet" href="/sentences-page.css"><link rel="stylesheet" href="/novel.css"></head>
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
      const {loadGsap} = await import('/gsap-loader.js');
      const gsap = await loadGsap();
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
      // GSAP writes inline styles. Sample the real switch at 60 Hz on its own clock
      // so the display's refresh rate cannot exhaust the frame budget before the swap.
      const clock = gsap.globalTimeline;
      const advanceTo = match => {
        for (let frame = 0; frame < 100; frame++) {
          const heading = mount.querySelector('.sp-big');
          if (match(heading)) return heading;
          clock.time(clock.time() + 1 / 60, false);
        }
      };
      const opacity = heading => Number(getComputedStyle(heading).opacity);
      const fading = heading => {
        const value = opacity(heading);
        return value > 0 && value < 1;
      };
      clock.pause();
      try {
        const startedOpaque = opacity(big) === 1;
        mount.querySelector('.sp-card[data-sp-pick="4"]').click();
        result.longExitAnimated = startedOpaque && Boolean(advanceTo(heading => heading === big && fading(heading)));
        const short = advanceTo(heading => heading.textContent === '短い文。');
        mount.querySelector('.sp-card[data-sp-pick="3"]').click();
        const entering = short && advanceTo(heading => heading !== big && heading.matches('.sp-big-long') &&
          heading.textContent === text && fading(heading));
        result.longEnterAnimated = Boolean(entering && advanceTo(heading => heading === entering && opacity(heading) === 1));
      } finally {
        clock.resume();
      }
      return result;
    })()`);
    assert.deepEqual(long, { wraps: true, readsToEnd: true, stable: true, longExitAnimated: true, longEnterAnimated: true },
      'long saved sentences retain their scrollable layout and animate in both directions');

    await cdp.send('Emulation.setEmulatedMedia', {features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    const book = await cdp.evaluate(`(async () => {
      const mount = document.getElementById('mount');
      const rows = [
        {id:5,book_id:'novel-original',book_available:1,languages:'ja',title:'同じ本',text:'書籍の例文です。',created_at:1700000500},
        {id:6,game_id:'game',title:'同じ本',text:'ゲームの例文です。',created_at:1700000400}
      ];
      const opened=[],requested=[];
      const art=document.createElement('canvas').toDataURL();
      mount.replaceChildren();
      await window.__mountSentences(mount,{
        api:async (action,args)=>{if(action==='sentences')return rows;if(action==='novel_history_cover'){requested.push(args.id);return {cover:art};}return [];},
        locale:'zh',esc:window.__esc,toast:()=>{},errorMessage:String,empty:String,emptyLabel:'',readTime:()=>'',datetime:()=>'',icon:()=>'',isCurrent:()=>true,
        rerender:()=>{},lookup:()=>{},openGame:()=>{},openBook:id=>opened.push(id),cover:()=>''
      });
      const visibleRuby=['.sp-big','.sp-card-ja','.sp-r-ja'].map(selector=>{
        const element=mount.querySelector(selector);
        return [element.lang,element.getAttribute('data-exr')];
      });
      const tile=mount.querySelector('[data-sp-book]');
      tile.scrollIntoView();
      for(let i=0;i<60&&!tile.querySelector('img.cover');i++)await new Promise(requestAnimationFrame);
      const cover=Boolean(tile.querySelector('img.cover')?.naturalWidth);
      tile.click();
      const immediate = opened.length === 1 && !document.querySelector('.sp-ghost');
      const selected=[...mount.querySelectorAll('.sp-list [data-sentence-id]')].map(node=>node.dataset.sentenceId);
      mount.querySelector('.sp-list [data-sentence-book]').click();
      return {cover,requested,selected,opened,immediate,visibleRuby};
    })()`);
    assert.deepEqual(book,{cover:true,requested:['novel-original'],selected:['5','6'],opened:['novel-original','novel-original'],immediate:true,visibleRuby:Array(3).fill(['ja','書籍の例文です。'])});

    await cdp.send('Emulation.setEmulatedMedia', {features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    for (const kind of ['book','game']) {
      const flight = await cdp.evaluate(`(async () => {
        const kind = ${JSON.stringify(kind)}, mount = document.getElementById('mount');
        const opened = [];
        /* The flight gives the destination 2.5 s to appear (web/sentences-page.js flyTo), then skips the landing. In the app the book
           page's modules are already loaded; here the first import of novel-page.js happened at the click and on a busy CI runner took
           longer than that (landed:false). Load it before the click, as in the app. */
        if (kind === 'book') await import('/novel-page.js');
        async function enter(type,id,tab) {
          opened.push([type,id,tab]);
          if(type === 'book'){
            const {mountNovel} = await import('/novel-page.js');
            const book = {id,title:'Book',format:'epub',languages:'ja',chapterCount:1,chars:1,
              cover:document.createElement('canvas').toDataURL()};
            await mountNovel(mount,{initialBookId:id,locale:'zh',esc:window.__esc,invoke:async()=>{},toast:()=>{},
              api:async action=>action==='novel_detail'?{book,chapters:[]}:{}});
          }else{
            mount.innerHTML='<section class="dh"><div class="detail-cover" style="width:140px;height:200px"></div></section>';
          }
        }
        await window.__mountSentences(mount,{
          api:async action=>action==='sentences'?[
            {id:7,book_id:'work',book_available:1,title:'Book',text:'本',created_at:10},
            {id:8,game_id:'work',title:'Game',text:'文',created_at:9}
          ]:[],locale:'zh',esc:window.__esc,icon:()=>'',readTime:()=>'',datetime:()=>'',isCurrent:()=>true,
          cover:()=>'',openBook:id=>enter('book',id,''),openGame:(id,opts)=>enter('game',id,opts.tab)
        });
        const tile = mount.querySelector('[data-sp-'+kind+']');
        const destination = kind === 'book'
          ? '[data-nv-detail-id="work"] .nv-detail-cover :is(img, .nv-spine)' : '.dh .detail-cover';
        return new Promise(resolve => {
          let ghost, landed = false;
          const observer = new MutationObserver(records => {
            // The destination can gain and lose the class between two paints.
            landed ||= records.some(({type, target, oldValue}) => type === 'attributes' && target.matches(destination) &&
              (target.classList.contains('sp-fly-target') || oldValue?.split(/\\s+/).includes('sp-fly-target')));
            if (!ghost?.isConnected) finish();
          });
          function finish() {
            observer.disconnect();
            clearTimeout(deadline);
            resolve({lifted:!!ghost, landed, cleaned:!document.querySelector('.sp-ghost,.sp-fly-target'), opened});
          }
          observer.observe(mount, {subtree:true, attributeFilter:['class'], attributeOldValue:true});
          observer.observe(document.body, {childList:true});
          /* the result is read when the ghost is removed; this is only a ceiling (the flight runs on timers that slip on a busy machine) */
          const deadline = setTimeout(finish, 15000);
          tile?.click();
          tile?.click();
          ghost = document.querySelector('.sp-ghost');
          if (!ghost) finish();
        });
      })()`);
      assert.deepEqual(flight,{lifted:true,landed:true,cleaned:true,opened:[[kind,'work',kind==='game'?'sentences':'']]});
    }

    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    const transition = await cdp.evaluate(`(async () => {
      const mount = document.getElementById('mount');
      const {applySpans, installExampleRuby} = await import('/example-ruby.js');
      const style = document.createElement('link');
      style.rel='stylesheet';style.href='/learning-pages.css';
      await new Promise(resolve=>{style.onload=resolve;document.head.append(style);});
      mount.parentElement.id='learning-content';
      mount.style.width='1150px';
      const text='布団が少し下がって、身体が露わになった。';
      const rows=[{id:11,text,words:[{spelling:'露わ',reading:'あらわ'}]},{id:12,text:'次の文。'},{id:13,text:'最後の文。'}];
      for(let id=14;id<=60;id++) rows.push({id,text:'例文'+id+'。'});
      const api=async action=>action==='sentences'?rows:[];
      installExampleRuby({api});
      await window.__mountSentences(mount,{api,locale:'zh',esc:window.__esc,icon:()=>'',datetime:()=>'',readTime:()=>'',isCurrent:()=>true});
      const big=mount.querySelector('.sp-big');
      const spans=[['布団','ふとん'],['少','すこ'],['下','さ'],['身体','からだ'],['露','あら']].map(([base,reading])=>{
        const start=text.indexOf(base);return {start,end:start+base.length,reading};
      });
      const strip=mount.querySelector('.sp-strip');
      const eager=mount.querySelectorAll('.sp-r-ja[data-exr]').length;
      const clock=window.gsap.globalTimeline;
      clock.time(clock.time()+2,false);
      const before=strip.offsetTop;
      applySpans(big,text,spans);
      const tops=[...big.querySelectorAll('rt')].map(n=>Math.round(n.getBoundingClientRect().top));
      const shift=Math.abs(strip.offsetTop-before);
      clock.pause();
      try{
        mount.querySelector('[data-sp-pick="12"]').click();
        mount.querySelector('[data-sp-pick="13"]').click();
        const current=mount.querySelector('.sp-big').textContent;
        clock.time(clock.time()+2,false);
        return {tops,shift,eager,current,settled:mount.querySelector('.sp-big').textContent};
      } finally {clock.resume();}
    })()`);
    assert.equal(transition.tops.length,5);
    assert.ok(Math.max(...transition.tops)-Math.min(...transition.tops)<=1,JSON.stringify(transition));
    assert.ok(transition.shift<=1,JSON.stringify(transition));
    assert.equal(transition.current,'最後の文。');
    assert.equal(transition.settled,transition.current);
    assert.ok(transition.eager<=15, 'opening the page does not request readings for the entire offscreen list');
    await cdp.evaluate("document.querySelector('.sp-list .sp-r:last-child .sp-r-ja').scrollIntoView();1");
    await cdp.evaluate(`(async()=>{for(let i=0;i<40&&!document.querySelector('.sp-list .sp-r:last-child .sp-r-ja[data-exr]');i++)await new Promise(requestAnimationFrame);})()`);
    assert.equal(await cdp.evaluate("document.querySelector('.sp-list .sp-r:last-child .sp-r-ja').dataset.exr"),'例文60。');
  } finally {
    await cdp?.stop();
    server?.close();
    await new Promise(r => setTimeout(r, 200));
    try { fs.rmSync(temp, { recursive: true, force: true }); } catch {}
  }
});
