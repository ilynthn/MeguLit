// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 没有种子的 NScripter 游戏（实测样本 S03）：整页文字一句一句往下加，前面句子的注音跟着在 9.4、9.7、10.1px 之间变。行距到处一样，
   注音就该一样大。引擎的记录走真的读取、真的放置，进真的阅读页（无头 Edge，不上屏），每一帧记下画面上每个注音的字号。 */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),Profiles=require('../core/profiles/index.cjs'),B=require('../core/engine-body.cjs'),{live}=require('./helpers/engine-body-live.cjs');
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const COLS=20,PAGE=['雨の冷たい朝だった。','僕は背中を壁に預けて、止まない雨の音を聞いて、朝に震えた。','身体が震えて、首を上げる。','それでも僕は、雨の中を逃げるように歩いて、冷たい壁に背中を預けた。'];
/* rows 28 apart, characters of 20 in cells of 22, the text at the bottom of its row: the sample's own numbers */
const EVEN=[0,1,2,3,4,5].map(r=>58+r*28),UNEVEN=[58,92,120,154,188,216];
function records(tops){
 let row=0;return PAGE.map((text,k)=>{const pens=[...text].map((c,i)=>[93+i%COLS*22,tops[row+Math.floor(i/COLS)],22].join(',')),out=[];row+=Math.ceil(text.length/COLS);
  for(let at=0;at<text.length;at+=10)out.push(`ToMe_DRAWRUN engine=nscripter body=${k+1} at=${at} canvas=640,480 size=20 color=ffffffff pen=${pens.slice(at,at+10).join(';')} text=${text.slice(at,at+10)}`);return out;});
}
/* what the reader page is sent, a list of messages per step, with the text of each step; -> [reading@left,top, [sizes it was shown at]] */
async function shown(t,client,steps,texts){
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:client[0],height:client[1]}});
  await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
  await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
   switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
  await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
  return await page.evaluate(async({profile,steps,client,texts})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));
   const words=[['雨','あめ'],['冷','つめ'],['朝','あさ'],['背中','せなか'],['壁','かべ'],['預','あず'],['音','おと'],['聞','き'],['身体','からだ'],['震','ふる'],['止','や'],['逃','に'],['歩','ある'],['中','なか'],['僕','ぼく'],['首','くび'],['上','あ']],kata=s=>s.replace(/[ぁ-ゖ]/g,c=>String.fromCharCode(c.charCodeAt(0)+0x60));
   b.localTokenize=async text=>{const o=[];for(let i=0;i<text.length;){const hit=words.find(([w])=>text.startsWith(w,i));if(hit){o.push({surface:hit[0],reading:kata(hit[1]),pos:'名詞',source:'SudachiDict Full'});i+=hit[0].length;continue;}const c=text[i++];o.push({surface:c,reading:/[ぁ-ヿ]/.test(c)?kata(c):'',pos:'助詞',source:'SudachiDict Full'});}return o;};
   window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
   b.galLayout({clientX:0,clientY:0,clientWidth:client[0],clientHeight:client[1],readerX:60,readerY:60,readerWidth:client[0]-120,readerHeight:client[1]-120});
   b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
   b.applyGalPreferences({furigana:true,rubyScale:.55,typewriterSpeed:0},{persist:false});b.textPlaceMode({on:true,game:'1'});
   const sizes=new Map();let run=true;
   const look=()=>{for(const n of document.querySelectorAll('.megulit-ruby-base[data-megulit-reading]')){const c=getComputedStyle(n,'::before'),r=n.getBoundingClientRect();if(!r.width||c.visibility!=='visible'||!n.checkVisibility({visibilityProperty:true}))continue;
     const k=n.dataset.megulitReading+'@'+Math.round(r.left)+','+Math.round(r.top),v=Math.round(parseFloat(c.fontSize)*10)/10,l=sizes.get(k)||[];if(l.at(-1)!==v)sizes.set(k,[...l,v]);}
    if(run)requestAnimationFrame(look);};
   requestAnimationFrame(look);
   for(const [i,s] of steps.entries()){for(const m of s)send(m);if(!s.some(m=>m.hookSource))send({hookActive:true,hookSource:texts[i],hookSequence:i+1,hookSourceOrigin:'live',hookSourceEngine:'nscripter',hookSourceLine:i+1});await wait(1200);}
   run=false;return [...sizes];
  },{profile,steps,client,texts});
 }finally{await browser.close();}
}
const profile=Profiles.profileFor({engine:'nscripter',exe:'nscr.exe'});
function steps(t,client,groups){const g=live(t,profile,{client});return groups.map(lines=>{const s=g.sent.length;for(const l of lines)B.receive(g.hook,l);return g.sent.slice(s).filter(m=>/^textPlace/.test(m.type));});}
const opts={skip:!chromium&&'playwright-core unavailable',timeout:90000},top=([k])=>Number(k.split(',')[1]);

for(const [client,tops,name] of [[[640,480],EVEN,'行距一样'],[[1000,750],EVEN,'行距一样'],[[1000,750],UNEVEN,'行距不一样，取最窄的']])
 test('NScripter 整页文字：句子一句句加上去，注音的字号不变（'+client.join('×')+'，'+name+'）',opts,async t=>{
  const out=await shown(t,client,steps(t,client,records(tops)),PAGE),seen=JSON.stringify(out);
  assert.ok(out.length>=20,'整页的注音都在 '+seen);assert.ok(out.every(([,v])=>v.length===1),seen);
  /* the page's first row has nothing above it: its readings keep the player's size */
  const under=new Set(out.filter(o=>top(o)>tops[0]*client[1]/480+2).flatMap(([,v])=>v));
  assert.equal(under.size,1,seen);
  const narrow=28*client[1]/480,glyph=20*client[1]/480;assert.ok([...under][0]<=narrow-glyph+glyph*.1,'放得进最窄的两行之间 '+seen);
 });
test('NScripter：画面上只有一行时没有行距可量；同一句后来接出第二行，已经在的注音不变小，新一行的不压到上一行',opts,async t=>{
 const client=[1000,750],[first,second]=[PAGE[1].slice(0,20),PAGE[1]];
 const pen=(text,from)=>[...text].slice(from).map((c,i)=>[93+(from+i)%COLS*22,58+Math.floor((from+i)/COLS)*28,22].join(',')).join(';');
 const groups=[[`ToMe_DRAWRUN engine=nscripter body=1 at=0 canvas=640,480 size=20 color=ffffffff pen=${pen(first,0)} text=${first}`],
  [`ToMe_DRAWRUN engine=nscripter body=1 at=20 canvas=640,480 size=20 color=ffffffff pen=${pen(second,20)} text=${second.slice(20)}`]];
 const out=await shown(t,client,steps(t,client,groups),[first,second]),seen=JSON.stringify(out),rows=[out.filter(o=>top(o)<100),out.filter(o=>top(o)>=100)];
 assert.ok(rows[0].length>=7&&rows[1].length===0||rows[1].length,seen);
 assert.ok(rows[0].every(([,v])=>v.length===1&&v[0]>15),'第一行的注音一直是设置的大小 '+seen);
 for(const [,v] of rows[1])assert.ok(v.length===1&&v[0]<=28*750/480-20*750/480+4,seen);
});
