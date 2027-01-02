// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23, KiriKiri games nobody calibrated (core/profiles/engines/kirikiri.cjs `uncalibrated`): a name row on a message layer of its
   own was hidden and drawn by nobody, a string drawn in one go had no place, black dialogue came out white, and a settings page's text
   preview was taken for the dialogue. The producer functions of native/krkrtext/script.inc run here on the stand-in KAG layers of
   krkr-hide-names.test.cjs: no game, no DLL. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),vm=require('node:vm');
const TP=require('../core/text-paths.cjs'),ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs'),{HookNative}=require('../core/hook-native.cjs');
const root=path.join(__dirname,'..'),file=path.join(__dirname,'krkr-hide-names.test.cjs'),source=fs.readFileSync(file,'utf8'),rig=new Module(file,module);
rig.filename=file;rig.paths=Module._nodeModulePaths(__dirname);rig._compile(source.slice(0,source.indexOf("\ntest('"))+'\nmodule.exports={stage,js,slice};',file);
const {stage,js,slice}=rig.exports;
/* the control file this game really gets */
const CTL=ED.krkrControlText(ED.settings(Profiles.profileFor({engine:'kirikiri'})),new Map());
const on=()=>{const s=stage({ctl:CTL});
 vm.runInContext('Array.prototype.erase=function(i){this.splice(i,1);};',s.h.sandbox);
 vm.runInContext(js(slice('st.vis=function','   /* the face the latest')).replace(/\(d\*\)/g,'(...d)'),s.h.sandbox);
 /* the game's own Layer.drawText is what a give-back draws with */
 s.h.Layer.drawText=function(x,y,text,color,op){s.drawn.push({on:this.parent?.name||this.name,text,op:op===undefined?255:op,again:true});};
 /* a name layer as tall as a text window */
 s.name.height=200;s.name.top=400;s.h.kag.current=s.msg;s.h.kag.inSleep=false;return s;};
const wait=s=>{for(const r of [...s.st.recs])s.st.flush(r);s.st.plateWait?.();};

test('a name row on a tall message layer of its own: the game shows it, the sentence alone is hidden and read',()=>{
 const s=on();
 s.say(s.name,'【葵】');s.say(s.msg,'「はい」');wait(s);
 const shown=s.drawn.filter(d=>d.on.startsWith('message1')&&d.op===255).map(d=>d.text).join('');
 assert.equal(shown,'【葵】','the first name, hidden before the game showed what it is, is drawn as the game asked');
 assert.deepEqual(s.records().map(r=>[r.hidden,r.text]),[[true,'「はい」']]);
 /* the next sentence: the name is never hidden again */
 s.name.clear();s.msg.clear();s.drawn.length=0;
 s.say(s.name,'【茜】');s.say(s.msg,'「うん」');wait(s);
 assert.deepEqual(s.drawn.map(d=>[d.on,d.op]),[['message1',255],['message1',255],['message1',255],['message0',0],['message0',0],['message0',0],['message0',0]]);
 assert.deepEqual(s.records().filter(r=>r.text).map(r=>r.text),['「はい」','「うん」']);
});

test('the readings of the first row stay under the name the game draws right over it',()=>{
 const s=on(),OverlayPlacement=require('../core/overlay-placement.cjs').OverlayPlacement||require('../core/overlay-placement.cjs');
 s.name.top=s.msg.top-40;s.say(s.name,'【葵】');s.say(s.msg,'「街も」');wait(s);
 s.name.clear();s.msg.clear();s.say(s.name,'【茜】');s.say(s.msg,'「浮く」');wait(s);
 const lines=s.records().filter(r=>r.text),low=s.name.top+s.name.lineLayer.top+s.name.lineLayerBase;
 assert.deepEqual(lines.map(r=>r.over),[low,low],'both the first name and the ones after it');assert.ok(low<=lines[0].rects[0][1]);
 /* a cleared name is no row any more */
 s.name.clear();s.msg.clear();s.say(s.msg,'朝。');wait(s);assert.equal(s.records().filter(r=>r.text).at(-1).over,undefined);
 /* what the reader fits a reading by: the page's own geometry */
 const sent=[],p=new OverlayPlacement({send:m=>sent.push(m)});p.on=true;p.client=[1600,1200];p.profile=Profiles.profileFor({engine:'kirikiri'});p.trace=()=>{};
 p.hook({...lines[1],sw:800,sh:600});
 const page=sent.filter(m=>m.type==='textPlacePage').at(-1);assert.equal(page.lines[0].over,low*2);
 const src=fs.readFileSync(path.join(root,'web/reader/modules/text-place.js'),'utf8'),at=src.indexOf('b.placedRowAbove = '),b={};
 vm.runInNewContext(src.slice(at,src.indexOf('\n  };',at)+5),{b,page,pageMap:()=>r=>r&&r[2]>0?r:null,tagAbove:()=>null /* no name tag in the picture */});
 const glyph=page.lines[0].rects[0];assert.equal(b.placedRowAbove(glyph[1],glyph[3]),low*2);
});

