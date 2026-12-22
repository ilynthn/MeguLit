// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/source-fixture.cjs');
/* 网文插图（店主 2026-12-06：「直接给我用起来啊」）：
   - 成为小说家吧的挿絵（みてみん，协议相对地址）照常取出；
   - 汉化里的插图按原位置插回对照行，跟在它真正前面的那一段后面，段内独立标点不占行。
   配对来源正文里的插图怎么取、novel_web_image 怎么缓存，随本机签名组件的测试走。不连网。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createFetcher } = require('../services/novel/webnovel/fetch.cjs');
const syosetu = require('../services/novel/webnovel/syosetu.cjs');
const { alignChapter } = require('../services/novel/webnovel/align.cjs');

test('成为小说家吧的挿絵（みてみん）照常取出', () => {
  const body = `<h1 class="p-novel__title">第一話</h1><div class="p-novel__body"><div class="js-novel-text p-novel__text">
    <p id="L1">本文。</p><p id="L2"><a href="//12345.mitemin.net/i99999/" target="_blank"><img src="//12345.mitemin.net/userpageimage/viewimagebig/icode/i99999/" alt="挿絵(By みてみん)" border="0"></a></p><p id="L3">続き。</p></div></div>`;
  const { blocks } = syosetu.parseChapter(body);
  assert.deepEqual(blocks.map(block => block.t), ['p', 'img', 'p']);
  assert.equal(blocks[1].src, 'https://12345.mitemin.net/userpageimage/viewimagebig/icode/i99999/');
});

test('汉化里的插图插回原位置：跟在它前面那段汉化所在的行后面', () => {
  const ja = [{ t: 'p', text: '朝の光が窓から差し込んだ。' }, { t: 'p', text: '彼女は小さな声で言った。' }, { t: 'p', text: '扉を開けた。' }];
  const zh = [{ t: 'img', src: 'https://img3.img-a.invalid/a.jpg' }, { t: 'p', text: '清晨的阳光从窗户照进来。' }, { t: 'p', text: '她小声说道。' },
    { t: 'img', src: 'https://img3.img-a.invalid/b.jpg' }, { t: 'img', src: 'https://img3.img-a.invalid/c.jpg' }, { t: 'p', text: '推开了门。' }];
  const { rows } = alignChapter(ja, zh);
  const shape = rows.map(row => row.t === 'img' ? row.src.slice(-5) : row.zh?.[0] || row.ja?.text);
  assert.deepEqual(shape, ['a.jpg', '清晨的阳光从窗户照进来。', '她小声说道。', 'b.jpg', 'c.jpg', '推开了门。']);
  assert.ok(rows.filter(row => row.t === 'img').every(row => row.side === 'zh'));
});

function fixture(t, pages, root = '') {
  if (!root) {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-novel-web-img-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  }
  const seen = [];
  const transport = async (url, options) => {
    seen.push({ url, referer: options.headers?.Referer, encoding: options.encoding || 'utf8' });
    const hit = pages[url];
    if (!hit) return { status: 404, body: 'not found' };
    if (Buffer.isBuffer(hit)) return { status: 200, body: hit.toString(options.encoding || 'utf8') };
    return { status: 200, body: hit };
  };
  const fetcher = createFetcher({ root, transport, sleep: async () => {} });
  return { root, seen, options: { fetcher, proxy: '' } };
}

test('同一句汉化出现两次时，插图跟着它真正前面那一段（按段落序号，不按文字）', () => {
  const ja = [{ t: 'p', text: 'うん。' }, { t: 'p', text: '図書館に行こう。' }, { t: 'p', text: 'うん。' }, { t: 'p', text: '扉を開けた。' }];
  const zh = [{ t: 'p', text: '嗯。' }, { t: 'p', text: '去图书馆吧。' }, { t: 'p', text: '嗯。' }, { t: 'img', src: 'https://img3.img-a.invalid/x.jpg' }, { t: 'p', text: '推开了门。' }];
  const { rows } = alignChapter(ja, zh);
  const at = rows.findIndex(row => row.t === 'img');
  assert.equal(rows[at - 1].ja?.text, 'うん。', '图前面是第二个「嗯。」那一行');
  assert.equal(rows.slice(0, at).filter(row => row.zh?.includes('嗯。')).length, 2, '两个「嗯。」都在图前面');
  assert.equal(rows[at + 1].zh?.[0], '推开了门。');
});

test('段内独立标点不占译文行，随后插图仍紧跟最后一句汉化', () => {
  const src = 'https://img3.img-a.invalid/galaxy.jpg';
  const p = text => ({ t: 'p', text });
  for (const separator of ['……。', '']) {
    const ja = [p('山頂に着いた。' + separator + '銀河を見た。'), p('天文台に戻った。')];
    const zh = [p('到了山顶。' + separator + '看到了银河。'), { t: 'img', src }, p('回到天文台。')];
    const { rows } = alignChapter(ja, zh);
    /* 只有标点的一截跟着前一句，不单独占一行 */
    assert.deepEqual(rows.flatMap(row => row.t === 'img' ? [row.src] : row.zh), [
      '到了山顶。' + separator, '看到了银河。', src, '回到天文台。',
    ]);
  }
});

