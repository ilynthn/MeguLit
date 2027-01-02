// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 an RPG Maker XP, VX or VX Ace game no seed knows (core/profiles/engines/rgss.cjs `uncalibrated`): the production Ruby
   script of native/megulithook/RgssPage.rb.h over stand-in RGSS classes (validation/helpers/rgss-lines-standin.rb, a current Ruby, no
   game), what it says through the pipe, and those records through HookNative and OverlayPlacement. The original Ruby 1.8 / 1.9 and
   the finder of RgssLines.h are not covered here (native/megulithook/selftest/rgsslines.cpp has the finder). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const ED = require('../core/engine-draw.cjs');
const TP = require('../core/text-paths.cjs');
const Profiles = require('../core/profiles/index.cjs');
const EngineLines = require('../core/engine-lines.cjs');
const { HookNative } = require('../core/hook-native.cjs');
const { OverlayPlacement } = require('../core/overlay-placement.cjs');
const { seededFor } = require('./helpers/kirikiri-seeded.cjs');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const ruby = [process.env.MEGULIT_RUBY, 'ruby'].filter(Boolean).find(cmd =>
  spawnSync(cmd, ['--disable-gems', '-e', 'print 1'], { encoding: 'utf8', windowsHide: true }).stdout === '1');
const skip = !ruby && 'no Ruby';
const bare = Profiles.profileFor({ engine: 'rgss', exe: 'D:/g/Game.exe' });
const script = () => [...read('native/megulithook/RgssPage.rb.h').matchAll(/R"RGSS\(([\s\S]*?)\)RGSS"/g)].map(m => m[1]).join('');

/* what a game of each generation has beside the built-ins, and how its message window puts text up */
const VX = String.raw`
$game_message=Struct.new(:choice_start,:choice_max).new(99,0)
def put(w,text,x=0,y=0);text.each_char{|c| w.contents.draw_text(x,y,40,24,c);x+=20};end
`;
const XP = String.raw`
$game_temp=Struct.new(:choice_start,:choice_max).new(99,0)
class Bitmap;def text_size(t);Rect.new(0,0,t.each_char.sum{|c| c.ord<256 ? @font.size/2 : @font.size},@font.size);end;end
def put(w,text,x=4,y=0);w.contents.draw_text(x,y,text.size*20,32,text);end
`;
const OPEN = '$bridge=1<<20;$gate=true;Graphics.update\n';
const WINDOW = 'm=Window_Message.new(0,288,544,128)\n';

function play(...parts) {
  const r = spawnSync(ruby, ['--disable-gems', '-Ku'], {
    input: [read('validation/helpers/rgss-lines-standin.rb'), ...parts.map(p => (p === script ? `eval(<<'MEGULIT_PAGE',TOPLEVEL_BINDING)\n${script()}\nMEGULIT_PAGE\n` : p)), 'finish'].join('\n'),
    encoding: 'utf8', timeout: 20000, windowsHide: true,
  });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  return { ...out, step: Object.fromEntries(out.steps.map(([name, wire, shown]) => [name, { wire, shown, records: wire.map(TP.parseChars).filter(Boolean) }])) };
}
const texts = s => s.records.map(r => r.text);

test('only an RPG Maker game nobody calibrated is followed; a seeded one keeps every byte of its settings', () => {
  assert.match(bare.layers, /engine-uncalibrated/);
  assert.equal(bare.draw.rgssLines, true);
  assert.equal(bare.source.engineLines, true);
  assert.match(ED.krkrControlText(ED.settings(bare)), / rgssLines=1/);
  assert.equal(Profiles.DEFAULTS.draw.rgssLines, false);
  const seeded = seededFor('rgss');
  assert.equal(seeded.draw.rgssLines, false);
  assert.doesNotMatch(ED.krkrControlText(ED.settings(seeded)), /rgssLines/);
  const hook = Object.assign(Object.create(HookNative.prototype), { profile: bare });
  assert.equal(hook.bridgeProfile().rgssLines, true, 'the bridge opens the pipe for this game');
  hook.profile = seeded;
  assert.ok(!('rgssLines' in hook.bridgeProfile()));
});

