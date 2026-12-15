// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { once, EventEmitter } = require('node:events');
const { openStore } = require('../services/store.cjs');
const { dispatch } = require('../services/novel/index.cjs');
const folders = require('../services/novel/import-folders.cjs');
const { zip } = require('../services/diagnostics.cjs');

const page2 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jO2QAAAAASUVORK5CYII=', 'base64');
const page10 = Buffer.from('R0lGODlhAQABAIABAAAAAP///yH5BAEAAAEALAAAAAABAAEAAAICRAEAOw==', 'base64');

function fixture(t) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'novel-folders-')), root = path.join(temp, 'app'), books = path.join(temp, 'books');
  fs.mkdirSync(books);
  const db = openStore(root), runtime = new EventEmitter();
  t.after(async () => { await folders.stop(runtime); db.close(); fs.rmSync(temp, { recursive: true, force: true }); });
  const call = (action, input = {}) => dispatch({ action, ...input }, { root, db, runtime });
  function file(name, data) {
    const target = path.join(books, name);
    fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, data);
    return target;
  }
  return { root, books, db, runtime, call, file };
}

test('recursive shelf import finds every supported kind, distinguishes EPUB ZIPs and orders loose pictures numerically', async t => {
  const { books, call, file } = fixture(t);
  const enrich = t.mock.method(require('../services/novel/online.cjs'), 'schedule', () => {});
  const text = file('nested/one/two/three/story.txt', 'これは本です。');
  const volume = path.dirname(file('images/10.gif', page10)); file('images/2.png', page2);
  file('ignore.bin', 'unrelated');
  const epub = zip([{ name: 'package.opf', data: '<package><metadata><dc:title>手紙</dc:title><dc:creator>作家</dc:creator></metadata><manifest><item id="a" href="a.xhtml"/></manifest><spine><itemref idref="a"/></spine></package>' },
    { name: 'a.xhtml', data: '<html><p>猫がいます。</p></html>' }]);
  file('notes.epub', epub); file('notes.zip', epub);
  file('drawing.zip', zip([{ name: 'two/10.gif', data: page10 }, { name: 'two/2.png', data: page2 }]));
  file('album.cbz', zip([{ name: '1.png', data: page2 }]));
  file('document.pdf', '%PDF-1.5\n1 0 obj <</Type/Catalog>> endobj\n%%EOF');
  const scanned = await call('novel_scan', { paths: [books, text] });
  assert.equal(scanned.files.length, 7);
  assert.equal((await call('novel_import_folders')).lastDirectory, books);
  const result = await call('novel_import', { paths: scanned.files.map(f => f.path) });
  assert.deepEqual(result.failed, []); assert.equal(result.imported.length, 6);
  assert.equal(result.skipped.length, 1);
  const shelf = (await call('novel_shelf')).books;
  assert.deepEqual(enrich.mock.calls.map(c => c.arguments[2]), [result.imported.map(book => book.id)]);
  assert.ok(shelf.some(b => b.title === '手紙' && b.author === '作家'));
  assert.ok(shelf.some(b => b.format === 'pdf'));
  for (const name of ['images', 'drawing', 'album']) {
    const book = shelf.find(b => b.title === name);
    assert.equal(book.classification.kind, 'comic');
    assert.equal((await call('novel_picture_page', { id: book.id, page: 1 })).data, page2.toString('base64'));
    if (name !== 'album') assert.equal((await call('novel_picture_page', { id: book.id, page: 2 })).data, page10.toString('base64'));
  }
  const id = shelf.find(b => b.title === 'images').id;
  await call('novel_progress_save', { id, page: 1, percent: 1 });
  file('images/11.gif', page10);
  assert.equal((await call('novel_import', { paths: [volume] })).imported[0].id, id);
  assert.equal((await call('novel_picture_page', { id })).count, 3);
  assert.equal((await call('novel_progress', { id })).page, 1);
  const groups = require('../services/novel/editions.cjs').groups;
  const sameTitle = { title: '星の本', author: '作家', languages: 'ja', aliases: [] };
  assert.equal(groups([{ ...sameTitle, id: 'a', format: 'comic' }, { ...sameTitle, id: 'b', format: 'epub' }]).length, 2);
  const damaged = file('broken.cbz', 'this is not a zip');
  assert.equal((await call('novel_import', { paths: [damaged] })).failed.length, 1);
  await assert.rejects(call('novel_scan', { paths: [file('skip.csv', 'a,b')] }), /NOVEL_SCAN_EMPTY/);
});

test('watch import notices new nested files, resumes after restart and leaves removals off the shelf', async t => {
  const { root, books, call, runtime, file } = fixture(t);
  const enrich = t.mock.method(require('../services/novel/online.cjs'), 'schedule', () => {});
  const update = () => {
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 12000);
    return once(runtime, 'novel-shelf-updated', { signal: controller.signal }).finally(() => clearTimeout(deadline));
  };
  await call('novel_import_folders', { operation: 'watch', folder: books });
  const first = update();
  file('nested/book.txt', 'ねこがいる。'); assert.deepEqual(await first, [{}]);
  const shelf = await call('novel_shelf'); assert.equal(shelf.books.length, 1);
  await folders.stop(runtime);
  await call('novel_remove', { id: shelf.books[0].id });
  file('new/story.txt', '空が青いです。');
  const second = update();
  folders.resume(root, runtime); await second;
  const refreshed = await call('novel_shelf');
  assert.deepEqual(refreshed.books.map(b => b.title), ['story']);
  assert.deepEqual((await call('novel_import_folders', { operation: 'unwatch', folder: books })).watched, []);
  await folders.stop(runtime);
  assert.deepEqual(enrich.mock.calls.map(c => c.arguments[2]), [[shelf.books[0].id], [refreshed.books[0].id]]);
  await assert.rejects(call('novel_import_folders', { operation: 'watch', folder: path.join(books, 'missing') }), /NOVEL_FOLDER_SETTINGS/);
});
