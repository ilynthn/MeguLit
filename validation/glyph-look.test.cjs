// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 没人校准过的游戏：引擎最多报得出正文的颜色，描边、投影、笔画粗细谁也没报，阅读层把「白粗体黑描边」画成淡色细字（云端实测
   十种引擎十三部）。draw.lookFromPicture 让阅读层在一句停稳后看一眼：同一刻的画面，游戏的字不在时一张、在时一张，差出来的就是游戏的字。
   这里钉三段：两张画面里量出来的数（native/GlyphLook.cs，合成画面），量的时机和收尾（core/glyph-look.cjs 走真实的 HookNative →
   OverlayPlacement），量到的数在阅读层画成什么样。各引擎一条用的是云端那次画面上量到的真实数字。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const ROOT=path.join(__dirname,'..'),csc=path.join(process.env.SystemRoot||'','Microsoft.NET','Framework64','v4.0.30319','csc.exe');
const windows=process.platform==='win32'&&fs.existsSync(csc);
const Profiles=require('../core/profiles/index.cjs'),L=require('../core/glyph-look.cjs'),B=require('../core/engine-body.cjs'),G=require('../web/reader/modules/game-style.js');
const {formatChars,parseChars}=require('../core/text-paths.cjs'),{live}=require('./helpers/engine-body-live.cjs');

let cases;
function replay(t){
 if(cases)return cases;
 const work=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'glyph-look-'));t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
 const exe=path.join(work,'look.exe');
 execFileSync(csc,['/nologo','/optimize+','/langversion:5','/codepage:65001','/platform:x64','/out:'+exe,'/reference:System.dll','/reference:System.Core.dll','/reference:System.Drawing.dll','/reference:System.Web.Extensions.dll',
  ...['native/GlyphLook.cs','validation/helpers/GlyphLookReplay.cs'].map(f=>path.join(ROOT,f))],{windowsHide:true,timeout:240000});
 const out=execFileSync(exe,[],{windowsHide:true,timeout:120000,encoding:'utf8'});
 return cases=Object.fromEntries(out.trim().split(/\r?\n/).map(l=>{const i=l.indexOf(' '),{look:v}=JSON.parse(l.slice(i+1));
  return [l.slice(0,i),v&&{fill:v.Fill,edge:v.Edge,around:v.Around,below:v.Below,stemX:v.StemX,em:v.Em}];}));
}
const near=(got,want,by,what)=>assert.ok(Math.abs(got-want)<=by,`${what}: ${got}, drawn ${want}`);
const off=(a,b)=>a.reduce((n,v,i)=>n+Math.abs(v-b[i]),0);

test('桥里编进了读画法的那一份',()=>{
 for(const f of ['native/Build-GalWindowBridge.ps1','native/native-builds.json','tools/build-reader-bridge.ps1'])assert.match(fs.readFileSync(path.join(ROOT,f),'utf8'),/GlyphLook\.cs/,f);
});

test('两张画面里量出填充色、描边、投影和笔画粗细',{skip:!windows&&'needs the .NET Framework compiler'},t=>{
 const c=replay(t);
 for(const [name,fill,edge,around,below] of [['bold-outline',[255,255,255],[6,6,14],2,3],['dark-in-white',[41,63,84],[239,253,255],2,2],['run-of-colours',[208,187,190],[6,6,14],2,3],['untold',[244,248,251],[13,23,47],1,2],['shadow',[255,255,255],[6,6,14],0,2],['named-top-colour',[100,230,230],[6,6,14],2,2]]){
  assert.ok(off(c[name].fill,fill)<=(name==='named-top-colour'?40:15),`${name} fill ${c[name].fill}`);assert.ok(off(c[name].edge,edge)<=15,`${name} edge ${c[name].edge}`);
  near(c[name].around,around,.3,name+' outline');near(c[name].below,below,.3,name+' below');
 }
 for(const name of ['thin','bold'])assert.equal(c[name].edge,null,name+': a letter without an outline gets none');
 assert.ok(c.bold.stemX>c.thin.stemX*1.5,'thick strokes are told from thin ones');near(c['bold-outline'].stemX,c.bold.stemX,.2,'an outline does not count as stroke');
 assert.equal(c['not-drawn'],null,'the game did not draw its text again: nothing is said');
});

