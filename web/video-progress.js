// SPDX-License-Identifier: GPL-3.0-or-later
/* 播放页的进度条：放过的、缓冲好的、哪几段有人说话、章节，和鼠标停在上面时那一刻的小图、台词、时间。
   小图只用已经到手的画面：放着的时候顺手留下经过的那几帧；片子就在这台电脑上时，鼠标停在哪里再另开一个不出声的播放器去取那一帧。
   网上的片子绝不为了小图多取一个字节，没留过的地方只写台词和时间。 */
import { attach } from './video-source.js';
import { clock } from './video-i18n.js';
import { textAt } from './video-cues.js';

const WIDE = 240, SPOTS = 240, MOST = 4 * 1024 * 1024, NEAR = 2, LINGER = 8000;

/* 小图的仓库：整部片子分成最多 240 格，一格一张，总共不超过 4 MB；满了先丢离眼下最远的 */
export function shelf({ spots = SPOTS, most = MOST } = {}) {
  let bytes = 0, step = 5; const kept = new Map();
  const at = seconds => Math.floor(seconds / step);
  return {
    size: () => bytes, count: () => kept.size,
    length(duration) { const next = Math.max(5, duration / spots); if (Math.abs(next - step) > 0.01) { kept.clear(); bytes = 0; step = next; } },
    has: seconds => kept.has(at(seconds)),
    put(seconds, blob) {
      if (!blob || blob.size > most) return;
      const key = at(seconds); bytes += blob.size - (kept.get(key)?.size || 0); kept.set(key, blob);
      while (bytes > most) { const far = [...kept.keys()].reduce((one, other) => Math.abs(other - key) > Math.abs(one - key) ? other : one); bytes -= kept.get(far).size; kept.delete(far); }
    },
    /* 那一格没有就看旁边两格 */
    near(seconds) { const key = at(seconds); for (let away = 0; away <= NEAR; away++) for (const one of [key - away, key + away]) if (kept.has(one)) return { key: one, blob: kept.get(one) }; return null; },
    clear() { kept.clear(); bytes = 0; }
  };
}

/* 有人说话的几段：隔得很近的接成一段 */
export function speech(cues, gap = 1) {
  const out = [];
  for (const { start, end } of cues) { const last = out.at(-1); if (last && start - last.end < gap) last.end = Math.max(last.end, end); else out.push({ start, end }); }
  return out;
}

