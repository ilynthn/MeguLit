// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-14 沙耶の唄（沙耶之歌）汉化版: after「换成日文」put the Japanese script.pak back (the Chinese one moved into
   MeguLit's restore backup), the zero-latency dialog said no Chinese translation matched the Japanese script. The
   patch's script is GBK and moves a few waits inside a screen; it has to pair screen by screen. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-saya-restore-'));
process.env.MEGULIT_ROOT = process.env.MEGULIT_WORK = root;
test.after(() => fs.rmSync(root, { recursive: true, force: true }));
const { dispatch } = require('../services/bridge.cjs');
const { openStore } = require('../services/store.cjs');
const { createPak } = require('../core/nitroplus-npk.cjs');
const importer = require('../core/japanese-import-original.cjs');
const api = (action, payload) => dispatch({ action, ...payload });

const encoder = label => {
  const decoder = new TextDecoder(label), map = new Map();
  for (let a = 0x81; a <= 0xfe; a++) for (let b = 0x40; b <= 0xfe; b++) {
    const c = decoder.decode(Buffer.from([a, b]));
    if (c.length === 1 && c !== '�' && !map.has(c)) map.set(c, [a, b]);
  }
  return text => Buffer.from([...text].flatMap(c => c.charCodeAt(0) < 0x80 ? [c.charCodeAt(0)] : map.get(c) || [0x3f]));
};
const sjis = encoder('shift_jis'), gbk = encoder('gbk');

