(function (root) {
  'use strict';
  const kana = s => [...String(s || '')].map(c => { const n = c.codePointAt(0); return n >= 0x30a1 && n <= 0x30f6 ? String.fromCodePoint(n - 0x60) : c; }).join('');
  const kanji = c => /[\p{Script=Han}々〆]/u.test(c);
  /* historical spelling and modern reading of the same kana (答へ こたえ, 云は いわ, 賣つ うっ): used only when the kana as written do not fit */
  const OLD = { は: 'わ', ひ: 'い', ゐ: 'い', ふ: 'う', へ: 'え', ゑ: 'え', ほ: 'お', っ: 'つ' }, fold = s => [...s].map(c => OLD[c] || c).join('');
  function splitReading(surface, reading) {
    reading = kana(reading);
    if (!reading || reading === '*' || ![...surface].some(kanji) || kana(surface) === reading) return [];
    const runs = [];
    for (const c of surface) {
      const kind = kanji(c);
      const last = runs[runs.length - 1];
      if (last && last.kanji === kind) last.text += c;
      else runs.push({ text: c, kanji: kind });
    }
    const fallback = () => [{ start: 0, end: [...surface].length, reading }];
    // Each kanji run takes at least one kana, and the kana after it must match the next run at that point: the first
    // match was taken before, so 目覚め (めざめ) found the leading め, failed, and put めざめ over the whole word including
    // the okurigana (user, 2026-11-03). Backtracking tries every split until the whole reading is used.
    const match = (i, r, offset, same) => {
      if (i === runs.length) return r === reading.length ? [] : null;
      const run = runs[i], length = [...run.text].length;
      /* a line break the game put inside a word (黒⏎ずんで) reads as nothing; one between two kanji leaves no way to split them */
      if (!run.kanji) { const plain = kana(run.text).replace(/\s/g, ''); if (!plain && i > 0 && i < runs.length - 1) return null; if (same(reading.slice(r, r + plain.length)) !== same(plain)) return null; return match(i + 1, r + plain.length, offset + length, same); }
      const last = i === runs.length - 1;
      for (let end = last ? reading.length : r + 1; end <= reading.length; end++) {
        if (end <= r) continue;
        const rest = match(i + 1, end, offset + length, same);
        if (rest) return [{ start: offset, end: offset + length, reading: reading.slice(r, end) }, ...rest];
      }
      return null;
    };
    return match(0, 0, 0, s => s) || match(0, 0, 0, fold) || fallback();
  }
  /* 2026-11-13 (Summer Pockets with its script set to Chinese: Japanese furigana sat on the Chinese line): a line with no kana,
     several Han characters and Chinese punctuation or simplified-only characters is not Japanese, so it gets no ruby at all */
  const chineseLine = text => { const t = String(text || ''); if (/[぀-ヿ]/.test(t)) return false; const han = (t.match(/\p{Script=Han}/gu) || []).length; return han >= 4 && (/[，；]/.test(t) || /[们这说时么还对没过进见现发关开问从实经样让给为个吗呢吧]/.test(t)); };
  function annotations(text, tokens) {
    if (chineseLine(text)) return [];
    const result = [];
    let cursor = 0;
    for (const token of tokens || []) {
      if (!token || typeof token.surface !== 'string' || !token.surface) continue;
      const index = text.indexOf(token.surface, cursor);
      if (index < 0) continue;
      const offset = [...text.slice(0, index)].length;
      /* per-kanji ruby from JmdictFurigana (LocalLearning.withRuby), while the token still reads as it was aligned */
      const own = token.ruby && Array.isArray(token.ruby.parts) && token.ruby.reading === kana(token.reading) ? token.ruby.parts : null;
      for (const segment of own || splitReading(token.surface, token.reading)) result.push({ start: offset + segment.start, end: offset + segment.end, reading: segment.reading });
      cursor = index + token.surface.length;
    }
    return result;
  }
  // Dictionary readings that ignore context. Sudachi reads 私 as わたくし (its dictionary form) everywhere, which is wrong for
  // ordinary speech: use わたし unless the sentence is clearly formal (わたくしども, humble/polite set phrases).
  const formal = /ございま|いたしま|致しま|申し|参りま|存じ|おります/;
  function contextual(text, tokens) {
    if (!Array.isArray(tokens)) return [];
    const humble = formal.test(String(text || ''));
    return tokens.map((token, i) => {
      if (!token || typeof token.surface !== 'string' || token.readingSource === 'game' || !/^私/.test(token.surface)) return token;
      const reading = kana(token.reading);
      if (!reading.startsWith('わたくし')) return token;
      const next = tokens[i + 1]?.surface || '';
      if (humble || /^(?:ども|共)/.test(token.surface.slice(1) || next)) return token;
      // The UniDic accent belongs to わたくし: speech estimates the accent of わたし itself.
      return { ...token, reading: 'わたし' + reading.slice(4), pitch: [], lexeme: null };
    });
  }
  // Readings the game prints itself (its ruby), learned per work, replace guessed ones wherever that word appears:
  // a kanji has too many readings to guess (user, 2026-11-03). Longer words win over shorter ones they contain.
  function withGameRuby(text, list, dict) {
    if (chineseLine(text)) return [];
    if (!dict || typeof dict !== 'object') return list;
    const chars = [...String(text || '')], taken = new Array(chars.length).fill(false), extra = [];
    for (const base of Object.keys(dict).sort((a, b) => [...b].length - [...a].length)) {
      const word = [...base], raw = String(dict[base] || ''), reading = kana(raw);if (!word.length || !reading) continue;
      for (let i = 0; i + word.length <= chars.length; i++) {
        if (chars.slice(i, i + word.length).join('') !== base || taken.slice(i, i + word.length).some(Boolean)) continue;
        for (let k = i; k < i + word.length; k++) taken[k] = true;
        if (/[\u30a1-\u30fa]/.test(raw)) extra.push({ start: i, end: i + word.length, reading: raw, game: true });
        else for (const part of splitReading(base, reading)) extra.push({ start: i + part.start, end: i + part.end, reading: part.reading, game: true });
      }
    }
    if (!extra.length) return list;
    return list.filter(a => !taken.slice(a.start, a.end).some(Boolean)).concat(extra).sort((a, b) => a.start - b.start);
  }
  // Script offsets count UTF-16 units; the painted glyphs and annotations count code points.
  function withLineReadings(text, list, source, ranges) {
    const offset = source.indexOf(text);
    if (offset < 0 || !text || chineseLine(text)) return list;
    const chars = new Map([[0,0]]);
    let end = 0, index = 0;
    for (const c of text) { end += c.length; chars.set(end, ++index); }
    const authored = [];
    for (const span of ranges) {
      const start = chars.get(span.start-offset), end = chars.get(span.end-offset);
      if (start !== undefined && end > start) authored.push({start,end,reading:span.reading,game:true});
    }
    return list.filter(a=>!authored.some(r=>r.start<a.end && a.start<r.end)).concat(authored).sort((a,b)=>a.start-b.start);
  }
  const api = { withLineReadings, kana, splitReading, annotations, contextual, withGameRuby, chineseLine };
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MeguLitFurigana = api;
})(typeof window === 'object' ? window : null);
