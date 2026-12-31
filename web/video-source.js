// SPDX-License-Identifier: GPL-3.0-or-later
/* 把服务给的地址接到一个 <video> 上。三种：文件（浏览器自己按 Range 读）、HLS（用到时才加载 hls.js）、
   边转边播（服务用 ffmpeg 从某一秒开始吐 fMP4，这里接进 MediaSource；拖到没缓冲的地方就从那一秒重新要）。
   attach 返回 { seek(秒), duration(), detach() }。onText 给出 HLS 清单里自带的字幕。 */

const AHEAD = 60, BEHIND = 30;

export async function attach(media, source, { start = 0, language = 'ja', onError = () => {}, onText = () => {}, onAudio = () => {} } = {}) {
  media.crossOrigin = 'anonymous';
  if (source.kind === 'hls') return hls(media, source, { start, language, onError, onText, onAudio });
  if (source.kind === 'convert') return converted(media, source, { start, onError });
  const failed = () => onError(media.error?.code);
  media.addEventListener('error', failed);
  media.src = source.url;
  if (start > 0) media.currentTime = start;
  return { seek: time => { media.currentTime = time; }, duration: () => Number.isFinite(media.duration) ? media.duration : source.duration || 0,
    detach() { media.removeEventListener('error', failed); media.removeAttribute('src'); media.load(); } };
}

async function hls(media, source, { start, language, onError, onText, onAudio }) {
  const { default: Hls } = await import('./vendor/hls/hls.min.mjs');
  const player = new Hls({ workerPath: new URL('./vendor/hls/hls.worker.js', import.meta.url).href, startPosition: start || -1, renderTextTracksNatively: false, maxBufferLength: AHEAD, maxMaxBufferLength: 90, maxBufferSize: 60e6, backBufferLength: BEHIND });
  let recovered = 0;
  player.on(Hls.Events.ERROR, (_, data) => {
    if (!data.fatal) return;
    if (data.type === Hls.ErrorTypes.MEDIA_ERROR && recovered++ < 2) { player.recoverMediaError(); return; }
    onError();
  });
  /* 清单里的语言写法不一（en、eng、en-US）：先归成一种再比 */
  const plain = tag => { try { return new Intl.Locale(tag).language; } catch { return ''; } }, wanted = list => list.findIndex(one => plain(one.lang) === language);
  player.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_, data) => {
    const at = wanted(data.audioTracks);
    if (at > 0) player.audioTrack = at;
    onAudio({ tracks: data.audioTracks.map((one, index) => ({ id: index, label: one.name, language: one.lang || '', plays: true })), chosen: Math.max(0, at), pick: index => { player.audioTrack = index; } });
  });
  player.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (_, data) => { const at = Math.max(0, wanted(data.subtitleTracks)); if (data.subtitleTracks.length) player.subtitleTrack = at; });
  player.on(Hls.Events.CUES_PARSED, (_, data) => { if (data.type === 'subtitles') onText(data.cues.map(cue => ({ start: cue.startTime, end: cue.endTime, text: cue.text.replace(/<[^>]+>/g, '') })), plain(player.subtitleTracks[player.subtitleTrack]?.lang)); });
  player.loadSource(source.url);
  player.attachMedia(media);
  return { seek: time => { media.currentTime = time; }, duration: () => Number.isFinite(media.duration) ? media.duration : 0, detach() { player.destroy(); media.removeAttribute('src'); media.load(); } };
}

