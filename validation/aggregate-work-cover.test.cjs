// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 店主截图：库里搜下载源，「白光のヴァルーシア」和 WHITE ALBUM2 的作品分组没有预览图，黄雷のガクトゥーン 有。
   A work block whose sources carry no picture asks detail_banner (format download) by the work's title, the same lookup
   the library's download rows use. Two works fell through: VNDB names 白光のヴァルーシア with its subtitle, so the
   catalogue match failed; WHITE ALBUM2 is matched but has no Steam release, and only Steam art was looked for. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const JPEG = Uint8Array.of(255, 216, 255, 224, 0, 16, 74, 70, 73, 70);
/* VNDB's answers as recorded on 2026-12-19, cut to the fields asked */
const SEARCH = {
  '白光のヴァルーシア': [{ id:'v2390', title:'Hikari no Valusia ~What a beautiful hopes~', alttitle:'白光のヴァルーシア ～What a beautiful hopes～',
    aliases:['HnV','Valusia of Shinewhite','Hikari no Valcia','白光的伐魯希亞'], titles:[{ title:'白光のヴァルーシア ～What a beautiful hopes～' }, { title:'白光的伐鲁希亚' }] }]
};
const COVERS = { v2390:'https://t.vndb.org/cv/12/2390.jpg', v7771:'https://t.vndb.org/cv/77/7771.jpg' };

function stub() {
  const asked = [];
  const fetch = async (url, options = {}) => {
    asked.push(url);
    if (url === 'https://api.vndb.org/kana/vn') {
      const { filters } = JSON.parse(options.body);
      if (filters[0] === 'search') return Response.json({ more:false, results:SEARCH[filters[2]] || [] });
      const ids = filters[0] === 'id' ? [filters[2]] : filters.slice(1).map(f => f[2]);
      return Response.json({ more:false, results:ids.filter(id => COVERS[id]).map(id => ({ id, title:id, image:{ url:COVERS[id], sexual:0, violence:0 } })) });
    }
    /* neither work has a Steam release */
    if (url === 'https://api.vndb.org/kana/release') return Response.json({ more:false, results:[{ id:'r1', title:'DL', official:true, extlinks:[] }] });
    if (Object.values(COVERS).includes(url)) return new Response(JPEG, { headers:{ 'content-type':'image/jpeg' } });
    return new Response('', { status:404 });
  };
  return { fetch, asked };
}

test('作品分组没有源自带的图时，白光のヴァルーシア 和 WHITE ALBUM2 也有封面', async t => {
  const { banner } = require('../services/detail-banner.cjs');
  const { rememberPublicWork } = require('../services/work-store.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'work-cover-'));
  t.after(() => fs.rmSync(root, { recursive:true, force:true }));
  const { fetch, asked } = stub();
  const options = { fetch, findSteam:async () => '' };
  for (const title of ['白光のヴァルーシア', 'WHITE ALBUM2']) {
    rememberPublicWork(title);
    const art = await banner(null, root, { title, format:'download' }, options);
    assert.ok(art, `「${title}」分组没有封面`);
    assert.match(art.mime, /^image\/(jpeg|png|webp)$/);
    assert.deepEqual([...Buffer.from(art.data, 'base64').subarray(0, 3)], [255, 216, 255], `「${title}」分组的封面不是图片`);
  }
  assert.ok(asked.includes(COVERS.v2390) && asked.includes(COVERS.v7771));
});

test('VNDB 评为成人的封面不拿来当分组封面', async t => {
  const { banner } = require('../services/detail-banner.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'work-cover-'));
  t.after(() => fs.rmSync(root, { recursive:true, force:true }));
  const { fetch } = stub();
  const adult = async (url, options) => {
    const r = await fetch(url, options);
    if (url !== 'https://api.vndb.org/kana/vn' || JSON.parse(options.body).filters[0] === 'search') return r;
    const body = await r.json();
    for (const v of body.results) v.image.sexual = 2;
    return Response.json(body);
  };
  assert.equal(await banner(null, root, { title:'WHITE ALBUM2', format:'download' }, { fetch:adult, findSteam:async () => '' }), null);
});
