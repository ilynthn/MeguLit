/* SPDX-License-Identifier: GPL-3.0-or-later */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'..','web','reader','modules','text-place.js'),'utf8');
const body=/const userRowLayout = prefs => \{[\s\S]*?\n  \};/.exec(code);
test('the placed-row translation uses the user width and line spacing, defaults stay game-following',()=>{
 assert.ok(body,'userRowLayout exists');
 const userRowLayout=new Function(body[0]+'\nreturn userRowLayout;')();
 assert.deepEqual(userRowLayout({}),{width:0,lineHeight:0});
 assert.deepEqual(userRowLayout({translationWidth:75,translationLineHeight:0}),{width:0,lineHeight:0});
 assert.deepEqual(userRowLayout({translationWidth:0}),{width:0,lineHeight:0});
 assert.deepEqual(userRowLayout({translationWidth:90,translationLineHeight:.4}),{width:90,lineHeight:.4});
 assert.deepEqual(userRowLayout({translationWidth:300,translationLineHeight:9}),{width:0,lineHeight:3});
 assert.match(code,/const own = userRowLayout\(b\.galPreferences\?\.\(\) \|\| \{\}\);/);
 assert.match(code,/const lineHeight = Math\.max\(\.9, 1\.25 \+ own\.lineHeight\);\s*set\(row, 'font-size', base \+ 'px'\); set\(row, 'line-height', String\(lineHeight\)\);/);
 /* Codex #1177: the width asked for is used as it is, narrower than the automatic one too, inside the room left */
 assert.match(code,/width = own\.width > 0 \? userRowWidth\(own, x0, L, R, size\) : /,'the user width is not a lower bound');
 const w=/const userRowWidth = \(own, x0, L, R, size\) => (Math\.max\(1, Math\.min\(R - x0, Math\.max\(size \* 4, \(R - L\) \* own\.width \/ 100\)\)\));/.exec(code);
 assert.ok(w,'userRowWidth exists');
 const width=new Function('R','x0','L','size','own','return '+w[1]+';');
 assert.equal(width(1000,0,0,30,{width:30}),300,'30 % of a 1000 px box is 300 px even though the Japanese spans 600 px');
 assert.equal(width(1000,700,0,30,{width:90}),300,'never past the room to the right');
 assert.equal(width(1000,0,0,30,{width:5}),120,'never under four characters');
});
/* RRFZ #1177 and #1289: check the actual nested output, including resets and a retained bitmap. */
const {findBrowser,launch}=require('../services/cardinal/cdp.cjs');
test('page width and pitch follow the user, including the inner translation and reset', {skip:!findBrowser()},async t=>{
 const browser=await launch({viewport:{width:1280,height:720}});t.after(()=>browser.close());
 const page=browser.page;
 await page.evaluate(()=>{
  document.head.innerHTML='<style>.megulit-cn-row{font-size:24px;line-height:1.45}.megulit-cn-output{display:block;line-height:1.45!important;white-space:pre-wrap}</style>';
  document.body.innerHTML='<div class="sentence-window megulit-hook-reader"><div class="sentence-text"></div><div class="megulit-cn-row"><div class="megulit-cn-output"></div></div></div>';
  document.documentElement.style.setProperty('--megulit-gal-cn-size','24px');
  const text='今日は素晴らしい日だ。';
  for(const c of text){const n=document.createElement('span');n.className='char-token';n.textContent=c;document.querySelector('.sentence-text').append(n);}
  document.querySelector('.megulit-cn-output').textContent='第一行\n第二行\n第三行\n第四行\n第五行\n第六行';
  window.__megulitChinese={};
 });
 await page.addScriptTag({path:path.join(__dirname,'..','web','reader','modules','text-place.js')});
 const layout=(width,spacing,x,bitmap=false,glyph=false,shrink=false)=>page.evaluate(async([width,spacing,x,bitmap,glyph,shrink])=>{
  const b=window.__megulitChinese, text='今日は素晴らしい日だ。', client=[1280,720];
  b.galPreferences=()=>({translationWidth:width,translationLineHeight:spacing,translationAutoShrink:shrink,translationAutoPlace:true});
  const rects=[...text].map((_,i)=>[x+i*24,glyph?530:200,24,24]);
  b.textPlaceMode({on:true}); b.textPlaceAnchor(!glyph);
  if(glyph){b.textPlacePage({lines:null});b.textPlace({text,rects,client});}
  else b.textPlacePage({awake:true,armed:true,engineRows:true,retainedBitmap:bitmap,client,lines:[{id:1,text,rects}]});
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  const row=document.querySelector('.megulit-cn-row'),output=row.querySelector('.megulit-cn-output'),rect=row.getBoundingClientRect();
  const pitch=n=>parseFloat(getComputedStyle(n).lineHeight)/parseFloat(getComputedStyle(n).fontSize);
  return {width:rect.width,right:rect.right,row:pitch(row),output:pitch(output),size:parseFloat(getComputedStyle(output).fontSize)};
 },[width,spacing,x,bitmap,glyph,shrink]);
 const check=(m,expected)=>{for(const k of ['row','output'])assert.ok(Math.abs(m[k]-expected)<.005,JSON.stringify(m));};
 const narrow=await layout(30,.4,160);
 assert.equal(narrow.width,384);check(narrow,1.65);
 const reset=await layout(75,0,160);
 assert.ok(reset.width>narrow.width);check(reset,1.45);
 const bitmap=await layout(90,.4,960,true);
 assert.equal(bitmap.right,1272);check(bitmap,1.65);

 /* five rows of it fit smaller and closer; the six of before do not, and then size and pitch are the user's again (2026-12-23) */
 const six=await layout(30,0,160,false,true,true);assert.equal(six.size,24);check(six,1.25);
 await page.evaluate(()=>{const n=document.querySelector('.megulit-cn-output');n.textContent=n.textContent.replace('\n第六行','');});
 check(await layout(30,0,160,false,true,true),1.1);
 check(await layout(30,-.3,160,false,true,true),.95);
 check(await layout(30,-.15,160,false,true,true),1.1);
 const off=await layout(30,0,160,false,true,false);
 assert.equal(off.width,384);assert.equal(off.size,24);check(off,1.25);
});
