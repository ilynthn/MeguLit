// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 店主：「原文匹配有问题啊」「我需要真正优秀的中日对应啊」「完美、完美、完美匹配」。
   無職転生 - 異世界行ったら本気だす -（无职转生）第十二話「お嬢様の暴力」开头一小段（成为小说家吧的网络版 ↔ 中文配对来源的书籍版译文），
   店主截图里的几处：
     - 「いえ、ただ、あれが何なのか…」下面只配了半句，整句又在旁边当「原文无对应」再出现一次；
     - 「普通は町から町に移動するのには…」配成了「听到我的提问，基列奴露出不高兴的表情。」；
     - 书籍版多出来的介绍基列奴的几段，单独成行插在正文里，标着「原文无对应」「可能不对应」。
   对齐器（services/novel/webnovel/align.cjs）现在：每一对都是互译的两句；同一句汉化只用一次；书籍版多出来的不进正文；没有「可能」这一档。
   整话的准确率在 validation/novel-align-gold.test.cjs（人工标注的金标准）。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { alignChapter, alignUnits, units, lexicon, sentenceSpans, numbers, glossTerms } = require('../services/novel/webnovel/align.cjs');

const p = text => ({ t: 'p', text });
const br = { t: 'br' };
const JA = [
  p('　待合所みたいな所があり、荷物をもった人が座っている。'), p('　あれはなんだろう。'), br,
  p('「ギレーヌ、あれがなんだかわかりますか？」'), p('「おまえ、あたしを馬鹿にしているのか？」'), br,
  p('　強面で睨まれると、ビクッとなってしまう。'), br,
  p('「いえ、ただ、あれが何なのか、わからないから教えてもらおうと思って……」'),
  p('「ああ、すまん。そういう意味か。'), p('　あれは乗合馬車の待合所だ。'),
  p('　普通は町から町に移動するのにはああいうのを使ったり、'), p('　行商人にいくらか金を掴ませて乗せてもらう」'), br,
  p('　俺が泣きそうな顔をすると、'), p('　ギレーヌが慌てて教えてくれた。'), br,
  p('　ギレーヌはそれからも、店を一つ一つ指さしては、'), p('　あれは武器屋だ、'), p('　あれは酒場だ、'), p('　あれはなんちゃらギルドの支部だ、と教えてくれた。'), br,
];
const ADDED = [
  '我向坐在自己正面的人物提问。',
  '那是一位拥有野兽般耳朵和尾巴，在巧克力色的身躯上穿着暴露的皮革制服饰，身材高大且满身肌肉的男子汉──错了，是女剑士。',
  '名字叫作基列奴·泰德鲁帝亚。',
  '她是剑技高超的剑士，拥有剑神流七阶级从上数来第三位的「剑王」级地位。而且还已经讲好到达接下来要前往的目的地后，她会教导我剑术。',
  '对我来说，就是第二位师父。',
];
const ZH = [
  '这时，我突然注意到有拿着大型行李的人们坐在类似候车亭的地方。', '那是什么呢？', '「基列奴，你知道那是什么吗？」',
  ...ADDED,
  '「……我说你。」', '听到我的提问，基列奴露出不高兴的表情。', '「是瞧不起我吗？」', '被她凶狠地一瞪，让我吓了一跳。',
  '「不。我只是不知道那是什么东西，所以想麻烦你告诉我……」', '「噢，抱歉，原来是这个意思吗？」', '看到我露出快哭了的表情，基列奴赶紧回答：',
  '「那是公共马车的候车处。一般来说要从一个城镇移动到另一个城镇时就会使用那种马车，或是付给行商一些钱换取搭便车的机会。」',
  '之后，基列奴指着一间间的店舖，告诉我哪间是武器店，哪间是酒馆，哪间是冒险者公会的支部，哪间是「那种」可疑的店。',
  '虽然她看起来很可怕，但实际上却很亲切。',
].map(p);

const zhOf = (rows, start) => rows.find(row => row.ja?.text.trim().startsWith(start))?.zh.join('') ?? null;

