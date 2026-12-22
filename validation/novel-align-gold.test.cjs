// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 网文日中对照的金标准：無職転生 - 異世界行ったら本気だす -（无职转生）第十一話、第十二話（成为小说家吧网络版 ↔ 中文配对来源书籍版译文），
   人工逐句标注的「日文第几句 ↔ 中文第几句」。夹具（validation/fixtures/novel-align）只存对齐用的线索，不存正文。
   评测脚本和指标的算法见 tools/novel-align-eval.cjs（node tools/novel-align-eval.cjs 直接出这里用的数字）。

   2026-12-08 实测（金标准上的连线准确率 / 召回率）：
                         第十一話          第十二話
     改之前的对齐器       0.896 / 0.682     0.817 / 0.618   （另有藏起来的重复段落混进汉化）
     现在，有本地辞书     0.981 / 0.965     0.986 / 0.924
     现在，没有本地辞书   0.963 / 0.898     0.972 / 0.859
   下面的门槛留了一点余量；改对齐器让数字掉到门槛以下就是退步。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { evaluate, loadFixture, withoutGlosses, FIXTURES } = require('../tools/novel-align-eval.cjs');

const chapters = fs.readdirSync(FIXTURES).filter(name => name.endsWith('.json')).sort();

test('金标准夹具只有线索，没有正文', () => {
  assert.deepEqual(chapters, ['n9669bk-12.json', 'n9669bk-13.json']);
  for (const name of chapters) {
    const raw = JSON.parse(fs.readFileSync(path.join(FIXTURES, name), 'utf8'));
    const body = JSON.stringify([raw.ja, raw.zh]);
    assert.ok(!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(body), name + ' 的句子里不该有文字');
    assert.ok(raw.gold.length > 300 && raw.ja.length > 400 && raw.zh.length > 380);
  }
});

for (const name of chapters) {
  test(`${name}：有本地辞书时，配出来的连线 96.5% 以上是对的，金标准的连线找回九成以上`, () => {
    const fixture = loadFixture(path.join(FIXTURES, name));
    const result = evaluate(fixture.ja, fixture.zh, fixture.gold);
    assert.ok(result.precision >= 0.965, `准确率 ${result.precision}`);
    assert.ok(result.recall >= 0.91, `召回率 ${result.recall}`);
    /* 同一句只进一对 */
    for (const side of ['ja', 'zh']) {
      const used = result.beads.flatMap(bead => bead[side]);
      assert.equal(new Set(used).size, used.length, side + ' 有句子用了两次');
    }
  });

  test(`${name}：没有本地辞书（只靠汉字、数字、专名和内置词表）也过 95% / 85%`, () => {
    const fixture = loadFixture(path.join(FIXTURES, name));
    const result = evaluate(withoutGlosses(fixture.ja), withoutGlosses(fixture.zh), fixture.gold);
    assert.ok(result.precision >= 0.95, `准确率 ${result.precision}`);
    assert.ok(result.recall >= 0.85, `召回率 ${result.recall}`);
  });
}

test('两话配错了（第十二話的原文对第十一話的汉化）：几乎什么都不配', () => {
  const ja = loadFixture(path.join(FIXTURES, 'n9669bk-13.json')).ja;
  const zh = loadFixture(path.join(FIXTURES, 'n9669bk-12.json')).zh;
  const paired = evaluate(ja, zh, []).beads.flatMap(bead => bead.ja).length;
  assert.ok(paired / ja.length < 0.2, `${paired} / ${ja.length} 句被配上`);
});