test('VX: a sentence is the game\'s while it is typed, and changes sides in one frame when it stands', { skip }, () => {
  const { step } = play(VX, script, WINDOW, OPEN, String.raw`
'今日は晴れ'.each_char.with_index{|c,i| m.contents.draw_text(i*20,0,40,24,c);step('typing'+i.to_s)}
m.pause=true;step('stands',3)
m.pause=false;m.contents.clear;put(m,'次');step('next')
`);
  assert.deepEqual([0, 1, 4].map(i => step['typing' + i].shown), [['今'], ['今日'], ['今日は晴れ']]);
  assert.deepEqual([0, 1, 4].flatMap(i => texts(step['typing' + i])), []);
  assert.deepEqual(step.stands.shown, ['', '', ''], 'never a frame with both or with neither: told and hidden before the same frame is shown');
  assert.equal(step.stands.records.length, 1);
  const [line] = step.stands.records;
  assert.deepEqual([line.text, line.hidden, line.sw, line.sh, line.em, line.color], ['今日は晴れ', true, 640, 480, 20, '#ffffff']);
  assert.deepEqual(line.rects[1], [36, 306, 20, 20], 'window + padding + where the character was drawn');
  assert.deepEqual([texts(step.next), step.next.shown], [[''], ['次']], 'the page is gone from the reader and the next one is the game\'s until it stands');
});

test('VX Ace: a letter is as large as the game draws it, not as high as the row of its font', { skip }, () => {
  const { step } = play(VX, 'class Bitmap;def text_size(t);Rect.new(0,0,t.length*15,20);end;end\n', script, WINDOW, OPEN, "put(m,'今日は。',0,0);m.pause=true;step('page')\n");
  assert.equal(step.page.records[0].em, 15);
  assert.deepEqual(step.page.records[0].rects[0].slice(1), [308.5, 15, 15]);
});

test('hide off, MeguLit gone: the original is back in that very frame, also with what was drawn meanwhile', { skip }, () => {
  const { step, bitmaps } = play(VX, script, WINDOW, OPEN, String.raw`
put(m,'今日は晴れ。');m.pause=true;step('hidden')
m.contents.blt(300,0,Bitmap.new(8,8).tap{|b| b.draw_text(0,0,8,8,'顔')},Rect.new(0,0,8,8));step('face')
$gate=false;step('alt-h');$gate=true;step('again')
m.pause=false;put(m,'続く',120,0);step('more');m.pause=true;step('whole')
$bridge=nil;step('closed',16);step('after')
$bridge=1<<20;step('back',30)
m.contents.clear;m.dispose;step('end')
`);
  assert.deepEqual(step.hidden.shown, ['']);
  assert.deepEqual(step.face.shown, ['顔'], 'a picture the game puts in is still seen');
  assert.deepEqual([step['alt-h'].shown, step['alt-h'].records.map(r => r.hidden)], [['今日は晴れ。顔'], [false]]);
  assert.deepEqual([step.again.shown, step.again.records.map(r => r.hidden)], [['顔'], [true]]);
  assert.deepEqual([step.more.shown, texts(step.more)], [['顔続く'], []], 'new characters are the game\'s, the reader keeps the first part');
  assert.deepEqual([step.whole.shown, texts(step.whole)], [['顔'], ['今日は晴れ。続く']]);
  assert.equal(step.closed.shown.at(-1), '今日は晴れ。顔続く');
  assert.equal(step.after.shown[0], '今日は晴れ。顔続く');
  assert.deepEqual([step.back.shown.at(-1), texts(step.back).at(-1)], ['顔', '今日は晴れ。続く'], 'MeguLit started again takes the page over');
  assert.equal(bitmaps, 2, 'the window\'s bitmap and the test\'s own: nothing kept');
});

test('without a bridge nothing is hidden and nothing piles up', { skip }, () => {
  const { step, env } = play(VX, script, WINDOW, String.raw`
$gate=true;put(m,'今日は晴れ。');m.pause=true;step('alone',40)
`);
  assert.ok(step.alone.shown.every(s => s === '今日は晴れ。'));
  assert.equal(env.MEGULIT_RGSS_LINES, '1', 'RgssLines.h asks no more');
});

test('a page already on screen when the script comes in stays the game\'s; the next one is followed', { skip }, () => {
  const { step } = play(VX, WINDOW, 'put(m,"前の文。");m.pause=true\n', script, OPEN, String.raw`
step('old',90);m.contents.clear;put(m,'次の文。');step('new')
`);
  assert.ok(step.old.shown.every(s => s === '前の文。'));
  assert.deepEqual(texts(step.old), []);
  assert.deepEqual([texts(step.new), step.new.shown], [['次の文。'], ['']]);
});

