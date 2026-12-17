// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {tree,summarize} = require('../tools/bench/process-tree.cjs');
const {options,stats} = require('../tools/bench/release.cjs');
const {firstScreen} = require('../tools/bench/release-scenarios.cjs');

test('发布基准只合计本副本及后代，不计同名窗口和复用 PID 的旧子进程', () => {
  const row = (pid,parent,birth,cpu) => ({pid,parent,birth,cpu,ws:2**20,priv:2**19,handles:3});
  const rows = [row(4,3,12,300),row(1,0,1,0),row(3,2,11,600),row(9,2,8,600),row(2,0,10,3200000)];
  const current = tree(rows,2);
  assert.deepEqual(current.map(p => p.pid),[2,3,4]);
  assert.throws(() => tree(rows,5),/exited/);
  const now = {time:1100, rows:current};
  assert.equal(summarize(now).cpuPct,null);
  const old = {time:100, rows:[row(2,0,10,1200000),row(3,2,9,5000000)]};
  assert.deepEqual(summarize(now,old,4),{
    processes:3, workingMiB:3, privateMiB:1.5, handles:9, cpuPct:5, intervalMs:1000
  });
});

test('发布基准拒绝未知场景和空采样，保留首个时长及分位数', () => {
  const args = ['--build','fixture','--json','out.json','--scenario','lines'];
  assert.equal(options(args).count,3000);
  assert.throws(() => options([...args,'--count=-1']),/Usage/);
  assert.throws(() => options(['--scenario','invalid','--build','fixture','--json','out.json']),/Usage/);
  assert.throws(() => stats([]),/Invalid/);
  assert.throws(() => stats([-1]),/Invalid/);
  assert.deepEqual(stats([90,20,20,5,3]),{first:90,median:20,p95:90,n:5});
});

test('详情首屏只计所选作品连续两帧显示的内容，忽略重绘前的过渡节点', async () => {
  const vm = require('node:vm');
  let frame = 0, selected;
  const box = () => ({getClientRects:() => [1]});
  const first = box(), final = box();
  const document = {
    querySelectorAll:() => ['previous','next'].map(id => ({dataset:{openGame:id},click:() => {selected=id;}})),
    querySelector(selector) {
      if (selector === '.lm-detail') return {dataset:{id:frame<2?'previous':selected}};
      if (selector.endsWith('.dh-title')) return {textContent:'作品'};
      return [null,first,first,null,final,final][frame];
    }
  };
  const result = await vm.runInNewContext('('+firstScreen+')("detail")', {
    document, performance:{now:() => frame*16}, requestAnimationFrame(cb) { ++frame; cb(); }
  });
  assert.equal(selected,'next');
  assert.equal(result,80);
});
