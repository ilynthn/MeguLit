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
/* a game with a seed of its own: the kernel and the engine diff, without the engine file's advice for a game nobody calibrated */
const {seeded}=require('./helpers/kirikiri-seeded.cjs');
const file=path.join(__dirname,'engine-draw-krkr.test.cjs'),source=fs.readFileSync(file,'utf8'),rig=new Module(file,module);
rig.filename=file;rig.paths=Module._nodeModulePaths(path.dirname(file));rig._compile(source.slice(0,source.indexOf("test('"))+'\nmodule.exports={harness,toJs,script};',file);
const {harness,toJs,script}=rig.exports;
const SEAM=')MGLT", LR"MGLT(';
/* one stretch of the script, from a marker to the next seam or to an end marker */
const slice=(from,to)=>{const a=script.indexOf(from);assert.ok(a>0,'script has '+from);const b=to?script.indexOf(to,a):script.indexOf(SEAM,a);assert.ok(b>a,'end of '+from);return script.slice(a,b).split(SEAM).join('');};
const js=src=>toJs(src).replace(/\(a\*\)/g,'(...a)').replace(/\(\.\.\.\)/g,'(...arguments)');

/* a KAG3 message window (message0) with a name layer (message1, under 20 % of the screen), each drawing on its own lineLayer */
function stage({ctl}){
 const h=harness({ctl});const S=h.sandbox;let hide=true;
 S.__megulitKrkrHide=()=>hide?1:0;S.__megulitKrkrState=h.st;
 S.__io=(o,k)=>k==='ButtonLayer'?o instanceof h.ButtonLayer:k==='Layer'?o instanceof h.Layer&&!o.isMessage:!!o.isMessage;
 vm.runInContext('Array.prototype.assign=function(o){this.length=0;if(Array.isArray(o))this.push(...o);else for(const k of Object.keys(o))this.push(k,o[k]);return this;};',S);
 Object.assign(h.st,{line:0,uiLine:0,charsSent:0,clears:0,calls:0,hid:0,link:0,choiceDraws:0,art:0,skipped:0,skippedCls:'',drawOp:0,drawLo:256,drawQuiet:0,lastFont:'',fontReport:()=>{}});
 vm.runInContext('st.recs=[];st.wrapped=[];st.artSeen=[];',S); /* arrays of the script's own realm (count / add) */
 for(const part of [slice('st.send=function'),slice('st.track=function','   st.flush=function'),slice('st.flush=function','   /* the finished sentence was drawn again'),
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
 const on=ED.settings(Profiles.apply(seeded(),{draw:{hideNames:true}},'test'));
 assert.equal(on.hideNames,true);assert.match(ED.krkrControlText(on,new Map()),/\r\n#hidename\r\n/);
 const off=ED.settings(seeded());
 assert.equal(Profiles.get(seeded(),'draw.hideNames',null),false,'kernel default: the game keeps drawing the name');
 assert.ok(!('hideNames' in off));assert.doesNotMatch(ED.krkrControlText(off,new Map()),/hidename/);
 /* a game that only hides its names still gets its control file */
 const writes=[];new ED.EngineDraw({profile:Profiles.apply(seeded(),{draw:{hideNames:true}},'test'),transport:{write:c=>writes.push(c),stop(){writes.push('stop');}}});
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

test('KAG3: by default the game draws its own name even without role reporting and hides only the dialogue',()=>{
 const s=stage({ctl:'#cfg roles=0 embed=0 zh=1\r\n'});
 s.say(s.name,'将臣');s.say(s.msg,'「あ');s.st.nameQuiet?.();s.st.nameQuiet?.();for(const rec of [...s.st.recs])s.st.flush(rec); /* the click wait (showLineBreak) */
 assert.deepEqual(s.drawn.map(d=>[d.on,d.op]),[['message1',255],['message1',255],['message0',0],['message0',0]]);
 assert.deepEqual(s.records().filter(r=>r.role==='name'),[]);
 assert.deepEqual(s.records().map(r=>[r.role,r.hidden,r.text]),[[undefined,true,'「あ']],'the sentence alone, at its click wait');
});

test('KAG3: an inline name in a single message layer shares the hidden run with the dialogue',()=>{
 const s=stage({ctl:'#cfg roles=0 embed=0 zh=1\r\n'});
 s.say(s.msg,'【葵】「はい」');for(const rec of [...s.st.recs])s.st.flush(rec);
 assert.ok(s.drawn.length===7&&s.drawn.every(d=>d.op===0));
 assert.deepEqual(s.records().map(r=>[r.role,r.hidden,r.text]),[[undefined,true,'【葵】「はい」']]);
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

test('KAG3: the reader releases the name when off and hides it even with the old embed flag when on',()=>{
 const s=stage({ctl:'#cfg roles=0 embed=0 zh=1\r\n#hidename\r\n'});s.hide(false);
 s.say(s.name,'将臣');s.say(s.msg,'「');
 assert.deepEqual(s.drawn.map(d=>d.op),[255,255,255]);
 const r=s.records()[0];assert.deepEqual([r.role,r.hidden,r.text],['name',false,'将臣']);assert.equal(r.color,undefined);
 const e=stage({ctl:'#cfg roles=0 embed=1 zh=1\r\n#hidename\r\n'});e.say(e.name,'将臣');
 assert.deepEqual(e.drawn.map(d=>d.op),[0,0]);
 e.st.nameQuiet();e.st.nameQuiet();
 assert.deepEqual(e.records().map(r=>[r.role,r.hidden,r.text]),[['name',true,'将臣']]);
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


/* Replay the same KAG3 session with role reporting off and on. The reference from 6bfdb5b03 differs by exactly
   four glyphs of message1: the plates were visible only with role reporting enabled. Keep both wire traces. */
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
test('KAG3: roles affect only the reports, both sessions draw the same visible names and hidden dialogue',()=>{
 const got={roles0:keyOffSession(0),roles1:keyOffSession(1)},fx=path.join(__dirname,'fixtures','krkr-hide-names','key-off.json');
 if(process.env.MEGULIT_GOLDEN_WRITE==='1'){fs.mkdirSync(path.dirname(fx),{recursive:true});fs.writeFileSync(fx,JSON.stringify(got,null,1)+'\n');}
 const want=JSON.parse(fs.readFileSync(fx,'utf8'));
 assert.ok(want.roles0.reports.length>0&&want.roles1.reports.some(r=>/ role=name /.test(r)),'the fixture holds a real session');
 assert.deepEqual(got.roles0.reports,want.roles0.reports);
 assert.deepEqual(got.roles0.drawn,want.roles1.drawn);
 assert.deepEqual(got.roles1,want.roles1);
});

/* ---- KiriKiri Z + TextRender (Yuzusoft). Live 千恋＊万花（千恋万花）2026-12-08, TJS reflection in the running game: the name plate is
   MessageLayer.nameLayer, class MyCustomNameLayer > … > NameLayer > RelativeLayer, 792x53 at 450,13 (relative to its owner message layer at
   0,817; its parent is not that layer), no children; the game draws 【 将臣 】 for the name 将臣. The stand-in below has the same shape at
   1280x720: a plate with real pixels, owned by the message layer, a child of the base layer. ---- */
class Plate{constructor(){this.font={height:26,face:'スキップ',getTextWidth(s){return [...String(s)].length*this.height;}};this.children=[];this.visible=true;this.left=0;this.top=0;this.width=0;this.height=0;this.iw=0;this.ih=0;this.px=new Map();}
 get imageWidth(){return this.iw;}get imageHeight(){return this.ih;}
 setImageSize(w,h){this.iw=w;this.ih=h;this.px=new Map();}
 /* as the engine: the colour without its alpha, the alpha from the mask */
 getMainPixel(x,y){return (this.px.get(y*65536+x)||0)&0xffffff;}
 getMaskPixel(x,y){return (this.px.get(y*65536+x)||0)>>>24;}
 fillRect(x,y,w,h,c){for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){if(c)this.px.set(j*65536+i,c>>>0);else this.px.delete(j*65536+i);}}
 copyRect(dx,dy,src,sx,sy,w,h){this.fillRect(dx,dy,w,h,0);for(const [k,v] of src.px){const y=k>>>16,x=k&65535;if(x>=sx&&x<sx+w&&y>=sy&&y<sy+h)this.px.set((y-sy+dy)*65536+(x-sx+dx),v);}}
 /* the game draws a name from x=12: the fill in its colour inside a one-pixel dark outline; a bracket's ink is only its inner half, so a
    bracketed name's ink starts half an em in and ends half an em early */
 paintName(text){this.fillRect(0,0,this.iw,this.ih,0);const n=[...text].length;if(!n)return;const br=/^【.*】$/.test(text)?13:0,x=12+br,w=n*26-2*br;this.fillRect(x-1,3,w+2,28,0xff301828);this.fillRect(x,4,w,26,0xffeedefe);}
 get ink(){return this.px.size;}}
Plate.drawText=()=>{};
function yuzu({ctl}){
 const h=harness({ctl});const S=h.sandbox;let hide=true;S.Layer=Plate;S.__megulitKrkrHide=()=>hide?1:0;S.__megulitKrkrState=h.st;
 for(const part of [slice('st.hex=function','   st.paintOf=function'),slice('st.hideOn=function','   /* engine-draw roles: a name plate or [link] text is never hidden'),slice('st.nameHide=function','   st.nameGone=function')])vm.runInContext(js(part),S);
 const L=h.L;L.textLayer={opacity:255};h.st.shown=x=>x.offScreen?0:1;
 const nl=new Plate();Object.assign(nl,{name:'表メッセージレイヤ0:名前',left:300,top:9,width:528,height:36,parent:h.base,owner:L});nl.setImageSize(528,36);L.nameLayer=nl;
 /* the game's MessageLayer.processName: hands the name to its plate, which draws it in brackets, two-letter names padded */
 let calls=0;L.processName=function(name){calls++;nl.paintName(name?(name.length===2?'【 '+name+' 】':'【'+name+'】'):'');return name;};
 h.st.ctl();
 return {h,st:h.st,L,nl,calls:()=>calls,hide:v=>{hide=v;},tick:()=>{if(h.st.cfg.hideName||h.st.nmAny)h.st.nameWatch();},records:()=>h.reports.filter(r=>r.startsWith('ToMe_CHARS ')).map(TP.parseChars)};
}
const near=(a,b,d=3)=>a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i])<=d);

test('TextRender: the name is taken off the plate in the very call that drew it, reported hidden with the ink\'s box, colour and the drawn string',()=>{
 const y=yuzu({ctl:'#cfg roles=0 embed=0 zh=1\r\n#hidename\r\n'});y.tick();assert.equal(y.records().length,0,'no name yet');
 assert.equal(y.L.processName('将臣'),'将臣');assert.equal(y.calls(),1,'the game\'s own method ran');
 assert.equal(y.nl.ink,0,'nothing of the game\'s name is left on the plate when processName returns');
 const r=y.records().at(-1);assert.deepEqual([r.role,r.id,r.hidden,r.text,r.color],['name','N:0',true,'【 将臣 】','#eedefe']);
 /* the plate at owner (40,500) + (300,9); six letters of 26 px less the brackets' outer halves, with their outline: the ink at (24..156, 3..31) */
 assert.ok(near(r.box,[40+300+24,500+9+3,132,28]),JSON.stringify(r.box));
 assert.deepEqual([y.nl.visible,y.nl.left,y.nl.top,y.nl.opacity],[true,300,9,undefined],'visibility, place and opacity of the plate are the game\'s');
 y.tick();y.tick();assert.equal(y.records().length,1,'unchanged: one record');
 /* the next speaker */
 y.L.processName('ムラサメ');const m=y.records().at(-1);assert.deepEqual([m.hidden,m.text],[true,'【ムラサメ】']);assert.equal(y.nl.ink,0);
 /* a line without a speaker: the game empties the plate; the reader's name goes */
 y.L.processName('');y.tick();const e=y.records().at(-1);assert.deepEqual([e.role,e.text,e.box],['name','',[0,0,0,0]]);
});

test('TextRender: MeguLit stops asking and the game\'s own name is back on the plate, pixel for pixel; asked again it is taken again',()=>{
 const y=yuzu({ctl:'#cfg roles=0 embed=0 zh=1\r\n#hidename\r\n'});y.tick();
 const before=(()=>{const p=new Plate();p.setImageSize(528,36);p.paintName('【 将臣 】');return [...p.px].sort((a,b)=>a[0]-b[0]);})();
 y.L.processName('将臣');assert.equal(y.nl.ink,0);
 y.hide(false);y.tick();assert.deepEqual([...y.nl.px].sort((a,b)=>a[0]-b[0]),before,'every pixel as the game drew it');
 const r=y.records().at(-1);assert.deepEqual([r.hidden,r.text,r.box,r.color],[false,'将臣',[340,509,528,36],undefined],'reported as the game\'s own: the plate, nothing to draw');
 y.hide(true);y.tick();assert.equal(y.nl.ink,0);assert.equal(y.records().at(-1).hidden,true);
 /* the key leaves the control file while a name is hidden: put back once, then the watch stops */
 fs.writeFileSync(y.h.ctlFile,Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from('#cfg roles=0 embed=0 zh=1\r\n','utf16le')]));y.st.ctl();
 y.tick();assert.equal(y.nl.ink,before.length);assert.equal(y.st.nmAny,0);
});

test('TextRender: a name drawn another way (the back page before a transition) is taken by the next tick; the window hidden retires it',()=>{
 const y=yuzu({ctl:'#cfg roles=0 embed=0 zh=1\r\n#hidename\r\n'});y.tick();
 y.L.__mgName='芳乃';y.nl.paintName('【 芳乃 】');assert.ok(y.nl.ink>0);
 y.tick();assert.equal(y.nl.ink,0);assert.deepEqual([y.records().at(-1).hidden,y.records().at(-1).text],[true,'【 芳乃 】']);
 y.L.offScreen=true;y.tick();assert.deepEqual(y.records().at(-1).box,[0,0,0,0]);
 y.L.offScreen=false;y.tick();assert.equal(y.records().at(-1).text,'【 芳乃 】');
});

test('TextRender: without the key the plate is never touched; with roles its box follows the owner (a RelativeLayer plate)',()=>{
 const y=yuzu({ctl:'#cfg roles=1 embed=0 zh=1\r\n'});y.st.nameScan();
 y.L.processName('将臣');const ink=y.nl.ink;assert.ok(ink>0);y.tick();y.st.nameScan();assert.equal(y.nl.ink,ink);
 const r=y.records().at(-1);assert.deepEqual([r.role,r.hidden,r.text,r.box],['name',false,'将臣',[340,509,528,36]]);
});
