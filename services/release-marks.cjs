// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 发行版名字里表示「日文原版」或「中文版」的词。内置的写在各条规则里；本机清单可以再加（site-packs.cjs marks，
   source-config.cjs 合并后在 current.marks）。release-name.cjs、cn-version-guide.cjs、novel/comic-pair.cjs 的规则都从这里拿，
   规则里写 \{marks\} 的地方换成清单给的词：中日文词照写，纯字母数字的词前后不能紧挨字母（不会在别的英文单词里命中）。
   清单没给词时那里是一个永不命中的分支，规则和原来一样。 */
const SLOT = '\\{marks\\}';
const built = new Map();

const escape = word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const alternative = word => /^[a-z0-9]+$/i.test(word) ? '(?<![a-z])' + escape(word) + '(?![a-z])' : escape(word);

function words(kind) {
  return require('./source-config.cjs').current.marks?.[kind] || [];
}

/* kind: 'original' | 'translated'; rule: a RegExp holding the slot */
function pattern(kind, rule) {
  const list = words(kind), key = [kind, rule.source, rule.flags, ...list].join('\n');
  if (!built.has(key)) built.set(key, new RegExp(rule.source.replaceAll(SLOT, list.length ? '(?:' + list.map(alternative).join('|') + ')' : '(?!)'), rule.flags));
  return built.get(key);
}

module.exports = { pattern, words };
