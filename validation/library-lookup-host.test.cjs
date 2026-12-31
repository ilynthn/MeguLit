// SPDX-License-Identifier: GPL-3.0-or-later
/* 文库、漫画、日报的点读用游戏阅读层同一张点读框、同一个胶囊和设置面板（web/lookup-host.js、web/reader/library-bootstrap.js、
   services/library-reader.cjs）：宿主只放行查词、解释、翻译、做卡和设置，出处记这本书，不碰游戏；旧的黑金点读框不再存在。 */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-library-lookup-'));
  fs.mkdirSync(path.join(dir, 'data', 'config'), { recursive: true });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const events = [];
  const runtime = { root: dir, folder: path.join(dir, 'data', 'config'), libraryOnly: () => true, emit: (name, data) => events.push([name, data]),
    learning: () => ({ status: () => ({ learningMessage: 'ready' }) }), config: () => ({}) };
  const { LibraryReader } = require('../services/library-reader.cjs');
  const host = new LibraryReader(runtime);
  const passed = [];
  host.reader.message = async message => { passed.push(message); return { replies: [{ method: 'ok', args: [message.type] }] }; };
  return { dir, host, passed, events };
}

test('文库宿主只放行查词和设置：会动游戏、钩子、窗口的消息到不了阅读服务', async t => {
  const { host, passed } = fixture(t);
  for (const type of ['galBind', 'galUnbind', 'hookStart', 'hookSelect', 'galMenu', 'galLookup', 'galHitRegions', 'galToggleCover', 'galToggleMode',
    'gameStyleSync', 'gameFontsApply', 'settingsReset', 'galShutdown', 'textPosMapSave', 'revealProgress']) {
    assert.deepEqual(await host.message({ type }), { replies: [] }, type);
  }
  assert.deepEqual(passed, []);
  /* learningRequest 由文库作用域自己接（不带游戏人名），在下面单独验证 */
  for (const type of ['lookupExplain', 'lookupTranslate', 'lookupCancel', 'lookupConfigure', 'configure', 'keyStatus', 'dictStatus']) {
    assert.deepEqual((await host.message({ type })).replies, [{ method: 'ok', args: [type] }], type);
  }
  assert.equal(host.reader.active(), true, '「仅文库」时游戏阅读层停用，文库里的点读照常可用');
});

test('要游戏画面的动作被拒绝；做卡走词典那条路，例句是书里这一句，出处是这本书', async t => {
  const { dir, host, passed } = fixture(t);
  assert.deepEqual(await host.message({ type: 'v4', id: 7, action: 'ankiScreenshot' }), { replies: [{ method: 'v4Deliver', args: [7, null, 'LIBRARY_HOST'] }] });
  assert.deepEqual(await host.message({ type: 'v4', id: 8, action: 'calibrate' }), { replies: [{ method: 'v4Deliver', args: [8, null, 'LIBRARY_HOST'] }] });
  assert.deepEqual(passed, []);
  const { openStore } = require('../services/store.cjs');
  const db = openStore(dir);
  try { db.prepare("INSERT INTO novels(id,title,languages,local_path,added_at) VALUES('novel-1','坊っちゃん','ja','book.epub',1)").run(); } finally { db.close(); }
  await host.message({ type: 'v4', id: 9, action: 'anki', args: { text: '親譲りの無鉄砲で損ばかりしている。', start: 4, end: 7 } },
    { bookId: 'novel-1', translation: '从小就吃亏。' });
  assert.equal(passed.length, 1);
  assert.deepEqual(passed[0].args, { text: '親譲りの無鉄砲で損ばかりしている。', start: 4, end: 7, dictionary: true,
    sentence: '親譲りの無鉄砲で損ばかりしている。', translation: '从小就吃亏。', bookId: 'novel-1', bookTitle: '坊っちゃん', source: { kind: 'novel', workId: 'novel-1', title: '坊っちゃん' } });
  await host.message({ type: 'v4', id: 10, action: 'speak', args: { text: '無鉄砲', start: 0, end: 3 } }, { bookId: 'novel-1' });
  assert.deepEqual(passed[1].args, { text: '無鉄砲', start: 0, end: 3, dictionary: true, sentence: '無鉄砲' }, '发音和做卡用同一个读法：不套游戏人名和游戏注音');
});

