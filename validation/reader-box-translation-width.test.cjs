// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* QQ 2026-12-05, ピオフィオーレの晩鐘 -Ricordo-（晚钟物语 -Ricordo-, Artemis IET, v1.4.33): the IET hide leaves no glyph boxes, so the
   line sits in the reader's own box (the measured text box: 60 % of the client, y 76 %). The user: 「中文字幕的范围好小，不像日文可以
   一整行」「中文太长就只在红色区域换行翻译了」, and 「译文换行宽度」 changed nothing. The reader-host log of that session shows every
   translation at the Japanese box's width (971 px of a 1706 px client) whatever was set, two-row lines cut from 40 px to 24 px and the
   three-row line moved above the Japanese. Replays that session's geometry and lines through the whole reader page. */
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
const test = require('node:test'), assert = require('node:assert/strict');
const {launch, findBrowser} = require('../services/cardinal/cdp.cjs');
const {startWeb} = require('./library-views-perf.cjs');

// Lines from the user's reader-host.log (12:33-12:37); the translations are the lengths the cache gave (20-29 Chinese characters).
const lines = [
  ['ブルローネでの仕事は、\nもっと気楽にやっちゃどうだ？','在布鲁罗内的工作，要不要干得更轻松一点？'],
  ['例によって、直属の上司であるあなたの\nサインが必要です。後で目を通してください。','和往常一样，需要身为直属上司的您签字。请稍后过目。'],
  ['ああ、ロッビィ。おまえは経歴からして、\nぴっかぴかのエリートじゃねえか。','啊啊，罗比。从你的履历来看，你可是闪闪发光的精英啊。'],
  ['あなたは……、あなた方はどうか知らないが、\n俺は正義を執行するため、警察官になりました。','你……我不知道你们怎么想，但我是为了执行正义才成为警察的。'],
  ['けどな、ロッビィ……。俺たち警察は、\nどうせマフィアに手出しできねえんだ。','但是啊，罗比……我们警察反正是对黑手党出不了手的。'],
];