/* read() 给眼下的 { duration, seconds, offset, cues, chapters, language, source, local } */
export function progress({ seek, track, tip, video, read, clear = () => 0, over = () => {}, signal }) {
  const store = shelf(), paper = track.getContext('2d'), picture = tip.querySelector('canvas'), ink = picture.getContext('2d');
  let talk = [], cuesSeen = null, grabbing = false, pointed = null, shownKey = null, spare = null, lingering = 0, wanted = null, fetching = false;

  function draw(done = null) {
    const { duration, seconds, offset, cues, chapters } = read(), box = track.getBoundingClientRect(), ratio = (window.devicePixelRatio || 1) * (box.height / 24 || 1), width = Math.round(box.width * (window.devicePixelRatio || 1)), height = Math.round(24 * ratio);
    if (!width || !height) return;
    if (track.width !== width || track.height !== height) { track.width = width; track.height = height; }
    if (cues !== cuesSeen) { cuesSeen = cues; talk = speech(cues); }
    const thick = Math.round((seek.matches(':hover,:focus-visible') ? 6 : 4) * ratio), top = Math.round((height - thick) / 2), x = time => duration ? Math.max(0, Math.min(1, time / duration)) * width : 0, now = done ?? seconds;
    paper.clearRect(0, 0, width, height);
    const edges = [0, ...chapters.map(one => one.start).filter(start => start > 1 && start < duration - 1).sort((a, b) => a - b), duration || 1], gap = 3 * ratio;
    edges.slice(0, -1).forEach((from, index) => {
      const left = x(from) + (index ? gap / 2 : 0), right = (duration ? x(edges[index + 1]) : width) - (index < edges.length - 2 ? gap / 2 : 0);
      const part = (a, b, color) => { const start = Math.max(left, a), end = Math.min(right, b); if (end > start) { paper.fillStyle = color; paper.fillRect(start, top, end - start, thick); } };
      paper.save(); paper.beginPath(); paper.roundRect(left, top, Math.max(1, right - left), thick, Math.min(thick / 2, (right - left) / 2)); paper.clip();
      part(left, right, 'rgba(255,255,255,.3)');
      for (let at = 0; at < video.buffered.length; at++) part(x(video.buffered.start(at)), x(video.buffered.end(at)), 'rgba(255,255,255,.3)');
      part(0, x(now), '#edb56e'); paper.restore();
    });
    /* 有人说话的地方在条子下面垫一道细线：看得出哪里是空的 */
    for (const one of talk) { const start = x(one.start + offset), end = x(one.end + offset); paper.fillStyle = end <= x(now) ? 'rgba(237,181,110,.72)' : 'rgba(255,255,255,.56)'; paper.fillRect(start, top + thick + 3 * ratio, Math.max(ratio, end - start), 2 * ratio); }
    if (thick > 4 * ratio || done !== null) { paper.fillStyle = '#fff'; paper.beginPath(); paper.arc(Math.max(7 * ratio, Math.min(width - 7 * ratio, x(now))), height / 2, 7 * ratio, 0, 7); paper.fill(); }
  }

  /* 放着的时候路过一格就留一张；一次只做一张，网页闲下来才做 */
  function pass() {
    const { duration, seconds } = read();
    if (!duration || grabbing || video.paused || video.seeking || video.readyState < 2 || document.hidden) return;
    store.length(duration); if (store.has(seconds)) return;
    grabbing = true;
    requestIdleCallback(() => void grab(video).then(blob => store.put(seconds, blob)).catch(() => {}).finally(() => { grabbing = false; }), { timeout: 1500 });
  }
  async function grab(from) {
    if (!from.videoWidth) return null;
    const small = await createImageBitmap(from, { resizeWidth: WIDE, resizeHeight: Math.round(WIDE * from.videoHeight / from.videoWidth), resizeQuality: 'medium' });
    const paper = new OffscreenCanvas(small.width, small.height); paper.getContext('2d').drawImage(small, 0, 0); small.close();
    return paper.convertToBlob({ type: 'image/jpeg', quality: 0.72 });
  }

  /* 片子就在硬盘上：另开一个取那一帧，同时只取一帧，鼠标移走一会儿就关掉 */
  async function fetchFrame(time) {
    const { source, local, duration } = read();
    wanted = time; if (!local || source?.kind !== 'file' || fetching || store.has(time)) return;
    fetching = true; store.length(duration);
    try {
      if (!spare || spare.source !== source) { drop(); const media = document.createElement('video'); media.muted = true; media.preload = 'auto'; spare = { media, source, attached: await attach(media, source, { start: time, onError: () => drop() }) }; if (signal.aborted) drop(); }
      while (spare && wanted !== null && !store.has(wanted)) {
        const { media } = spare, next = wanted; if (Math.abs(media.currentTime - next) > 0.3) spare.attached.seek(next);
        const until = Date.now() + 2500; while (spare && (media.seeking || media.readyState < 2) && Date.now() < until) await new Promise(done => setTimeout(done, 30));
        if (!spare || media.seeking || media.readyState < 2) break;
        store.put(next, await grab(media)); if (pointed !== null) void show(pointed);
      }
    } catch { /* 取不到就只写台词和时间 */ } finally { fetching = false; if (pointed === null) { clearTimeout(lingering); lingering = setTimeout(drop, LINGER); } }
  }
  function drop() { const old = spare; spare = null; old?.attached?.detach(); }

  async function show(time) {
    const found = store.near(time), box = tip.querySelector('.vp-thumb');
    box.hidden = !found; if (!found || found.key + ':' + found.blob.size === shownKey) return;
    const mine = shownKey = found.key + ':' + found.blob.size, bitmap = await createImageBitmap(found.blob);
    if (mine === shownKey) { picture.width = bitmap.width; picture.height = bitmap.height; ink.drawImage(bitmap, 0, 0); }
    bitmap.close(); settle();
  }
  /* 卡片贴着进度条放，碰到字幕就整张让到字幕上面，字幕不动；上面也放不下时先不要小图。
     换了一句话只往上让，不往下落：鼠标没动，卡片就别来回跳 */
  let lifted = 0;
  function settle(still = false) {
    if (tip.hidden) return;
    const by = track.getBoundingClientRect().height / 24 || 1, set = up => { tip.style.bottom = 32 + up / by + 'px'; return tip.getBoundingClientRect(); };
    let up = clear(set(0));
    if (up === null) { tip.querySelector('.vp-thumb').hidden = true; shownKey = null; up = clear(set(0)); }
    lifted = still ? Math.max(lifted, up || 0) : up || 0;
    const box = set(lifted); over(up === null ? box : null);
  }
  function point(event) {
    const { duration, offset, cues, chapters, language } = read(), box = seek.getBoundingClientRect();
    if (!duration) { tip.hidden = true; return; }
    const share = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)), time = pointed = share * duration, line = textAt(cues, time, offset).map(one => one.text).join(' ').replace(/\s*\n\s*/g, ' ');
    const words = tip.querySelector('p'), chapter = chapters.findLast(one => one.start <= time)?.title || '';
    words.textContent = line; words.lang = language; words.hidden = !line;
    tip.querySelector('time').textContent = clock(time); tip.querySelector('small span').textContent = chapter; tip.hidden = false; void show(time);
    const by = track.getBoundingClientRect().height / 24 || 1, half = tip.getBoundingClientRect().width / 2; tip.style.left = Math.max(half, Math.min(box.width - half, share * box.width)) / by + 'px'; settle();
    clearTimeout(lingering); void fetchFrame(time); draw(seek.matches(':active') ? time : null);
  }
  seek.addEventListener('pointermove', point, { signal });
  seek.addEventListener('pointerleave', () => { pointed = wanted = null; tip.hidden = true; over(null); draw(); clearTimeout(lingering); lingering = setTimeout(drop, LINGER); }, { signal });
  video.addEventListener('progress', () => draw(), { signal });
  new ResizeObserver(() => draw()).observe(track);
  signal.addEventListener('abort', () => { clearTimeout(lingering); drop(); store.clear(); });
  return { draw, pass, avoid: () => settle(true), clear() { drop(); store.clear(); shownKey = null; cuesSeen = null; }, store };
}