test('the name row stays the game\'s and says who speaks; the reading above a word is its ruby', { skip }, () => {
  const { step } = play(VX, script, WINDOW, OPEN, String.raw`
put(m,'【アリス】');put(m,'「おはよう」',0,24);m.pause=true;step('bracket')
m.contents.clear;put(m,'ボブ');put(m,'「やあ」',0,24);step('short')
m.contents.clear;put(m,'空は青い。',0,24);m.contents.font.size=8;m.contents.draw_text(40,16,20,8,'あお');m.contents.font.size=20;step('ruby')
m.contents.clear;put(m,'行くよ');put(m,'もう朝だ。',0,24);step('rows')
`);
  assert.deepEqual([step.bracket.wire[0], texts(step.bracket), step.bracket.shown], ['ToMe_RGSS who text=アリス', ['「おはよう」'], ['【アリス】']]);
  assert.deepEqual([step.short.wire[1], texts(step.short), step.short.shown], ['ToMe_RGSS who text=ボブ', ['', '「やあ」'], ['ボブ']]);
  assert.deepEqual([step.ruby.records[1].text, step.ruby.records[1].ruby, step.ruby.shown], ['空は青い。', [[2, 1, 'あお']], ['']]);
  assert.deepEqual([step.rows.records[1].text, step.rows.shown], ['行くよ\nもう朝だ。', ['']], 'a short first row before no quote is dialogue');
});

/* 2026-12-25 (RPG Maker VX Ace, cloud run): the game typed the sentence for half a second in its own picture, and only then the reader had it. */
const TYPED = String.raw`
$game_message=Struct.new(:texts).new([])
$game_actors={1=>Struct.new(:name).new('健人')};$game_variables={3=>12}
def type(w,text,x=0,y=0);text.each_char{|c| w.contents.draw_text(x,y,40,24,c);x+=w.contents.text_size(c).width;Graphics.update};end
`;
test('a message the game types is told and hidden with its first character, and stays hidden while the rest is typed', { skip }, () => {
  const { step } = play(TYPED, script, WINDOW, OPEN, String.raw`
$game_message.texts=["\\C[2]こいつは\\N[1]。\\C[0]","\\V[3]歳だ。\\."]
type(m,'');m.contents.draw_text(0,0,40,24,'こ');step('first')
type(m,'いつは健人。',20);type(m,'12歳だ。',0,24);step('typed');m.pause=true;step('waits')
$game_message.texts=['次。'];m.pause=false;m.contents.clear;step('cleared')
`);
  assert.deepEqual(step.first.records.map(r => [r.text, r.hidden]), [['こいつは健人。\n12歳だ。', true]]);
  assert.ok(step.first.shown.length > 10 && step.first.shown.every(s => s === ''), 'the game shows none of it, frame after frame');
  assert.deepEqual([texts(step.typed), step.typed.shown], [[], ['']]);
  assert.deepEqual([texts(step.waits), step.waits.shown], [[], ['']], 'nothing told twice');
  assert.deepEqual(texts(step.cleared), ['']);
});
/* 2026-12-25 RPG Maker VX Ace: the second line ended the game with "Script 'Window_Base' line 218: RGSSError occurred. disposed bitmap". */
test('the font the game goes on using is never tied to a bitmap of ours', { skip }, () => {
  const { step } = play(TYPED, script, WINDOW, OPEN, String.raw`
$game_message.texts=['空は青い。'];type(m,'空は青い。');m.pause=true;step('one')
$game_message.texts=['次の文。'];m.pause=false;m.contents.clear;m.contents.font.size=20;type(m,'次の文。');step('two')
$bridge=nil;step('closed',16);m.contents.font.size=20;step('after')
`);
  assert.deepEqual([texts(step.one).length, step.two.shown, step.after.shown], [0, [''], ['次の文。']]);
});
test('a window that puts the characters elsewhere than foreseen has its page back until the page stands', { skip }, () => {
  const { step } = play(TYPED, script, WINDOW, OPEN, String.raw`
$game_message.texts=['空は青い。']
type(m,'空は');step('two');type(m,'青い。',0,24);step('wrapped');m.pause=true;step('waits')
$game_message.texts=['終わる。まだ'];m.pause=false;m.contents.clear;type(m,'終わる。');m.pause=true;step('short')
$game_message.texts=['\\X[1]謎。'];m.pause=false;m.contents.clear;type(m,'謎');step('unknown')
`);
  assert.deepEqual(step.two.shown, ['', '空は青', '空は青い', '空は青い。'], 'the frame it is drawn elsewhere');
  assert.deepEqual([step.wrapped.shown, texts(step.wrapped)], [['空は青い。'], []]);
  assert.deepEqual([texts(step.waits), step.waits.shown[0]], [['空は\n青い。'], '']);
  assert.deepEqual([texts(step.short).at(-1), step.short.shown[0]], ['終わる。', '']);
  assert.deepEqual([texts(step.unknown), step.unknown.shown], [[], ['謎']]);
});
test('the name row of a typed message is there before the page is told, and stays', { skip }, () => {
  const { step } = play(TYPED, script, WINDOW, OPEN, String.raw`
$game_message.texts=['【アリス】','「おはよう」']
m.contents.draw_text(0,0,40,24,'【');step('begun');type(m,'アリス】',20);step('name');type(m,'「お',0,24);step('body')
`);
  assert.deepEqual([texts(step.begun), step.begun.shown.slice(0, 4)], [[], ['【', '【ア', '【アリ', '【アリス']]);
  assert.deepEqual(step.body.shown, ['【アリス】']);
  assert.deepEqual([texts(step.name), texts(step.body)], [[], []], 'told once, with the last character of the name');
});