/* 初始化段里写着编码参数；MediaSource 要一个写全的 codecs */
export function codecsOf(bytes) {
  const text = new TextDecoder('latin1').decode(bytes), hex = value => value.toString(16).padStart(2, '0'), out = [];
  const avc = text.indexOf('avcC'), hevc = text.indexOf('hvcC');
  if (avc > 0) out.push('avc1.' + [5, 6, 7].map(at => hex(bytes[avc + at])).join(''));
  else if (hevc > 0) out.push(`hvc1.${bytes[hevc + 5] & 31}.${(bytes[hevc + 5] & 31) === 2 ? 4 : 6}.L${bytes[hevc + 16]}.B0`);
  if (text.includes('mp4a')) out.push('mp4a.40.2');
  return out.join(',');
}
async function converted(media, source, { start, onError }) {
  const stage = new MediaSource(), address = URL.createObjectURL(stage);
  media.src = address;
  await new Promise(done => stage.addEventListener('sourceopen', done, { once: true }));
  let buffer = null, abort = null, alive = true, wake = null;
  const settled = () => buffer.updating ? new Promise(done => buffer.addEventListener('updateend', done, { once: true })) : null;
  const buffered = time => { for (let at = 0; at < media.buffered.length; at++) if (media.buffered.start(at) - 0.3 <= time && media.buffered.end(at) > time + 0.2) return media.buffered.end(at); return 0; };
  const nudge = () => { wake?.(); wake = null; };
  async function run(from) {
    abort?.abort();
    const control = abort = new AbortController(), mine = () => alive && abort === control;
    try {
      const answer = await fetch(`${source.url}/${Math.max(0, Math.round(from * 1000))}`, { signal: control.signal });
      if (!answer.ok) throw Error('VIDEO_CONVERT_FAILED');
      const reader = answer.body.getReader();
      let head = new Uint8Array(0), first = true;
      for (;;) {
        const { value, done } = await reader.read();
        if (!mine()) return;
        if (done) break;
        let part = value;
        if (first) {
          /* 开头段（ftyp + moov）收齐了才知道是什么编码 */
          const joined = new Uint8Array(head.length + value.length); joined.set(head); joined.set(value, head.length); head = joined;
          if (new TextDecoder('latin1').decode(head).indexOf('moof') < 0) continue;
          first = false; part = head;
          if (buffer) { await settled(); if (!mine()) return; buffer.abort(); buffer.remove(0, Infinity); await settled(); if (!mine()) return; }
          else { buffer = stage.addSourceBuffer(`video/mp4; codecs="${codecsOf(head)}"`); if (source.duration) stage.duration = source.duration; }
        }
        buffer.appendBuffer(part); await settled();
        if (!mine()) return;
        while (mine() && (buffered(media.currentTime) || media.currentTime) - media.currentTime > AHEAD) await new Promise(done => { wake = done; setTimeout(done, 1000); });
        if (!mine()) return;
        if (media.currentTime > BEHIND * 2 && media.buffered.length && media.buffered.start(0) < media.currentTime - BEHIND * 2) { buffer.remove(0, media.currentTime - BEHIND); await settled(); }
      }
      if (mine() && first) throw Error('VIDEO_CONVERT_FAILED');
      if (mine() && stage.readyState === 'open') stage.endOfStream();
    } catch (error) { if (mine() && error?.name !== 'AbortError') onError(); }
  }
  const moved = () => { nudge(); if (!buffered(media.currentTime)) void run(media.currentTime); };
  media.addEventListener('seeking', moved);
  media.addEventListener('timeupdate', nudge);
  void run(start);
  if (start > 0) media.addEventListener('loadedmetadata', () => { media.currentTime = start; }, { once: true });
  return { seek: time => { media.currentTime = time; }, duration: () => source.duration || 0,
    detach() { alive = false; abort?.abort(); nudge(); media.removeEventListener('seeking', moved); media.removeEventListener('timeupdate', nudge); media.removeAttribute('src'); media.load(); URL.revokeObjectURL(address); } };
}

/* 这台电脑解得了什么：服务按它决定原样给还是转 */
export function abilities() {
  const can = type => typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported(type);
  return { hevc: can('video/mp4; codecs="hvc1.1.6.L120.B0"') && can('video/mp4; codecs="hvc1.2.4.L120.B0"'), av1: can('video/mp4; codecs="av01.0.08M.10"') };
}