test('the reader box takes the user 译文换行宽度 (ピオフィオーレの晩鐘 session geometry)', {skip:!findBrowser()}, async t => {
  const web = await startWeb({call(){}});
  t.after(()=>new Promise(resolve=>web.close(resolve)));
  const browser = await launch({viewport:{width:1706,height:1067}});
  t.after(()=>browser.close());
  const {page} = browser;
  await page.addInitScript(()=>{
    window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{
      const r=args?.request||{};
      if(cmd==='service'&&r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};
      if(cmd==='service'&&r.action==='reader_bootstrap')return {engines:[],native:{}};
      return {replies:[]};
    }};
  });
  await openAppPage(page, 'reader', 'http://127.0.0.1:'+web.address().port+'/reader/index.html');
  /* box: the session's measured text box (x 20, width 60) or, 2026-12-06, the same box widened by the user (文字换行宽度) */
  const setup = (translationWidth,box={x:20,width:60}) => page.evaluate(([translationWidth,box])=>{
    const b=window.__megulitChinese;
    window.__megulitMode.set('translation');
    b.galLayout({readerX:1706*box.x/100,readerY:810.67,readerWidth:1706*box.width/100,readerHeight:256,clientX:0,clientY:0,clientWidth:1706,clientHeight:1067});
    b.galStatus({bound:true,hookActive:true,dialogVisible:true,interfaceMode:'translation'});
    b.applyGalPreferences({japaneseSize:45.33,translationSize:40,sizeSource:'user',autoScale:false,x:box.x,y:76,width:box.width,height:24,
      paddingX:26,paddingY:0,gap:-2,translationWidth,furigana:false,typewriter:false,japaneseFont:'originalGothic',chineseFont:'notoSansSC'},{persist:false});
  },[translationWidth,box]);
  const measure = () => page.evaluate(async()=>{
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const win=document.querySelector('.megulit-hook-reader'),jp=win.querySelector('.sentence-text').getBoundingClientRect(),cn=win.querySelector('.megulit-cn-output');
    const range=document.createRange();range.selectNodeContents(cn);const ink=range.getBoundingClientRect(),cs=getComputedStyle(cn);
    return {jpLeft:jp.left,jpWidth:jp.width,jpBottom:jp.bottom,cnLeft:ink.left,cnRight:ink.right,cnTop:ink.top,cnBottom:ink.bottom,
      rowWidth:win.querySelector('.megulit-cn-row').getBoundingClientRect().width,size:parseFloat(cs.fontSize),base:parseFloat(cs.getPropertyValue('--megulit-gal-cn-size'))};
  });
  const show = async ([jp,zh],i) => {
    await page.evaluate(([hookSource,hookSequence])=>window.__megulitChinese.galStatus({hookActive:true,dialogVisible:true,hookSequence,hookSourceOrigin:'live',hookSource}),[jp,100+i]);
    await page.waitForFunction(text=>window.__megulitChinese.current===text&&document.querySelector('.megulit-hook-reader .char-token'),jp);
    await page.evaluate(([jp,zh])=>window.__megulitChinese.deliverBackfill(jp,zh,'better',{source:'machine',target:'zh'}),[jp,zh]);
    await page.waitForFunction(zh=>document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent===zh,zh);
    return measure();
  };

  /* The width the user set: % of the client, from the Japanese's left edge, inside the client. 2026-12-06 (QQ, たいせつなきみのために、
     ぼくにできるいちばんのこと, reader-box-wrap-one-line.test.cjs): and never past the box's right edge, so in this 60 % box 100 % fills the
     box; a translation wider than the measured box is the box widened (文字换行宽度 96 %, the Japanese keeps its own rows). */
  await setup(100);
  const boxed = await show(lines[0],10);
  assert.ok(Math.abs(boxed.rowWidth-boxed.jpWidth)<1&&boxed.cnRight<=boxed.jpLeft+boxed.jpWidth+.5,'translation fills the box, not past it '+JSON.stringify(boxed));
  await setup(100,{x:2,width:96});
  for (const [i,line] of lines.entries()) {
    const m = await show(line,i);
    t.diagnostic(JSON.stringify({i,...m}));
    assert.ok(m.rowWidth>972+200,'translation wider than the measured 60 % box '+JSON.stringify({i,m}));
    assert.ok(Math.abs(m.cnLeft-m.jpLeft)<4,'starts under the Japanese '+JSON.stringify({i,m}));
    assert.ok(m.cnRight<=m.jpLeft+m.jpWidth+.5,'inside the box '+JSON.stringify({i,m}));
    assert.ok(m.cnRight<=1706-8+.5,'inside the client '+JSON.stringify({i,m}));
    assert.ok(Math.abs(m.size-m.base)<.02,'full size: one row fits under the Japanese '+JSON.stringify({i,m}));
    assert.ok(m.cnTop>=m.jpBottom-1,'under its Japanese, not moved above it '+JSON.stringify({i,m}));
    assert.ok(m.cnBottom<=1067-4+.5,'inside the client bottom '+JSON.stringify({i,m}));
  }

  // Alt+T: a new 译文换行宽度 takes the line on screen at once, with no new line.
  await setup(100);
  await page.evaluate(()=>window.__megulitChinese.applyGalPreferences({translationWidth:40},{persist:false}));
  const narrow = await measure();
  assert.ok(Math.abs(narrow.rowWidth-Math.round(1706*.4))<=1,'40 % of the client '+JSON.stringify(narrow));

  // The default (75, nothing set) keeps the width that follows the Japanese box.
  await page.evaluate(()=>window.__megulitChinese.applyGalPreferences({translationWidth:75},{persist:false}));
  const auto = await show(lines[0],20);
  assert.ok(Math.abs(auto.rowWidth-auto.jpWidth)<1,'default width = the Japanese box '+JSON.stringify(auto));
});