test('choices inside the message window and in a window of their own are never hidden and never dialogue', { skip }, () => {
  const xp = play(XP, script, WINDOW, OPEN, String.raw`
$game_temp.choice_start=1;$game_temp.choice_max=2
put(m,'どうする？');put(m,'東へ',12,32);put(m,'西へ',12,64);m.active=true;m.index=1;step('xp')
m.active=false;m.contents.clear;step('done')
`).step;
  assert.deepEqual(xp.xp.shown, ['東へ西へ']);
  assert.deepEqual(xp.xp.records.map(r => [r.role || 'line', r.text, r.hidden, r.sel]), [['choice', '東へ', false, false], ['choice', '西へ', false, true], ['line', 'どうする？', true, undefined]]);
  assert.deepEqual(xp.xp.records[1].box, [28, 374, 40, 20]);
  assert.deepEqual(xp.done.records.map(r => [r.role || 'line', r.text]), [['line', ''], ['choice', '']]);
  const ace = play(VX, 'class Window_ChoiceList < Window_Selectable;end\n', script, WINDOW, 'c=Window_ChoiceList.new(300,200,120,80)\n', OPEN, String.raw`
'行きますか'.each_char.with_index{|ch,i| m.contents.draw_text(i*20,0,40,24,ch);Graphics.update}
c.contents.clear;put(c,'はい');put(c,'いいえ',0,24);c.active=true;c.index=0;step('ace')
`).step;
  assert.equal(ace.ace.shown[0], 'はいいいえ');
  assert.deepEqual(ace.ace.records.map(r => [r.role || 'line', r.text]), [['line', '行きますか'], ['choice', 'はい'], ['choice', 'いいえ']]);
});

test('other windows, and a page the script cannot place, stay the game\'s; the reader is told to read the stream', { skip }, () => {
  const { step } = play(VX, script, WINDOW, OPEN, String.raw`
w=Window_Base.new(0,0,200,80);w.contents.draw_text(0,0,80,24,'所持金');step('menu',90)
class Bitmap;alias old_size text_size;def text_size(t);raise 'no size' if t=='壊';old_size(t);end;end
put(m,'文字が壊');m.pause=true;step('bad',3)
m.contents.clear;put(m,'直った。');step('good')
begin;m.contents.draw_text(0,0,1,1,'RAISE');rescue RuntimeError=>e;$env['raised']=e.message;end
`);
  assert.deepEqual([texts(step.menu), step.menu.shown.at(-1)], [[], '所持金']);
  assert.deepEqual([step.bad.wire, step.bad.shown.at(-1).includes('文字が壊')], [['ToMe_RGSS lost what=line'], true]);
  assert.deepEqual(texts(step.good), ['直った。']);
});

