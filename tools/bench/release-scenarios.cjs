// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Run inside the isolated WebView. A route name alone can change before the new content arrives.
async function firstScreen(route) {
  const query = selector => document.querySelector(selector);
  let game;
  const ready = {
    boot: () => window.__MEGULIT_READY__ && query('#main[data-route=home] .hd') && query('button[data-route=library]:enabled'),
    library: () => query('#main[data-route=library] .lm-side [data-open-game]'),
    detail: () => query('.lm-detail')?.dataset.id === game &&
      query('.lm-detail .dh-title')?.textContent.trim() && query('.lm-detail .work-meta .dh-stats'),
    home: () => query('#main[data-route=home] .hd')
  };
  const start = performance.now();
  if (route !== 'boot') {
    const target = route === 'detail'
      ? [...document.querySelectorAll('.lm-side [data-open-game]')].find(el => el.dataset.openGame !== query('.lm-detail')?.dataset.id)
      : query('button[data-route=' + route + ']');
    if (!target) throw Error('Missing action for ' + route);
    game = target.dataset.openGame;
    target.click();
  }
  // During library enrichment a transient layout may be replaced before it is
  // presented. Require the same populated element on two consecutive frames.
  let previous;
  for (;;) {
    if (performance.now() - start > 8000) throw Error('No first screen for ' + route + ' on ' + query('#main')?.dataset.route);
    await new Promise(requestAnimationFrame);
    const now = ready[route]();
    if (now && previous === now && now.getClientRects().length) break;
    previous = now;
  }
  return performance.now() - start;
}

function bindReplay() {
  const b = window.__megulitChinese;
  window.__megulitMode.set('translation');
  b.galLayout({clientX:0, clientY:0, clientWidth:1600, clientHeight:900, readerX:200,
    readerY:640, readerWidth:1100, readerHeight:200, workBottom:900});
  b.galStatus({bound:true, hookActive:true, dialogVisible:true, interfaceMode:'translation'});
  document.body.classList.add('megulit-gal-bound');
}

// The same sequence and text must reach the actual reader. Do not count a stale sentence.
async function replay(count, offset, budget) {
  const lines = ['窓の外では桜の花が咲いている。', '今日は学校へ行きます。', '彼女は笑って空を見上げた。'];
  const times = [], start = performance.now();
  for (let i = offset; i < offset + count && performance.now() - start < budget; i++) {
    const text = lines[i % lines.length] + '　' + (i + 1), seq = i + 1000;
    const t = performance.now();
    window.__megulitChinese.galStatus({hookSourceOrigin:'live', hookSource:text, hookSequence:seq});
    for (;;) {
      await new Promise(requestAnimationFrame);
      const elapsed = performance.now() - t;
      const el = document.querySelector('.megulit-hook-reader .sentence-text');
      if (el?.dataset.sequence === String(seq) && el.textContent.includes(text.slice(0, 1))) {
        times.push(elapsed);
        break;
      }
      if (elapsed > 5000) throw Error('No reader text at sequence ' + seq);
    }
  }
  return times;
}

// Use the same toggle as the native hotkey, including its debounce and actual leave transition.
async function menu() {
  const toggle = () => window.__megulitChinese.toggleGalMenu();
  const dialog = () => document.querySelector('.megulit-cn-dialog[open]:not([data-leaving])');
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  toggle();
  await pause(210);
  if (!dialog()) throw Error('Alt+T did not open');
  toggle();
  const t = performance.now();
  do {
    await pause(40);
    if (performance.now() - t > 3000) throw Error('Alt+T did not close');
  } while (document.querySelector('.megulit-cn-dialog[open],.megulit-cn-dialog[data-leaving]') || performance.now() - t < 200);
}

module.exports = {firstScreen, bindReplay, replay, menu};
