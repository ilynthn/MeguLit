// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {findBrowser, launch} = require('../services/cardinal/cdp.cjs');
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
const {profileFor} = require('../core/profiles/index.cjs');

const web = path.join(__dirname, '..', 'web');

async function openReader(t) {
  const browser = await launch({viewport:{width:1920,height:1080}});
  t.after(() => browser.close());
  const {page} = browser;
  const types = {'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.woff2':'font/woff2','.json':'application/json'};
  page.route(url => {
    const u = new URL(url);
    const file = path.join(web, decodeURIComponent(u.pathname));
    if (u.host !== 'tauri.localhost' || !file.startsWith(web + path.sep)) return 'abort';
    const exists = fs.existsSync(file) && fs.statSync(file).isFile();
    return {status:exists || path.basename(file) === 'local-font.js' ? 200 : 404,
      body:exists ? fs.readFileSync(file) : '', headers:{'content-type':types[path.extname(file)] || 'application/octet-stream'}};
  });
  await page.addInitScript(() => {
    const callbacks = [];
    window.__TAURI_INTERNALS__ = {
      transformCallback:fn => callbacks.push(fn) - 1,
      invoke:async (cmd, args) => {
        if (cmd === 'plugin:event|listen' && args.event === 'reader-event')
          window.sendReader = payload => callbacks[args.handler]({payload});
        if (args?.request?.action === 'home') return {games:[], preferences:{}};
        if (args?.request?.action === 'reader_bootstrap') return {engines:[], native:{}};
        return {replies:[]};
      }
    };
  });
  await openAppPage(page, 'reader', 'http://tauri.localhost/reader/index.html');
  return page;
}

// Reference coordinates from a 4:3 game in a 16:9 client. The fixtures use original text of the same lengths.
const area = {client:[1280,960],x:188,y:672,w:884,h:220};
function profile(fit, region=area) {
  return profileFor({exe:'fixture.exe',officialGame:{placement:{dialogueArea:region}},
    official:fit == null ? {} : {placement:{fitDialogueArea:fit}}});
}

test('fitting a reference area is a version setting that defaults off', () => {
  const {layerOf,clean} = require('../core/profiles/domains.cjs');
  assert.equal(profile().placement.fitDialogueArea, false);
  assert.equal(layerOf('placement.fitDialogueArea'), 'version');
  assert.equal(profile(true).placement.fitDialogueArea, true);
  assert.deepEqual(clean({placement:{fitDialogueArea:1}}).rejected, ['placement.fitDialogueArea']);
});

