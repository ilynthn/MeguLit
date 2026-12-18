// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {tree,summarize} = require('../tools/bench/process-tree.cjs');
const {options,stats,startupNoticeVersion,seedNotice,startupTimeline} = require('../tools/bench/release.cjs');
const {firstScreen,replay,bindReplay} = require('../tools/bench/release-scenarios.cjs');

test('单测冷启动时一次进程只记一次，不能把同进程的重载当作多次冷启动', () => {
  const args = ['--build','fixture','--json','out.json','--scenario','boot'];
  assert.equal(options(args).count,1);
  assert.throws(() => options([...args,'--count=2']),/Usage/);
});

test('启动时间线区分进程和网页时钟，不把上个进程、文件名或未发生阶段写进报告', () => {
  const lines = [
    '1200 +0ms pid=50 process-start',
    '1340 +140ms pid=50 webview-build-start',
    '1850 +650ms pid=50 webview-built',
    '1880 +680ms pid=50 other-log',
    '2110 +910ms pid=50 home-ready',
    '5500 +2400ms pid=500 home-ready'
  ].join('\r\n');
  const page = {timeOrigin:1800,domInteractive:140.5,domContentLoadedEventEnd:280,loadEventEnd:0,firstContentfulPaint:249.5};
  assert.deepEqual(startupTimeline(lines,50,1000,page),{
    'process-start':200,'webview-build-start':340,'webview-built':850,'home-ready':1110,
    navigation:800,domInteractive:940.5,domContentLoadedEventEnd:1080,firstContentfulPaint:1049.5
  });
  assert.deepEqual(startupTimeline('',50,1000,{timeOrigin:1800}),{navigation:800});
});

test('进程采样不依赖 PowerShell 或 WMI，能取得本副本和存活子进程的独立计数', {skip:process.platform!=='win32'}, () => {
  const {execFileSync} = require('node:child_process');
  const fixture = require('../tools/bench/fixture.cjs');
  const root = fixture.makeRoot('snapshot');
  try {
    // Simulate a machine where the system-wide query cannot run. Keep the
    // node child alive during the snapshot so we can check both generations.
    const code = `
      const {sample} = require(${JSON.stringify(require.resolve('../tools/bench/process-tree.cjs'))});
      const result = sample(process.ppid,process.argv[1]);
      process.stdout.write(JSON.stringify({result,pid:process.pid}));
    `;
    const env = {...process.env};
    for (const key of Object.keys(env)) if (key.toLowerCase()==='path') env[key]=root;
    const {result,pid} = JSON.parse(execFileSync(process.execPath,['-e',code,root],{env,windowsHide:true,encoding:'utf8'}));
    assert.equal(result.rows[0].pid,process.pid);
    const child = result.rows.find(p => p.pid===pid);
    assert.equal(child.parent,process.pid);
    assert.ok(child.ws>0 && child.priv>0 && child.handles>0 && child.cpu>=0);
    assert.ok(result.time>0 && child.birth);
    assert.ok(result.rows.every(p => !/[\\/]/.test(p.name)));
  } finally { fixture.removeRoot(root); }
});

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
  assert.equal(options(args).count,1000);
  assert.equal(options([...args.slice(0,-1),'skip']).count,3000);
  assert.throws(() => options([...args,'--count=-1']),/Usage/);
  assert.throws(() => options(['--scenario','invalid','--build','fixture','--json','out.json']),/Usage/);
  assert.throws(() => stats([]),/Invalid/);
  assert.throws(() => stats([-1]),/Invalid/);
  assert.deepEqual(stats([90,20,20,5,3]),{first:90,median:20,p95:90,n:5});
});

test('发布基准只在副本主页按该版版本号预置开发提示，不关闭其他对话框', () => {
  const vm = require('node:vm');
  const writes = [];
  const page = {location:{hostname:''},localStorage:{setItem:(...pair) => writes.push(pair)}};
  page.top = page.self = page;
  page.version = startupNoticeVersion("export const VERSION='1.4.99';");
  const script = '('+seedNotice+')(version)';
  vm.runInNewContext(script,page);
  page.location.hostname = 'tauri.localhost';
  vm.runInNewContext(script,page);
  assert.deepEqual(writes,[['megulit.startupNoticeOff','1.4.99']]);
  assert.throws(() => startupNoticeVersion(''),/version/i);
});

