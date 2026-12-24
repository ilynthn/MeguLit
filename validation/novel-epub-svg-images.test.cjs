// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Light novels often put a full-page illustration in <svg><image xlink:href="…"/></svg>. The whole svg was dropped,
   so those pictures were missing from an imported book. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { zip } = require('./helpers/engine-fixtures.cjs');
const { openStore } = require('../services/store.cjs');
const { dispatch } = require('../services/novel/index.cjs');
const { readEpub } = require('../services/novel/parse-epub.cjs');

const png = n => Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.alloc(24, n)]);
const page = body => '<html xmlns:xlink="http://www.w3.org/1999/xlink"><head><title>挿絵</title></head><body>' + body + '</body></html>';
const svg = (name, attribute = 'xlink:href') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><image width="9" height="9" ${attribute}="../image/${name}"/></svg>`;
function book(t, pages) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-epub-svg-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const names = Object.keys(pages), file = path.join(root, 'fixture.epub');
  fs.writeFileSync(file, zip({
    'META-INF/container.xml': '<container><rootfile full-path="item/book.opf"/></container>',
    'item/book.opf': '<package><metadata><dc:title>挿絵の本</dc:title><dc:language>ja</dc:language></metadata><manifest>' +
      names.map(name => `<item id="${name}" href="xhtml/${name}.xhtml" media-type="application/xhtml+xml"/>`).join('') +
      '</manifest><spine>' + names.map(name => `<itemref idref="${name}"/>`).join('') + '</spine></package>',
    ...Object.fromEntries(names.map(name => ['item/xhtml/' + name + '.xhtml', page(pages[name])])),
    'item/image/a.png': png(1), 'item/image/b.png': png(2), 'item/image/c.png': png(3)
  }));
  return { root, file };
}

test('a picture inside svg is imported at its place', async t => {
  const { root, file } = book(t, {
    cover: svg('a.png', 'href').replace(/(<\/?)(svg|image)/g, '$1svg:$2'),
    p1: '<p>前の段落。</p>' + svg('b.png') + '<p>後の段落。</p><p><img src="../image/a.png"/></p>',
    p2: '<p>次の章。</p>',
    back: svg('c.png')
  });
  const db = openStore(root);
  try {
    const { imported: [{ id }] } = await dispatch({ action: 'novel_import', paths: [file] }, { root, db });
    const read = index => JSON.parse(fs.readFileSync(path.join(root, 'data', 'novel-cache', id, index + '.json'), 'utf8'));
    const picture = ({ after, file }) => [after, fs.readFileSync(path.join(root, 'data', 'novel-assets', id, file)).at(-1)];
    assert.equal(db.prepare('SELECT chapter_count FROM novels WHERE id=?').get(id).chapter_count, 2);
    assert.deepEqual(read(0).paragraphs, ['前の段落。', '後の段落。']);
    // the cover page comes before the chapter, the last page after it
    assert.deepEqual(read(0).images.map(picture), [[0, 1], [1, 2], [2, 1]]);
    assert.deepEqual(read(1).images.map(picture), [[1, 3]]);
  } finally { db.close(); }
});

/* Reading progress, bilingual pairs and the readings added to older books count chapters and paragraphs. */
test('the chapters and paragraphs of a book stay as they were', async t => {
  const plain = svg('a.png').replace(/<image[^>]*>/, '');
  const pages = picture => ({
    cover: picture,
    p1: '<p>桜が' + picture + '咲く。</p><p>' + picture + '雨が降る。</p><div>' + picture + '</div><p><ruby>外' + picture + '<rt>そと</rt></ruby>へ。</p>',
    plate: '<div>' + picture + '</div>',
    p2: picture + '<p>次の章。</p>'
  });
  const [before, after] = await Promise.all([plain, svg('a.png')].map(picture => readEpub(book(t, pages(picture)).file)));
  const text = ({ chapters }) => chapters.map(({ title, paragraphs, ruby }) => ({ title, paragraphs, ruby }));
  assert.deepEqual(before.chapters.map(chapter => chapter.paragraphs), [['桜が 咲く。', '雨が降る。', '外（そと）へ。'], ['次の章。']]);
  assert.deepEqual(text(after), text(before));
  assert.deepEqual(before.chapters.map(chapter => chapter.images), [[], []]);
  assert.deepEqual(after.chapters.map(chapter => chapter.images.map(image => image.after)), [[0, 1, 1, 2], [0, 0]]);
});

test('text beside an svg with an empty style or script stays', async t => {
  const picture = svg('a.png').replace('<image', '<style type="text/css"/><image');
  const { chapters } = await readEpub(book(t, {
    p1: picture + '<p>第一章の本文。</p><svg><style>.a{}</style><path/></svg>',
    p2: '<p>一。</p>' + picture.replace('style type="text/css"', 'script') + '<p>二。</p><script>x()</script><p>三。</p>',
    p3: '<p>四。</p><svg/><nav><svg><path/></svg></nav><p>五。</p>' + svg('b.png') + '<p>六。</p>'
  }).file);
  assert.deepEqual(chapters.map(chapter => chapter.paragraphs), [['第一章の本文。'], ['一。', '二。', '三。'], ['四。', '五。', '六。']]);
  assert.deepEqual(chapters.map(chapter => chapter.images.map(image => image.after)), [[0], [1], [2]]);
});

test('a picture keeps its place when the chapter title is left out of the text', async t => {
  const { chapters: [{ paragraphs, images }] } = await readEpub(book(t, {
    p1: svg('a.png') + '<h1>第一章</h1>' + svg('b.png') + '<p>本文。</p>' + svg('c.png')
  }).file);
  assert.deepEqual([paragraphs, images.map(image => image.after)], [['本文。'], [0, 0, 1]]);
});

test('every picture of an svg is found, and nothing else in it', async t => {
  const read = async body => (await readEpub(book(t, { p1: '<p>本文。</p>' + body }).file)).chapters[0];
  const names = async body => (await read(body)).images.map(image => path.posix.basename(image.href));
  assert.deepEqual(await names('<svg><image href="../image/a.png"/><g><image href="../image/b.png"></image></g></svg>'), ['a.png', 'b.png']);
  assert.deepEqual(await names('<svg><svg><path d="M0 0"/></svg><image href="../image/a.png"/></svg>'), ['a.png']);
  assert.deepEqual(await names("<SVG><IMAGE XLINK:HREF='../image/a.png'/></SVG>"), ['a.png']);
  for (const nothing of ['<nav>目次</nav>', '<style>.a{}</style>', '<svg><path d="M0 0"/><text>飾り</text></svg>', '<SVG><TEXT>飾り</TEXT></SVG>', '<svg><image/></svg>', '<svg><image href="DATA:image/png;base64,AAAA"/></svg>',
    '<svg><image href="../image/missing.png"/></svg>', '<svg><image href="https://example.com/a.png"/></svg>'])
    assert.deepEqual([(await read(nothing)).paragraphs, await names(nothing)], [['本文。'], []], nothing);
});