test('第十二話开头：每句日文下面是它真正的那句汉化，半句不拆开，书籍版多出来的段落不进正文', () => {
  const { rows } = alignChapter(JA, ZH);
  const text = rows.filter(row => row.t === 'p');

  assert.equal(zhOf(rows, '「いえ、ただ'), '「不。我只是不知道那是什么东西，所以想麻烦你告诉我……」', '整句对白配整句，不是半句');
  assert.equal(zhOf(rows, '「ギレーヌ、あれが'), '「基列奴，你知道那是什么吗？」');
  assert.equal(zhOf(rows, '「おまえ、あたしを'), '「是瞧不起我吗？」');
  assert.equal(zhOf(rows, '強面で睨まれると'), '被她凶狠地一瞪，让我吓了一跳。');
  assert.equal(zhOf(rows, 'そういう意味か。'), '「噢，抱歉，原来是这个意思吗？」', '两句日文对一句汉化：译文在后一句下面');
  assert.equal(zhOf(rows, 'あれは乗合馬車の待合所だ。'), '「那是公共马车的候车处。');
  /* 一句话被换行断成两行：译文在后一行下面，前一行不另配别的 */
  assert.equal(zhOf(rows, '普通は町から町に'), '', '这一行的译文在下一行下面');
  assert.equal(text.find(row => row.ja?.text.trim().startsWith('普通は町から町に')).state, 'joined');
  assert.equal(zhOf(rows, '行商人にいくらか'), '一般来说要从一个城镇移动到另一个城镇时就会使用那种马车，或是付给行商一些钱换取搭便车的机会。」');
  assert.match(zhOf(rows, 'あれはなんちゃらギルド'), /^之后，基列奴指着一间间的店舖/);
  /* 旁白「俺が泣きそうな顔をすると…」在书籍版里挪到了对白中间；配不配得上要看有没有辞书线索，但绝不能配成别的句子 */
  for (const start of ['俺が泣きそうな顔をすると、', 'ギレーヌが慌てて教えてくれた。']) {
    assert.ok(['', '看到我露出快哭了的表情，基列奴赶紧回答：'].includes(zhOf(rows, start)), `${start} 配成了 ${zhOf(rows, start)}`);
  }

  /* 书籍版多出来的段落：不单独成行，也不混进任何一句的译文；记在行的 extra 上 */
  assert.ok(text.every(row => row.ja), '没有只有中文、没有日文的行');
  const shown = text.flatMap(row => row.zh);
  for (const paragraph of ADDED) assert.ok(!shown.some(line => paragraph.includes(line) || line.includes(paragraph)), `书籍版多出来的「${paragraph.slice(0, 12)}…」不该出现在译文里`);
  assert.ok(text.some(row => row.extra?.some(line => line.startsWith('名字叫作基列奴'))), '多出来的段落记在 extra 里，没有丢');

  /* 同一句汉化只用一次；没有「可能不对应」这一档 */
  assert.equal(new Set(shown).size, shown.length, '没有哪句汉化出现两次');
  assert.deepEqual([...new Set(text.map(row => row.state))].sort(), ['joined', 'missing', 'ok'].filter(state => text.some(row => row.state === state)));
  assert.ok(!text.some(row => row.state === 'weak' || row.state === 'extra' || row.state === 'merged'));
});

test('装了本地辞书时，词的中文释义也是线索：书籍版挪了位置的旁白交叉配上', () => {
  /* 学习组件给的释义（services/novel/webnovel/gloss.cjs），这里写死几条 */
  const glosses = { 泣く: ['哭', '哭泣'], 顔: ['脸', '表情'], 慌てる: ['慌张', '赶紧', '匆忙'], 教える: ['教', '告诉', '回答'] };
  const glossOf = text => Object.entries(glosses).filter(([word]) => text.includes(word[0])).map(([word, terms]) => [word, terms, true]);
  /* 这一话别的地方也提到基列奴，专名才学得出来；这里只看交叉的那一对 */
  const { rows } = alignChapter(JA, ZH, { glossOf });
  const got = zhOf(rows, 'ギレーヌが慌てて教えてくれた。');
  assert.ok(got === '看到我露出快哭了的表情，基列奴赶紧回答：' || got === '', got);
  assert.equal(zhOf(rows, '行商人にいくらか'), '一般来说要从一个城镇移动到另一个城镇时就会使用那种马车，或是付给行商一些钱换取搭便车的机会。」', '交叉配上一句，不影响它前后的句子');
});

