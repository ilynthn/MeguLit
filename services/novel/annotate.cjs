// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 文库的注音与点读：复用阅读层那套 Sudachi + JMdict 管线。
   - 注音：exampleSpans() 决定"哪个词、哪个读音"，假名不成 ruby、专有名词不猜、送假名留在 ruby 外
   - 点读：按段落分词后找到光标所在的词，再走 lookup_exact
   结果按章节缓存到 data/novel-cache/<id>/<idx>.ruby.json，正文一变（hash）就重算。 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { exampleSpans } = require('../../core/example-ruby.cjs');

const VERSION = 2;
const CHUNK = 3000;           // tokenize 的上限是 4000，留余量
const PARALLEL = 8;           // 同时在分词的段落数
const SURROGATE = /[\uD800-\uDFFF]/;
let recentEpub;

const cacheFile = (root, id, idx) => path.join(root, 'data', 'novel-cache', id, String(idx) + '.ruby.json');
const chapterFile = (root, id, idx) => path.join(root, 'data', 'novel-cache', id, String(idx) + '.json');

function readChapter(root, id, idx) {
  try {
    return JSON.parse(fs.readFileSync(chapterFile(root, id, idx), 'utf8'));
  } catch {
    throw Error('NOVEL_CACHE_MISSING');
  }
}

/* 超长段落按句读切块，保证每次 tokenize 不超过 CHUNK */
function cut(text) {
  if (text.length <= CHUNK) return [text];
  const out = [];
  let rest = text;
  while (rest.length > CHUNK) {
    const at = Math.max(rest.lastIndexOf('。', CHUNK), rest.lastIndexOf('」', CHUNK), rest.lastIndexOf('、', CHUNK));
    const end = at >= CHUNK * 0.5 ? at + 1 : CHUNK;
    out.push(rest.slice(0, end));
    rest = rest.slice(end);
  }
  if (rest) out.push(rest);
  return out;
}

async function tokensOf(learning, text, options) {
  const raw = await learning.tokenize(text, options);
  return typeof learning.readings?.resolve === 'function' ? learning.readings.resolve(raw) : raw;
}

async function annotateParagraph(learning, text) {
  const spans = [];
  const words = [];
  let offset = 0;
  let failed = false;
  for (const piece of cut(text)) {
    try {
      const tokens = await tokensOf(learning, piece, { batch: true });
      for (const token of tokens || []) {
        if (Number.isInteger(token.start) && Number.isInteger(token.end) && token.end > token.start &&
            /[\p{L}\p{N}]/u.test(token.surface || '')) {
          words.push([token.start + offset, token.end + offset]);
        }
      }
      if (!SURROGATE.test(piece)) {
        for (const span of exampleSpans(piece, tokens, [])) spans.push([span.start + offset, span.end + offset, span.reading]);
      }
    } catch { failed = true; }
    offset += [...piece].length;
  }
  return { spans, words, failed };
}

const inlineReading = /([\p{Script=Han}々〆]+)(?:（([\p{Script=Hiragana}\p{Script=Katakana}ー]+)）|\(([\p{Script=Hiragana}\p{Script=Katakana}ー]+)\))/gu;

function literalRuby(text) {
  const runs = [...text.matchAll(inlineReading)];
  return runs.flatMap((run, index) => {
    const previous = runs[index - 1], next = runs[index + 1];
    // Adjacent kanji-and-reading pairs identify inline ruby without swallowing
    // an ordinary single parenthetical aside.
    const adjacentBefore = previous && previous.index + previous[0].length === run.index;
    if (!adjacentBefore && run.index + run[0].length !== next?.index) return [];
    const from = [...text.slice(0, run.index)].length;
    return [[from, from + [...run[1]].length, run[2] || run[3], from + [...run[0]].length]];
  });
}

