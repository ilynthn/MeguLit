// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25, an 800x600 AliceSoft game nobody calibrated: a line on three rows with a short last one. The translation went right of that
   last row, on two rows of its own, and the second lay on the game's BACK, SKIP and AUTO: a click on them did nothing.
   The real reader page in headless Edge, the places are the game's own.
   1. The words of the translation stay off the buttons, whatever its length and wherever the line ends.
   2. Where every place of it lies on a button, the press there is still the game's: the words are painted, the button works. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),Profiles=require('../core/profiles/index.cjs');
const {OverlayPlacement}=require('../core/overlay-placement.cjs');
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const KEYS=[[630,582,44,18],[692,582,40,18],[750,582,42,18]];
const ROWS=['なんで名前を知ってるんだろうと思ったが','恐らく合格発表の時のリストででも','名前を確認したんだろう。'];
const ZH='我不知道他怎么知道自己的名字，但他可能是在结果公布时在名单上看到的。';
const CASES=[
 {name:'the last row is short',rows:ROWS,zh:ZH,keys:KEYS,clear:true},
 {name:'a longer translation',rows:ROWS,zh:ZH+'不过现在想这些也没有用，还是先进去再说吧。',keys:KEYS,clear:true},
 {name:'the last row is long',rows:[ROWS[2],ROWS[1],ROWS[0]+'、そんな気もする。'],zh:ZH,keys:KEYS,clear:true},
 {name:'buttons on every place it could take',rows:ROWS,zh:ZH,keys:[[0,0,800,490],[200,576,600,24],[480,548,320,28]],clear:false},
];

test('the game\'s buttons under a translation',{skip:!chromium&&'playwright-core unavailable',timeout:240000},async t=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  for(const one of CASES)for(const shrink of [false,true])await t.test(one.name+', 自适应 '+(shrink?'on':'off'),async t=>{
   const profile=Profiles.profileFor({engine:'system4'}),sent=[],text=one.rows.join('');
   assert.equal(profile.placement.translationAboveFirst,true,'the profile of a game nobody calibrated');
   const placement=new OverlayPlacement({send:m=>sent.push(m)});
   placement.profile=profile;placement.configure({},{bound:true,clientWidth:800,clientHeight:600});
   placement.hook({type:'hookButtons',rects:one.keys,client:[800,600]});
   placement.hook({type:'hookCharRects',engine:'alicesoft',line:7,hidden:true,sw:800,sh:600,viewport:[0,0,0,0],rects:one.rows.flatMap((row,y)=>[...row].map((c,i)=>[215+i*22,492+y*28,24,24])),text:one.rows.join('\n')});
   const page=await browser.newPage({viewport:{width:800,height:600}});
   try{
    await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
    await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
     switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
    await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
    const m=await page.evaluate(async({text,zh,profile,sent,keys,shrink})=>{
     const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));let regions=[];
     const forward=window.__megulitTranslateRequest;window.__megulitTranslateRequest=s=>{try{const m=JSON.parse(s);if(m.type==='galHitRegions')regions=m.regions;}catch{}return forward(s);};
     b.localTokenize=async t=>[...t].map(c=>({surface:c,reading:'',pos:'名詞',source:'SudachiDict Full'}));
     window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
     b.galLayout({clientX:0,clientY:0,clientWidth:800,clientHeight:600,readerX:20,readerY:470,readerWidth:760,readerHeight:120});
     b.galStatus({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
     b.applyGalPreferences({furigana:true,japaneseSize:24,typewriterSpeed:0,translationAutoShrink:shrink,translationAutoPlace:true},{persist:false});
     send({hookActive:true,hookSource:text,hookSequence:7,hookSourceOrigin:'web',hookSourceEngine:'alicesoft',hookSourceLine:7});
     await wait(300);for(const m of sent)send(m);
     b.deliverBackfill(text,zh,'better',{source:'machine',target:'zh'});
     await document.fonts.ready;await wait(1200);window.__megulitHitRegionsRefresh(true);await wait(150);
     const n=document.querySelector('.megulit-hook-reader .megulit-cn-output'),row=n.closest('.megulit-cn-row'),box=row.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(n);
     const words=[...range.getClientRects()].filter(r=>r.width>2).map(r=>[Math.max(r.left,box.left),Math.max(r.top,box.top),Math.min(r.right,box.right),Math.min(r.bottom,box.bottom)]).filter(r=>r[2]>r[0]&&r[3]-r[1]>2);
     const at=(x,y)=>regions.filter(r=>x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height),onKey=(x,y)=>keys.some(k=>x>=k[0]&&x<k[0]+k[2]&&y>=k[1]&&y<k[1]+k[3]);
     const taken=[],unpainted=[],lost=[];let covered=0,apart=0;
     for(const [l,t,r,bottom] of words)for(let x=Math.ceil(l)+1;x<r-1;x+=3)for(let y=Math.ceil(t)+1;y<bottom-1;y+=2){const hit=at(x,y);
      if(!hit.some(r=>!r.empty))unpainted.push([x,y]);
      if(onKey(x,y)){covered++;if(hit.some(r=>!r.pass)||!hit.every(r=>r.toGame))taken.push([x,y]);}else{apart++;/* the first pixels lie under the Japanese's own row */if(y>t+7&&(hit.some(r=>!r.pass)||!hit.every(r=>r.toGame)))lost.push([x,y]);}}
     return {shown:n.textContent===zh,box:[box.left,box.top,box.right,box.bottom].map(Math.round),covered,apart,taken:taken.slice(0,4),unpainted:unpainted.slice(0,4),lost:lost.slice(0,4),
      keys:keys.map(([x,y,w,h])=>{const hit=at(x+w/2,y+h/2);return hit.some(r=>!r.pass)?'megulit':'game';})};
    },{text,zh:one.zh,profile,sent,keys:one.keys,shrink});
    const say=JSON.stringify(m);t.diagnostic(say);
    assert.ok(m.shown&&m.apart+m.covered>0,'the translation is on the screen '+say);
    if(one.clear)assert.equal(m.covered,0,'none of its words lies on a button '+say);
    else assert.ok(m.covered>0,'the case is the one it is named after '+say);
    assert.deepEqual(m.taken,[],'a press on a button is the game\'s '+say);
    if(one.clear)assert.deepEqual(m.keys,one.keys.map(()=>'game'),'BACK, SKIP and AUTO take their press '+say);
    assert.deepEqual(m.unpainted,[],'its words are painted, on a button as well '+say);
    assert.deepEqual(m.lost,[],'beside the buttons too: the press is never MeguLit\'s '+say);
    assert.ok(m.box[0]>=0&&m.box[1]>=0&&m.box[2]<=801&&m.box[3]<=602,'inside the game '+say);
   }finally{await page.close();}
  });
 }finally{await browser.close();}
});