// Replay the bridge stdout, including the process whose script selects the code page.
// Neither the generic font stream nor page OCR has a sentence after source hiding.
async function drawing(t, restored, suffix='') {
  const id = (restored ? 'draw-ja' : 'draw-zh')+suffix;
  const {dir, executable} = chineseGame(id);
  if (restored) await importer.apply(dir, dir, executable);
  await api('text_source_activity', {id, discover:true});
  const provider = require('../services/original-text.cjs').provider(root, executable);
  assert.equal(provider.kind, restored ? 'patch' : 'original');
  const {EventEmitter} = require('node:events'), {PassThrough} = require('node:stream');
  const {HookNative} = require('../core/hook-native.cjs');
  const {OverlayPlacement} = require('../core/overlay-placement.cjs');
  const events = [], placed = [], bridge = new EventEmitter();
  Object.assign(bridge,{stdout:new PassThrough(),stderr:new PassThrough(),stdin:new PassThrough(),kill(){}});
  bridge.stdin.on('finish',()=>bridge.emit('exit',0));
  for (const file of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll']) fs.writeFileSync(path.join(dir,file),'');
  const placement = new OverlayPlacement({root,send:m=>placed.push(m)});
  const h = new HookNative({native:dir,hook:dir,logs:dir}, m => { events.push(m); placement.hook(m); }, () => bridge);
  t.after(() => h.stop());
  h.originalText = provider;
  const prefs = {hookAutoStart:true,bindEnabled:true,hookProfile:'embed',hookHide:true};
  const state = {gameProcessId:process.pid,gameHwnd:'123',processName:'saya',gameStarted:'6393074252169613',bound:true,clientWidth:800,clientHeight:600};
  h.setProfile(require('../core/profiles/index.cjs').profileFor({exe:'saya.exe',exeSha256:require('../The Seed/nitropak/saya-no-uta-jp/game.json').builds[0]}));
  placement.profile = h.profile;
  placement.configure(prefs,state);
  h.configure(prefs,state);
  const send=m=>bridge.stdout.write(JSON.stringify(m)+'\n');
  send({type:'hookProcess',path:executable});
  let run=0;
  const draw=(text,x,y,role='line',hide=true,site='345cf')=>{
    const bytes = (restored ? sjis : gbk)(text);
    const raw = bytes.toString('hex');
    assert.equal(raw.length,4*text.length);
    const line = `ToMe_DRAWRUN engine=nitroplus run=${++run} site=${site} role=${role} win=1 n=${text.length} x0=${x} y0=${y} x1=${x+(text.length-1)*24} y1=${y}${hide?' hid=1':''} raw=${raw}`;
    send({type:'hookEngineDraw',engine:'nitroplus',line});
  };
  return {draw,events,placed,h,send,prefs,state};
}

for (const restored of [false,true]) test('hidden Nitroplus runs paint Japanese and paired Chinese at the NVL pen: '+(restored?'restored':'Chinese'), async t => {
  const {draw,events,placed,h,send} = await drawing(t,restored);
  const script = restored ? ja : zh;
  send({type:'hookAuxText',sourceName:'MultiByteToWideChar',text:'宋体宋体'});
  send({type:'hookName',text:'宋体'});
  h.emitSource(ja.intro,'live');
  draw('　'+script.intro.slice(0,8),0,120);
  assert.equal(events.some(m=>m.hookSource),false,'no early generic stream, no partial sentence');
  draw(script.intro.slice(8),216,120);
  const sources = () => events.filter(m=>m.hookSource);
  assert.deepEqual(sources().map(m=>m.hookSource),[ja.intro]);
  assert.equal(sources()[0].hookSourceEngine,'nitroplus');
  assert.equal(sources()[0].hookSpeaker,'','the ANSI font name is not a speaker');
  assert.ok(events.some(m=>m.type==='hookPatchTranslation'&&m.japanese===ja.intro&&m.chinese===zh.intro));
  const first = placed.find(m=>m.type==='textPlace'&&m.text===ja.intro);
  assert.deepEqual(first?.rects[0],[84,176,24,24]);
  assert.equal(first.rects.length,ja.intro.length);
  draw(script.friend,0,156);
  assert.equal(sources().at(-1).hookSource,ja.friend,'kana in a translated name does not make the narration Japanese');
  assert.deepEqual(sources().at(-1).hookSourceRuby,[['耕司','こうじ']]);
  assert.ok(events.some(m=>m.type==='hookPatchTranslation'&&m.japanese===ja.friend&&m.chinese===zh.friend.replace('（こうじ）','')));
  draw(script.table,0,192);
  draw(script.table,0,192);
  assert.deepEqual(sources().map(m=>m.hookSource),[ja.intro,ja.friend,ja.table]);
  draw(script.hold,0,12);
  assert.deepEqual(placed.findLast(m=>m.type==='textPlacePage')?.lines.map(m=>m.text),[ja.hold]);
  draw(script.past,0,48,'-',false);
  draw(script.past,0,48,'line',false);
  assert.equal(sources().length,4,'the engine owns non-body and visible rows');
  draw('選択',0,12,'-',false,'347c0');
  assert.deepEqual(placed.findLast(m=>m.type==='textPlacePage').lines,[],'choices retire the old page');
  draw(script.hold,0,12);
  assert.equal(placed.findLast(m=>m.type==='textPlacePage').lines[0].text,ja.hold);
  draw(script.past.slice(0,17),0,444);
  draw(script.past.slice(17),0,12);
  const latest=placed.findLast(m=>m.type==='textPlacePage').lines;
  assert.equal(latest.length,1);
  assert.equal(latest[0].text,restored?ja.past.slice(17):ja.past);
  assert.deepEqual(latest[0].rects[0].slice(0,2),[60,68]);
  draw(script.hold.slice(0,5),0,48);
  draw(script.intro,0,84);
  assert.equal(sources().at(-1).hookSource,ja.intro,'a skipped fragment cannot swallow the next sentence');
  assert.equal(h.originalText.drawLine(restored?'「そうなの？」':'「这样吗？」'),restored?'「そうなの？」':'「这样吗？」','preserve literal punctuation when normalized keys collide');
  h.hidingWanted=false;
  h.syncSourceHide();
  assert.deepEqual(placed.findLast(m=>m.type==='textPlacePage').lines,[],'switching off retires all boxes');
  draw(script.table,0,12);
  assert.equal(sources().at(-1).hookSource,ja.intro);
});

let chromium;
try { ({chromium}=require('./helpers/playwright.cjs')); } catch {}
test('Nitroplus script ruby and patch translation stay at the original pen in the reader', {skip:!chromium}, async t=>{
 const {openAppPage}=require('./helpers/edge-page-ready.cjs');
 const {draw,events,placed,h}=await drawing(t,false,'-web');
 draw('　　'+zh.friend,0,120);
 const status=events.find(m=>m.hookSource);
 assert.equal(status?.hookSource,ja.friend);
 const tr=events.find(m=>m.type==='hookPatchTranslation');
 assert.ok(tr?.chinese);
 const browser = await chromium.launch({channel:'msedge', headless:true});
 try {
  const web = path.resolve(__dirname, "../web");
  const page = await browser.newPage({viewport:{width:800,height:600}});
  await page.route('http://reader.test/**', async route => {
   const pathname = new URL(route.request().url()).pathname;
   const file = path.join(web, pathname);
   if (fs.existsSync(file) && fs.statSync(file).isFile()) return route.fulfill({path:file});
   return route.fulfill({status:404, body:''});
  });
  await page.addInitScript(() => {
   window.requests = [];
   window.__TAURI_INTERNALS__ = {transformCallback:() => 1, invoke:async (cmd,args) => {
    const r = args?.request || {};
    if (r.action === 'home') return {preferences:{language:'zh'},games:[]};
    if (r.action === 'reader_bootstrap') return {engines:[],native:{}};
    if (r.action === 'reader_message') { window.requests.push(r.message); return {replies:[]}; }
    return {};
   }};
  });
  await openAppPage(page, 'reader', 'http://reader.test/reader/index.html');
  await page.waitForFunction(() => window.__megulitChinese?.hookReader);
  await page.evaluate(({profile,placed,status})=>{
   const b=window.__megulitChinese;
   // No dictionary readings. Only the original script supplies the name's ruby.
   b.localTokenize=async text=>[...text].map(surface=>({surface,reading:'',source:'SudachiDict Full'}));
   window.MeguLitProfile?.set?.(profile);
   b.galStatus({bound:true,coverEnabled:true,interfaceMode:'translation'});
   b.galLayout({clientX:0,clientY:0,clientWidth:800,clientHeight:600,readerX:60,readerY:68,readerWidth:672,readerHeight:480,surfaceWidth:800,surfaceHeight:600});
   for(const m of placed)b[m.type]?.(m);
   b.galStatus(status);
  },{profile:h.profile,placed,status});
  await page.waitForFunction(text=>window.requests.some(m=>m.text===text&&m.id),tr.japanese,{timeout:6000});
  await page.evaluate(tr=>window.__megulitChinese.deliver(window.requests.findLast(m=>m.text===tr.japanese&&m.id).id,tr.chinese),tr);
  const reader=page.locator('.megulit-hook-reader');
  await page.waitForFunction(text=>document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent===text,tr.chinese,{timeout:6000});
  const token=reader.locator('.char-token').first();
  const cell=await token.boundingBox();
  assert.deepEqual([cell.x,cell.y,cell.width,cell.height].map(Math.round),[108,176,24,24]);
  const ruby=reader.locator('[data-megulit-reading="こうじ"]');
  assert.equal(await ruby.textContent({timeout:3000}),'耕司');
  const cn=await reader.locator('.megulit-cn-output').boundingBox();
  assert.ok(cn.y>=cell.y+24&&cn.y+cn.height<=600);
 } finally { await browser.close(); }
});

test('moved PAK waits pair in both directions only for the calibrated scripts', t=>{
 const seed=require('../core/profiles/seed.cjs');
 const previous=process.env.MEGULIT_SEED_DIR;
 const dir=path.join(root,'waits'),running=path.join(dir,'ja'),patch=path.join(dir,'zh');
 const name='test.txt',voice='<VOICE NAME="青海">';
 const a=sjis(voice+'「行く。<k>'+voice+'本当に？」<k>明日またね。<clear>今日は、晴れだ。<k>終わり。');
 const b=gbk(voice+'「走吧。真的？」<clear>今天，<k>天晴了。<k>结束了。');
 for(const [folder,bytes] of [[running,a],[patch,b]]){
  fs.mkdirSync(folder,{recursive:true});fs.writeFileSync(path.join(folder,'script.pak'),createPak({[name]:bytes}));
 }
 const digest=bytes=>require('node:crypto').createHash('sha256').update(bytes).digest('hex');
 const game=structuredClone(require('../The Seed/nitropak/saya-no-uta-jp/game.json'));
 game.ext={nitroWaits:{ja:digest(a),zh:digest(b),screens:{
  0:{splitZh:[1,4],omitJa:[2,4]},1:{splitJa:[0,4]}
 }}};
 const base=path.join(dir,'seed','nitropak',game.slug);
 fs.mkdirSync(base,{recursive:true});
 fs.writeFileSync(path.join(base,'game.json'),JSON.stringify(game));
 process.env.MEGULIT_SEED_DIR=path.join(dir,'seed');seed.reload();
 t.after(()=>{if(previous==null)delete process.env.MEGULIT_SEED_DIR;else process.env.MEGULIT_SEED_DIR=previous;seed.reload();});
 const {engine,parse}=require('../services/original-engines/nitro-pak.cjs');
 const original=()=>engine.realign({target:running},parse(a),parse(b),patch).lines;
 assert.deepEqual(original(),['青海','「行く。本当に？」','今日は、','晴れだ。','終わり。']);
 const [translated]=engine.patchLines([{name,lines:parse(a).lines}],{running,dirs:[patch]});
 assert.deepEqual(translated.lines,['青海','「走吧。','青海','真的？」','明日またね。','今天，天晴了。','结束了。']);
 fs.writeFileSync(path.join(patch,'script.pak'),createPak({[name]:Buffer.concat([b,Buffer.from('\r')])}));
 assert.deepEqual(original(),Array(5).fill(''),'even a changed wait-file digest revokes the map');
});

test('a cached PAK pairing is refreshed after the reader changes without changing the selected language',async()=>{
 for(const restored of [false,true]){
  const id='cache-'+restored,{dir,executable}=chineseGame(id);
  if(restored)await importer.apply(dir,dir,executable);
  await api('text_source_activity',{id,discover:true});
  const file=path.join(root,'data/config/original-text.json'),config=JSON.parse(fs.readFileSync(file,'utf8'));
  const state=config[id],index=restored?state.patch:state.original,mode=state.mode;
  state.runtime.reader='before-screen-pairs';
  if(restored)index.reader=state.runtime.reader;
  const old=JSON.parse(fs.readFileSync(index.index,'utf8'));
  const target=old.lines.indexOf(restored?zh.intro:ja.intro);
  assert.ok(target>=0);old.lines[target]='残った古い文章。';
  fs.writeFileSync(index.index,JSON.stringify(old));fs.writeFileSync(file,JSON.stringify(config));
  await api('text_source_activity',{id,discover:true});
  const next=require('../services/original-text.cjs').provider(root,executable);
  assert.equal(restored?next.resolve(ja.intro).translation:next.resolve(zh.intro).japanese,restored?zh.intro:ja.intro);
  assert.equal(JSON.parse(fs.readFileSync(file,'utf8'))[id].mode,mode);
 }
});

// The monsters' speech is deliberate noise in the game's own script; the Chinese patch keeps it as it is.
const noise = '『ネェネェ、今度ノ休ミハ、ドッカ遊ビニ行カナイ？』';
const ja = {
  intro: 'ぶよぶよと蠢く肉塊が、暗く粘ついた声でそう言った。',
  friend: '耕司――親友だった。この場にいる皆がそうだ。',
  past: '今はもうその面影さえない。その寂しさに、悲しみに泣いた夜は数知れない。',
  table: '似たような肉塊があと三つ、目の前に並んでいる。',
  hold: '僕に抱き留められたまま、沙耶は上目遣いに僕を見つめ返す。',
  months: 'そうやって三ヶ月。泣いて、泣きはらして、今は嫌悪だけが残った。',
  task: 'それが課題だ。こいつをこなせなければ僕はまた病院に送り込まれるだろう。',
};
const zh = {
  intro: '柔软的蠕动着的肉块，用粘糊糊的声音这样说道。',
  friend: '耕司（こうじ）是我的好友。在场的大家都是。',
  past: '现在已经没有那些相貌了。这种在寂寞，悲伤中哭泣的夜数不胜数。',
  table: '同样的肉块还有三个，排列在眼前。',
  hold: '被抱住的缘故，沙耶用眼珠向上凝视着我。',
  months: '这样度过了三个月。哭啊哭得，现在只有厌恶留了下来。',
  task: '这是个难题。若不能解决的话我会被再一次送回医院里吧。',
};
// The second screen of the patch joins two waits into one: that screen cannot pair line for line. The later screens are the
// rest of the night, one line each (a Japanese backup is taken for one only with 50 Japanese lines or more).
const nights = Array.from({ length: 60 }, (_, i) => [`第${i + 1}夜、僕は${i + 1}個の肉塊を数えて、また眠れなかった。`, `第${i + 1}夜，我数了${i + 1}个肉块，又没能睡着。`]);
nights.push(['「そうなの？」','「这样吗？」'],['「そうなの！」','「这样吗！」']);
const japaneseScript = ['<BACKGROUND SRC="ba01me0">', '<VOICE NAME="青海" SRC="2\\000104">' + noise + '<k>',
  ...['intro', 'friend', 'past', 'table', 'hold'].map(k => '　' + ja[k].replace('耕司','<R TEXT="こうじ">耕司</R>') + '<k>'), '<clear>', '<box type="9">',
  '　' + ja.months + '<k>', '　' + ja.task + '<k>', '<clear>', ...nights.map(([line]) => '　' + line + '<k>\r\n<clear>')].join('\r\n');
const chineseScript = ['<BACKGROUND SRC="ba01me0">', '<VOICE NAME="青海" SRC="2\\000104">' + noise + '<k>',
  ...['intro', 'friend', 'past', 'table', 'hold'].map(k => '　　' + zh[k] + '<k>'), '<clear>', '<box type="9">',
  '　　' + zh.months + '\r\n　　' + zh.task + '<k>', '<k>', '<clear>', ...nights.map(([, line]) => '　　' + line + '<k>\r\n<clear>')].join('\r\n');

function chineseGame(id) {
  const dir = path.join(root, 'games', id);
  fs.mkdirSync(path.join(dir, 'bakup'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'saya.exe'), 'MZ');
  fs.writeFileSync(path.join(dir, 'script.pak'), createPak({ 'script\\沙耶の唄.txt': gbk(chineseScript) }));
  fs.writeFileSync(path.join(dir, 'bakup', 'script.pak'), createPak({ 'script\\沙耶の唄.txt': sjis(japaneseScript) }));
  fs.writeFileSync(path.join(dir, '汉化说明.txt'), Buffer.from('沙耶之歌 汉化补丁 说明', 'utf8'));
  const executable = path.join(dir, 'saya.exe');
  const db = openStore(root);
  try { db.prepare('INSERT INTO games(id,title,executable) VALUES(?,?,?)').run(id, id, executable); }
  finally { db.close(); }
  fs.mkdirSync(path.join(root, 'data', 'config'), { recursive: true });
  fs.writeFileSync(path.join(root, 'data', 'config', 'preferences.json'), JSON.stringify({ scriptTranslation: true }));
  return { dir, executable };
}

async function openDialog(t, id) {
  const { openGameLanguage } = await import(pathToFileURL(path.join(__dirname, '../web/game-language.js')).href);
  const nodes = new Map();
  let onClose;
  const dialog = {
    addEventListener(event, handler) { if (event === 'close') onClose = handler; },
    remove() {}, setAttribute() {},
    showModal() { this.open = true; },
    close() { this.open = false; onClose(); },
    querySelector(selector) {
      if (!nodes.has(selector)) nodes.set(selector, { dataset: {}, removeAttribute() {} });
      return nodes.get(selector);
    },
  };
  const oldDocument = global.document;
  global.document = { createElement: () => dialog, body: { append() {} } };
  t.after(() => { if (dialog.open) dialog.close(); global.document = oldDocument; });
  let sawActivity;
  const opened = new Promise(resolve => { sawActivity = resolve; });
  openGameLanguage({ id, title: id, api, locale: 'zh', esc: String, onActivity: sawActivity });
  await opened;
  return dialog.querySelector.bind(dialog);
}

test('after restoring the Japanese files, zero-latency translation pairs the Chinese script the restore moved aside', async t => {
  const id = 'saya-restored';
  const { dir, executable } = chineseGame(id);
  const restored = await importer.apply(dir, dir, executable);
  assert.equal(restored.replaced, 1);
  assert.ok(fs.existsSync(path.join(dir, importer.BACKUP_DIR, 'files', 'script.pak')), 'the Chinese script sits in the restore backup');

  const query = await openDialog(t, id);
  assert.equal(query('[data-ts-activity]').textContent, '已开启，使用本地配对译文');
  assert.doesNotMatch(query('[data-ts-status]').textContent, /未能配出/);
  assert.match(query('[data-ts-status]').textContent, /已配对本地正文译文/);

  const reader = require('../services/original-text.cjs').provider(root, executable);
  assert.equal(reader.resolve(ja.intro).translation, zh.intro);
  assert.equal(reader.resolve(ja.hold).translation, zh.hold);
  assert.notEqual(reader.resolve(ja.months).translation, zh.months, 'a screen the patch reflowed is not paired line by line');
  assert.equal(reader.resolve(noise).translation, undefined, 'the monsters\' noise stays the script\'s own line');
});

test('undoing the restore brings the Chinese build back as it was', async () => {
  const id = 'saya-undo';
  const { dir, executable } = chineseGame(id);
  const { hookCodepage } = require('../core/hook-codepage.cjs');
  const active = (await api('text_source_activity', { id, discover: true })).active;
  const before = (await api('text_source_status', { id, passive: true }));
  assert.equal(hookCodepage(executable), 936);
  await importer.apply(dir, dir, executable);
  assert.equal((await api('text_source_activity', { id, discover: true })).active, true);
  assert.equal(hookCodepage(executable), 932, 'the Japanese files are read as Shift-JIS');
  importer.restore(dir);
  assert.equal(hookCodepage(executable), 936, 'the Chinese files back, GBK again');
  assert.equal(fs.existsSync(path.join(dir, importer.BACKUP_DIR)), false);
  assert.equal((await api('text_source_activity', { id, discover: true })).active, active);
  const after = await api('text_source_status', { id, passive: true });
  assert.deepEqual([after.status, after.mode], [before.status, before.mode]);
});

/* 2026-12-14 the restored game in the owner's run (hook log 09:31-09:34): the bridge picked MultiByteToWideChar, which only ever
   carries the font name 「ＭＳ Ｐゴシック」; each line of the story came on lstrlenA, CharNextA and GetGlyphOutlineA beside it,
   so Alt+T said 「尚未读到正文」 and the reader showed nothing. Replay of those streams: the reader must get the story. */
test('after restoring the Japanese files, the reader gets the story from the stream that carries the script, not the font name', async t => {
  const id = 'saya-streams';
  const { dir, executable } = chineseGame(id);
  await importer.apply(dir, dir, executable);
  // the game's script is read when its zero-latency source is found, as on launch
  assert.equal((await api('text_source_activity', { id, discover: true })).active, true);
  const { HookNative } = require('../core/hook-native.cjs');
  const { profileFor } = require('../core/profiles/index.cjs');
  const profile = profileFor({ engine: 'nitropak', exeSha256: require('../The Seed/nitropak/saya-no-uta-jp/game.json').builds[0] });
  const events = [], sent = [], timers = [];
  // a clock the replay moves: one page every three seconds, the reader's timers run on it
  let now = 1000;
  const realSet = global.setTimeout, realClear = global.clearTimeout;
  global.setTimeout = (fn, ms) => { const t = { at: now + (ms || 0), fn, unref() {} }; timers.push(t); return t; };
  global.clearTimeout = t => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); };
  t.after(() => { global.setTimeout = realSet; global.clearTimeout = realClear; });
  const wait = ms => { const end = now + ms; for (;;) { timers.sort((a, b) => a.at - b.at); const next = timers[0]; if (!next || next.at > end) break; timers.shift(); now = next.at; next.fn(); } now = end; };
  const h = new HookNative({ native: __dirname, hook: __dirname, logs: path.join(root, 'no-log') }, m => events.push(m), () => {}, () => now);
  h.trace = () => {}; h.setProfile(profile); h.process = {}; h.send = m => sent.push(m); h.target = { name: 'saya.exe' };
  h.originalText = require('../services/original-text.cjs').provider(root, executable);
  const font = 'ＭＳ Ｐゴシック';
  let selected = 'mbtwc';
  for (const key of ['intro', 'friend', 'past', 'table', 'hold']) {
    const line = '　　' + ja[key];
    // as the bridge lists them: the selected stream first, the latest text of each as its sample
    h.state.hookThreads = [
      { id: 'mbtwc', name: 'UserHook45', sample: font, selected: selected === 'mbtwc' },
      { id: 'lstrlenA', name: 'UserHook25', sample: line + line, selected: selected === 'lstrlenA' },
      { id: 'lstrlenA2', name: 'UserHook25', sample: line, selected: selected === 'lstrlenA2' },
      { id: 'charNext', name: 'UserHook18', sample: line.slice(2, -1), selected: selected === 'charNext' },
      { id: 'paths', name: 'UserHook48', sample: 'C:\\Windows\\Fonts\\msgothic.ttc', selected: selected === 'paths' },
    ];
    // the bridge message handler: the stream picks run after each thread list
    if (!h.foreignPick()) h.scriptStreamPick?.();
    const pick = sent.filter(m => m.type === 'select').at(-1);
    if (pick) selected = pick.id;
    h.sourcePage({ type: 'hookSource', sourceName: selected, text: selected === 'mbtwc' ? font : h.state.hookThreads.find(t => t.id === selected).sample }, 'saya.exe');
    wait(3000);
  }
  const sources = events.filter(e => typeof e.hookSource === 'string' && e.hookSource).map(e => e.hookSource.trim());
  assert.ok(sources.includes(ja.table) && sources.includes(ja.hold), 'the story reaches the reader: ' + JSON.stringify(sources));
  assert.ok(!sources.includes(font), 'the font name is never a line');
  const paired = events.filter(e => e.type === 'hookPatchTranslation').map(e => [String(e.japanese).trim(), String(e.chinese).trim()]);
  assert.ok(paired.some(([j, c]) => j === ja.hold && c === zh.hold), 'shown with the patch\'s Chinese: ' + JSON.stringify(paired));
});

