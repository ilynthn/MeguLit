// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* draw.hideNames (owner 2026-12-08: 「我不希望看到任何游戏原文在对话框，只希望看到我们 MeguLit 的」; live 千恋＊万花 1.4.37: the dialogue was
   MeguLit's, the name plate 【将臣】 was still the game's). With the key on (a game's Seed), the engine layer draws the name plate's text
   invisible like the dialogue and reports it role=name hidden=1 with its colour; the kernel hands it to the reader as an art-text item the
   reader draws itself (originalHidden), and the name leaves the reader when the plate is cleared or its layer is no longer shown.
   The KiriKiri producer functions of native/krkrtext/script.inc run here through the TJS adapter of engine-draw-krkr.test.cjs against a
   stand-in KAG message layer and name layer: no game, no DLL. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),vm=require('node:vm');
const TP=require('../core/text-paths.cjs'),ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs');
const file=path.join(__dirname,'engine-draw-krkr.test.cjs'),source=fs.readFileSync(file,'utf8'),rig=new Module(file,module);
rig.filename=file;rig.paths=Module._nodeModulePaths(path.dirname(file));rig._compile(source.slice(0,source.indexOf("test('"))+'\nmodule.exports={harness,toJs,script};',file);
const {harness,toJs,script}=rig.exports;
const SEAM=')MGLT", LR"MGLT(';
/* one stretch of the script, from a marker to the next seam or to an end marker */
const slice=(from,to)=>{const a=script.indexOf(from);assert.ok(a>0,'script has '+from);const b=to?script.indexOf(to,a):script.indexOf(SEAM,a);assert.ok(b>a,'end of '+from);return script.slice(a,b);};
const js=src=>toJs(src).replace(/\(a\*\)/g,'(...a)').replace(/\(\.\.\.\)/g,'(...arguments)');

/* a KAG3 message window (message0) with a name layer (message1, under 20 % of the screen), each drawing on its own lineLayer */
function stage({ctl}){
 const h=harness({ctl});const S=h.sandbox;let hide=true;
 S.__megulitKrkrHide=()=>hide?1:0;S.__megulitKrkrState=h.st;
 S.__io=(o,k)=>k==='ButtonLayer'?o instanceof h.ButtonLayer:k==='Layer'?o instanceof h.Layer&&!o.isMessage:!!o.isMessage;
 vm.runInContext('Array.prototype.assign=function(o){this.length=0;if(Array.isArray(o))this.push(...o);else for(const k of Object.keys(o))this.push(k,o[k]);return this;};',S);
 Object.assign(h.st,{line:0,uiLine:0,charsSent:0,clears:0,calls:0,hid:0,link:0,choiceDraws:0,art:0,skipped:0,skippedCls:'',drawOp:0,drawLo:256,drawQuiet:0,lastFont:'',fontReport:()=>{}});
 vm.runInContext('st.recs=[];st.wrapped=[];st.artSeen=[];',S); /* arrays of the script's own realm (count / add) */
 for(const part of [slice('st.send=function'),slice('st.track=function'),slice('st.flush=function','   /* the finished sentence was drawn again'),
  slice('st.hideOn=function','   /* engine-draw roles: a name plate or [link] text is never hidden'),slice('st.choicePage=function'),
  slice('st.install=function','   st.lb=function'),slice('st.shown=function','   /* Text architecture')])vm.runInContext(js(part),S);
 const drawn=[];
 const layer=(name,o)=>{const L=new h.Layer();Object.assign(L,{name,isMessage:true,vertical:false,marginR:0,parent:h.base,lineLayerPos:0,lineLayerOriginY:0,lineLayerBase:30,fontSize:24,...o});
  L.font.height=24;const ll=new h.Layer();ll.name=name+'.line';ll.parent=L;ll.font.height=24;ll.drawText=function(x,y,text,color,op){drawn.push({on:name,text,color,op:op===undefined?255:op});};L.lineLayer=ll;L.children=[ll];
  /* KAG MessageLayer.processCh: one glyph on the line layer, then the pen moves on */
  L.processCh=function(ch){this.lineLayer.drawText(this.lineLayerPos,0,ch,this.chColor,255,true);this.lineLayerPos+=24;return false;};
  L.clear=function(){this.lineLayerPos=0;};return L;};
 const msg=layer('message0',{left:40,top:500,width:1200,height:200,chColor:0xffffff}),name=layer('message1',{left:60,top:440,width:300,height:50,chColor:0xffe0f0});
 h.base.children=[msg,name];h.kag.fore.messages=[msg,name];h.kag.back={messages:[]};
 h.st.ctl();h.st.install(msg);h.st.install(name);
 const say=(L,text)=>{for(const ch of text)L.processCh(ch);};
 return {h,st:h.st,msg,name,drawn,say,hide:v=>{hide=v;},records:()=>h.reports.filter(r=>r.startsWith('ToMe_CHARS ')).map(TP.parseChars)};
}

