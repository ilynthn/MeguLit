// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-31 千恋＊万花（千恋万花）: the name plate stands right over the first row of the dialogue, and the reading of 客 in 「お客さん…」 lay on it. The
   engine layer knows the plate (MessageLayer.nameLayer) and said nothing of it while the game draws its own name. The producer functions of
   native/krkrtext/script.inc run here on the stand-in plate of krkr-hide-names.test.cjs, and the reader draws what they reported: no game, no DLL. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),vm=require('node:vm');
const ED=require('../core/engine-draw.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs'),{seeded}=require('./helpers/kirikiri-seeded.cjs');
const file=path.join(__dirname,'krkr-hide-names.test.cjs'),source=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),rig=new Module(file,module);
rig.filename=file;rig.paths=Module._nodeModulePaths(__dirname);
rig._compile(source.slice(0,source.indexOf("\ntest('"))+'\n'+source.slice(source.indexOf('class Plate{'),source.indexOf('const near='))+'\nmodule.exports={yuzu,js,slice};',file);
const {yuzu,js,slice}=rig.exports;
const TEXT='「お客さん、終点ですよ」',CELL=28,WORDS={客:'きゃく',終点:'しゅうてん'};
/* a game a seed knows, the name left to the game: what its control file really says. The first row's letters begin at y 548 */
function game({plate=true}={}){
 const said=[];new ED.EngineDraw({profile:seeded(),transport:{write:c=>said.push(ED.krkrControlText(c,new Map())),stop(){said.push('');}}});
 const y=yuzu({ctl:said.at(-1)||'#cfg roles=0 embed=0 zh=0\r\n'}),S=y.h.sandbox;
 vm.runInContext(js(slice('st.trDone=function').replace(/%\[\]/g,'({})')),S);
 Object.assign(y.st,{trLine:0,trText:'',trKey:'',charsSent:0,trRestore(){},trClear(){},trNote(why){throw Error(why);},trUi:()=>false,trLayer:()=>y.L,trOwn:()=>true,trHide(){},screen:()=>[1280,720]});
 Object.assign(y.L,{height:220,marginL:20,marginT:48});y.nl.left=20;y.nl.top=8;if(!plate)y.L.nameLayer=undefined;
 const say=text=>{y.st.trDone({getCharacters:()=>vm.runInContext('('+JSON.stringify([...text].map((c,i)=>({text:c,x:CELL*i,y:0,cw:CELL,size:CELL})))+')',S)});return y.records().filter(r=>r.role!=='name').at(-1);};
 return {...y,say};
}

test('the sentence carries the lower edge of the name the game draws over it; none for a line without a speaker or a plate that is not shown',()=>{
 const y=game();
 y.L.processName('廉太郎');const said=y.say(TEXT);
 assert.equal(said.text,TEXT);assert.ok(said.over>=500+8+30&&said.over<=500+8+34,'the ink of the name, not the box of its plate: '+said.over);
 assert.ok(y.nl.ink>0,'the name stays the game\'s');
 y.L.processName('');assert.equal(y.say('朝になった。').over,undefined);
 y.L.processName('茉子');y.nl.visible=false;assert.equal(y.say('「はい」').over,undefined);
 y.nl.visible=true;y.nl.top=-200;assert.equal(y.say('「あの」').over,undefined,'a plate away from the row');
 assert.equal(game({plate:false}).say(TEXT).over,undefined);
});

