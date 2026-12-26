// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {launch, findBrowser} = require('../services/cardinal/cdp.cjs');
const {startWeb} = require('./library-views-perf.cjs');
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
const {profileFor} = require('../core/profiles/index.cjs');

const disc = profileFor({engine:'unity', exe:'SEIFUKU3.exe',
  exeSha256:'6ea5057778ca3b2e1b87af7249a4ec18009726345d7398bc9f38959c5a359faf'});
// combined-1203c, 1600 × 900 game at (160,101). In frame 7 the game's name has already advanced.
const frames = [
  {id:2, plate:'芹香', speaker:'芹香', color:'#9f42e2', jp:'「校内撮影久々過ぎるな。別に緊張してなんかないし！」',
    zh:'“好久没在学校里拍戏了，不是特别紧张！”'},
  {id:7, plate:'ゆい', speaker:'古賀', color:'#f05000', jp:'「お疲れさまです。撮影機材の準備が整うまで、\n　みなさんは待機しててくださいね」',
    zh:'“谢谢你们的辛苦，在拍摄设备准备好之前，\n请大家稍等。”'},
];

test('制服カノジョ３（制服女友3）光盘版译文避开游戏姓名框', {skip:!findBrowser()}, async t => {
  const web = await startWeb({call(){}});
  t.after(() => new Promise(resolve => web.close(resolve)));
  const browser = await launch({viewport:{width:1920,height:1080}});
  t.after(() => browser.close());
  const {page} = browser;
  await page.addInitScript(() => {
    window.__TAURI_INTERNALS__ = {
      transformCallback(fn){window.readerEvent = message => fn({payload:message}); return 1;},
      async invoke(cmd, args){
        const r = args?.request;
        if (r?.action === 'home') return {preferences:{language:'zh',themeMode:'dark'},games:[]};
        if (r?.action === 'reader_bootstrap') return {engines:[],native:{}};
        return {replies:[]};
      },
    };
  });
  await openAppPage(page, 'reader', 'http://127.0.0.1:'+web.address().port+'/reader/index.html');
  await page.evaluate(profile => {
    const b = window.__megulitChinese;
    b.localTokenize = async () => [];
    window.__megulitMode.set('translation');
    b.galLayout({readerX:480,readerY:785,readerWidth:960,readerHeight:216,clientX:160,clientY:101,clientWidth:1600,clientHeight:900,workBottom:1032});
    window.readerEvent({type:'hook',gameProfile:profile,bound:true,hookActive:true,dialogVisible:true,interfaceMode:'translation'});
    b.applyGalPreferences({japaneseSize:34,translationSize:30,sizeSource:'user',autoScale:true,x:20,y:76,width:60,height:24,
      paddingX:20,paddingY:10,gap:-2,translationWidth:75,rubyScale:.55,rubyOffsetY:3,furigana:true,typewriter:false,
      translationAutoShrink:true,translationAutoPlace:true,translationInline:false,japaneseSpacingPx:0,style:'classic',chineseFont:'notoSansSC'}, {persist:false});
    document.documentElement.style.background = '#466174';
    // The outlined name ink in both screenshots starts at client (312,673), independent of the Seed under test.
    const plate = document.createElement('span');
    plate.id = 'game-name';
    plate.style.cssText = 'position:fixed;left:472px;top:774px;font:bold 37px/40px sans-serif;color:#9f42e2;-webkit-text-stroke:3px white;paint-order:stroke fill;pointer-events:none';
    document.body.prepend(plate);
  }, disc);

  let sequence = 0;
  async function display(frame) {
    await page.evaluate(([f,seq]) => {
      const plate = document.getElementById('game-name');
      plate.textContent = f.plate; plate.style.color = f.plate === 'ゆい' ? '#cf445a' : f.color;
      window.readerEvent({type:'hook',hookActive:true,dialogVisible:true,hookSequence:seq,hookSourceOrigin:'live',
        hookSource:f.jp,hookSpeaker:f.speaker,hookUseSpeakerColors:true,hookSourceColors:[{start:0,end:f.jp.length,color:f.color}],
        hookRubyDict:{'久々':'ひさびさ','疲':'つか','撮影機材':'さつえいきざい','準備':'じゅんび','整':'ととの','待機':'たいき'}});
    }, [frame,++sequence]);
    await page.waitForFunction(jp => window.__megulitChinese.current === jp && document.querySelector('.megulit-hook-reader .char-token'), frame.jp);
    const pending = await page.evaluate(async () => {
      const jp = document.querySelector('.megulit-hook-reader .sentence-text');
      await window.__megulitChinese.prepareRuby(jp);
      await document.fonts.ready;
      for (let i=0;i<4;i++) await new Promise(requestAnimationFrame);
      const r = jp.querySelector('.char-token').getBoundingClientRect();
      return [r.left,r.top];
    });
    await page.evaluate(f => window.__megulitChinese.deliverBackfill(f.jp,f.zh,'better',{target:'zh',source:'machine'}), frame);
    await page.waitForFunction(zh => document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent === zh, frame.zh);
    const bounds = await page.evaluate(async () => {
      for (let i=0;i<4;i++) await new Promise(requestAnimationFrame);
      const win = document.querySelector('.megulit-hook-reader'), jp = win.querySelector('.sentence-text'), cn = win.querySelector('.megulit-cn-output');
      const glyph = jp.querySelector('.char-token').getBoundingClientRect(), rect = cn.getBoundingClientRect();
      return {first:[glyph.left,glyph.top],jpTop:jp.getBoundingClientRect().top,jpBottom:jp.getBoundingClientRect().bottom,
        top:rect.top,bottom:rect.bottom,font:parseFloat(getComputedStyle(cn).fontSize),plateTop:document.getElementById('game-name').getBoundingClientRect().top};
    });
    assert.ok(bounds.first.every((v,i)=>Math.abs(v-pending[i])<1),'译文到达时日文首字保持原位');
    return bounds;
  }

  for (const frame of frames) await t.test('第 '+frame.id+' 帧', async t => {
    const b = await display(frame);
    const dir = process.env.MEGULIT_LAYOUT_SHOTS;
    if (dir) {
      const shot = await page.c.send('Page.captureScreenshot',{format:'png',clip:{x:445,y:602,width:1000,height:391,scale:1}});
      fs.writeFileSync(path.join(dir,'frame-'+frame.id+'.png'),Buffer.from(shot.data,'base64'));
    }
    t.diagnostic(JSON.stringify(b));
    assert.ok(Math.abs(b.jpTop-797.5)<1,'日文框上缘与阅读层日志一致');
    assert.equal(b.font,37.5,'上方空间足够，译文使用完整字号');
    assert.ok(b.top>=101 && b.bottom<=b.plateTop,'译文在游戏内，且整行位于名牌上方 '+JSON.stringify(b));
  });
  await t.test('短句下方只剩游戏按钮排时也避开名牌', async () => {
    const b = await display({...frames[0],jp:'「はい！」',zh:'“好！”'});
    const limit = 1001 - 34 * 1.25 * 1.5;
    assert.ok(b.jpBottom + (b.bottom-b.top) > limit, '扣除按钮排后，原字号的一行也放不下');
    assert.ok(b.top>=101 && b.bottom<=b.plateTop && b.font===37.5,JSON.stringify(b));
  });
  await t.test('扣除按钮排仍有完整一行时照常放在日文下方', async () => {
    const size = n => page.evaluate(japaneseSize => {
      const b = window.__megulitChinese;
      b.applyGalPreferences({...b.galPreferences(),japaneseSize},{persist:false});
    }, n);
    // Same game window and nameplate, with less height used by the Japanese.
    await size(24);
    try {
      const b = await display({...frames[0],jp:'「ええ！」',zh:'“嗯！”'});
      const limit = 1001 - 24 * 1.25 * 1.5;
      assert.ok(b.top>=b.jpBottom && b.bottom<=limit && b.font===37.5,JSON.stringify(b));
    } finally {
      await size(34);
    }
  });
  await t.test('其他版本按日文上缘放置译文', async () => {
    const unknown = profileFor({engine:'unity',exe:'SEIFUKU3.exe',exeSha256:'0'.repeat(64)});
    await page.evaluate(profile => window.readerEvent({type:'hook',gameProfile:profile}),unknown);
    const b = await display(frames[0]);
    assert.ok(b.bottom>b.plateTop && Math.abs(b.bottom-(b.jpTop-4))<1,JSON.stringify(b));
  });
});
