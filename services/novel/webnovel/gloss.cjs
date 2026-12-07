// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 对齐用的辞书线索：用本地学习组件（分词 + JMdict 中文释义，都在本机）给日文每一句的词查中文释义。
   不联网，不经过任何翻译服务。没装学习组件时返回空表，对齐只靠汉字和内置词表。 */
const { glossTerms } = require('./align.cjs');

const SKIP = new Set(['助詞', '助動詞', '補助記号', '記号', '空白', '接尾辞', '接頭辞']);
/* 实词：名词（不含数词和「こと」「もの」「とき」「今」这类形式名词）、一般动词、一般形容词、形状词。
   代词、连词、副词、应答词，以及 する / なる / ある 这类哪句话里都有的词，只算辅助线索 */
const FORMAL = new Set(['こと', '事', 'もの', '物', 'ところ', '所', 'わけ', '訳', 'はず', '筈', 'ため', '為', 'よう', '様', 'ほう', '方', 'うち', '内', 'とき', '時', 'やつ', '奴', 'の', 'ん', 'つもり', 'まま', 'ほど', '程', 'くらい', '位', 'だけ', 'ばかり',
  '今', '前', '後', '中', '上', '下', '間', '日', '年', '人', '者', '他', '自分', '皆', 'みんな', '何', 'どこ', 'ここ', 'そこ', 'あそこ']);
function isContent(grammar, word) {
  const [kind, sub, detail] = grammar;
  if (FORMAL.has(word)) return false;
  if (kind === '名詞') return (sub === '普通名詞' || sub === '固有名詞') && detail !== '助数詞可能';
  if (kind === '動詞' || kind === '形容詞') return sub === '一般';
  return kind === '形状詞';
}

/* texts：日文的句子。返回 Map(句子 → [[词的原形, [中文释义词…], 是不是实词]…]) */
async function glossary(runtime, texts) {
  const out = new Map();
  let learning = null;
  try { const local = runtime?.learning?.(); if (local?.installed?.()) learning = local; } catch { /* 没装学习组件 */ }
  if (!learning) return out;
  const known = new Map();
  for (const text of texts) {
    if (out.has(text)) continue;
    let tokens;
    try { tokens = await learning.tokenize(text); } catch { return out; }
    const list = [];
    for (const token of tokens || []) {
      const grammar = Array.isArray(token.grammar) ? token.grammar : [token.pos || ''];
      if (SKIP.has(grammar[0])) continue;
      const word = token.base_form && token.base_form !== '*' ? token.base_form : token.surface;
      const key = word + '\u0000' + grammar[0];
      if (!known.has(key)) {
        let terms = [];
        try {
          const entry = learning.entries(token, 'zh')[0];
          /* 只取前三个义项：后面的多是少见的引申义，容易乱对 */
          if (entry && entry.definitions_lang !== 'en') terms = glossTerms((entry.definitions || []).slice(0, 3));
        } catch { /* 查不到这个词 */ }
        known.set(key, terms);
      }
      if (known.get(key).length) list.push([word, known.get(key), isContent(grammar, word)]);
    }
    out.set(text, list);
  }
  return out;
}

module.exports = { glossary, isContent };