async function recoverEpubRuby(db, id, idx, paragraphs) {
  if (!db || !paragraphs.some(line => /（[^）]*[\p{Script=Hiragana}\p{Script=Katakana}][^）]*）/u.test(line))) return [];
  const file = db.prepare('SELECT local_path FROM novels WHERE id=?').get(id)?.local_path;
  if (!/\.(epub|zip)$/i.test(file || '')) return [];
  try {
    const stat = await fs.promises.stat(file);
    const key = JSON.stringify([file, stat.size, stat.mtimeMs]);
    if (recentEpub?.key !== key) {
      const promise = require('./parse-epub.cjs').readEpub(file, { textOnly: true });
      recentEpub = { key, promise };
    }
    const { chapters } = await recentEpub.promise;
    const chapter = chapters[idx];
    if (chapter?.paragraphs.length !== paragraphs.length) return [];
    // Existing positions are safe only when the original paragraph matches the imported text exactly.
    return chapter.ruby.map((spans, index) => chapter.paragraphs[index] === paragraphs[index] ? spans : []);
  } catch {
    return [];
  }
}

function applyInlineRuby(text, spans = []) {
  if (!text.includes('（') && !text.includes('(')) return spans;
  const fallback = literalRuby(text).filter(([from, , , through]) =>
    !spans.some(([start, end, , after = end]) => from < after && through > start));
  return fallback.length ? spans.concat(fallback).sort((a, b) => a[0] - b[0]) : spans;
}

function chapterHash(paragraphs) {
  return crypto.createHash('sha1').update(paragraphs.join('\u0000')).digest('hex');
}

function readCachedRuby(root, id, index, hash) {
  try {
    const cached = JSON.parse(fs.readFileSync(cacheFile(root, id, index), 'utf8'));
    if (cached.version === VERSION && cached.hash === hash && Array.isArray(cached.paragraphs) &&
        Array.isArray(cached.words) && cached.words.some(words => words.length)) return cached;
  } catch { /* A missing or stale cache is generated on demand. */ }
  return null;
}

async function withSourceRuby(db, id, data, annotationRoot) {
  const ruby = await sourceRuby(db, id, data.idx, data, data.paragraphs);
  const chapter = Array.isArray(data.ruby) || ruby.some(spans => spans.length) ? { ...data, ruby } : data;
  if (!annotationRoot || !data.paragraphs.some(Boolean)) return chapter;
  const cached = readCachedRuby(annotationRoot, id, data.idx, chapterHash(data.paragraphs));
  return cached ? { ...chapter, annotations: { paragraphs: cached.paragraphs, words: cached.words } } : chapter;
}

async function sourceRuby(db, id, idx, data, paragraphs) {
  const embedded = Array.isArray(data.ruby) ? data.ruby : await recoverEpubRuby(db, id, idx, paragraphs);
  return paragraphs.map((text, index) => applyInlineRuby(text, embedded[index]));
}

async function lookupParagraph(root, db, request) {
  const id = String(request.id || '');
  const index = Number(request.index) || 0;
  const paragraph = Number(request.paragraph) || 0;
  const data = readChapter(root, id, index);
  const source = String(data.paragraphs?.[paragraph] || '');
  if (!source) throw Error('NOVEL_PARAGRAPH_NOT_FOUND');
  const start = Math.max(0, Number(request.offset) || 0);
  const embedded = Array.isArray(data.ruby) ? data.ruby : await recoverEpubRuby(db, id, index, data.paragraphs);
  const spans = applyInlineRuby(source, embedded[paragraph]);
  const omitted = spans.filter(([, end, , through]) => through > end);
  if (!omitted.length) return { text: source, start, end: request.end };

  const chars = [...source], remaining = [];
  let cursor = 0;
  for (const [, end, , through] of omitted) {
    remaining.push(chars.slice(cursor, end).join(''));
    cursor = through;
  }
  remaining.push(chars.slice(cursor).join(''));
  const position = raw => raw - omitted.reduce((removed, [, end, , through]) =>
    removed + Math.max(0, Math.min(raw, through) - end), 0);
  return { text: remaining.join(''), start: position(start),
    end: Number.isInteger(request.end) ? position(request.end) : undefined };
}

