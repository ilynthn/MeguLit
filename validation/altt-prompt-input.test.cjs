// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
/* Alt+T translation page, the per-game prompt box: it can be typed into and pasted into, it has no length limit anywhere on the way
   (box, style clean, service save, request to the model), and it shows how long the text is. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startService, startWeb, startEdge } = require('./library-views-perf.cjs');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const LONG = '主人公の名前は一貫して「ひなた」と訳す。敬語は丁寧に。'.repeat(1000).slice(0, 20000); /* 20 000 characters */

test('a 20 000 character prompt is saved and read back whole, for each work', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-longprompt-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const folder = path.join(root, 'config'); fs.mkdirSync(folder);
  const { Reader } = require('../services/reader.cjs');
  const reader = new Reader({ root, folder, emit: () => {} });
  assert.equal(LONG.length, 20000);
  reader.setWorkPrompt('game-a'); reader.saveWorkPrompt('game-a', LONG);
  reader.setWorkPrompt('game-b'); assert.equal(reader.workPrompt, '');
  reader.setWorkPrompt('game-a'); assert.equal(reader.workPrompt, LONG);
  assert.equal(JSON.parse(fs.readFileSync(path.join(folder, 'game-translation-prompts.json'), 'utf8'))['game-a'], LONG);
});

test('the style clean keeps a long prompt, in the service copy and the reader copy', () => {
  for (const file of ['../core/game-style.js', '../web/reader/modules/game-style.js']) {
    const style = require(file);
    assert.equal(style.clean({ translationPrompt: '  ' + LONG + '  ' }).translationPrompt, LONG, file);
  }
});

test('the whole prompt goes to the model with each line', async () => {
  const { createTranslationService } = require('../core/providers.cjs'), calls = [];
  const translator = createTranslationService(async (url, request) => {
    calls.push(JSON.parse(request.body));
    return { ok: true, json: async () => ({ choices: [{ message: { content: '译文' } }] }) };
  }, 'fixture-key');
  await translator.translate('原文です', { provider: 'gpt', contextEnabled: false, translationPrompt: LONG });
  assert.equal(calls.length, 1);
  assert(calls[0].messages[0].content.endsWith(LONG), 'the system message ends with the full prompt');
});

const hasEdge = [process.env.MEGULIT_EDGE, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p => p && fs.existsSync(p));
const STUB = `(()=>{window.__sent=[];localStorage.clear();
 window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{if(cmd!=='service')return null;const r=args&&args.request||{};
  if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};
  if(r.action==='reader_message'){window.__sent.push(r.message||{});return {replies:[]};}return {};}};})();`;

test('the prompt box can be clicked, typed into and pasted into, shows its length and has no limit', { skip: !hasEdge && 'Edge unavailable' }, async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-promptbox-')), root = path.join(temp, 'root'); fs.mkdirSync(root);
  const service = startService(root); let web, edge;
  t.after(async () => { await edge?.stop(); web?.close(); await service.stop(); await sleep(300); try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });
  web = await startWeb(service); edge = await startEdge(path.join(temp, 'edge'));
  const { send, evaluate } = edge;
  const until = async (js, ms = 60000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await evaluate(js).catch(() => false)) return; await sleep(200); } throw new Error('timed out waiting for ' + js); };
  await send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
  await openAppPage(edge, 'reader', `http://127.0.0.1:${web.address().port}/reader/index.html`);
  await evaluate('window.__megulitChinese.galStatus({bound:true,interfaceMode:"translation"});window.__megulitChinese.workTranslationPrompt("work-1","")');
  await evaluate('window.__megulitChinese.toggleGalMenu()');
  await until("!!document.querySelector('.megulit-cn-dialog[open] [data-menu-key=translate]')");
  await evaluate('document.querySelector(".megulit-cn-dialog[open] [data-menu-key=translate]").click()');
  await until("!!document.querySelector('.megulit-cn-dialog[open] [name=provider]')");
  await evaluate("(()=>{const s=document.querySelector('.megulit-cn-dialog[open] [name=provider]');s.value='deepseek';s.dispatchEvent(new Event('change',{bubbles:true}));s.dispatchEvent(new Event('input',{bubbles:true}));})()"); await sleep(800);
  await evaluate("document.querySelector('[name=galTranslationPrompt]')?.scrollIntoView({block:'center'})"); await sleep(1200);
  await until("!!document.querySelector('[name=galTranslationPrompt]')&&document.querySelector('[name=galTranslationPrompt]').getBoundingClientRect().width>0");
  const box = () => evaluate("(()=>{const t=document.querySelector('[name=galTranslationPrompt]');if(!t)return null;const r=t.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height,hit:hit===t,hitInfo:hit&&(hit.tagName+'.'+hit.className+'|'+(hit.textContent||'').slice(0,20)),maxlength:t.getAttribute('maxlength')}})()");
  const at = await box();
  assert(at && at.w > 50 && at.h > 30, 'the prompt box is on the page and has a size');
  assert.equal(at.hit, true, JSON.stringify(at)+' nothing (the footer, another control) covers the middle of the prompt box');
  assert.equal(at.maxlength, null, 'no maxlength on the box');
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'left', buttons: 0, clickCount: 1 });
  assert.equal(await evaluate("document.activeElement.name"), 'galTranslationPrompt', 'a click puts the cursor in the box');
  for (const ch of 'ab') { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch }); }
  await send('Input.insertText', { text: LONG });
  await sleep(400);
  const value = await evaluate("document.querySelector('[name=galTranslationPrompt]').value");
  assert.equal(value, 'ab' + LONG, 'typed keys and a pasted 20 000 character text are all there');
  const meter = await evaluate("document.querySelector('[data-prompt-meter]').textContent");
  assert(/20002/.test(meter) && /token/.test(meter), 'the box shows its length and a token estimate: ' + meter);
  /* the header: 教程 and × are two controls on one line with a clear gap, × is big enough to hit */
  const g = await evaluate("(()=>{const r=e=>e.getBoundingClientRect(),t=r(document.getElementById('mg-menu-tour')),c=r(document.querySelector('.megulit-cn-dialog[open] .megulit-menu-close'));return {gap:c.left-t.right,dy:Math.abs((t.top+t.height/2)-(c.top+c.height/2)),cw:c.width,ch:c.height}})()");
  assert(g.gap >= 12, 'at least 12px between 教程 and ×: ' + JSON.stringify(g));
  assert(g.dy <= 2, '教程 and × share a centre line: ' + JSON.stringify(g));
  assert(g.cw >= 28 && g.ch >= 28, '× is at least 28x28: ' + JSON.stringify(g));
  assert(await evaluate("!!document.querySelector('[data-prompt-help] ol li:nth-child(2)')&&document.querySelector('[data-prompt-help]').textContent.includes('Ctrl+V')"), 'the help names the copy and paste keys');
});

