// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// 2026-11-13 card wall (卡面墙): entry, API contract, the library wall's motion rules, frame-cost rules and the spring.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const web = name => fs.readFileSync(path.join(__dirname, '..', 'web', name), 'utf8');
const js = web('card-wall.js');
const css = web('card-wall.css').replace(/\/\*[\s\S]*?\*\//g, '');

test('entry sits in the library capsule, the top bar is untouched, the sheet is loaded', () => {
  const app = web('app.js');
  assert.match(app, /right\.append\(cardWallButton,/);
  assert.match(app, /import\('\.\/card-wall\.js'\)\.then\(m=>m\.openCardWall\(main\)\)/);
  assert.match(web('index.html'), /<link rel="stylesheet" href="card-wall\.css">/);
});

test('uses the spec actions and listens for the card maker', () => {
  for (const action of ['cards_state', 'cards_insert', 'cards_eject', 'cards_add_toploaders'])
    assert.ok(js.includes(`'${action}'`), action);
  assert.match(js, /addEventListener\('megulit:cards-changed'/);
  assert.match(js, /import\('\.\/card-maker\.js'\)/);
  assert.match(js, /openCardMaker\(\{toploaderId:id,from:el\}\)/);
  assert.match(js, /words\(\)\.loading/);
});

test('the wall moves like the library wall: same coast, same zoom chase, no snap on release', () => {
  const frame = js.slice(js.indexOf('function frame(now)'), js.indexOf('const queue=()=>'));
  assert.match(frame, /decay=Math\.exp\(-dt\/105\)/);
  assert.match(frame, /1-Math\.exp\(-dt\/85\)/);
  assert.doesNotMatch(frame, /Math\.round\(/);
  assert.match(js, /document\.createElement\('mg-cell'\)/);
  assert.match(js, /fxPref\('wallBlur'\)/);
});

test('frame rules: no :has(), nothing keyed on the moving or dragging state, no filter animation', () => {
  assert.doesNotMatch(css, /:has\(/);
  assert.doesNotMatch(css, /cw-moving/);
  assert.doesNotMatch(css.replace(/\.cw-page\.cw-dragging \.cw-field\{cursor:grabbing\}/, ''), /cw-dragging/);
  assert.doesNotMatch(css, /transition:[^;}]*\b(all|width|height|top|left|filter)\b/);
  assert.doesNotMatch(js, /style\.filter\s*=/);
  /* no mask on the shell: one mask layer per toploader made Layerize cost 4 ms a frame */
  assert.doesNotMatch(css, /(^|[;{\s])(-webkit-)?mask:/);
});

test('reduced motion is honoured', () => {
  assert.match(js, /prefers-reduced-motion: reduce/);
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)/);
});

test('still framing keeps the picture covering the card', () => {
  const src = js.slice(js.indexOf('const clamp='), js.indexOf('function hash('));
  const stillTransform = new Function(src + ';return stillTransform;')();
  for (const scale of [1, 1.2, 2]) for (const x of [0, .5, 1]) {
    const m = stillTransform({ x, y: x, scale }).match(/scale\(([\d.]+)\) translate\((-?[\d.]+)%,(-?[\d.]+)%\)/);
    const s = +m[1], limit = (s - 1) / (2 * s) * 100 + 1e-6;
    assert.ok(Math.abs(+m[2]) <= limit && Math.abs(+m[3]) <= limit, `x=${x} scale=${scale}`);
  }
});

test('spring: settles on target, a friction coast (k=0) never springs back, retargeting keeps velocity', () => {
  const src = js.slice(js.indexOf('const live=new Set()'), js.indexOf('/* ---------- a card'));
  const make = new Function('requestAnimationFrame', 'reduce', src + ';return Spring;');
  const Spring = make(() => 1, () => false);
  const s = new Spring({ a: 0 }, () => {});
  s.to({ a: 100 }, { k: 170, c: 26 });
  let t = 0; for (let i = 0; i < 200; i++) s.tick(t += 16.7);
  assert.strictEqual(s.x.a, 100);
  const c = new Spring({ r: 0 }, () => {});
  c.to({ r: 900 / 4.2 }, { k: 0, c: 4.2, v: { r: 900 } });
  let prev = 0; t = 0;
  for (let i = 0; i < 300; i++) { c.tick(t += 16.7); assert.ok(c.x.r >= prev - 1e-9); prev = c.x.r; }
  const r = new Spring({ y: 0 }, () => {});
  r.to({ y: 100 }, { k: 170, c: 26 }); t = 0; for (let i = 0; i < 8; i++) r.tick(t += 16.7);
  const v = r.v.y; r.to({ y: -50 }, { k: 170, c: 26 });
  assert.strictEqual(r.v.y, v);
});

test('inspect: free turn on drag with inertia, wheel zoom, both the sleeve and the bare card', () => {
  assert.match(js, /const turnTarget=\(\)=>loose\?ghost\.flip:ghost\.tilt/);
  assert.match(js, /turn\.to\(\{rx:turn\.x\.rx\+vx\/c,ry:turn\.x\.ry\+vy\/c\},\{k:0,c,v:\{rx:vx,ry:vy\}\}\)/);
  assert.match(js, /stage\.addEventListener\('wheel'/);
  assert.match(css, /\.cw-back\{transform:rotateY\(180deg\)\}/);
  assert.match(css, /backface-visibility:hidden/);
  assert.match(css, /\.cw-pane\{/);
});

test('on the wall the card rests on its still; the CG moves only under the pointer', () => {
  assert.match(js, /function liveCG\(tilt,on\)/);
  assert.match(js, / tour\(parts,on\);/);
  assert.match(js, /function tour\(parts,on\)\{/);
  /* the tour travels the whole picture: still -> nearer end -> far end -> still, looping */
  assert.match(js, /iterations:Infinity\}\);/);
  assert.doesNotMatch(js, /function kenBurns/);
});

/* 2026-12-07 owner: keep only the wall (the simple list and its switch go) and fit the wall to the window's width. */
test('no layout switch: no toggle in the capsule, no list words, the page never reads or writes a mode', () => {
  for (const gone of ['cw-mode', 'cards_set_mode', 'setMode', 'role="switch"', 'dataset.mode', 'state.mode', 'P.mode'])
    assert.ok(!js.includes(gone), gone);
  assert.doesNotMatch(css, /data-mode/);
  assert.doesNotMatch(js, /\blist:'|简洁列表|Simple list|シンプル表示|emptyShort/);
});

/* the page's own wall layout and paint, on a fake page of the given main-area size; each toploader's box comes from the
   transform paint() writes (the 1.3 degree rest tilt is CSS and left out). The tab and pin stand 38 px above the sleeve. */
const cutLine = from => { const a = js.indexOf(from); assert.ok(a >= 0, from); return js.slice(a, js.indexOf('\n', a)); };
const cutTo = (from, to) => { const a = js.indexOf(from), b = js.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return js.slice(a, b); };
const wallSrc = () => [cutLine('const clamp='), cutLine('function hash('), cutLine('const TL_W='), cutTo('const WALL_CW=', '/* bring a toploader')].join('\n');
function wallAt(width, height, { n = 50, end = false } = {}) {
  const run = new Function('page', wallSrc() + ';layoutGrid();page.view={x:(page.cols-1)*page.cw/2,y:' + (end ? '1e9' : '-1e9') + ',z:page.zFit};paint();return page;');
  const cells = new Map();
  for (let i = 0; i < n; i++) cells.set('t' + i, { id: 't' + i, index: i, node: { style: {} }, t: '', o: '' });
  /* the floor: the first-card line's top (86 px up, about 21 px tall) less the 18 px gap */
  const P = run({ cells, width, height, floor: height - 125, smear: 0, smearX: 1, smearY: 0, sigil: { style: {} }, painted: '' });
  const boxes = [];
  for (const c of cells.values()) {
    const m = c.t.match(/^translate\((-?[\d.]+)px,(-?[\d.]+)px\) scale\(([\d.]+)\)$/);
    if (!m) continue;
    const k = +m[3], cx = +m[1] + 84, cy = +m[2] + 113;
    const box = { index: c.index, l: cx - 84 * k, r: cx + 84 * k, t: cy - 151 * k, b: cy + 113 * k };
    if (box.b > 0 && box.t < height) boxes.push(box);
  }
  return { P, boxes };
}
/* main-area sizes under the 64 px top bar for 1280x720, 1600x900, 1920x1080 and 2560x1440 windows */
const WIDTHS = [[1280, 656], [1600, 836], [1920, 1016], [2560, 1376]];

test('the wall fits the width: more columns on wider windows, toploaders scale, even side margins, nothing overlaps', () => {
  let cols = 0;
  for (const [w, h] of WIDTHS) {
    const { P, boxes } = wallAt(w, h);
    assert.ok(P.cols > cols, w + ': columns grow with the width (' + P.cols + ')'); cols = P.cols;
    const card = 168 * P.zFit;
    assert.ok(card >= 160 && card <= 240, w + ': toploader ' + card.toFixed(0) + ' px wide');
    assert.ok(boxes.length >= P.cols * 2, w + ': at least two rows in view');
    for (const b of boxes) assert.ok(b.l >= 0 && b.r <= w, w + ': toploader ' + b.index + ' inside the page');
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      assert.ok(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t, w + ': ' + a.index + ' and ' + b.index + ' overlap');
    }
    const left = Math.min(...boxes.map(b => b.l)), right = w - Math.max(...boxes.map(b => b.r));
    assert.ok(Math.abs(left - right) < 8, w + ': side margins ' + left.toFixed(1) + ' / ' + right.toFixed(1));
    assert.ok(left >= 20 && left <= 0.06 * w, w + ': side margin ' + left.toFixed(1));
    assert.ok(Math.min(...boxes.map(b => b.t)) >= 20, w + ': the first row\'s pins clear the top');
  }
});

test('panned to the end, the last row stops above the first-card line and the capsule', () => {
  for (const [w, h] of WIDTHS) {
    const { P, boxes } = wallAt(w, h, { end: true });
    const last = boxes.filter(b => Math.floor(b.index / P.cols) === P.rows - 1);
    assert.ok(last.length, w + ': the last row is in view');
    /* a filled toploader's title hangs 52 px under the sleeve */
    for (const b of last) assert.ok(b.b + 52 * P.zFit <= h - 125 + 0.5, w + ': last row bottom ' + (b.b + 52 * P.zFit).toFixed(1) + ' under the floor ' + (h - 125));
  }
});