test('转职弹窗晚于启动出现时，不能把被遮住的页面计作首屏', async () => {
  const vm = require('node:vm');
  let frame = 0, clicks = 0;
  const card = { getClientRects: () => [1] };
  const document = {
    querySelector(selector) {
      if (selector === 'dialog[open]') return frame ? {open:true} : null;
      if (selector.startsWith('button')) return {dataset:{}, click() { clicks++; }};
      return card;
    }
  };
  await assert.rejects(vm.runInNewContext('('+firstScreen+')("library")', {
    document, performance:{now:() => frame*16}, requestAnimationFrame(cb) { ++frame; cb(); }
  }), /dialog/i);
  assert.equal(clicks, 1);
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

test('阅读层首字必须从当前序号实际显现并经过绘制，默认逐字显示不能提前记时', async () => {
  const vm = require('node:vm');
  const {createReveal} = require('../web/reader/modules/typewriter.js');
  let frame = 0, tick, shown = 0;
  const glyph = {
    textContent:'窓',
    classList:{contains:name => name === 'megulit-typewriter-pending' && !shown},
    checkVisibility:() => frame >= 4
  };
  const sentence = {dataset:{}, querySelector:() => glyph};
  const now = () => frame*16;
  const controller = createReveal({
    now, schedule:fn => { tick=fn; return 1; }, cancel:() => {},
    update:count => { shown=count; sentence.dataset.megulitRevealed=String(count); }
  });
  const window = {__megulitChinese:{galStatus({hookSource,hookSequence}) {
    sentence.dataset.sequence=String(hookSequence);
    sentence.textContent=hookSource;
    controller.start(hookSource.length);
  }}};
  const result = await vm.runInNewContext('('+replay+')(1,0,1000)',{
    window, document:{querySelector:() => sentence}, performance:{now},
    requestAnimationFrame(cb){ ++frame; tick?.(); cb(); }
  });
  // At 16 ms the whole string is in the DOM but no character has been revealed.
  // At 32 ms a glyph is ready but transparent. It can first be painted at 48 ms.
  assert.equal(result[0],64);
});

test('只有无游戏换句回放模拟区域确认，Ctrl 快翻走真实按键消息', () => {
  const vm = require('node:vm');
  for (const scenario of ['lines','skip','menu']) {
    const frames=[], sent=[], replies=[];
    const window = {
      __megulitMode:{set() {}},
      __megulitChinese:{galLayout(){},galStatus:event => replies.push(event)},
      __megulitTranslateRequest:raw => { sent.push(JSON.parse(raw)); return 'forwarded'; }
    };
    vm.runInNewContext('('+bindReplay+')(scenario)', {
      scenario, window, document:{body:{classList:{add(){}}}},
      requestAnimationFrame:fn => frames.push(fn)
    });
    assert.equal(replies.some(e => e.type==='readerInput' && e.skipHeld===true),scenario==='skip');
    for (const message of [{type:'galHitRegions'}, {type:'other',seq:1}, {type:'galHitRegions',seq:7}]) {
      assert.equal(window.__megulitTranslateRequest(JSON.stringify(message)), 'forwarded');
    }
    assert.equal(sent.length,3);
    assert.equal(replies.filter(e => e.type==='regionShown').length,0);
    for (const draw of frames) draw();
    assert.deepEqual(replies.filter(e => e.type==='regionShown').map(e => e.seq),scenario==='menu'?[]:[7]);
  }
});

test('空闲场景默认取 12 段各 5 秒，前台和网页目录两个开关默认关闭', () => {
  const args = ['--build','fixture','--json','out.json','--scenario','idle'];
  assert.deepEqual([options(args).count,options(args).front,options(args).webFolder],[12,false,false]);
  const both = options([...args,'--front','--web-folder','--count','3']);
  assert.deepEqual([both.count,both.front,both.webFolder],[3,true,true]);
});
