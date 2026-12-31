// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 假的 yt-dlp：看网址里写的是哪一种情况就照做。真的 yt-dlp 不进测试 */
const url = process.argv.at(-1), mode = new URL(url).pathname.slice(1), home = new URL(url).origin;
if (process.argv.at(-2) !== '--' || !process.argv.includes('--ignore-config') || !process.argv.includes('--no-plugin-dirs') || !process.argv.includes('--no-exec')) { console.error('ERROR: bad arguments'); process.exit(2); }
const say = data => process.stdout.write(JSON.stringify(data));
const file = (height, more) => ({ protocol: 'https', url: `${home}/whole.mp4?token=SECRET3`, ext: 'mp4', vcodec: 'avc1.640028', acodec: 'mp4a.40.2', height, ...more });
if (mode === 'one') say({ title: '公開サンプル 第3話', series: '公開サンプル', episode_number: 3, formats: [file(360), file(720)], subtitles: { zh: [{ ext: 'vtt', url: home + '/zh.vtt' }], ja: [{ ext: 'json3', url: home + '/x' }, { ext: 'vtt', url: home + '/ja.vtt', name: '日本語' }] }, automatic_captions: { ja: [{ ext: 'vtt', url: home + '/auto.vtt' }], en: [{ ext: 'vtt', url: home + '/auto.vtt' }] } });
else if (mode === 'heard') say({ title: 'ひとりごと', formats: [file(480)], automatic_captions: { 'ja-orig': [{ ext: 'vtt', url: home + '/auto.vtt', name: 'Japanese' }], 'zh-Hans': [{ ext: 'vtt', url: home + '/zh.vtt' }] } });
else if (mode === 'apart') say({ title: '別々', formats: [file(360), { protocol: 'https', url: home + '/v.mp4', ext: 'mp4', vcodec: 'avc1.640028', acodec: 'none', height: 1080, width: 1920, tbr: 3000 }, { protocol: 'https', url: home + '/en.m4a', ext: 'm4a', vcodec: 'none', acodec: 'mp4a.40.2', language: 'en', tbr: 128 }, { protocol: 'https', url: home + '/ja.m4a', ext: 'm4a', vcodec: 'none', acodec: 'mp4a.40.2', language: 'ja', tbr: 96 }] });
else if (mode === 'list') say({ _type: 'playlist', title: '全部', entries: Array.from({ length: 80 }, (_, at) => ({ title: `第${at + 1}話`, url: `${home}/one?n=${at + 1}` })) });
else if (mode === 'inside') say({ title: 'x', formats: [file(720, { url: 'http://192.168.1.1/admin.mp4' })] });
else if (mode === 'drm') say({ title: 'x', formats: [file(720, { has_drm: true })] });
else if (mode === 'huge') for (;;) process.stdout.write('x'.repeat(65536));
else if (mode === 'stuck') { require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(()=>{},1e3)', 'FAKE-YTDLP-CHILD'], { stdio: 'ignore' }); setInterval(() => {}, 1000); }
else if (mode === 'greedy') { const kept = []; for (;;) kept.push(Buffer.alloc(3e7, 1)); }
else { console.error(mode === 'login' ? `ERROR: [x] ${url}: Sign in to confirm. Use --cookies` : `ERROR: Unsupported URL: ${url}`); process.exit(1); }