test('a shadow drawn first is not a second copy of the sentence', { skip }, () => {
  const { step } = play(XP, script, WINDOW, OPEN, "put(m,'今日は晴れ',5,1);put(m,'今日は晴れ',4,0);step('page')\n");
  assert.deepEqual([texts(step.page), step.page.shown], [['今日は晴れ'], ['']]);
});

test('the reader: one sentence once, in place; gone with the page; a lost page is read from the stream', { skip }, t => {
  const { step } = play(VX, script, WINDOW, OPEN, String.raw`
put(m,'【アリス】');put(m,'「今日は晴れ。」',0,24);m.pause=true;step('one',4)
$gate=false;step('off');$gate=true;step('on')
m.contents.clear;step('gone')
class Bitmap;alias old_size text_size;def text_size(t);raise 'no size' if t=='壊';old_size(t);end;end
put(m,'壊');step('lost',2)
`);
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1e12 });
  const dir = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'megulit-rgss-uncalibrated-'));
  const said = [];
  let page = [];
  const placement = new OverlayPlacement({ root: dir, hidden: line => hook.placedHidden(line.text, line), send: m => { if (m.type === 'textPlacePage') page = m.lines || []; } });
  const hook = new HookNative({ native: dir, hook: dir, config: dir, logs: dir }, m => {
    placement.hook(m);
    if (m.type === 'hook' && m.hookSource && m.hookSequence !== said.at(-1)?.[0]) said.push([m.hookSequence, m.hookSource]);
  }, () => { throw new Error('Native helper started in replay'); });
  hook.setProfile(bare);
  hook.windowState = { bound: true, gameProcessId: 42 };
  placement.profile = bare;
  placement.configure({}, { bound: true, clientWidth: 640, clientHeight: 480 });
  t.after(async () => { placement.stop(); await hook.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  const tell = name => {
    for (const line of step[name].wire) { // HookBridge.cs PagePipe
      if (line.startsWith('ToMe_CHARS ')) hook.charRects(line);
      const who = /^ToMe_RGSS who text=(.+)$/.exec(line);
      if (who) hook.recordSpeaker(who[1]);
      if (line === 'ToMe_RGSS lost what=line') EngineLines.lost(hook, 'line');
    }
    t.mock.timers.tick(1500);
  };
  const stream = text => { hook.sourcePage({ sourceName: 'RGSS3', sourceCode: 'EHQ@1:RGSS301.dll', origin: 'live', text }, 'game'); t.mock.timers.tick(1500); };
  tell('one');
  assert.deepEqual([said.map(s => s[1]), page.map(l => l.text), page[0].rects[0].slice(0, 2), hook.state.hookSpeaker], [['「今日は晴れ。」'], ['「今日は晴れ。」'], [16, 330], 'アリス']);
  stream('「今日は晴れ。」');
  tell('off');
  tell('on');
  assert.equal(said.length, 1, 'the stream, Alt+H and back do not say it again');
  /* 2026-12-24 the letters of a shadow with the measuring 国 between them, and the names of fonts, took the sentence's place */
  stream('。。。。国。。');
  stream('ＭＳゴシックの書体をさがす');
  tell('gone');
  stream('。。。。国。。');
  assert.deepEqual([said.length, page], [1, []], 'what the streams carry beside the engine is no line');
  tell('lost');
  stream('壊れた文です。');
  assert.equal(said.at(-1)[1], '壊れた文です。');
});

test('a record an earlier build calibrated does not hide twice', () => {
  const p = Profiles.profileFor({ engine: 'rgss', auto: { calibrate: { positionSource: 'glyph', hideMethod: 'embed', textBox: { x: 16, y: 300, w: 500, h: 96, client: [640, 480] } }, placement: { firstLineAnchor: 'box' } } });
  assert.equal(p.draw.rgssLines, true);
  assert.equal(p.hide.engineOnly, true, 'the string the game goes on using is never written back');
});

test('nothing is taken over before the engine says ready; then this run\'s profile stops waiting for a calibration', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-rgss-ready-'));
  const checks = p => [p.hide.preflight, p.hide.drawsHidden, p.hide.glyphTrial];
  for (const engine of ['rgss', 'renpy']) {
    const hook = new HookNative({ native: dir, hook: dir, config: dir, logs: dir }, () => {}, () => { throw new Error('Native helper started in replay'); });
    t.after(() => hook.stop());
    const input = { engine, exe: 'D:/g/Game.exe' };
    hook.identity = '4242|1';
    hook.setProfile(Profiles.profileFor(input), input, '4242|1');
    assert.deepEqual(checks(hook.profile), checks(Profiles.DEFAULTS), engine);
    require('../core/engine-body.cjs').ready(hook, engine);
    assert.deepEqual(checks(hook.profile), [false, true, false], engine);
  }
  fs.rmSync(dir, { recursive: true, force: true });
});

