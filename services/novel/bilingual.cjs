// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { isMainThread, parentPort, Worker, workerData } = require('node:worker_threads');
const { languageOf } = require('./editions.cjs');

const { key: titleKey } = require('./webnovel/match.cjs');
const { kanjiNumber, features: languageFeatures } = require('./webnovel/align.cjs');
const version = 6;
const han = /\p{Script=Han}/u;
const { standard } = require('./forms.cjs');

function features(value) {
  const text = [...value.normalize('NFKC').toLowerCase()].map(char => standard.get(char) || char).join('')
    .replace(/时计/g, '时钟').replace(/罗针盘/g, '罗盘');
  const set = new Set();
  for (const run of text.match(/\p{Script=Han}+|[a-z0-9]{2,}/gu) || []) {
    if (han.test(run)) {
      const chars = [...run];
      chars.forEach((char, index) => {
        set.add(char);
        if (index) set.add(chars[index - 1] + char);
      });
    } else set.add(run);
  }
  return set;
}

const editorialHeading = /^\s*(?:(?:[【［（(「]\s*)?(?:(?:追加的|附加的)?[译譯]者(?:的)?[话話]|译者序|譯者序|译后记|譯後記|译者注|譯者註|译注|譯註|校对注|校對註|汉化组(?:注|的话|后记)|漢化組(?:註|的話|後記)|翻译组(?:注|的话)|翻譯組(?:註|的話))(?=\s|[:：】］）)」]|$)|(?:转载请(?:注明|保留)|轉載請(?:註明|保留)|仅供(?:学习|交流)|僅供(?:學習|交流)))/u;
const enclosedNote = /[（(【\[]\s*(?:译者注|譯者註|译注|譯註|汉化组注|漢化組註)\s*[:：][^）)】\]\n]*[）)】\]]/gu;
const brackets = new Map(['「」', '『』', '“”', '‘’', '«»', '（）', '()', '【】', '［］', '[]', '〈〉', '《》', '""'].map(pair => [...pair]));
const dialogueOpen = /^[「『“‘«"]/u;

function enclosedRanges(text) {
  const stack = [];
  const ranges = [];
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    const top = stack.at(-1);
    if (top?.close === char) {
      ranges.push([stack.pop().start, index + 1]);
    } else if (brackets.has(char)) {
      stack.push({ start: index, close: brackets.get(char) });
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  return ranges.reduce((outer, range) => {
    if (!outer.length || range[0] >= outer.at(-1)[1]) outer.push(range);
    return outer;
  }, []);
}

function outsideRanges(cuts, ranges) {
  let index = 0;
  return cuts.filter(cut => {
    while (ranges[index]?.[1] <= cut) index++;
    return !ranges[index] || cut <= ranges[index][0];
  });
}

function paragraphLayout(chapter, translated) {
  const paragraphs = chapter.paragraphs.flatMap((text, index) =>
    translated && editorialHeading.test(text) ? [] : [{ index, text: translated ? text.replace(enclosedNote, '') : text }]);
  const joined = paragraphs.map(({ text }) => text).join('\n');
  let offset = 0;
  const breaks = paragraphs.slice(0, -1).map(({ text }) => {
    offset += text.length + 1;
    return offset - 1;
  });
  const separate = new Set(outsideRanges(breaks, enclosedRanges(joined)));
  return { ...chapter, paragraphs, separate };
}

function wordSpace(left, right) {
  return /\p{Script=Latin}\p{M}*[,.!?;:]?$/u.test(left) && /^\p{Script=Latin}/u.test(right) ? ' ' : '';
}

function paragraphRuns(chapter, preserveBreaks) {
  const runs = [];
  let offset = 0;
  for (const { index, text } of chapter.paragraphs) {
    if (offset === 0 || preserveBreaks || chapter.separate.has(offset - 1)) {
      runs.push({ text, positions: [{ index, start: 0 }] });
    } else {
      const run = runs.at(-1);
      const separator = wordSpace(run.text, text);
      run.positions.push({ index, start: run.text.length + separator.length });
      run.text += separator + text;
    }
    offset += text.length + 1;
  }
  return runs;
}

function sentenceSpans(paragraph, segmenter) {
  const ranges = enclosedRanges(paragraph);
  const cuts = [...segmenter.segment(paragraph)].map(({ index }) => index);
  for (const [start, end] of ranges) {
    if (dialogueOpen.test(paragraph[start]) && !paragraph.slice(0, start).trim() &&
        /^\s*[^\s\p{P}]/u.test(paragraph.slice(end))) cuts.push(end);
  }
  const starts = outsideRanges([...new Set(cuts)].sort((a, b) => a - b), ranges);
  return starts.map((start, i) => {
    const segment = paragraph.slice(start, starts[i + 1]);
    const text = segment.trim();
    const index = start + segment.length - segment.trimStart().length;
    return { text, index };
  });
}

function units(chapter, locale, counterpart) {
  const segmenter = new Intl.Segmenter(locale, { granularity: 'sentence' });
  const translated = locale === 'zh';
  // Keep matching paragraph layouts addressable. Otherwise join enclosed continuations in both editions.
  const preserveBreaks = chapter.paragraphs.length === counterpart?.paragraphs.length;
  return paragraphRuns(chapter, preserveBreaks).flatMap(({ text, positions }) => {
    const spans = sentenceSpans(text, segmenter);
    return spans.flatMap(({ text, index }, i) => {
      if (!text || (translated && editorialHeading.test(text))) return [];
      const normalized = text.normalize('NFKC');
      const position = positions.findLast(position => position.start <= index);
      return [{
        chapter: chapter.idx, paragraph: position.index, start: index - position.start, text, tokens: features(text),
        length: Math.max(1, [...text].length),
        dialogue: /^[「『“‘«"]/u.test(text),
        emphatic: /[!?][」』”’»"\s]*$/u.test(normalized),
        paragraphStart: i === 0, paragraphEnd: i === spans.length - 1
      }];
    });
  });
}

function pairCost(source, target, ratio) {
  const length = Math.abs(Math.log((target.length + 5) / (source.length * ratio + 5)));
  const structure = Number(source.dialogue !== target.dialogue) * .42 +
    Number(source.emphatic !== target.emphatic) * .24 +
    (Number(source.paragraphStart !== target.paragraphStart) + Number(source.paragraphEnd !== target.paragraphEnd)) * .1;
  let overlap = 0;
  for (const token of source.tokens) {
    if (target.tokens.has(token)) overlap += token.length > 1 ? .25 : .075;
  }
  return length * 2.2 + Math.max(0, length - .75) * 2.7 + structure - Math.min(.8, overlap);
}

function alignGap(ja, zh, ratio, bounded, anchored) {
  const n = ja.length;
  const m = zh.length;
  if (!n || !m || (!bounded && (m / n < .58 || m / n > 1.65))) return [];
  if (bounded && Math.max(n, m) > 4 * Math.min(n, m) + 12) return [];
  const band = Math.min(96, Math.max(14, Math.abs(n - m) + 10));
  const starts = new Int32Array(n + 1);
  const trace = new Array(n + 1);
  let previous;
  for (let i = 0; i <= n; i++) {
    const center = Math.round(i * m / n);
    const first = Math.max(0, center - band);
    const last = Math.min(m, center + band);
    const costs = new Float32Array(last - first + 1).fill(Infinity);
    const steps = new Uint8Array(costs.length);
    const old = col => previous?.[col - starts[i - 1]] ?? Infinity;
    starts[i] = first;
    trace[i] = steps;
    for (let j = first; j <= last; j++) {
      const offset = j - first;
      if (i === 0 && j === 0) { costs[offset] = 0; continue; }
      let cost = Infinity;
      let step = 0;
      if (i > 0 && j > 0) {
        // Order is the primary signal in the gaps between vocabulary anchors.
        cost = old(j - 1) + pairCost(ja[i - 1], zh[j - 1], ratio) + Math.abs(j - center) * .025;
        step = 1;
      }
      if (i > 0 && old(j) + 1.8 < cost) {
        cost = old(j) + 1.8;
        step = 2;
      }
      if (j > first && costs[offset - 1] + 1.45 < cost) {
        cost = costs[offset - 1] + 1.45;
        step = 3;
      }
      if (i > 0 && j > 1 && m > n) {
        const before = zh[j - 2];
        const after = zh[j - 1];
        const source = ja[i - 1];
        if (before.chapter === after.chapter && before.paragraph === after.paragraph &&
            !after.dialogue && source.length >= 18 &&
            Math.max(before.length, after.length) < source.length * ratio * .82) {
          const merged = { ...before, length: before.length + after.length, tokens: new Set([...before.tokens, ...after.tokens]),
            emphatic: after.emphatic, paragraphEnd: after.paragraphEnd };
          const candidate = old(j - 2) + pairCost(source, merged, ratio) + .85 + Math.abs(j - center) * .025;
          if (candidate < cost) { cost = candidate; step = 4; }
        }
      }
      costs[offset] = cost;
      steps[offset] = step;
    }
    previous = costs;
  }
  if (!Number.isFinite(previous[m - starts[n]])) return [];
  const pairs = [];
  for (let i = n, j = m; i > 0 || j > 0;) {
    const step = trace[i][j - starts[i]];
    if (step === 1) { pairs.push([ja[--i], zh[--j]]); }
    else if (step === 2) i--;
    else if (step === 3) j--;
    else if (step === 4) {
      const before = zh[j - 2].text, after = zh[j - 1].text;
      const text = before + wordSpace(before, after) + after;
      pairs.push([ja[--i], { text, tokens: features(text) }]);
      j -= 2;
    } else break;
  }
  // A path through the grid is only a proposal. Unequal runs can have several
  // indistinguishable placements for a short reply; length alone cannot choose one.
  const ordered = pairs.reverse();
  const sameLayout = n === m && ordered.length === n;
  const speech = sameLayout && n > 1 && ja.some(unit => unit.dialogue) &&
    ja.every((unit, i) => unit.dialogue === zh[i].dialogue);
  return ordered.filter(([unit, other]) => {
    const shared = [...unit.tokens].filter(token => other.tokens.has(token));
    if (shared.some(token => token.length > 1) || shared.length >= 2) return true;
    if (!sameLayout) return false;
    if (unit.dialogue !== other.dialogue || pairCost(unit, other, ratio) > 1.6) return false;
    if (shared.length && (anchored || speech || unit.tokens.size === 1)) return true;
    // A nearby anchor cannot vouch for a whole unrelated sentence. Consult
    // the shared vocabulary before accepting a pair without common kanji.
    if (unit.tokens.size >= 4 || (!unit.dialogue && unit.length > 18)) {
      const tokens = new Set(languageFeatures(other.text, 'zh').tokens);
      return languageFeatures(unit.text, 'ja').tokens.some(token => tokens.has(token) && !token.startsWith('s'));
    }
    return (anchored || speech) && n <= 8;
  });
}

function chapterKey(chapter) {
  const title = titleKey(chapter.title);
  const ordinal = /^第([0-9〇零一二两三四五六七八九十百千]+)[章话回节]/u.exec(title);
  if (!ordinal) return title;
  return '#' + (/^\d+$/.test(ordinal[1]) ? Number(ordinal[1]) : kanjiNumber(ordinal[1]));
}

// Only unique, ordered headings pin a chapter. Between them use position only
// for equal-size runs with no contradictory chapter numbers.
function chapterPairs(ja, zh) {
  const unique = chapters => {
    const map = new Map();
    chapters.forEach((chapter, index) => {
      const key = chapterKey(chapter);
      if (key) map.set(key, map.has(key) ? null : index);
    });
    return map;
  };
  const left = unique(ja), right = unique(zh);
  const pairs = new Map();
  let from = 0, next = 0;
  for (let i = 0; i <= ja.length; i++) {
    const key = i < ja.length && chapterKey(ja[i]);
    const j = i === ja.length ? zh.length : right.get(key);
    if (i < ja.length && (left.get(key) !== i || j == null || j < next)) continue;
    if (i - from === j - next) {
      for (let k = from; k < i; k++) {
        const target = zh[next + k - from];
        const a = chapterKey(ja[k]), b = chapterKey(target);
        if (a !== b && (a.startsWith('#') || b.startsWith('#'))) continue;
        pairs.set(ja[k], target);
      }
    }
    if (i < ja.length) pairs.set(ja[i], zh[j]);
    from = i + 1;
    next = j + 1;
  }
  return pairs;
}

const address = unit => unit.paragraph + ':' + unit.start;

function alignBook(japanese, chinese) {
  const originals = japanese.map(chapter => paragraphLayout(chapter, false));
  const translations = chinese.filter(chapter => !editorialHeading.test(chapter.title || ''))
    .map(chapter => paragraphLayout(chapter, true));
  const pairs = chapterPairs(originals, translations);
  const chapters = {}, missing = {};
  for (const original of originals) {
    const target = pairs.get(original);
    const ja = units(original, 'ja', target);
    const zh = target ? units(target, 'zh', original) : [];
    const sameTitle = !!chapterKey(original) && target && chapterKey(original) === chapterKey(target);
    const sentences = ja.length && zh.length ? alignChapter(ja, zh, sameTitle) : {};
    if (Object.keys(sentences).length) chapters[original.idx] = sentences;
    missing[original.idx] = ja.map(address).filter(key => !sentences[key]);
  }
  return { chapters, missing };
}

function align(japanese, chinese) {
  return alignBook(japanese, chinese).chapters;
}

function alignChapter(ja, zh, sameTitle) {
  const byToken = new Map();
  for (const [index, entry] of zh.entries()) {
    for (const token of entry.tokens) {
      if (!byToken.has(token)) byToken.set(token, []);
      byToken.get(token).push(index);
    }
  }
  const frequent = Math.min(180, Math.max(10, Math.ceil(zh.length * .016)));
  const informative = token => (byToken.get(token)?.length || 0) <= frequent;
  const weight = token => (token.length > 1 ? 2.5 : 1) / (1 + Math.log1p(byToken.get(token)?.length || 0) * .24);
  const zhMass = zh.map(entry => [...entry.tokens].filter(informative).reduce((sum, token) => sum + weight(token), 0));
  const links = [];
  const reverse = new Map();
  for (const [index, entry] of ja.entries()) {
    const tokens = [...entry.tokens].filter(informative);
    const total = tokens.reduce((sum, token) => sum + weight(token), 0);
    const scores = new Map();
    for (const token of tokens) {
      for (const target of byToken.get(token) || []) {
        const item = scores.get(target) || { overlap: 0, singles: 0, phrase: false };
        item.overlap += weight(token);
        if (token.length > 1) item.phrase = true;
        else item.singles++;
        scores.set(target, item);
      }
    }
    const choices = [];
    for (const [target, item] of scores) {
      if (!item.phrase && item.singles < 3) continue;
      const coverage = item.overlap / Math.max(1, Math.min(total, zhMass[target]));
      const difference = Math.abs(Math.log((zh[target].length + 3) / (entry.length * .85 + 3)));
      if (coverage < (item.phrase ? .29 : .5) || difference > .86) continue;
      const distance = Math.abs(index / ja.length - target / zh.length);
      if (distance > .08 && (!item.phrase || item.singles < 3)) continue;
      const score = coverage * 2 + Math.min(item.overlap, 7) * .27 - difference * .36 - distance * 1.8;
      choices.push({ source: index, target, score });
    }
    choices.sort((a, b) => b.score - a.score);
    const best = choices[0];
    if (!best || best.score < 1.07 || best.score - (choices[1]?.score ?? 0) < .2) continue;
    links.push(best);
    const list = reverse.get(best.target) || [];
    list.push(best);
    reverse.set(best.target, list);
  }

  // A weighted increasing subsequence keeps the Japanese order and allows gaps on either side.
  const bestAt = new Array(zh.length + 1);
  const bestBefore = stop => {
    let best;
    for (let index = stop; index > 0; index -= index & -index) {
      if ((bestAt[index]?.total || 0) > (best?.total || 0)) best = bestAt[index];
    }
    return best;
  };
  for (const link of links) {
    const others = reverse.get(link.target);
    if (others.some(other => other !== link && other.score > link.score - .2)) continue;
    link.previous = bestBefore(link.target);
    link.total = link.score + (link.previous?.total || 0);
    for (let index = link.target + 1; index < bestAt.length; index += index & -index) {
      if (link.total > (bestAt[index]?.total || 0)) bestAt[index] = link;
    }
  }
  const anchors = [];
  for (let link = bestBefore(zh.length); link; link = link.previous) anchors.push(link);
  anchors.reverse();

  const ratios = anchors.filter(link => ja[link.source].length >= 8 && zh[link.target].length >= 5)
    .map(link => zh[link.target].length / ja[link.source].length).sort((a, b) => a - b);
  const ratio = Math.max(.55, Math.min(1.25, ratios[Math.floor(ratios.length / 2)] ?? .85));
  const entries = {};
  const write = (unit, text) => {
    entries[address(unit)] = text;
  };
  let source = 0;
  let target = 0;
  for (const anchor of [...anchors, { source: ja.length, target: zh.length }]) {
    // Only use word similarity to pin boundaries; short sentences within them follow source order.
    for (const [unit, other] of alignGap(ja.slice(source, anchor.source), zh.slice(target, anchor.target), ratio,
      source > 0 && anchor.source < ja.length, sameTitle || anchors.length > 0)) write(unit, other.text);
    if (anchor.source < ja.length) write(ja[anchor.source], zh[anchor.target].text);
    source = anchor.source + 1;
    target = anchor.target + 1;
  }
  return entries;
}

function readChapters(root, book) {
  return book.chapters.map(idx => {
    const file = path.join(root, 'data', 'novel-cache', book.id, idx + '.json');
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { idx, title: data.title || '', paragraphs: (data.paragraphs || []).map(paragraph => typeof paragraph === 'string' ? paragraph : '') };
  });
}

if (!isMainThread) {
  const { root, source, target } = workerData;
  try {
    const result = { ...alignBook(readChapters(root, source), readChapters(root, target)), target: target.id };
    if (Object.keys(result.missing).length) {
      fs.mkdirSync(path.dirname(workerData.cache), { recursive: true });
      const temp = workerData.cache + '.' + process.pid + '.tmp';
      fs.writeFileSync(temp, JSON.stringify(result));
      fs.renameSync(temp, workerData.cache);
    }
    parentPort.postMessage(result);
  } catch { parentPort.postMessage({}); }
}

const active = new Map();
const results = new Map();
let workerChain = Promise.resolve();

function prepare(db, root, id, group = require('./library.cjs').editionsFor(db, root, id)) {
  const source = group.find(book => book.id === id);
  const target = group.filter(book => languageOf(book) === 'zh' && ['txt', 'epub'].includes(book.format))
    .sort((a, b) => Number(b.format === 'epub') - Number(a.format === 'epub') || a.id.localeCompare(b.id))[0];
  if (!source || languageOf(source) !== 'ja' || !target || !['txt', 'epub'].includes(source.format)) return null;
  if (![source.id, target.id].every(value => /^novel-[a-f0-9]{16}$/.test(value))) return null;
  const cache = path.join(root, 'data', 'novel-cache', source.id, 'aligned-' + target.id + '-v' + version + '.json');
  if (results.has(cache)) return results.get(cache);
  if (active.has(cache)) return active.get(cache);
  const rows = db.prepare('SELECT idx FROM novel_chapters WHERE novel_id=? ORDER BY idx');
  const descriptor = book => ({ id: book.id, chapters: rows.all(book.id).map(row => row.idx) });
  const job = { root, source: descriptor(source), target: descriptor(target), cache };
  const pending = (async () => {
    try { return JSON.parse(await fs.promises.readFile(cache, 'utf8')); } catch {}
    const work = workerChain.then(() => new Promise(resolve => {
      const worker = new Worker(__filename, { workerData: job });
      worker.once('message', resolve);
      worker.once('error', () => resolve({}));
      worker.once('exit', () => resolve({}));
    }));
    workerChain = work.catch(() => {});
    return work;
  })().catch(() => {}).then(value => {
    active.delete(cache);
    results.set(cache, Promise.resolve(value || {}));
    if (results.size > 10) results.delete(results.keys().next().value);
    return value || {};
  });
  active.set(cache, pending);
  return pending;
}

async function chapter(db, root, id, index, correction) {
  const pending = prepare(db, root, id);
  if (!pending) return { available: false, perfect: false, sentences: {} };
  const value = await pending;
  const idx = Number(index);
  const gaps = value.missing?.[idx];
  if (!gaps) return { available: true, perfect: false, sentences: {} };

  // Corrections belong to the two editions, independent of the worker cache.
  const target = value.target;
  if (!/^novel-[a-f0-9]{16}$/.test(target)) throw Error('NOVEL_CORRECTION_INVALID');
  const file = path.join(root, 'data', 'novel-cache', id, 'corrections-' + target + '-' + idx + '.json');
  let edits = {};
  try { edits = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (correction) {
    const { key, text } = correction;
    if (correction.target !== target || !gaps.includes(key) || typeof text !== 'string' || text.length > 4000)
      throw Error('NOVEL_CORRECTION_INVALID');
    if (text.trim()) edits[key] = text.trim();
    else delete edits[key];
    fs.writeFileSync(file + '.tmp', JSON.stringify(edits));
    fs.renameSync(file + '.tmp', file);
  }
  const sentences = { ...value.chapters[idx] };
  const corrected = gaps.filter(key => edits[key]);
  for (const key of corrected) sentences[key] = edits[key];
  const missing = gaps.filter(key => !sentences[key]);
  return { available: true, target, sentences, missing, corrected,
    perfect: !missing.length && Object.keys(sentences).length > 0 };
}

module.exports = { align, chapter, prepare };
