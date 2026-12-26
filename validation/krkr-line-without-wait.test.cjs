// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* page.lineWithoutWait (on for a KiriKiri game nobody calibrated). 2026-12-23 KAG3, the options page 「どちらへ行こうか。」: the script asks
   and goes straight on to its options ([link] … [s]) with no click wait. The plug-in reported a sentence only at a click wait or a clear,
   so the question was drawn invisible and the reader had no place for it: it stood in neither until an option was picked. And the row
   under the line (the translation, or 翻译暂不可用) lay on the first option, whose place nobody had told the reader.
   The producer functions of native/krkrtext/script.inc run here through the TJS adapter of engine-draw-krkr.test.cjs on a stand-in KAG
   message layer; its records go through the kernel into the reader's page modules (headless Edge, off screen). No game, no DLL. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),vm=require('node:vm');
const TP=require('../core/text-paths.cjs'),ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs');
const {HookNative}=require('../core/hook-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs'),{seeded}=require('./helpers/kirikiri-seeded.cjs'),{GalNative}=require('../core/gal-native.cjs');
const root=path.join(__dirname,'..'),file=path.join(__dirname,'engine-draw-krkr.test.cjs'),source=fs.readFileSync(file,'utf8'),rig=new Module(file,module);
rig.filename=file;rig.paths=Module._nodeModulePaths(path.dirname(file));rig._compile(source.slice(0,source.indexOf("test('"))+'\nmodule.exports={harness,toJs,script};',file);
const {harness,toJs,script}=rig.exports,SEAM=')MGLT", LR"MGLT(';
const slice=(from,to)=>{const a=script.indexOf(from);assert.ok(a>0,'script has '+from);const b=to?script.indexOf(to,a):script.indexOf(SEAM,a);assert.ok(b>a,'end of '+from);return script.slice(a,b).split(SEAM).join('');};
const js=src=>toJs(src).replace(/\(a\*\)/g,'(...a)').replace(/\(\.\.\.\)/g,'(...arguments)');
const uncalibrated=()=>Profiles.profileFor({engine:'kirikiri'});
const QUESTION='どちらへ行こうか。',OPTIONS=['海へ行く','山へ行く'];

/* the message window of a 1280x720 KAG3 game; ctl = the control file the kernel writes for this profile */
function stage(profile){
 const h=harness({ctl:ED.krkrControlText(ED.settings(profile),new Map())}),S=h.sandbox;
 S.__megulitKrkrHide=()=>1;S.__megulitKrkrState=h.st;
 S.__io=(o,k)=>k==='ButtonLayer'?o instanceof h.ButtonLayer:k==='Layer'?o instanceof h.Layer&&!o.isMessage:!!o.isMessage;
 vm.runInContext('Array.prototype.assign=function(o){this.length=0;if(Array.isArray(o))this.push(...o);else for(const k of Object.keys(o))this.push(k,o[k]);return this;};',S);
 Object.assign(h.st,{line:0,uiLine:0,charsSent:0,clears:0,calls:0,hid:0,link:0,choiceDraws:0,art:0,skipped:0,skippedCls:'',drawOp:0,drawLo:256,drawQuiet:0,lastFont:'',fontReport:()=>{}});
 vm.runInContext('st.recs=[];st.wrapped=[];st.artSeen=[];',S);
 for(const part of [slice('st.send=function'),slice('st.track=function','   st.flush=function'),slice('st.flush=function','   /* the finished sentence was drawn again'),
  slice('st.hideOn=function','   /* engine-draw roles: a name plate or [link] text is never hidden'),slice('st.choicePage=function'),
  slice('st.install=function','   st.lb=function'),slice('st.shown=function','   /* Text architecture'),slice('st.vis=function','   /* the face the latest')])vm.runInContext(js(part),S);
 const drawn=[],L=new h.Layer();
 Object.assign(L,{name:'message0',isMessage:true,vertical:false,marginR:0,parent:h.base,lineLayerPos:0,row:0,lineLayerOriginY:0,lineLayerBase:30,fontSize:28,left:60,top:470,width:1160,height:230,chColor:0xffffff,inLink:-1});
 L.font.height=28;const ll=new h.Layer();ll.name='message0.line';ll.parent=L;ll.font.height=28;
 ll.drawText=function(x,y,text,color,op){drawn.push({text,op:op===undefined?255:op});};L.lineLayer=ll;L.children=[ll];
 L.processCh=function(ch){this.lineLayer.drawText(this.lineLayerPos,0,ch,this.chColor,255,true);this.lineLayerPos+=28;return false;};
 L.clear=function(){this.lineLayerPos=0;this.lineLayerOriginY=0;};
 h.base.children=[L];h.kag.fore.messages=[L];h.kag.back={messages:[]};h.st.ctl();h.st.install(L);
 const say=text=>{for(const ch of text)L.processCh(ch);};
 return {st:h.st,kag:h.kag,L,drawn,reports:h.reports,say,
  /* KAG3: [r] goes to the next row; beginHyperLink sets inLink to 0 for every link, endHyperLink puts it back to -1 and counts the link in numLinks */
  option(i,text){L.lineLayerPos=0;L.lineLayerOriginY=ll.top=44*(i+1);L.inLink=0;L.numLinks=i;say(text);L.inLink=-1;L.numLinks=i+1;},
  /* sentences told whole; what is told while one is typed (#typed) is hidden-line-on-page.test.cjs's */
  chars:()=>h.reports.filter(r=>r.startsWith('ToMe_CHARS ')&&!r.includes(' typing=1 ')),tick:n=>{for(let i=0;i<n;i++)h.st.vis();}};
}
/* the options page as the script runs it: question, options, [s] */
function optionsPage(profile,options=OPTIONS){const s=stage(profile);s.say(QUESTION);options.forEach((o,i)=>s.option(i,o));s.kag.inSleep=true;s.tick(4);return s;}

