// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
let chromium;
try { ({chromium} = require('./helpers/playwright.cjs')); } catch {}
test('review intervals stay below their rating and long deck names leave room for progress', {skip:!chromium}, async t => {
  const browser = await chromium.launch({channel:'msedge', headless:true});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:1024,height:640},reducedMotion:'reduce'});
  const buttons = ['重来','困难','良好','简单'].map((label,i) =>
    `<button class="anki-rating rating-${i+1}"><strong>${label}</strong><small>${i+1} 天</small><kbd>${i+1}</kbd></button>`).join('');
  await page.setContent(`<main class="main review-page"><section class="anki-hud">
   <div class="anki-hud-block" data-hud="progress"><div class="anki-hud-progress hud-content"><span class="anki-hud-deck">${'日本語の長いデッキ名'.repeat(12)}</span><b>已复习 26 张</b></div></div>
   <div class="anki-hud-block" data-hud="controls"><div class="review-controls hud-content" data-controls>${buttons}</div></div>
  </section></main>`);
  await page.addStyleTag({path:path.resolve(__dirname,'../web/anki-layout.css')});
  await page.addStyleTag({content:'.anki-hud{height:620px;background:#231e22}.anki-hud-block{left:24px;top:28px}.anki-hud-block[data-hud=controls]{top:110px}'});
  await page.evaluate(()=>Promise.all(document.getAnimations().map(a=>a.finished)));
  const result=await page.evaluate(()=>{
    const deck=document.querySelector('.anki-hud-deck'), b=deck.nextElementSibling;
    const ratings=[...document.querySelectorAll('.anki-rating')].map(button=>{
      const [name,interval,key]=Array.from(button.children,n=>n.getBoundingClientRect());
      return {width:button.offsetWidth,stacked:interval.top>=name.bottom-1,clear:key.left>=name.right};
    });
    return {ratings,fits:deck.scrollWidth>deck.clientWidth && b.clientWidth>=b.scrollWidth-1 && b.getBoundingClientRect().right<innerWidth};
  });
  assert.ok(result.fits, 'the count remains on screen');
  assert.ok(result.ratings.every(r=>r.stacked && r.clear));
  assert.equal(new Set(result.ratings.map(r=>r.width)).size,1);
});