/* 2026-12-25 (a VX game live): two streams drew each row of 「そこは…／鍵が…」 as well, so it passed for two options drawn together and was taken off
   the reader while the game, its own text hidden, still showed the page: an empty box */
test('a line of two rows that the engine still has on its page stays, whoever else draws its rows; a list of font names is no line', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rgss-rows-')), rows = ['そこは“開かずのロッカー”よ', '鍵が見つからないからお掃除が出来ないの'];
  for (const reported of [true, false]) {
    const said = [], hook = new HookNative({ native: dir, hook: dir, config: dir, logs: dir }, m => { if (typeof m.hookSource === 'string') said.push(m.hookSource); }, () => {}, () => 100000);
    t.after(() => hook.stop());
    hook.locateChoices = () => {}; hook.setProfile(bare); hook.windowState = { bound: true, gameProcessId: 42 }; hook.gamePid = () => 42;
    if (reported) hook.charRects('ToMe_CHARS engine=rgss line=14 hidden=1 sw=544 sh=416 vx=0 vy=0 vw=0 vh=0 n=33 rects=' + [...rows.join('')].map((_, i) => [128 + i % 13 * 18, 43 + Math.floor(i / 13) * 24, 18, 18].join()).join(';') + ' color=ffffff text=' + rows.join(''));
    else EngineLines.lost(hook, 'run');
    hook.sourcePage({ type: 'hookSource', id: '1', text: rows.join('\n'), sourceName: 'MeguLitBody', sourceCode: 'HW0' });
    for (const text of rows) hook.auxText({ type: 'hookAuxText', text, sourceName: 'GetGlyphOutlineW', role: 0 });
    assert.ok(said.some(s => s.includes(rows[0])), 'the line was read');
    if (reported) assert.notEqual(said.at(-1), '', 'and it stays');
    else assert.equal(said.at(-1), '', 'with no word from the engine its rows are taken for options, as before');
    clearTimeout(hook.choiceTimer);
  }
  const { fontNames } = require('../core/text-sanity.cjs');
  for (const s of ['CourierNewＭＳゴシックUmePlusGothic', 'Courier NewＭＳ ゴシックUmePlus Gothic', 'UmePlus Gothic・ｭ・ｳ 繧ｴ繧ｷ繝・けCourier New',
    'UmePlus GothicUmePlus Gothic・ｭ・ｳ 繧ｴ繧ｷ繝・けCourier New'.repeat(6) + 'UmePlus Gothic・ｭ・ｳ 繧', 'ＭＳＰ明朝', 'ＭＳ Ｐ明朝', 'ＭＳ ゴシック', 'MS PMincho']) assert.equal(fontNames(s), true, s);
  for (const s of ['「Arialって何？」と彼はVerdanaを見ながら静かに言ったのだった。', 'メイリオ', 'ＭＳの明朝体で書かれた手紙', rows[0]]) assert.equal(fontNames(s), false, s);
  const said = [], hook = new HookNative({ native: dir, hook: dir, config: dir, logs: dir }, m => { if (m.hookSource) said.push(m.hookSource); }, () => {}, () => 100000);
  hook.setProfile(bare); hook.sourcePage({ type: 'hookSource', id: '1', text: 'Courier NewＭＳ ゴシックUmePlus Gothic', sourceName: 'GetGlyphOutlineW', sourceCode: 'HW-4' });
  assert.deepEqual(said, []); await hook.stop();
});

/* 2026-12-25 (RPG Maker VX Ace and VX, cloud runs): the title's menu 「続きから遊ぶゲームを終了する」, the name of an event of ours and the fonts' names
   were read and translated before the first sentence: the script goes in with the first text drawn after the hook */