test('a saved translation prompt can be edited and reopened when only the work is identified', { skip: !hasEdge && 'Edge unavailable' }, async t => {
  const { Reader } = require('../services/reader.cjs');
  const { GameStyleSync } = require('../core/game-style-sync.cjs');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-edit-prompt-'));
  const reader = new Reader({ root: folder, folder, emit() {}, learning: () => ({ status: () => ({}) }) });
  let profile;
  const style = new GameStyleSync({ config: folder }, event => { profile = event; });
  reader.gal = { preferences: {}, styleSync: style, save() {} };
  reader.translator().setKey('https://api.deepseek.com', 'fixture-key');
  const web = await startWeb();
  let edge;
  t.after(async () => {
    await edge?.stop();
    web.close();
    fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });
  edge = await startEdge(path.join(folder, 'edge'));
  await edge.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await edge.send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
  const url = 'http://127.0.0.1:' + web.address().port + '/reader/index.html';
  const dialog = '.megulit-cn-dialog[open]';
  const promptField = '[name=galTranslationPrompt]';
  const box = `document.querySelector('${dialog} ${promptField}')`;

  function waitForVisible(selector) {
    return edge.evaluate(`new Promise(resolve => {
      function check() {
        const field = document.querySelector(${JSON.stringify(selector)});
        if (field?.checkVisibility({ visibilityProperty: true })) resolve();
        else requestAnimationFrame(check);
      }
      check();
    })`);
  }

  async function openTranslationSettings(pid, styleKey) {
    reader.setWorkPrompt('work-a');
    reader.gal.state = { bound: true, interfaceMode: 'translation', gameProcessId: pid, gameStyleKey: styleKey };
    style.configure(reader.gal.preferences, reader.gal.state);
    style.replay();
    const { replies } = await reader.message({ type: 'loadGalPreferences' });
    await openAppPage(edge, 'reader', url);
    await edge.evaluate(`const b = window.__megulitChinese;
      for (const {method, args} of ${JSON.stringify(replies)}) b[method]?.(...args);
      b.gameStyleStatus(${JSON.stringify(profile)});
      b.restoreSettings({provider:'deepseek', model:'deepseek-flash'});`);
    // The mode switch hides the whole page, including the dialog that takes focus when opened.
    await waitForVisible('body');
    await edge.evaluate('window.__megulitChinese.openSettings()');
    await edge.evaluate("document.querySelector('.megulit-cn-dialog[open] [data-menu-key=translate]').click()");
    await waitForVisible(`${dialog}:not([data-surface-pending], .megulit-menu-enter) ${promptField}`);
    return edge.evaluate(box + '.value');
  }

  async function editAndSave(text) {
    await edge.evaluate(`const promptBox = ${box}; promptBox.focus(); promptBox.select();`);
    await edge.send('Input.insertText', { text });
    assert.equal(await edge.evaluate(box + '.value'), text, 'the existing prompt can be replaced in the visible field');
    const messages = await edge.evaluate(`window.__sent.length = 0;
      document.querySelector('.megulit-cn-dialog[open] footer button[type=submit]').click();
      window.__sent`);
    for (const message of messages) await reader.message(message);
  }

  assert.equal(await openTranslationSettings(1, 'a'.repeat(64)), '');
  await editAndSave('保留人名');
  // Binding can identify the library work even when the executable hash used for calibration is unavailable.
  assert.equal(await openTranslationSettings(2, ''), '保留人名');
  await editAndSave('称呼保留敬语');
  assert.equal(await openTranslationSettings(2, ''), '称呼保留敬语', 'reopening reads the second save from disk');
  assert.equal(reader.requestOptions().translationPrompt, '称呼保留敬语', 'new translation requests use the edited prompt');
});
