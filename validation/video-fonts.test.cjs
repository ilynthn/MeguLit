// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 影视字幕的字体跟着这一行的语言走，给游戏设的字样不带进来，在影视里挑过的照用。没装 Edge 时跳过页面那两条。 */
const { test, before, after } = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { stage, hasEdge, LAYER } = require('./helpers/video-stage.cjs');
const skip = !hasEdge && '没装 Edge';
/* 片子要比用例长：慢的机器上开菜单、等第三行就要十几秒，20 秒的片子先播完，字幕就没了 */
const line = text => [{ start: 0.2, end: 89, text }];
/* 游戏那边设过的一套：渐变、粗体、大字、大注音 */
const GAME = { japaneseFont: 'notoSansJP', japaneseBold: true, japaneseSize: 36, sizeSource: 'user', textGradient: true, textGradientTop: '#fffaf2', textGradientBottom: '#a8c8ff', rubyScale: 0.6, rubyOffsetY: 0, spacingDefaults: 1 };
let video;
before(async () => { if (hasEdge) video = await stage({ seconds: 90, films: { '/three': [['ja', line('今日はいい天気ですね')], ['zh', line('今天天气真好')], ['en', line('Lovely weather today')]], '/en': [['en', line('We should be going now')], ['zh', line('我们该走了')]] },
  translate: async () => '', settings: { 'text-defaults.json': GAME } }); });
after(() => video?.stop());
/* 每一行真正用的字体（浏览器报的字体文件名）、粗细、字号、颜色 */
async function rows() {
  const out = {};
  for (const [name, css] of [['main', '.megulit-hook-reader .sentence-text'], ['zh', '[data-row]:lang(zh)'], ['en', '[data-row]:lang(en)']]) {
    out[name] = await video.evaluate(`(()=>{const x=${LAYER}.querySelector(${JSON.stringify(css)});if(!x||!x.textContent||!x.getBoundingClientRect().width)return null;const c=getComputedStyle(x),b=x.getBoundingClientRect();return {text:x.textContent,lang:x.closest('[lang]').lang,weight:c.fontWeight,size:parseFloat(c.fontSize)/innerWidth*1920,color:c.color,fill:c.webkitTextFillColor,opacity:c.opacity*getComputedStyle(x.parentNode).opacity,top:b.top}})()`);
    if (out[name]) out[name].font = await video.fontOf(css);
  }
  return out;
}
const near = (value, want, what) => assert.ok(Math.abs(value - want) <= 1, `${what} ${value}，该是 ${want}`);

test('日中英三行各用各的字体，纯白、不带游戏里的渐变和字号', { skip, timeout: 90000 }, async () => {
  await video.open('/three'); await video.evaluate("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'c',code:'KeyC',bubbles:true,cancelable:true}))");
  const more = "[...document.querySelectorAll('.vp-menu [data-tick]')].find(one=>one.textContent.startsWith('英语'))"; await video.until(`!!${more}`, '菜单'); await video.evaluate(`${more}.click()`);
  await video.until(`!!${LAYER}?.querySelector('[data-row]:lang(en)')?.textContent`, '第三行'); await video.sleep(300);
  const { main, zh: assist, en: third } = await rows();
  assert.match(main.font, /BIZ UDPGothic/); assert.match(assist.font, /Noto Sans SC/); assert.match(third.font, /^Inter/);
  assert.deepEqual([main.lang, assist.lang, third.lang], ['ja', 'zh-Hans', 'en']); assert.deepEqual([main.weight, assist.weight, third.weight], ['700', '500', '500']);
  near(main.size, 48, '日文'); near(assist.size, 48 * 0.64, '中文译文'); near(third.size, 48 * 0.576, '英文译文');
  assert.equal(main.color, 'rgb(255, 255, 255)'); assert.equal(main.fill, main.color); assert.match(assist.color, /^(rgb\(255, 255, 255\)|color\(srgb 1 1 1\))$/);
  assert.deepEqual([main.opacity, assist.opacity, third.opacity], [1, 1, 1]);
  /* 中文拖到最下面、关掉再打开：顺序记着，字体还是跟着语言 */
  const order = "[...document.querySelectorAll('.vp-pick')].map(one=>one.textContent[0]).join('')"; assert.equal(await video.evaluate(order), '日中英');
  const grip = at => video.evaluate(`(b=>({x:b.x+b.width/2,y:b.y+b.height/2}))(document.querySelectorAll('[data-grip]')[${at}].getBoundingClientRect())`), from = await grip(1), to = await grip(2);
  await video.mouse('mouseMoved', from.x, from.y); await video.mouse('mousePressed', from.x, from.y); for (const part of [0.4, 0.8, 1]) await video.mouse('mouseMoved', to.x, from.y + (to.y - from.y) * part); await video.mouse('mouseReleased', to.x, to.y);
  await video.until(`${order}==='日英中'`, '拖好了'); await video.close();
  await video.open('/three'); await video.until(`!!${LAYER}?.querySelector('[data-row]:lang(en)')?.textContent&&!!${LAYER}?.querySelector('[data-row]:lang(zh)')?.textContent`, '换过来的两行'); await video.sleep(300);
  const swapped = await rows(); assert.ok(swapped.main.top < swapped.en.top && swapped.en.top < swapped.zh.top, '换过来了'); assert.match(swapped.zh.font, /Noto Sans SC/); assert.match(swapped.en.font, /^Inter/);
  await video.close();
});

