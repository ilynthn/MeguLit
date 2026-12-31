// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 贴进来的是网页时，请 yt-dlp（component.cjs）认出里面的视频，拿到播放地址和字幕地址后走和直链一样的路。
   只问信息，不下载视频；不带 cookie，不读用户的配置和插件，带数字版权保护的不碰。一次只跑一个，限内存、限时、限输出。
   网址和它返回的地址不写日志、不进报错；返回的地址一律当不可信的，连接时照样不许指向本机和局域网（link.cjs）。 */
const { collect } = require('./contained.cjs');
const component = require('./component.cjs');
const link = require('./link.cjs');

const LIMITS = { memory: 700, limit: 12 * 1024 * 1024, time: 60000 }, ENTRIES = 30, KEEP = 5 * 60 * 1000;
const args = url => ['-J', '--ignore-config', '--no-config-locations', '--no-plugin-dirs', '--no-remote-components', '--no-cookies', '--no-cache-dir', '--no-exec', '--no-update', '--no-warnings', '--no-check-formats', '--color', 'never',
  '--flat-playlist', '--playlist-items', `1:${ENTRIES}`, '--socket-timeout', '15', '--retries', '1', '--extractor-retries', '1', '--no-js-runtimes', '--js-runtimes', 'node:' + process.execPath, '--', url];

/* yt-dlp 说的原因归成几种；原文里常带网址，不往外传 */
function complaint(text) {
  if (/DRM/.test(text)) return 'VIDEO_PAGE_DRM';
  if (/not available in your (country|region|location)|geo.?restrict/i.test(text)) return 'VIDEO_PAGE_REGION';
  if (/log ?in|sign in|cookies|account|members?.only|private|subscri|password/i.test(text)) return 'VIDEO_PAGE_LOGIN';
  if (/timed out|getaddrinfo|resolve host|connection|network|SSL|certificate/i.test(text)) return 'VIDEO_LINK_OFFLINE';
  if (/HTTP Error 429|HTTP Error 5\d\d/i.test(text)) return 'VIDEO_LINK_BUSY';
  if (/HTTP Error (404|410)|unavailable|removed|deleted|no longer|does not exist/i.test(text)) return 'VIDEO_PAGE_GONE';
  return 'VIDEO_PAGE_UNKNOWN';
}

const text = (value, size) => typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]+/g, ' ').trim().slice(0, size) : '';
const web = (value, base) => { try { return link.clean(new URL(value, base).href); } catch { return ''; } };
const number = value => Number.isFinite(value) && value > 0 ? value : 0;
const spoken = value => value && value !== 'none';
const array = value => Array.isArray(value) ? value : [];