async function annotateBatch(learning, selected) {
  const result = [];
  const words = [];
  let failed = false;
  /* 2026-12-08 (perf, docs/perf-baseline.md): eight paragraphs in flight, so the tokenizer never waits on this side and its
     helper processes (core/learning-native.cjs) share the chapter; each paragraph's result keeps its place */
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(PARALLEL, selected.length) }, async () => {
    while (next < selected.length) {
      const at = next++;
      const annotated = await annotateParagraph(learning, selected[at]);
      result[at] = annotated.spans;
      words[at] = annotated.words;
      failed ||= annotated.failed;
    }
  }));
  return { result, words, failed };
}

// Comic text comes from the current OCR geometry, not a cached prose chapter.
async function comic(runtime, lines) {
  if (!Array.isArray(lines) || lines.length > 64 || lines.some(line => typeof line !== 'string' || line.length > 4000))
    throw Error('NOVEL_COMIC_TEXT_INVALID');
  const learning = runtime?.learning?.();
  if (!learning?.installed?.()) return { available: false, reason: 'TOKENIZER_MISSING' };
  const { result } = await annotateBatch(learning, lines);
  return { available: true, paragraphs: result };
}

async function chapter(root, runtime, id, index, db, range) {
  const idx = Number(index) || 0;
  const data = readChapter(root, id, idx);
  const paragraphs = Array.isArray(data.paragraphs) ? data.paragraphs : [];
  const embedded = await sourceRuby(db, id, idx, data, paragraphs);
  const from = Number.isInteger(range?.from) ? Math.max(0, Math.min(paragraphs.length, range.from)) : 0;
  const to = Number.isInteger(range?.to) ? Math.max(from, Math.min(paragraphs.length, range.to)) : paragraphs.length;
  const selected = paragraphs.slice(from, to);
  const withSource = generated => selected.map((_, index) => {
    const spans = embedded[from + index] || [];
    const other = generated[index] || [];
    return spans.length ? spans.concat(other.filter(([start, end]) =>
      !spans.some(([from, baseEnd, , through = baseEnd]) => start < through && end > from))).sort((a, b) => a[0] - b[0]) : other;
  });
  const learning = runtime?.learning?.();
  if (!learning || typeof learning.tokenize !== 'function' || !learning.installed?.()) {
    if (embedded.slice(from, to).some(spans => spans.length)) return { available: true, paragraphs: withSource([]), words: [] };
    return { available: false, reason: 'TOKENIZER_MISSING' };
  }
  const hash = chapterHash(paragraphs);
  const cached = readCachedRuby(root, id, idx, hash);
  if (cached) return { available: true, hash, cached: true,
    paragraphs: withSource(cached.paragraphs.slice(from, to)), words: cached.words.slice(from, to) };
  const { result, words, failed } = await annotateBatch(learning, selected);
  if (!failed && from === 0 && to === paragraphs.length) {
    try {
      const file = cacheFile(root, id, idx);
      fs.writeFileSync(file + '.tmp', JSON.stringify({ version: VERSION, hash, paragraphs: result, words }));
      fs.renameSync(file + '.tmp', file);
    } catch { /* 缓存写失败只影响下次速度 */ }
  }
  return { available: true, hash, cached: false, paragraphs: withSource(result), words };
}

async function resolve(learning, text, offset, requestedEnd) {
  const chars = [...text];
  const at = Math.max(0, Math.min(chars.length - 1, offset));
  const exact = Number.isInteger(requestedEnd) && requestedEnd > at && requestedEnd <= chars.length && requestedEnd - at <= 100;
  const tokens = await tokensOf(learning, text).catch(() => []);
  const hit = (tokens || []).find(token => exact ? token.start === at && token.end === requestedEnd
    : at >= token.start && at < token.end) || null;
  let start = exact ? at : hit ? hit.start : at;
  let end = exact ? requestedEnd : hit ? hit.end : Math.min(chars.length, at + 1);
  if (!(end > start)) { start = Math.max(0, Math.min(chars.length - 1, at)); end = Math.min(chars.length, start + 1); }
  if (!(end > start)) return null;
  let result = null;
  try { result = await learning.request('lookup_exact', { text, start, end }, 'zh'); } catch { /* 选区无效按没查到处理 */ }
  const entries = (result?.entries || []).slice(0, 6);
  const surface = chars.slice(start, end).join('');
  const best = entries.find(entry => (entry.spellings || []).includes(surface)) || entries[0] || null;
  return { hit, start, end, surface, entries, raw: best };
}