async function replay(page, sequence, profile, {full=true,count=23,autoScale=true}={}) {
  const start = '春夏秋冬'[sequence%4] + 'の風に揺れる木々を眺めながら';
  const jp = count === 23 ? start+'家まで歩いてた。' : count === 30 ? start+'川沿いの小道をゆっくり歩いた。' :
    '「'+start+'川沿いの小道を家までゆっくり歩いてきた」';
  assert.equal(jp.length,count);
  const zh = count === 36 ? '春天的风吹动树梢，我沿着河边的小路走了很久\n慢慢地就走到家了。' : '风吹过树梢，我沿着河边的小路走着。';
  await page.evaluate(({profile,full,jp,sequence,autoScale}) => {
    const b = window.__megulitChinese;
    b.localTokenize = async () => [];
    window.__megulitMode.set('translation');
    window.sendReader({gameProfile:profile});
    b.galLayout({clientX:full?0:170,clientY:full?0:50,clientWidth:full?1920:1280,clientHeight:full?1080:960,
      readerX:full?324:386,readerY:full?798:759,readerWidth:full?1152:768,readerHeight:full?225:200,surfaceWidth:1920,surfaceHeight:1080});
    b.galStatus({bound:true,interfaceMode:'translation',hookActive:true,dialogVisible:true});
    b.applyGalPreferences({typewriter:false,display:'bilingual',translationInline:false,furigana:true,autoScale,
      japaneseSize:29.8,translationSize:29.8,paddingX:0,paddingY:0,width:60,x:16.875,y:709/960*100},{persist:false});
    window.sendReader({type:'textPlaceMode',on:true,game:profile.gameKey});
    window.sendReader({hookSource:jp,hookRubyDict:{風:'かぜ',揺:'ゆ',木々:'きぎ'},hookSequence:sequence,hookSourceOrigin:'live',hookActive:true});
  },{profile,full,jp,sequence,autoScale});
  await page.waitForFunction(text => window.__megulitChinese.current === text && document.querySelector('.megulit-hook-reader .char-token'), jp);
  await page.evaluate(() => window.__megulitChinese.prepareRuby(document.querySelector('.megulit-hook-reader .sentence-text')));
  await page.evaluate(([jp,zh]) => window.__megulitChinese.deliverBackfill(jp,zh,'patch',{target:'zh'}),[jp,zh]);
  await page.waitForFunction(zh => document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent === zh, zh);
  return page.evaluate(async ({full,count}) => {
    await document.fonts.ready;
    for (let i=0;i<3;i++) await new Promise(requestAnimationFrame);
    const win = document.querySelector('.megulit-hook-reader');
    const jp = win.querySelector('.sentence-text'), cn = win.querySelector('.megulit-cn-output');
    const box = el => {
      const r = el.getBoundingClientRect(), x = full?240:170, y = full?0:50;
      return [r.left-x,r.top-y,r.right-x,r.bottom-y].map(v => Math.round(v/(full?1.125:1)));
    };
    const cells = [...jp.querySelectorAll('.char-token')].map(box);
    const [ax,ay] = count === 23 ? [1014,724] : count === 30 ? [368,769] : [606,769];
    const hit = [...cells,box(cn)].filter(([x,y,r,b]) => x<ax+15 && r>ax-15 && y<ay+15 && b>ay-15);
    return {size:parseFloat(getComputedStyle(jp).fontSize),translation:parseFloat(getComputedStyle(cn).fontSize),
      count:cells.length,ruby:jp.querySelectorAll('[data-megulit-reading]').length,first:cells[0],last:cells.at(-1),cn:box(cn),hit,
      clipped:cn.scrollHeight>cn.clientHeight+1};
  },{full,count});
}

test('dialogue text follows the reference canvas and leaves room for the game controls', {skip:!findBrowser()}, async t => {
  const page = await openReader(t);
  let sequence = 0;
  for (const full of [false,true]) for (const count of [23,30,36]) {
    await t.test((full?'1920 × 1080':'1280 × 960')+' / '+count, async t => {
      const r = await replay(page, ++sequence, profile(true), {full,count});
      t.diagnostic(JSON.stringify(r));
      assert.equal(r.count,count);
      assert.equal(r.ruby,3);
      assert.deepEqual(r.hit,[], 'the native advance marker must remain clear');
      assert.ok(Math.abs(r.size-(full?33.525:29.8)) < .01);
      assert.equal(r.first[1] === r.last[1],count === 23);
      assert.ok(r.first[1]>=690 && r.cn[1]>=r.last[3], 'keep name, dialogue and translation separate');
      assert.ok(r.cn[3]<=892 && !r.clipped, 'the complete translation fits before the buttons');
      assert.ok(r.translation>=.6*r.size);
    });
  }
  await t.test('manual scaling, a disabled switch and a missing reference canvas', async () => {
    assert.equal((await replay(page, ++sequence, profile(true), {autoScale:false})).size,29.8);
    assert.equal((await replay(page, ++sequence, profile(false))).size,44.7);
    const {client,...unscaled} = area;
    assert.equal((await replay(page, ++sequence, profile(true,unscaled))).size,44.7);
  });
});

