// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24, an 800x600 AliceSoft game: three rows of Japanese leave the translation a low box that scrolls, over the game's own row of
   buttons. The whole box took the press, so a click beside the words of the translation reached nobody.
   The real reader page in headless Edge. Checked: who gets a press at a point (the regions the page hands to the window), that the box
   with its fading edge and arrow stays painted, and that a wheel over it goes to one side only. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),Profiles=require('../core/profiles/index.cjs');
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const JP=['「うう……あ、あの壇上で挨拶するの','かと思うと……胸がどきどきして、','足が前に出ないんです」'];
const LONG='“呜呜……一想到要在那个台上致辞……\n我的心就怦怦直跳，\n脚怎么也迈不出去。\n可是大家都在等着我，\n所以我必须过去才行。\n请您再给我一点时间，\n让我把呼吸调整好，\n然后我一定会好好地说完。”',SHORT='“呜……\n脚迈不动。”';
const CASES=[];for(const shrink of [false,true])for(const zh of [LONG,SHORT])CASES.push({name:`自适应 ${shrink?'on':'off'}, ${zh===LONG?'a translation that scrolls':'a translation that fits'}`,shrink,zh,scrolls:zh===LONG});

test('a click on the translation, on its words or beside them, is the game\'s',{skip:!chromium&&'playwright-core unavailable',timeout:240000},async t=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  for(const one of CASES)await t.test(one.name,async t=>{
   const page=await browser.newPage({viewport:{width:800,height:600}});
   try{
    await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
    await page.addInitScript(zh=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){const m=args?.request?.message;if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
     switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:m?.text&&!m.type?[{method:'deliver',args:[m.id,zh,null]}]:[]};default:return {};}}};},one.zh);
    await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
    const m=await page.evaluate(async({rows,zh,shrink,profile})=>{
     const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));window.__told=[];window.__regions=[];
     const forward=window.__megulitTranslateRequest;window.__megulitTranslateRequest=s=>{try{const m=JSON.parse(s);if(m.type==='galHitRegions')window.__regions=m.regions;if(/^galWheel/.test(m.type))window.__told.push(m);}catch{}return forward(s);};
     window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
     b.localTokenize=async t=>[...t].map(c=>({surface:c,reading:c,pos:'名詞',source:'SudachiDict Full'}));
     b.galLayout({clientX:0,clientY:0,clientWidth:800,clientHeight:600,readerX:200,readerY:400,readerWidth:590,readerHeight:150,workBottom:600});
     b.galStatus({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
     b.applyGalPreferences({furigana:false,japaneseSize:24,translationSize:22,sizeSource:'user',typewriter:false,translationAutoShrink:shrink,translationAutoPlace:true,gap:0},{persist:false});
     send({hookActive:true,hookSource:rows.join('\n'),hookSequence:5,hookSourceOrigin:'live',hookSourceLine:1});
     const cn=()=>document.querySelector('.megulit-hook-reader .megulit-cn-output');
     for(let i=0;i<300&&cn()?.textContent!==zh;i++)await wait(20);
     await document.fonts.ready;await wait(900);window.__megulitHitRegionsRefresh(true);await wait(100);
     const n=cn(),box=n.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(n);
     /* every character has a box of its own: put together by row, cut to what shows */
     const lines=[];for(const r of range.getClientRects()){if(r.width<=2)continue;const top=Math.max(r.top,box.top),bottom=Math.min(r.bottom,box.bottom);left=Math.max(r.left,box.left)/* an opening quote hangs out */;if(bottom-top<=8)continue;
      const row=lines.find(l=>Math.abs(l.top-top)<4);if(row){row.left=Math.min(row.left,left);row.right=Math.max(row.right,r.right);}else lines.push({left,right:r.right,top,bottom});}
     const at=(x,y)=>window.__regions.filter(r=>x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height);
     const owner=(x,y)=>{const hit=at(x,y);return hit.some(r=>!r.pass)?'megulit':hit.length&&!hit.every(r=>r.toGame)?'lost':'game';};
     const blank=[],words=[];
     for(const r of lines){const y=(r.top+r.bottom)/2;words.push(owner((r.left+r.right)/2,y),owner(r.left+3,y),owner(r.right-3,y));for(let x=r.right+12;x<box.right;x+=20)blank.push(owner(x,y));}
     /* the box is painted to its edges: in the region, and not in room that opens under the pointer */
     let unpainted=0;for(let x=box.left+1;x<box.right-1;x+=9)for(let y=box.top+1;y<box.bottom-1;y+=5)if(!at(x,y).some(r=>!r.empty))unpainted++;
     const y=(lines[0].top+lines[0].bottom)/2;
     return {text:n.textContent===zh,box:[box.left,box.top,box.right,box.bottom],more:n.hasAttribute('data-more'),scroll:n.scrollHeight-n.clientHeight,lines:lines.length,blank,words,unpainted,blankAt:[lines[0].right+30,y],wordAt:[(lines[0].left+lines[0].right)/2,y]};
    },{rows:JP,zh:one.zh,shrink:one.shrink,profile:structuredClone(Profiles.profileFor({engine:''}))});
    const say=JSON.stringify(m);t.diagnostic(say);
    assert.ok(m.text,say);assert.equal(m.more&&m.scroll>10,one.scrolls,'the case is the one it is named after '+say);
    assert.ok(m.blank.length>=5,'there is room beside the words '+say);
    assert.deepEqual(m.blank.filter(o=>o!=='game'),[],'beside the words the press is the game\'s '+say);
    assert.deepEqual(m.words.filter(o=>o!=='game'),[],'and on them: a translation is only read '+say);
    if(!one.scrolls)return;
    assert.equal(m.unpainted,0,'the fading edge and the arrow stay painted '+say);
    /* the wheel: over the words and beside them the translation scrolls and the game is told to drop it */
    for(const [where,[x,y]] of [['words',m.wordAt],['blank',m.blankAt]]){
     await page.evaluate(()=>{window.__told=[];document.querySelector('.megulit-hook-reader .megulit-cn-output').scrollTop=0;});
     await page.mouse.move(790,20);await page.mouse.move(x,y);
     await page.evaluate(([x,y])=>window.__megulitResolveWheel(1,x,y),[x,y]);await page.mouse.wheel(0,120);await page.waitForTimeout(250);
     const w=await page.evaluate(()=>({top:document.querySelector('.megulit-hook-reader .megulit-cn-output').scrollTop,told:window.__told}));
     assert.ok(w.top>0,where+': the translation scrolls '+JSON.stringify(w));
     assert.equal(w.told.find(m=>m.type==='galWheelDecision')?.panel,true,where+': the game does not get the wheel as well '+JSON.stringify(w));
     assert.equal(w.told.filter(m=>m.type==='galWheelHold').at(-1)?.mode,1,where+': nor through raw input '+JSON.stringify(w));
    }
   }finally{await page.close();}
  });
 }finally{await browser.close();}
});
