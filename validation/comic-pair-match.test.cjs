// SPDX-License-Identifier: GPL-3.0-or-later
// 漫画日文原版和汉化版逐页匹配的准确率：用合成漫画页模拟两个版本的常见差异
// （对白换成中文、拟声词贴译字、裁边、缩放、噪点、汉化组插页、缺页、跨页拆开或合并、彩页顺序不同），
// 断言每一页要么配到正确的汉化页，要么标成「没有对应页」，不允许配错。
'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const manga = require('./helpers/synthetic-manga.cjs');

const W = 220, H = 310;

/* 生成一本：pages 描述日文版每一页，transform 把它变成汉化版的页序 */
function build(name, seed, count, { inserts = [], drops = [], spreadsJa = [], mergeZh = [], swap = null, scan = {} } = {}) {
  const ja = [], zh = [], truth = [];
  const rand = manga.random(seed);
  const zhPages = [];
  let index = 0;
  for (let n = 0; n < count; n++) {
    const pageSeed = seed * 1000 + n;
    if (spreadsJa.includes(n)) {
      // 日文版是一张跨页；汉化版拆成两张单页（右开本：前一页是右半）
      const art = manga.drawArt(pageSeed, W * 2, H, { layout: Math.floor(rand() * 5) });
      ja.push(manga.writeText(art, 'ja', pageSeed + 1));
      const [left, right] = manga.split(manga.writeText(art, 'zh', pageSeed + 2));
      zhPages.push({ image: right, from: [index] }, { image: left, from: [index] });
      truth.push(null);
      index++;
      continue;
    }
    const art = manga.drawArt(pageSeed, W, H, { layout: Math.floor(rand() * 5), color: n < 2 });
    ja.push(manga.writeText(art, 'ja', pageSeed + 1));
    truth.push(null);
    zhPages.push({ image: manga.writeText(art, 'zh', pageSeed + 2), from: [index] });
    index++;
  }
  // 汉化版合并跨页：日文两张单页 → 汉化一张宽页（右开本：前一页放右边）
  for (const n of [...mergeZh].sort((a, b) => b - a)) {
    const at = zhPages.findIndex(page => page.from[0] === n);
    const [first, second] = zhPages.splice(at, 2);
    zhPages.splice(at, 0, { image: manga.join(second.image, first.image), from: [n, n + 1] });
  }
  for (const n of [...drops].sort((a, b) => b - a)) zhPages.splice(zhPages.findIndex(page => page.from.includes(n)), 1);
  if (swap) {
    const [a, b] = swap.map(n => zhPages.findIndex(page => page.from.includes(n)));
    [zhPages[a], zhPages[b]] = [zhPages[b], zhPages[a]];
  }
  for (const [position, kind] of [...inserts].sort((a, b) => b[0] - a[0])) {
    zhPages.splice(position, 0, { image: manga.creditsPage(seed * 77 + position, W, H), from: [], kind });
  }
  zhPages.forEach((page, z) => {
    zh.push(manga.rescan(page.image, seed * 31 + z, { scale: .8 + manga.random(seed + z)() * .6, ...scan }));
    for (const from of page.from) truth[from] = [...(truth[from] || []), z + 1].sort((a, b) => a - b);
  });
  if (swap) for (const n of swap) truth[n] = { either: truth[n] };
  return { name, ja, zh, truth };
}

const scenarios = () => [
  build('对白换语言 + 裁边缩放噪点', 11, 36),
  build('汉化组插页（开头 2、中间 1、结尾 1）', 12, 36, { inserts: [[0, 'credits'], [0, 'credits'], [18, 'recruit'], [36, 'credits']] }),
  build('汉化版缺 3 页', 13, 36, { drops: [5, 17, 30] }),
  build('日文跨页、汉化拆成两张', 14, 30, { spreadsJa: [6, 19] }),
  build('日文两张、汉化合成跨页', 15, 30, { mergeZh: [8, 21] }),
  build('彩页顺序不同', 16, 30, { swap: [0, 1] }),
  build('裁边 6%、缩小到 0.7、噪点加重', 17, 30, { scan: { cropMax: .06, scale: .7, noise: 12 } }),
  build('混合：插页 + 缺页 + 跨页拆合', 18, 40, { inserts: [[0, 'credits'], [25, 'recruit']], drops: [12], spreadsJa: [20], mergeZh: [30] }),
  build('压力：裁边 9%、缩小到 0.55、噪点 ±24、插页 + 缺页', 19, 40, { inserts: [[0, 'credits'], [20, 'recruit']], drops: [9, 31], scan: { cropMax: .09, scale: .55, noise: 24 } }),
];