test('a fitted message window keeps Japanese and readings below the native name', {skip:!findBrowser()}, async t => {
  const page=await openReader(t);
  const client=[1280,720], dialogueArea={client,x:140,y:596,w:850,h:124};
  const speakerArea={client,x:282,y:561,w:490,h:33};
  let sequence=0;
  async function show(rows,{full=false,fit=true,plate=speakerArea,manual=false}={}) {
    const profile=profileFor({exe:'fixture.exe',officialGame:{placement:{dialogueArea}},
      official:{placement:{messageWindow:true,fitDialogueArea:fit,speakerArea:plate}}});
    const jp=['「ほら、今日は晴れたよ。','　ゆっくり歩こう。','　向こうの丘まで行こうよ。」'].slice(0,rows).join('\n');
    const zh='今天天晴了。\n慢慢走吧。\n一起去那边的小山。';
    await page.evaluate(({profile,full,jp,sequence,manual})=>{
      const b=window.__megulitChinese;
      b.localTokenize=async()=>[];
      window.__megulitMode.set('translation');
      window.sendReader({gameProfile:profile});
      b.galLayout({clientX:full?0:318,clientY:full?0:45,clientWidth:full?1920:1280,clientHeight:full?1080:720,
        readerX:full?324:534,readerY:full?821:592,readerWidth:full?1152:768,readerHeight:full?216:144,surfaceWidth:1920,surfaceHeight:1080});
      b.galStatus({bound:true,interfaceMode:'translation',hookActive:true,dialogVisible:true});
      b.applyGalPreferences({typewriter:false,display:'bilingual',translationInline:false,furigana:true,
        autoScale:true,japaneseSize:34,translationSize:30,width:60,lineHeight:null,sizeSource:manual?'user':''},{persist:false});
      window.sendReader({type:'textPlaceMode',on:true,game:profile.gameKey});
      window.sendReader({hookSource:jp,hookRubyDict:{晴:'は',丘:'おか'},hookSequence:sequence,hookSourceOrigin:'live',hookActive:true});
    },{profile,full,jp,manual,sequence:++sequence});
    await page.waitForFunction(text=>window.__megulitChinese.current===text&&document.querySelector('.megulit-hook-reader .char-token'),jp);
    await page.evaluate(()=>window.__megulitChinese.prepareRuby(document.querySelector('.megulit-hook-reader .sentence-text')));
    await page.evaluate(([jp,zh])=>window.__megulitChinese.deliverBackfill(jp,zh,'patch',{target:'zh'}),[jp,zh]);
    await page.waitForFunction(zh=>document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent===zh,zh);
    const result=await page.evaluate(async full=>{
      await document.fonts.ready;
      for(let i=0;i<3;i++)await new Promise(requestAnimationFrame);
      const win=document.querySelector('.megulit-hook-reader'),source=win.querySelector('.sentence-text');
      const cells=[...source.querySelectorAll('.char-token')].filter(c=>c.textContent.trim()).map(c=>c.getBoundingClientRect());
      const readings=[...source.querySelectorAll('[data-megulit-reading]')].map(c=>{
        const style=getComputedStyle(c,'::before');
        return c.getBoundingClientRect().top+parseFloat(style.top)+new DOMMatrixReadOnly(style.transform).f;
      });
      const y=n=>(n-(full?0:45))/(full?1.5:1);
      return {size:parseFloat(getComputedStyle(source).fontSize),count:cells.length,readings:readings.length,
        rows:new Set(cells.map(c=>c.top)).size,top:y(Math.min(...readings,...cells.map(c=>c.top))),
        bottom:y(Math.max(...cells.map(c=>c.bottom))),translationTop:y(win.querySelector('.megulit-cn-output').getBoundingClientRect().top),
        translationBottom:y(win.querySelector('.megulit-cn-output').getBoundingClientRect().bottom)};
    },full);
    assert.equal(result.count,jp.replace(/\s/g,'').length);
    assert.equal(result.rows,rows);
    assert.equal(result.readings,rows===3?2:1);
    return result;
  }
  for(const full of [false,true])for(const rows of [3,2,1]){
    const r=await show(rows,{full});
    /* 2026-12-15 (owner: 「全部游戏都应该这样啊」): the translation stays under its Japanese; in the window, where the box leaves no row
       under it, on the monitor below the window. Only full screen, with no row under it on the screen either, is it above the name */
    if(full)assert.ok(r.top>=594&&r.bottom<=720&&r.translationBottom<=561,JSON.stringify(r));
    else assert.ok(r.top>=594&&r.bottom<=720&&r.translationTop>=r.bottom-1&&r.translationBottom<=1080-45,JSON.stringify(r));
    if(rows===1)assert.equal(r.size,full?51:34,'the next short line returns to its own size');
  }
  assert.equal((await show(3,{fit:false})).size,34);
  assert.equal((await show(3,{plate:null})).size,34);
  assert.equal((await show(3,{plate:{...speakerArea,x:1020,w:220}})).size,34);
  assert.equal((await show(3,{manual:true})).size,34);
});
