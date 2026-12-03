// SPDX-License-Identifier: GPL-3.0-or-later
/* 点「仰付」查出「被仰付」（店主，书架里的青空文库）：旧的黑金点读卡片拿在线词典的结果做包含匹配，
   词条的写法包含点到的词、或者被它包含，都算查到，于是「仰付」命中了「被仰付」。
   书架、漫画、日报的点读换成阅读层的点读框以后（web/lookup-host.js），词的边界由 lookup_at_position 按分词定，
   阅读页自己不再挑词条。这里守住这一点：阅读页里不能再有按包含关系挑词条的代码。 */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const web = path.join(__dirname, '..', 'web');
const unified = fs.existsSync(path.join(web, 'lookup-host.js'));

test('阅读页不再按「互相包含」挑词条：点「仰付」不会命中「被仰付」', { skip: !unified && '点读框还没统一（旧卡片随那次改动一起删除）' }, () => {
  /* 旧卡片的判据：q.includes(spelling) || spelling.includes(q)，读音同理 */
  const contains = /\b(?:q|query|word)\.includes\((?:sp|spelling|rd|reading)\)|\b(?:sp|spelling|rd|reading)\.includes\((?:q|query|word)\)/;
  for (const file of ['daily-view.js', 'novel-web.js', 'novel-reader.js', 'novel-comic.js', 'novel-pdf-reader.js', 'lookup-host.js']) {
    const source = fs.readFileSync(path.join(web, file), 'utf8');
    assert.doesNotMatch(source, contains, file + ' 里还有按包含关系挑词条的代码');
    assert.doesNotMatch(source, /api\('dictionary',\s*\{[^}]*source/, file + ' 还在自己查在线词典挑词条');
  }
  /* 点读的词由阅读层按位置查：阅读页只交「这句话、第几个字」 */
  assert.match(fs.readFileSync(path.join(web, 'reader', 'modules', 'selection.js'), 'utf8'), /b\.lookupAt=async[\s\S]{0,400}?lookup_at_position/);
  assert.match(fs.readFileSync(path.join(web, 'lookup-host.js'), 'utf8'), /h\.word\(\{ text, position/);
});

test('旧判据确实会把「仰付」配到「被仰付」（说明为什么要删）', () => {
  const flat = v => String(v || '').replace(/[\s・ー\-]/g, '');
  const fits = (query, entry) => { const q = flat(query), sp = flat(entry.spelling); return !!sp && (sp === q || [...sp].length >= 2 && (q.includes(sp) || sp.includes(q))); };
  assert.equal(fits('仰付', { spelling: '被仰付' }), true);
});