test('nothing of the title is a line while the script is on its way in; a game it cannot go into is read from its streams at once', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rgss-title-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const game = () => {
    const said = [], hook = new HookNative({ native: dir, hook: dir, config: dir, logs: dir }, m => { if (m.hookSource) said.push(m.hookSource); }, () => {}, () => 100000);
    t.after(() => hook.stop());
    hook.locateChoices = () => {}; hook.windowState = { bound: true, gameProcessId: 42 }; hook.gamePid = () => 42; hook.setProfile(bare);
    return { said, hook, stream: text => hook.sourcePage({ type: 'hookSource', id: '1', text, sourceName: 'GetGlyphOutlineW', sourceCode: 'HW8' }) };
  };
  const title = ['MeguLitHold-%lu', '続きから遊ぶゲームを終了する', 'はじめから遊ぶ続きから遊ぶ'];
  const own = game(); title.forEach(own.stream); assert.deepEqual(own.said, []);
  own.hook.setProfile(Profiles.profileFor({ engine: 'rgss', exe: 'D:/g/Game.exe', layoutReady: 'rgss' }));
  assert.match(own.hook.profile.layers, /engine-uncalibrated-ready/);
  for (const text of ['ゲームを終了する', '続きから遊ぶ', '音量画面の大きさ', '戻る']) own.stream(text);
  assert.deepEqual(own.said, [], 'nor any page of the title while the script is in place');
  own.hook.charRects('ToMe_CHARS engine=rgss line=1 hidden=1 sw=544 sh=416 vx=0 vy=0 vw=0 vh=0 n=4 rects=0,0,18,18;18,0,18,18;36,0,18,18;54,0,18,18 color=ffffff text=８月３日');
  assert.deepEqual(own.said, ['８月３日']);
  const without = game(); without.stream('続きから遊ぶゲームを終了する'); without.stream('「もうすぐ雪が降るね」'); assert.deepEqual(without.said, []);
  EngineLines.lost(without.hook, 'run'); assert.deepEqual(without.said, ['「もうすぐ雪が降るね」'], 'the held sentence comes at once');
  const windows = game(); // the game's own message window, of which the script knows nothing
  for (const text of ['「もうすぐ雪が降るね」', '「そうだね」', '「帰ろうか」']) windows.stream(text);
  assert.equal(windows.said.at(-1), '「帰ろうか」');
});

test('S01: the names of the title screen\'s buttons are no line', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-buttons-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const { buttonNames } = require('../core/text-sanity.cjs');
  for (const s of ['スタートボタンロードボタン終了ボタン', 'スタートボタン\nロードボタン']) assert.equal(buttonNames(s), true, s);
  for (const s of ['スタートボタン', '赤いボタンと青いボタン', '「ボタン」', 'このボタンを押すと、終了ボタンが出る。']) assert.equal(buttonNames(s), false, s);
  const said = [], hook = new HookNative({ native: dir, hook: dir, config: dir, logs: dir }, m => { if (m.hookSource) said.push(m.hookSource); }, () => {}, () => 100000);
  hook.setProfile(Profiles.profileFor({ engine: 'kirikiri', exe: 'game.exe' })); hook.sourcePage({ type: 'hookSource', id: '1', text: 'スタートボタンロードボタン終了ボタン', sourceName: 'Krkr2wcs', sourceCode: 'EXHQXN8' });
  assert.deepEqual(said, []);
  hook.sourcePage({ type: 'hookSource', id: '1', text: '「もうすぐ雪が降るね」', sourceName: 'Krkr2wcs', sourceCode: 'EXHQXN8' });
  assert.deepEqual(said, ['「もうすぐ雪が降るね」']); await hook.stop();
});

test('S48: the files a game opens are no line, and their paths go nowhere', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-files-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const { fileNames } = require('../core/text-sanity.cjs');
  const files = ['D:\\games\\作品\\SaveData\\ume.sav', 'C:/games/save.dat', '\\\\server\\games\\a.dat', '三匹が.ain三匹が.ain三匹がGA.ALD三匹がWA.ALD', 'bgm.ald\nse.ald'];
  for (const s of files) assert.equal(fileNames(s), true, s);
  for (const s of ['「C:\\の中を見て」と彼は言った。', 'ファイル名はsave.datだ。', 'save.dat', 'Mr.Smithが来た。', '円周率は3.14だ', '「もうすぐ雪が降るね」', '……。', 'No.12とNo.13']) assert.equal(fileNames(s), false, s);
  const said = [], hook = new HookNative({ native: dir, hook: dir, config: dir, logs: dir }, m => { if (m.hookSource) said.push(m.hookSource); }, () => {}, () => 100000);
  hook.setProfile(Profiles.profileFor({ engine: 'kirikiri', exe: 'game.exe' }));
  for (const text of files) hook.sourcePage({ type: 'hookSource', id: '1', text, sourceName: 'MultiByteToWideChar', sourceCode: 'HS932' });
  assert.deepEqual(said, []);
  hook.sourcePage({ type: 'hookSource', id: '1', text: '「もうすぐ雪が降るね」', sourceName: 'MultiByteToWideChar', sourceCode: 'HS932' });
  assert.deepEqual(said, ['「もうすぐ雪が降るね」']); await hook.stop();
});

