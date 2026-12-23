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

test('a settings page (script stopped, no message layer shown): what the game draws there is no dialogue line',()=>{
 const s=on(),dialogs=()=>s.h.reports.filter(r=>r.startsWith('ToMe_DIALOG')).map(r=>r.slice(-1));
 s.st.vis();assert.deepEqual(dialogs(),[],'nothing to say while a message layer is shown');
 s.msg.visible=false;s.name.visible=false;s.st.vis();assert.deepEqual(dialogs(),[],'the script still runs');
 s.h.kag.inSleep=true;s.st.vis();s.st.vis();assert.deepEqual(dialogs(),['0']);
 let now=10000;const lines=[],h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>{if(m.hookSource)lines.push(m.hookSource);},()=>{},()=>now);h.trace=()=>{};h.send=()=>{};h.profile=Profiles.profileFor({engine:'kirikiri'});
 h.dialogState(dialogs().at(-1)==='1');now+=5000;h.source({text:'「ここに文字の見本が出ます」',thread:'a'},'KiriKiriZ');assert.deepEqual(lines,[]);h.stop();
 /* the story goes on */
 s.h.kag.inSleep=false;s.msg.visible=true;s.st.vis();assert.deepEqual(dialogs(),['0','1']);
 assert.match(fs.readFileSync(path.join(root,'native/HookBridge.cs'),'utf8'),/!\(ProfileScriptWindow&&EngineDialogHidden\)&&c!=null&&c\.role!=2/,'and no stream is chosen by such text');
});

test('black dialogue is painted black with a light glow: the fill of the game\'s own draw call',()=>{
 const ctx={window:{},globalThis:{}};vm.runInNewContext(fs.readFileSync(path.join(root,'web/reader/modules/game-style.js'),'utf8'),ctx);
 const gs=ctx.window.MeguLitGameStyle||ctx.globalThis.MeguLitGameStyle,prefs={textColor:'#ffffff',shadow:'outline'};
 const paint=engine=>{const h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},()=>{},()=>{},()=>0);h.trace=()=>{};h.profile=engine;const {style}=h.drawnPaint?h.drawnPaint('f:000000ff'):HookNative.paintField('f:000000ff');h.stop();return gs.linePaint(prefs,'「はい」','#000000',style);};
 const p=paint(Profiles.profileFor({engine:'kirikiri'}));assert.equal(p?.color,'#000000');assert.equal(p.shadow,gs.shadowFor('#000000','outline'));assert.doesNotMatch(p.shadow,/#171721|#000/);
 assert.equal(paint(require('./helpers/kirikiri-seeded.cjs').seeded()),null,'a seeded game: as before');
});