/* sample, the colour its record names, what native/GlyphLook.cs measured on the two pictures (px) -> what the reader paints */
const px=(fill,edge,around,below,stem,em)=>({fill:[1,3,5].map(i=>parseInt(('#'+fill).substr(i,2),16)),edge:edge&&[1,3,5].map(i=>parseInt(('#'+edge).substr(i,2),16)),around:around*em,below:below*em,stemX:stem*em,em});
const REAL=[
 ['S22 Softpal','',px('f4f8fb','0d172f',.038,.054,.104,26),{color:'#f4f8fb',edge:'#0d172fff',stroke:.038,shadow:.016}],
 ['S28','14426c',px('293f54','effdff',.033,.028,.063,26),{color:'#293f54',edge:'#effdffff',stroke:.033,shadow:0}],
 ['S35 Unity','ffffff',px('fdfdfd','2f2f2f',.051,.043,.118,45),{color:'#ffffff',edge:'#2f2f2fff',stroke:.051,shadow:0}],
 ['S39 LiveMaker','ffffff',px('eff2ff','17148a',.069,.072,.107,23),{color:'#ffffff',edge:'#17148aff',stroke:.069,shadow:0}],
 ['S42','ffffff',px('fdfcfb','070403',.041,.062,.108,34),{color:'#ffffff',edge:'#070403ff',stroke:.041,shadow:.021}],
 ['S45','',px('fbf9f5','27231c',.04,.08,.118,20),{color:'#fbf9f5',edge:'#27231cff',stroke:.04,shadow:.04}],
 ['S50 粗体渐变','f0b0b0',px('cfb5b6','06060e',.037,.069,.101,30),{color:'#cfb5b6',edge:'#06060eff',stroke:.037,shadow:.032}],
 ['S60 NeXAS','f0f0f0',px('edeff1','23292e',.03,.03,.11,33),{color:'#f0f0f0',edge:'#23292eff',stroke:.03,shadow:0}],
 ['S59 DxLib','ffffff',px('fbfcfb','04070d',.072,.072,.09,27),{color:'#ffffff',edge:'#04070dff',stroke:.072,shadow:0}],
 ['S61 CMVS 青到白的渐变','00dfdf',px('90dad9','020c07',.063,.063,.094,32),{color:'#90dad9',edge:'#020c07ff',stroke:.063,shadow:0}],
];
/* what the reader paints a record with, after the record went over the wire */
const painted=rec=>{const r=parseChars(formatChars({engine:'softpal',line:1,hidden:true,sw:1280,sh:720,rects:[[1,1,26,26]],text:'あ',...rec}));return G.linePaint(G.clean({}),'あ',r.color?'#'+r.color.replace('#',''):'',r.color?{fill:'#'+r.color.replace('#',''),look:r.look}:null);};
for(const [name,color,look,want] of REAL)test(`${name}：量到的画法就是阅读层画的，逐句留各自的颜色`,()=>{
 const learned=L.decide(look),looks={[color||'-']:learned},p=painted(L.paint(looks,{color}));
 assert.equal(p.color,want.color);assert.equal(p.edge,want.edge);assert.equal(p.stroke,want.stroke);near(p.stem,look.stemX/look.em,.001,'stem');
 if(want.shadow)assert.equal(p.glow,`${want.shadow}em ${want.shadow}em 0em ${want.edge}`);else assert.equal(p.glow,'none');
 if(color){const other=painted(L.paint(looks,{color:want.edge==='#effdffff'?'204020':'a0f0c0'}));assert.equal(other.color,want.edge==='#effdffff'?'#204020':'#a0f0c0','the next sentence comes in its own colour');assert.equal(other.edge,want.edge);assert.equal(other.stroke,want.stroke);}
});
test('没量到时记录原样；引擎自己报全了画法的不动；引擎报了描边色的句子留自己的描边色',()=>{
 assert.equal(L.paint({},{color:'ffffff'}),null);
 const looks={ffffff:L.decide(REAL[3][2])};
 assert.equal(L.paint(looks,{color:'ffffff',look:'none'}),null);
 assert.equal(L.paint(looks,{color:'ffffff',look:'s:0.05:102030ff;h:1:1:0:000000ff'}),null);
 assert.match(L.paint(looks,{color:'ffffff',look:'s:0.05:8a1414ff'}).look,/^o:0\.069:8a1414ff;/);
});