async function lookup(root, db, runtime, request) {
  const origin = db && require('../learning-books.cjs').source(db, String(request.id || ''));
  if (db && !origin.bookId) throw Error('NOVEL_NOT_FOUND');
  const { text, start, end } = await lookupParagraph(root, db, request);
  const learning = runtime?.learning?.();
  if (!learning?.installed?.()) throw Error('TOKENIZER_MISSING');
  const found = await resolve(learning, text, start, end);
  if (!found) return { word: '', reading: '', start: 0, end: 0, entries: [], saved: null };
  const entries = found.entries.map(entry => ({
    spelling: entry.spellings?.[0] || entry.readings?.[0] || found.surface,
    reading: (entry.readings || []).join(' · '),
    definition: (Array.isArray(entry.definition_groups) && entry.definition_groups.length
      ? entry.definition_groups.map(group => group.text)
      : (entry.definitions || [])).map(String).join('\n')
  })).filter(entry => entry.definition);
  let saved = null;
  if (db && found.raw?.id) {
    try {
      const row = db.prepare('SELECT status FROM vocabulary WHERE id=?').get(found.raw.id);
      if (row) saved = row.status;
    } catch { /* 没有生词本表就当没收录 */ }
  }
  if (origin?.bookId && entries.length) {
    const operationId = typeof request.operationId === 'string' && request.operationId.length < 100 ? request.operationId : undefined;
    require('../unknown-words.cjs').recordLookupInStore(db, root, { ...origin, surface: found.surface, sentence: text, operationId });
  }
  return { word: found.surface, reading: found.hit?.reading || '', start: found.start, end: found.end, entries, saved, text: text.slice(0, 1000) };
}

/* 收进生词本：复用 reading_save_word 那条路径（learning-insights.saveWord），例句取当前段落 */
async function save(root, db, runtime, request) {
  const id = String(request.id || '');
  const book = db.prepare("SELECT id,title,local_path,original FROM novels WHERE id=? AND status='active'").get(id);
  if (!book) throw Error('NOVEL_NOT_FOUND');
  let target;
  if (/\.pdf$/i.test(book.local_path) || require('./picture-pages.cjs').localFormat(book) === 'comic') {
    const text = [...String(request.sentence || '')].slice(0, 1200).join('');
    const query = String(request.word || '').slice(0, 40).trim();
    const index = !query ? -1 : Number.isInteger(request.offset) && request.offset >= 0 && text.startsWith(query, request.offset)
      ? request.offset : text.indexOf(query);
    if (index < 0) throw Error('WORD_NOT_FOUND');
    const start = [...text.slice(0, index)].length;
    target = { text, start, end: start + [...query].length };
  } else target = await lookupParagraph(root, db, request);
  const { text, start, end } = target;
  const learning = runtime?.learning?.();
  if (!learning?.installed?.()) throw Error('TOKENIZER_MISSING');
  const found = await resolve(learning, text, start, end);
  if (!found?.raw?.id) throw Error('WORD_NOT_FOUND');
  const insights = require('../learning-insights.cjs');
  const chars = [...text], left = Math.max(0, found.start - 90), right = Math.min(chars.length, found.end + 130);
  const saved = insights.saveWord(db, found.raw, {
    text: chars.slice(left, right).join(''),
    start: found.start - left,
    end: found.end - left,
    translation: !left && right === chars.length ? String(request.translation || '').slice(0, 1000) : '',
    bookId: id,
    bookTitle: book.title
  });
  runtime.emit?.('reader-event', { type: 'word-status-changed' });
  return { ...saved, word: found.surface };
}

module.exports = { chapter, comic, lookup, save, withSourceRuby };
