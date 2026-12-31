// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 外部程序到限被结束时，它自己起的程序也一起没了（services/video/contained.cjs）。Windows 上由 JobRun 的 job 收，
   这里查的是没有 job 的地方（macOS、Linux、没编过原生部分的源码目录）。 */
const test = require('node:test'), assert = require('node:assert/strict'), { execFileSync } = require('node:child_process');
const { collect } = require('../services/video/contained.cjs');

test('到时限结束的组件：它起的子程序也没了', { skip: process.platform === 'win32' && '由 JobRun 收' }, async () => {
  const mark = 'MEGULIT-CONTAINED-CHILD-' + process.pid;
  const parent = `require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(()=>{},1e3)', '${mark}'], { stdio: 'ignore' }); setInterval(() => {}, 1000);`;
  await assert.rejects(collect(process.execPath, ['-e', parent], { memory: 256, limit: 1e6, time: 1500 }), /VIDEO_PAGE_TIMEOUT/);
  await new Promise(resolve => setTimeout(resolve, 500));
  const left = () => execFileSync('ps', ['-eo', 'pid,args'], { encoding: 'utf8', windowsHide: true }).split('\n').filter(line => line.includes(mark));
  try { assert.deepEqual(left(), [], '它起的子程序还在'); }
  finally { for (const line of left()) try { process.kill(Number(line.trim().split(/\s+/)[0])); } catch { /* 已经没了 */ } }
});
