// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zip = require('../../core/zip-extract.cjs');

const MAX_PAGE = 24 * 1024 * 1024;
const maxPages = 16000;
const imageName = name => /\.(?:jpe?g|png|webp|gif)$/i.test(name) && !/(?:^|[/\\])(?:\.|__MACOSX(?:[/\\]|$))/.test(name);
const collator = new Intl.Collator('ja', { numeric: true });
const byPage = (a, b) => collator.compare(a.name, b.name) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
const folderImages = entries => entries.filter(item => item.isFile() && imageName(item.name)).sort(byPage);
const indexFile = (root, id, version) => path.join(root, 'data', 'novel-cache', id, 'pages-' + version + '.json');
const listVersion = pages => crypto.createHash('sha1').update(JSON.stringify(pages)).digest('hex').slice(0, 16);
const localFormat = row => {
  try { return JSON.parse(row.original || '{}').format; } catch { return undefined; }
};

async function archiveBook(file, bytes) {
  const entries = await zip.entries(bytes, { maxEntries: maxPages * 2, maxIndex: 8 * 1024 * 1024 }).catch(() => { throw Error('NOVEL_EPUB_DAMAGED'); });
  if (/\.zip$/i.test(file) && entries.some(e => /(?:^|\/)META-INF\/container\.xml$|\.opf$/i.test(e.name))) return null;
  const pages = entries.filter(e => imageName(e.name)).sort(byPage);
  if (!pages.length || pages.length > maxPages) throw Error('NOVEL_EMPTY');
  if (pages.some(e => e.usize > MAX_PAGE)) throw Error('NOVEL_FILE_TOO_LARGE');
  const cover = await zip.readMember(bytes, pages[0], MAX_PAGE);
  return { format: 'comic', pages, title: path.basename(file, path.extname(file)), language: 'und', chapters: [], cover: { bytes: cover } };
}
async function folderBook(target) {
  const file = await fs.promises.realpath(target);
  const entries = await fs.promises.readdir(file, { withFileTypes: true });
  const pages = folderImages(entries).map(e => e.name);
  if (!pages.length || pages.length > maxPages) throw Error('NOVEL_EMPTY');
  const hash = crypto.createHash('sha1').update('image-folder\0').update(process.platform === 'win32' ? file.toLowerCase() : file).digest('hex');
  const bytes = await readImage(file, pages[0]);
  return { hash, book: { format: 'comic', pages, directory: true, title: path.basename(file), language: 'und', chapters: [], cover: { bytes } } };
}
async function readImage(directory, name) {
  if (!name || name !== path.basename(name)) throw Error('INVALID_COMIC_PAGE');
  const file = path.join(directory, name);
  const stat = await fs.promises.lstat(file);
  if (!stat.isFile() || stat.size > MAX_PAGE) throw Error('NOVEL_FILE_TOO_LARGE');
  return fs.promises.readFile(file);
}

function info(db, id, page) {
  const row = db.prepare("SELECT id,local_path,original,source FROM novels WHERE id=? AND status='active'").get(id);
  const meta = row && JSON.parse(row.original);
  if (meta?.format !== 'comic') throw Error('INVALID_COMIC_PAGE');
  const count = meta.pageCount;
  if (page !== undefined && (!Number.isSafeInteger(page) || page < 1 || page > count)) throw Error('INVALID_COMIC_PAGE');
  return { row, meta, count };
}
const indexes = new Map();
function entryAt(root, id, meta, number) {
  const file = indexFile(root, id, meta.pageIndex);
  if (!indexes.has(file)) {
    indexes.set(file, JSON.parse(fs.readFileSync(file, 'utf8')));
    if (indexes.size > 4) indexes.delete(indexes.keys().next().value);
  }
  return indexes.get(file)[number - 1];
}
async function page(ctx, id, number) {
  const { row, meta, count } = info(ctx.db, id, number);
  if (number === undefined) return meta.stream ? { count, libraryId: meta.libraryId } : { count };
  let bytes;
  if (meta.stream) bytes = await require('./hosted/index.cjs').readPage(ctx, id, number);
  else {
    const entry = entryAt(ctx.root, id, meta, number);
    bytes = meta.directory ? await readImage(row.local_path, entry) : await zip.readMember(row.local_path, entry, MAX_PAGE);
  }
  const ext = require('./library.cjs').imageExt(bytes);
  if (!ext || bytes.length > MAX_PAGE) throw Error('INVALID_COMIC_PAGE');
  return { mime: ext === '.jpg' ? 'image/jpeg' : 'image/' + ext.slice(1), data: bytes.toString('base64') };
}
async function revision(db, root, row, number) {
  if (localFormat(row) === 'comic') {
    const { meta } = info(db, row.id, number);
    if (meta.stream) return meta.revision;
    if (meta.directory) {
      const name = entryAt(root, row.id, meta, number), stat = await fs.promises.stat(path.join(row.local_path, name));
      return name + ':' + stat.size + ':' + stat.mtimeMs;
    }
    const stat = await fs.promises.stat(row.local_path);
    return stat.size + ':' + stat.mtimeMs;
  }
  const stat = await fs.promises.stat(require('./library.cjs').sourceFile(db, root, row.id, true));
  return stat.size + ':' + stat.mtimeMs;
}

module.exports = { MAX_PAGE, maxPages, localFormat, indexFile, listVersion, folderImages, archiveBook, folderBook, page, revision };
