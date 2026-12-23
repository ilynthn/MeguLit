// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 Tokyo Pandora Gate (东京潘多拉之门), RPG Maker MV, a game nobody calibrated: four options, drawn in place. 「第二監獄島」
   stood larger than the other three, and a piece of a reading, 「に」, showed under the first option. The game's font sets kana
   narrower than kanji; the reader took an option's size from the middle one of its glyph widths, so an option of kanji alone came out
   at the font's size and one with kana at about 0.6 of it. A reading of half the option's size was then printed over the option above
   and its own glyphs. draw.rpgmUiSize: the page says the glyphs' font size with the record and every option is drawn at it;
   draw.placedRubyFit: an option's reading takes the room between the rows, or none is drawn.
   The page script on a stand-in whose font has narrow kana -> WebTextPath -> HookNative -> OverlayPlacement -> the real reader page
   (headless Edge, off screen). */
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream'),L=require('../core/text-paths-launch.cjs');
const {RPGM_SCRIPT}=require('../core/text-paths-rpgm.cjs'),W=require('../core/text-paths-web.cjs');
const {HookNative}=require('../core/hook-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs'),Profiles=require('../core/profiles/index.cjs');
const {seededInput}=require('./helpers/kirikiri-seeded.cjs');
const root=path.join(__dirname,'..');
const standin=fs.readFileSync(path.join(__dirname,'engine-draw-rpgm.test.cjs'),'utf8').match(/const STANDIN=String.raw`([\s\S]*?)`;/)[1];
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const OPTIONS=['横浜コロニー','第二監獄島','フォスター社下層街','やめておく'];

