// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 本地书库：导入 → 分章 → 缓存 → 书架。正文落在 data/novel-cache，元数据与进度落在同一个 megulit.sqlite。 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const txt = require('./parse-txt.cjs');
const aozoraText = require('./parse-aozora.cjs');
const epub = require('./parse-epub.cjs');
const { isbnOf } = require('./identity.cjs');
const editions = require('./editions.cjs');
const languageGroups = require('./language-groups.cjs');
const { simplify, chineseScript } = require('./forms.cjs');
const storage = require('./source/storage.cjs');
const classification = require('./classification.cjs');
const { reasonOf } = require('./source/failure.cjs');
const pictures = require('./picture-pages.cjs');

const MAX_FILE = 64 * 1024 * 1024;
const MAX_PDF = 256 * 1024 * 1024;
const PDF_RANGE = 512 * 1024;
const COVER_MAX = 600 * 1024;
const TEXT_EXT = new Set(['.txt', '.md']);
const PACK_EXT = new Set(['.epub', '.zip']);
const kindOf = ext => pictures.externalArchive(ext) || ext === '.cbz' ? 'comic' : ext === '.pdf' ? 'pdf' : PACK_EXT.has(ext) ? 'epub' : TEXT_EXT.has(ext) ? 'txt' : '';
const limitOf = ext => pictures.externalArchive(ext) || ['.cbz', '.zip', '.pdf'].includes(ext) ? MAX_PDF : MAX_FILE;
const IMAGE_MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' };

const sha1 = buffer => crypto.createHash('sha1').update(buffer).digest('hex');
const now = () => Math.floor(Date.now() / 1000);

function imageExt(bytes) {
  const head = bytes.subarray(0, 16);
  if (head.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return '.png';
  if (head[0] === 0xff && head[1] === 0xd8) return '.jpg';
  if (head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WEBP') return '.webp';
  if (/^GIF8[79]a/.test(head.toString('ascii'))) return '.gif';
  return '';
}

const cacheRoot = (root, id) => path.join(root, 'data', 'novel-cache', id);
const assetRoot = (root, id) => path.join(root, 'data', 'novel-assets', id);

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(value));
  fs.renameSync(temp, file);
}

function countChars(paragraphs) {
  let n = 0;
  for (const line of paragraphs) n += line.replace(/\s/g, '').length;
  return n;
}

/* 导入时定下语言。中文只写了 zh、没写字形的，按正文补上 zh-Hans / zh-Hant，配双语时简繁算两种语言（editions.variantOf） */
function languageOf(book, paragraphs) {
  const declared = String(book.language || '').toLowerCase().slice(0, 12);
  const sample = paragraphs.join('').slice(0, 20000);
  if (/^(?:zh|zho|chi|cmn)$/.test(declared)) return chineseScript(sample) === 'Hant' ? 'zh-Hant' : 'zh-Hans';
  if (declared) return declared;
  let kana = 0;
  let han = 0;
  let hangul = 0;
  let latin = 0;
  for (const ch of sample) {
    const code = ch.codePointAt(0);
    if (code >= 0x3040 && code <= 0x30ff) kana++;
    else if (code >= 0x4e00 && code <= 0x9fff) han++;
    else if (code >= 0xac00 && code <= 0xd7af) hangul++;
    else if ((code | 0x20) >= 0x61 && (code | 0x20) <= 0x7a) latin++;
  }
  /* 中文里偶尔夹一个「の」不算日文：假名要有量，而且在汉字里占比够高 */
  if (kana >= 12 && kana / Math.max(1, kana + han) > 0.05) return 'ja';
  /* 没写语言的韩文、英文 TXT：谚文或拉丁字母占绝大多数才算，中日文书里夹的外文不影响 */
  if (hangul >= 12 && hangul > han * 2) return 'ko';
  if (latin >= 120 && latin > (han + kana + hangul) * 8) return 'en';
  return chineseScript(sample) === 'Hant' ? 'zh-Hant' : 'zh-Hans';
}

function coverDataUrl(root, id, name) {
  if (!name || name !== path.basename(name)) return '';
  const file = path.join(assetRoot(root, id), name);
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > COVER_MAX) return '';
    const mime = IMAGE_MIME[path.extname(file).toLowerCase()];
    if (!mime) return '';
    const bytes = fs.readFileSync(file);
    /* 近乎空白的图不是封面（online.cjs 的 blankCover，#1776）。那条规则原先只在下一轮联网补全时把存下的空白图作废，
       补全没再跑的书一直显示一张白封面（v1.4.29 实测的「走れメロス」）；在读封面的地方也认它，书架立刻用程序封面。
       这里才 require：online.cjs 自己依赖本文件。 */
    if (require('./online.cjs').blankCover(bytes)) return '';
    return 'data:' + mime + ';base64,' + bytes.toString('base64');
  } catch {
    return '';
  }
}

const onlineFiles = new Map([
  ['bangumi', 'online-info.json'], ['ndl', 'online-ndl.json'], ['openlibrary', 'online-openlibrary.json'],
  ['moegirl', 'online-moegirl.json'], ['shlibrary', 'online-shlibrary.json'], ['anilist', 'online-anilist.json'], ['ndc', 'online-ndc.json'],
  ['douban', 'online-douban.json'], ['bilibili-manga', 'online-bilibili-manga.json'], ['weread', 'online-weread.json']
]);
const onlineFile = (root, id, provider) => path.join(cacheRoot(root, id), onlineFiles.get(provider));
const linkedCover = (root, id, name) => /^online-cover-[a-f\d]{12}\.(?:jpe?g|png|webp|gif)$/.test(String(name))
  ? coverDataUrl(root, id, name) : '';

function readOnlineInfo(root, id, provider = 'bangumi') {
  if (!onlineFiles.has(provider) || !/^novel-[a-f\d]{16}$/.test(String(id))) return null;
  try {
    const value = JSON.parse(fs.readFileSync(onlineFile(root, id, provider), 'utf8'));
    if (provider === 'bangumi') return Number.isSafeInteger(value?.subjectId) && value.subjectId > 0 ? value : null;
    return typeof value?.recordId === 'string' && value.recordId ? value : null;
  } catch { return null; }
}

function lookupState(root, id, value) {
  if (!/^novel-[a-f\d]{16}$/.test(String(id))) return null;
  const file = path.join(cacheRoot(root, id), 'online-lookup.json');
  if (value) { writeJson(file, value); return value; }
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { return null; }
}

function cacheOnlineCover(root, id, bytes) {
  const ext = imageExt(bytes);
  if (!ext || bytes.length > COVER_MAX) throw Error('NOVEL_ONLINE_COVER');
  const name = 'online-cover-' + sha1(bytes).slice(0, 12) + ext;
  const folder = assetRoot(root, id);
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, name);
  if (!fs.existsSync(file)) {
    const temp = file + '.' + process.pid + '.tmp';
    fs.writeFileSync(temp, bytes);
    fs.renameSync(temp, file);
  }
  return name;
}

function canFetchCover(book) {
  return !book.cover && (book.source !== 'local' || path.extname(book.local_path || '').toLowerCase() === '.epub');
}

function bookCover(root, row, online = readOnlineInfo(root, row.id), state = lookupState(root, row.id)) {
  return linkedCover(root, row.id, online?.coverFile) || coverDataUrl(root, row.id, row.cover) ||
    linkedCover(root, row.id, state?.cover?.file);
}

