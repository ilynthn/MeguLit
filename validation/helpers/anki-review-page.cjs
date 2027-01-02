// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The real 学习 → 复习 page in headless Edge with a card of MeguLit's own note type, its answer open. No Anki, no user data:
   the desktop transport is a stub. Shared by the layout test and local screenshots. */
const fs = require('node:fs'), http = require('node:http'), path = require('node:path');
const WEB = path.join(__dirname, '..', '..', 'web');
const MIME = {'.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.svg':'image/svg+xml', '.json':'application/json'};
const PLAY = '<span data-anki-media><button type="button" class="megulit-anki-play" data-anki-play>▶</button></span>';
const picture = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="#b98a9c"/><circle cx="640" cy="330" r="190" fill="#f3e3e6"/></svg>').toString('base64');

/* the back of the note type as the service sends it: core/anki.cjs BACK, filled in, with its own styling */
function cardHtml({word = '大丈夫', reading = 'だいじょうぶ', pitch = '③', pos = 'な形容词', meanings = [], sentence = '', translation = '', source = '', image = picture} = {}) {
  const anki = fs.readFileSync(path.join(__dirname, '..', '..', 'core', 'anki.cjs'), 'utf8').replace(/\r\n/g, '\n');
  const fields = {Word:word, 'text:Word':word, WordReading:reading, Pitch:pitch, PartOfSpeech:pos, Meaning:meanings.join('<br>'), Sentence:sentence.replace(/<rt>.*?<\/rt>|<[^>]+>/g, ''), SentenceFurigana:sentence,
    SentenceTranslation:translation, Game:source, TranslationSource:'', Audio:'', SentenceAudio:PLAY, Screenshot:image && '<img src="' + image + '">'};
  let html = anki.match(/const BACK=`([\s\S]*?)`;/)[1];
  for (let before = ''; before !== html;) { before = html; html = html.replace(/\{\{([#^])(\w+)\}\}((?:(?!\{\{[#^]\w+\}\})[\s\S])*?)\{\{\/\2\}\}/g, (_, kind, name, body) => (kind === '#') === !!fields[name] ? body : ''); }
  return '<style>' + anki.match(/const CSS=`([\s\S]*?)`;/)[1] + '</style>' + html.replace(/\{\{([\w:]+)\}\}/g, (_, name) => fields[name] ?? '');
}

function transport() {
  const callbacks = []; /* the host says the window is on screen, so the page's entrance plays at once */
  window.__TAURI_INTERNALS__ = {transformCallback: fn => callbacks.push(fn) - 1, async invoke(command, args) {
    if (command === 'plugin:event|listen' && args.event === 'home-revealed') callbacks[args.handler]({});
    if (command !== 'service') return {};
    switch (args?.request?.action) {
      case 'home': return {games:[], stats:{readingSeconds:0, words:0, lookups:0}, preferences:{language:'zh', accent:'#ad1539'}};
      case 'anki_status': return {connected:true, decks:['MeguLit'], defaultDeck:'MeguLit'};
      case 'anki_current': return {done:false, cardId:1, deck:'MeguLit', answerShown:true, buttons:[1,2,3,4], intervals:['<1 分','<6 分','<10 分','3 天'], hasAudio:true, html:sessionStorage.card};
      case 'test_build': return sessionStorage.testBuild ? {label:sessionStorage.testBuild} : null;
      case 'learning_level': return {level:'n3'};
      case 'learning_goal': return {goal:{goals:['fun'], fun:{focus:[]}}};
      case 'tutorial_state': return {v:1, done:{}, ever:{}, step:{}, asked:{}, quiet:true};
      case 'update_required_status': case 'update_take_failure': return null;
      case 'vocabulary': case 'unknown_words': case 'learning_activity': return [];
      default: return {};
    }
  }};
}

async function serve() {
  const server = http.createServer((request, response) => {
    const name = decodeURIComponent(new URL(request.url, 'http://x').pathname), file = path.resolve(WEB, name === '/' ? 'index.html' : name.replace(/^\/+/, ''));
    if (!file.startsWith(WEB + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { response.writeHead(404); return response.end(); }
    response.writeHead(200, {'content-type':MIME[path.extname(file)] || 'application/octet-stream'}); response.end(fs.readFileSync(file));
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  return {url:'http://127.0.0.1:' + server.address().port + '/', close:() => server.close()};
}

/* opens the page on a card; layout: what 调整布局 has saved, if anything */
async function openCard(page, url, card, {layout = null, testBuild = ''} = {}) {
  if (!page.__stub) { page.__stub = true; await page.addInitScript(transport); }
  await page.goto(url + 'anki-card.html');
  await page.evaluate(([html, saved, label]) => {
    sessionStorage.card = html; sessionStorage.testBuild = label;
    if (saved) localStorage.setItem('megulit-anki-hud', JSON.stringify({layout:saved})); else localStorage.removeItem('megulit-anki-hud');
  }, [cardHtml(card), layout, testBuild]);
  await page.goto(url);
  await page.locator('[data-route="learning"]').first().waitFor({state:'attached', timeout:15000});
  await page.waitForFunction(() => !document.documentElement.classList.contains('app-boot-pre'));
  await page.evaluate(() => { document.querySelectorAll('dialog').forEach(d => { try { d.close(); } catch {} d.remove(); }); document.querySelector('[data-route="learning"]').click(); });
  await page.waitForFunction(() => document.querySelectorAll('#review-content .anki-rating').length === 4);
  await settle(page);
  const cover = await page.evaluate(() => document.querySelector('.lv-dialog,dialog[open]')?.textContent.trim().slice(0, 40));
  if (cover) throw Error('a first-run dialog covers the review page: ' + cover);
}
/* Done when the card has placed its blocks, no font or finite animation is under way, and nothing moved over four drawn frames.
   2027-01-02: this counted 200 ms of the clock instead. The card builds its blocks, then places them in the next animation frame, before
   anything is drawn; on a machine that drew no frame for 200 ms the blocks were measured still piled up in the corner. */
async function settle(page) {
  const drawn = () => new Promise(done => requestAnimationFrame(() => done(document.fonts.status === 'loaded' &&
    !document.getAnimations().some(a => a.playState === 'running' && a.timeline === document.timeline && a.effect?.getComputedTiming().endTime < Infinity))));
  const placed = () => { const blocks = [...document.querySelectorAll('#hud-stage > .hud-block')]; return blocks.length > 0 && blocks.every(b => b.style.left); };
  let last = '', same = 0;
  for (let i = 0; i < 600; i++) {
    const frame = cardFrame(page), still = await page.evaluate(drawn) && !!frame && await frame.evaluate(drawn).catch(() => false) && await frame.evaluate(placed).catch(() => false);
    const now = JSON.stringify(await parts(page)); same = still && now === last ? same + 1 : 0; last = now;
    if (same === 4) return;
  }
  throw Error('the review card never came to rest');
}
const cardFrame = page => page.frames().find(f => f.url().includes('anki-card.html#'));

/* what is visible of each part, in window pixels. Text is measured by its lines, not by its box. */
async function parts(page) {
  const frame = cardFrame(page), at = await page.evaluate(() => { const r = document.querySelector('.anki-hud-frame')?.getBoundingClientRect(); return r && {x:r.x, y:r.y}; });
  if (!frame || !at) return [];
  const inCard = await frame.evaluate(() => {
    const out = [], clipOf = el => { let c = {l:0, t:0, r:innerWidth, b:innerHeight};
      for (let p = el; p; p = p.parentElement) if (getComputedStyle(p).overflowY !== 'visible') { const q = p.getBoundingClientRect(); c = {l:Math.max(c.l, q.left), t:Math.max(c.t, q.top), r:Math.min(c.r, q.right), b:Math.min(c.b, q.bottom)}; } return c; };
    const add = (name, el, rects, font) => { const c = clipOf(el); for (const q of rects) { const l = Math.max(c.l, q.left), t = Math.max(c.t, q.top), r = Math.min(c.r, q.right), b = Math.min(c.b, q.bottom); if (r - l > 1 && b - t > 1) out.push({name, l, t, r, b, font}); } };
    for (const [name, sel] of [['单词','.tm-word'], ['读音','.tm-reading'], ['释义','.tm-mean'], ['例句','.tm-ex'], ['译文','.tm-tr'], ['出处','.tm-src']]) for (const el of document.querySelectorAll('#hud-stage ' + sel)) {
      const range = document.createRange(); range.selectNodeContents(el);
      const scale = el.getBoundingClientRect().width / el.offsetWidth;
      /* a line's box is taller than its ink */
      add(name, el, [...range.getClientRects()].map(q => ({left:q.left, right:q.right, top:q.top + q.height * .14, bottom:q.bottom - q.height * .14})), parseFloat(getComputedStyle(el).fontSize) * scale);
    }
    for (const el of document.querySelectorAll('[data-hud=shot]')) add('图', el, [el.getBoundingClientRect()]);
    return out;
  }).catch(() => []);
  const onPage = await page.evaluate(() => {
    const out = [], add = (name, q, font) => { if (q.width > 1 && q.height > .5) out.push({name, l:q.left, t:q.top, r:q.right, b:q.bottom, font}); };
    document.querySelectorAll('.anki-rating').forEach((button, i) => {
      const box = button.getBoundingClientRect(), k = box.height / button.offsetHeight, line = getComputedStyle(button, '::after');
      for (const el of button.children) { const q = el.getBoundingClientRect(); add('按钮' + (i + 1) + '·' + el.tagName, q, parseFloat(getComputedStyle(el).fontSize) * k); }
      const bottom = box.bottom - parseFloat(line.bottom) * k, height = parseFloat(line.height) * k;
      add('按钮' + (i + 1) + '·线', {left:box.left + 1, right:box.right - 1, top:bottom - height, bottom, width:box.width, height});
      out.push({name:'按钮框' + (i + 1), frame:true, l:box.left, t:box.top, r:box.right, b:box.bottom});
    });
    const deck = document.querySelector('.anki-hud-progress'); if (deck?.textContent && Number(getComputedStyle(deck).opacity) > .05) add('进度', deck.getBoundingClientRect());
    const label = document.querySelector('.test-build-label'); if (label) add('测试版角标', label.getBoundingClientRect());
    return out;
  });
  return [...inCard.map(q => ({...q, l:q.l + at.x, r:q.r + at.x, t:q.t + at.y, b:q.b + at.y})), ...onPage];
}
/* pairs of different parts that lie on each other; a button's own contents are inside its frame */
function overlaps(list) {
  const out = new Set();
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j]; if (a.name === b.name) continue;
    if ([a, b].some(q => q.frame) && a.name.startsWith('按钮') && b.name.startsWith('按钮')) continue;
    if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1) out.add(a.name + ' × ' + b.name);
  }
  return [...out];
}
/* writing that sticks out of its own rating button */
const spilled = list => list.filter(q => q.frame).flatMap(f => list.filter(q => q.name.startsWith('按钮' + f.name.at(-1) + '·') && (q.t < f.t - 1 || q.b > f.b + 1)).map(q => q.name));
module.exports = {serve, openCard, settle, parts, overlaps, spilled, cardFrame, cardHtml};
