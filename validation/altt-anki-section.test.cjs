const {legacyNamespace:prior}=require('../web/legacy-data.js');
// SPDX-License-Identifier: GPL-3.0-or-later
/* Alt+T → 学习 → Anki 制卡 (owner 2026-12-14:「学习这边的排版要全面优化 尤其是anki相关的 现在看起来太丑太难受 易读易用性太差了
   很多设置根本就不懂 然后tome相关可以删掉了啊 那是我们的早期demo版」). What the player sees and does there:
   1. whether Anki is connected is the first thing in the section, with one button that connects it. That button opens Anki through
      ankiLaunch (which finds anki.exe itself); there is no separate 启动 Anki / 自动查找 anki.exe / 检查 Anki / 保存学习服务 any more;
   2. a failure says why in plain words: Anki not open, AnkiConnect not installed (with its code to copy), Anki not found (the
      folded 高级设置 opens on the program field);
   3. a field saves when it changes; the music switch has nothing to do while the game voice is off;
   4. in Chinese, English and Japanese, and nowhere the early ToMe demo;
   5. inside the real Alt+T menu the buttons are MeguLit's rounded glass capsules, not the menu's square 2 px buttons.
   The note types the ToMe demo made in a player's Anki stay MeguLit's own (core/anki.cjs ownModel), so their cards keep working. */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { startEdge, startWeb } = require('./library-views-perf.cjs');
const { Anki, fields, extraFields, FRONT, BACK } = require('../core/anki.cjs');
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p => p && fs.existsSync(p));