/* 2026-12-14 the Chinese build itself (owner, 12-13 17:01): its Japanese script.pak sat in bakup/, but a whole-file pairing drifted
   after the first moved wait and was refused (unrelated text), so the reader had no Japanese line and passed the raw script
   chunks the hook read as Shift-JIS. Screen by screen, each Chinese line the game shows reaches the reader as its Japanese line. */
test('the Chinese build pairs its Japanese backup screen by screen and the reader shows the Japanese line', async t => {
  const id = 'saya-chinese';
  const { executable } = chineseGame(id);
  assert.equal((await api('text_source_activity', { id, discover: true })).active, true);
  const status = await api('text_source_status', { id, passive: true });
  assert.equal(status.status, 'ready');
  assert.equal(status.mode, 'original');
  const reader = require('../services/original-text.cjs').provider(root, executable);
  assert.equal(reader.resolve(zh.intro).japanese, ja.intro);
  assert.equal(reader.resolve(zh.months).japanese, undefined, 'a screen the patch reflowed has no line-for-line original');

  const { HookNative } = require('../core/hook-native.cjs');
  const { profileFor } = require('../core/profiles/index.cjs');
  const events = [], timers = [];
  let now = 1000;
  const realSet = global.setTimeout, realClear = global.clearTimeout;
  global.setTimeout = (fn, ms) => { const x = { at: now + (ms || 0), fn, unref() {} }; timers.push(x); return x; };
  global.clearTimeout = x => { const i = timers.indexOf(x); if (i >= 0) timers.splice(i, 1); };
  t.after(() => { global.setTimeout = realSet; global.clearTimeout = realClear; });
  const wait = ms => { const end = now + ms; for (;;) { timers.sort((a, b) => a.at - b.at); const next = timers[0]; if (!next || next.at > end) break; timers.shift(); now = next.at; next.fn(); } now = end; };
  const h = new HookNative({ native: __dirname, hook: __dirname, logs: path.join(root, 'no-log') }, m => events.push(m), () => {}, () => now);
  h.trace = () => {}; h.target = { name: 'saya.exe' };
  h.setProfile(profileFor({ engine: 'nitropak', exeSha256: require('../The Seed/nitropak/saya-no-uta-jp/game.json').builds[0] }));
  h.originalText = reader;
  // the hook reads the game's ANSI text calls as GBK, the code page of its script (read as Shift-JIS they were lost)
  assert.equal(require('../core/hook-codepage.cjs').hookCodepage(executable), 936);
  // lstrlenA in the Chinese build: the whole script block first, then each line
  h.sourcePage({ type: 'hookSource', sourceName: 'lstrlenA', text: chineseScript.slice(0, 200) }, 'saya.exe');
  wait(3000);
  for (const key of ['intro', 'friend', 'past', 'table', 'hold']) {
    h.sourcePage({ type: 'hookSource', sourceName: 'lstrlenA', text: '　　' + zh[key] }, 'saya.exe');
    wait(3000);
  }
  const sources = events.filter(e => typeof e.hookSource === 'string' && e.hookSource).map(e => e.hookSource.trim());
  assert.ok(sources.includes(ja.table) && sources.includes(ja.hold), 'the Japanese lines reach the reader: ' + JSON.stringify(sources));
  assert.ok(!sources.some(s => /<|BACKGROUND/.test(s)), 'no raw script markup is a line');
  const paired = events.filter(e => e.type === 'hookPatchTranslation').map(e => [String(e.japanese).trim(), String(e.chinese).trim()]);
  assert.ok(paired.some(([j, c]) => j === ja.hold && c === zh.hold), 'shown with the patch\'s Chinese: ' + JSON.stringify(paired));
});

