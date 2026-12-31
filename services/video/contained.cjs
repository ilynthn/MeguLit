// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 外部程序（yt-dlp、ffmpeg）都从这里起：整棵进程限内存，MeguLit 的服务没了它们也跟着没（native/JobRun.cs 的 job）。
   参数一律用数组传，不经过命令行解释器。没有 JobRun 的环境（macOS、没编过原生部分的源码目录）直接起，靠下面的时限和结束来收。 */
const fs = require('node:fs'), path = require('node:path');
const { spawn } = require('node:child_process');

const helper = path.join(__dirname, '..', '..', 'native', 'JobRun.exe');
const live = new Set();
function start(program, args, { memory, env, stdio, time = 0 }) {
  const wrapped = process.platform === 'win32' && fs.existsSync(helper);
  /* 没有 job 收的地方（macOS、Linux）：起成一组，结束时整组一起结束，它自己再起的程序（yt-dlp 起的 ffmpeg）不留下 */
  const group = !wrapped && process.platform !== 'win32';
  const child = spawn(wrapped ? helper : program, wrapped ? [String(memory), String(time ? Math.ceil(time / 1000) + 5 : 0), String(process.pid), program, ...args] : args, { windowsHide: true, shell: false, stdio, detached: group, ...(env ? { env } : {}) });
  if (group) { const own = child.kill.bind(child); child.kill = (signal = 'SIGTERM') => { try { process.kill(-child.pid, signal); return true; } catch { return own(signal); } }; }
  live.add(child);
  child.once('close', () => live.delete(child)); child.once('error', () => live.delete(child));
  return child;
}
process.once('exit', () => { for (const child of live) child.kill(); });

/* 跑完一次，收它的输出。超时、输出超过上限、被取消都整棵结束 */
function collect(program, args, { memory, env, limit, time, signal, overtime = 'VIDEO_PAGE_TIMEOUT', oversize = 'VIDEO_PAGE_SIZE' }) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(Error('VIDEO_CANCELLED')); return; }
    const child = start(program, args, { memory, env, time, stdio: ['ignore', 'pipe', 'pipe'] }), out = [];
    let size = 0, complaint = '', failure = null;
    const stop = reason => { failure ??= Error(reason); child.kill(); };
    const timer = setTimeout(stop, time, overtime), cancel = () => stop('VIDEO_CANCELLED');
    signal?.addEventListener('abort', cancel, { once: true });
    child.stdout.on('data', chunk => { size += chunk.length; if (size > limit) stop(oversize); else out.push(chunk); });
    child.stderr.on('data', chunk => { if (complaint.length < 65536) complaint += chunk; });
    const finish = () => { clearTimeout(timer); signal?.removeEventListener('abort', cancel); };
    child.on('error', () => { finish(); reject(failure || Error('VIDEO_PAGE_COMPONENT_BROKEN')); });
    child.on('close', code => { finish(); if (failure) reject(failure); else resolve({ code, output: Buffer.concat(out), complaint }); });
  });
}
module.exports = { start, collect };