const P='ToMe_DRAWRUN engine=softpal ',LINE='今日は雨の音で目が覚めた',UNSEEDED=Profiles.profileFor({engine:'softpal',exe:'game.exe'});
const say=(g,n,text)=>B.receive(g.hook,P+`body=${n} at=0 canvas=1280,720 size=26 color=- pen=${[...text].map((_,i)=>`${200+i*26},534,26`).join(';')} text=${text}`);
const MEASURED={fill:[244,248,251],edge:[13,23,47],around:1,below:1.4,stemX:2.7,em:26};
const later=ms=>new Promise(r=>setTimeout(r,ms));
function rig(t,profile=UNSEEDED){
 const g=live(t,profile),h=g.hook,asked=[],text=[];h.enabled=true;h.ownTextFn=()=>true;h.preferences={...h.preferences,hookHide:true};h.windowState={bound:true,clientWidth:1280,clientHeight:720};
 h.lookStandsMs=20;h.lookRehideMs=10;h.lookOverMs=10;h.lookRead=m=>asked.push(m);h.syncSourceHide=()=>{};h.syncEngineHide=()=>text.push(h.lookThrough===true?'game':'hidden');
 return {...g,asked,text,/* the line the reader was told to draw, with its look */line:()=>g.sent.filter(m=>m.type==='textPlace'&&m.text).at(-1)};
}
test('一句停稳后：先拍没有游戏字的一张，放出来拍第二张，马上再藏好，这一句就换成游戏的画法',async t=>{
 const g=rig(t);say(g,1,LINE);assert.equal(g.line().look,undefined);
 await later(60);assert.deepEqual(g.asked.map(m=>m.phase),['without']);assert.deepEqual(g.text,[],'the game stays hidden until the first picture is there');
 assert.equal(g.asked[0].cells.split(';').length,[...LINE].length);
 g.hook.lookAnswer({id:g.asked[0].id,phase:'without',ok:true});assert.deepEqual(g.text,['game']);assert.equal(g.asked.at(-1).phase,'with');
 g.hook.lookAnswer({id:g.asked[0].id,phase:'with',ok:true,look:MEASURED});
 assert.deepEqual(g.text,['game']);assert.match(g.line().look,/^o:0\.038/,'the reader paints like the game while the game still stands under it: no line that changes twice');
 await later(40);assert.deepEqual(g.text,['game','hidden']);assert.equal(g.asked.at(-1).phase,'end');
 assert.equal(g.line().text,LINE);assert.equal(String(g.line().color).replace('#',''),'f4f8fb');assert.match(g.line().look,/^o:0\.038:0d172fff;h:0\.015:0\.015:0:0d172fff;w:0\.104$/);
 const next='窓の外はまだ暗かった';say(g,2,next);assert.equal(g.line().text,next);assert.match(g.line().look,/^o:0\.038/,'the next sentence has it from its first frame');
 await later(60);assert.equal(g.asked.length,3,'one look a colour: the game is not shown again');
});
test('放出来的那一刻引擎报的东西先收着，藏好后按顺序交出去',async t=>{
 const g=rig(t),got=[];g.hook.replay=m=>got.push(m.n);say(g,1,LINE);await later(60);
 assert.equal(L.hold(g.hook,{type:'hookEngineDraw',n:0}),false,'nothing waits while the game is hidden');
 g.hook.lookAnswer({id:g.asked[0].id,phase:'without',ok:true});
 assert.equal(L.hold(g.hook,{type:'hookEngineDraw',n:1}),true);assert.equal(L.hold(g.hook,{type:'hookHeartbeat',n:2}),false);
 g.hook.lookAnswer({id:g.asked[0].id,phase:'with',ok:true,look:MEASURED});assert.equal(L.hold(g.hook,{type:'hookEngineDraw',n:3}),true);assert.deepEqual(got,[]);
 await later(40);assert.deepEqual(got,[1,3]);assert.equal(L.hold(g.hook,{type:'hookEngineDraw',n:4}),false);
});
test('看到一半翻到下一句：立刻藏回去，不等画面',async t=>{
 const g=rig(t);say(g,1,LINE);await later(60);g.hook.lookAnswer({id:g.asked[0].id,phase:'without',ok:true});assert.deepEqual(g.text,['game']);
 g.hook.emitSource('窓の外はまだ暗かった','live');assert.deepEqual(g.text,['game','hidden']);assert.equal(g.hook.lookThrough,false);
});
test('游戏放开后不重画自己的字：试三次就不再试，画面留在藏好的样子',async t=>{
 const g=rig(t);
 for(let n=1;n<=5;n++){say(g,n,LINE+'あいうえお'.slice(0,n));await later(60);const m=g.asked.at(-1);if(m?.phase==='without'){g.hook.lookAnswer({id:m.id,phase:'without',ok:true});g.hook.lookAnswer({id:m.id,phase:'with',ok:false,reason:'nothing drawn'});}await later(40);}
 assert.equal(g.asked.filter(m=>m.phase==='without').length,3);assert.equal(g.text.at(-1),'hidden');assert.equal(g.line().look,undefined);
});
test('这台电脑上量过的游戏，下次开第一句就是它的画法，不再放出来看',async t=>{
 const g=rig(t);g.hook.lookStorage={run:g.hook.layoutRun(),load:()=>({'-':L.decide(MEASURED)}),save(){}};say(g,1,LINE);
 assert.match(g.line().look,/^o:0\.038/);await later(60);assert.deepEqual(g.asked,[]);
});
test('关掉再开：存下来的画法和读过的暗度原样读回来，第一句就用，一眼都不用再看',async t=>{
 const Auto=require('../core/auto-profile.cjs'),root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-look-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const key='c'.repeat(64),disk=g=>{g.hook.lookStorage={run:g.hook.layoutRun(),load:()=>Auto.lookLoad(root,key),save:l=>Auto.lookStore(root,key,l)};};
 const known={fill:'f0f0f0',edge:'0a0a14',line:.04,shadow:0,stem:.09};Auto.lookStore(root,key,{f0f0f0:known,a0a0f0:{...known,fill:'a0a0f0'}});
 const first=rig(t,NEXAS);disk(first);for(const [i,l] of PAGE.entries())tell(first,i+1,l);await later(60);const m=first.asked[0];
 first.hook.lookAnswer({id:m.id,phase:'without',ok:true});first.hook.lookAnswer({id:m.id,phase:'with',ok:true,look:{fill:[120,120,120],edge:null,em:33}});await later(40);
 const again=rig(t,NEXAS);disk(again);for(const [i,l] of PAGE.entries())tell(again,i+1,l);
 assert.equal(again.page().dim,.5);assert.match(again.line().look,/^o:0\.04:0a0a14ff/);await later(60);assert.deepEqual(again.asked,[]);
 assert.equal(Auto.list(root).length,0,'not taken for a calibration record');Auto.clear(root,key);assert.equal(Auto.lookLoad(root,key),null);
});
test('悬浮框、按住快进、有种子的游戏都不看',async t=>{
 const cover=rig(t);cover.hook.preferences={...cover.hook.preferences,coverFrame:true};say(cover,1,LINE);
 const skip=rig(t);say(skip,1,LINE);skip.hook.skipKey=true;
 await later(60);assert.deepEqual(cover.asked,[]);assert.deepEqual(skip.asked,[]);
 for(const engine of ['softpal','livemaker','nexas','unity','kirikiri'])assert.equal(L.wanted({profile:require('./helpers/kirikiri-seeded.cjs').seededInput({engine})}),false,engine);
 for(const engine of ['tyrano','rpgmaker'])assert.equal(L.wanted({profile:Profiles.profileFor({engine})}),false,engine+' tells the look itself');
});