function grade(result, truth) {
  let correct = 0, wrong = 0, missed = 0;
  result.forEach((entry, i) => {
    const got = entry ? [...new Set(entry.parts.map(part => part.page))].sort((a, b) => a - b) : null;
    const expected = truth[i];
    if (expected && expected.either) {
      // 顺序被调换的彩页：单调对齐最多配上其中一张，另一张标成没有对应页也算对；配错算错
      if (!got || JSON.stringify(got) === JSON.stringify(expected.either)) correct++;
      else wrong++;
      return;
    }
    if (JSON.stringify(got) === JSON.stringify(expected)) correct++;
    else if (got) wrong++;
    else missed++;
  });
  return { correct, wrong, missed, total: truth.length };
}

test('合成漫画上逐页匹配：配上的都对，跨页、插页、缺页都按实际对应', async () => {
  const { pageSignature, alignPages } = await import('../web/comic-pair-match.js');
  const rows = [];
  let correct = 0, wrong = 0, total = 0;
  for (const book of scenarios()) {
    const started = performance.now();
    const result = alignPages(book.ja.map(pageSignature), book.zh.map(pageSignature));
    const score = grade(result, book.truth);
    rows.push(`${book.name}：${score.correct}/${score.total} 正确，配错 ${score.wrong}，漏配 ${score.missed}（日 ${book.ja.length} 页 / 汉 ${book.zh.length} 页，${Math.round(performance.now() - started)} ms）`);
    correct += score.correct; wrong += score.wrong; total += score.total;
  }
  console.log(rows.join('\n') + `\n合计：${correct}/${total} = ${(correct / total * 100).toFixed(1)}%，配错 ${wrong}`);
  assert.equal(wrong, 0, '置信度不够的页不硬配：\n' + rows.join('\n'));
  assert.ok(correct / total >= .97, rows.join('\n'));
});

test('跨页和两张单页对上时，两半各自放到跨页的左右半边', async () => {
  const { pageSignature, alignPages } = await import('../web/comic-pair-match.js');
  const book = build('跨页', 21, 8, { spreadsJa: [3] });
  const result = alignPages(book.ja.map(pageSignature), book.zh.map(pageSignature));
  const spread = result[3];
  assert.deepEqual(spread.parts.map(part => part.page), [5, 4], '右开本：后一页画在左半，前一页画在右半');
  assert.deepEqual(spread.parts.map(part => part.clip), [[0, 0, .5, 1], [.5, 0, .5, 1]]);
  // 每张单页铺满跨页的那一半（画面有 6% 白边，内容框约占半页宽的 88%）
  for (const part of spread.parts) {
    assert.ok(part.dst[0] >= part.clip[0] - .01 && part.dst[0] + part.dst[2] <= part.clip[0] + part.clip[2] + .01, JSON.stringify(part));
    assert.ok(part.dst[2] > part.clip[2] * .8 && part.dst[3] > .8, JSON.stringify(part));
  }
  // 反过来：汉化合成跨页时，日文两页各取跨页的一半
  const merged = build('合跨页', 22, 8, { mergeZh: [3] });
  const halves = alignPages(merged.ja.map(pageSignature), merged.zh.map(pageSignature));
  assert.deepEqual([halves[3].parts[0].page, halves[4].parts[0].page], [4, 4]);
  assert.ok(halves[3].parts[0].src[0] > .45 && halves[4].parts[0].src[0] < .1, '右开本：前一页是跨页的右半');
  for (const n of [3, 4]) assert.ok(halves[n].parts[0].src[2] > .4 && halves[n].parts[0].src[2] < .5);
});

test('完全不相干的两本不配任何一页', async () => {
  const { pageSignature, alignPages } = await import('../web/comic-pair-match.js');
  const a = build('甲', 31, 20), b = build('乙', 32, 20);
  const result = alignPages(a.ja.map(pageSignature), b.zh.map(pageSignature));
  assert.deepEqual(result.filter(Boolean), []);
});

