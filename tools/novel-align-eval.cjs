// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 网文日中对照的对齐评测（services/novel/webnovel/align.cjs）。改对齐的参数或规则前后各跑一遍。

   评测金标准夹具（不联网，CI 也跑：validation/novel-align-gold.test.cjs）：
     node tools/novel-align-eval.cjs                       # validation/fixtures/novel-align 里每一话的准确率
     node tools/novel-align-eval.cjs --no-gloss            # 假装没装本地辞书（去掉辞书线索）
     node tools/novel-align-eval.cjs --errors              # 列出配错的和漏掉的（夹具里没有文字，只有句子序号）

   金标准是人工逐句标注的「日文第几句 ↔ 中文第几句」。夹具只存对齐用的线索（长度、是不是对白、句末语气、
   哈希过的记号），不存正文：正文有版权，对齐器本来也只看线索。

   用自己机器上的正文做评测、看对齐结果、或者做新夹具（正文文件自己准备，别提交）：
     node tools/novel-align-eval.cjs --text <日文.json> <中文.json> [--gloss <释义.json>] [--gold <金标准.json>] [--show] [--errors]
     node tools/novel-align-eval.cjs --text <日文.json> <中文.json> [--gloss <释义.json>] --gold <金标准.json> --make <夹具.json> --source "<出处>"
   日文.json / 中文.json：书源服务给的 blocks（[{t:'p',text}|{t:'br'}|{t:'img'}]，中文须是页面上实际显示的段落）。
   释义.json：{ 日文句: [[词, [中文释义词…], 是不是实词]…] }，用 services/novel/webnovel/gloss.cjs 的 glossary() 生成（要装学习组件）。
   金标准.json：[[[日文句序号…], [中文句序号…]]…]，序号是 units() 切出来的句子序号（--show 会列出来）。

   指标：一对里的每个「日文句-中文句」算一条连线。准确率 = 配出来的连线里对的占多少，召回率 = 金标准的连线配出来多少。
   两句对两句而金标准是一句对一句的，算一半对：读者看到的仍是对应的内容，只是没拆开。 */
const fs = require('node:fs');
const path = require('node:path');
const { alignUnits, units, lexicon } = require('../services/novel/webnovel/align.cjs');

const FIXTURES = path.join(__dirname, '..', 'validation', 'fixtures', 'novel-align');
const FLAGS = ['hush', 'opens', 'closed', 'fresh'];

/* 记号的第一个字母是种类，对齐器要看；后面的内容换成哈希（五位，一话里几千个记号够分开） */
function hash(value) {
  let h = 0x811c9dc5;
  for (const char of 'megulit-align\u0000' + value) { h ^= char.codePointAt(0); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36).padStart(7, '0').slice(-5);
}
/* 夹具里的一句：[长度, 种类+句末语气, 第几段, 标记, 记号, 专名]。只在一边出现的记号对齐器用不上，不存
   （中文里出现两次以上的二字组除外：学专名的译名要用） */
function compact(list, other, lang) {
  const seen = new Set(other.flatMap(unit => unit.tokens || []));
  const times = new Map();
  for (const unit of list) for (const token of new Set(unit.tokens || [])) times.set(token, (times.get(token) || 0) + 1);
  const kept = token => seen.has(token) || (lang === 'zh' && token[0] === 'b' && times.get(token) > 1);
  return list.map(unit => unit.gap ? { gap: unit.para } : [
    unit.len, unit.kind + unit.end, unit.para, FLAGS.filter(key => unit[key]).map(key => key[0]).join(''),
    [...new Set(unit.tokens.filter(kept).map(token => token[0] + hash(token)))].join(' '),
    (unit.names || []).map(hash).join(' '),
  ]);
}
const revive = unit => Array.isArray(unit) ? {
  len: unit[0], kind: unit[1][0], end: unit[1][1], para: unit[2], ...Object.fromEntries(FLAGS.map(key => [key, unit[3].includes(key[0])])),
  tokens: unit[4] ? unit[4].split(' ') : [], names: unit[5] ? unit[5].split(' ') : [],
} : { gap: true, para: unit.gap };

function loadFixture(file) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { ...data, ja: data.ja.map(revive), zh: data.zh.map(revive) };
}
/* 没装本地辞书的机器：没有辞书线索（g / f 开头的记号） */
const withoutGlosses = list => list.map(unit => unit.gap ? unit : { ...unit, tokens: unit.tokens.filter(token => token[0] !== 'g' && token[0] !== 'f') });

