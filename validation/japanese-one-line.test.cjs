/* SPDX-License-Identifier: GPL-3.0-or-later */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const style=require('../core/game-style.js'),profile=require('../core/game-profile.js'),schema=require('../services/settings-schema.cjs');
test('japaneseOneLine is off by default and only true turns it on',()=>{
 assert.equal(style.defaults.japaneseOneLine,false);
 assert.equal(style.clean({}).japaneseOneLine,false);
 assert.equal(style.clean({japaneseOneLine:'yes'}).japaneseOneLine,false);
 assert.equal(style.clean({japaneseOneLine:true}).japaneseOneLine,true);
});
test('japaneseOneLine is a per-work text key and a settings field',()=>{
 assert.ok(profile.textKeys.includes('japaneseOneLine'));
 const text=fs.readFileSync(path.join(root,'services','settings-schema.cjs'),'utf8');
 assert.match(text,/bool\('text','japaneseOneLine'/);
});
test('reader copies carry the key, the checkbox, the no-wrap rule and the fit',()=>{
 const gs=fs.readFileSync(path.join(root,'web','reader','modules','game-style.js'),'utf8'),gp=fs.readFileSync(path.join(root,'web','reader','modules','game-profile.js'),'utf8'),gal=fs.readFileSync(path.join(root,'web','reader','modules','gal.js'),'utf8');
 assert.match(gs,/japaneseOneLine: false/);assert.match(gs,/'translationInline','japaneseOneLine'/);assert.match(gp,/'japaneseOneLine'/);
 assert.match(gal,/name="galJapaneseOneLine"/);assert.match(gal,/japaneseOneLine:'galJapaneseOneLine'/);
 assert.match(gal,/megulit-jp-one-line[^{]*\.sentence-text[^{]*\{[^}]*white-space:nowrap/);
 assert.match(gal,/--megulit-jp-one-line-scale/);
});
/* RRFZ #1177: a larger Japanese size or a resized game changes no text, so the fit has to be asked for on every apply and layout */
test('the one-line fit is redone on every apply and game layout while it is on',async t=>{
 const rig=await require('./helpers/study-reader.cjs').openReader(t);if(!rig)return;
 const {page,send}=rig,source='あ'.repeat(28);
 await send({hookSource:source,hookActive:true,hookSequence:1,hookSourceOrigin:'hook',dialogVisible:true});
 await page.waitForFunction(s=>document.querySelector('.megulit-hook-reader .sentence-text')?.textContent===s,source);
 const [small,large,narrow,wide,restored,off]=await page.evaluate(async()=>{
  const b=window.__megulitChinese;
  const apply=(japaneseSize,japaneseOneLine=true)=>b.applyGalPreferences(
   {japaneseSize,japaneseOneLine,autoScale:false,typewriter:false},{persist:false});
  const layout=clientWidth=>b.galLayout({clientX:0,clientY:0,clientWidth,clientHeight:640,
   readerX:84,readerY:412,readerWidth:920,readerHeight:180,surfaceWidth:1088,surfaceHeight:640});
  async function measure(){
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   const text=document.querySelector('.megulit-hook-reader .sentence-text'),range=document.createRange();
   range.selectNodeContents(text);
   const style=getComputedStyle(text);
   return {right:range.getBoundingClientRect().right,edge:text.closest('.sentence-window').getBoundingClientRect().right,
    size:parseFloat(style.fontSize),wrap:style.whiteSpace};
  }
  const rows=[];
  apply(22);rows.push(await measure());
  apply(38);rows.push(await measure());
  layout(720);rows.push(await measure());
  layout(1088);rows.push(await measure());
  apply(22);rows.push(await measure());
  apply(22,false);rows.push(await measure());
  return rows;
 });
 for(const row of [small,large,narrow,wide,restored])assert.equal(row.wrap,'nowrap');
 assert.ok(large.size>small.size && large.size<38 && large.right<=large.edge,'larger type fits the reading box');
 assert.ok(large.right>720 && narrow.right<=720 && narrow.size<large.size,'same text fits the narrower game');
 assert.ok(wide.right>720 && wide.right<=wide.edge && wide.size>narrow.size,'expanding the game restores the line');
 assert.equal(restored.size,small.size,'smaller type no longer needs shrinking');
 assert.notEqual(off.wrap,'nowrap');
});
test('the room ends at the nearer of the game edge and the reading box edge',()=>{
 const gal=fs.readFileSync(path.join(root,'web','reader','modules','gal.js'),'utf8');
 const m=/const box = text\.closest\('\.sentence-window'\)\?\.getBoundingClientRect\(\), gameRight = (area \? area\.left \+ area\.width : window\.innerWidth);\s*const right = (box && box\.width > 0 \? Math\.min\(gameRight, box\.right\) : gameRight), room/.exec(gal);
 assert.ok(m,'right edge rule found');
 const right=(area,box)=>{const window={innerWidth:1920};const gameRight=eval(m[1]);return eval(m[2]);};
 assert.equal(right({left:0,width:1600},{width:800,right:1000}),1000,'narrow box');
 assert.equal(right({left:0,width:1600},{width:1800,right:1800}),1600,'box past the game');
 assert.equal(right(null,{width:0,right:0}),1920,'no box measured: the layer edge');
});