/* the game's page: a choice list in a font whose kana are 0.6 em wide. uiSize: draw.rpgmUiSize as the page script gets it */
function game(uiSize){
 const c=vm.createContext({});vm.runInContext(standin,c);c.window=c;c.__megulitReport=s=>c.reports.push(JSON.parse(s));
 vm.runInContext(String.raw`
 function context(){return {fillText:function(){},strokeText:function(){}};}
 Object.defineProperty(Bitmap.prototype,'_context',{get:function(){return this.__cx||(this.__cx=context());}});
 Bitmap.prototype.measureTextWidth=function(t){var w=0,s=String(t);for(var i=0;i<s.length;i++)w+=/[ぁ-ヿ]/.test(s[i])?this.fontSize*.6:this.fontSize;return w;};
 Bitmap.prototype.drawText=function(t,x,y){var cx=this._context;cx.strokeText(t,x,y);cx.fillText(t,x,y);};
 Bitmap.prototype.clear=function(){};Bitmap.prototype.clearRect=function(){};
 Window_Base.prototype.textWidth=function(t){return this.contents.measureTextWidth(t);};
 Window_Base.prototype.drawTextEx=function(t,x,y){var s=this.convertEscapeCharacters(t);this.resetFontSettings();for(var i=0;i<s.length;i++){var w=this.textWidth(s[i]);this.contents.drawText(s[i],x,y,w*2,36);x+=w;}};
 Window_ChoiceList.prototype.drawItem=function(i){var r=this.itemRectForText(i);this.drawTextEx(this.commandName(i),r.x,r.y);};
 Window_ChoiceList.prototype.refresh=function(){this.contents.clear();for(var i=0;i<this.maxItems();i++)this.drawItem(i);};
 `,c);
 vm.runInContext(RPGM_SCRIPT,c);c.SceneManager._scene={children:[c.layer]};
 const sent=[],placement=new OverlayPlacement({send(){}}),profile=Profiles.profileFor({engine:'rpgmaker',exe:'D:/g/Game.exe'});let shown=null;
 placement.on=true;placement.client=[816,624];placement.profile=profile;
 const hook=Object.assign(Object.create(HookNative.prototype),{state:{},profile,gameProfile:profile,textPathActive:true,drawLog(){},engineDrawLine(){},nativeLineRuby(){},trace(){},now:()=>1,
  notify:o=>{if(o&&'hookChoices' in o){shown=o.hookChoices;hook.state={...hook.state,hookChoices:o.hookChoices};}},
  emit:m=>{if(m.type==='hookGlyphExtra')placement.extras(hook.state.hookGlyphExtras);else if(m.type!=='hookDrawUi')placement.hook(m);}});
 placement.send=m=>{sent.push(m);if(m.type==='placeChoiceBoxes'&&m.items.length)HookNative.prototype.choiceBoxes.call(hook,m);};
 const web=new W.WebTextPath({port:1,onChars:wire=>HookNative.prototype.charRects.call(hook,wire)});
 const tick=()=>{for(const f of c.timers.slice())f();for(const o of c.reports.splice(0))web.report(JSON.stringify(o));};
 c.__megulitRpgm.config({roles:true,uiHide:true,...(uiSize?{uiSize:true}:{})});c.__megulitRpgm.hide(true);
 const list=new c.Window_ChoiceList(OPTIONS);list.height=36*OPTIONS.length+36;list.contents=new c.Bitmap(264,36*OPTIONS.length);list.refresh();c.layer.children.push(list);tick();
 return {extra:sent.filter(m=>m.type==='textPlaceExtra').at(-1),choices:shown};
}
/* the reader: the options drawn on the game's glyph places and the choice overlay's readings over them */
async function reader(browser,{extra,choices},fit=true){
 const page=await browser.newPage({viewport:{width:816,height:624}});
 await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
 await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
  switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
 await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
 try{return await page.evaluate(async({extra,choices,fit})=>{const b=window.__megulitChinese,send=window.readerEvent;
  const words=[['横浜','よこはま'],['第二','だいに'],['監獄島','かんごくとう'],['社','しゃ'],['下層街','かそうがい']],kata=s=>s.replace(/[ぁ-ゖ]/g,c=>String.fromCharCode(c.charCodeAt(0)+0x60));
  b.localTokenize=async text=>{const out=[];for(let i=0;i<text.length;){const hit=words.find(([w])=>text.startsWith(w,i));if(hit){out.push({surface:hit[0],reading:kata(hit[1]),pos:'名詞',source:'SudachiDict Full'});i+=hit[0].length;continue;}const c=text[i++];out.push({surface:c,reading:/[ぁ-ヿ]/.test(c)?kata(c):'',pos:'助詞',source:'SudachiDict Full'});}return out;};
  window.__megulitMode.set('translation');send({bound:true});
  send({gameProfile:{engine:'rpgmaker',gameKey:'x',draw:{placedRubyFit:fit}}});
  b.galLayout({clientX:0,clientY:0,clientWidth:816,clientHeight:624,readerX:60,readerY:440,readerWidth:700,readerHeight:170});
  b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
  b.applyGalPreferences({furigana:true,typewriterSpeed:0},{persist:false});
  b.textPlaceMode({on:true,game:'1'});b.textPlaceExtra(extra);send({hookChoices:choices});
  /* the page draws them when it gets to it (a busy machine: later than any fixed wait), then the readings settle */
  while(document.querySelectorAll('#megulit-place-extras .megulit-place-choice').length<choices.items.length)await new Promise(r=>setTimeout(r,50));
  await new Promise(r=>setTimeout(r,1500));
  const box=r=>[r.left,r.top,r.right,r.bottom].map(v=>Math.round(v*10)/10);
  const options=[...document.querySelectorAll('#megulit-place-extras .megulit-place-choice')].map(g=>{const spans=[...g.querySelectorAll('span')];return {text:g.textContent,sizes:[...new Set(spans.map(s=>parseFloat(s.style.fontSize)))],top:Math.min(...spans.map(s=>s.getBoundingClientRect().top)),bottom:Math.max(...spans.map(s=>s.getBoundingClientRect().bottom))};});
  const readings=[...document.querySelectorAll('.megulit-choice')].map(n=>[...n.querySelectorAll('.megulit-choice-jp rt')].filter(rt=>getComputedStyle(rt).visibility!=='hidden'&&rt.textContent).map(rt=>{const r=rt.getBoundingClientRect(),size=parseFloat(getComputedStyle(rt).fontSize),mid=(r.top+r.bottom)/2;/* its font box, in the middle of the taller box the browser gives a reading's row */return {text:rt.textContent,size,box:box({left:r.left,right:r.right,top:mid-size/2,bottom:mid+size/2})};}));
  return {options,readings};},{extra,choices,fit});}finally{await page.close();}
}