test('the key reaches the control file as #hidename; the default profile writes nothing of it',()=>{
 const on=ED.settings(Profiles.apply(Profiles.profileFor({engine:'kirikiri'}),{draw:{hideNames:true}},'test'));
 assert.equal(on.hideNames,true);assert.match(ED.krkrControlText(on,new Map()),/\r\n#hidename\r\n/);
 const off=ED.settings(Profiles.profileFor({engine:'kirikiri'}));
 assert.equal(Profiles.get(Profiles.profileFor({engine:'kirikiri'}),'draw.hideNames',null),false,'kernel default: the game keeps drawing the name');
 assert.ok(!('hideNames' in off));assert.doesNotMatch(ED.krkrControlText(off,new Map()),/hidename/);
 /* a game that only hides its names still gets its control file */
 const writes=[];new ED.EngineDraw({profile:Profiles.apply(Profiles.profileFor({engine:'kirikiri'}),{draw:{hideNames:true}},'test'),transport:{write:c=>writes.push(c),stop(){writes.push('stop');}}});
 assert.equal(writes.length,1);assert.equal(writes[0].hideNames,true);
});

test('KAG3: with #hidename the name plate is drawn invisible, reported hidden with its colour as soon as the sentence starts',()=>{
 const s=stage({ctl:'#cfg roles=0 embed=0 zh=1\r\n#hidename\r\n'});
 assert.equal(s.st.cfg.hideName,1);
 s.say(s.name,'将臣');s.say(s.msg,'「あっ');
 assert.deepEqual(s.drawn.map(d=>[d.on,d.text,d.op]),[['message1','将',0],['message1','臣',0],['message0','「',0],['message0','あ',0],['message0','っ',0]],'name and dialogue both at opacity 0');
 const recs=s.records();assert.equal(recs.length,1,'the name is out before the sentence ends');
 assert.deepEqual([recs[0].role,recs[0].hidden,recs[0].text,recs[0].color,recs[0].rects.length],['name',true,'将臣','#ffe0f0',2]);
 assert.deepEqual(recs[0].rects[0],[60,440+30-24,24,24],'where the game put the first glyph, in game-screen pixels');
 assert.ok(!s.h.reports.some(r=>/^ToMe_KRKR (begin|end) .*将臣/.test(r)),'a name plate is no sentence of the page');
});

/* this one holds on the base commit too: the key off is the behaviour before */
test('KAG3: without the key nothing changes (kernel default): the small layer goes with the dialogue and is not reported',()=>{
 const s=stage({ctl:'#cfg roles=0 embed=0 zh=1\r\n'});
 s.say(s.name,'将臣');s.say(s.msg,'「あ');s.st.nameQuiet?.();s.st.nameQuiet?.();for(const rec of [...s.st.recs])s.st.flush(rec); /* the click wait (showLineBreak) */
 assert.deepEqual(s.drawn.map(d=>[d.on,d.op]),[['message1',0],['message1',0],['message0',0],['message0',0]],'as before: the reader\'s speaker plate stands in for the name');
 assert.deepEqual(s.records().filter(r=>r.role==='name'),[]);
 assert.deepEqual(s.records().map(r=>[r.role,r.hidden,r.text]),[[undefined,true,'「あ']],'the sentence alone, at its click wait');
});

test('KAG3: draw.roles alone keeps the game\'s own name and reports it at the click wait, as before',()=>{
 const r=stage({ctl:'#cfg roles=1 embed=0 zh=1\r\n'});r.say(r.name,'将臣');r.say(r.msg,'「あ');
 assert.deepEqual(r.drawn.filter(d=>d.on==='message1').map(d=>d.op),[255,255]);
 assert.deepEqual(r.records().filter(x=>x.role==='name'),[],'not yet: no early flush without draw.hideNames');
 r.st.nameQuiet?.();r.st.nameQuiet?.();for(let i=0;i<10;i++){r.st.ctlTick=i;}assert.deepEqual(r.records().filter(x=>x.role==='name'),[]);
 for(const rec of [...r.st.recs])r.st.flush(rec); /* the click wait */
 assert.deepEqual(r.records().filter(x=>x.role==='name').map(x=>[x.hidden,x.text,x.color]),[[false,'将臣',undefined]]);
 /* the plate cleared: no empty name snapshot from the hideNames bookkeeping */
 const n=r.records().length;r.name.clear();assert.equal(r.records().length,n);
});

test('KAG3: MeguLit not asking (reader off) or the game embedding: the name is the game\'s again, reported not hidden',()=>{
 const s=stage({ctl:'#cfg roles=0 embed=0 zh=1\r\n#hidename\r\n'});s.hide(false);
 s.say(s.name,'将臣');s.say(s.msg,'「');
 assert.deepEqual(s.drawn.map(d=>d.op),[255,255,255]);
 const r=s.records()[0];assert.deepEqual([r.role,r.hidden,r.text],['name',false,'将臣']);assert.equal(r.color,undefined);
 const e=stage({ctl:'#cfg roles=0 embed=1 zh=1\r\n#hidename\r\n'});e.say(e.name,'将臣');
 assert.deepEqual(e.drawn.map(d=>d.op),[255,255],'draw.embed: the game draws everything itself');
});

test('KAG3: the reader\'s name leaves with the game\'s: cleared plate, hidden window, and comes back with it',()=>{
 const s=stage({ctl:'#cfg roles=0 embed=0 zh=1\r\n#hidename\r\n'});
 s.say(s.name,'将臣');s.st.nameQuiet();s.st.nameQuiet();
 assert.deepEqual(s.records().map(r=>[r.role,r.hidden,r.text]),[['name',true,'将臣']],'a name with no sentence yet is out after two quiet ticks');
 const first=s.records()[0].line;
 /* the text window goes (right-click hide, a scene change): empty snapshot; back: the same name again */
 s.name.visible=false;s.st.nameTick();s.st.nameTick();
 let recs=s.records();assert.equal(recs.length,2);assert.deepEqual([recs[1].role,recs[1].text,recs[1].box,recs[1].rects.length],['name','',[0,0,0,0],0]);assert.ok(recs[1].line!==first);
 s.name.visible=true;s.st.nameTick();
 recs=s.records();assert.equal(recs.length,3);assert.deepEqual([recs[2].role,recs[2].hidden,recs[2].text,recs[2].color],['name',true,'将臣','#ffe0f0']);assert.ok(recs[2].line!==recs[1].line);
 /* the next line has no speaker: the game clears the plate ([cm]) */
 s.name.clear();
 recs=s.records();assert.equal(recs.length,4);assert.deepEqual([recs[3].role,recs[3].text,recs[3].box],['name','',[0,0,0,0]]);
 s.st.nameTick();assert.equal(s.records().length,4,'nothing more for a plate that is gone');
});

test('kernel: a hidden UI item becomes an art-text item the reader draws itself, in the engine\'s colour; a visible one stays annotation only',()=>{
 const q=[],t=new ED.UiTracker({defer:fn=>q.push(fn)}),later=[],settle=()=>{while(q.length)q.shift()();}; /* the removals of a replaced snapshot run once it is complete */
 const rec=(o)=>TP.parseChars(TP.formatChars({engine:'krkr',line:7,hidden:true,sw:1280,sh:720,rects:[[60,446,24,24],[84,446,24,24]],text:'将臣',color:'#ffe0f0',role:'name',...o}));
 const out=t.feed(rec({}),g=>later.push(...g));
 assert.equal(out.length,1);assert.equal(out[0].originalHidden,true);assert.equal(out[0].role,'name');
 assert.deepEqual(out[0].rows,[{text:'将臣',x:60,y:446,w:48,h:24,color:'#ffe0f0'}]);
 assert.deepEqual(t.feed(rec({})),[],'the same snapshot again is not redrawn');
 /* hiding switched off in the game (reader closed): the same name, now the game's own */
 const shown=t.feed(rec({line:8,hidden:false,color:undefined}),g=>later.push(...g));settle();assert.deepEqual(later,[],'the same name in a newer snapshot is replaced in place');
 assert.equal(shown.length,1);assert.ok(!('originalHidden' in shown[0]));assert.equal(shown[0].rows[0].color,undefined);
 /* the empty snapshot takes it off */
 t.feed(TP.parseChars('ToMe_CHARS engine=krkr line=9 hidden=0 sw=1280 sh=720 vx=0 vy=0 vw=0 vh=0 n=0 rects= role=name box=0,0,0,0 text='),g=>later.push(...g));
 settle();assert.deepEqual(later.map(m=>[m.type,m.visible]),[['artText',false]]);
});

/* With draw.hideNames off the script must do exactly what it did before the key existed. The same KAG3 session (a name and a sentence,
   the 100 ms tick, the click wait, cleared layers, the window hidden and back, a narration line) is played with draw.roles off and on; every
   record the script sends and every glyph draw (with its opacity) is compared with fixtures/krkr-hide-names/key-off.json, recorded from
   main 6bfdb5b03 before the key (MEGULIT_GOLDEN_WRITE=1 writes it again). */
function keyOffSession(roles){
 const s=stage({ctl:'#cfg roles='+roles+' embed=0 zh=1\r\n'});
 vm.runInContext(js(slice('st.vis=function','   /* the face the latest')),s.h.sandbox);
 const tick=n=>{for(let i=0;i<n;i++)try{s.st.vis();}catch{}};
 const wait=()=>{for(const rec of [...s.st.recs])s.st.flush(rec);};
 s.say(s.name,'将臣');tick(3);s.say(s.msg,'「あっ、はい」');tick(6);wait();tick(3);
 s.name.clear();s.msg.clear();tick(6);
 s.say(s.name,'芳乃');s.say(s.msg,'「ええ」');tick(3);s.name.visible=false;tick(6);s.name.visible=true;tick(6);wait();
 s.name.clear();s.msg.clear();s.say(s.msg,'地の文。');tick(6);wait();
 return {reports:s.h.reports.slice(),drawn:s.drawn.map(d=>[d.on,d.text,d.op])};
}
test('KAG3: with draw.hideNames off every record and every glyph draw is the one main sent before the key (roles off and on)',()=>{
 const got={roles0:keyOffSession(0),roles1:keyOffSession(1)},fx=path.join(__dirname,'fixtures','krkr-hide-names','key-off.json');
 if(process.env.MEGULIT_GOLDEN_WRITE==='1'){fs.mkdirSync(path.dirname(fx),{recursive:true});fs.writeFileSync(fx,JSON.stringify(got,null,1)+'\n');}
 const want=JSON.parse(fs.readFileSync(fx,'utf8'));
 assert.ok(want.roles0.reports.length>0&&want.roles1.reports.some(r=>/ role=name /.test(r)),'the fixture holds a real session');
 assert.deepEqual(got.roles0,want.roles0);assert.deepEqual(got.roles1,want.roles1);
});