test('叠放位置：汉化版裁边、缩放后，内容框和微调把线稿对回日文版的位置', async () => {
  const { pageSignature, alignPages, refinePlacement } = await import('../web/comic-pair-match.js');
  const art = manga.drawArt(4242, W, H, { layout: 1 });
  const ja = manga.writeText(art, 'ja', 1);
  // 汉化版只裁掉左边和上边 5%（画面本身有白边，单靠内容框就能对上），再放大 1.3 倍
  const zh = manga.resize(manga.crop(manga.writeText(art, 'zh', 2), .05, .05, 0, 0), Math.round(W * .95 * 1.3), Math.round(H * .95 * 1.3));
  const [a, b] = [pageSignature(ja), pageSignature(zh)];
  const [entry] = alignPages([a], [b]);
  const placed = refinePlacement(a, b, entry).parts[0];
  // 把汉化页的 (0.5, 0.5) 映射回日文页，应当落在日文页里同一个画面点上
  const u = placed.dst[0] + (( .5 - placed.src[0]) / placed.src[2]) * placed.dst[2];
  const v = placed.dst[1] + ((.5 - placed.src[1]) / placed.src[3]) * placed.dst[3];
  // 汉化页中心对应原画的 x = .05 + .5 * .95
  assert.ok(Math.abs(u - (.05 + .5 * .95)) < .02, `x ${u}`);
  assert.ok(Math.abs(v - (.05 + .5 * .95)) < .02, `y ${v}`);
});

test('配对书名：去掉汉化组和语言标签、繁简和「の/的」统一后比书名，卷号不同不配', () => {
  const { comicTitle, score, languageOf } = require('../services/novel/comic-pair.cjs');
  assert.deepEqual(comicTitle('[某汉化组] 进击的巨人 第3卷 [中文]'), { key: '进击的巨人', volume: 3, chapter: null });
  assert.deepEqual(comicTitle('進撃の巨人 (3).zip'), { key: '进击的巨人', volume: 3, chapter: null });
  assert.deepEqual(comicTitle('進撃の巨人 3'), { key: '进击的巨人', volume: 3, chapter: null });
  assert.equal(comicTitle('葬送のフリーレン 第12話').chapter, 12);
  assert.equal(languageOf({ title: '[某汉化组] 进击的巨人 第3卷 [中文]' }), 'zh');
  assert.equal(languageOf({ title: '進撃の巨人 3', languages: 'ja' }), 'ja');
  const entry = (title, pages, language = languageOf({ title })) => ({ record: { title }, pages, language });
  const raw = entry('進撃の巨人 3', 190);
  assert.ok(score(raw, entry('[某汉化组] 进击的巨人 第3卷 [中文]', 196)) >= .9);
  assert.equal(score(raw, entry('[某汉化组] 进击的巨人 第4卷 [中文]', 190)), 0, '卷号不同');
  assert.equal(score(raw, entry('[某汉化组] 进击的巨人 第3卷 [中文]', 60)), 0, '页数差太多');
  assert.ok(score(raw, entry('[某汉化组] 进击的巨人 第3卷 [中文]', 196)) > score(raw, entry('[某汉化组] 巨人的进击 第3卷 [中文]', 196)));
});

test('对照快捷键：默认 C；翻页、首尾页、关闭和焦点键不能设', async () => {
  const { keyAllowed, keyName, readPairSettings } = await import('../web/comic-pair.js');
  globalThis.localStorage ??= { getItem: () => null, setItem() {} };
  assert.equal(readPairSettings().key, 'KeyC');
  assert.equal(readPairSettings().mode, 'hold');
  assert.equal(readPairSettings().translated, false);
  for (const code of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', 'Escape', 'Space', 'Enter', 'Tab', 'ShiftLeft', 'ControlLeft', 'AltLeft']) {
    assert.equal(keyAllowed(code), false, code);
  }
  for (const code of ['KeyC', 'KeyV', 'Digit1', 'Backquote', 'F2']) assert.equal(keyAllowed(code), true, code);
  assert.equal(keyName('KeyC'), 'C');
});

test('对照出错时给人话（三语），不显示错误码', async () => {
  const { pairErrorText } = await import('../web/comic-pair.js');
  assert.equal(pairErrorText('zh', Error('INVALID_COMIC_PAGE')), '有页面读不出来（文件损坏或格式不支持）');
  assert.equal(pairErrorText('ja', Error('NOVEL_NOT_FOUND')), 'この本はライブラリにありません');
  assert.equal(pairErrorText('en', Error('HOSTED_INSECURE')), 'Cannot reach the remote library');
  assert.equal(pairErrorText('zh', Error('NOVEL_LOCAL_FILE_MISSING')), (await import('../web/novel-i18n.js')).bookStorageError('zh', 'NOVEL_LOCAL_FILE_MISSING'));
  assert.equal(pairErrorText('zh', Error('worker exploded')), '读取或比对页面时出错');
});