/* S60 NeXAS，整屏一页，每个人物一种颜色，读过的句子暗一半：a0a0f0 的那句读过后是 505078，f0f0f0 的是 787878（云端画面上量到的）。
   以前整页都用当前这句的颜色 */
const NEXAS=Profiles.profileFor({engine:'nexas',exe:'game.exe'}),PAGE=[['「でも、換気だけはしてあったのかも？」','a0a0f0'],['適当に指を這わすも、汚れはそれほどつかない。','f0f0f0'],['「さっきも用務員さんとすれ違ったし」','a0a0f0']];
const tell=(g,n,[text,color])=>B.receive(g.hook,`ToMe_DRAWRUN engine=nexas body=${n} at=0 canvas=1280,720 size=33 color=ff${color} pen=${[...text].map((_,i)=>`${90+i*33},${60+n*60},33`).join(';')} text=${text}`);
async function readPage(t,profile=NEXAS){
 const g=rig(t,profile),known={fill:'f0f0f0',edge:'0a0a14',line:.04,shadow:0,stem:.09};
 g.hook.lookStorage={run:g.hook.layoutRun(),load:()=>({f0f0f0:known,a0a0f0:{...known,fill:'a0a0f0'}}),save:l=>{g.saved=l;}};
 for(const [i,l] of PAGE.entries())tell(g,i+1,l);
 return g;
}
test('一页好几句：每句留自己的颜色，读过的和游戏一样暗，一部游戏只量一次',async t=>{
 const g=await readPage(t);assert.deepEqual(g.page().lines.map(l=>l.color),['#a0a0f0','#f0f0f0','#a0a0f0']);assert.equal(g.page().dim,undefined);
 await later(60);assert.equal(g.asked.length,1);const m=g.asked[0],want=[...PAGE[1][0]].map((_,i)=>`${90+i*33},180,33,33`).join(';');assert.equal(m.cells,want,'the line above the newest one is looked at');
 g.hook.lookAnswer({id:m.id,phase:'without',ok:true});g.hook.lookAnswer({id:m.id,phase:'with',ok:true,look:{fill:[120,120,120],edge:null,em:33}});await later(40);
 assert.equal(g.page().dim,.5);assert.deepEqual(g.saved.earlier,{dim:.5});assert.equal(g.text.at(-1),'hidden');
 tell(g,4,['次の文がここに出てくるはずだ',  'f0f0f0']);await later(60);assert.equal(g.page().dim,.5);assert.equal(g.asked.filter(a=>a.phase==='without').length,1);
 assert.equal(L.dim([238,239,240],'#f0f0f0'),1,'a game that leaves them as they were');
});
test('有种子的游戏：一页还是跟当前这句的颜色',async t=>{
 const g=await readPage(t,{...NEXAS,draw:{...NEXAS.draw,lookFromPicture:false},page:{...NEXAS.page,lineColors:Profiles.get(require('./helpers/kirikiri-seeded.cjs').seededInput({engine:'nexas'}),'page.lineColors',null)}});
 assert.deepEqual(g.page().lines.map(l=>l.color),[undefined,undefined,undefined]);await later(60);assert.deepEqual(g.asked,[]);
});

