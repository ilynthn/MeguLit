// SPDX-License-Identifier: GPL-3.0-or-later
/* 跑在用户打开的网页里（video_web.rs，每个框架各一份）：读网页自己的字幕和播放进度，对哪个网页都一样。
   两条路：浏览器标准的字幕轨（textTracks）；网页自己画在画面上的字幕，按「叠在画面下半部、名字里写着字幕、随着播放在变」来认。
   都没有就什么也不给，由右边那一栏照实说。不改网页的样子，不碰登录、版权保护和请求。 */
(() => {
  'use strict';
  if (window.__megulitCaptions) return;
  const TAG = 'megulit-captions', top = window.top === window, CUES = 5000, LONG = 500;
  /* 每个网页窗口一个随机口令，由 video_web.rs 填进来，网页自己的代码看不到。框架之间传字幕靠它认人：没有口令的消息一律不看 */
  const KEY = '__MEGULIT_KEY__';
  const NAMED = '[class*="caption" i],[class*="subtitle" i],[class*="cue" i],[id*="caption" i],[id*="subtitle" i],[data-testid*="caption" i],[data-testid*="subtitle" i]';
  const word = (value, size) => String(value ?? '').slice(0, size);
  const plain = text => word(text, LONG * 4).replace(/<[^<>]*>/g, '').replace(/&(amp|lt|gt|nbsp|lrm|rlm);/g, (_, name) => ({ amp: '&', lt: '<', gt: '>', nbsp: ' ' })[name] || '').replace(/[^\S\n]+/g, ' ').trim().slice(0, LONG);
  let video = null, chosen = '', version = 0, print = '', cues = [], line = '', heard = new Map();

  const box = node => node.getBoundingClientRect();
  function largest() {
    let best = null, size = 0;
    for (const one of document.querySelectorAll('video')) { const area = box(one).width * box(one).height * (one.paused ? 1 : 4); if (area > size && one.readyState > 0) { best = one; size = area; } }
    return best;
  }
  const texts = () => [...video.textTracks].map((track, at) => ({ track, id: String(at) })).filter(({ track }) => track.kind === 'subtitles' || track.kind === 'captions');
  function pick(list) {
    return list.find(one => one.id === chosen) || list.find(one => one.track.mode === 'showing') || list.find(one => /^ja/i.test(one.track.language)) || list[0];
  }
  function follow(one) {
    /* 关着的轨道不会读内容；改成 hidden 只读不画，网页自己的显示不变 */
    if (one.track.mode === 'disabled') one.track.mode = 'hidden';
    const all = one.track.cues, now = [one.id, all?.length || 0, all?.[all.length - 1]?.endTime || 0].join('|');
    if (now === print) return;
    print = now; cues = [];
    for (let at = Math.max(0, (all?.length || 0) - CUES); at < (all?.length || 0); at++) { const cue = all[at], text = plain(cue.text); if (text) cues.push({ start: cue.startTime, end: Number.isFinite(cue.endTime) ? cue.endTime : cue.startTime + 10, text }); }
    version++;
  }
  /* 画在画面上的字：菜单、按钮、整块面板都不算 */
  function drawn() {
    const screen = box(video), found = new Map();
    for (const node of [...document.querySelectorAll(NAMED)].slice(0, 400)) {
      if (node.closest('button,a,[role=menu],[role=menuitem],[role=button],[role=dialog],select,label,nav') || node.querySelector('button,a,input,select,video')) continue;
      const area = box(node), text = (node.innerText || '').trim(), middle = area.top + area.height / 2;
      if (!text || text.length > LONG || text.split('\n').length > 4 || !area.width || middle < screen.top + screen.height * 0.4 || area.bottom > screen.bottom + 40 || area.right < screen.left || area.left > screen.right) continue;
      if (node.checkVisibility && !node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      /* 一层套一层的只留最外面那层 */
      if ([...found.keys()].some(other => other.contains(node))) continue;
      found.set(node, text);
    }
    return [...found].map(([node, text]) => ({ key: node.tagName + '.' + word(node.className?.baseVal ?? node.className, 200), text }));
  }
  function read() {
    video = largest();
    if (!video) return null;
    const list = texts(), one = pick(list);
    if (one) follow(one);
    line = '';
    if (!one || !cues.length) {
      const now = drawn();
      /* 第一次见到的可能只是个写着「字幕」的角标：同一处换过内容才认 */
      for (const { key, text } of now) { const had = heard.get(key) || new Set(); if (had.size < 3) had.add(text); heard.set(key, had); if (had.size > 1) line = [line, plain(text)].filter(Boolean).join('\n').slice(0, LONG); }
      if (heard.size > 200) heard = new Map();
    }
    return { area: box(video).width * box(video).height, time: video.currentTime, duration: Number.isFinite(video.duration) ? video.duration : 0, paused: video.paused,
      tracks: list.map(({ track, id }) => ({ id, language: word(track.language, 20), label: word(track.label, 100) })).slice(0, 60), pick: one?.id || '', version, kind: cues.length ? 'track' : line ? 'page' : '', line };
  }
  function act(name, value) {
    if (!video) return;
    if (name === 'pause') video.pause();
    if (name === 'play') void video.play()?.catch(() => {});
    if (name === 'seek' && Number.isFinite(value)) video.currentTime = Math.max(0, value);
    if (name === 'track') { chosen = String(value); print = ''; }
  }

  if (!top) {
    /* 视频常在内嵌的框架里：把读到的交给最外面那一层 */
    let sent = -1;
    setInterval(() => { const state = read(); if (!state) return; window.top.postMessage({ [TAG]: { ...state, ...(state.version !== sent ? { cues } : {}) }, key: KEY }, '*'); sent = state.version; }, 250);
    addEventListener('message', event => { if (event.source === window.top && event.data?.[TAG + '-tell']) { const { name, value } = event.data[TAG + '-tell']; if (name === 'again') sent = -1; else act(name, value); } });
    return;
  }
  const frames = new Map();
  let from = null, told = '', serial = 0;
  addEventListener('message', event => {
    if (event.data?.key !== KEY) return;
    /* 这里比网页的代码先登记：带口令的消息到此为止，网页自己的监听收不到，口令不会漏出去 */
    event.stopImmediatePropagation();
    const state = event.data[TAG];
    if (!state || typeof state !== 'object' || !event.source || event.source === window) return;
    if (!frames.has(event.source) && frames.size >= 20) return;
    /* 整集字幕只在变了的时候送来：卡过一阵、被当成走了的框架再回来，要它重新送一遍 */
    if (!frames.has(event.source) && !Array.isArray(state.cues)) { event.source.postMessage({ [TAG + '-tell']: { name: 'again' } }, '*'); return; }
    frames.set(event.source, { cues: Array.isArray(state.cues) ? state.cues.slice(0, CUES) : frames.get(event.source)?.cues || [], state, at: Date.now() });
  });
  Object.defineProperty(window, '__megulitCaptions', { value: Object.freeze({
    read(had) {
      const own = read();
      let best = own, lines = cues; from = null;
      for (const [frame, one] of frames) { if (frame.closed || Date.now() - one.at > 3000) { frames.delete(frame); continue; } if (!best || (Number(one.state.area) || 0) * (one.state.paused ? 1 : 4) > best.area * (best.paused ? 1 : 4)) { best = one.state; lines = one.cues; from = frame; } }
      const title = word(document.title, 200);
      if (!best) return { state: 'none', title };
      /* 换了框架或轨道，版本号都要变 */
      const now = [from ? [...frames.keys()].indexOf(from) : -1, best.version, best.pick].join('|'); if (now !== told) { told = now; serial++; }
      const { area, ...rest } = best;
      return { ...rest, state: 'video', title, version: serial, ...(serial !== had ? { cues: lines } : {}) };
    },
    tell(name, value) { if (from) from.postMessage({ [TAG + '-tell']: { name, value } }, '*'); else act(name, value); return true; }
  }) });
})();
