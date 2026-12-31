// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 网页视频要用的可选组件：yt-dlp（Unlicense）的官方程序，原样使用，不改不加插件。用户点了才下，放在 runtime/web-video/，能更新能删。
   版本和 SHA-256 先问官方发布页；问不到（网络不通）就用下面写死的这一版，可以走镜像，哈希对不上的一律不用。 */
const fs = require('node:fs'), path = require('node:path');
const sources = require('../../core/download-sources.cjs');

const REPOSITORY = 'https://github.com/yt-dlp/yt-dlp/releases/', NAME = 'yt-dlp_win.zip';
const PINNED = { version: '2026.12.12', size: 23971608, sha256: '838224680e56894d2873fad6441c29a6f52641d96f7ecfd03dd3c799be53a9d7' };
const folder = root => path.join(root, 'runtime', 'web-video');
const jobs = new Map();
const program = root => { const file = path.join(folder(root), 'yt-dlp.exe'); return process.platform === 'win32' && fs.existsSync(file) ? file : ''; };
/* 怎么起它。单独一个函数，测试在这里换成假的程序 */
const command = root => { const file = program(root); return file ? { file, before: [] } : null; };
const record = root => { try { return JSON.parse(fs.readFileSync(path.join(folder(root), 'installed.json'), 'utf8')); } catch { return {}; } };
function status(root) {
  const job = jobs.get(root);
  return { installed: !!program(root), version: program(root) ? String(record(root).version || '') : '', megabytes: Math.round(PINNED.size / 1048576), job: job ? { state: job.state, received: job.received, total: job.total, problem: job.problem, current: job.current === true } : null };
}
async function latest(fetcher) {
  const first = await fetcher(REPOSITORY + 'latest/download/SHA2-256SUMS', { redirect: 'manual', signal: AbortSignal.timeout(8000) });
  const version = /\/releases\/download\/(\d{4}\.\d{2}\.\d{2}(?:\.\d+)?)\//.exec(first.headers.get('location') || '')?.[1];
  if (!version) throw Error('VIDEO_PAGE_COMPONENT_OFFLINE');
  const answer = await fetcher(`${REPOSITORY}download/${version}/SHA2-256SUMS`, { signal: AbortSignal.timeout(8000) }), text = answer.ok ? (await answer.text()).slice(0, 65536) : '';
  const sha256 = text.split('\n').map(line => /^([a-f0-9]{64})\s+\*?(\S+)\s*$/.exec(line)).find(found => found?.[2] === NAME)?.[1];
  if (!sha256) throw Error('VIDEO_PAGE_COMPONENT_OFFLINE');
  return { version, sha256, size: 0 };
}
const newer = (left, right) => left.localeCompare(right, 'en', { numeric: true }) > 0;

async function run(root, job, { fetcher, download }) {
  let wanted;
  try { wanted = await latest(fetcher); } catch { wanted = PINNED; }
  const have = program(root) ? String(record(root).version || '') : '';
  if (have && !newer(wanted.version, have)) { job.current = true; return; }
  const url = `${REPOSITORY}download/${wanted.version}/${NAME}`, place = folder(root), stage = place + '.new', zip = place + '.zip';
  fs.mkdirSync(path.dirname(place), { recursive: true });
  try {
    /* 镜像上只有写死的那一版 */
    const mirrors = wanted.sha256 === PINNED.sha256 ? ['dl', 'cn-dl'].map(host => `https://${host}.megulit.com/gh/${url.replace('https://github.com/', '')}`) : [];
    await download({ urls: [url, ...mirrors, ...sources.relays().map(one => one.url.replace('{url}', url))], dest: zip, size: wanted.size, sha256: wanted.sha256, fetch: fetcher, onProgress: at => { job.received = at.received; job.total = at.total || wanted.size || PINNED.size; } });
    fs.rmSync(stage, { recursive: true, force: true });
    await require('../../core/zip-extract.cjs').extract(zip, stage);
    if (!fs.existsSync(path.join(stage, 'yt-dlp.exe'))) throw Error('VIDEO_PAGE_COMPONENT_BROKEN');
    fs.writeFileSync(path.join(stage, 'installed.json'), JSON.stringify({ version: wanted.version, sha256: wanted.sha256 }));
    fs.rmSync(place, { recursive: true, force: true }); fs.renameSync(stage, place);
  } finally { fs.rmSync(zip, { force: true }); fs.rmSync(stage, { recursive: true, force: true }); }
}
/* 装和更新是同一件事。马上返回，进度用 status 问 */
function install(root, { fetcher = fetch, download = require('../../core/fast-download.cjs').download } = {}) {
  if (process.platform !== 'win32') throw Error('VIDEO_PAGE_COMPONENT_SYSTEM');
  if (jobs.get(root)?.state === 'working') return status(root);
  const job = { state: 'working', received: 0, total: PINNED.size, problem: '' };
  jobs.set(root, job);
  job.done = run(root, job, { fetcher, download }).then(() => { job.state = 'done'; }, error => { job.state = 'failed'; job.problem = /^VIDEO_/.test(error?.message) ? error.message : 'VIDEO_PAGE_COMPONENT_OFFLINE'; });
  return status(root);
}
function remove(root) {
  if (jobs.get(root)?.state === 'working') throw Error('VIDEO_PAGE_COMPONENT_BUSY');
  jobs.delete(root);
  try { fs.rmSync(folder(root), { recursive: true, force: true }); } catch { throw Error('VIDEO_PAGE_COMPONENT_BUSY'); }
  return status(root);
}
const finished = root => jobs.get(root)?.done;
module.exports = { program, command, status, install, remove, finished, folder, PINNED, NAME };