test('英语原片的原文用 Inter', { skip, timeout: 60000 }, async () => {
  await video.open('/en'); await video.until(`!!${LAYER}?.querySelector('[data-row]:lang(zh)')?.textContent`, '译文'); await video.sleep(300);
  const { main, zh: assist } = await rows(); assert.match(main.font, /^Inter/); assert.equal(main.weight, '600'); near(main.size, 46, '英文'); assert.match(assist.font, /Noto Sans SC/); await video.close();
});

test('影视有自己的默认字样；在影视里改过的照用，游戏那份一字不动', () => {
  const { LibraryReader } = require('../services/library-reader.cjs'), folder = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-video-style-')), file = name => path.join(folder, name);
  const style = prefs => Object.assign(Object.create(LibraryReader.prototype), { runtime: { folder }, file: file('library-reader-preferences.json') }).style(prefs, { videoId: 'one' }).replies.find(one => one.args[0].gameStyleEffectivePrefs).args[0].gameStyleEffectivePrefs;
  try {
    const kept = JSON.stringify(GAME); fs.writeFileSync(file('text-defaults.json'), kept);
    const fresh = style({ type: 'videoStyle' });
    assert.deepEqual([fresh.japaneseFont, fresh.japaneseSize, fresh.rubyScale, fresh.textColor, fresh.textGradient, fresh.japaneseBold], ['bizUDPGothic', 32, 0.42, '#ffffff', false, false]);
    /* 以前存的：自己挑的字体、颜色、字号照旧，跟着抄进去的默认注音大小不算 */
    const key = require('node:crypto').createHash('sha256').update('video:one').digest('hex');
    fs.writeFileSync(file('video-style-profiles.json'), JSON.stringify({ version: 3, entries: { [key]: { name: 'x', savedAt: 5, textSavedAt: 5, sizes: 1, prefs: { japaneseFont: 'yuMincho', japaneseFontSource: 'user', textColor: '#ffee88', colorSource: 'user', japaneseSize: 40, sizeSource: 'user', rubyScale: 0.55 } } } }));
    const mine = style({ type: 'videoStyle' });
    assert.deepEqual([mine.japaneseFont, mine.textColor, mine.japaneseSize, mine.rubyScale], ['yuMincho', '#ffee88', 40, 0.42]);
    assert.equal(fs.readFileSync(file('text-defaults.json'), 'utf8'), kept);
    const { defaults } = require('../core/game-style.js'); assert.deepEqual([defaults.japaneseFont, defaults.japaneseSize, defaults.rubyScale], ['notoSansJP', 34, 0.55]);
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});