test('a layer that takes a click wait carries sentences: it is hidden and read again; a row below the sentence is no name',()=>{
 const s=on();
 s.say(s.name,'序章');s.say(s.msg,'朝。');wait(s);s.name.clear();s.drawn.length=0;s.say(s.name,'序章');assert.deepEqual(s.drawn.map(d=>d.op),[255,255],'the game shows it');
 s.h.kag.current=s.name;wait(s);
 s.name.clear();s.drawn.length=0;s.say(s.name,'夜。');assert.deepEqual(s.drawn.map(d=>d.op),[0,0]);
 const t=on();t.name.top=700;t.say(t.name,'つづく');t.say(t.msg,'朝。');wait(t);t.name.clear();t.drawn.length=0;t.say(t.name,'つづく');assert.deepEqual(t.drawn.map(d=>d.op),[0,0,0]);
});

test('a string the script draws in one go ([emb], a name macro) has a box for every character',()=>{
 const s=on();
 s.say(s.msg,'「');s.msg.processCh('アオイ');s.msg.lineLayerPos=24*4;s.say(s.msg,'！」');wait(s);
 const [r]=s.records();assert.ok(r,'the record can be read');assert.equal(r.text,'「アオイ！」');
 assert.deepEqual(r.rects.map(q=>q[0]),[40,64,88,112,136,160]);assert.equal(r.hidden,true);
});

test('a settings page (the script stands, its message layers stay shown): its text preview is no dialogue line; the question over the options stays',()=>{
 const s=on(),said=()=>s.h.reports.filter(r=>r.startsWith('ToMe_SCRIPT')).map(r=>r.slice(-15)),tick=n=>{for(let i=0;i<n;i++)s.st.vis();};
 const lines=[];let now=10000;const h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>{if(m.hookSource)lines.push(m.hookSource);},()=>{},()=>now);h.trace=()=>{};h.send=()=>{};h.profile=Profiles.profileFor({engine:'kirikiri'});
 let heard=0;const hear=()=>{for(const r of s.h.reports.slice(heard)){const m=/^ToMe_SCRIPT engine=krkr stopped=([01]) ran=([01])$/.exec(r);if(m)h.scriptState?.(m[1]==='1',m[2]==='1');}heard=s.h.reports.length;},say=text=>{hear();now+=100;h.source({text,thread:'a'},'KiriKiriZ');};
 /* the title: the message layers are on the front page, empty */
 tick(20);assert.deepEqual(said(),[]);s.h.kag.inSleep=true;tick(5);assert.deepEqual(said(),[]);tick(20);assert.deepEqual(said(),['stopped=1 ran=0']);
 /* a click on the settings button: the script runs for a moment */
 s.h.kag.inSleep=false;tick(3);s.h.kag.inSleep=true;tick(20);say('「ここに文字の見本が出ます」');tick(20);assert.deepEqual(lines,[]);
 /* the story: the first character of the message path is enough */
 s.h.kag.inSleep=false;tick(1);s.say(s.msg,'「はい」');say('「はい」');assert.deepEqual(lines,['「はい」']);
 /* its question and options, and the script stands: nothing says that the text window is gone */
 s.h.kag.inSleep=true;tick(30);hear();assert.equal(h.scriptStopped,true);assert.ok(!s.h.reports.includes('ToMe_DIALOG engine=krkr visible=0'));assert.notEqual(h.engineDialog,false);
 /* a game that draws its story past the message layers: the lines of the first second are taken when the script has run that long */
 s.h.kag.inSleep=false;tick(5);now+=2000;say('「別の道から来た台詞」');assert.deepEqual(lines,['「はい」']);tick(8);hear();assert.deepEqual(lines,['「はい」','「別の道から来た台詞」']);h.stop();
 assert.match(fs.readFileSync(path.join(root,'native/HookBridge.cs'),'utf8'),/!EngineScriptStopped&&c!=null&&c\.role!=2/,'and no stream is chosen by such text');
});

test('what the script says about the script and the sentences gets past the plugin\'s own sieve',()=>{
 const cpp=fs.readFileSync(path.join(root,'native/krkrtext/KrkrText.cpp'),'utf8'),at=cpp.indexOf('class ReportFunction'),sieve=cpp.slice(at,cpp.indexOf('Push(line)',at));
 const passes=[...sieve.matchAll(/wcsncmp\(text, L"(ToMe_[A-Z_]+ )", (\d+)\) == 0 && len < (\d+)/g)].map(m=>{assert.equal(m[1].length,Number(m[2]));return {head:m[1],max:Number(m[3])};});
 const s=on();s.st.vis();s.h.kag.inSleep=true;for(let i=0;i<20;i++)s.st.vis();s.h.kag.inSleep=false;s.say(s.msg,'「はい」');wait(s);
 const said=s.h.reports.filter(r=>/^ToMe_(?:SCRIPT|CHARS|KRKR) /.test(r));assert.ok(said.some(r=>r.startsWith('ToMe_SCRIPT ')));
 for(const r of said)assert.ok(passes.some(p=>r.startsWith(p.head)&&r.length<p.max),'never sent: '+r.slice(0,60));
});

