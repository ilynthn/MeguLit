// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-15 (owner: 所有拉条的菱形缩小，含 Alt+T): the launcher's and the Alt+T menu's slider diamonds are painted smaller
   while the thumb box, which is what the pointer grabs, keeps its size. Both sliders are rendered in a headless Edge with the
   stylesheets their pages really load (every stylesheet of web/index.html; the reader page's links plus the polish.js and
   controls-b.js modules that style its sliders), and measured from the screen:
   - the painted diamond: pixels that differ both from the slider at 0 and from it at 100 (the thumb is elsewhere in both,
     and on either side of the thumb the rail looks the same as in one of them), so the rail and the backdrop drop out;
   - the thumb box: the diamond's centre travels input width − thumb width between 0 and 100;
   - the grab area: pressing 6px to the right of the thumb's centre must pick the thumb up, not jump the value.
   A selector that stops matching, or another rule winning, paints a different thumb and fails the size checks. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { findBrowser, launch } = require('../services/cardinal/cdp.cjs');

const web = path.join(__dirname, '..', 'web');
const ORIGIN = 'https://slider.invalid';
const SCALE = 4;
const WIDTH = 300;
const links = (html, base) => [...html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g)].map(m => base + m[1]);
const page = {
  launcher: {
    url: ORIGIN + '/slider-test.html',
    html: () => '<!doctype html><html lang="zh-CN" data-theme="dark"><head><meta charset="utf-8">' +
      links(fs.readFileSync(path.join(web, 'index.html'), 'utf8'), '').map(f => `<link rel="stylesheet" href="${f}">`).join('') +
      `</head><body><main class="main" style="padding:48px"><input type="range" id="probe" min="0" max="100" value="50" style="width:${WIDTH}px"></main></body></html>`,
  },
  altT: {
    url: ORIGIN + '/reader/slider-test.html',
    html: () => '<!doctype html><html lang="zh-CN" class="megulit-ready"><head><meta charset="utf-8">' +
      links(fs.readFileSync(path.join(web, 'reader', 'index.html'), 'utf8'), '').map(f => `<link rel="stylesheet" href="${f}">`).join('') +
      '<script src="modules/polish.js"></script><script src="modules/controls-b.js"></script>' +
      `</head><body><dialog class="megulit-cn-dialog" open style="inset:24px auto auto 24px;margin:0;padding:24px"><input type="range" id="probe" min="0" max="100" value="50" style="width:${WIDTH}px"></dialog></body></html>`,
  },
};

const serve = url => {
  const u = new URL(url);
  if (u.origin !== ORIGIN) return 'abort';
  for (const p of Object.values(page)) if (url === p.url) return { headers: { 'content-type': 'text/html; charset=utf-8' }, body: p.html() };
  const file = path.resolve(web, '.' + decodeURIComponent(u.pathname));
  if (!file.startsWith(web + path.sep) || !fs.existsSync(file)) return 'abort';
  const type = file.endsWith('.css') ? 'text/css' : file.endsWith('.js') ? 'text/javascript' : 'application/octet-stream';
  return { body: fs.readFileSync(file), headers: { 'content-type': type } };
};

const settle = p => p.evaluate(() => document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 320))))));
const setValue = (p, v) => p.evaluate(v => { const s = document.getElementById('probe'); s.value = v; s.dispatchEvent(new Event('input', { bubbles: true })); return s.value; }, v);
/* the input's content box: the thumb travels inside it (the launcher's inputs carry padding and a border) */
const box = p => p.evaluate(() => {
  const s = document.getElementById('probe'), r = s.getBoundingClientRect(), cs = getComputedStyle(s), n = k => parseFloat(cs[k]) || 0;
  const left = n('paddingLeft') + n('borderLeftWidth'), right = n('paddingRight') + n('borderRightWidth');
  return { x: r.x + left, y: r.y, width: r.width - left - right, height: r.height };
});
const shot = async (p, clip) => (await p.c.send('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: SCALE } })).data;
const mouse = (p, type, x, y) => p.c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });

/* bounding box (page CSS px) of the pixels where `here` differs from both references; with `rail`, the rows within 3px of the
   rail are left out of the horizontal extent (at the ends, the rail beside the thumb differs from both references) */
const diamond = (p, clip, here, empty, full, rail) => p.evaluate(async ({ clip, here, empty, full, scale, rail }) => {
  const pixels = async png => {
    const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    return { w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data };
  };
  const [a, b, f] = await Promise.all([pixels(here), pixels(empty), pixels(full)]);
  const far = (x, y, i) => Math.abs(x.d[i] - y.d[i]) + Math.abs(x.d[i + 1] - y.d[i + 1]) + Math.abs(x.d[i + 2] - y.d[i + 2]) > 60;
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) {
    const i = (y * a.w + x) * 4;
    if (!far(a, b, i) || !far(a, f, i)) continue;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (rail && Math.abs(y - a.h / 2) <= 3 * scale) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x;
  }
  if (x1 < 0) return null;
  const left = clip.x + x0 / scale, right = clip.x + (x1 + 1) / scale, top = clip.y + y0 / scale, bottom = clip.y + (y1 + 1) / scale;
  return { width: right - left, height: bottom - top, cx: (left + right) / 2, cy: (top + bottom) / 2 };
}, { clip, here, empty, full, scale: SCALE, rail });