test('the key: on for a KiriKiri game nobody calibrated, off for a seeded one and every other engine; it reaches the plug-in as #linenowait',()=>{
 assert.equal(Profiles.get(uncalibrated(),'page.lineWithoutWait',null),true);
 assert.match(ED.krkrControlText(ED.settings(uncalibrated()),new Map()),/\r\n#linenowait\r\n/);
 for(const p of [seeded(),Profiles.profileFor({}),Profiles.profileFor({engine:'bgi'})]){assert.equal(Profiles.get(p,'page.lineWithoutWait',null),false);assert.doesNotMatch(ED.krkrControlText(ED.settings(p),new Map()),/linenowait/);}
});

test('a question that goes straight into its options is reported with its place, hidden as it was drawn, and the options with theirs',()=>{
 const s=optionsPage(uncalibrated()),recs=s.chars().map(TP.parseChars);
 assert.ok(recs.every(Boolean),s.chars().join('\n'));
 const line=recs.filter(r=>!r.role);assert.deepEqual(line.map(r=>[r.text,r.hidden]),[[QUESTION,true]],'once');
 assert.equal(line[0].rects.length,[...QUESTION].length);
 const at=recs.findIndex(r=>!r.role);assert.ok(recs.slice(0,at).every(r=>r.role!=='choice'),'the question before its options');
 for(const [i,o] of OPTIONS.entries()){const r=recs.filter(x=>x.role==='choice'&&x.id.endsWith(':'+i)).at(-1);assert.equal(r?.text,o);assert.equal(r.hidden,false);assert.equal(r.rects.length,[...o].length);}
});

test('a sentence the script stops after ([s] with no click wait, no option) is reported at the next tick',()=>{
 const s=stage(uncalibrated());s.say(QUESTION);s.tick(1);assert.deepEqual(s.chars(),[],'still being typed: the script has not stopped');
 s.kag.inSleep=true;s.tick(2);assert.deepEqual(s.chars().map(TP.parseChars).map(r=>r.text),[QUESTION]);
});

test('a seeded game: the plug-in ends a sentence only at a click wait or a clear, and says nothing of the options, as before',()=>{
 const s=optionsPage(seeded());assert.deepEqual(s.chars(),[]);
});

/* the records -> the kernel (HookNative, GalNative.hookEvent) -> what the window sends to the reader page. 2026-12-23, a cloud run of this
   branch: the options' record had no way through GalNative, so the page lacked them on a real game while a test that fed the placement passed */
function pages(records,profile,seen=()=>{}){
 const sent=[],P=new OverlayPlacement({send:m=>sent.push(m)});
 P.configure({textRenderer:'compositor'},{bound:true,clientWidth:1280,clientHeight:720});P.on=true;P.hiding=true;P.client=[1280,720];P.profile=profile;
 const h=Object.assign(Object.create(HookNative.prototype),{state:{},profile,gameProfile:profile,textPathActive:true,drawLog(){},engineDrawLine(){},nativeLineRuby(){},krkrLine(){},drawnSeen(){},trace(){},now:()=>1,notify(){},emit:m=>gal.hookEvent(m)});
 const gal=Object.assign(Object.create(GalNative.prototype),{placement:P,profile,state:{bound:true},preferences:{},hooks:h,onEvent:seen,send(){}});
 for(const r of records)h.charRects(r);
 return {P,page:sent.filter(m=>m.type==='textPlacePage'&&m.lines).at(-1)||null};
}
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
test('on the window: the question is drawn in its place and 翻译暂不可用 lies on none of the options',{skip:!chromium&&'playwright-core unavailable',timeout:60000},async()=>{
 const profile=uncalibrated(),s=optionsPage(profile),{page:sent}=pages(s.chars(),profile);
 assert.ok(sent,'the reader has a page for the question');
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  await page.setContent('<body class="megulit-gal-bound megulit-ui-translation"><div class="sentence-window"></div></body>');
  await page.evaluate(()=>{window.MeguLitProfile={get:(k,d)=>['page.engineRows','page.engineRowsFit','page.pageVerdict'].includes(k)?true:d};
   window.__megulitChinese={galStatus(){},galPreferences:()=>({translationAutoPlace:true}),galLayoutInfo:()=>({clientX:0,clientY:0,clientWidth:1280,clientHeight:720,workBottom:720})};});
  for(const f of ['island-page.js','hook-reader.js','text-place.js'])await page.addScriptTag({path:path.join(root,'web','reader','modules',f)});
  const out=await page.evaluate(({sent,QUESTION})=>{const b=window.__megulitChinese;
   b.textPlaceMode({on:true,game:'1'});b.galStatus({hookActive:true,hookSource:QUESTION,hookSourceEngine:'krkr',hookSourceLine:1,hookSequence:1});
   const row=document.createElement('div');row.className='megulit-cn-row';row.textContent='翻译暂不可用';document.querySelector('.megulit-hook-reader').append(row);
   b.textPlacePage(sent);
   return new Promise(r=>setTimeout(()=>{const box=e=>{const q=e.getBoundingClientRect();return [q.left,q.top,q.right,q.bottom];};
    r({row:box(row),tokens:[...document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .char-token')].map(e=>({t:e.textContent,box:box(e),shown:getComputedStyle(e).visibility!=='hidden'})),drawn:document.querySelectorAll('.megulit-old-line').length});},800));},{sent,QUESTION});
  const seen=JSON.stringify(out);
  assert.equal(out.tokens.map(t=>t.t).join(''),QUESTION,seen);assert.ok(out.tokens.every(t=>t.shown&&t.box[2]>t.box[0]),seen);
  assert.ok(Math.abs(out.tokens[0].box[0]-60)<=3,'where the game put it '+seen);
  assert.equal(out.drawn,0,'the options stay the game\'s own text '+seen);
  assert.ok(out.row[3]>out.row[1],seen);
  /* the options, as the game drew them: rows of 28 px glyphs */
  const options=s.chars().map(TP.parseChars).filter(r=>r.role==='choice').map(r=>[Math.min(...r.rects.map(q=>q[0])),Math.min(...r.rects.map(q=>q[1])),Math.max(...r.rects.map(q=>q[0]+q[2])),Math.max(...r.rects.map(q=>q[1]+q[3]))]);
  for(const o of options)assert.ok(out.row[2]<=o[0]||out.row[0]>=o[2]||out.row[3]<=o[1]||out.row[1]>=o[3],'the row lies on an option '+JSON.stringify(o)+' '+seen);
 }finally{await browser.close();}
});

/* 2026-12-25: the options fill the box down to its edge, and the translation is longer than what is left of the question's row: it went on
   over the first options, where their own translations stand */
test('on the window: a long translation of the question takes no option\'s row; it stays by the question and scrolls',{skip:!chromium&&'playwright-core unavailable',timeout:60000},async()=>{
 const profile=uncalibrated(),options=[...OPTIONS,'川へ行く','町へ行く','家へ帰ろうか'],s=optionsPage(profile,options),{page:sent}=pages(s.chars(),profile);
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  await page.setContent('<body class="megulit-gal-bound megulit-ui-translation"><div class="sentence-window"></div></body>');
  await page.evaluate(keys=>{window.MeguLitProfile={get:(k,d)=>k in keys?keys[k]:d};
   window.__megulitChinese={galStatus(){},galPreferences:()=>({translationAutoPlace:true}),galLayoutInfo:()=>({clientX:0,clientY:0,clientWidth:1280,clientHeight:720,workBottom:720})};},
   Object.fromEntries(['page.engineRows','page.engineRowsFit','page.pageVerdict','page.rowContinues','placement.translationAboveFirst'].map(k=>[k,Profiles.get(profile,k,false)])));
  for(const f of ['island-page.js','hook-reader.js','text-place.js'])await page.addScriptTag({path:path.join(root,'web','reader','modules',f)});
  const out=await page.evaluate(({sent,QUESTION})=>{const b=window.__megulitChinese;
   b.textPlaceMode({on:true,game:'1'});b.galStatus({hookActive:true,hookSource:QUESTION,hookSourceEngine:'krkr',hookSourceLine:1,hookSequence:1});
   const row=document.createElement('div');row.className='megulit-cn-row';row.textContent='往哪边走好呢？这条路通向海边，那条路通向山里，天快黑了，得赶紧决定才行。'.repeat(4);document.querySelector('.megulit-hook-reader').append(row);
   b.textPlacePage(sent);
   return new Promise(r=>setTimeout(()=>{const q=row.getBoundingClientRect();r({row:[q.left,q.top,q.right,q.bottom],scroll:row.hasAttribute('data-scroll'),all:row.scrollHeight>row.clientHeight});},800));},{sent,QUESTION});
  const seen=JSON.stringify(out),tops=s.chars().map(TP.parseChars).filter(r=>r.role==='choice').map(r=>Math.min(...r.rects.map(q=>q[1])));
  assert.equal(new Set(tops).size,options.length);
  assert.ok(out.row[3]>out.row[1],seen);assert.ok(out.row[3]<=Math.min(...tops)+1,'it reaches the rows of the options '+Math.min(...tops)+' '+seen);
  assert.ok(out.scroll&&out.all,'the rest comes with the wheel '+seen);
 }finally{await browser.close();}
});

test('each option goes to the reader whole, on its own, for a translation beside its row',{timeout:60000},async()=>{
 const profile=uncalibrated(),s=optionsPage(profile),tracker=new ED.UiTracker({defer(){}}),out=[];
 pages(s.chars(),profile,m=>{if(m.type==='hookDrawUi')out.push(...tracker.feed(m));});
 assert.deepEqual(out.map(m=>[m.text,m.role,m.beside]),OPTIONS.map(o=>[o,'choice',true]),'never the first character alone, never two options in one');
 pages(optionsPage(seeded()).chars(),seeded(),m=>assert.notEqual(m.type,'hookDrawUi'));
 if(!chromium)return;
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  await page.setContent('<body class="megulit-gal-bound megulit-ui-translation"></body>');
  await page.evaluate(()=>{window.__megulitChinese={galLayoutInfo:()=>({clientX:0,clientY:0,clientWidth:1280,clientHeight:720,workBottom:720})};});
  await page.addScriptTag({path:path.join(root,'web','reader','modules','art-text.js')});
  const boxes=await page.evaluate(items=>{for(const m of items)window.__megulitChinese.artText({...m,translation:'去看看'});
   return new Promise(r=>setTimeout(()=>r([...document.querySelectorAll('.megulit-art-cn')].map(e=>{const q=e.getBoundingClientRect();return [q.left,q.top,q.right,q.bottom];})),300));},out);
  assert.equal(boxes.length,2);
  boxes.forEach((b,i)=>{const row=out[i].rows[0],mid=(b[1]+b[3])/2;assert.ok(b[0]>=row.x+row.w&&mid>row.y&&mid<row.y+row.h,'beside its own row '+JSON.stringify([b,row]));});
 }finally{await browser.close();}
});

test('the layer is cleared: its options leave the page',()=>{
 const profile=uncalibrated(),s=optionsPage(profile),shown=s.chars();
 assert.deepEqual(pages(shown,profile).P.rowPage.map(r=>r.text),[QUESTION,...OPTIONS]);
 s.st.linkClear(s.st.recs[0]);const gone=s.chars().slice(shown.length);assert.equal(gone.length,1);
 assert.deepEqual(pages([...shown,...gone],profile).P.rowPage.map(r=>r.text),[QUESTION]);
});