test('in the Chinese build the page read by OCR is shown as its Japanese line, with the patch\'s Chinese', async () => {
  // Live (hidden desktop, 2026-12-14): the patched system.dll hands no whole line to any hooked call, so the reader's only
  // source in this build is the bound window's OCR page (core/saya-page-ocr.cjs); that page is the patch's Chinese.
  const id = 'saya-chinese-ocr';
  const { executable } = chineseGame(id);
  assert.equal((await api('text_source_activity', { id, discover: true })).active, true);
  const reader = require('../services/original-text.cjs').provider(root, executable);
  const { HookNative } = require('../core/hook-native.cjs');
  const events = [];
  const h = new HookNative({ native: __dirname, hook: __dirname, logs: path.join(root, 'no-log') }, m => events.push(m), () => {}, () => 100000);
  h.trace = () => {}; h.target = { name: 'saya.exe' }; h.windowState = { bound: true };
  h.originalText = reader;
  // what OCR made of the box: the last line, wrapped into two rows, with two characters misread
  const rows = [{ text: '被抱住的缘故，沙耶用眼', x: 40, y: 420, w: 700, h: 24 }, { text: '珠向上凝視着我。', x: 40, y: 450, w: 400, h: 24 }];
  h.sayaOcrGroup({ source: 'ocr', id: 1, visible: true, text: rows.map(r => r.text).join(''), rows, sh: 600 });
  h.sayaOcr.flush();
  const sources = events.filter(e => typeof e.hookSource === 'string' && e.hookSource);
  assert.deepEqual(sources.map(e => e.hookSource.trim()), [ja.hold], 'the reader shows the Japanese line, not the Chinese read');
  assert.equal(sources[0].hookSourceEngine, 'saya-page-ocr');
  const paired = events.filter(e => e.type === 'hookPatchTranslation').map(e => [String(e.japanese).trim(), String(e.chinese).trim()]);
  assert.deepEqual(paired, [[ja.hold, zh.hold]], 'with the patch\'s Chinese as its translation');
});