function subtitles(info) {
  const pick = (group, automatic) => Object.entries(group && typeof group === 'object' ? group : {}).slice(0, 400).flatMap(([language, files]) => {
    if (!/^[a-z]{2,3}([-_][a-z0-9]+)*$/i.test(language) || automatic && !/^ja\b/i.test(language)) return [];
    const file = ['vtt', 'srt', 'ass'].map(ext => array(files).find(one => one?.ext === ext && web(one.url))).find(Boolean);
    return file ? [{ language: language.toLowerCase(), label: text(file.name, 80) || language, href: web(file.url), automatic }] : [];
  });
  const made = pick(info.subtitles, false), heard = pick(info.automatic_captions, true).sort((a, b) => /orig/.test(b.language) - /orig/.test(a.language)).slice(0, 1);
  return [...made.slice(0, 40), ...heard];
}
/* 挑能放的：整份 HLS 清单最好（清晰度自己会换）；其次画面和声音分开的 mp4；最后是合在一起的单个文件 */
function streams(info) {
  const all = array(info.formats).slice(0, 2000).filter(one => one && typeof one === 'object' && !one.has_drm);
  if (!all.length && web(info.url)) all.push(info);
  const base = one => ({ client: null, bandwidth: number(one.tbr) * 1000, width: number(one.width), height: number(one.height) });
  const hls = all.filter(one => /^m3u8/.test(one.protocol || '')), master = hls.map(one => web(one.manifest_url)).find(Boolean);
  if (master || hls.length && web(hls.at(-1).url)) return [{ label: '', kind: 'hls', type: 'application/vnd.apple.mpegurl', href: master || web(hls.filter(one => spoken(one.vcodec) && spoken(one.acodec)).at(-1)?.url || hls.at(-1).url) }];
  const parts = one => {
    const list = array(one.fragments);
    if (!list.length) return /^https?$/.test(one.protocol || '') && web(one.url) ? { href: web(one.url) } : null;
    const rows = list.slice(0, 20000).map((piece, index) => ({ href: web(piece?.url || piece?.path, one.fragment_base_url || undefined), seconds: index ? number(piece?.duration) : 0 }));
    return rows.length > 1 && !list[0].duration && rows.every((row, index) => row.href && (!index || row.seconds)) ? { parts: rows } : null;
  };
  const track = one => { const found = /^(mp4|m4a)$/.test(one.ext || '') && parts(one); return found ? { ...base(one), ...found, codec: text(spoken(one.vcodec) ? one.vcodec : one.acodec, 40), language: text(one.language, 20).toLowerCase(), preference: Number(one.language_preference) || 0 } : null; };
  /* 没写编码的直链（只知道是个 mp4）：写明 none 的才是没有画面或没有声音 */
  const both = one => spoken(one.vcodec) && spoken(one.acodec) || !one.vcodec && !one.acodec && /^(mp4|m4v|mov|webm|mkv)$/.test(one.ext || '');
  const whole = all.filter(one => both(one) && !one.fragments && /^https?$/.test(one.protocol || '') && web(one.url)).sort((a, b) => number(b.height) - number(a.height));
  const pictures = all.filter(one => spoken(one.vcodec) && !spoken(one.acodec) && /^(avc1|av01|hev1|hvc1)/.test(one.vcodec)).map(track).filter(Boolean);
  const sounds = all.filter(one => spoken(one.acodec) && !spoken(one.vcodec) && /^(mp4a|opus|ac-3|ec-3|flac)/.test(one.acodec)).map(track).filter(Boolean).sort((a, b) => b.bandwidth - a.bandwidth);
  /* 一种语言留一条最好的；日语在前，其次原本的那种 */
  const audio = sounds.filter((one, index) => sounds.findIndex(other => other.language === one.language) === index).sort((a, b) => /^ja/.test(b.language) - /^ja/.test(a.language) || b.preference - a.preference).slice(0, 20).map(one => ({ ...one, name: one.language || '' }));
  const heights = [...new Set(pictures.map(one => one.height))].sort((a, b) => b - a), order = codec => ['avc1', 'hvc1', 'hev1', 'av01'].indexOf(codec.slice(0, 4));
  if (audio.length && heights[0] > number(whole[0]?.height)) {
    const list = heights.map(height => pictures.filter(one => one.height === height).sort((a, b) => order(a.codec) - order(b.codec) || b.bandwidth - a.bandwidth)[0]).map(video => ({ label: video.height ? video.height + 'p' : '', kind: 'pieces', video, audio, height: video.height }));
    /* 默认 1080p：再高的留给用户自己挑 */
    return [...list.filter(one => one.height <= 1080), ...list.filter(one => one.height > 1080)];
  }
  return whole.filter((one, index) => whole.findIndex(other => other.height === one.height) === index).slice(0, 8).map(one => ({ label: number(one.height) ? one.height + 'p' : '', kind: 'file', type: one.ext === 'webm' ? 'video/webm' : 'video/mp4', href: web(one.url) }));
}
function understand(data, url) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('VIDEO_PAGE_UNKNOWN');
  if (data._type === 'playlist' || data._type === 'multi_video') {
    const entries = array(data.entries).slice(0, ENTRIES).map((one, index) => ({ title: text(one?.title, 300) || String(index + 1), href: web(one?.url || one?.webpage_url, url) })).filter(one => one.href);
    if (!entries.length) throw Error('VIDEO_PAGE_UNKNOWN');
    return { title: text(data.title, 300), entries };
  }
  const list = streams(data);
  if (!list.length) throw Error(array(data.formats).some(one => one?.has_drm) ? 'VIDEO_PAGE_DRM' : 'VIDEO_PAGE_UNKNOWN');
  return { title: text(data.title, 300), series: text(data.series, 200), episode: Number.isFinite(data.episode_number) ? data.episode_number : null, summary: text(data.description, 2000), cover: web(data.thumbnail), live: data.is_live === true, streams: list, subtitles: subtitles(data) };
}

let last = Promise.resolve();
const known = new Map();
async function ask(root, url, signal) {
  const command = component.command(root);
  if (!command) throw Error(process.platform === 'win32' ? 'VIDEO_PAGE_COMPONENT' : 'VIDEO_PAGE_COMPONENT_SYSTEM');
  const { SystemRoot, SYSTEMROOT, TEMP, TMP, HTTP_PROXY, HTTPS_PROXY, ALL_PROXY, NO_PROXY } = process.env;
  const env = Object.fromEntries(Object.entries({ SystemRoot, SYSTEMROOT, TEMP, TMP, HTTP_PROXY, HTTPS_PROXY, ALL_PROXY, NO_PROXY, YTDLP_NO_PLUGINS: '1', PYTHONUTF8: '1' }).filter(([, value]) => value));
  const result = await collect(command.file, [...command.before, ...args(url)], { ...LIMITS, env, signal });
  let data = null;
  if (result.code === 0) try { data = JSON.parse(result.output); } catch { /* 下面按认不出处理 */ }
  if (!data) throw Error(complaint(result.complaint));
  return understand(data, url);
}
/* fresh：地址过期了，重新认一次 */
function resolve(root, url, { signal, fresh = false } = {}) {
  const held = known.get(url);
  if (held && !fresh && Date.now() - held.at < KEEP) return Promise.resolve(held.found);
  const turn = last.then(() => ask(root, url, signal));
  last = turn.then(() => {}, () => {});
  return turn.then(found => { known.delete(url); known.set(url, { at: Date.now(), found }); while (known.size > 20) known.delete(known.keys().next().value); return found; });
}
/* 播放：给每个地址配上只许往外连的客户端 */
function play(found, url) {
  const client = link.client(url, { base: url });
  return { streams: found.streams.map(one => ({ ...one, client })), subtitles: found.subtitles.map(one => ({ label: one.label, language: one.language, automatic: one.automatic, read: () => client.request(one.href, { max: require('./subtitles.cjs').MAX_BYTES }).then(answer => answer.bytes) })) };
}
module.exports = { resolve, play, understand, complaint, args, LIMITS };
