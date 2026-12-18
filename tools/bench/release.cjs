// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Windows release benchmark. --build is a separate *test build* with its own runtime.
   Never start that directory in place. The desktop, service, profile and synthetic library
   run in a fresh root under RunOnTestDesktop's kill-on-close job. */
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const {spawn, spawnSync} = require('node:child_process');
const {setTimeout:wait} = require('node:timers/promises');
const {parseArgs} = require('node:util');
const fixture = require('./fixture.cjs');
const counters = require('./process-tree.cjs');
const scenarios = require('./release-scenarios.cjs');
const {Conn} = require('../../services/cardinal/cdp.cjs');
const repo = path.resolve(__dirname, '../..');

function options(args) {
  const {values:v} = parseArgs({args, options:{build:{type:'string'}, json:{type:'string'},
    scenario:{type:'string', default:'routes'}, count:{type:'string'}, front:{type:'boolean'}, 'web-folder':{type:'boolean'}}});
  const counts = {boot:1, idle:12, routes:18, lines:1000, skip:3000, menu:80};
  const count = Number(v.count ?? counts[v.scenario]);
  if (!Object.hasOwn(counts,v.scenario) || !Number.isSafeInteger(count) || count < 1 ||
      (v.scenario === 'boot' && count !== 1) || !v.build || !v.json)
    throw Error('Usage: node tools/bench/release.cjs --build <test build> --scenario boot|idle|routes|lines|skip|menu --json <output> [--count N] [--front] [--web-folder]');
  return {build:path.resolve(v.build), json:path.resolve(v.json), scenario:v.scenario, count, front:!!v.front, webFolder:!!v['web-folder']};
}

function stats(times) {
  if (!times.length || times.some(t => !Number.isFinite(t) || t < 0)) throw Error('Invalid measurement');
  const sorted = times.slice().sort((a,b) => a-b);
  const q = fraction => +sorted[Math.round((times.length-1) * fraction)].toFixed(2);
  return {n:times.length, first:+times[0].toFixed(2), median:q(.5), p95:q(.95)};
}

function stage(root, build) {
  for (const file of ['MeguLit.exe', 'WebView2Loader.dll', 'native', 'runtime/node.exe',
    'core', 'services', 'web', 'setup', 'The Seed']) {
    fs.cpSync(path.join(build, file), path.join(root, file), {recursive:true});
  }
  if (!fixture.linkRuntime(root, path.join(build, 'runtime'))) throw Error('Missing test runtime');
  for (const file of ['tools/no-live-relay.cjs', 'tools/no-real-anki.cjs']) {
    fs.cpSync(path.join(repo, file), path.join(root, file), {recursive:true});
  }
  require('../../validation/helpers/test-service-root.cjs').quietAnki(root);
  // The seeded history reaches level 20. An unchosen element opens a modal
  // several seconds after launch, covering the page and animating during idle.
  require(path.join(root,'services/reader-class.cjs')).write(root,'fire');
  require(path.join(root,'services/ui-state-keys.cjs'));
  const db = require(path.join(root,'services/store.cjs')).openStore(root);
  try {
    fixture.seedLibrary(db, {games:100, sessions:400, events:2000, words:500, lookups:800, exeRoot:path.join(root,'games')});
    const dir = path.join(root, 'data/assets/covers');
    fs.mkdirSync(dir, {recursive:true});
    const cover = db.prepare('UPDATE games SET cover=? WHERE id=?');
    const {png} = require('../../validation/library-views-perf.cjs');
    for (let i=1; i<=100; i++) {
      const name = i + '.png';
      fs.writeFileSync(path.join(dir, name), png(240,340,[50+i,135,100],[120,40+i,180]));
      cover.run(name,'game-'+i);
    }
  } finally { db.close(); }
}

