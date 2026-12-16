// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-16 学习统计: each key figure says how it moved against the period before, in the reader's language; with
   nothing to compare against it says nothing rather than a made-up 100%. */
const test=require('node:test'),assert=require('node:assert/strict');

test('the key figures of 学习统计 compare with the period before',async()=>{
 const {deltaHTML}=await import('../web/statistics-grimoire.js');
 const text=html=>html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
 assert.equal(text(deltaHTML(150,100,'month','zh')),'↑ 50% 比上月');
 assert.equal(text(deltaHTML(25,100,'week','zh')),'↓ 75% 比上周');
 assert.equal(text(deltaHTML(100,100,'day','zh')),'持平 比昨天');
 assert.equal(text(deltaHTML(30,20,'year','ja')),'↑ 50% 前年比');
 assert.equal(text(deltaHTML(10,20,'month','en')),'↓ 50% vs last month');
 assert.match(deltaHTML(150,100,'month','zh'),/class="stg-delta up"/);
 assert.match(deltaHTML(50,100,'month','zh'),/class="stg-delta down"/);
 for(const before of [0,undefined,null])assert.equal(deltaHTML(80,before,'month','zh'),'','nothing to compare with');
});
