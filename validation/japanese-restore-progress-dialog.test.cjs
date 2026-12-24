// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-14 (owner: 「点了恢复日文之后 处理中需要有真实进度条 不要这样硬控 顺便说明一下大概要多久」；扫描文件夹并进还原成日文，没有扫到日文剧本时建议去找日文原版导入). The real 换成日文 window (japaneseRestore in web/app.js, with the real
   web/original-scan.js and CSS) runs in headless Edge against a scripted service:
   1. a release the quick check knows nothing about: the window checks the game folder by itself (no 扫描游戏文件夹 button or its
      three-line explanation), then says in one sentence that there is no Japanese script and offers the Japanese original
      (一键换成日文原版, the list entries) and the import;
   2. a folder check that finds the Japanese script: one 恢复日文 button, which restores;
   3. a patched release: the status says about how long the restore takes; after 恢复日文 the bar shows files, bytes and the time
      left, the window closes while the restore goes on, opening it again follows the same restore, and the result still arrives.
   JR_SHOTS=<folder> saves screenshots of each state (used for the PR's before/after pictures). */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), http = require('node:http');
let chromium;
try { ({ chromium } = require('./helpers/playwright.cjs')); } catch (error) { test('japanese restore dialog (browser)', { skip: error.message }, () => {}); return; }
const web = path.join(__dirname, '..', 'web'), app = fs.readFileSync(path.join(web, 'app.js'), 'utf8');
const slice = (a, b) => { const at = app.indexOf(a); assert.ok(at >= 0, a); return app.slice(at, app.indexOf(b, at)); };
const restore = slice('function japaneseRestore(only){', '\nfunction modal(html)'), modal = slice('function modal(html){', '\nfunction gameDetail(');
const auto = slice('const jpAutoWords=', '\n/* one notice per automatic switch'), ls = slice('const lsWords=', '\nimport {steamLanguageHint}');
const scanImports = [...new Set(['mountOriginalScan', ...(/import \{([^}]*)\} from '\.\/original-scan\.js'/.exec(app)?.[1].split(',').map(s => s.trim()) || [])])].join(',');
const links = [...fs.readFileSync(path.join(web, 'index.html'), 'utf8').matchAll(/<link[^>]+rel="stylesheet"[^>]*>/g)].map(m => m[0]).join('\n');
const MB = 1024 * 1024;
const harness = `import {${scanImports}} from '/original-scan.js';
import {steamLanguageHint} from '/cn-version-guide.js';
import {launchReason} from '/launch-feedback.js';
let locale='zh',model={games:[{id:'g1',title:'受控测试游戏'}]};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const errorMessage=e=>e?.message||String(e),toast=s=>window.notices.push(String(s)),discImagePaths=()=>[],installDisc=async()=>{},cover=()=>'',invoke=async()=>'';
const mountOriginalExecutable=()=>{},originalLabel=()=>'换成日文',startGame=()=>{},openRemoteStorage=()=>{window.sitesOpened=(window.sitesOpened||0)+1;};
${ls}
window.calls=[];window.notices=[];window.jobs={};window.fx={};
const write=(p,op)=>{const j={jobId:op+'-'+Object.keys(window.jobs).length,requestId:p.requestId,operation:op,state:'running',cancellable:false,...(p.embedded?{}:{legacy:true}),progress:{phase:'prepare'},step:0};window.jobs[j.jobId]=j;return view(j);};
const view=j=>{const {step,...dto}=j;return dto;};
/* every status read is one step of work: ten files, ${100} MB; the restore ends only after window.fx.release */
const advance=j=>{if(j.state!=='running')return;if(j.operation==='scan'){if(++j.step>=2){j.state='done';j.cancellable=false;j.result=window.fx.scan;}return;}
 if(j.step<9||window.fx.release)j.step=Math.min(10,j.step+1);j.progress={phase:'copy',done:j.step,total:10,bytes:j.step*10*${MB},totalBytes:100*${MB}};
 if(j.step===10&&window.fx.release){j.state='done';j.result=j.operation==='undo'?{restored:10,skipped:[]}:j.legacy?{applied:10,cells:0,imported:10,replaced:10,added:0,removed:0,exe:'',patch:false}:{applied:10,cells:1200,patch:true,localIndex:true};}};
async function api(action,p={}){window.calls.push([action,{...p}]);
 if(action==='home')return model;if(action==='jp_restore_list')return model.games;if(action==='jp_restore_detect')return window.fx.detect;
 if(action==='jp_auto_status')return {state:'',gameOff:false};if(action==='jp_fetch_absence')return window.fx.absence||{absent:null,evidence:[]};
 if(action==='jp_restore_scan'){const j={jobId:'scan-'+Object.keys(window.jobs).length,requestId:p.requestId,operation:'scan',state:'running',cancellable:true,progress:{phase:'reading',file:'fixture/data.bin',bytes:4096},step:0};window.jobs[j.jobId]=j;return view(j);}
 if(action==='jp_restore_scan_cancel'){const j=window.jobs[p.jobId];j.state='cancelled';j.cancellable=false;return view(j);}
 if(action==='jp_restore_apply')return write(p,'restore');if(action==='jp_restore_undo')return write(p,'undo');
 /* fx.failStatus: that many status reads of a restore fail in transport, as when the service connection drops once */
 if(action==='jp_restore_scan_status'&&p.jobId&&window.jobs[p.jobId]?.operation!=='scan'&&window.fx.failStatus>0){window.fx.failStatus--;throw Error('BRIDGE_DISCONNECTED');}
 if(action==='jp_restore_scan_status'){let j=p.jobId?window.jobs[p.jobId]:p.requestId?Object.values(window.jobs).find(x=>x.requestId===p.requestId):Object.values(window.jobs).reverse().find(x=>x.operation!=='scan'&&x.state==='running');
  if(!j)return p.requestId?{state:'cancelled',retired:true,notStarted:true,requestId:p.requestId,operation:p.operation}:{state:'idle',active:false};advance(j);return view(j);}
 throw Error('FIXTURE_UNEXPECTED_'+action);}
${restore}
${modal}
${auto}
window.openFixture=()=>{japaneseRestore(model.games[0]);};window.ready=true;`;
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname === '/') { res.setHeader('content-type', 'text/html'); return res.end(`<!doctype html><html lang="zh"><head><meta charset="utf-8">${links}</head><body class="theme-dark"><div id="app"></div><script type="module" src="/harness.js"></script></body></html>`); }
  if (u.pathname === '/harness.js') { res.setHeader('content-type', 'text/javascript'); return res.end(harness); }
  const target = path.resolve(web, '.' + decodeURIComponent(u.pathname));
  if (!target.startsWith(web + path.sep)) { res.statusCode = 403; return res.end(); }
  try { const b = fs.readFileSync(target); res.setHeader('content-type', target.endsWith('.js') ? 'text/javascript' : target.endsWith('.css') ? 'text/css' : 'application/octet-stream'); res.end(b); } catch { res.statusCode = 404; res.end(); }
});
const shots = process.env.JR_SHOTS;
let browser, page, errors = [];
test.before(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:') ? route.continue() : route.abort());
});
test.after(async () => { await browser?.close(); server.close(); });
const open = async fx => {
  errors = [];
  await page.goto('http://127.0.0.1:' + server.address().port); await page.waitForFunction(() => window.ready);
  await page.evaluate(fx => { window.fx = fx; window.openFixture(); }, fx);
  await page.waitForSelector('dialog[open] [data-jr-status]');
};
const shot = async name => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.locator('dialog[open]').screenshot({ path: path.join(shots, name + '.png') }); } };
const status = () => page.locator('dialog[open] [data-jr-status]').textContent();
const visible = selector => page.locator('dialog[open] ' + selector).isVisible();
const calls = action => page.evaluate(a => window.calls.filter(c => c[0] === a).map(c => c[1]), action);