async function localPort() {
  const server = net.createServer();
  await new Promise((resolve,reject) => server.once('error',reject).listen(0,'127.0.0.1',resolve));
  const {port} = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function connect(port, reader, app) {
  const deadline = Date.now()+30000;
  while (Date.now()<deadline && app.exitCode === null) {
    const list = await fetch('http://127.0.0.1:'+port+'/json/list', {signal:AbortSignal.timeout(2000)})
      .then(r => r.json()).catch(() => []);
    const target = list.find(t => t.type === 'page' && /^https?:\/\/tauri\.localhost\//.test(t.url)
      && t.url.includes('/reader/') === reader);
    if (target && (!reader || target.title && target.title !== target.url)) {
      const ws = new URL(target.webSocketDebuggerUrl);
      if (ws.origin !== 'ws://127.0.0.1:'+port || ws.pathname !== '/devtools/page/'+target.id)
        throw Error('Unexpected WebView endpoint');
      const c = new Conn(target.webSocketDebuggerUrl);
      await c.ready;
      return c;
    }
    await wait(25);
  }
  throw Error('Missing benchmark WebView ' + (reader ? 'reader' : 'home'));
}

async function evaluate(c, fn, ...args) {
  const expression = '('+fn+')(...'+JSON.stringify(args)+')';
  const {result,exceptionDetails:error} = await c.send('Runtime.evaluate', {expression,returnByValue:true,awaitPromise:true});
  if (error) throw Error(error.exception?.description || error.text);
  return result.value;
}

function startupNoticeVersion(about) {
  const version = /export\s+const\s+VERSION\s*=\s*['"]([^'"]+)['"]/.exec(about)?.[1];
  if (!version) throw Error('Missing build version in web/about.js');
  return version;
}

function seedNotice(version) {
  if (self === top && location.hostname === 'tauri.localhost')
    localStorage.setItem('megulit.startupNoticeOff',version);
}

// Only export relative times. The host and WebView clocks overlap during navigation.
function startupTimeline(log, pid, launched, page) {
  const marks = {};
  for (const line of log.split(/\r?\n/)) {
    const match = /^(\d+) \+\d+ms pid=(\d+) (process-start|runtime-ready|webview-build-start|webview-built|home-ready)$/.exec(line);
    if (match && Number(match[2]) === pid) marks[match[3]] = Number(match[1])-launched;
  }
  marks.navigation = +(page.timeOrigin-launched).toFixed(2);
  for (const key of ['domInteractive','domContentLoadedEventEnd','loadEventEnd','firstContentfulPaint']) {
    if (page[key] > 0) marks[key] = +(marks.navigation+page[key]).toFixed(2);
  }
  return marks;
}

async function measure({scenario, count, json, front, webFolder}, root) {
  const version = startupNoticeVersion(fs.readFileSync(path.join(root,'web/about.js'),'utf8'));
  // The pages are built into MeguLit.exe. A hot-update record naming this exe makes the host read the
  // build's web folder instead (desktop/src/hot_assets.rs), so page changes need no new exe.
  if (webFolder) fs.writeFileSync(path.join(root,'data/hot-update.json'),
    JSON.stringify({exe:require(path.join(root,'services/hot-update.cjs')).exeStamp(root)}));
  const port = await localPort(), launched = Date.now(), start = performance.now();
  const app = spawn(path.join(root,'MeguLit.exe'), ['--headless-ui-check'], {
    cwd:root, windowsHide:true, stdio:'ignore',
    env:{...process.env, MEGULIT_WEBVIEW_ARGS:'--mute-audio --disable-background-networking --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --remote-debugging-port='+port}
  });
  const exit = new Promise(resolve => { app.once('exit',resolve); app.once('error',resolve); });
  const report = {scenario, requested:count, completed:0, front, webFolder, samples:[], timingMs:{}};
  const timings = {};
  const save = () => {
    for (const [key,values] of Object.entries(timings)) if (values.length) report.timingMs[key] = stats(values);
    fs.writeFileSync(json, JSON.stringify(report,null,2));
  };
  let main, reader, previous;
  async function sample(c, at) {
    if (await evaluate(main,() => !!document.querySelector('dialog[open]')))
      throw Error('Main window covered by a dialog during '+at);
    const current = counters.sample(app.pid,root);
    const usage = counters.summarize(current, previous);
    // Per process: name, working set MiB, private MiB, % of the machine's CPU (null for a new process).
    const children = current.rows.map(p => [p.name, Math.round(p.ws/2**20), Math.round(p.priv/2**20),
      counters.summarize({time:current.time, rows:[p]}, previous).cpuPct]);
    previous = current;
    const ms = Math.round(performance.now()-start);
    const dom = await c.send('Memory.getDOMCounters');
    const heap = await c.send('Runtime.getHeapUsage');
    report.samples.push({at, ms, ...usage, ...dom, jsMiB:+(heap.usedSize/2**20).toFixed(2), children});
    save();
    console.log(at, usage.workingMiB, usage.privateMiB, usage.cpuPct, dom.nodes, dom.jsEventListeners);
  }
  try {
    // The first target may still be about:blank, or the app may already be
    // loading. Seed only the current release's notice in the fresh profile.
    main = await connect(port,false,app);
    await main.send('Page.enable');
    const source = '('+seedNotice+')('+JSON.stringify(version)+')';
    await main.send('Page.addScriptToEvaluateOnNewDocument',{source});
    await evaluate(main,seedNotice,version);
    // Wait for the host's own ready acknowledgement. The provisional navigation
    // has a CDP target too, but its execution context belongs to about:blank.
    while (!fs.existsSync(path.join(root,'validation/frontend-smoke.json'))) {
      if (app.exitCode !== null || performance.now()-start>30000) throw Error('Home did not acknowledge startup');
      await wait(10);
    }
    const frontendReady = Math.round(performance.now()-start);
    if (await evaluate(main,() => localStorage.getItem('megulit.startupNoticeOff')) !== version)
      throw Error('Startup notice preference not applied to this version');
    await evaluate(main,scenarios.firstScreen,'boot');
    report.coldMs = Math.round(performance.now()-start);
    const navigation = await evaluate(main,() => {
      const entry = performance.getEntriesByType('navigation')[0];
      return {timeOrigin:performance.timeOrigin, domInteractive:entry.domInteractive,
        domContentLoadedEventEnd:entry.domContentLoadedEventEnd, loadEventEnd:entry.loadEventEnd,
        firstContentfulPaint:performance.getEntriesByName('first-contentful-paint','paint')[0]?.startTime};
    });
    const timeline = path.join(root,'logs/startup-timeline.log');
    report.startupMs = startupTimeline(fs.existsSync(timeline) ? fs.readFileSync(timeline,'utf8') : '',app.pid,launched,navigation);
    report.startupMs.frontendReady = frontendReady;
    if (scenario === 'boot') report.completed = 1;
    console.log('coldMs', report.coldMs);
    save();
    if (scenario === 'boot') return;
    // reader_health is recorded by the service after the native bridge and scripts
    // are ready. The window title alone also matches the provisional document.
    // Since 2026-12-18 the start runs the window bridge alone ("standby"); the reader
    // window is made the first time it is needed (services/reader.cjs).
    const log = path.join(root,'logs/reader-startup.log');
    const logged = phase => fs.existsSync(log) && new RegExp(' '+phase+'\\s*$','m').test(fs.readFileSync(log,'utf8'));
    while (!logged('(?:ready|standby)')) {
      if (app.exitCode !== null || performance.now()-start>40000) throw Error('Reader not ready');
      await wait(50);
    }
    const onMain = scenario === 'routes' || scenario === 'idle';
    // The reader page itself: made now when the scenario drives it, timed from the request.
    async function readerPage() {
      if (logged('ready')) return null;
      const asked = performance.now();
      await evaluate(main,() => window.__TAURI_INTERNALS__.invoke('reader_open',{background:true}));
      while (!logged('ready')) {
        if (app.exitCode !== null || performance.now()-asked>30000) throw Error('Reader page not ready');
        await wait(10);
      }
      return Math.round(performance.now()-asked);
    }
    if (!onMain) report.readerOpenMs = await readerPage();
    if (!onMain) reader = await connect(port,true,app);
    await evaluate(main,() => {
      localStorage.setItem('megulit-library-view','manage');
    });
    const page = onMain ? main : reader;
    // The hidden reader takes the focus when it starts. --front puts the home window in front, as
    // for a user looking at it: its decorations run only then (web/idle-gate.js).
    if (front) {
      await main.send('Page.bringToFront');
      await evaluate(main,() => window.focus());
      await wait(300);
      if (await evaluate(main,() => document.documentElement.dataset.ui) !== 'active') throw Error('Home window not in front');
    }
    await wait(3000);
    previous = counters.sample(app.pid,root);
    await wait(5000);
    await sample(page,'idle');
    if (!onMain) await evaluate(reader,scenarios.bindReplay,scenario);
    const every = Math.ceil(count/6);
    const until = start+105000;
    while (report.completed<count && performance.now()<until) {
      const offset = report.completed;
      if (scenario === 'idle') {
        // The untouched app: one CPU interval of 5 s per step.
        await wait(5000);
        report.completed++;
      } else if (scenario === 'routes') {
        for (const route of ['library','detail','home']) {
          (timings[route] ??= []).push(await evaluate(main,scenarios.firstScreen,route));
        }
        report.completed++;
      } else if (scenario === 'lines' || scenario === 'skip') {
        const n = Math.min(100, count-offset, every-offset%every);
        const times = await evaluate(reader,scenarios.replay,n,offset,Math.min(9000,until-performance.now()));
        (timings.text ??= []).push(...times);
        report.completed += times.length;
      } else {
        await evaluate(reader,scenarios.menu);
        report.completed++;
      }
      if (scenario === 'idle' || report.completed%every===0 || report.completed===count) await sample(page,report.completed);
    }
    await wait(750);
    await sample(page,'rest');
    // Distinguish retained objects from garbage awaiting collection. Never use this value for idle CPU or process memory.
    await page.send('HeapProfiler.collectGarbage');
    report.retained = await page.send('Memory.getDOMCounters');
    report.retained.jsMiB = +((await page.send('Runtime.getHeapUsage')).usedSize / 2**20).toFixed(2);
    // The idle run ends by making the reader window as a first Alt+T or game would: its first-creation time.
    if (scenario === 'idle') report.readerOpenMs = await readerPage();
    save();
    console.log(report.coldMs, report.timingMs, report.retained);
    if (report.completed !== count) throw Error('Duration budget reached at '+report.completed+'/'+count);
  } finally {
    reader?.close();
    if (main) {
      await main.send('Runtime.evaluate',{expression:"window.__TAURI_INTERNALS__.invoke('window_action',{action:'exit'});void 0"}).catch(()=>{});
      main.close();
    }
    await Promise.race([exit,wait(2000)]);
    if (app.exitCode === null) app.kill();
  }
}

async function run() {
  if (process.platform !== 'win32') throw Error('This benchmark requires Windows');
  const args = process.argv.slice(2), opts = options(args);
  const isolated = process.env.MEGULIT_BENCH_CHILD;
  if (isolated && process.env.MEGULIT_ROOT === isolated) return measure(opts, isolated);
  const root = fixture.makeRoot('release-bench');
  try {
    Object.assign(process.env,{MEGULIT_WORK:root, MEGULIT_ROOT:root, MEGULIT_SIDE_BY_SIDE:'1',
      MEGULIT_TEST_BUILD:'bench', MEGULIT_RELAY_BASE:'off', MEGULIT_NO_HOTKEYS:'1', NODE_TEST_CONTEXT:'child-v8',
      MEGULIT_NO_PREWARM:'1', PYTHONDONTWRITEBYTECODE:'1'});
    stage(root,opts.build);
    const child = spawnSync(process.execPath,[path.join(repo,'tools/run-isolated.cjs'), process.execPath, __filename, ...args],
      {windowsHide:true, stdio:'inherit', timeout:120000, env:{...process.env,MEGULIT_BENCH_CHILD:root}});
    if (child.error) throw child.error;
    process.exitCode = child.status ?? 1;
  } finally { fixture.removeRoot(root); }
}
if (require.main === module) run().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = {options, stats, startupNoticeVersion, seedNotice, startupTimeline};