test('back from a settings page the game draws its page again and waits on: the sentence is reported anew',()=>{
 const s=on(),lines=()=>s.records().filter(r=>r.text&&!r.typing) /* the rows of a sentence still being typed are painted, never read */,tick=n=>{for(let i=0;i<n;i++)s.st.vis();};
 s.say(s.msg,'三か月後');wait(s);s.msg.clear();const before=lines().length;
 /* the page is restored: no click wait is entered, the game already stands at one */
 s.h.kag.inStable=false;s.say(s.msg,'三か月後');tick(3);assert.equal(lines().length,before,'not while the script runs');
 s.h.kag.inStable=true;tick(1);const now=lines();assert.equal(now.length,before+1);assert.deepEqual([now.at(-1).text,now.at(-1).hidden],['三か月後',true]);
});

test('black dialogue is painted black with no dark outline: the fill of the game\'s own draw call',()=>{
 const ctx={window:{},globalThis:{}};vm.runInNewContext(fs.readFileSync(path.join(root,'web/reader/modules/game-style.js'),'utf8'),ctx);
 const gs=ctx.window.MeguLitGameStyle||ctx.globalThis.MeguLitGameStyle,prefs={textColor:'#ffffff',shadow:'outline'};
 const paint=engine=>{const h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},()=>{},()=>{},()=>0);h.trace=()=>{};h.profile=engine;const {style}=h.drawnPaint?h.drawnPaint('f:000000ff'):HookNative.paintField('f:000000ff');h.stop();return gs.linePaint(prefs,'「はい」','#000000',style);};
 const p=paint(Profiles.profileFor({engine:'kirikiri'}));assert.equal(p?.color,'#000000');assert.equal(p.shadow,gs.shadowFor('#000000','outline'));assert.doesNotMatch(p.shadow,/#171721|#000/);
 assert.equal(p.bare,true,'the game drew no outline: a dark stroke round black bitmap glyphs leaves them hollow');
 assert.equal(paint(require('./helpers/kirikiri-seeded.cjs').seeded()),null,'a seeded game: as before');
});

test('sentences in a proportional face keep one font size: the game\'s own, whatever the widths of their characters',()=>{
 const OverlayPlacement=require('../core/overlay-placement.cjs').OverlayPlacement,src=fs.readFileSync(path.join(root,'web/reader/modules/text-place.js'),'utf8').replace(/\r\n/g,'\n');
 const part=(from,to)=>{const a=src.indexOf(from);assert.ok(a>0,from);return src.slice(a,src.indexOf(to,a)+to.length);};
 const ctx={};vm.runInNewContext(part('const median = ',';\n')+part('const fontPx = ','; };\n')+part('function glyphSize','\n  }')+';var inkTall=null;this.sizeOf=glyphSize;',ctx);
 const sizes=['「街も浮かれて」','「どっちかいったら」'].map((text,k)=>{
  const s=on();s.say(s.msg,text);wait(s);const r=s.records().find(x=>x.text);assert.equal(r.em,24,'the font height the script asked for');
  /* the advances of ＭＳ Ｐゴシック: the kana of the second sentence are narrower */
  r.rects=r.rects.map(q=>[q[0],q[1],k?20:23,q[3]]);
  const sent=[],p=new OverlayPlacement({send:m=>sent.push(m)});p.on=true;p.client=[1600,1200];p.profile=Profiles.profileFor({engine:'kirikiri'});p.trace=()=>{};p.hook({...r,sw:800,sh:600});
  const line=sent.filter(m=>m.type==='textPlacePage').at(-1).lines[0];
  return ctx.sizeOf([...line.text].map(c=>({textContent:c})),line.rects,line.emBox);
 });
 assert.deepEqual(sizes,[48,48]);
});

test('a sentence that runs on to a second row: its first character is where the game drew it, with the row indent the game has and without',()=>{
 for(const [indent,text] of [[32,'朝の道を歩く。'],[4,'夜の道を歩く。']]){
  const s=on(),L=s.msg,ll=L.lineLayer,typed=L.processCh;let n=0;
  /* the stand-in KAG layer breaks the row inside processCh, before it draws: here after three characters */
  const old=s.st.recs.find(r=>r.target===L).oldCh;
  s.st.recs.find(r=>r.target===L).oldCh=function(ch){if(n++===3){this.lineLayerOriginY=ll.top=40;this.lineLayerPos=indent;}return old.call(this,ch);};
  assert.equal(L.processCh,typed);s.say(L,text);wait(s);
  const r=s.records().at(-1);assert.equal(r.text.replace('\n',''),text);
  assert.deepEqual(r.rects.filter(Boolean).map(q=>q[0]-L.left),[0,24,48,indent,indent+24,indent+48,indent+72]);
 }
});