test('收藏句子：书里的句子连同位置进这本书的摘录和「学习 → 句子」，日报的句子不带出处', async t => {
  const { dir, host, events } = fixture(t);
  const { openStore } = require('../services/store.cjs');
  let db = openStore(dir);
  try { db.prepare("INSERT INTO novels(id,title,languages,local_path,added_at) VALUES('novel-1','坊っちゃん','ja','book.epub',1)").run(); } finally { db.close(); }
  const context = { bookId: 'novel-1', translation: '从小就吃亏。', excerpt: { chapterIdx: 0, paragraph: 2, start: 0, end: 23 } };
  const text = '親譲りの無鉄砲で小供の時から損ばかりしている。';
  assert.deepEqual(await host.message({ type: 'sentenceState', text }, context), { replies: [{ method: 'sentenceState', args: [text, false, '', false] }] });
  assert.deepEqual(await host.message({ type: 'sentenceSave', text }, context), { replies: [{ method: 'sentenceState', args: [text, true, '', true] }] });
  assert.deepEqual(events.at(-1), ['reader-event', { type: 'sentence-saved' }]);
  db = openStore(dir);
  try {
    const excerpt = require('../services/novel/library.cjs').excerpts(db, 'novel-1')[0];
    assert.deepEqual({ text: excerpt.text, translation: excerpt.translation, paragraph: excerpt.paragraph, start: excerpt.start, end: excerpt.end },
      { text, translation: '从小就吃亏。', paragraph: 2, start: 0, end: 23 });
    const saved = db.prepare('SELECT text,translation,original FROM saved_sentences').all();
    assert.equal(saved.length, 1);
    assert.equal(JSON.parse(saved[0].original).bookId, 'novel-1');
  } finally { db.close(); }
  assert.deepEqual(await host.message({ type: 'sentenceState', text }, context), { replies: [{ method: 'sentenceState', args: [text, true, '', false] }] });
  assert.deepEqual(await host.message({ type: 'sentenceDelete', text }, context), { replies: [{ method: 'sentenceState', args: [text, false, '', false] }] });
  db = openStore(dir);
  try {
    assert.equal(db.prepare('SELECT COUNT(*) n FROM saved_sentences').get().n, 0);
    assert.equal(require('../services/novel/library.cjs').excerpts(db, 'novel-1').length, 0, '摘录跟着句子一起删');
  } finally { db.close(); }
  /* 日报：没有书 */
  assert.deepEqual(await host.message({ type: 'sentenceSave', text: '本日は晴れ。', translation: '今天晴。' }, { link: 'https://example.invalid/a' }),
    { replies: [{ method: 'sentenceState', args: ['本日は晴れ。', true, '', true] }] });
  db = openStore(dir);
  try { assert.deepEqual(db.prepare('SELECT game_id,text,translation FROM saved_sentences').all().map(row => ({ ...row })), [{ game_id: null, text: '本日は晴れ。', translation: '今天晴。' }]); } finally { db.close(); }
});

test('文库没有游戏：译文显示、注音这类按游戏存的设置单独存一份，不写进任何游戏的设置', async t => {
  const { dir, host } = fixture(t);
  const before = (await host.message({ type: 'loadGalPreferences' })).replies.find(reply => reply.method === 'restoreGalSettings').args[0];
  await host.message({ type: 'galConfigure', settings: { ...before, japaneseSize: 41 } });
  const after = (await host.message({ type: 'loadGalPreferences' })).replies.find(reply => reply.method === 'restoreGalSettings').args[0];
  assert.equal(after.japaneseSize, 41);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'data', 'config')).sort(), ['library-reader-preferences.json']);
});

test('「仅文库」拦的是游戏阅读层；文库作用域的消息先分流', () => {
  const runtime = read('services/runtime.cjs');
  const scoped = runtime.indexOf("request.scope==='library'"), gate = runtime.indexOf("if(this.libraryOnly()&&['reader_attach','reader_standby','reader_message','reader_invoke']");
  assert.ok(scoped > 0 && gate > scoped);
});