function linksOf(beads) {
  const links = new Set();
  for (const [ja, zh] of beads) for (const i of ja) for (const j of zh) links.add(i + ':' + j);
  return links;
}
function score(beads, gold) {
  const mine = linksOf(beads);
  const truth = linksOf(gold);
  let hit = 0;
  for (const link of mine) if (truth.has(link)) hit++;
  const precision = mine.size ? hit / mine.size : 0;
  const recall = truth.size ? hit / truth.size : 0;
  const exact = new Set(gold.map(([ja, zh]) => ja + '|' + zh));
  const round = value => Math.round(value * 10000) / 10000;
  return {
    pairs: beads.length, links: mine.size, precision: round(precision), recall: round(recall), f1: round(precision + recall ? 2 * precision * recall / (precision + recall) : 0),
    exactPairs: beads.filter(([ja, zh]) => exact.has(ja + '|' + zh)).length,
    wrong: beads.filter(([ja, zh]) => ja.some(i => zh.some(j => !truth.has(i + ':' + j)))),
    missed: gold.filter(([ja, zh]) => ja.some(i => zh.some(j => !mine.has(i + ':' + j)))),
  };
}
function evaluate(ja, zh, gold) {
  const beads = alignUnits(ja, zh).beads.filter(bead => bead.sure);
  const tiers = {};
  for (const bead of beads) tiers[bead.tier] = (tiers[bead.tier] || 0) + 1;
  return { ...score(beads.map(bead => [bead.ja, bead.zh]), gold), tiers, beads };
}

function main(argv) {
  const has = flag => argv.includes(flag);
  const value = flag => { const at = argv.indexOf(flag); return at >= 0 ? argv[at + 1] : ''; };
  const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
  const print = (name, result) => console.log(`${name}  配出 ${result.pairs} 对 · 连线 ${result.links} · 准确率 ${result.precision} · 召回率 ${result.recall} · F1 ${result.f1} · 和金标准一模一样的 ${result.exactPairs} 对 · 有错连线的 ${result.wrong.length} 对 · ${JSON.stringify(result.tiers)}`);
  const listErrors = (result, describe) => {
    console.log('  有错连线的：');
    for (const [ja, zh] of result.wrong) console.log('    ' + describe(ja, zh));
    console.log('  金标准里没配全的：');
    for (const [ja, zh] of result.missed) console.log('    ' + describe(ja, zh));
  };
  if (!has('--text')) {
    for (const name of fs.readdirSync(FIXTURES).filter(file => file.endsWith('.json')).sort()) {
      const fixture = loadFixture(path.join(FIXTURES, name));
      const strip = has('--no-gloss') ? withoutGlosses : list => list;
      const result = evaluate(strip(fixture.ja), strip(fixture.zh), fixture.gold);
      print(name.replace(/\.json$/, '') + (has('--no-gloss') ? '（无辞书）' : ''), result);
      if (has('--errors')) listErrors(result, (ja, zh) => `日文 ${ja.join(',')} ↔ 中文 ${zh.join(',')}`);
    }
    return;
  }
  const at = argv.indexOf('--text');
  const glosses = value('--gloss') ? read(value('--gloss')) : null;
  const ja = units(read(argv[at + 1]), 'ja', glosses ? { glossOf: text => glosses[text] } : {});
  const zh = units(read(argv[at + 2]), 'zh');
  lexicon(ja, zh);
  const cut = text => { const plain = text.trim().replace(/\s+/g, ' '); return plain.length > 44 ? plain.slice(0, 43) + '…' : plain; };
  const describe = (list, zhList) => `${list.map(i => `J${i} ${cut(ja[i].text)}`).join(' / ')} ⇔ ${zhList.map(j => `Z${j} ${cut(zh[j].text)}`).join(' / ')}`;
  const gold = value('--gold') ? read(value('--gold')) : null;
  const result = evaluate(ja, zh, gold || []);
  if (gold) { print('正文', result); if (has('--errors')) listErrors(result, describe); }
  if (has('--show')) {
    /* 按日文顺序列出每一对；没配上的中文句（+）排在它前面最近一句配上的中文后面 */
    const place = new Map();
    for (const bead of result.beads) for (const j of bead.zh) place.set(j, bead.ja.at(-1));
    let last = -1;
    const rows = result.beads.map(bead => ({ key: bead.ja[0], line: `${bead.tier.padEnd(8)} ${bead.ja.join(',')}|${bead.zh.join(',')} :: ${describe(bead.ja, bead.zh)}` }));
    const paired = new Set(result.beads.flatMap(bead => bead.ja));
    ja.forEach((unit, i) => { if (!paired.has(i)) rows.push({ key: i, line: `-        ${i}| :: J${i} ${cut(unit.text)}` }); });
    zh.forEach((unit, j) => {
      if (unit.gap) return;
      if (place.has(j)) { last = Math.max(last, place.get(j)); return; }
      rows.push({ key: last + 0.5 + j * 1e-5, line: `+        |${j} :: Z${j} ${cut(unit.text)}` });
    });
    for (const row of rows.sort((a, b) => a.key - b.key)) console.log(row.line);
  }
  if (value('--make')) {
    if (!gold) throw Error('--make 需要 --gold');
    const fixture = {
      source: value('--source'),
      note: '只有对齐用的线索，没有正文。一句 = [长度, 种类+句末语气, 第几段, 标记, 哈希过的记号, 哈希过的专名]；gold 是人工标注的 [[日文句序号…],[中文句序号…]]',
      ja: compact(ja, zh, 'ja'), zh: compact(zh, ja, 'zh'), gold,
    };
    fs.writeFileSync(value('--make'), JSON.stringify(fixture) + '\n');
    const check = loadFixture(value('--make'));
    print('夹具（线索）', evaluate(check.ja, check.zh, check.gold));
  }
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { evaluate, score, loadFixture, withoutGlosses, FIXTURES };
