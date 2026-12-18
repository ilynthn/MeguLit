// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { isMainThread, parentPort, Worker, workerData } = require('node:worker_threads');
const { languageOf, variantOf, LANGUAGES } = require('./editions.cjs');

const { key: titleKey } = require('./webnovel/match.cjs');
const { kanjiNumber, features: languageFeatures } = require('./webnovel/align.cjs');
const version = 10;
const han = /\p{Script=Han}/u;
const { standard } = require('./forms.cjs');

function features(value) {
  const text = [...value.normalize('NFKC').toLowerCase()].map(char => standard.get(char) || char).join('')
    .replace(/时计/g, '时钟').replace(/罗针盘/g, '罗盘');
  const set = new Set();
  for (const run of text.match(/\p{Script=Han}+|\p{Script=Hangul}+|[a-z0-9]{2,}/gu) || []) {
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
// 译本里括起来的注（「【註：羅生門，…】」）不是正文，对齐前去掉。
const enclosedNote = /[（(【\[]\s*(?:译者注|譯者註|译注|譯註|汉化组注|漢化組註|註|注)\s*[:：][^）)】\]\n]*[）)】\]]/gu;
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

// Test the whole line for headings and colophons. A number or a date
// embedded in a sentence is part of the prose.
function nonProse(text) {
  const line = text.normalize('NFKC').replace(/\s+/gu, '');
  return (!/\p{L}/u.test(line) && !dialogueOpen.test(line)) ||
    /^(?:第)?[0-9〇零一二三四五六七八九十百千万]+[章節节話话回部巻卷]?$/u.test(line) ||
    /^\(?(?:明治|大正|昭和|平成|令和)?[0-9元〇零一二三四五六七八九十百千]+年(?:[0-9一二三四五六七八九十]+月(?:[0-9一二三四五六七八九十]+日)?)?\)?$/u.test(line);
}