function setOnlineInfo(db, root, id, online, bytes, provider = 'bangumi') {
  if (!onlineFiles.has(provider)) throw Error('NOVEL_ONLINE_PROVIDER');
  if (!/^novel-[a-f\d]{16}$/.test(String(id))) throw Error('NOVEL_NOT_FOUND');
  const row = db.prepare("SELECT id, cover FROM novels WHERE status='active' AND id=?").get(id);
  if (!row) throw Error('NOVEL_NOT_FOUND');
  if (online) {
    if (bytes) {
      online = { ...online, coverFile: cacheOnlineCover(root, id, bytes) };
    }
    writeJson(onlineFile(root, id, provider), online);
  } else {
    try { fs.unlinkSync(onlineFile(root, id, provider)); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const localCover = coverDataUrl(root, id, row.cover);
  const coverRecord = provider === 'bangumi' ? online : readOnlineInfo(root, id);
  return { provider, online, cover: bookCover(root, row, coverRecord), hasLocalCover: Boolean(localCover) };
}

/* ---------------- 导入 ---------------- */

async function parseFile(file, bytes, serialChapters) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.pdf') {
    if (!/%PDF-[12]\.\d/.test(bytes.subarray(0, 1024).toString('latin1')) ||
        !bytes.subarray(-65536).includes('%%EOF')) throw Error('NOVEL_INVALID_PDF');
    const title = path.basename(file, ext);
    return { title, language: /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(title) ? 'ja' : 'und', chapters: [] };
  }
  if (pictures.externalArchive(ext)) return pictures.packedBook(file, bytes);
  if (ext === '.cbz' || ext === '.zip') {
    const comic = await pictures.archiveBook(file, bytes);
    if (comic) return comic;
  }
  if (PACK_EXT.has(ext)) {
    const book = await epub.readEpub(file);
    return {
      title: book.title,
      isbn: book.isbn,
      sourceIsbn: book.sourceIsbn,
      publicationDate: book.publicationDate,
      aliases: book.aliases,
      series: book.series,
      author: book.author,
      translator: book.translator,
      publisher: book.publisher,
      intro: book.intro,
      language: book.language,
      cover: book.cover,
      assets: book.assets || [],
      chapters: book.chapters.map(chapter => ({
        title: chapter.title,
        paragraphs: chapter.paragraphs,
        ruby: chapter.ruby,
        images: chapter.images || []
      }))
    };
  }
  if (!TEXT_EXT.has(ext)) throw Error('NOVEL_UNSUPPORTED');
  const { text, encoding } = txt.decode(bytes);
  if (!serialChapters && aozoraText.detect(text)) {
    const book = aozoraText.parse(text, path.basename(file, ext));
    return { title: book.title, isbn: '', author: book.author, intro: '', language: 'ja', cover: null, encoding, chapters: book.chapters };
  }
  // 连载已有原站目录，带引号或较长的话名不应再由本地 TXT 启发式切章。
  const chapters = serialChapters || txt.splitChapters(text);
  const front = txt.frontMatter(text);
  return {
    title: front.title || path.basename(file, ext),
    isbn: isbnOf(front.isbn),
    author: front.author || '',
    intro: '',
    language: '',
    cover: null,
    encoding,
    chapters: chapters.map((chapter, index) => ({
      title: chapter.title || `第 ${index + 1} 章`,
      paragraphs: chapter.text.split(/\n+/).map(line => line.trim()).filter(Boolean)
    }))
  };
}

function insertBook(db, root, file, book, hash, bytes, downloadDirectory, { id = 'novel-' + hash.slice(0, 16), preview = false, acquired = false, restore = false } = {}) {
  const ext = path.extname(file).toLowerCase();
  const year = publicationYear(book.publicationDate);
  const createdAt = now();
  let chars = 0;
  for (const chapter of book.chapters) chapter.chars = countChars(chapter.paragraphs);
  for (const chapter of book.chapters) chars += chapter.chars;
  const language = languageOf(book, book.chapters.slice(0, 3).flatMap(chapter => chapter.paragraphs));

  let coverName = '';
  const coverExt = book.cover && book.cover.bytes && book.cover.bytes.length ? imageExt(book.cover.bytes) : '';
  if (coverExt && book.cover.bytes.length <= 12 * 1024 * 1024) {
    const folder = assetRoot(root, id);
    fs.mkdirSync(folder, { recursive: true });
    coverName = 'cover' + coverExt;
    fs.writeFileSync(path.join(folder, coverName), book.cover.bytes);
  }

  /* 插图：按 href 去重后落盘，章节里只记文件名 */
  const nameByHref = new Map();
  if (Array.isArray(book.assets) && book.assets.length) {
    const dir = assetRoot(root, id);
    fs.mkdirSync(dir, { recursive: true });
    for (const asset of book.assets) {
      const ext = imageExt(asset.bytes) || '.jpg';
      const name = 'img-' + sha1(asset.bytes).slice(0, 12) + ext;
      try {
        fs.writeFileSync(path.join(dir, name), asset.bytes);
        nameByHref.set(asset.href, name);
      } catch { /* 写不进去就跳过这张 */ }
    }
  }

  const folder = cacheRoot(root, id);
  fs.mkdirSync(folder, { recursive: true });
  let pictureMeta;
  if (book.format === 'comic') {
    const pageIndex = pictures.listVersion(book.pages);
    writeJson(pictures.indexFile(root, id, pageIndex), book.pages);
    pictureMeta = { format: 'comic', packed: Boolean(book.packed), directory: book.directory, pageIndex, pageCount: book.pages.length };
  }
  book.chapters.forEach((chapter, index) => {
    writeJson(path.join(folder, index + '.json'), {
      version: 1,
      title: chapter.title,
      paragraphs: chapter.paragraphs,
      ruby: chapter.ruby,
      images: (chapter.images || []).map(img => ({ after: img.after, file: nameByHref.get(img.href) })).filter(img => img.file)
    });
  });

  /* 有些 EPUB 把书名塞进 dc:creator，作者就会等于书名 —— 这种直接当没有 */
  const authorValue = (() => {
    const a = String(book.author || '').trim();
    const t = String(book.title || '').trim();
    if (!a) return '';
    if (a === t) return '';
    if (t && a.startsWith(t)) return '';
    return a;
  })();
  let sourcePath = file;
  if (book.packed) {
    const directory = assetRoot(root, id);
    fs.mkdirSync(directory, { recursive: true });
    sourcePath = path.join(directory, 'volume.pages');
    fs.writeFileSync(sourcePath, book.packed);
  } else if (downloadDirectory) {
    sourcePath = storage.saveBook(downloadDirectory, file, bytes);
  } else if (preview || ext === '.pdf' || (book.format === 'comic' && !book.directory)) {
    const directory = assetRoot(root, id);
    fs.mkdirSync(directory, { recursive: true });
    sourcePath = path.join(directory, book.format === 'comic' ? 'volume.cbz' : 'document' + ext);
    fs.writeFileSync(sourcePath, bytes);
  }
  try {
    db.exec('SAVEPOINT novel_insert');
    db.prepare(`INSERT INTO novels
      (id,source,remote_id,title,author,cover,intro,category,languages,word_count,chapter_count,status,local_path,content_hash,added_at,last_opened_at,original)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET source=excluded.source,title=excluded.title,author=excluded.author,cover=excluded.cover,intro=excluded.intro,
        languages=excluded.languages,word_count=excluded.word_count,chapter_count=excluded.chapter_count,local_path=excluded.local_path,
        content_hash=excluded.content_hash,original=excluded.original WHERE novels.source='hosted-preview' OR novels.id=?`).run(
      id, preview ? 'hosted-preview' : acquired ? 'hosted' : 'local', '', book.title, authorValue, coverName, book.intro || '', '',
      language, chars, book.chapters.length, 'active', sourcePath, hash, createdAt, null,
      JSON.stringify({ ext, ...pictureMeta, ...(year ? { year } : {}), encoding: book.encoding || '', isbn: book.isbn || '', sourceIsbn: book.sourceIsbn || '', aliases: book.aliases || [], series: book.series || null, originalTitle: book.originalTitle || '', preset: book.preset,
        ...(book.translator ? { translator: book.translator } : {}), ...(book.publisher ? { publisher: book.publisher } : {}) }),
      restore ? id : null
    );
    if (restore) db.prepare('DELETE FROM novel_chapters WHERE novel_id=? AND idx>=?').run(id, book.chapters.length);
    const insertChapter = db.prepare('INSERT OR REPLACE INTO novel_chapters (novel_id,idx,title,chars,cached_at) VALUES (?,?,?,?,?)');
    book.chapters.forEach((chapter, index) => insertChapter.run(id, index, chapter.title, chapter.chars, createdAt));
    db.exec('RELEASE novel_insert');
  } catch (error) {
    try { db.exec('ROLLBACK TO novel_insert; RELEASE novel_insert'); } catch { /* Preserve the insertion error. */ }
    if (downloadDirectory) storage.discard(sourcePath);
    throw error;
  }
  return { id, title: book.title, chapters: book.chapters.length, chars, cover: coverName, language, localPath: sourcePath };
}

/* ---------------- 网文进书架 ----------------
   来源上的连载没有本机文件：一行 novels（source 记来源、remote_id 记作品号）加目录，正文在阅读时向来源取。
   书号沿用 novel-<16 位十六进制>，封面、书目资料、分类、进度、移出书架都走本地书同一套。 */