test('the key is on for an RPG Maker game nobody calibrated, off for a calibrated one and the kernel, and reaches the page script',t=>{
 assert.equal(Profiles.profileFor({engine:'rpgmaker'}).draw.rpgmUiSize,true);assert.equal(seededInput({engine:'rpgmaker'}).draw.rpgmUiSize,false);
 assert.equal(Profiles.profileFor({}).draw.rpgmUiSize,false);assert.equal(Profiles.profileFor({engine:'tyrano'}).draw.rpgmUiSize,false);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-choice-size-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const file of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(dir,file),'');
 const cfgOf=profile=>{
  const spawn=()=>{const c=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stdin:new PassThrough(),exitCode:null});c.stdin.on('data',()=>{});c.stdin.on('finish',()=>{if(c.exitCode===null){c.exitCode=0;c.emit('exit',0);c.emit('close',0);}});return c;};
  const h=new HookNative({native:dir,hook:dir,logs:dir},()=>{},spawn);clearInterval(h.timer);h.trace=()=>{};t.after(()=>h.stop());
  h.configure({hookAutoStart:true,bindEnabled:true,hookProfile:'embed',hookHide:true},{bound:true,gameProcessId:123,gameStarted:'639000000000000001',gameHwnd:'789',processName:'game'});
  h.setProfile(profile,{engine:profile.engine});const web=new W.WebTextPath({port:1});L.attach({path:'web',session:web},h);h.drawSync();return web.drawCfg;};
 assert.equal(cfgOf(Profiles.profileFor({engine:'rpgmaker'})).uiSize,true);
 assert.equal('uiSize' in cfgOf(seededInput({engine:'rpgmaker'})),false,'a calibrated game: the page script is configured as before');
 /* the page says the size only when asked: off, its records are the ones of main */
 assert.ok(game(true).extra.items.every(i=>i.emBox===1),JSON.stringify(game(true).extra.items.map(i=>i.emBox)));
 assert.ok(game(false).extra.items.every(i=>i.emBox===undefined));
});

test('every option is drawn at the game\'s size, and no reading lies on an option\'s glyphs',{skip:!chromium&&'playwright-core unavailable',timeout:120000},async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const profile=Profiles.profileFor({engine:'rpgmaker',exe:'D:/g/Game.exe'});
  const out=await reader(browser,game(profile.draw.rpgmUiSize),profile.draw.placedRubyFit),seen=JSON.stringify(out);
  assert.deepEqual(out.options.map(o=>o.text),OPTIONS,seen);
  /* the stand-in's font is 28 px on 36 px rows */
  assert.deepEqual(out.options.map(o=>o.sizes),OPTIONS.map(()=>[28]),'one size, the game\'s '+seen);
  const drawn=out.readings.flat();
  assert.ok(drawn.length>=4,'the readings are drawn '+seen);
  assert.equal(new Set(drawn.map(r=>r.size)).size,1,'at one size '+seen);assert.ok(drawn[0].size>=6,seen);
  /* a glyph's ink starts and ends a little inside its box (6 % of 28 px) */
  out.readings.forEach((list,i)=>{for(const r of list){
   assert.ok(r.box[3]<=out.options[i].top+2.2,r.text+' ends where its own option\'s glyphs start '+seen);
   if(i)assert.ok(r.box[1]>=out.options[i-1].bottom-2.2,r.text+' starts under the option above '+seen);}});
 }finally{await browser.close();}
});

test('rows too close for a reading: none is drawn, on any option',{skip:!chromium&&'playwright-core unavailable',timeout:120000},async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  /* the same options on 30 px rows of 28 px glyphs */
  const g=game(true);
  const squeeze=(y,i)=>y-i*6;
  g.extra={...g.extra,items:g.extra.items.map((it,i)=>({...it,rects:it.rects.map(r=>[r[0],squeeze(r[1],i),r[2],r[3]]),row:it.row&&[it.row[0],squeeze(it.row[1],i),it.row[2],squeeze(it.row[3],i)]}))};
  g.choices={...g.choices,items:g.choices.items.map((it,i)=>({...it,y0:squeeze(it.y0,i),y1:squeeze(it.y1,i),row:[it.row[0],squeeze(it.row[1],i),it.row[2],squeeze(it.row[3],i)]}))};
  const out=await reader(browser,g),seen=JSON.stringify(out);
  assert.deepEqual(out.options.map(o=>o.sizes),OPTIONS.map(()=>[28]),seen);
  assert.deepEqual(out.readings.flat(),[],'no reading '+seen);
 }finally{await browser.close();}
});