/* paints the thumb at `value` and measures it against two values that put the thumb well away from the clip: 0 and 100 for
   the middle (the rail beside the thumb then matches one of them), 50 and the far end for an end */
async function measure(p, value) {
  const r = await box(p);
  const [one, two] = value === 50 ? [0, 100] : [50, 100 - value];
  await setValue(p, one); await settle(p);
  /* a 32px square around where a 15px thumb's centre sits; the old 21px diamonds fit in it too */
  const cx = r.x + 7.5 + ((r.width - 15) * value) / 100;
  const clip = { x: cx - 16, y: r.y + r.height / 2 - 16, width: 32, height: 32 };
  const empty = await shot(p, clip);
  await setValue(p, two); await settle(p);
  const full = await shot(p, clip);
  await setValue(p, value); await settle(p);
  const here = await shot(p, clip);
  if (process.env.MEGULIT_SHOT_DIR) { fs.mkdirSync(process.env.MEGULIT_SHOT_DIR, { recursive: true }); for (const [k, png] of Object.entries({ empty, full, here })) fs.writeFileSync(path.join(process.env.MEGULIT_SHOT_DIR, `${p.tag || 'slider'}-${value}-${k}.png`), Buffer.from(png, 'base64')); }
  return diamond(p, clip, here, empty, full, value !== 50);
}

for (const [name, label] of [['launcher', 'the launcher (settings and other pages)'], ['altT', 'the Alt+T menu']]) {
  test(`${label}: the slider diamond is painted at 9px in a thumb box that still grabs as before`, { skip: !findBrowser() && 'no Edge / Chrome' }, async t => {
    const browser = await launch({ viewport: { width: 640, height: 360 } });
    t.after(() => browser.close());
    const p = browser.page;
    p.route(serve);
    p.tag = name;
    await p.goto(page[name].url);
    await mouse(p, 'mouseMoved', 600, 340);
    await settle(p);

    const problems = [];
    const diag = 9 * Math.SQRT2;
    const mid = await measure(p, 50);
    if (!mid) problems.push('no thumb painted');
    else {
      /* a 9px square turned 45° is about 12.7px corner to corner; the old 15px / 14px diamonds were 21px / 20px */
      if (Math.abs(mid.height - diag) > 1.5) problems.push(`the diamond is ${mid.height.toFixed(2)}px tall, not ${diag.toFixed(1)}px (9px turned 45°)`);
      if (Math.abs(mid.width - diag) > 1.5) problems.push(`the diamond is ${mid.width.toFixed(2)}px wide, not ${diag.toFixed(1)}px`);
    }

    /* the thumb box: its centre travels (input width − thumb width) from 0 to 100 */
    const lo = await measure(p, 0), hi = await measure(p, 100), r = await box(p);
    if (!lo || !hi) problems.push('thumb not found at the ends');
    else {
      const thumb = r.width - (hi.cx - lo.cx);
      if (Math.abs(thumb - 15) > 0.75) problems.push(`the thumb box is ${thumb.toFixed(2)}px wide, not 15px (the grab box must not shrink)`);
    }

    /* the grab area: pressing 6px right of the diamond's centre (outside the 9px diamond, inside the 15px box) picks the thumb
       up, so the value stays where it was until the pointer moves */
    if (mid) {
      await setValue(p, 50); await settle(p);
      await mouse(p, 'mouseMoved', mid.cx + 6, mid.cy);
      await mouse(p, 'mousePressed', mid.cx + 6, mid.cy);
      const pressed = Number(await p.evaluate(() => document.getElementById('probe').value));
      await mouse(p, 'mouseMoved', mid.cx + 6 + 60, mid.cy);
      const dragged = Number(await p.evaluate(() => document.getElementById('probe').value));
      await mouse(p, 'mouseReleased', mid.cx + 6 + 60, mid.cy);
      if (pressed !== 50) problems.push(`pressing 6px off the thumb's centre jumped the value to ${pressed}: the grab area shrank`);
      if (dragged <= pressed + 10) problems.push(`dragging the picked-up thumb 60px right left the value at ${dragged}`);
    }

    /* hover and press only recolour the same diamond (hover may scale it, but the clear border is never painted back in) */
    if (mid) {
      await mouse(p, 'mouseMoved', mid.cx, mid.cy); await settle(p);
      const hover = await measure(p, 50);
      if (hover && hover.height > diag * 1.3 + 1.5) problems.push(`hovered, the diamond grows to ${hover.height.toFixed(2)}px tall`);
    }
    assert.deepEqual(problems, []);
  });
}