/* translated：这一侧是对照（目标）语言，去掉译者注和汉化组的话 */
function units(chapter, locale, counterpart, translated = locale === 'zh') {
  const segmenter = new Intl.Segmenter(locale, { granularity: 'sentence' });
  // Keep matching paragraph layouts addressable. Otherwise join enclosed continuations in both editions.
  const preserveBreaks = chapter.paragraphs.length === counterpart?.paragraphs.length;
  return paragraphRuns(chapter, preserveBreaks).flatMap(({ text, positions }) => {
    // 整段只是一条括起来的注时，正文一侧也不拿它对齐，也不提示补译。
    if (nonProse(text) || !text.replace(enclosedNote, '').trim()) return [];
    // A quoted pause can be the translation of a gasp. Keep its place
    // in the sequence, but never ask the reader to translate silence.
    const spans = sentenceSpans(text, segmenter).filter(span => /\p{L}/u.test(span.text) || dialogueOpen.test(span.text));
    return spans.flatMap(({ text, index }, i) => {
      if (translated && editorialHeading.test(text)) return [];
      const normalized = text.normalize('NFKC');
      const position = positions.findLast(position => position.start <= index);
      return [{
        chapter: chapter.idx, paragraph: position.index, start: index - position.start, text, tokens: features(text),
        length: Math.max(1, [...text].length),
        dialogue: dialogueOpen.test(text), silent: !/\p{L}/u.test(text),
        emphatic: /[!?][」』”’»"\s]*$/u.test(normalized),
        paragraphStart: i === 0, paragraphEnd: i === spans.length - 1
      }];
    });
  });
}

/* 原文到对照的方向；默认日 → 中 */
const JA_ZH = { source: 'ja', target: 'zh' };
const kanjiPair = langs => ['ja', 'zh'].includes(langs.source) && ['ja', 'zh'].includes(langs.target);

function sharedVocabulary(source, target, langs = JA_ZH) {
  if (!kanjiPair(langs)) return false;
  const tokens = new Set(languageFeatures(target, langs.target).tokens);
  return languageFeatures(source, langs.source).tokens.some(token => tokens.has(token) && !token.startsWith('s'));
}

function sharesPhrase(source, target) {
  for (const token of source.tokens) {
    if (token.length > 1 && target.tokens.has(token)) return true;
  }
  return false;
}

function overlap(source, target) {
  let score = 0;
  for (const token of source.tokens) {
    if (target.tokens.has(token)) score += token.length > 1 ? .5 : .18;
  }
  return score;
}

// Treat lexical anchors as guides, not forced 1:1 matches. A translator can
// join adjacent sentences even when one of them is a strong vocabulary hit.
function alignChapter(ja, zh, anchors, sameTitle, langs = JA_ZH) {
  const n = ja.length, m = zh.length;
  if (!n || !m) return [];
  const sum = list => list.reduce((total, unit) => total + unit.length, 0);
  // Japanese and Chinese run at similar lengths; English or Korean against either can differ several times over.
  const ratio = kanjiPair(langs) ? Math.max(.6, Math.min(1.15, sum(zh) / sum(ja))) : Math.max(.05, Math.min(20, sum(zh) / sum(ja)));
  const band = Math.min(96, Math.max(16, Math.abs(n - m) + 10));
  // Trace codes 0/1 skip a source/target, x+1 represents x originals.
  // Keep the codes for swaps, split translations and paragraph gaps disjoint.
  const maxGroup = 6, swapStep = maxGroup + 2, skipParagraph = 20;
  const starts = new Int32Array(n + 1);
  const trace = new Array(n + 1);
  const rows = [];
  const guides = [{ source: 0, target: 0 }, ...anchors.filter(a => a.source && a.target), { source: n, target: m }];
  let guide = 1;
  for (let i = 0; i <= n; i++) {
    while (i > guides[guide].source) guide++;
    const a = guides[guide - 1], b = guides[guide];
    const center = Math.round(a.target + (b.target - a.target) * (i - a.source) / (b.source - a.source));
    const first = Math.max(0, center - band), last = Math.min(m, center + band);
    const costs = new Float32Array(last - first + 1).fill(Infinity);
    const steps = new Uint8Array(costs.length);
    starts[i] = first;
    trace[i] = steps;
    rows[i] = costs;
    if (i > maxGroup) rows[i - maxGroup - 1] = null;
    const at = (r, c) => rows[r]?.[c - starts[r]] ?? Infinity;
    for (let j = first; j <= last; j++) {
      const offset = j - first;
      if (!i && !j) { costs[offset] = 0; continue; }
      let cost = at(i - 1, j) + 1.65, step = 0;
      if (at(i, j - 1) + 1.45 < cost) { cost = at(i, j - 1) + 1.45; step = 1; }
      // Charge one gap for a missing paragraph of short sentences.
      // Otherwise it can steal the preceding translation just to avoid
      // paying the full deletion cost for each of its sentence breaks.
      if (i && ja[i - 1].paragraphEnd && !ja[i - 1].paragraphStart) {
        for (let x = 2; x <= Math.min(maxGroup, i); x++) {
          if (!ja[i - x].paragraphStart) continue;
          const skipped = at(i - x, j) + 1.65 + (x - 1) * .5;
          if (skipped < cost) { cost = skipped; step = skipParagraph + x; }
          break;
        }
      }
      if (i && j) {
        const source = ja[i - 1], target = zh[j - 1];
        const consider = (x, y, length, translated, shared, penalty = 0) => {
          const diff = Math.abs(Math.log((translated + 4) / (length * ratio + 4)));
          const score = at(i - x, j - y) + penalty + diff * 2.4 + (x + y - 2) * .72 - Math.min(2, shared) +
            Number(ja[i - x].dialogue !== zh[j - y].dialogue) * .5 +
            Number(source.emphatic !== target.emphatic) * .25 +
            Number(ja[i - x].paragraphStart !== zh[j - y].paragraphStart) * .6 +
            Number(source.paragraphEnd !== target.paragraphEnd) * .6;
          if (score < cost) { cost = score; step = y > 1 ? swapStep + y : x + 1; }
        };
        const shared = overlap(source, target);
        consider(1, 1, source.length, target.length, shared);
        let length = source.length, evidence = shared;
        // Kana-only replies may have no tokens. For longer clauses, track
        // the weakest link so a well-matched neighbour cannot mask a gap.
        let weakLength = source.tokens.size >= 8 && shared < .36 ? source.length : Infinity;
        for (let x = 2; x <= Math.min(maxGroup, i); x++) {
          const before = ja[i - x];
          if (before.silent || source.silent || before.chapter !== source.chapter) break;
          length += before.length;
          if (length * ratio > target.length * 1.85) break;
          const earlier = overlap(before, target);
          if ((before.tokens.size >= 8 && !earlier) || (source.tokens.size >= 8 && !shared)) break;
          if (before.tokens.size >= 8 && earlier < .36) weakLength = Math.min(weakLength, before.length);
          // A lone common character is weak if the other clauses alone
          // already account for almost the whole translation.
          if (weakLength < Infinity && (length - weakLength) * ratio > target.length * .8) break;
          // A single common character must not pull a translation down to
          // the next paragraph, especially when the book ends abruptly.
          if (before.paragraph !== source.paragraph &&
              (before.dialogue && source.dialogue || !earlier || !sharesPhrase(source, target))) break;
          evidence += earlier;
          if (evidence) consider(x, 1, length, target.length, evidence);
        }
        const before = zh[j - 2];
        if (before && before.paragraph === target.paragraph && !target.dialogue) {
          // Do not take a short standalone translation away from its own
          // source simply because it also fits the previous sentence.
          const first = overlap(source, before);
          const attribution = /[：:]$/u.test(target.text) && zh[j]?.dialogue && !/[、，,]$/u.test(source.text);
          if (!attribution) consider(1, 2, source.length, before.length + target.length,
            shared + first, first && shared ? -.35 : .35);
          // An unclosed quotation may have been segmented at every stop.
          if (source.dialogue && source.length >= 18) {
            let size = before.length + target.length, score = first + shared;
            for (let y = 3; y <= Math.min(10, j); y++) {
              const start = zh[j - y];
              if (start.paragraph !== target.paragraph) break;
              size += start.length;
              score += overlap(source, start);
              if (start.dialogue) {
                if (!/[」』”’»"]$/u.test(start.text)) consider(1, y, source.length, size, score);
                break;
              }
            }
          }
        }
        // Allow a single adjacent transposition, either with lexical evidence
        // on both sides or an explicit speech tag moved before a quotation.
        if (i >= 2 && before) {
          const prev = ja[i - 2];
          const tag = prev.dialogue && !source.dialogue && !before.dialogue && target.dialogue &&
            /[：:]$/u.test(before.text) && source.length <= 24;
          const local = prev.paragraph === source.paragraph && before.paragraph === target.paragraph &&
            !(/[、，,]$/u.test(source.text) && /[：:]$/u.test(target.text));
          if (tag || local) {
            const x = overlap(prev, target), y = overlap(source, before);
            if (tag || (x >= .54 && y >= .54 && x + y > shared + overlap(prev, before) + 1)) {
              const diff = (a, b) => Math.abs(Math.log((b.length + 4) / (a.length * ratio + 4)));
              const swap = at(i - 2, j - 2) + 2.4 * (diff(prev, target) + diff(source, before)) +
                .35 - Math.min(2, x) - Math.min(2, y);
              if (swap < cost) { cost = swap; step = swapStep; }
            }
          }
        }
      }
      costs[offset] = cost;
      steps[offset] = step;
    }
  }
  const pairs = [];
  if (!Number.isFinite(rows[n][m - starts[n]])) return pairs;
  const supported = anchors.length >= 3 && anchors.length >= Math.min(n, m) * .025;
  const speech = n === m && n > 1 && ja.some(unit => unit.dialogue) &&
    ja.every((unit, i) => unit.dialogue === zh[i].dialogue);
  for (let i = n, j = m; i || j;) {
    const step = trace[i][j - starts[i]];
    if (step === 0) { i--; continue; }
    if (step === 1) { j--; continue; }
    if (step > skipParagraph) { i -= step - skipParagraph; continue; }
    if (step === swapStep) {
      pairs.push([[ja[i - 1]], zh[j - 2].text, zh[j - 2]], [[ja[i - 2]], zh[j - 1].text, zh[j - 1]]);
      i -= 2;
      j -= 2;
      continue;
    }
    const x = step > swapStep ? 1 : step - 1, y = step > swapStep ? step - swapStep : 1;
    const source = ja.slice(i - x, i);
    const unit = source[0], other = zh[j - y];
    let text = other.text;
    for (let k = j - y + 1; k < j; k++) text += wordSpace(text, zh[k].text) + zh[k].text;
    i -= x;
    j -= y;
    // On a sparse page, similar lengths alone cannot distinguish a missing
    // short reply from either of its neighbours. Without shared kanji (English,
    // Korean) there is no lexical evidence to ask for, so the length alignment stands.
    if (!supported && kanjiPair(langs)) {
      const shared = source.reduce((sum, s) => sum + overlap(s, other), 0);
      if (shared < .36 && !speech) {
        if (n !== m || unit.dialogue !== other.dialogue) continue;
        if (!shared && (unit.tokens.size >= 4 || unit.length > 18)) {
          if (!sharedVocabulary(unit.text, text, langs)) continue;
        } else if (!sameTitle && !anchors.length && !shared) continue;
      }
    }
    pairs.push([source, text, other]);
  }
  // A semicolon can hide the boundary between two source sentences.
  // Move a clause only when its vocabulary clearly favours the last
  // sentence of the previous group over the following one.
  pairs.reverse();
  for (let i = 1; i < pairs.length; i++) {
    const [group, text, place] = pairs[i];
    const [previous] = pairs[i - 1];
    const unit = previous.at(-1);
    if (previous.length < 2 || group.length !== 1 || unit.paragraph !== group[0].paragraph) continue;
    const cut = text.search(/[；;]/u) + 1;
    if (!cut || cut === text.length) continue;
    const prefix = { tokens: features(text.slice(0, cut)) };
    if (overlap(unit, prefix) - overlap(group[0], prefix) < .86) continue;
    pairs[i][1] = text.slice(cut);
    pairs.splice(i++, 0, [[previous.pop()], text.slice(0, cut), place]);
  }
  return pairs;
}

function chapterKey(chapter) {
  const title = titleKey(chapter.title);
  const ordinal = /^第([0-9〇零一二两三四五六七八九十百千]+)[章话回节]/u.exec(title);
  if (!ordinal) return title;
  return '#' + (/^\d+$/.test(ordinal[1]) ? Number(ordinal[1]) : kanjiNumber(ordinal[1]));
}

// Vote across the entire book before trusting the table of contents. A
// numbered preface can shift every ordinal while leaving the counts equal.
function chapterPairs(ja, zh, langs = JA_ZH) {
  const source = ja.map(c => units(c, langs.source, undefined, false)), target = zh.map(c => units(c, langs.target, undefined, true));
  /* 没有共用汉字的两种语言（英中、韩日…）几乎没有词面锚点：章数相同时按顺序对应 */
  if (!kanjiPair(langs) && ja.length === zh.length) {
    return new Map(ja.flatMap((chapter, i) => source[i].length && target[i].length ? [[chapter, zh[i]]] : []));
  }
  const left = source.flat(), right = target.flat();
  const votes = new Map();
  for (const { source: i, target: j } of anchorsFor(left, right)) {
    const a = left[i].chapter, b = right[j].chapter;
    if (!votes.has(a)) votes.set(a, new Map());
    const counts = votes.get(a);
    counts.set(b, (counts.get(b) || 0) + 1);
  }

  const byIndex = new Map(zh.map((c, i) => [c.idx, i]));
  const unique = chapters => {
    const titles = new Map();
    chapters.forEach((c, i) => {
      const key = chapterKey(c);
      if (key) titles.set(key, titles.has(key) ? null : i);
    });
    return titles;
  };
  const originals = unique(ja), translations = unique(zh);
  // A short chapter can lack a lexical anchor. If the nearest anchored
  // chapters on both sides agree on the offset, use their numbering.
  // Never let a guessed title cross either of those known boundaries.
  const anchors = [];
  for (const [i, chapter] of ja.entries()) {
    const [best, second] = [...(votes.get(chapter.idx) || [])].sort((a, b) => b[1] - a[1]);
    if (!best || (second && best[1] <= second[1] * 2)) continue;
    const j = byIndex.get(best[0]);
    const n = source[i].length, m = target[j].length;
    if (Math.max(n, m) > 8 && best[1] < Math.max(2, Math.min(n, m) * .04)) continue;
    anchors.push({ i, j, count: best[1] });
  }
  const accepted = new Map();
  let cursor = 0;
  for (const [i, original] of ja.entries()) {
    const anchor = anchors[cursor]?.i === i ? anchors[cursor++] : null;
    const key = chapterKey(original);
    const titled = originals.get(key) === i ? translations.get(key) : null;
    let j = anchor?.j ?? titled ?? (zh.length === 1 && ja.length === 1 ? 0 : null);
    if (j == null) continue;
    if (!anchor) {
      if (votes.has(original.idx)) continue;
      const prev = anchors[cursor - 1], next = anchors[cursor];
      if (key.startsWith('#') && prev && next && prev.j - prev.i === next.j - next.i)
        j = i + prev.j - prev.i;
      if ((prev && j <= prev.j) || (next && j >= next.j)) continue;
    }
    const a = source[i], b = target[j];
    if (!a.length || !b.length) continue;
    const count = anchor?.count || 0;
    // Sparse dialogue pages often have no shared kanji. Require matching
    // structure there and let the per-sentence evidence filter decide.
    if (!anchor) {
      if (Math.max(a.length, b.length) > 8) continue;
      const sameLayout = a.length === b.length && a.every((s, k) => s.dialogue === b[k].dialogue);
      const lexical = a.some(s => b.some(t => overlap(s, t) >= .36)) ||
        sameLayout && a.some((s, k) => sharedVocabulary(s.text, b[k].text, langs));
      const dialogue = sameLayout && a.some(s => s.dialogue) &&
        (titled != null && a.every(s => s.tokens.size <= 1) || a.some(s => !s.dialogue));
      if (!lexical && !dialogue) continue;
    }
    if (!accepted.has(j) || count > accepted.get(j).count) accepted.set(j, { original, count });
  }
  return new Map([...accepted].map(([j, { original }]) => [original, zh[j]]));
}

const address = unit => unit.paragraph + ':' + unit.start;

function alignBook(japanese, chinese, langs = JA_ZH) {
  const originals = japanese.map(chapter => paragraphLayout(chapter, false));
  const translations = chinese.filter(chapter => !editorialHeading.test(chapter.title || ''))
    .map(chapter => paragraphLayout(chapter, true));
  const pairs = chapterPairs(originals, translations, langs);
  const chapters = {}, missing = {}, joined = {}, places = {};
  // 对照版每一章都已对上时，剩下的章不在它的范围里（合集对单篇），不算缺译。
  const used = new Set(pairs.values());
  const spare = translations.some(chapter => !used.has(chapter));
  for (const original of originals) {
    const target = pairs.get(original);
    if (!target && !spare) continue;
    const ja = units(original, langs.source, target, false);
    const zh = target ? units(target, langs.target, original, true) : [];
    const sameTitle = !!chapterKey(original) && target && chapterKey(original) === chapterKey(target);
    const sentences = {}, links = {}, offsets = {};
    for (const [group, text, other] of alignChapter(ja, zh, anchorsFor(ja, zh), sameTitle, langs)) {
      if (group.at(-1).silent) continue;
      const key = address(group.at(-1));
      sentences[key] = text;
      offsets[group[0].paragraph] ??= other.paragraph;
      for (const unit of group.slice(0, -1)) links[address(unit)] = key;
    }
    if (Object.keys(sentences).length) chapters[original.idx] = sentences;
    joined[original.idx] = links;
    // 换语言时跳到对应的那一段：阅读器的位置按非空段落的字数累计。
    if (target) {
      const raw = chinese.find(chapter => chapter.idx === target.idx);
      const lengths = raw.lengths || raw.paragraphs.map(text => text.trim() ? text.length : 0);
      const starts = [];
      lengths.reduce((sum, length, index) => (starts[index] = sum) + length, 0);
      places[original.idx] = { chapter: target.idx, offsets: Object.fromEntries(Object.entries(offsets).map(([p, q]) => [p, starts[q]])) };
    }
    // 第一句对上之前的题名、作者、前言不算缺译。
    const keys = ja.filter(unit => !unit.silent).map(address);
    const body = keys.findIndex(key => sentences[key] || links[key]);
    missing[original.idx] = keys.slice(Math.max(0, body)).filter(key => !sentences[key] && !links[key]);
  }
  return { chapters, missing, joined, places };
}

function align(japanese, chinese, langs) {
  return alignBook(japanese, chinese, langs).chapters;
}

function anchorsFor(ja, zh) {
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
      if (distance > .08 && !item.phrase && item.singles < 4) continue;
      const score = coverage * 2 + Math.min(item.overlap, 7) * .27 - difference * .36 - Math.min(distance, .12) * 1.8;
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
  return anchors.reverse();
}

/* 注音在正文里写成「下人（げにん）」，阅读器按 ruby 藏起括号。对照一侧没有 ruby 可画，去掉读音只留汉字。 */
function withoutReadings(text, spans) {
  if (!spans?.length) return text;
  const chars = [...text];
  for (const [, end, , through] of [...spans].sort((a, b) => b[1] - a[1])) chars.splice(end, through - end);
  return chars.join('');
}

function readChapters(root, book, counterpart = false) {
  return book.chapters.map(idx => {
    const file = path.join(root, 'data', 'novel-cache', book.id, idx + '.json');
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    const paragraphs = (data.paragraphs || []).map(paragraph => typeof paragraph === 'string' ? paragraph : '');
    // 换语言时按阅读器里的位置跳转，位置要按带读音的原文算。
    return { idx, title: data.title || '', paragraphs: counterpart ? paragraphs.map((text, i) => withoutReadings(text, data.ruby?.[i])) : paragraphs,
      lengths: paragraphs.map(text => text.trim() ? text.length : 0) };
  });
}

// Reuse the reader's sentence boundaries, including the choice of keeping
// paragraph breaks inside quotes. Old caches store only sentence addresses.
function screenUnits(root, id, index, alignment) {
  const [data] = readChapters(root, { id, chapters: [index] });
  const layout = paragraphLayout(data, false);
  const keys = new Set([...Object.keys(alignment.sentences), ...Object.keys(alignment.joined), ...alignment.missing]);
  const split = units(layout, 'ja', layout);
  const source = split.every(unit => unit.silent || keys.has(address(unit))) ? split : units(layout, 'ja');
  return source.map(unit => ({ key: address(unit), text: unit.text }));
}

if (!isMainThread && workerData.screen) {
  const { root, id, index, alignment, signal } = workerData;
  require('./translation-screen.cjs').check(root, screenUnits(root, id, index, alignment), alignment, undefined, signal)
    .then(hints => parentPort.postMessage(hints), () => parentPort.postMessage(null));
} else if (!isMainThread) {
  const { root, source, target, langs } = workerData;
  try {
    const result = { ...alignBook(readChapters(root, source), readChapters(root, target, true), langs), target: target.id };
    if (Object.keys(result.missing).length) {
      fs.mkdirSync(path.dirname(workerData.cache), { recursive: true });
      const temp = workerData.cache + '.' + process.pid + '.tmp';
      fs.writeFileSync(temp, JSON.stringify(result));
      fs.renameSync(temp, workerData.cache);
      // Only discard computed caches for this edition after the replacement is durable.
      for (const old of [5, 6, 7, 8, 9]) {
        const file = path.join(path.dirname(workerData.cache), 'aligned-' + target.id + '-v' + old + '.json');
        try { fs.unlinkSync(file); } catch {}
      }
    }
    parentPort.postMessage(result);
  } catch { parentPort.postMessage({}); }
}

const active = new Map();
const results = new Map();
let workerChain = Promise.resolve();

/* 对照默认：日文书配中文（先简体后繁体），其他语言配日文，没有就按 LANGUAGES 的顺序取组里第一种别的语言。
   语言都是 variantOf 的说法，简体和繁体是两种 */
function counterpartLanguage(source, group, to) {
  const from = variantOf(source);
  const present = new Set(group.filter(book => book.id !== source.id && ['txt', 'epub'].includes(book.format)).map(variantOf));
  if (LANGUAGES.includes(to) && to !== from) return present.has(to) ? to : '';
  return [...(from === 'ja' ? ['zh-Hans', 'zh-Hant'] : ['ja']), ...LANGUAGES].find(lang => lang !== from && present.has(lang)) || '';
}

/* 漏译检查的模型和阈值只在日文原书对中文译本上校准过，别的语言对不检查 */
function screenPair(db, root, id, to, group = require('./library.cjs').editionsFor(db, root, id)) {
  const source = group.find(book => book.id === id);
  return Boolean(source) && variantOf(source) === 'ja' && counterpartLanguage(source, group, to).startsWith('zh-');
}

function prepare(db, root, id, group = require('./library.cjs').editionsFor(db, root, id), to) {
  const source = group.find(book => book.id === id);
  if (!source || !LANGUAGES.includes(variantOf(source)) || !['txt', 'epub'].includes(source.format)) return null;
  const wanted = counterpartLanguage(source, group, to);
  const target = group.filter(book => book.id !== id && variantOf(book) === wanted && ['txt', 'epub'].includes(book.format))
    .sort((a, b) => Number(b.format === 'epub') - Number(a.format === 'epub') || a.id.localeCompare(b.id))[0];
  if (!target) return null;
  if (![source.id, target.id].every(value => /^novel-[a-f0-9]{16}$/.test(value))) return null;
  const cache = path.join(root, 'data', 'novel-cache', source.id, 'aligned-' + target.id + '-v' + version + '.json');
  if (results.has(cache)) return results.get(cache);
  if (active.has(cache)) return active.get(cache);
  const rows = db.prepare('SELECT idx FROM novel_chapters WHERE novel_id=? ORDER BY idx');
  const descriptor = book => ({ id: book.id, chapters: rows.all(book.id).map(row => row.idx) });
  const job = { root, source: descriptor(source), target: descriptor(target), cache, langs: { source: languageOf(source), target: languageOf(target) } };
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

async function chapter(db, root, id, index, correction, to) {
  const pending = prepare(db, root, id, undefined, to);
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
  const sentences = { ...value.chapters[idx] };
  const joined = { ...value.joined[idx] };
  const valid = key => Object.hasOwn(sentences, key) || Object.hasOwn(joined, key) || gaps.includes(key);
  if (correction) {
    const { key, text } = correction;
    if (correction.target !== target || typeof key !== 'string' || !valid(key) || typeof text !== 'string' || text.length > 4000)
      throw Error('NOVEL_CORRECTION_INVALID');
    if (text.trim()) edits[key] = text.trim();
    else delete edits[key];
    fs.writeFileSync(file + '.tmp', JSON.stringify(edits));
    fs.renameSync(file + '.tmp', file);
  }
  const corrected = Object.keys(edits).filter(valid);
  for (const key of corrected) {
    sentences[key] = edits[key];
    delete joined[key];
  }
  const missing = gaps.filter(key => !sentences[key]);
  return { available: true, target, sentences, joined, missing, corrected, perfect: !missing.length, place: value.places?.[idx] };
}

module.exports = { align, chapter, prepare, screenUnits, screenPair };