test('a reading of the first row stays under the name of the game',{timeout:90000},async t=>{
 let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{return t.skip('playwright-core unavailable');}
 const y=game();y.L.processName('廉太郎');const named=y.say(TEXT),low=500+8+32;
 y.L.processName('');const bare=y.say('、'+TEXT.slice(1));bare.text=TEXT;
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});t.after(()=>browser.close());
 const profile=require('../core/profiles/index.cjs').profileFor({exeSha256:'fd37d708774f8f45fa32375ec067f58c04038e17fc1c4e5180e9eed9092434d3'}),root=path.join(__dirname,'..');
 const look=async (rec,size=28,at=null)=>{
  const sent=[],at0=at?.y?{...rec,over:at.over,rects:rec.rects.map(r=>[r[0],at.y,r[2],r[3]])}:rec,placement=new OverlayPlacement({send:m=>{if(/^textPlace/.test(m.type))sent.push(m);}});
  placement.profile=profile;const shown=at?.growsDown===false?{...profile,placement:{...profile.placement,translationGrowsDown:false}}:profile;placement.configure({},{bound:true,clientWidth:1280,clientHeight:720});placement.on=placement.hiding=true;
  placement.hook({type:'hookCharRects',...at0,hidden:true});if(at?.tag)sent.push({type:'textPlaceDrawn',rects:null,tags:[at.tag],client:[1280,720]});
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
  await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
   switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
  await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
  const seen=await page.evaluate(async({profile,sent,TEXT,WORDS,size})=>{const b=window.__megulitChinese,send=window.readerEvent,cut=new RegExp(Object.keys(WORDS).join('|')+'|.','gsu');
   b.localTokenize=async text=>text.match(cut).map(c=>({surface:c,reading:WORDS[c]||'',pos:'名詞',source:'SudachiDict Full'}));
   window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
   b.galLayout({clientX:0,clientY:0,clientWidth:1280,clientHeight:720,readerX:20,readerY:500,readerWidth:1240,readerHeight:200});
   b.applyGalPreferences({furigana:true,japaneseSize:size,typewriterSpeed:0},{persist:false});b.textPlaceMode({on:true,game:'1'});
   send({hookActive:true,hookSource:TEXT,hookSequence:1,hookSourceEngine:''});
   for(const m of sent)send(m);await new Promise(r=>setTimeout(r,1800));
   return Object.fromEntries([...document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .megulit-ruby-base[data-megulit-reading]')].map(n=>{
    const s=getComputedStyle(n,'::before'),em=parseFloat(s.fontSize),flat=new DOMMatrix(s.transform).d,middle=n.getBoundingClientRect().top+parseFloat(s.top)-em*flat/2;
    const c=document.createElement('canvas').getContext('2d');c.font=em+'px '+s.fontFamily;const m=c.measureText(WORDS[n.textContent]),base=(m.fontBoundingBoxAscent-m.fontBoundingBoxDescent)/2;
    return [n.textContent,{size:em*flat,top:middle-(m.actualBoundingBoxAscent-base)*flat,glyph:n.firstElementChild.getBoundingClientRect().top,cell:parseFloat(getComputedStyle(n.firstElementChild).fontSize)}];}));
  },{profile:shown,sent,TEXT,WORDS,size});
  await page.close();return seen;
 };
 const plain=await look(bare),seen=await look(named),told=JSON.stringify({low,plain,seen});t.diagnostic(told);
 assert.deepEqual(Object.keys(seen),['客','終点'],told);
 assert.ok(plain.客.top<low-1,'without a name the reading has the room it always had '+told);
 /* 2027-01-02 うたわれるもの 散りゆく者への子守唄（传颂之物）: no name told, a dark tag seen in the picture over the first characters alone */
 const over=bare.rects.slice(0,3),tagged=await look(bare,28,{tag:[over[0][0]-20,500,over[2][0]+over[2][2]-over[0][0]+20,low-500]}),seenTag=JSON.stringify({low,plain,tagged});t.diagnostic(seenTag);
 assert.ok(tagged.客.top>=low-1,'under the tag '+seenTag);assert.ok(tagged.客.size>=6,'still readable '+seenTag);assert.deepEqual(tagged.終点,plain.終点,'beside the tag nothing changes '+seenTag);assert.equal(tagged.客.glyph,plain.客.glyph,seenTag);
 /* letters larger than the game's: hardly any room is left under the name. The line stands lower, the reading keeps a size to read */
 const near=560,large=await look(named,34,{over:near,y:548}),big=JSON.stringify({near,large});t.diagnostic(big);
 for(const w of ['客','終点']){assert.ok(large[w].top>=near-1,'under the name '+big);assert.ok(large[w].size>=34*.3,'large enough to read '+big);}
 /* a long line under a name: its rows and one row of the translation fit the box, so the text does not go up over the name */
 const long=await look(named,34,{over:640,y:648,growsDown:false}),far=JSON.stringify({long});t.diagnostic(far);
 for(const w of ['客','終点'])assert.ok(long[w].glyph>=640-1,'the text stays under the name '+far);
 for(const w of ['客','終点']){assert.ok(seen[w].top>=low-1,'under the name '+told);assert.ok(seen[w].size>=6,'still readable '+told);assert.equal(seen[w].glyph,plain[w].glyph,told);assert.equal(seen[w].cell,plain[w].cell,told);}
});
