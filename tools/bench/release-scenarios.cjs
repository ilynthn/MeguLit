// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Run inside the isolated WebView. A route name alone can change before the new content arrives.
async function firstScreen(route) {
  const query = selector => document.querySelector(selector);
  const unobstructed = () => {
    const dialog = query('dialog[open]');
    if (dialog?.open) throw Error('Main window covered by a dialog during ' + route + ': ' + (dialog.id || dialog.className));
  };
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
    unobstructed();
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
    unobstructed();
    const now = ready[route]();
    if (now && previous === now && now.getClientRects().length) break;
    previous = now;
  }
  return performance.now() - start;
}

function bindReplay(scenario) {
  const b = window.__megulitChinese;
  // A replay has no game HWND. Model the bridge's regionShown notification for
  // numbered hit-region reports only, after the next frame. Keep the real IPC.
  if (scenario === 'lines' || scenario === 'skip') {
    const forward = window.__megulitTranslateRequest;
    window.__megulitTranslateRequest = raw => {
      const result = forward(raw);
      const message = JSON.parse(raw);
      if (message.type === 'galHitRegions' && Number.isSafeInteger(message.seq) && message.seq > 0) {
        requestAnimationFrame(() => b.galStatus({type:'regionShown', seq:message.seq}));
      }
      return result;
    };
  }
  window.__megulitMode.set('translation');
  b.galLayout({clientX:0, clientY:0, clientWidth:1600, clientHeight:900, readerX:200,
    readerY:640, readerWidth:1100, readerHeight:200, workBottom:900});
  b.galStatus({bound:true, hookActive:true, dialogVisible:true, interfaceMode:'translation'});
  if (scenario === 'skip') b.galStatus({type:'readerInput',skipHeld:true});
  document.body.classList.add('megulit-gal-bound');
}

// The same sequence and text must reach the actual reader. Do not count a stale sentence.
async function replay(count, offset, budget) {
  const lines = ['窓の外では桜の花が咲いている。', '今日は学校へ行きます。', '彼女は笑って空を見上げた。'];
  const times = [], start = performance.now();
  // Start inside a frame. An instant Ctrl reveal can then be verified on the next one.
  await new Promise(requestAnimationFrame);
  for (let i = offset; i < offset + count && performance.now() - start < budget; i++) {
    const text = lines[i % lines.length] + '　' + (i + 1), seq = i + 1000;
    const t = performance.now();
    window.__megulitChinese.galStatus({hookSourceOrigin:'live', hookSource:text, hookSequence:seq});
    let previous;
    for (;;) {
      const elapsed = performance.now() - t;
      const el = document.querySelector('.megulit-hook-reader .sentence-text');
      // hook-reader inserts even the pending characters synchronously. Wait for the
      // same visible glyph across a frame boundary so the compositor can present it.
      const glyph = el?.dataset.sequence === String(seq) && el.querySelector('.char-token');
      const visible = glyph && glyph.textContent === text[0] &&
        !glyph.classList.contains('megulit-typewriter-pending') &&
        glyph.checkVisibility({opacityProperty:true, visibilityProperty:true});
      if (visible && previous === glyph) {
        times.push(elapsed);
        break;
      }
      previous = visible ? glyph : null;
      if (elapsed > 5000) throw Error('No reader text at sequence ' + seq);
      await new Promise(requestAnimationFrame);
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