test('nothing found by the quick check: the folder is checked by itself and the Japanese original is offered', async () => {
  await open({ detect: { state: 'none' }, absence: { absent: true, evidence: [] },
    scan: { state: 'no-japanese', adapter: 'folder-diagnostic', engine: 'Unity', canRestore: false, scanToken: '', partial: false, coverage: { japaneseLines: 0, localTranslations: 0, missingTranslations: 0 }, sources: [{ path: 'Data/resources.assets', bytes: 2048, sha256: 'a'.repeat(64) }] } });
  await page.waitForSelector('dialog[open] [data-jp-fetch-card]', { timeout: 8000 }).catch(() => {});
  await shot('none-zh');
  assert.equal((await calls('jp_restore_scan')).length, 1, 'the folder check starts without a click');
  assert.equal(await page.locator('dialog[open] [data-os-scan]:visible, dialog[open] .jr-folder-scan-lead:visible').count(), 0, 'no separate 扫描游戏文件夹 button or its explanation');
  assert.equal(await status(), '这个版本的游戏文件里没有找到日文剧本，换不回日文');
  const card = page.locator('dialog[open] [data-jp-fetch-card]');
  assert.match(await card.textContent(), /日文原版/);
  assert.match(await card.locator('[data-jf-auto]').textContent(), /一键换成日文原版/);
  await card.locator('[data-jf-sites]').click();
  assert.equal(await page.evaluate(() => window.sitesOpened), 1, '去清单入口找 opens the list entry window');
  assert.deepEqual(errors, []);
});