function formatOf(row) {
  if (row.source === WISH) return 'wish';
  if (row.source && !['local', 'hosted', 'hosted-preview'].includes(row.source)) return 'web';
  return pictures.localFormat(row) || kindOf(path.extname(row.local_path || '').toLowerCase());
}
const remoteBookId = (source, remoteId) => 'novel-' + sha1(source + ':' + remoteId).slice(0, 16);

function remoteBook(db, source, remoteId) {
  return db.prepare("SELECT id FROM novels WHERE source=? AND remote_id=? AND status='active'").get(String(source), String(remoteId))?.id || '';
}

function writeRemoteChapters(db, id, chapters) {
  const at = now();
  db.prepare('DELETE FROM novel_chapters WHERE novel_id=?').run(id);
  const insert = db.prepare('INSERT INTO novel_chapters (novel_id,idx,title,chars,cached_at) VALUES (?,?,?,0,?)');
  chapters.forEach((chapter, index) => insert.run(id, index, chapter.title, at));
  db.prepare('UPDATE novels SET chapter_count=? WHERE id=?').run(chapters.length, id);
}

function addRemote(db, work) {
  const existing = remoteBook(db, work.source, work.id);
  if (existing) return existing;
  const id = remoteBookId(work.source, work.id);
  db.exec('SAVEPOINT novel_remote');
  try {
    db.prepare(`INSERT INTO novels (id,source,remote_id,title,author,intro,languages,chapter_count,status,added_at,original)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(id, work.source, work.id, work.title, work.author || '', work.intro || '', work.language,
      work.chapters.length, 'active', now(), JSON.stringify({ url: work.url }));
    writeRemoteChapters(db, id, work.chapters);
    db.exec('RELEASE novel_remote');
  } catch (error) {
    db.exec('ROLLBACK TO novel_remote; RELEASE novel_remote');
    throw error;
  }
  return id;
}

/* ---------------- 待读书 ----------------
   「发现」里只有书目、现有来源都找不到正文的书：先作为待读书进书架（书名、作者、简介、封面），没有章节。
   之后导入已下载的文件（importFiles 的 attach）就接在同一个书号上，分类和书架位置都不变。 */
const WISH = 'wish';
/* 这些书目里哪些已经作为待读书在书架上（首页小说、漫画分区的「加入库」按钮按它显示「在库里」）。
   挂上文件后 remote_id 清空，按书号再认一次；只读，不碰别的 */
function wishFind(db, provider, ids) {
  const found = {};
  for (const raw of (Array.isArray(ids) ? ids : []).slice(0, 200)) {
    const id = String(raw || ''), remoteId = String(provider || '') + ':' + id;
    if (!id || !provider) continue;
    const bookId = remoteBook(db, WISH, remoteId) || db.prepare("SELECT id FROM novels WHERE id=? AND status='active'").get(remoteBookId(WISH, remoteId))?.id || '';
    if (bookId) found[id] = bookId;
  }
  return found;
}

function addWish(db, root, entry) {
  const remoteId = String(entry.provider || '') + ':' + String(entry.id || '');
  const existing = remoteBook(db, WISH, remoteId);
  if (existing) return existing;
  const id = remoteBookId(WISH, remoteId);
  /* 这个书号已经在书架上（待读书挂上文件后 source 变成 local、remote_id 清空，再加同一条书目还是这个书号）：
     直接用那本书，不碰它的资源目录，免得目录封面盖掉已导入书的封面 */
  if (db.prepare('SELECT 1 FROM novels WHERE id=?').get(id)) return id;
  const coverExt = entry.cover?.length && entry.cover.length <= 12 * 1024 * 1024 ? imageExt(entry.cover) : '';
  if (coverExt) {
    fs.mkdirSync(assetRoot(root, id), { recursive: true });
    fs.writeFileSync(path.join(assetRoot(root, id), 'cover' + coverExt), entry.cover);
  }
  const language = /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(entry.title) ? 'ja' : '';
  db.prepare(`INSERT INTO novels (id,source,remote_id,title,author,cover,intro,languages,chapter_count,status,added_at,original)
    VALUES (?,?,?,?,?,?,?,?,0,'active',?,?)`).run(
    id, WISH, remoteId, entry.title, entry.author || '', coverExt ? 'cover' + coverExt : '', entry.intro || '', language, now(),
    JSON.stringify({ bookKind: entry.bookKind, url: entry.url || '', isbn: entry.isbn || '', year: entry.year || '', publisher: entry.publisher || '', provider: entry.provider || '' }));
  return id;
}

/* 连载会更新：已在书架的作品，每次读到来源的目录就把话数和章名跟上。 */
function syncRemote(db, source, work) {
  const id = remoteBook(db, source, work.id);
  if (id) writeRemoteChapters(db, id, work.chapters);
  return id;
}

function applyDownloadMetadata(book, candidates, ext, bound) {
  if (!candidates?.length) return;
  const declared = editions.languageOf(book);
  const title = editions.label(book.title);
  const select = item => {
    const siteTitle = editions.label(item.title);
    const language = editions.languageOf(item);
    if (declared && declared !== 'und' && language && declared !== language) return false;
    if (title.volume !== siteTitle.volume || title.part !== siteTitle.part || title.compound !== siteTitle.compound) return false;
    if (book.isbn && editions.identifiers(item.isbn).includes(book.isbn)) return true;
    if (title.full !== siteTitle.full) return false;
    return !book.author || !item.author || book.author.normalize('NFKC').replace(/\s/g, '') === item.author.normalize('NFKC').replace(/\s/g, '');
  };
  const catalogTitle = bound && (ext === '.pdf' || book.format === 'comic');
  const matches = catalogTitle ? candidates : candidates.filter(select);
  if (matches.length !== 1) return;
  const trusted = matches[0];
  if (catalogTitle) book.title = trusted.title;
  book.author ||= trusted.author;
  if (!publicationYear(book.publicationDate)) book.publicationDate = trusted.year;
  book.language = declared && declared !== 'und' ? book.language : editions.languageOf(trusted) || book.language;
  book.isbn ||= editions.identifiers(trusted.isbn).find(isbn =>
    editions.languageOf(trusted) === 'ja' ? isbn.startsWith('9784') : !isbn.startsWith('9784')) || isbnOf(trusted.isbn);
  book.aliases = [...new Set([...(book.aliases || []), trusted.alternate, ...(trusted.aliases || [])].filter(Boolean))].slice(0, 16);
  const knownOriginal = trusted.originalTitle || (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(trusted.alternate || '') ? trusted.alternate : '');
  if (knownOriginal) book.originalTitle = knownOriginal;
}

function existingFile(file) {
  try { return path.isAbsolute(file) && fs.statSync(file).isFile(); }
  catch { return false; }
}

async function importFiles(root, db, paths, { downloadDirectory, onProgress, catalogue, boundCatalogue = false, hosted, attach, runtime, publicText } = {}) {
  const wish = attach ? db.prepare(`SELECT id,cover,intro,author,CASE WHEN json_valid(original) THEN json_extract(original,'$.year') END AS year
    FROM novels WHERE id=? AND source=? AND status='active'`).get(String(attach), WISH) : null;
  if (attach && !wish) throw Error('NOVEL_NOT_FOUND');
  const seen = new Set();
  const result = { imported: [], skipped: [], failed: [] };
  for (const file of (Array.isArray(paths) ? paths : [])) {
    const target = String(file || '').trim();
    if (!target || seen.has(target)) continue;
    seen.add(target);
    let stat;
    try { stat = fs.statSync(target); } catch { result.failed.push({ path: target, error: 'NOVEL_NOT_FOUND' }); continue; }
    if (stat.isDirectory()) {
      try {
        const { hash, book } = await pictures.folderBook(target);
        const row = db.prepare('SELECT id,title,original FROM novels WHERE content_hash=?').get(hash);
        if (row) {
          const meta = JSON.parse(row.original);
          const pageIndex = pictures.listVersion(book.pages);
          if (meta.pageIndex !== pageIndex) {
            writeJson(pictures.indexFile(root, row.id, pageIndex), book.pages);
            db.prepare('UPDATE novels SET original=? WHERE id=?').run(JSON.stringify({ ...meta, pageIndex, pageCount: book.pages.length }), row.id);
            if (meta.pageIndex) storage.discard(pictures.indexFile(root, row.id, meta.pageIndex));
            result.imported.push({ id: row.id, title: row.title, path: target });
          } else result.skipped.push({ id: row.id, path: target, reason: 'DUPLICATE' });
        } else result.imported.push({ ...insertBook(db, root, target, book, hash), path: target });
      } catch (err) { result.failed.push({ path: target, reason: reasonOf(err, runtime), error: err.message === 'NOVEL_EMPTY' ? err.message : 'NOVEL_PARSE_FAILED' }); }
      continue;
    }
    if (!stat.isFile()) { result.failed.push({ path: target, error: 'NOVEL_NOT_FILE' }); continue; }
    const ext = path.extname(target).toLowerCase();
    if (!kindOf(ext)) { result.failed.push({ path: target, error: 'NOVEL_UNSUPPORTED' }); continue; }
    if (stat.size > limitOf(ext)) { result.failed.push({ path: target, error: 'NOVEL_FILE_TOO_LARGE' }); continue; }
    try {
      onProgress?.('read');
      const bytes = await fs.promises.readFile(target);
      if (bytes.length > limitOf(ext)) throw Error('NOVEL_FILE_TOO_LARGE');
      const hash = sha1(bytes);
      // A replacement belongs to the original shelf entry, even if another book now has the same bytes.
      const restoreId = hosted?.restore ? hosted.id : null;
      const existing = () => {
        const row = db.prepare("SELECT id,title,source,local_path AS localPath FROM novels WHERE content_hash=? AND (? IS NULL OR id=?) ORDER BY source='local' DESC").get(hash, restoreId, restoreId);
        if (row?.source === 'hosted-preview' && !hosted?.preview) return null;
        if (!row || (!downloadDirectory && !hosted) || existingFile(row.localPath)) return row;
        if (!downloadDirectory) return null;
        const sourcePath = storage.saveBook(downloadDirectory, target, bytes);
        try { db.prepare('UPDATE novels SET local_path=? WHERE id=?').run(sourcePath, row.id); }
        catch (error) { storage.discard(sourcePath); throw error; }
        return { ...row, localPath: sourcePath };
      };
      // 预置文本在复用同哈希旧书、恢复丢失文件或写入书架之前统一检查。
      const validate = publicText?.preset && (ext === '.epub' || ext === '.txt');
      const verified = validate ? await parseFile(target, bytes, publicText.chapters) : null;
      if (verified) require('./source/preset-quality.cjs').checkText(verified.chapters, publicText.language, publicText.preset.source);
      const duplicate = existing();
      if (duplicate) { result.skipped.push({ path: target, ...duplicate, reason: 'DUPLICATE' }); continue; }
      onProgress?.('parse');
      const book = verified || await parseFile(target, bytes, publicText?.chapters);
      if (publicText && ['.txt', '.cbz', '.epub'].includes(ext)) Object.assign(book, {
        title: publicText.title, author: publicText.author || book.author || '', language: publicText.language || 'ja',
        aliases: [...new Set([...(book.aliases || []), ...(publicText.aliases || [])])], preset: publicText.preset,
      });
      if (downloadDirectory || hosted) applyDownloadMetadata(book, catalogue, ext, boundCatalogue);
      if (wish && !result.imported.length) {
        book.author ||= wish.author;
        if (!publicationYear(book.publicationDate)) book.publicationDate = wish.year;
      }
      if (ext !== '.pdf' && book.format !== 'comic' && !book.chapters.length) throw Error('NOVEL_EMPTY');
      const concurrent = existing();
      if (concurrent) { result.skipped.push({ path: target, ...concurrent, reason: 'DUPLICATE' }); continue; }
      onProgress?.('save');
      const prior = db.prepare("SELECT id FROM novels WHERE content_hash=? AND source='hosted-preview'").get(hash);
      const summary = wish && !result.imported.length
        ? attachWish(db, root, wish, () => insertBook(db, root, target, book, hash, bytes, downloadDirectory, { id: wish.id, restore: true }))
        : insertBook(db, root, target, book, hash, bytes, downloadDirectory, { ...hosted, acquired: Boolean(hosted), id: restoreId || prior?.id || hosted?.id });
      result.imported.push({ ...summary, path: target });
    } catch (error) {
      const reason = reasonOf(error, runtime);
      const code = reason === 'disk_full' ? 'NOVEL_DISK_FULL' : /^[A-Z_]+$/.test(error?.message || '') ? error.message : 'NOVEL_PARSE_FAILED';
      result.failed.push({ path: target, error: code, reason });
    }
  }
  for (const item of result.failed) item.reason ||= reasonOf(item, runtime);
  return result;
}

/* 待读书挂上文件：书号不变，文件里没有的封面和简介沿用待读书的 */
function attachWish(db, root, wish, insert) {
  const summary = insert();
  // 挂上文件后重新按正文判定，保留读者手动设定。
  db.prepare("UPDATE novel_classification SET file_kind='' WHERE novel_id=?").run(wish.id);
  db.prepare("UPDATE novels SET remote_id='', cover=CASE WHEN cover='' THEN ? ELSE cover END, intro=CASE WHEN intro='' THEN ? ELSE intro END WHERE id=?")
    .run(wish.cover || '', wish.intro || '', wish.id);
  return { ...summary, cover: summary.cover || wish.cover || '', attached: true };
}

/* ---------------- 读取 ---------------- */

function progressOf(db, id) {
  const row = db.prepare('SELECT * FROM novel_progress WHERE novel_id=?').get(id);
  if (!row) return null;
  return { chapterIdx: row.chapter_idx, charOffset: row.char_offset, page: row.page, percent: row.percent, updatedAt: row.updated_at };
}

/* 出版年与加入书架的日期无关。只读现有书目，不为筛选发起查询。 */
function publicationYear(value) {
  const date = String(value || '').trim();
  /* Open Library 的出版日也可能是 March 15, 2005 或 Mar 2005。 */
  const match = /^([12]\d{3})(?:$|[-./年\s])/.exec(date) ||
    /^(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?(?: \d{1,2},?)? ([12]\d{3})$/i.exec(date);
  return match ? Number(match[1]) : null;
}

/* 没有手动或书目分类的 PDF 可能只是没有文字层的扫描件，文件兜底为小说不能排除漫画。
   有正文的小说则不能借用同名漫画版的书目。 */
function compatibleKind(root, row, verdict, kind) {
  if (!kind) return true;
  const actual = verdict.kind || classification.fileKind(root, row);
  return actual === kind || (verdict.source === 'file' && kind === 'comic' && !classification.textual(root, row, actual));
}

function editionRecords(db, root, rows, classes) {
  const headings = db.prepare('SELECT title,chars FROM novel_chapters WHERE novel_id=?');
  /* 详情与检索也会直接调用这里。沿用书架裁决，未分类的书只读文件特征，不顺带写分类。 */
  const saved = !classes && db.prepare('SELECT manual_kind,authority_kind,authority_source,file_kind FROM novel_classification WHERE novel_id=?');
  const verdict = row => classes ? classes.get(row.id) : classification.resolve(saved.get(row.id));
  return rows.map(row => {
    let meta;
    try { meta = JSON.parse(row.original || '{}'); } catch { meta = {}; }
    const online = readOnlineInfo(root, row.id);
    const aliases = [...(Array.isArray(meta?.aliases) ? meta.aliases : [])];
    let year = publicationYear(meta?.year);
    let author = row.author;
    let originalTitle = meta?.originalTitle;
    let subjectId;
    if (online && online.title) {
      const a = editions.label(row.title);
      const published = [online.title, online.alternate].filter(Boolean).map(editions.label);
      const chinese = editions.languageOf(row) === 'zh';
      const confirmed = published.some(entry => (entry.key === a.key || (chinese && simplify(entry.key) === simplify(a.key))) &&
        (entry.volume == null || entry.volume === a.volume) && entry.part === a.part);
      // 同名改编的条目号仍用于排除误配，只有类型相符的书目才能补全年份、作者和别名。
      if (confirmed) subjectId = Number(online.subjectId) || undefined;
      const kind = classification.platformKind(online.platform);
      if (confirmed && compatibleKind(root, row, verdict(row), kind)) {
        year ||= publicationYear(online.date);
        aliases.push(online.title, online.alternate, ...(Array.isArray(online.aliases) ? online.aliases : []));
        author ||= online.author;
        if (!originalTitle && online.title && (editions.languageOf(row) === 'ja' || online.alternate)) originalTitle = online.title;
      }
    }
    const inferred = editions.titleFromChapters(row.title, () => headings.all(row.id));
    return { id: row.id, title: inferred?.title || row.title, author, languages: row.languages, publicationYear: year,
      declaredTitle: inferred ? row.title : undefined, seriesName: inferred?.seriesName, seriesVolume: inferred?.seriesVolume,
      source: row.source, format: formatOf(row), aliases, originalTitle, alternate: originalTitle, subjectId, series: meta?.series, preset: meta?.preset,
      isbn: meta?.isbn, sourceIsbn: meta?.sourceIsbn, hash: row.content_hash, translator: meta?.translator,
      /* 出版方只用书文件或下载来源自己写的；线上书目匹配的常是原作那一版，会把中文版也标成原作的出版社 */
      publisher: meta?.publisher };
  });
}

function searchEditionRecords(db, root) {
  const rows = db.prepare("SELECT id,title,author,source,languages,local_path,original,word_count,content_hash FROM novels WHERE status='active' AND source!='hosted-preview'").all();
  return editionRecords(db, root, rows);
}

// 手选和下载时配上的语言组（language-groups.cjs 读两张表），null 表示读者明确把这本书单列
function pairingPreferences(db, records) {
  return languageGroups.preferences(db, records);
}

function editionGroups(db, root, records = searchEditionRecords(db, root)) {
  return editions.groups(records, pairingPreferences(db, records));
}

function pairingCandidates(db, root, id) {
  const records = searchEditionRecords(db, root);
  const current = records.find(book => book.id === id);
  const preferences = pairingPreferences(db, records);
  // 不把另一组手选的版本拆走
  return records.filter(book => editions.canPair(current, book) && !preferences.get(book.id))
    .map(book => ({ ...editionSummary(book), author: book.author, aliases: book.aliases }));
}

function pairLookup(db) {
  const lookup = db.prepare("SELECT source,local_path,original,languages,title,author,intro FROM novels WHERE id=? AND status='active' AND source!='hosted-preview'");
  /* 书名、作者、简介也带上：旧书 languages 只写了 zh 时，editions.variantOf 和书架上一样按它们判断简繁 */
  return key => {
    const row = typeof key === 'string' && lookup.get(key);
    return row && { languages: row.languages, format: formatOf(row), title: row.title, author: row.author, intro: row.intro };
  };
}

function setEditionPair(db, id, partnerId) {
  db.exec('SAVEPOINT novel_pair');
  try {
    const read = pairLookup(db);
    const current = read(id);
    if (!editions.pairable(current) || (partnerId !== null && !editions.canPair(current, read(partnerId)))) {
      throw Error('NOVEL_INVALID_PAIR');
    }
    /* 不把另一组手选的版本拆走 */
    if (partnerId !== null && languageGroups.partnersOf(db, partnerId).some(other => other !== id)) throw Error('NOVEL_INVALID_PAIR');
    languageGroups.detach(db, id);
    if (partnerId !== null) {
      db.prepare('DELETE FROM novel_edition_pairs WHERE novel_id=? AND partner_id IS NULL').run(partnerId);
    }
    db.prepare('INSERT INTO novel_edition_pairs(novel_id,partner_id) VALUES(?,?)').run(id, partnerId);
    db.exec('RELEASE novel_pair');
    return { id, partnerId };
  } catch (error) {
    db.exec('ROLLBACK TO novel_pair; RELEASE novel_pair');
    throw error;
  }
}

/* 下载后自动配对、读者补一种语言：几本连成一组，并进它们已有的组 */
function linkLanguages(db, ids) {
  return languageGroups.link(db, Array.isArray(ids) ? ids : [], pairLookup(db));
}

function editionsFor(db, root, id) {
  return editionGroups(db, root).find(group => group.some(book => book.id === id)) || [];
}

// 手选关系只用于本地阅读，不把另一端的题名作为联网检索词
function editionLookupTitles(db, root, id) {
  if (languageGroups.partnersOf(db, id).length || db.prepare('SELECT 1 FROM novel_edition_pairs WHERE novel_id=?').get(id)) return [];
  return editionsFor(db, root, id).filter(book => book.source !== 'hosted').flatMap(book => [book.title, ...book.aliases]);
}

function versionCover(db, root, row, cover, versions) {
  if (cover || editions.languageOf(row) !== 'ja') return cover;
  const paired = (versions ?? editionsFor(db, root, row.id)).filter(version => editions.languageOf(version) === 'zh');
  if (!paired.length) return '';
  const findBook = db.prepare("SELECT id,cover FROM novels WHERE id=? AND status='active'");
  for (const version of paired) {
    const book = findBook.get(version.id);
    const art = book && bookCover(root, book);
    if (art) return art;
  }
  return '';
}

function historyCover(db, root, id) {
  const book = db.prepare("SELECT id,cover,languages FROM novels WHERE id=? AND status='active'").get(id);
  return book ? versionCover(db, root, book, coverDataUrl(root, id, book.cover) || bookCover(root, book)) : '';
}

function editionSummary(book) {
  const { id, languages, format, source } = book;
  /* language：归一后的语言代码（ja / zh / en / ko）；variant：配双语用的语言，中文分成 zh-Hans / zh-Hant，
     阅读器的语言对和按语言下载都用它。同一种语言的几版靠译者、出版方分开 */
  const translator = book.translator || editions.translatorOf(book.author);
  return { id, title: editions.canonicalTitle(book), languages, language: editions.languageOf(book), variant: editions.variantOf(book), format,
    ...(translator ? { translator } : {}), ...(book.publisher ? { publisher: String(book.publisher).slice(0, 60) } : {}), ...(source === 'hosted' ? { source } : {}) };
}

function volumeOf(record, row) {
  const identity = editions.label(record ? editions.canonicalTitle(record) : row.title);
  return identity.volume == null || !identity.key || identity.compound || identity.part ? {} : { volume: { key: identity.key, name: identity.name, number: identity.volume } };
}

function shelf(db, root, locale) {
  const { directory } = require('../library-item-actions.cjs');
  const rows = db.prepare(`SELECT n.*, ls.status AS library_status, (SELECT COUNT(*) FROM novel_chapters c WHERE c.novel_id=n.id) chapters
    FROM novels n LEFT JOIN library_item_statuses ls ON ls.item_id='book:'||n.id
    WHERE n.status='active' AND n.source!='hosted-preview' ORDER BY COALESCE(n.last_opened_at,n.added_at) DESC, n.title`).all();
  const classes = classification.forBooks(db, root, rows);
  const records = editionRecords(db, root, rows, classes);
  const byRecord = new Map(records.map(record => [record.id, record]));
  const items = rows.map(row => {
    const progress = progressOf(db, row.id);
    const online = readOnlineInfo(root, row.id);
    const state = lookupState(root, row.id);
    const record = byRecord.get(row.id);
    let year = record.publicationYear, author = record.author;
    for (const provider of ['ndl', 'openlibrary', 'shlibrary']) {
      if (year && author) break;
      if (state?.sources?.[provider]?.status !== 'matched') continue;
      const info = readOnlineInfo(root, row.id, provider);
      year ||= publicationYear(info?.date);
      if (!author && typeof info?.author === 'string') author = info.author.trim();
    }
    /* AniList 匹配的是系列，只用同类作品的原作作者，不借系列首发年给某一卷。 */
    if (!author && state?.sources?.anilist?.status === 'matched') {
      const anilist = readOnlineInfo(root, row.id, 'anilist');
      const kind = classification.formatKind(anilist?.format);
      if (kind && compatibleKind(root, row, classes.get(row.id), kind) && typeof anilist?.author === 'string') {
        author = anilist.author.trim();
      }
    }
    return {
      id: row.id,
      title: row.title,
      author,
      category: row.category,
      classification: classes.get(row.id),
      libraryStatus: row.library_status,
      canOpenDirectory: !!directory(root, row),
      languages: row.languages,
      language: editions.languageOf(record),
      variant: editions.variantOf(record),
      publicationYear: year,
      format: formatOf(row),
      ...(row.remote_id ? { remoteId: row.remote_id } : {}),
      chapterCount: row.chapters,
      chars: row.word_count,
      source: row.source,
      addedAt: row.added_at,
      lastOpenedAt: row.last_opened_at,
      cover: bookCover(root, row, online, state),
      /* 书名里的卷号（第2巻、(1)）：库按系列排漫画时用。自动成摞（editions.collections）不收 PDF，这里只给名字和卷号，不成摞 */
      ...volumeOf(record, row),
      ...(!row.cover && !online?.coverFile && state?.cover?.edition ? { coverCredit: state.cover.edition.credit } : {}),
      coverPending: state?.cover?.status === 'pending',
      editionPending: state?.sources?.bangumi?.status === 'pending',
      progress: progress ? {
        chapterIdx: progress.chapterIdx,
        /* 库里漫画的「读到的那一页」用 page；小说「翻开的书」从 charOffset 摘一段（progressExcerpt） */
        page: Number.isInteger(progress.page) ? progress.page : null,
        charOffset: progress.charOffset || 0,
        percent: Math.max(0, Math.min(1, progress.percent || 0)),
        updatedAt: progress.updatedAt
      } : null
    };
  });
  const byId = new Map(items.map(book => [book.id, book]));
  const books = editionGroups(db, root, records).map(([first, ...others]) => {
    const book = byId.get(first.id);
    // 保留日文版的阅读入口、封面和进度，只按界面语言选书卡题名
    const displayTitle = editions.canonicalTitle([first, ...others].find(item => editions.languageOf(item) === locale) || first);
    const bookNames = [first, ...others].flatMap(item => [item.title, item.declaredTitle, item.originalTitle, ...item.aliases]).filter(Boolean);
    /* 文件里没写作者（PDF 常见）：用已经核对过是同一本书的书目上的作者（editionRecords），不显示「作者未知」 */
    const author = book.author || first.author || '';
    if (!others.length) return { ...book, author, title: displayTitle, aliases: [...new Set(bookNames)] };
    const versions = others.map(item => byId.get(item.id));
    const pairedCover = editions.languageOf(first) === 'ja'
      ? versions.find(version => editions.languageOf(version) === 'zh' && version.cover) : null;
    /* 一张书卡合并了几个语言版本时，各版本的分类都带上：在哪个版本上手动改了分类，书架都能按它筛到。 */
    return { ...book, author, cover: book.cover || pairedCover?.cover || '', ...(!book.cover && pairedCover?.coverCredit ? { coverCredit: pairedCover.coverCredit } : {}), title: displayTitle, aliases: [...new Set(bookNames)], editions: [first, ...others].map(record => {
        const { source, language, publicationYear, canOpenDirectory, author: editionAuthor } = byId.get(record.id);
        return { ...editionSummary(record), source, language, publicationYear, canOpenDirectory, author: editionAuthor || author };
      }),
      classifications: [first, ...others].map(item => classes.get(item.id)),
      editionPending: book.editionPending || versions.some(version => version.editionPending) };
  });
  const collections = editions.collections(books, byRecord);
  const totals = books.reduce((sum, book) => ({ books: sum.books + 1, chapters: sum.chapters + book.chapterCount, chars: sum.chars + book.chars }), { books: 0, chapters: 0, chars: 0 });
  return { books, collections, totals, categoryLabels: classification.labels };
}

/* 库里「翻开的书」那一页：读到的那一段原文，只读，不改上次打开时间（chapter() 会改）。
   段落偏移和阅读器一致：只数非空段落的字符（novel-reader.js 的 data-off）。注音照缓存里的 ruby 区间一并给出。
   正文没缓存时 paragraphs 为空：网文由 webnovel.excerpt 接着取（index.cjs），别的只排这一话的标题。 */
const EXCERPT_CHARS = 240;
function progressExcerpt(db, root, id) {
  const row = db.prepare('SELECT id FROM novels WHERE id=?').get(String(id || ''));
  if (!row) throw Error('NOVEL_NOT_FOUND');
  const progress = progressOf(db, row.id);
  const chapterIdx = Math.max(0, Number(progress?.chapterIdx) || 0), offset = Math.max(0, Number(progress?.charOffset) || 0);
  const chapter = db.prepare('SELECT title FROM novel_chapters WHERE novel_id=? AND idx=?').get(row.id, chapterIdx);
  let payload = null;
  try { payload = JSON.parse(fs.readFileSync(path.join(cacheRoot(root, row.id), chapterIdx + '.json'), 'utf8')); } catch { /* 没缓存：只给标题 */ }
  const paragraphs = [];
  if (Array.isArray(payload?.paragraphs)) {
    let at = 0, taken = 0;
    for (const [index, text] of payload.paragraphs.entries()) {
      if (typeof text !== 'string' || !text.trim()) continue;
      const end = at + text.length;
      if (end > offset || paragraphs.length) {
        paragraphs.push({ text, ruby: Array.isArray(payload.ruby?.[index]) ? payload.ruby[index] : [] });
        taken += text.length;
        if (taken >= EXCERPT_CHARS) break;
      }
      at = end;
    }
  }
  return { chapterIdx, chapterTitle: String(payload?.title || chapter?.title || ''), paragraphs };
}

function onlineDetails(root, id) {
  return {
    online: readOnlineInfo(root, id),
    onlineSources: Object.fromEntries([...onlineFiles.keys()].filter(key => !['bangumi', 'anilist', 'ndc'].includes(key))
      .map(key => [key, readOnlineInfo(root, id, key)])),
    onlineLookup: lookupState(root, id)
  };
}

function detail(db, root, id) {
  const row = db.prepare('SELECT * FROM novels WHERE id=?').get(String(id || ''));
  if (!row) throw Error('NOVEL_NOT_FOUND');
  const chapters = db.prepare('SELECT idx,title,chars FROM novel_chapters WHERE novel_id=? ORDER BY idx').all(row.id);
  const online = onlineDetails(root, row.id);
  const localCover = coverDataUrl(root, row.id, row.cover);
  const versions = editionsFor(db, root, row.id);
  const edition = versions.find(item => item.id === row.id);
  const localInfo = { title: edition?.title || row.title, isbn: edition?.isbn, alternate: edition?.originalTitle,
    author: row.author, summary: row.intro, volume: editions.label(edition?.title || row.title).volume };
  return {
    book: {
      id: row.id,
      title: row.title,
      author: row.author || edition?.author || '',
      intro: row.intro,
      localInfo,
      languages: row.languages,
      variant: editions.variantOf(edition || row),
      format: formatOf(row),
      ...(row.remote_id ? { remoteId: row.remote_id } : {}),
      chars: row.word_count,
      chapterCount: row.chapter_count,
      localPath: row.source === 'hosted-preview' ? '' : row.local_path,
      source: row.source,
      cover: versionCover(db, root, row, bookCover(root, row, online.online, online.onlineLookup), versions),
      hasLocalCover: Boolean(localCover),
      classification: classification.forBooks(db, root, [row]).get(row.id),
      categoryLabels: classification.labels,
      catalog: classification.facts({ anilist: readOnlineInfo(root, row.id, 'anilist'), bangumi: online.online }),
      ...online,
      addedAt: row.added_at
    },
    chapters: chapters.map(chapter => ({ idx: chapter.idx, title: chapter.title, chars: chapter.chars })),
    canPair: editions.pairable(edition),
    editions: versions.map(editionSummary),
    progress: progressOf(db, row.id),
    seconds: readingSeconds(db, row.id)
  };
}

function readingSeconds(db, id) {
  return db.prepare('SELECT COALESCE(SUM(seconds), 0) seconds FROM novel_events WHERE novel_id=?').get(id).seconds;
}

function preview(db, root, id) {
  const row = db.prepare(`SELECT id, cover FROM novels WHERE id=? AND status='active'`).get(id);
  if (!row || !/^novel-[a-f0-9]{16}$/.test(row.id)) throw Error('NOVEL_NOT_FOUND');
  const seconds = readingSeconds(db, id);
  const folder = assetRoot(root, row.id);
  const cover = row.cover && row.cover === path.basename(row.cover) ? row.cover : '';
  let duplicate = '';
  let images = [];
  if (cover) {
    try { duplicate = 'img-' + sha1(fs.readFileSync(path.join(folder, cover))).slice(0, 12); } catch { /* Missing cover. */ }
  }
  try {
    images = fs.readdirSync(folder, { withFileTypes: true })
      .filter(entry => entry.isFile() && /^img-[a-f0-9]{12}\.(?:jpe?g|png|webp|gif)$/.test(entry.name))
      .map(entry => entry.name)
      .filter(name => path.parse(name).name !== duplicate)
      .sort();
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return { seconds, images };
}

function chapter(db, root, id, index) {
  const row = db.prepare('SELECT title FROM novel_chapters WHERE novel_id=? AND idx=?').get(String(id || ''), Number(index) || 0);
  if (!row) throw Error('NOVEL_CHAPTER_NOT_FOUND');
  const file = path.join(cacheRoot(root, id), String(Number(index) || 0) + '.json');
  let payload;
  try { payload = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw Error('NOVEL_CACHE_MISSING'); }
  db.prepare('UPDATE novels SET last_opened_at=? WHERE id=?').run(now(), id);
  return { idx: Number(index) || 0, title: payload.title || row.title, paragraphs: payload.paragraphs || [], images: payload.images || [], ruby: payload.ruby };
}

async function findInBook(db, root, id, request = {}) {
  const query = String(request.query || '').trim().slice(0, 160);
  if (!query || !/^novel-[a-f0-9]{16}$/.test(id)) return { rows: [], more: false };
  const chapters = db.prepare('SELECT idx,title FROM novel_chapters WHERE novel_id=? ORDER BY idx').all(id);
  const pattern = new RegExp(RegExp.escape(query), 'giu');
  const rows = [];
  for (const { idx, title } of chapters) {
    const file = path.join(cacheRoot(root, id), String(idx) + '.json');
    let data;
    try { data = JSON.parse(await fs.promises.readFile(file, 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    const paragraphs = Array.isArray(data.paragraphs) ? data.paragraphs : [];
    for (const [paragraph, text] of paragraphs.entries()) {
      if (typeof text !== 'string') continue;
      for (const match of text.matchAll(pattern)) {
        const start = match.index, end = start + match[0].length;
        rows.push({ chapterIdx: idx, chapterTitle: data.title || title, paragraph, start, end,
          before: (start > 40 ? '…' : '') + text.slice(Math.max(0, start - 40), start),
          match: match[0], after: text.slice(end, end + 55) + (end + 55 < text.length ? '…' : '') });
        if (rows.length === 120) return { rows, more: true };
      }
    }
  }
  return { rows, more: false };
}

/* 单张插图：读文件回 base64，前端按需取 */
async function image(root, id, name) {
  if (!/^novel-[a-f0-9]{16}$/.test(id) || !/^img-[a-f0-9]{12}\.(?:jpe?g|png|webp|gif)$/.test(name)) throw Error('NOVEL_IMAGE_NOT_FOUND');
  const file = path.join(assetRoot(root, id), name);
  try {
    const stat = await fs.promises.lstat(file);
    if (!stat.isFile() || stat.size > 12 * 1024 * 1024) throw Error('NOVEL_IMAGE_NOT_FOUND');
    const data = await fs.promises.readFile(file, 'base64');
    return { name, mime: IMAGE_MIME[path.extname(name)], data };
  } catch { throw Error('NOVEL_IMAGE_NOT_FOUND'); }
}


function savePdfCover(db, root, id, data) {
  if (!/^novel-[a-f\d]{16}$/.test(id)) throw Error('NOVEL_NOT_FOUND');
  const row = db.prepare("SELECT id, cover, local_path, original FROM novels WHERE id=? AND status='active'").get(id);
  if (!row || (pictures.localFormat(row) !== 'comic' && path.extname(row.local_path || '').toLowerCase() !== '.pdf')) throw Error('NOVEL_NOT_FOUND');
  if (row.cover) return { cover: coverDataUrl(root, id, row.cover) };
  if (typeof data !== 'string' || data.length > Math.ceil(COVER_MAX / 3) * 4 || !/^[a-z\d+/]+={0,2}$/i.test(data)) {
    throw Error('NOVEL_ONLINE_COVER');
  }
  const bytes = Buffer.from(data, 'base64');
  if (imageExt(bytes) !== '.jpg' || bytes.length > COVER_MAX) throw Error('NOVEL_ONLINE_COVER');
  const cover = cacheOnlineCover(root, id, bytes);
  db.prepare("UPDATE novels SET cover=? WHERE id=? AND COALESCE(cover,'')=''").run(cover, id);
  return { cover: coverDataUrl(root, id, cover) };
}

function sourceFile(db, root, id, pdfOnly = false) {
  const row = db.prepare("SELECT id,local_path,original FROM novels WHERE id=? AND status='active'").get(id);
  return sourceFileForRow(root, row, pdfOnly);
}

function sourceFileForRow(root, row, pdfOnly = false) {
  const id = row?.id;
  const file = row?.local_path || '';
  const kind = row && (pictures.localFormat(row) || kindOf(path.extname(file).toLowerCase()));
  if (!pdfOnly && kind === 'comic' && path.isAbsolute(file) && fs.existsSync(file)) return file;
  if (!kind || (pdfOnly && kind !== 'pdf')) throw Error('NOVEL_NOT_FOUND');
  if (existingFile(file)) return file;
  if (kind === 'pdf' && /^novel-[a-f0-9]{16}$/.test(id)) {
    const legacy = path.join(assetRoot(root, id), 'document.pdf');
    if (existingFile(legacy)) return legacy;
  }
  throw Error('NOVEL_LOCAL_FILE_MISSING');
}

async function pdfRange(db, root, id, { begin, end }) {
  const file = sourceFile(db, root, id, true);
  const handle = await fs.promises.open(file, 'r');
  try {
    const { size } = await handle.stat();
    if (begin === undefined && end === undefined) return { size };
    if (!Number.isSafeInteger(begin) || !Number.isSafeInteger(end) || begin < 0 ||
        end <= begin || end > size || end - begin > PDF_RANGE) throw Error('NOVEL_INVALID_RANGE');
    const bytes = Buffer.alloc(end - begin);
    const { bytesRead } = await handle.read(bytes, 0, bytes.length, begin);
    if (bytesRead !== bytes.length) throw Error('NOVEL_NOT_FOUND');
    return { data: bytes.toString('base64') };
  } finally {
    await handle.close();
  }
}

function remove(db, root, id) {
  const row = db.prepare('SELECT id FROM novels WHERE id=?').get(String(id || ''));
  if (!row) throw Error('NOVEL_NOT_FOUND');
  db.prepare('DELETE FROM novel_chapters WHERE novel_id=?').run(row.id);
  db.prepare('DELETE FROM novel_progress WHERE novel_id=?').run(row.id);
  db.prepare('DELETE FROM novel_bookmarks WHERE novel_id=?').run(row.id);
  db.prepare('DELETE FROM novel_excerpts WHERE novel_id=?').run(row.id);
  classification.remove(db, row.id);
  languageGroups.detach(db, row.id);
  db.prepare('DELETE FROM novels WHERE id=?').run(row.id);
  for (const folder of [cacheRoot(root, row.id), assetRoot(root, row.id)]) {
    try { fs.rmSync(folder, { recursive: true, force: true }); } catch { /* 文件被占用时留到下次 */ }
  }
  return { removed: true };
}

function getProgress(db, id) {
  const row = db.prepare('SELECT chapter_count FROM novels WHERE id=?').get(String(id || ''));
  if (!row) throw Error('NOVEL_NOT_FOUND');
  const progress = progressOf(db, id);
  if (!progress) return { chapterIdx: 0, charOffset: 0, page: 0, percent: 0, updatedAt: null };
  return progress;
}

function saveProgress(db, id, patch = {}) {
  const row = db.prepare('SELECT chapter_count FROM novels WHERE id=?').get(String(id || ''));
  if (!row) throw Error('NOVEL_NOT_FOUND');
  const chapterIdx = Math.max(0, Math.min(row.chapter_count - 1, Number(patch.chapterIdx) || 0));
  const charOffset = Math.max(0, Number(patch.charOffset) || 0);
  const page = Math.max(0, Number(patch.page) || 0);
  const percent = Number.isFinite(patch.percent) ? Math.max(0, Math.min(1, patch.percent)) : row.chapter_count ? chapterIdx / row.chapter_count : 0;
  const at = now();
  db.prepare(`INSERT INTO novel_progress (novel_id,chapter_idx,char_offset,page,percent,updated_at) VALUES (?,?,?,?,?,?)
    ON CONFLICT(novel_id) DO UPDATE SET chapter_idx=excluded.chapter_idx,char_offset=excluded.char_offset,page=excluded.page,percent=excluded.percent,updated_at=excluded.updated_at`)
    .run(id, chapterIdx, charOffset, page, percent, at);
  db.prepare('UPDATE novels SET last_opened_at=? WHERE id=?').run(at, id);
  return { chapterIdx, charOffset, page, percent, updatedAt: at };
}

/* ---------------- 书签 ---------------- */

function bookmarks(db, id) {
  const rows = db.prepare('SELECT * FROM novel_bookmarks WHERE novel_id=? ORDER BY chapter_idx, char_offset, created_at').all(String(id || ''));
  const titles = new Map(db.prepare('SELECT idx,title FROM novel_chapters WHERE novel_id=?').all(String(id || '')).map(row => [row.idx, row.title]));
  return rows.map(row => ({
    id: row.id,
    chapterIdx: row.chapter_idx,
    chapterTitle: titles.get(row.chapter_idx) || '',
    charOffset: row.char_offset,
    note: row.note,
    color: row.color,
    createdAt: row.created_at
  }));
}

function addBookmark(db, id, request = {}) {
  const novel = db.prepare('SELECT id FROM novels WHERE id=?').get(String(id || ''));
  if (!novel) throw Error('NOVEL_NOT_FOUND');
  const chapterIdx = Math.max(0, Number(request.chapterIdx) || 0);
  const charOffset = Math.max(0, Number(request.charOffset) || 0);
  const note = String(request.note || '').slice(0, 200);
  const color = ['red', 'gold', 'blue', ''].includes(String(request.color || '')) ? String(request.color || '') : '';
  /* 同一位置只留一条，避免连点堆一列 */
  const existing = db.prepare('SELECT id FROM novel_bookmarks WHERE novel_id=? AND chapter_idx=? AND char_offset=?').get(id, chapterIdx, charOffset);
  if (existing) return { id: existing.id, existing: true };
  const info = db.prepare('INSERT INTO novel_bookmarks (novel_id,chapter_idx,char_offset,note,color,created_at) VALUES (?,?,?,?,?,?)')
    .run(id, chapterIdx, charOffset, note, color, now());
  return { id: Number(info.lastInsertRowid), existing: false };
}

function removeBookmark(db, id, bookmarkId) {
  const info = db.prepare('DELETE FROM novel_bookmarks WHERE novel_id=? AND id=?').run(String(id || ''), Number(bookmarkId) || 0);
  if (!info.changes) throw Error('NOVEL_BOOKMARK_NOT_FOUND');
  return { removed: true };
}

/* ---------------- 阅读事件（统计用） ---------------- */

function recordEvent(db, id, request = {}) {
  const novel = db.prepare('SELECT id FROM novels WHERE id=?').get(String(id || ''));
  if (!novel) throw Error('NOVEL_NOT_FOUND');
  const seconds = Math.max(0, Math.min(6 * 3600, Math.round(Number(request.seconds) || 0)));
  const characters = Math.max(0, Math.min(500000, Math.round(Number(request.characters) || 0)));
  if (!seconds && !characters) return { recorded: false };
  db.prepare('INSERT INTO novel_events (novel_id,seconds,characters,occurred_at) VALUES (?,?,?,?)').run(id, seconds, characters, now());
  return { recorded: true };
}


/* ---------------- 摘录 ---------------- */

function excerpts(db, id) {
  const rows = db.prepare('SELECT * FROM novel_excerpts WHERE novel_id=? ORDER BY created_at DESC').all(String(id || ''));
  const titles = new Map(db.prepare('SELECT idx,title FROM novel_chapters WHERE novel_id=?').all(String(id || '')).map(row => [row.idx, row.title]));
  return rows.map(row => {
    let meta = {};
    try { meta = JSON.parse(row.anki_note_id || '{}'); } catch { /* 老数据 */ }
    return {
      id: row.id,
      chapterIdx: row.chapter_idx,
      chapterTitle: titles.get(row.chapter_idx) || row.chapter_title || '',
      text: row.text,
      translation: row.translation,
      word: meta.word || '',
      paragraph: Number(meta.paragraph) || 0,
      start: Number(meta.start) || 0,
      end: Number(meta.end) || 0,
      createdAt: row.created_at
    };
  });
}

function addExcerpt(db, id, request = {}) {
  const novel = db.prepare('SELECT id,title,local_path,original FROM novels WHERE id=?').get(String(id || ''));
  if (!novel) throw Error('NOVEL_NOT_FOUND');
  const text = String(request.text || '').slice(0, 2000).trim();
  if (!text) throw Error('NOVEL_EXCERPT_EMPTY');
  const chapterIdx = Math.max(0, Number(request.chapterIdx) || 0);
  const page = Number(request.page);
  const pageLabel = pictures.localFormat(novel) === 'comic' ? 'p. ' : /\.pdf$/i.test(novel.local_path) ? 'PDF · ' : '';
  const chapterTitle = pageLabel && Number.isSafeInteger(page) && page >= 1 ? pageLabel + page :
    db.prepare('SELECT title FROM novel_chapters WHERE novel_id=? AND idx=?').get(id, chapterIdx)?.title || '';
  const translation = String(request.translation || '').slice(0, 2000);
  db.exec('BEGIN IMMEDIATE');
  try {
    const { id: sentenceId } = require('../saved-sentences.cjs').save(db, { bookId: novel.id, bookTitle: novel.title, text, translation, source: 'manual' });
    const payload = JSON.stringify({
      word: String(request.word || '').slice(0, 40),
      paragraph: Math.max(0, Number(request.paragraph) || 0),
      start: Number(request.start) || 0,
      end: Number(request.end) || 0,
      sentenceId
    });
    const info = db.prepare('INSERT INTO novel_excerpts (novel_id,chapter_idx,text,chapter_title,translation,anki_note_id,created_at) VALUES (?,?,?,?,?,?,?)')
      .run(id, chapterIdx, text, chapterTitle, translation, payload, now());
    db.exec('COMMIT');
    return { id: Number(info.lastInsertRowid), sentenceId, text, translation, chapterTitle };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/* 补译文：写回摘录，并同步到「学习 › 句子」那条 */
function translateExcerpt(db, id, request = {}) {
  const excerptId = Number(request.excerptId) || 0;
  const translation = String(request.translation || '').slice(0, 2000).trim();
  if (!translation) throw Error('NOVEL_TRANSLATION_EMPTY');
  const row = db.prepare('SELECT anki_note_id FROM novel_excerpts WHERE novel_id=? AND id=?').get(String(id || ''), excerptId);
  if (!row) throw Error('NOVEL_EXCERPT_NOT_FOUND');
  db.prepare('UPDATE novel_excerpts SET translation=? WHERE id=?').run(translation, excerptId);
  try {
    const sentenceId = JSON.parse(row.anki_note_id || '{}').sentenceId;
    if (sentenceId) {
      db.prepare("UPDATE saved_sentences SET translation=? WHERE id=? AND (translation IS NULL OR translation='')").run(translation, sentenceId);
    }
  } catch { /* 句子那边没有就算了 */ }
  return { id: excerptId, translation };
}

function removeExcerpt(db, id, excerptId) {
  const row = db.prepare('SELECT anki_note_id FROM novel_excerpts WHERE novel_id=? AND id=?').get(String(id || ''), Number(excerptId) || 0);
  const info = db.prepare('DELETE FROM novel_excerpts WHERE novel_id=? AND id=?').run(String(id || ''), Number(excerptId) || 0);
  if (!info.changes) throw Error('NOVEL_EXCERPT_NOT_FOUND');
  /* 句子面板里的那条一起删掉，两边保持一致 */
  try {
    const sentenceId = JSON.parse(row?.anki_note_id || '{}').sentenceId;
    if (sentenceId && !db.prepare(`SELECT 1 FROM novel_excerpts WHERE novel_id=? AND json_valid(anki_note_id)
      AND json_extract(anki_note_id,'$.sentenceId')=? LIMIT 1`).get(id, sentenceId)) {
      require('../saved-sentences.cjs').remove(db, { id: sentenceId });
    }
  } catch { /* 已经不在也不报错 */ }
  return { removed: true };
}
module.exports = {
  editionRecords, editionsFor, editionGroups, searchEditionRecords, historyCover, pairingCandidates, setEditionPair, linkLanguages, editionLookupTitles,
  importFiles, addRemote, addWish, wishFind, syncRemote, remoteBook, shelf, detail, preview, chapter, progressExcerpt, findInBook, remove, getProgress, saveProgress, readOnlineInfo, setOnlineInfo, onlineDetails, lookupState,
  bookmarks, addBookmark, removeBookmark, recordEvent, excerpts, addExcerpt, translateExcerpt, removeExcerpt,
  coverDataUrl, bookCover, cacheOnlineCover, canFetchCover, imageExt, image, existingFile, sourceFile, sourceFileForRow, pdfRange, savePdfCover, kindOf, limitOf, MAX_FILE
};
