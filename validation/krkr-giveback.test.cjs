// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* hide.giveBack (2026-12-22, TRUE REMEMBRANCE: Alt+H showed an empty box until the next click, the glyphs drawn at opacity 0 were never
   drawn). With the key on (a KiriKiri game nobody calibrated: core/profiles/engines/kirikiri.cjs `uncalibrated`), the control file says
   '#giveback' and the engine layer keeps the page's hidden draws: when MeguLit stops hiding they are drawn as the game asked, when it
   hides again the pictures from before are put back. Without the key (every seeded game) the game shows its text from the next sentence
   on, as before. The producer functions of native/krkrtext/script.inc run here through the TJS adapter of engine-draw-krkr.test.cjs
   against a stand-in KAG message layer: no game, no DLL. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),vm=require('node:vm');
const ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs'),{seeded}=require('./helpers/kirikiri-seeded.cjs');
const file=path.join(__dirname,'engine-draw-krkr.test.cjs'),source=fs.readFileSync(file,'utf8'),rig=new Module(file,module);
rig.filename=file;rig.paths=Module._nodeModulePaths(path.dirname(file));rig._compile(source.slice(0,source.indexOf("test('"))+'\nmodule.exports={harness,toJs,script};',file);
const {harness,toJs,script}=rig.exports;
const SEAM=')MGLT", LR"MGLT(';
const slice=(from,to)=>{const a=script.indexOf(from);assert.ok(a>0,'script has '+from);const b=to?script.indexOf(to,a):script.indexOf(SEAM,a);assert.ok(b>a,'end of '+from);return script.slice(a,b).split(SEAM).join('');};
const js=src=>toJs(src).replace(/\(a\*\)/g,'(...a)').replace(/\(d\*\)/g,'(...d)').replace(/\(\.\.\.\)/g,'(...arguments)');

/* a KAG3 message window drawing on its own line layer; hide: what MeguLit asks of the engine layer */
function stage(ctl,{textLayer=false,stroke=null}={}){
 const h=harness({ctl});const S=h.sandbox;let hide=true;
 S.__megulitKrkrHide=()=>hide?1:0;S.__megulitKrkrState=h.st;
 S.__io=(o,k)=>k==='ButtonLayer'?o instanceof h.ButtonLayer:k==='Layer'?o instanceof h.Layer&&!o.isMessage:!!o.isMessage;
 vm.runInContext('Array.prototype.assign=function(o){this.length=0;if(Array.isArray(o))this.push(...o);else for(const k of Object.keys(o))this.push(k,o[k]);return this;};Array.prototype.erase=function(i){this.splice(i,1);};',S);
 Object.assign(h.st,{line:0,uiLine:0,charsSent:0,clears:0,calls:0,hid:0,link:0,choiceDraws:0,art:0,skipped:0,skippedCls:'',drawOp:0,drawLo:256,drawQuiet:0,lastFont:'',fontReport:()=>{}});
 vm.runInContext('st.recs=[];st.wrapped=[];st.artSeen=[];',S);
 for(const part of [slice('st.send=function'),slice('st.track=function','   st.flush=function'),slice('st.flush=function','   /* the finished sentence was drawn again'),
  slice('st.hideOn=function','   /* engine-draw roles: a name plate or [link] text is never hidden'),slice('st.choicePage=function'),
  slice('st.install=function','   st.lb=function'),slice('st.shown=function','   /* Text architecture')])vm.runInContext(js(part),S);
 const drawn=[],images=[];
 /* the game's own Layer.drawText (what the give-back calls) and assignImages (the picture kept and put back) */
 h.Layer.drawText=stroke||function(x,y,text,color,op){drawn.push({on:this.name,text,op:op===undefined?255:op,again:true});};
 h.Layer.prototype.assignImages=function(src){images.push([this.name||'copy',src.name||'copy']);};
 const L=new h.Layer();Object.assign(L,{name:'message0',isMessage:true,vertical:false,marginR:0,parent:h.base,lineLayerPos:0,lineLayerOriginY:0,lineLayerBase:30,fontSize:24,left:40,top:500,width:1200,height:200,chColor:0xffffff});
 L.font.height=24;const ll=new h.Layer();ll.name='message0.line';ll.parent=L;ll.font.height=24;
 ll.drawText=stroke||function(x,y,text,color,op){drawn.push({on:this.name,text,op:op===undefined?255:op});};L.lineLayer=ll;L.children=[ll];
 L.processCh=function(ch){this.lineLayer.drawText(this.lineLayerPos,0,ch,this.chColor,255,true,...(stroke?[2048,0,4,0,0]:[]));this.lineLayerPos+=24;return false;};
 if(textLayer){const tl=new h.Layer();Object.assign(tl,{name:'message0.text',parent:L,width:1200,height:200});ll.parent=tl;L.children=[tl];tl.children=[ll];}
 L.clearLayer=function(){this.lineLayerPos=0;};L.clear=function(){this.clearLayer();};
 h.base.children=[L];h.kag.fore.messages=[L];h.kag.back={messages:[]};
 h.st.ctl();h.st.install(L);
 const say=text=>{for(const ch of text)L.processCh(ch);};
 return {st:h.st,L,ll,drawn,images,say,hide:v=>{hide=v;},reports:h.reports};
}
const CFG='#cfg roles=0 embed=0 zh=1\r\n';

