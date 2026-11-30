'use strict';
/* #1132 (QQ essence 2026-11-23: 「按下alt h … 再按一下我可以显示日文，但其实是啥文本都没有了」). With the cover off the hook stops hiding,
   the game repaints the current line itself and core says so (textPlace clear, then visible with hiding); Alt+H again puts the hide
   back but the game does not repaint the line, so no hidden report ever came for it and the reader kept its Japanese hidden with no
   place. The reader now takes the current line back from its last place as soon as the cover is on again. The real reader page runs
   in headless Edge with a stub Tauri transport. Skipped without Edge. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {reader,hasEdge,waitFor,nextFrame,sleep}=require('./helpers/cover-reader.cjs');
const STATE=`(()=>{const w=document.querySelector('.sentence-window.megulit-hook-reader'),s=w.querySelector('.sentence-text'),t=s.querySelector('.char-token');
 return {gameDrawn:document.body.classList.contains('megulit-place-game-drawn'),visible:getComputedStyle(s).visibility!=='hidden'&&getComputedStyle(w).visibility!=='hidden',left:Math.round(t.getBoundingClientRect().left),top:Math.round(t.getBoundingClientRect().top)};})()`;

test('#1132: Alt+H off and on again brings the current line back at once',{skip:!hasEdge&&'Edge not installed',timeout:60000},async t=>{
 const cdp=await reader(t,fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-1132-')));
 await cdp.evaluate(`__megulitChinese.restoreGalSettings({display:'bilingual',translationBlur:false,furigana:false})`);
 const text='ふふ……、どうしたのですか。';
 await cdp.evaluate(`(()=>{const text=${JSON.stringify(text)},win=document.createElement('div');win.className='sentence-window megulit-hook-reader';
  win.innerHTML='<div class="sentence-text">'+[...text].map((c,i)=>'<span class="char-token" data-index="'+i+'">'+c+'</span>').join('')+'</div><div class="megulit-cn-row"><span class="megulit-cn-output" data-state="ready">呵呵……您怎么了？</span></div>';
  document.body.append(win);const b=__megulitChinese;b.textPlaceMode({on:true,game:'test'});b.galStatus({coverEnabled:true});
  b.textPlace({text,engine:'krkr',rects:[...text].map((_,i)=>[70+i*24,440,24,24]),client:[800,600]});})()`);
 await sleep(400);await nextFrame(cdp);
 const placed=await cdp.evaluate(STATE);assert.equal(placed.visible,true,JSON.stringify(placed));assert.equal(placed.gameDrawn,false,JSON.stringify(placed));
 /* Alt+H: the cover goes off, the hook stops hiding and the game repaints the line itself */
 await cdp.evaluate(`(()=>{const b=__megulitChinese,text=${JSON.stringify(text)};b.galStatus({coverEnabled:false});b.textPlace({clear:true});b.textPlace({visible:true,text,hiding:true});})()`);
 await nextFrame(cdp);
 assert.equal((await cdp.evaluate(STATE)).visible,false,'the cover is hidden');
 /* Alt+H again: the hide is back, no new report for the line */
 await cdp.evaluate(`__megulitChinese.galStatus({coverEnabled:true})`);await sleep(400);await nextFrame(cdp);
 const back=await cdp.evaluate(STATE);
 assert.equal(back.gameDrawn,false,'the reader takes the line back: '+JSON.stringify(back));
 assert.equal(back.visible,true,JSON.stringify(back));
 assert.ok(Math.abs(back.left-placed.left)<=2&&Math.abs(back.top-placed.top)<=2,'at its last place: '+JSON.stringify({placed,back}));
});

test('an embedded translation and its ruby return to the reader on channel B',{skip:!hasEdge&&'Edge not installed',timeout:60000},async t=>{
 const cdp=await reader(t,fs.mkdtempSync(path.join(os.tmpdir(),'megulit-line-channel-')));
 await cdp.evaluate(`(()=>{
  const body=document.body,win=document.createElement('div');win.className='sentence-window megulit-hook-reader';
  win.innerHTML='<div class="sentence-text"><ruby>駅<rt>えき</rt></ruby>に着いた。</div><span class="megulit-cn-output">到站了</span>';
  body.append(win);
  const b=__megulitChinese,text=win.querySelector('.sentence-text').textContent;
  b.restoreGalSettings({display:'bilingual',translationBlur:false,furigana:true});
  b.textPlaceMode({on:true,game:'test'});
  b.textPlace({text,engine:'unity',rects:[...text].map((_,i)=>[70+i*24,440,24,24]),client:[800,600]});
  b.galStatus({embedTranslating:true,embedLine:{source:text,drawn:true}});
 })()`);
 assert.ok(await waitFor(cdp,"!document.documentElement.classList.contains('megulit-mode-cover')"));
 const frames=await cdp.evaluate(`(async()=>{
  const win=document.querySelector('.sentence-window.megulit-hook-reader'),b=__megulitChinese;
  const frames=[];
  for (const channel of ['A','B','A']){
   b.galStatus({coverEnabled:channel==='B',lineDisplayChannel:channel});
   await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
   frames.push([getComputedStyle(win).visibility,getComputedStyle(win.querySelector('.megulit-cn-output')).display==='none',
    win.querySelector('rt').textContent]);
  }
  return frames;
 })()`);
 assert.deepEqual(frames,[['hidden',true,'えき'],['visible',false,'えき'],['hidden',true,'えき']]);
});

test('#1132: a game read without hiding keeps its own line when the cover comes back',{skip:!hasEdge&&'Edge not installed',timeout:60000},async t=>{
 const cdp=await reader(t,fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-1132b-')));
 await cdp.evaluate(`__megulitChinese.restoreGalSettings({display:'bilingual',translationBlur:false,furigana:false})`);
 const text='まだ頭がはっきりされてないのかしら。';
 await cdp.evaluate(`(()=>{const text=${JSON.stringify(text)},win=document.createElement('div');win.className='sentence-window megulit-hook-reader';
  win.innerHTML='<div class="sentence-text">'+[...text].map((c,i)=>'<span class="char-token" data-index="'+i+'">'+c+'</span>').join('')+'</div><div class="megulit-cn-row"><span class="megulit-cn-output" data-state="ready">是还没有完全睡醒吗？</span></div>';
  document.body.append(win);const b=__megulitChinese;b.textPlaceMode({on:true,game:'test'});b.galStatus({coverEnabled:true});
  b.textPlace({text,engine:'krkr',rects:[...text].map((_,i)=>[70+i*24,440,24,24]),client:[800,600]});b.galStatus({coverEnabled:false});b.textPlace({clear:true});b.textPlace({visible:true,text});})()`);
 await sleep(300);await nextFrame(cdp);
 assert.equal(await cdp.evaluate(`document.body.classList.contains('megulit-place-game-drawn')`),true);
 await cdp.evaluate(`__megulitChinese.galStatus({coverEnabled:true})`);await sleep(300);await nextFrame(cdp);
 assert.equal(await cdp.evaluate(`document.body.classList.contains('megulit-place-game-drawn')`),true,'a line the game really draws (no hiding) stays the game\'s');
});