test('阅读层：描边宽度、描边色、投影和粗细都画在字上',{timeout:120000},async t=>{
 let chromium;try{({chromium}=require('./helpers/playwright.cjs'));}catch{t.skip('playwright-core unavailable');return;}
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 /* the reader's own font comes in after the line stands, as on a computer that just started the app */
 await page.route('http://reader.test/**',async route=>{const asset=path.join(ROOT,'web',new URL(route.request().url()).pathname);if(/NotoSansJP/.test(asset))await later(1500);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
 await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
  switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
 await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
 const g=rig(t);g.hook.lookStorage={run:g.hook.layoutRun(),load:()=>({'-':L.decide(MEASURED)}),save(){}};say(g,1,LINE);g.hook.deliverSource(LINE,'live');await later(300);
 const sent=[...g.sent.filter(m=>/^textPlace/.test(m.type)),...g.events.filter(m=>m.hookSource)];
 const look=await page.evaluate(async({profile,sent})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));
  window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});b.galLayout({clientX:0,clientY:0,clientWidth:1280,clientHeight:720,readerX:120,readerY:500,readerWidth:1040,readerHeight:180});
  b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});b.textPlaceMode({on:true,game:'1'});for(const m of sent)send(m);
  let el;for(let n=0;n<200&&!(el=document.querySelector('.sentence-window .sentence-text .char-token'));n++)await wait(20);await document.fonts.load('26px "Noto Sans JP"','日本');await wait(400);el=document.querySelector('.sentence-window .sentence-text .char-token');
  const s=getComputedStyle(el),size=parseFloat(s.fontSize),box=document.querySelector('.sentence-window .sentence-text').getBoundingClientRect();return {box:[box.x,box.y,box.width,box.height],size,color:s.webkitTextFillColor||s.color,stroke:parseFloat(s.webkitTextStrokeWidth),edge:s.webkitTextStrokeColor,shadow:s.textShadow,weight:s.fontWeight,order:s.paintOrder,thin:b.lineWeight(.06),thick:b.lineWeight(.14)};
 },{profile:g.hook.profile,sent});
 assert.equal(look.color,'rgb(244, 248, 251)');assert.match(look.edge,/^(rgb\(13, 23, 47\)|color\(srgb 0\.0509\d* 0\.0901\d* 0\.1843\d*\))$/);near(look.stroke/look.size,.076,.01,'outline, both sides of the letter\'s border');
 assert.match(look.order,/stroke/,'the outline lies under the letter, so the letter keeps its thickness');assert.match(look.shadow,/^(rgb\(13, 23, 47\)|color\(srgb 0\.0509)/);
  assert.ok(look.thin<=400&&look.thick>=600&&Number(look.weight)>=look.thin&&Number(look.weight)<=look.thick,JSON.stringify(look));
 /* how thick the letters come out on the screen: as thick as the game's (its strokes: .104 of the font size), light letters too */
 const [x,y,width,height]=look.box,shot=(await page.screenshot({clip:{x,y,width,height}})).toString('base64');
 const drawn=await page.evaluate(async({shot,size})=>{const i=new Image();i.src='data:image/png;base64,'+shot;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const g=c.getContext('2d');g.drawImage(i,0,0);const px=g.getImageData(0,0,c.width,c.height).data,runs=[];
  for(let y=0;y<c.height;y++){let sum=0,most=0;for(let x=0;x<=c.width;x++){const v=x<c.width?Math.max(0,(px[(y*c.width+x)*4]-60)/184):0;if(v>.05){sum+=v;most=Math.max(most,v);}else{if(most>=.6&&sum<=size*.3)runs.push(sum);sum=most=0;}}}runs.sort((a,b)=>a-b);return runs[runs.length>>1]/size;},{shot,size:look.size});
 near(drawn,MEASURED.stemX/MEASURED.em,.012,'strokes on the screen, weight '+look.weight);
 /* the page of three sentences, the two already read darker */
 const p=await readPage(t);p.hook.glyphLook.looks={...p.hook.glyphLook.looks,earlier:{dim:.5}};tell(p,4,['次の文がここに出てくるはずだ','f0f0f0']);p.hook.deliverSource('次の文がここに出てくるはずだ','live');await later(300);
 const inks=await page.evaluate(async({profile,sent})=>{const wait=ms=>new Promise(r=>setTimeout(r,ms));window.readerEvent({gameProfile:profile});for(const m of sent)window.readerEvent(m);await wait(500);
  const ink=n=>{const s=getComputedStyle(n.querySelector('.char-token')||n);return s.webkitTextFillColor;};return {old:[...document.querySelectorAll('.megulit-old-line')].map(n=>[n.textContent.slice(0,3),ink(n)]),now:ink(document.querySelector('.sentence-window .sentence-text:not(.megulit-old-line)'))};
 },{profile:p.hook.profile,sent:[...p.sent.filter(m=>/^textPlace/.test(m.type)),...p.events.filter(m=>m.hookSource)]});
 assert.deepEqual(inks,{old:[['「でも','rgb(80, 80, 120)'],['適当に','rgb(120, 120, 120)'],['「さっ','rgb(80, 80, 120)']],now:'rgb(240, 240, 240)'});
});