test('the note types the ToMe demo created stay maintained by MeguLit; others are left alone', async () => {
  /* a player whose cards are in an old ToMe note type: its template is brought up to date in place, nothing is created or renamed;
     a note type of the player's own (Basic) is used as it is and never rewritten */
  for (const [name, own] of [['MeguLit', true], ['ToMe', true], [`${prior}_megumin`, true], ['Basic', false]]) {
    const calls = [], anki = new Anki();
    anki.call = async (c, action) => { calls.push(action); if (action === 'modelNames') return [name];
      if (action === 'modelFieldNames') return fields.concat(extraFields); if (action === 'modelTemplates') return { '日本語': { Front: FRONT, Back: BACK.replace(/\{\{#Game\}\}[^]*?\{\{\/Game\}\}/, '') } }; return null; };
    const { owned } = await anki.prepareModel({ ankiModel: name }, { fixReadings: false });
    assert.equal(owned, own, name);
    assert.equal(calls.includes('updateModelTemplates'), own, name + ': template kept up to date only for MeguLit\'s own note types');
    assert.ok(!calls.includes('createModel') && !calls.some(a => /rename|delete|remove/i.test(a)), name + ': nothing created, renamed or removed');
  }
});

const PAGE = `(async()=>{
 document.body.innerHTML='';const sent=[],configured=[];let lang='zh';window.__megulitI18n={get:()=>lang};
 const replies={ankiStatus:[{error:'连不上 http://127.0.0.1:8765：Anki 没打开，或没装 AnkiConnect 插件（插件代码 2055492159，装完要重启 Anki）'}],
  ankiLaunch:[{error:'ANKI_EXECUTABLE_MISSING'},{value:{launched:true,version:6,decks:['MeguLit','日本語'],models:['MeguLit','Basic']}}]};
 window.__megulitChinese={galStatus(){}};window.__megulitPickExecutable=async()=>'';
 window.__megulitTranslateRequest=raw=>{const m=JSON.parse(raw);sent.push(m);if(m.type!=='v4')return;const b=window.__megulitChinese;
  if(m.action==='load'){setTimeout(()=>b.v4Deliver(m.id,{ankiUrl:'http://127.0.0.1:8765',ankiDeck:'MeguLit',ankiModel:'MeguLit',ankiPath:'',ankiAudio:true,ankiGameMedia:true,ankiVoiceIsolate:true},''),0);return;}
  if(m.action==='configure'){configured.push(m.args);setTimeout(()=>b.v4Deliver(m.id,{...m.args},''),0);return;}
  const queue=replies[m.action];if(queue){const r=queue.length>1?queue.shift():queue[0];setTimeout(()=>r.error?b.v4Deliver(m.id,null,r.error):b.v4Deliver(m.id,r.value,''),0);return;}
  setTimeout(()=>b.v4Deliver(m.id,{},''),0);};
 const load=src=>new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=no;document.head.append(s);});
 const host=document.createElement('div');host.className='megulit-learning-panel';document.body.append(host);await load('/reader/modules/v4.js');
 const tick=(ms=40)=>new Promise(r=>setTimeout(r,ms)),until=async f=>{for(let i=0;i<100&&!f();i++)await tick(30);};
 const section=()=>host.querySelector('.megulit-v4-settings'),none=document.createElement('i'),link=()=>section().querySelector('.mg-anki-link')||none;none.dataset.state='no connection status in the section';
 const seen=()=>{const s=section();const visible=n=>n.checkVisibility();return {text:s.innerText,buttons:[...s.querySelectorAll('button')].filter(visible).map(b=>b.textContent.trim()),card:[...link().querySelectorAll('button')].filter(visible).map(b=>b.textContent.trim()),
  more:s.querySelector('details')?.open===true,state:link().dataset.state};};
 const out={};await until(()=>link()?.dataset.state==='off');out.closed=seen();if(link()===none)return out;
 const press=()=>[...section().querySelectorAll('button')].find(b=>b.textContent.trim()==='连接 Anki').click();
 press();await until(()=>link().dataset.state==='off');out.missing=seen();
 press();await until(()=>link().dataset.state==='ok');out.ok=seen();out.decks=[...section().querySelectorAll('datalist option')].map(o=>o.value);
 out.asked=sent.filter(m=>m.type==='v4'&&/^anki/.test(m.action)).map(m=>m.action);
 const deck=section().querySelector('[data-v4-key=ankiDeck]');deck.value='  日本語 ';deck.dispatchEvent(new Event('change'));
 const media=section().querySelector('[data-v4-key=ankiGameMedia]');media.checked=false;media.dispatchEvent(new Event('change'));await tick(120);
 out.saved=configured.map(c=>({ankiDeck:c.ankiDeck,ankiGameMedia:c.ankiGameMedia}));out.isolateOff=section().querySelector('[data-v4-key=ankiVoiceIsolate]').disabled;
 out.langs={};for(const l of ['en','ja','zh']){lang=l;dispatchEvent(new Event('megulit-language-change'));await tick();out.langs[l]=section().innerText;}
 /* AnkiConnect missing: the reason, and its code to copy */
 replies.ankiStatus=[{error:'没装 AnkiConnect 插件：在 Anki 里点 工具 → 插件 → 获取插件，输入代码 2055492159，装完重启 Anki'}];
 [...section().querySelectorAll('button')].find(b=>b.textContent.trim()==='重新检查').click();await until(()=>link().dataset.state==='off');out.addon=seen();
 return out;})()`;

test('Alt+T Anki 制卡: connection first, one button connects, reasons in plain words, fields save themselves, three languages, no ToMe', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-altt-anki-'));
  const server = await startWeb(), browser = await startEdge(path.join(root, 'edge'));
  t.after(async () => { await browser.stop(); server.close(); await fs.promises.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); });
  await browser.send('Page.navigate', { url: 'http://127.0.0.1:' + server.address().port + '/index.html' });
  await new Promise(r => setTimeout(r, 800));
  const out = await browser.evaluate(PAGE);

  assert.equal(out.closed.state, 'off');
  assert.match(out.closed.text, /还没连上 Anki/);
  assert.match(out.closed.text, /Anki 没打开。点「连接 Anki」会在后台把它打开/);
  assert.deepEqual(out.closed.buttons, ['连接 Anki'], 'one button while Anki is not connected');
  for (const gone of ['启动 Anki', '自动查找 anki.exe', '检查 Anki', '保存学习服务'])
    assert.ok(!out.closed.text.includes(gone), gone + ' is gone');
  assert.equal(out.closed.more, false, 'address, note type and anki.exe are folded away');

  assert.match(out.missing.text, /没找到 Anki/);
  assert.equal(out.missing.more, true, 'Anki not found opens 高级设置 on the program field');
  assert.ok(out.asked.includes('ankiLaunch') && !out.asked.includes('ankiFind'), 'connecting opens Anki itself: ' + out.asked.join(','));

  assert.equal(out.ok.state, 'ok');
  assert.match(out.ok.text, /已连上 Anki/);
  assert.match(out.ok.text, /AnkiConnect 6/);
  assert.deepEqual(out.ok.card, ['重新检查'], 'connected: a quiet check-again, no connect');
  assert.ok(out.decks.includes('日本語'), 'the word book field offers the word books Anki has');

  assert.deepEqual(out.saved, [{ ankiDeck: '日本語', ankiGameMedia: true }, { ankiDeck: '日本語', ankiGameMedia: false }], 'each change saves at once');
  assert.equal(out.isolateOff, true, 'no game voice, nothing to take the music out of');

  assert.match(out.langs.en, /Connected to Anki/);
  assert.match(out.langs.en, /Word book for new cards/);
  assert.match(out.langs.ja, /Anki に接続しました/);
  assert.match(out.langs.ja, /カードを入れる単語帳/);
  assert.match(out.langs.zh, /卡片存进哪个单词本/);
  for (const [l, text] of Object.entries(out.langs)) assert.doesNotMatch(text, /ToMe/i, l + ': the early demo is not mentioned');

  assert.match(out.addon.text, /还没装 AnkiConnect 插件/);
  assert.deepEqual(out.addon.card, ['复制插件代码', '连接 Anki'], 'the add-on code can be copied');
});

test('in the real Alt+T menu the Anki buttons are rounded glass capsules', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-altt-anki-menu-'));
  const server = await startWeb(), browser = await startEdge(path.join(root, 'edge'));
  t.after(async () => { await browser.stop(); server.close(); await fs.promises.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); });
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await browser.send('Page.navigate', { url: 'http://127.0.0.1:' + server.address().port + '/reader/panel-preview.html' });
  for (let i = 0; i < 300 && !await browser.evaluate('window.__megulitPanelPreview?.ready===true').catch(() => false); i++) await new Promise(r => setTimeout(r, 100));
  const look = await browser.evaluate(`(async()=>{const tick=ms=>new Promise(r=>setTimeout(r,ms));
   await window.__megulitPanelPreview.show('menu');await tick(900);
   const tab=[...document.querySelectorAll('.megulit-menu-tabs button')].find(b=>/学习/.test(b.textContent));tab.click();await tick(600);
   const s=document.querySelector('.megulit-cn-dialog[open] [data-menu-category=learn] .megulit-v4-settings');
   for(let i=0;i<60&&!s.querySelector('.mg-anki-link[data-state=off]');i++)await tick(50);
   const b=[...s.querySelectorAll('.mg-anki-link button')].find(n=>n.getClientRects().length)||[...s.querySelectorAll('button')].find(n=>/Anki/.test(n.textContent)),cs=getComputedStyle(b);
   return {text:b.textContent.trim(),radius:parseFloat(cs.borderTopLeftRadius),height:b.getBoundingClientRect().height,blur:cs.backdropFilter,glass:cs.backgroundImage};})()`);
  assert.ok(look.radius >= look.height / 2 - 1, 'a capsule: ' + JSON.stringify(look));
  assert.match(look.blur, /blur/, 'frosted glass');
  assert.match(look.glass, /gradient/, 'the glass fill, not the menu\'s flat button');
  assert.equal(look.text, '连接 Anki');
});