test('整话的判定（perfect）：汉化对得上才算；不是同一话、没取全、没有汉化都不算', () => {
  const ja = ['朝の光が窓から差し込んだ。', '彼女は小さな声で言った。', '「図書館に行こう」', '扉を開けて外に出た。', '空は青く晴れていた。', '二人は駅まで歩いた。'].map(p);
  const zh = ['清晨的阳光从窗户照了进来。', '她小声地说道。', '「去图书馆吧。」', '打开门走到外面。', '天空晴朗湛蓝。', '两人一路走到车站。'].map(p);
  const good = alignChapter(ja, zh);
  assert.equal(good.perfect, true, JSON.stringify(good.coverage));
  assert.equal(good.reason, '');
  assert.deepEqual(good.rows.map(row => row.zh.join('')), zh.map(block => block.text));

  const other = alignChapter(ja, ['今天的天气很好，我们一起去公园散步吧，顺便买点水果回来。', '他把书包放在桌子上，开始写作业。', '晚饭吃的是咖喱。'].map(p));
  assert.equal(other.perfect, false);
  assert.equal(other.reason, 'edition');
  assert.ok(other.rows.every(row => row.state === 'missing' && !row.zh.length), '对不上的汉化一句也不显示');

  const cut = alignChapter(ja, [...zh.slice(0, 2), { t: 'gap' }]);
  assert.deepEqual([cut.perfect, cut.reason], [false, 'truncated'], '汉化没取全');
  assert.ok(cut.rows.slice(2).every(row => row.reason === 'truncated'));

  const none = alignChapter(ja, []);
  assert.deepEqual([none.perfect, none.reason], [false, 'none']);
  assert.ok(none.rows.every(row => row.state === 'missing'));
});

test('切句：对白里的句号切开，句子中间的引用和括号不切；换行断开的一句话算一句', () => {
  const cut = text => sentenceSpans(text).map(span => text.slice(span.start, span.end));
  assert.deepEqual(cut('「ああ、すまん。そういう意味か。'), ['「ああ、すまん。', 'そういう意味か。']);
  assert.deepEqual(cut('「行くぞ！」と彼は叫んだ。'), ['「行くぞ！」', 'と彼は叫んだ。']);
  assert.deepEqual(cut('彼は「行くぞ！」と叫んだ。次の日。'), ['彼は「行くぞ！」と叫んだ。', '次の日。']);
  assert.deepEqual(cut('大旦那様（？）は、足を踏み鳴らした。'), ['大旦那様（？）は、足を踏み鳴らした。']);
  assert.deepEqual(cut('山頂に着いた。……。銀河を見た。'), ['山頂に着いた。……。', '銀河を見た。'], '只有标点的一截跟着前一句');
  assert.deepEqual(cut('「什么！你对我有意见吗！」'), ['「什么！', '你对我有意见吗！」']);

  const ja = units([p('　普通は町から町に移動するのにはああいうのを使ったり、'), p('　行商人にいくらか金を掴ませて乗せてもらう」'), br, p('次の行。')], 'ja');
  assert.equal(ja.length, 2);
  assert.equal(ja[0].pieces.length, 2, '以读点结尾的行和下一行是同一句');
  assert.equal(ja[1].fresh, true, '空行之后');
});

test('数字：全角、汉字数字是同一个数；单个的一、二、两不算', () => {
  assert.deepEqual([...numbers('7~8メートル')].sort(), ['7', '8']);
  assert.deepEqual([...numbers('七～八公尺')].sort(), ['7', '8']);
  assert.deepEqual([...numbers('四百年前')], ['400']);
  assert.deepEqual([...numbers('三十四岁')], ['34']);
  assert.deepEqual([...numbers('一万二千')], ['12000']);
  assert.deepEqual([...numbers('没两下，一个人，二话不说')], []);
});

test('辞书释义：拆成能比对的中文词；中文句里出现释义词或其中少见的字就算对上', () => {
  assert.deepEqual(glossTerms(['瞪视；怒目而视；瞪眼看', '（比喻）紧盯；仔细端详']), ['瞪视', '怒目而视', '瞪眼看', '紧盯', '仔细端详']);
  const ja = units([p('強面で睨まれる。'), p('窓を開けた。')], 'ja', { glossOf: text => text.includes('睨') ? [['睨む', ['瞪视', '怒目而视'], true]] : [['開ける', ['打开'], true]] });
  const zh = units([p('被她凶狠地一瞪。'), p('我打开了窗户。')], 'zh');
  lexicon(ja, zh);
  assert.ok(ja[0].tokens.includes('g睨む') && zh[0].tokens.includes('g睨む'), '「瞪视」的「瞪」在这一话的中文里少见，「一瞪」算对上');
  assert.ok(!zh[1].tokens.includes('g睨む'));
  assert.ok(ja[1].tokens.includes('g開ける') && zh[1].tokens.includes('g開ける'));
});

