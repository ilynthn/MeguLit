// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { titleArt } = require('./title-art.cjs');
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

const externalArchive = ext => ['.cbr', '.rar', '.7z'].includes(ext);

// The system archive reader emits concatenated bytes on stdout. Keep only the image slices,
// never extract member paths and never decompress the full archive again when turning pages.
async function packedBook(file, bytes) {
  const archive = require('../../core/system-archive.cjs');
  const signature = bytes.subarray(0, 6).toString('hex');
  if (!['377abcaf271c', '526172211a07'].includes(signature)) throw Error('NOVEL_EPUB_DAMAGED');
  const limit = 256 * 1024 ** 2;
  const list = await archive.inventory(file, AbortSignal.timeout(30000));
  const rows = list.trimEnd().split(/\r?\n/);
  if (rows.length > maxPages * 2) throw Error('NOVEL_FILE_TOO_LARGE');
  let total = 0;
  const pages = [];
  for (const line of rows) {
    const entry = /^([-d])\S*\s+\d+\s+\S+\s+\S+\s+(\d+)\s+\S+\s+\S+\s+\S+\s(.+)$/.exec(line);
    if (!entry || / link to | -> /.test(entry[3])) throw Error('NOVEL_EPUB_DAMAGED');
    if (entry[1] === 'd') continue;
    const size = Number(entry[2]);
    if (size + total > limit) throw Error('NOVEL_FILE_TOO_LARGE');
    if (imageName(entry[3])) {
      if (size > MAX_PAGE) throw Error('NOVEL_FILE_TOO_LARGE');
      pages.push({ name: entry[3], offset: total, size });
    }
    total += size;
  }
  if (!pages.length || pages.length > maxPages || !total) throw Error('NOVEL_EMPTY');
  const raw = await archive.contents(file, total);
  if (raw.length !== total) throw Error('NOVEL_EPUB_DAMAGED');
  let offset = 0;
  const images = pages.sort(byPage).map(page => {
    const image = raw.subarray(page.offset, page.offset + page.size);
    if (!require('./library.cjs').imageExt(image)) throw Error('NOVEL_EPUB_DAMAGED');
    page.offset = offset;
    offset += page.size;
    return image;
  });
  return { format: 'comic', pages, packed: Buffer.concat(images), title: path.basename(file, path.extname(file)),
    language: 'und', chapters: [], cover: { bytes: images[0] } };
}

async function packedPage(file, { offset, size }) {
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(size) || size < 1 || size > MAX_PAGE) throw Error('INVALID_COMIC_PAGE');
  const handle = await fs.promises.open(file, 'r');
  try {
    const data = Buffer.alloc(size);
    if ((await handle.read(data, 0, size, offset)).bytesRead !== size) throw Error('INVALID_COMIC_PAGE');
    return data;
  } finally { await handle.close(); }
}

async function archiveBook(file, bytes) {
  const entries = await zip.entries(bytes, { maxEntries: maxPages * 2, maxIndex: 8 * 1024 * 1024 }).catch(() => { throw Error('NOVEL_EPUB_DAMAGED'); });
  if (/\.zip$/i.test(file) && entries.some(e => /(?:^|\/)META-INF\/container\.xml$|\.opf$/i.test(e.name))) return null;
  const pages = entries.filter(e => imageName(e.name)).sort(byPage);
  if (!pages.length || pages.length > maxPages) throw Error('NOVEL_EMPTY');
  if (pages.some(e => e.usize > MAX_PAGE)) throw Error('NOVEL_FILE_TOO_LARGE');
  const cover = await zip.readMember(bytes, pages[0], MAX_PAGE);
  const titleLogo = await titleArt(pages, entry => entry.name, (entry, limit) => zip.readMember(bytes, entry, limit));
  return { format: 'comic', pages, title: path.basename(file, path.extname(file)), language: 'und', chapters: [], titleLogo, cover: { bytes: cover } };
}
async function folderBook(target) {
  const file = await fs.promises.realpath(target);
  const entries = await fs.promises.readdir(file, { withFileTypes: true });
  const pages = folderImages(entries).map(e => e.name);
  if (!pages.length || pages.length > maxPages) throw Error('NOVEL_EMPTY');
  const hash = crypto.createHash('sha1').update('image-folder\0').update(process.platform === 'win32' ? file.toLowerCase() : file).digest('hex');
  const bytes = await readImage(file, pages[0]);
  const titleLogo = await titleArt(pages, name => name, (name, limit) => readImage(file, name, limit));
  return { hash, book: { format: 'comic', pages, directory: true, titleLogo, title: path.basename(file), language: 'und', chapters: [], cover: { bytes } } };
}
async function readImage(directory, name, limit = MAX_PAGE) {
  if (!name || name !== path.basename(name)) throw Error('INVALID_COMIC_PAGE');
  const file = path.join(directory, name);
  const stat = await fs.promises.lstat(file);
  if (!stat.isFile() || stat.size > limit) throw Error('NOVEL_FILE_TOO_LARGE');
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
    bytes = meta.packed ? await packedPage(row.local_path, entry) : meta.directory ? await readImage(row.local_path, entry) : await zip.readMember(row.local_path, entry, MAX_PAGE);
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

module.exports = { externalArchive, packedBook, MAX_PAGE, maxPages, localFormat, indexFile, listVersion, folderImages, archiveBook, folderBook, page, revision };