/* 2027-01-02 (ほたるゆき: after two minutes of skipping the text box stayed empty for good, the service held one core in fileNames): a list with one other
   character behind it was tried in every division. Sixteen names come first, so that the old expression fails here after seconds and not after years. */
test('S48: a long list of names with something behind it does not hold the next line up', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-names-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const { fileNames, buttonNames } = require('../core/text-sanity.cjs'), took = f => { const at = performance.now(); f(); return performance.now() - at; };
  let now = 100000; const said = [], hook = new HookNative({ native: dir, hook: dir, config: dir, logs: dir }, m => { if (m.hookSource) said.push(m.hookSource); }, () => {}, () => now);
  hook.setProfile(Profiles.profileFor({ engine: 'kirikiri', exe: 'game.exe' }));
  const page = text => hook.sourcePage({ type: 'hookSource', id: '1', text, sourceName: 'MultiByteToWideChar', sourceCode: 'HS932' });
  page('「まだ降らないよ」'); // the list goes through another stream while the line is being read
  now += 3000; const held = took(() => { hook.state.hookThreads = [{ id: '2', sample: 'bg01.png'.repeat(16) + '「' }]; hook.leaveCheck(); page('「もうすぐ雪が降るね」'); });
  assert.equal(said.at(-1), '「もうすぐ雪が降るね」'); await hook.stop();
  assert.ok(held < 700, 'the line came after ' + Math.round(held) + ' ms');
  const buttons = took(() => buttonNames('ボタン'.repeat(36) + '「')); assert.ok(buttons < 200, 'buttonNames ' + Math.round(buttons) + ' ms');
  for (const [names, of, unit] of [['fileNames', fileNames, 'bg01.png'], ['buttonNames', buttonNames, 'ロードボタン']]) {
    const best = n => Math.min(...[1, 2, 3, 4, 5].map(() => took(() => assert.equal(of(unit.repeat(n) + '「'), false)))); best(500);
    const once = best(2000), twice = best(4000); assert.ok(twice < once * 3.5 + 10, names + ': ' + once.toFixed(1) + ' ms, twice as long ' + twice.toFixed(1) + ' ms');
    assert.equal(of(unit.repeat(2000)), true); assert.equal(of(unit), false);
  }
});

/* The linear reading gives what the expressions gave, on every short string of these pieces */
test('S48: names one after another are told as before', () => {
  const { fileNames, buttonNames } = require('../core/text-sanity.cjs');
  const files = /^(?:[^\s\\/:*?"<>|.。、，！？!「」『』（）…]{1,60}\.(?=[0-9]{0,3}[A-Za-z])[A-Za-z0-9]{2,4}[\s,;]*){2,}$/;
  const buttons = /^(?:[ァ-ヶー一-龠々A-Za-zＡ-Ｚａ-ｚ0-9]{1,10}?ボタン[\s、,・/]*){2,}$/;
  const all = (pieces, n) => n ? all(pieces, n - 1).flatMap(s => pieces.map(p => s + p)) : [''];
  const same = (of, old, list) => { let yes = 0; for (const s of list) { const want = old.test(s.trim()); if (want) yes++; assert.equal(of(s), want, JSON.stringify(s)); } assert.ok(yes > 20, 'yes ' + yes); };
  same(fileNames, files, all(['a', '12', '.', '.ogg', '.1234', ',', ' ', '三匹が', '「', 'x'.repeat(59)], 5));
  same(buttonNames, buttons, all(['ボタン', 'ボ', 'ロード', '、', ' ', 'A', '「', '漢字漢字漢字漢字'], 5));
});