test('宿主页加载阅读层同一份模块，不连游戏、不上报阅读层状态，消息都带文库作用域', () => {
  const boot = read('web/reader/library-bootstrap.js');
  assert.match(boot, /import \{modules\} from '\.\/module-list\.js'/);
  assert.match(boot, /script\.src='modules\/'\+name\+'\.js'/);
  assert.doesNotMatch(boot, /native\('reader_connect'\)|reader_health|reader_attach|window_action',\{action/);
  for (const call of boot.match(/api\('reader_(?:message|invoke)',\{[^}]*/g)) assert.match(call, /scope:'library'/, call);
  assert.match(read('web/reader/library.html'), /<body class="megulit-ui-normal megulit-library-host">/);
});

test('点读框和胶囊各只有一份：阅读页不再自己画卡片', () => {
  const selection = read('web/reader/modules/selection.js');
  assert.match(selection, /b\.lookupAt=async/);
  assert.match(selection, /b\.lookupRange=/);
  for (const file of ['web/daily-view.js', 'web/novel-web.js', 'web/novel-reader.js', 'web/novel-comic.js']) {
    const source = read(file);
    assert.match(source, /from '\.\/lookup-host\.js'/, file);
    assert.doesNotMatch(source, /bindLookup|data-rd-anki|nr-pop|nv-comic-dictionary|api\('dictionary'|api\('daily_anki'|speech_preview/, file);
  }
  assert.doesNotMatch(read('web/novel.css'), /\.nr-pop\b|\.nv-comic-word\b/);
  assert.doesNotMatch(read('web/daily.css'), /\.rd-pop li|\.rd-t\.on/);
});

test('胶囊在文库里用自己的位置键，默认右下角；游戏里的默认值不变', () => {
  const core = require('../web/reader/modules/capsule.js');
  assert.deepEqual(core.clean({}), { on: true, style: 'a', a: { x: .5 }, b: { side: 'right', y: .42 }, c: { corner: 'tl' }, out: { on: false, x: 0, y: 0 } });
  const boot = read('web/reader/library-bootstrap.js');
  assert.match(boot, /capsule:\{key:'megulit-capsule-library',home:\{out:\{on:true,x:1e5,y:1e5\}\}/);
  /* 右下角：外置位置按窗口夹住，远大于窗口的坐标落在右下 */
  const home = core.clean({ out: { on: true, x: 1e5, y: 1e5 } });
  assert.deepEqual(core.placeOut({ x: home.out.x, y: home.out.y }, { w: 120, h: 32 }, { w: 1280, h: 720 }), { x: 1280 - 10 - 120, y: 720 - 10 - 32, fits: true, out: true });
});

test('界面文字：胶囊在文库里的说明三种语言都有', () => {
  const capsule = read('web/reader/modules/capsule.js');
  for (const key of ['menuTipHost', 'setHintHost', 'rowLearn', 'rowTranslate', 'learn:', 'voice:']) assert.equal(capsule.split(key).length - 1 >= 3, true, key);
});

/* ---- 审查意见（#1766） ---- */

test('书和新闻里的字不按当前游戏的人名、游戏注音来读：查词、分词、上下文解释都不带游戏上下文', async t => {
  const { host, passed } = fixture(t);
  const calls = [];
  host.runtime.learning = () => ({ status: () => ({}), request: async (command, args, language, options) => { calls.push([command, options]); return { start: 0, end: 2, entries: [] }; } });
  host.reader.prefs = () => ({ learnerLanguage: 'zh' });
  const reply = await host.message({ type: 'learningRequest', id: 3, command: 'lookup_at_position', args: { text: '圭一は笑った', position: 0 }, language: 'zh', engine: 'sudachi' });
  assert.deepEqual(reply.replies[0].args.slice(0, 1), [3]);
  assert.deepEqual(passed, [], '不经过 Reader 里固定带 names:true 的那一段');
  /* 上下文解释在 Reader 里先经 invoke 查一次本地词条；设置面板的旧命令也走 invoke */
  await host.reader.invoke('lookup_exact', { text: '圭一は笑った', start: 0, end: 2 });
  await host.reader.invoke('tokenize_text', { text: '圭一は笑った' });
  assert.deepEqual(calls, [['lookup_at_position', { names: false }], ['lookup_exact', { names: false }], ['tokenize_text', { names: false }]]);
  /* 游戏那边的实例一个字没动：不清人名表 */
  assert.doesNotMatch(read('services/library-reader.cjs'), /useNames\(|\.names\s*=|gameReadings\s*=/);
});

test('漫画整格对白的译文进收藏和 Anki：点读框刚翻出来的整句，收藏句子和做卡都带上', async t => {
  const { dir, host, passed } = fixture(t);
  const text = '意外に知らない。';
  host.reader.message = async message => {
    passed.push(message);
    return { replies: message.type === 'lookupTranslate' ? [{ method: 'lookupDeliver', args: [message.id, { text: '出乎意料地不知道。', kind: 'translation' }, ''] }] : [] };
  };
  const { openStore } = require('../services/store.cjs');
  let db = openStore(dir);
  try { db.prepare("INSERT INTO novels(id,title,languages,local_path,added_at) VALUES('novel-1','漫画','ja','document.pdf',1)").run(); } finally { db.close(); }
  const context = { bookId: 'novel-1', sentence: text, excerpt: { page: 3, chapterIdx: 2 } };
  /* 点读框对整格对白做选区翻译 */
  await host.message({ type: 'lookupTranslate', id: 1, args: { text, start: 0, end: [...text].length } }, context);
  await host.message({ type: 'sentenceSave', text, translation: '' }, context);
  db = openStore(dir);
  try {
    assert.equal(require('../services/novel/library.cjs').excerpts(db, 'novel-1')[0].translation, '出乎意料地不知道。');
    assert.equal(db.prepare('SELECT translation FROM saved_sentences').get().translation, '出乎意料地不知道。');
  } finally { db.close(); }
  await host.message({ type: 'v4', id: 2, action: 'anki', args: { text, start: 3, end: 7 } }, context);
  assert.equal(passed.at(-1).args.translation, '出乎意料地不知道。');
  /* 只翻了其中一段时，那不是这一整句的译文 */
  await host.message({ type: 'lookupTranslate', id: 3, args: { text, start: 3, end: 7 } }, context);
  await host.message({ type: 'v4', id: 4, action: 'anki', args: { text, start: 3, end: 7 } }, context);
  assert.equal(passed.at(-1).args.translation, '');
});

test('书架的设置面板里 Anki 路径旁的「浏览…」能用：宿主接上原生的选文件', () => {
  const boot = read('web/reader/library-bootstrap.js');
  assert.match(boot, /window\.__megulitPickExecutable=\(\)=>native\('pick_executable'\)/);
  assert.match(boot, /\['service','pick_image','pick_executable'\]\.includes\(command\)/);
  /* 面板里用的就是这个名字 */
  assert.match(read('web/reader/modules/v4.js'), /window\.__megulitPickExecutable\(\)/);
});

test('焦点在点读层里时，阅读页的翻页键转给阅读页', () => {
  const boot = read('web/reader/library-bootstrap.js');
  assert.match(boot, /READING_KEYS=new Set\(\['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '\]\)/);
  assert.match(boot, /page\.dispatchEvent\(new page\.KeyboardEvent\('keydown'/);
  assert.match(boot, /onMenuClosed:/);
});

test('书架选区翻译使用设置中的引擎，并区分认证失败后的替代译文', async t => {
  const { host } = fixture(t);
  delete host.reader.message;
  const { reader } = host;
  const sentence = 'まだお月様がゆっくりと空を遊びまはつてゐるのに、時を作つて啼きました。';
  fs.writeFileSync(path.join(reader.folder, 'preferences.json'), JSON.stringify({ provider: 'claude', scriptTranslation: false }));
  reader.runtime.local = () => ({ status: () => ({ installed: true }) });
  reader.runtime.models = () => ({ status: () => ({ models: [{ installed: true }] }) });
  reader.localReady = async () => {};
  let authenticated = true;
  const calls = [];
  reader.translation = {
    hasKey: base => base.includes('anthropic.com'),
    async translate(text, { provider }) {
      assert.equal(text, sentence);
      calls.push(provider);
      if (provider === 'claude') {
        if (authenticated) return '月亮还在天上悠游，公鸡就打起鸣来。';
        throw Error('API 密钥无效或没有此模型的权限');
      }
      return '替代译文';
    }
  };
  const select = async () => (await host.message({ type: 'lookupTranslate', id: 1,
    args: { text: sentence, start: 0, end: [...sentence].length } })).replies[0].args[1];
  const selected = await select();
  assert.deepEqual(calls, ['claude']);
  assert.equal(selected.provider, 'claude');
  assert.equal(selected.text, '月亮还在天上悠游，公鸡就打起鸣来。');
  assert.equal(selected.fallback, undefined);
  authenticated = false;
  reader.runtime.local = () => ({ status: () => ({ installed: false }) });
  calls.length = 0;
  const replacement = await select();
  assert.deepEqual(calls, ['claude','microsoft']);
  assert.deepEqual(replacement.fallback, { from: 'claude', reason: 'auth' });
  assert.deepEqual([replacement.provider,replacement.text], ['microsoft','替代译文']);
});

test('手动选区等候已选 API，不让台词的 2.5 秒并行机翻抢先返回', async t => {
  const { host } = fixture(t);
  delete host.reader.message;
  const reader = host.reader;
  fs.writeFileSync(path.join(reader.folder, 'preferences.json'), JSON.stringify({ provider: 'claude', scriptTranslation: false }));
  let finish;
  const calls = [];
  reader.translation = {
    hasKey: url => url.includes('anthropic.com'),
    translate(text, { provider }) {
      calls.push(provider);
      return provider === 'claude' ? new Promise(resolve => { finish = resolve; }) : Promise.resolve('机翻');
    }
  };
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const reply = host.message({ type: 'lookupTranslate', id: 3, args: { text: '月が出た', start: 0, end: 4 } });
  t.mock.timers.tick(3000);
  finish('月亮出来了');
  const result = (await reply).replies[0].args[1];
  assert.deepEqual(calls, ['claude']);
  assert.equal(result.text, '月亮出来了');
});