test('a folder check that finds the Japanese script leaves one 恢复日文 button, which restores it', async () => {
  await open({ detect: { state: 'none' }, release: true,
    scan: { state: 'restorable', adapter: 'utage-embedded', canRestore: true, scanToken: 'b'.repeat(64), coverage: { japaneseLines: 1200, localTranslations: 1100, missingTranslations: 100 }, sources: [{ path: 'StreamingAssets/book.bytes', bytes: 40 * MB, sha256: 'a'.repeat(64) }] } });
  await page.waitForFunction(() => /找到了日文剧本/.test(document.querySelector('dialog[open] [data-jr-status]')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
  await shot('found-zh');
  assert.match(await status(), /找到了日文剧本（1,200 句）.*预计/);
  assert.equal(await visible('[data-jr-apply]'), true);
  assert.equal(await page.locator('dialog[open] [data-os-restore]:visible, dialog[open] [data-os-confirm]:visible').count(), 0, 'no second restore or confirm step');
  await page.locator('dialog[open] [data-jr-apply]').click();
  await page.waitForFunction(() => window.notices.length > 0, null, { timeout: 15000 });
  const [apply] = await calls('jp_restore_apply');
  assert.equal(apply.embedded, true); assert.equal(apply.scanToken, 'b'.repeat(64));
  assert.match((await page.evaluate(() => window.notices))[0], /已恢复 10 个文件/);
  assert.deepEqual(errors, []);
});

test('restoring shows real progress and the time left, closing the window does not stop it, reopening follows it', async () => {
  await open({ detect: { state: 'restorable', adapter: 'overlay-patch', files: 3, overlays: ['patch4.xp3'], backups: [], packs: [], cells: 0, bytes: 1536 * MB } });
  await page.waitForFunction(() => /预计/.test(document.querySelector('dialog[open] [data-jr-status]')?.textContent || ''), null, { timeout: 5000 }).catch(() => {});
  await shot('restorable-zh');
  assert.match(await status(), /要处理约 1\.5 GB，预计 \d+ (秒|分钟)左右$/, 'the time is said before the restore starts');
  await page.locator('dialog[open] [data-jr-apply]').click();
  await page.waitForFunction(() => /个文件.*约剩/.test(document.querySelector('dialog[open] [data-os-progress-text]')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
  await shot('restoring-zh');
  const [apply] = await calls('jp_restore_apply');
  assert.equal(apply.background, true, 'the service is asked to answer with the job and keep working');
  const text = await page.locator('dialog[open] [data-os-progress-text]').textContent();
  assert.match(text, /正在换回日文文件 · \d+ MB \/ 100 MB · \d+ \/ 10 个文件 · 约剩 \d+ 秒/);
  assert.ok(await page.locator('dialog[open] .jr-folder-scan progress').evaluate(p => p.value > 0 && p.value < 100), 'the bar has a real value');
  assert.match(await status(), /可以关掉这个窗口/);
  assert.equal(await page.locator('dialog[open] [data-jr-close]').isEnabled(), true);
  await page.locator('dialog[open] [data-jr-close]').click();
  assert.equal(await page.locator('dialog[open]').count(), 0, 'the window closes while the restore runs');
  assert.equal(await page.evaluate(() => Object.values(window.jobs).find(j => j.operation === 'restore').state), 'running');
  await page.evaluate(() => window.openFixture());
  await page.waitForFunction(() => /\/ 10 个文件/.test(document.querySelector('dialog[open] [data-os-progress-text]')?.textContent || ''), null, { timeout: 5000 }).catch(() => {});
  assert.match(await page.locator('dialog[open] [data-os-progress-text]').textContent(), /\/ 10 个文件/, 'opening the window again follows the same restore');
  assert.equal((await calls('jp_restore_detect')).length, 1, 'a folder being written is not detected again');
  assert.equal((await calls('jp_restore_apply')).length, 1);
  await page.evaluate(() => { window.fx.release = true; });
  await page.waitForFunction(() => window.notices.length > 0, null, { timeout: 15000 });
  assert.match((await page.evaluate(() => window.notices))[0], /已恢复 10 个文件/, 'the result arrives although the first window was closed');
  assert.deepEqual(errors, []);
});

test('#2301 review: a status read that fails while restoring shows the error and one retry button, which picks the restore up again', async () => {
  await open({ failStatus: 1, detect: { state: 'restorable', adapter: 'overlay-patch', files: 3, overlays: ['patch4.xp3'], backups: [], packs: [], cells: 0, bytes: 1536 * MB } });
  await page.waitForFunction(() => /预计/.test(document.querySelector('dialog[open] [data-jr-status]')?.textContent || ''), null, { timeout: 5000 }).catch(() => {});
  await page.locator('dialog[open] [data-jr-apply]').click();
  const retry = page.locator('dialog[open] .jr-folder-scan [data-os-scan]');
  await retry.waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
  await shot('status-failed-zh');
  assert.equal(await retry.isVisible(), true, 'a retry button is there after the failed read');
  assert.equal(await retry.isEnabled(), true);
  assert.match(await status(), /任务未完成/, 'the window says what went wrong instead of still saying the restore is going on');
  await retry.click();
  await page.waitForFunction(() => /\/ 10 个文件/.test(document.querySelector('dialog[open] [data-os-progress-text]')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
  assert.match(await page.locator('dialog[open] [data-os-progress-text]').textContent(), /\/ 10 个文件/, 'the retry follows the same restore');
  assert.equal(await retry.isVisible(), false, 'the retry button goes away once the read works');
  assert.equal((await calls('jp_restore_apply')).length, 1, 'retrying reads the job again, it does not start a second restore');
  await page.evaluate(() => { window.fx.release = true; });
  await page.waitForFunction(() => window.notices.length > 0, null, { timeout: 15000 });
  assert.match((await page.evaluate(() => window.notices))[0], /已恢复 10 个文件/);
  assert.deepEqual(errors, []);
});

test('#2301 review: a release called translated-only from its _chs program name still has its folder checked, and a Japanese script found there is restored', async () => {
  await open({ detect: { state: 'translated-only' }, absence: { absent: true, evidence: [] }, release: true,
    scan: { state: 'restorable', adapter: 'utage-embedded', canRestore: true, scanToken: 'c'.repeat(64), coverage: { japaneseLines: 36, localTranslations: 35, missingTranslations: 1 }, sources: [{ path: 'StreamingAssets/book.bytes', bytes: 2 * MB, sha256: 'a'.repeat(64) }] } });
  await page.waitForFunction(() => /找到了日文剧本/.test(document.querySelector('dialog[open] [data-jr-status]')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
  assert.equal((await calls('jp_restore_scan')).length, 1, 'the folder is checked');
  assert.match(await status(), /找到了日文剧本（36 句）/);
  assert.equal(await visible('[data-jr-apply]'), true, 'one 恢复日文 button');
  assert.equal(await page.locator('dialog[open] [data-jp-fetch-card]').count(), 0, 'no 换日文原版 card for a folder that has the Japanese script');
  await page.locator('dialog[open] [data-jr-apply]').click();
  await page.waitForFunction(() => window.notices.length > 0, null, { timeout: 15000 });
  const [apply] = await calls('jp_restore_apply');
  assert.equal(apply.embedded, true); assert.equal(apply.scanToken, 'c'.repeat(64));
  assert.deepEqual(errors, []);
});

test('the new words are given in Chinese, English and Japanese', async () => {
  const words = await page.evaluate(async () => { const m = await import('/original-scan.js'); return ['zh', 'en', 'ja'].map(l => ({ l, est: m.restoreEstimate(1536 * 1024 * 1024, l), quick: m.restoreEstimate(1024, l), w: m.originalScanWords(l) })).map(x => [x.est, x.quick, x.w.applying, x.w.undoing, x.w.files(3, 10), x.w.eta('1'), x.w.phases.copy]); });
  for (const row of words) for (const value of row) assert.ok(value && typeof value === 'string', JSON.stringify(row));
  assert.notEqual(words[0][0], words[1][0]); assert.notEqual(words[1][0], words[2][0]);
});

test('2026-12-19 a launcher per language (ファタモルガーナの館) says which one starts and 还原 goes back, not 暂不支持', async () => {
  const set = { adapter: 'language-file-set', current: 'ja', executable: 'G:\\fata\\fata_jp.exe', japanese: 'G:\\fata\\fata_jp.exe', translated: 'G:\\fata\\fata_cn.exe',
    launchers: { ja: 'fata_jp.exe', zh: 'fata_cn.exe', en: 'fata_en.exe' }, files: { ja: ['data_jp.xp3', 'dtjp.xp3'], zh: ['data_zh.xp3', 'dtcn.xp3'] }, cells: 0, pending: 0, bytes: 0 };
  await open({ detect: { ...set, state: 'applied' } });
  await page.waitForFunction(() => document.querySelector('dialog[open] [data-jr-status]')?.dataset.state === 'applied');
  assert.equal(await status(), '现在用日文版 fata_jp.exe 启动，点「还原」换回 fata_cn.exe');
  assert.equal(await page.locator('dialog[open] [data-jr-undo]').isVisible(), true, '还原 is offered');
  await open({ detect: { ...set, current: 'zh', executable: 'G:\\fata\\fata_cn.exe', translated: 'G:\\fata\\fata_cn.exe', state: 'restorable', pending: 1 } });
  await page.waitForFunction(() => document.querySelector('dialog[open] [data-jr-status]')?.dataset.state === 'restorable');
  assert.match(await status(), /^这个游戏每种语言各有一个启动程序和一组数据文件，现在用 fata_cn\.exe 启动。点「恢复日文」改用 fata_jp\.exe 启动，游戏文件一个都不改，随时可以还原/);
  assert.equal(await page.locator('dialog[open] [data-jr-apply]').isVisible(), true);
  assert.deepEqual(errors, []);
});

test('#2190: an import or an undo that did not finish says so and offers the undo, a finished one keeps the recorded-files status', async () => {
  for (const [mark, text] of [[{ unfinished: true }, /上次导入没有做完.*点「还原」/], [{ undoing: true }, /上次还原没有做完.*再点一次「还原」/], [{}, /^恢复文件已记录，启动后的正文语言待确认$/]]) {
    await open({ detect: { state: 'imported', files: 3, exe: '', ...mark } });
    await page.waitForFunction(() => document.querySelector('dialog[open] [data-jr-status]')?.dataset.state === 'imported', null, { timeout: 5000 }).catch(() => {});
    assert.match(await status(), text);
    assert.equal(await visible('[data-jr-undo]'), true);
    assert.deepEqual(errors, []);
  }
});
