// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { zip } = require('./helpers/engine-fixtures.cjs');
const { openStore } = require('../services/store.cjs');
const { dispatch } = require('../services/novel/index.cjs');
const { readEpub } = require('../services/novel/parse-epub.cjs');

function fixture(t, body) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-epub-ruby-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'fixture.epub');
  fs.writeFileSync(file, zip({
    'META-INF/container.xml': '<container><rootfile full-path="book.opf"/></container>',
    'book.opf': '<package><metadata><dc:title>注音の本</dc:title><dc:language>ja</dc:language></metadata><manifest><item id="p" href="p.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="p"/></spine></package>',
    'p.xhtml': '<html><body>' + body + '</body></html>'
  }));
  return { root, file };
}

async function cachedChapter(t, body) {
  const { root, file } = fixture(t, body);
  const db = openStore(root);
  try {
    const { imported: [{ id }] } = await dispatch({ action: 'novel_import', paths: [file] }, { root, db });
    return JSON.parse(fs.readFileSync(path.join(root, 'data', 'novel-cache', id, '0.json'), 'utf8'));
  } finally {
    db.close();
  }
}

test('相邻的独立 ruby 分别注到自己的基字', async t => {
  const { paragraphs, ruby } = await cachedChapter(t, '<p>𠮷<ruby>漢<rt>かん</rt></ruby><ruby>字<rt>じ</rt></ruby>を読む。</p>');
  assert.deepEqual({ paragraphs, ruby }, {
    paragraphs: ['𠮷漢（かん）字（じ）を読む。'],
    ruby: [[[1, 2, 'かん', 6], [6, 7, 'じ', 10]]]
  });
});

test('同一个 ruby 的多个 rt 保留连续基字，各自的注音只在末尾隐藏合并读音', async t => {
  const { paragraphs, ruby } = await cachedChapter(t, '<p>𠮷<ruby>漢<rt>かん</rt>字<rt>じ</rt></ruby>を読む。</p>');
  assert.deepEqual({ paragraphs, ruby }, {
    paragraphs: ['𠮷漢字（かんじ）を読む。'],
    ruby: [[[1, 2, 'かん', 2], [2, 3, 'じ', 8]]]
  });
});

test('阅读器把逐字注音的漢字保留在同一个点读词里', async t => {
  const { paragraphs } = await cachedChapter(t, '<p><ruby>漢<rt>かん</rt>字<rt>じ</rt></ruby>を読む。</p>');
  const segmenter = new Intl.Segmenter('ja', { granularity: 'word' });
  const words = [...segmenter.segment(paragraphs[0])].filter(({ isWordLike }) => isWordLike).map(({ segment }) => segment);
  assert.deepEqual(words.filter(word => /[漢字]/u.test(word)), ['漢字']);
});

test('ruby 内的实体换行不会把内部标记写进缓存', async t => {
  const { paragraphs, ruby } = await cachedChapter(t,
    '<p><ruby>漢&#10;字<rt>かんじ</rt></ruby></p>' +
    '<p><ruby>漢&amp;#10;字<rt>かんじ</rt></ruby></p>');
  assert.deepEqual({ paragraphs, ruby }, {
    paragraphs: ['漢 字（かんじ）', '漢&#10;字（かんじ）'],
    ruby: [[[0, 3, 'かんじ', 8]], [[0, 7, 'かんじ', 12]]]
  });
});

test('无 ruby 的 EPUB 解析结果与 7c808887 一致', async t => {
  const { file } = fixture(t, '<h1>第一章</h1><p>　元の本文 &amp; 続き。<br/>次の行。</p><p>　終わり。 </p>');
  assert.deepEqual(await readEpub(file), {
    title: '注音の本', isbn: '', aliases: [], sourceIsbn: '', series: null,
    author: '', language: 'ja', intro: '',
    chapters: [{ title: '第一章', paragraphs: ['元の本文 & 続き。', '次の行。', '終わり。'], images: [] }],
    assets: [], cover: null
  });
});
