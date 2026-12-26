// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 (PR 2720 review, RPG Maker XP, VX and VX Ace nobody calibrated): once the engine had told one sentence, every text stream was
   held back (core/engine-lines.cjs, RGSS is the sole source), and the page script followed Window_Message alone. What VX Ace's Show
   Scrolling Text draws (Window_ScrollText), or a message window a game's scripts put in Window_Message's place, then reached nobody: the
   reader stood on the line before. The page script (native/megulithook/RgssPage.rb.h) now tells a window of the game's scripts as a story
   window while what it draws is the message the event shows; it stays the game's (never hidden). Menus, item lists and shop text are no
   story. Same stand-in as validation/rgss-uncalibrated.test.cjs: the production Ruby over stand-in RGSS classes, a current Ruby. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const TP = require('../core/text-paths.cjs');
const Profiles = require('../core/profiles/index.cjs');
const { HookNative } = require('../core/hook-native.cjs');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const ruby = [process.env.MEGULIT_RUBY, 'ruby'].filter(Boolean).find(cmd =>
  spawnSync(cmd, ['--disable-gems', '-e', 'print 1'], { encoding: 'utf8', windowsHide: true }).stdout === '1');
const skip = !ruby && 'no Ruby';
const script = () => [...read('native/megulithook/RgssPage.rb.h').matchAll(/R"RGSS\(([\s\S]*?)\)RGSS"/g)].map(m => m[1]).join('');

/* VX Ace: the event's message and how a window draws text (Window_Base#draw_text_ex, one character at a time) */
const ACE = String.raw`
$game_message=Struct.new(:choice_start,:choice_max,:texts).new(99,0,[])
def ex(w,text,x=0,y=0);text.split("\n").each{|row| x0=x;row.each_char{|c| w.contents.draw_text(x0,y,40,24,c);x0+=20};y+=24};end
class Window_ScrollText < Window_Base
 def initialize;super(0,0,544,416);self.contents=nil;end
 def start;self.contents=Bitmap.new(512,24*6);ex(self,$game_message.texts.join("\n"));end
 def finish;self.contents=nil;$game_message.texts=[];end
end
class Window_ItemList < Window_Selectable;end
`;
const XP = String.raw`
$game_temp=Struct.new(:choice_start,:choice_max,:message_text).new(99,0,nil)
def ex(w,text,x=0,y=0);text.each_char{|c| w.contents.draw_text(x,y,40,32,c);x+=20};end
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
  return Object.fromEntries(out.steps.map(([name, wire, shown]) => [name, { wire, shown, records: wire.map(TP.parseChars).filter(Boolean) }]));
}
const lines = s => s.records.filter(r => !r.role).map(r => [r.text.replace(/\n/g, ''), r.hidden]);

test('VX Ace Show Scrolling Text: told once while it scrolls, left to the game, gone when it ends', { skip }, () => {
  const step = play(ACE, script, WINDOW, OPEN, String.raw`
'行こう。'.each_char.with_index{|c,i| m.contents.draw_text(i*20,0,40,24,c)};m.pause=true;step('line',2)
m.contents.clear;m.pause=false;step('cleared')
s=Window_ScrollText.new
$game_message.texts=['昔々、ある小さな王国に','一人の少女がいました。']
s.start;step('drawn')
30.times{|i| s.oy=i*2;Graphics.update};step('scrolled',30)
s.finish;step('end')
`);
  assert.deepEqual(lines(step.line), [['行こう。', true]]);
  assert.deepEqual(lines(step.drawn), [['昔々、ある小さな王国に一人の少女がいました。', false]]);
  assert.ok(step.drawn.shown.at(-1).includes('昔々、ある小さな王国に'), 'the game keeps showing it');
  assert.deepEqual(lines(step.scrolled), [], 'scrolling is no new sentence');
  assert.deepEqual(lines(step.end), [['', false]]);
});

test('a message window a game\'s scripts put in Window_Message\'s place is told, control codes and all', { skip }, () => {
  const ace = play(ACE, script, OPEN, String.raw`
class Window_Talk < Window_Selectable;end
t=Window_Talk.new(0,288,544,128)
$game_message.texts=['\C[2]アリス\C[0]','「今日はいい天気ですね、散歩に行こう。」']
ex(t,'アリス');ex(t,'「今日はいい天気ですね、散歩に行こう。」',0,24);t.pause=true;step('talk',3)
t.contents.clear;$game_message.texts=[];ex(t,'メニューを開く');step('after',90)
`);
  assert.deepEqual(lines(ace.talk), [['アリス「今日はいい天気ですね、散歩に行こう。」', false]]);
  assert.deepEqual(lines(ace.after), [['', false]], 'the window is a story window for the message it showed, not for what comes later');
  const xp = play(XP, script, OPEN, String.raw`
class Window_Bubble < Window_Base;end
b=Window_Bubble.new(0,0,400,96)
$game_temp.message_text='\N[1]は剣を手に取った。重い。'
ex(b,'アルシェスは剣を手に取った。重い。');step('xp',80)
`);
  assert.deepEqual(lines(xp.xp), [['アルシェスは剣を手に取った。重い。', false]]);
});

test('menus, item lists, gold and shop text stay out, also while a message is up', { skip }, () => {
  const step = play(ACE, script, WINDOW, OPEN, String.raw`
$game_message.texts=['ポーションを渡しますか？\\!　店の主人が待っている。']
'ポーションを渡しますか？'.each_char.with_index{|c,i| m.contents.draw_text(i*20,0,40,24,c)}
i=Window_ItemList.new(0,0,300,200);i.index=0;ex(i,'ポーションを渡しますか？')
g=Window_Base.new(400,0,144,48);ex(g,'1200G')
h=Window_Base.new(0,360,544,56);ex(h,'体力を少し回復する薬。持っている数：3')
step('message',90)
$game_message.texts=[]
o=Window_Base.new(0,0,300,48);ex(o,'店の主人が待っている。');step('none',90)
`);
  assert.deepEqual(lines(step.message), [['ポーションを渡しますか？', true]], 'only the message window');
  assert.deepEqual(lines(step.none), []);
});

test('the reader gets the scrolling text after a line of the message window', { skip }, async t => {
  const step = play(ACE, script, WINDOW, OPEN, String.raw`
$game_message.texts=['「今日は晴れ。」']
'「今日は晴れ。」'.each_char.with_index{|c,i| m.contents.draw_text(i*20,0,40,24,c)};m.pause=true;step('one',2)
m.contents.clear;m.pause=false;$game_message.texts=['昔々、ある小さな王国に','一人の少女がいました。']
s=Window_ScrollText.new;s.start;step('scroll',80)
`);
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1e12 });
  const dir = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'megulit-rgss-story-'));
  const said = [];
  const hook = new HookNative({ native: dir, hook: dir, config: dir, logs: dir }, m => {
    if (m.type === 'hook' && m.hookSource && m.hookSequence !== said.at(-1)?.[0]) said.push([m.hookSequence, m.hookSource]);
  }, () => { throw new Error('Native helper started in replay'); });
  hook.setProfile(Profiles.profileFor({ engine: 'rgss', exe: 'D:/g/Game.exe' }));
  hook.windowState = { bound: true, gameProcessId: 42 };
  t.after(async () => { await hook.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (const name of ['one', 'scroll']) {
    for (const line of step[name].wire) if (line.startsWith('ToMe_CHARS ')) hook.charRects(line);
    t.mock.timers.tick(1500);
  }
  assert.deepEqual(said.map(s => s[1].replace(/\n/g, '')), ['「今日は晴れ。」', '昔々、ある小さな王国に一人の少女がいました。']);
});