test('hide.giveBack: only the engine file\'s advice for a game nobody calibrated writes #giveback',()=>{
 assert.doesNotMatch(ED.krkrControlText(ED.settings(seeded()),new Map()),/#giveback/,'a seeded game: as before');
 assert.match(ED.krkrControlText(ED.settings(Profiles.profileFor({engine:'kirikiri'})),new Map()),/\r\n#giveback\r\n/);
});

test('without #giveback (main): the text drawn hidden stays undrawn when MeguLit stops hiding',()=>{
 const s=stage(CFG);assert.ok(!s.st.cfg.giveBack);
 s.say('街は静か');
 assert.deepEqual(s.drawn.map(d=>d.op),[0,0,0,0],'drawn invisible while hidden');
 s.hide(false);s.st.giveTick();s.st.giveTick();
 assert.deepEqual(s.drawn.filter(d=>d.again),[],'nothing is drawn again: the box stays empty until the next sentence');
 assert.deepEqual(s.images,[]);
});

test('with #giveback: the hidden draws come back when MeguLit stops hiding, and the picture goes back when it hides again',()=>{
 const s=stage(CFG+'#giveback\r\n');assert.equal(s.st.cfg.giveBack,1);
 s.say('街は静か');
 assert.deepEqual(s.drawn.map(d=>d.op),[0,0,0,0]);
 s.hide(false);s.st.giveTick();
 const again=s.drawn.filter(d=>d.again);
 assert.deepEqual(again.map(d=>[d.on,d.text,d.op]),[['message0.line','街',255],['message0.line','は',255],['message0.line','静',255],['message0.line','か',255]],'drawn as the game asked, on its line layer');
 assert.deepEqual(s.images,[['copy','message0.line']],'the hidden picture is kept first');
 s.st.giveTick();assert.equal(s.drawn.filter(d=>d.again).length,4,'given once');
 s.hide(true);s.st.giveTick();
 assert.deepEqual(s.images.at(-1),['message0.line','copy'],'hiding again puts the empty picture back');
 assert.equal(s.st.given,undefined);
});

/* 2026-12-24, a game of the cloud run: every character with a black stroke of 4 (level 2048), and an engine that paints it whatever the
   opacity and the level say; the hidden line stayed on screen as black shapes under MeguLit's */
test('with #giveback: a stroke the engine paints at any opacity is not in the picture either, and comes back with the text',()=>{
 const seen=[],stroke=(x,y,text,color,op,aa,level,shade,width)=>{if(width>0&&x+24>0)seen.push([x,text]);},s=stage(CFG+'#giveback\r\n',{stroke});
 s.say('街は');assert.deepEqual(seen,[],'nothing of the hidden line on its layer');
 s.hide(false);s.st.giveTick();
 assert.deepEqual(seen,[[0,'街'],[24,'は']],'drawn where the game drew it, stroke and all');
});

test('with #giveback: a line the game drew itself in between stays, and is reported once more as drawn by the game',()=>{
 const s=stage(CFG+'#giveback\r\n');
 s.say('街は静か');for(const rec of [...s.st.recs])s.st.flush(rec);
 assert.ok(s.reports.some(r=>/^ToMe_CHARS engine=krkr line=\d+ hidden=1 /.test(r)),s.reports.join('\n'));
 s.hide(false);s.st.giveTick();
 s.say('だった');/* the game draws on, visible, while MeguLit does not hide */
 const before=s.reports.length;s.hide(true);s.st.giveTick();
 assert.equal(s.images.length,1,'no picture is put back over the game\'s own drawing');
 assert.ok(s.reports.slice(before).some(r=>/^ToMe_CHARS engine=krkr line=\d+ hidden=0 /.test(r)),'the sentence goes out again as the game\'s: '+s.reports.slice(before).join('\n'));
});

/* 2026-12-24 (a KiriKiri Z game on KAGEX, five sentences on top of each other after Alt+H and after MeguLit had gone): its line layer sits
   in a text layer of its own inside the message layer, so the page the game cleared was never the page the kept draws were filed under */
for(const how of ['clear','clearLayer'])test('with #giveback: a text layer between the message layer and its line layer: only the page that is up comes back ('+how+')',()=>{
 const s=stage(CFG+'#giveback\r\n#linenowait\r\n',{textLayer:true});
 s.say('街は静か');s.L[how]();s.say('雨');s.L[how]();s.say('夜だ');
 s.hide(false);s.st.giveTick();
 assert.deepEqual(s.drawn.filter(d=>d.again).map(d=>d.text),['夜','だ'],'the sentences the game wiped stay gone');
 s.hide(true);s.st.giveTick();s.L[how]();s.hide(false);s.st.giveTick();
 assert.equal(s.drawn.filter(d=>d.again).length,2,'an empty page gives nothing back');
});
