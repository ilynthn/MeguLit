// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-16 下载管理: the download panel reorders the queue (下一个就下它 / 往前排 / 往后排) and shows the free space where downloads
   go. The service runs the oldest queued job next; move changes which one, and leaves running, paused and finished jobs alone. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Downloads } = require('../services/remote-games/downloads.cjs');

function queue(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-queue-order-'));
  t.after(() => fs.rmSync(root, { recursive:true, force:true }));
  const d = new Downloads(root, async () => { throw Error('no source in this test'); });
  /* something is running, so nothing new starts while the test moves the queue */
  d.running = { j:{ id:'run' } };
  d.jobs = [
    { id:'c', name:'c.7z', status:'queued', received:0, total:0 },
    { id:'held', name:'h.7z', status:'paused', received:0, total:0 },
    { id:'b', name:'b.7z', status:'queued', received:0, total:0 },
    { id:'a', name:'a.7z', status:'queued', received:0, total:0 },
    { id:'run', name:'r.7z', status:'downloading', received:0, total:0 }];
  /* the order the queue runs in: pump takes the last queued job */
  const order = () => d.jobs.filter(j => j.status === 'queued').map(j => j.id).reverse().join('');
  return { d, order, root };
}

test('move runs a queued job earlier, later or next, and nothing past the ends', t => {
  const { d, order } = queue(t);
  assert.equal(order(), 'abc');
  d.move('b', 'up'); assert.equal(order(), 'bac');
  d.move('b', 'down'); assert.equal(order(), 'abc');
  d.move('c', 'first'); assert.equal(order(), 'cab');
  d.move('c', 'up'); assert.equal(order(), 'cab', 'the next one stays next');
  d.move('b', 'down'); assert.equal(order(), 'cab', 'the last one stays last');
  assert.deepEqual(d.jobs.filter(j => j.status !== 'queued').map(j => j.id), ['held', 'run'], 'running and paused jobs are not moved');
  assert.equal(d.jobs.findLast(j => j.status === 'queued').id, 'c', 'pump would start c next');
  assert.throws(() => d.move('held', 'up'), /MISSING/, 'only queued jobs move');
  assert.throws(() => d.move('a', 'sideways'), /FORMAT/);
  const saved = JSON.parse(fs.readFileSync(d.stateFile, 'utf8'));
  assert.deepEqual(saved.jobs.filter(j => j.status === 'queued').map(j => j.id).reverse(), ['c', 'a', 'b'], 'the new order survives a restart');
});

test('state tells the free space of the drive downloads go to, even before the folder exists', t => {
  const { d, root } = queue(t);
  d.setDestination(path.join(root, 'not-yet', 'games'));
  const state = d.state();
  assert.equal(typeof state.free, 'number');
  assert.ok(state.free > 0);
});

test('a job keeps the work the user picked and its cover, so the 下载 page shows them instead of a file name; only a web image is kept', t => {
  const { d } = queue(t);
  const picked = d.start('s1', '/games/senren-ja.7z', { cover:'https://img.example/senren.jpg', work:'  千恋＊万花  ' });
  assert.equal(picked.name, 'senren-ja.7z');
  assert.equal(picked.work, '千恋＊万花');
  assert.equal(picked.cover, 'https://img.example/senren.jpg');
  const local = d.start('s1', '/games/other.7z', { cover:'file:///C:/secret.png', work:'' });
  assert.equal(local.cover, '', 'a local path is not shown as a cover');
  assert.equal(local.work, '');
  const listed = d.state().jobs.find(j => j.id === picked.id);
  assert.deepEqual([listed.work, listed.cover], ['千恋＊万花', 'https://img.example/senren.jpg']);
});