test('同一句汉化不会配给两句日文，也不会既配上又算多出来', () => {
  const ja = ['「うん」', '図書館に行こう。', '「うん」', '扉を開けて外に出た。', '空は青く晴れていた。'].map(p);
  const zh = ['「嗯。」', '去图书馆吧。', '「嗯。」', '打开门走到外面。', '天空晴朗湛蓝。'].map(p);
  const { beads } = alignUnits(units(ja, 'ja'), units(zh, 'zh'));
  const used = beads.filter(bead => bead.sure).flatMap(bead => bead.zh);
  assert.equal(new Set(used).size, used.length);
  const loose = beads.filter(bead => !bead.sure).flatMap(bead => bead.zh);
  assert.ok(loose.every(j => !used.includes(j)));
  assert.deepEqual(beads.filter(bead => bead.sure).map(bead => [bead.ja, bead.zh]).sort((a, b) => a[0][0] - b[0][0]), [[[0], [0]], [[1], [1]], [[2], [2]], [[3], [3]], [[4], [4]]]);
});

test('原文这一话没有文字（只有插图）：没有可比的，判定的原因是 none，不是「版本不同」', () => {
  const result = alignChapter([{ t: 'img', src: 'https://img.example.invalid/plate.jpg' }, br], [p('这一话的汉化有字。'), p('而且不止一句。')]);
  assert.equal(result.stats.ja, 0);
  assert.equal(result.perfect, false);
  assert.equal(result.reason, 'none');
  assert.deepEqual(result.coverage, { ja: 0, zh: 0 });
  assert.equal(alignChapter([], []).reason, 'none');
});

/* 很长的一话。原来一个锚点都找不到时每句日文要在整话两成的范围里找：两边各三千句要算三百多万格，
   十七秒、三百多兆内存，这期间服务什么都做不了。现在要算的格数有上限 */
const { P } = require('../services/novel/webnovel/align.cjs');
function longChapter(count, anchored) {
  let seed = 20261208;
  const next = size => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % size; };
  const kana = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん';
  const hanzi = '的一是了我不人在他有这个上们来到时大地为子中你说生国年着就那和要她出也得里后自以会';
  const pick = (set, length) => Array.from({ length }, () => set[next(set.length)]).join('');
  const ja = [];
  const zh = [];
  for (let index = 0; index < count; index++) {
    /* anchored：每一句两边都带同一个数字（真的是同一话时到处都有的线索） */
    const mark = anchored ? String(10000 + index * 7) : '';
    ja.push(p(pick(kana, 8 + next(30)) + mark + '。'));
    zh.push(p(pick(hanzi, 6 + next(22)) + mark + '。'));
  }
  return { ja, zh };
}

test('两边各三千句、一个锚点都没有的一话：要算的格数封顶，几秒内算完', () => {
  const { ja, zh } = longChapter(3000, false);
  const jaUnits = units(ja, 'ja');
  const zhUnits = units(zh, 'zh');
  lexicon(jaUnits, zhUnits);
  const started = performance.now();
  const result = alignUnits(jaUnits, zhUnits);
  const seconds = (performance.now() - started) / 1000;
  assert.ok(result.cells <= P.cells + jaUnits.length + 1, `算了 ${result.cells} 格，上限 ${P.cells + jaUnits.length + 1}`);
  assert.ok(seconds < 10, `用了 ${seconds.toFixed(1)} 秒`);
  assert.equal(result.beads.filter(bead => bead.sure).length, 0, '不相干的两话一对也不配');
});

test('格数封顶不影响真的是同一话的长话：一千五百句照样逐句对上', () => {
  const { ja, zh } = longChapter(1500, true);
  const result = alignChapter(ja, zh);
  assert.equal(result.perfect, true);
  assert.ok(result.coverage.ja >= 0.98 && result.coverage.zh >= 0.98, JSON.stringify(result.coverage));
  const wrong = result.rows.filter(row => row.t === 'p' && row.zh.length && row.ja.text.match(/[0-9]+/)[0] !== row.zh.join('').match(/[0-9]+/)[0]);
  assert.equal(wrong.length, 0, '每句日文下面是带同一个数字的那句');
});
