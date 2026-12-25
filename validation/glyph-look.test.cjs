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
 return cases=Object.fromEntries(out.trim().split(/\r?\n/).map(l=>{const i=l.indexOf(' '),{look:v,given,same,drawn}=JSON.parse(l.slice(i+1));if(given===undefined){assert.equal(same,true,l.slice(0,i)+': read off the line\'s part of the picture');assert.equal(drawn,!!v,l.slice(0,i)+': is it there');}if(given!==undefined)return [l.slice(0,i),given];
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
 near(c['larger-word'].stemX,c.thin.stemX,.12,'a word a quarter larger does not make the others thick');
 assert.equal(c['not-drawn'],null,'the game did not draw its text again: nothing is said');
});

test('游戏要的字体这台电脑没有：问 Windows 给了哪一个，阅读层跟着用那一个',{skip:!windows&&'needs the .NET Framework compiler'},t=>{
 const c=replay(t),F=require('../core/engine-font.cjs');
 assert.equal(c['given:9'],'','a face that is there, by its English name');assert.equal(c['given:7'],'','and by its Japanese one');assert.ok(c['given:20'].length>2,'another one stands in for it');
 assert.equal(F.pick({face:'ＭＳ 明朝',given:'MS Gothic'}).key,'engine:MS Gothic');assert.equal(F.pick({face:'ＭＳ 明朝',given:'Arial'}).key,'engine:ＭＳ ゴシック','a face without Japanese borrows it from a gothic');
 assert.equal(F.pick({face:'ＭＳ 明朝',given:''}).key,'engine:ＭＳ 明朝');assert.equal(F.pick({face:'ＭＳ 明朝'}).key,'engine:ＭＳ 明朝');
 assert.equal(F.pick({face:'ＤＦ平成明朝体W7',given:'MS Gothic',fonts:[{id:'7',family:'ＤＦ平成明朝体W7'}]}).key,'game:7','a font the game brings along is there');
 /* through the service: asked once, the answer changes the font of a game nobody calibrated, and only that */
 const {Reader}=require('../services/reader.cjs'),run=(profile,source,glyphLook)=>{const sent=[],events=[],r=Object.create(Reader.prototype);
  Object.assign(r,{gamePid:7,root:'',emit:(n,m)=>events.push(m),fonts:{current:{fonts:[]},note(){}},gal:{preferences:{japaneseFontSource:source},hooks:{profile,...(glyphLook?{glyphLook}:{})},send:m=>sent.push(m),save(v){this.preferences=v;}}});
  r.engineFont({type:'hookFont',engine:'softpal',face:'ＭＳ 明朝',size:26});r.fontGiven({type:'fontGiven',face:'ＭＳ 明朝',real:'MS Gothic'});r.engineFont({type:'hookFont',engine:'softpal',face:'ＭＳ 明朝',size:28});return {sent,font:r.gal.preferences.japaneseFont,events};};
 const g=run(UNSEEDED,'game');assert.deepEqual(g.sent,[{type:'fontGiven',face:'ＭＳ 明朝'}]);assert.equal(g.font,'engine:MS Gothic');assert.equal(g.events.at(-1).values.japaneseFont,'engine:MS Gothic');
 assert.equal(run({...UNSEEDED,draw:{...UNSEEDED.draw,lookFromPicture:false}},'game').font,'engine:ＭＳ 明朝','a game that has a seed keeps what it had');
 assert.equal(run(UNSEEDED,'user').font,undefined,'the font the user picked stays');
 /* S60: the game brings a bold serif for itself; its first line measured .732, and the reader wrote in the gothic Windows has instead */
 assert.equal(run(UNSEEDED,'game',{run:undefined,looks:{f0f0f0:{stem:.10892,level:.07973}}}).font,'notoSerifJP');assert.equal(run(UNSEEDED,'game',{run:undefined,looks:{f0f0f0:{stem:.1032,level:.0981}}}).font,'engine:MS Gothic');
});

/* S61、S50：字从上到下是渐变的，以前取中间一个颜色画成平的 */
const RUN={fill:[0x90,0xda,0xd9],edge:[2,12,7],around:2.016,below:2.016,stemX:3,em:32,top:[0x59,0xd0,0xce],bottom:[0xc7,0xe4,0xe4]};
test('从上到下渐变的字：两头的颜色量出来，跟着记录送到阅读层；一个颜色的字不受影响',()=>{
 const learned=L.decide(RUN);assert.deepEqual(learned.run,['36cac7','e5e9ea']);
 const p=painted(L.paint({'00dfdf':learned},{color:'00dfdf'}));assert.equal(p.run,'#36cac7,#e5e9ea');assert.equal(p.stroke,.063);assert.equal(p.edge,'#020c07ff');
 assert.equal(painted(L.paint({'00dfdf':learned},{color:'ffffff'})).run,undefined,'another colour runs its own way');
 assert.equal(L.decide({...RUN,top:[233,234,234],bottom:[230,234,233]}).run,undefined);
});

/* S24 Artemis、S45：开场是黑底，黑描边看不见，量成「没有描边」，之后换了场景白字一直光秃秃的 */
test('黑底上看不出有没有描边：先照没有描边画，换到亮一点的画面再量；底还是黑的时候不放游戏的字出来',async t=>{
 const g=rig(t),black={...MEASURED,edge:null,around:0,below:0,ground:[4,4,6]};
 say(g,1,LINE);await later(120);g.hook.lookAnswer({id:g.asked[0].id,phase:'without',ok:true,look:{ground:[4,4,6]}});g.hook.lookAnswer({id:g.asked[0].id,phase:'with',ok:true,look:black});await later(120);
 assert.match(g.line().look,/^none/);const shown=g.text.length;
 for(const [n,text] of [[2,'窓の外はまだ暗かったから'],[3,'もう一度だけ眠ろうとした'],[4,'でも眠れそうになかったな'],[5,'仕方がないので起きてみた']]){say(g,n,text);await later(120);const m=g.asked.at(-1);assert.equal(m.phase,'without');g.hook.lookAnswer({id:m.id,phase:'without',ok:true,look:{ground:[9,9,9]}});await later(60);}
 assert.equal(g.text.length,shown,'nothing on the screen moved for it');
 say(g,6,'カーテンを開けると朝だった');await later(120);const m=g.asked.at(-1);g.hook.lookAnswer({id:m.id,phase:'without',ok:true,look:{ground:[120,130,140]}});g.hook.lookAnswer({id:m.id,phase:'with',ok:true,look:{...MEASURED,ground:[120,130,140]}});await later(120);
 assert.match(g.line().look,/^o:0\.038/);const asked=g.asked.length;say(g,7,'それから朝ご飯を食べたんだ');await later(120);assert.equal(g.asked.length,asked,'and that is it');
 assert.equal(L.decide({...black,ground:[90,90,90]}).dark,undefined,'on a ground an outline would show on it has none');
});
test('字的高矮：量的是游戏画出来的字，不是引擎报的字号；笔画横细竖粗的是明朝体',()=>{
 const cells=n=>Array.from({length:n},(_,i)=>[i*22,0,22,30]),inks=n=>Array.from({length:n},()=>[20,27]);
 assert.deepEqual(L.height('先輩起今日雨',inks(6),cells(6)),{by:.9,of:'先輩起今日雨',wide:20/30});assert.equal(L.height('ーー一つ',inks(4),cells(4)),null,'flat letters say nothing');assert.equal(L.height('先輩起今日雨',inks(5),cells(6)),null);
 /* S39: four kanji of 28 px among letters of 23: ours were set as high as the mean of both */
 const mixed=[...cells(6),...Array.from({length:4},(_,i)=>[132+i*37,-7,37,37])];assert.deepEqual(L.height('先輩起今日雨妹買来物',[...inks(6),...Array.from({length:4},()=>[25,33])],mixed),{by:.9,of:'先輩起今日雨',wide:20/30});
 const h=level=>({profile:UNSEEDED,glyphLook:{run:undefined,looks:{ffffff:{stem:.104,level}}}});
 assert.equal(L.face(h(.061)),'mincho');assert.equal(L.face(h(.098)),'gothic');assert.equal(L.face({profile:UNSEEDED,glyphLook:{run:undefined,looks:{'-':{stem:.1377,level:.107}}}}),'gothic','S51 第一句：粗黑体');assert.equal(L.face({profile:UNSEEDED}),'');
 /* S60: one bold serif font in six colours; its family changed with every new colour */
 const six=[.617,.722,.683,.746,.724],seen={};for(const [i,by] of six.entries()){seen['a0a0f'+i]={stem:.111,level:.111*by};assert.equal(L.face({profile:UNSEEDED,glyphLook:{run:undefined,looks:seen}}),'mincho','colour '+(i+1));}
 assert.equal(L.face(h(.104*.84)),'gothic');
 /* S60 again, its first line this time over the share; and what Windows' own gothics measure when a serif was asked for (S39, S51) */
 const first=(stem,level)=>({profile:UNSEEDED,glyphLook:{run:undefined,looks:{f0f0f0:{stem,level}}}});
 assert.equal(L.face(first(.10892,.07973),'mincho'),'mincho','S60 第一句：游戏要的就是明朝体');assert.equal(L.face(first(.10892,.07973)),'gothic','no name, no word');
 for(const [stem,level] of [[.1377,.107],[.1227,.1077],[.1032,.0981]])assert.equal(L.face(first(stem,level),'mincho'),'gothic','drawn in a gothic: '+level);
 const {pick}=require('../core/engine-font.cjs'),asked={face:'ＤＦ平成明朝体W7',given:'MS PGothic'};
 assert.equal(pick({...asked,drawn:'mincho'}).key,'notoSerifJP','the game loaded that font for itself');assert.equal(pick({...asked,drawn:'gothic'}).key,'engine:MS PGothic');assert.equal(pick(asked).key,'engine:MS PGothic');
 const Auto=require('../core/auto-profile.cjs'),root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-look-')),key='d'.repeat(64),look={fill:'90dad9',edge:'020c07',line:.063,shadow:0,stem:.09,level:.08,run:['36cac7','e5e9ea'],tall:{by:.9,of:'先輩起今日雨',wide:1.1}};
 try{Auto.lookStore(root,key,{ffffff:look,a0a0f0:{...look,dark:true}});assert.deepEqual(Auto.lookLoad(root,key),{ffffff:look,a0a0f0:{...look,dark:true}},'the next start has all of it');}finally{fs.rmSync(root,{recursive:true,force:true});}
});

/* what the cloud measured wrongly: a scene that moved between the two pictures, letters still coming in */
test('量错的不算数：没有哪种字是这样的笔画、颜色或描边，留着原来的，下一句再量',()=>{
 const m=(fill,edge,line,shadow,stem)=>({fill,edge,line,shadow,stem}),known={ffffff:m('fdfdfd','2f2f2f',.051,0,.118)};
 assert.equal(L.sound(m('434343','2f2f2f',.05,0,.1),'ffffff',{}),false,'S35: a white line in dark grey');
 assert.equal(L.sound(m('c2a996','06060e',.037,.03,.25),'90f090',{}),false,'S50: strokes a quarter of the letter wide');
 assert.equal(L.sound(m('73b8e3','',0,0,0),'a0b0f0',{}),false,'S50: no strokes at all');
 assert.equal(L.sound(m('f08070','23292e',.34,0,.1),'f08070',{}),false,'S60: an outline wider than a stroke');
 assert.equal(L.sound(m('8050f0','',0,0,.1),'8050f0',known),false,'S60: the only colour without an outline');
 assert.equal(L.sound(m('8050f0','',0,0,.1),'8050f0',{earlier:{dim:.5}}),true,'a game without outlines');
 for(const [name,color,look] of REAL)assert.equal(L.sound(L.decide(look),color,{}),true,name);
 assert.equal(L.dim([48,48,48],'f0f0f0'),0,'S45: read lines a fifth as bright are the picture behind them, not text');assert.equal(L.dim([120,120,120],'f0f0f0'),.5);assert.equal(L.dim([236,236,236],'f0f0f0'),1);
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
 /* the browser's shadow lies under the letter without its outline: what shows past the outline starts at the outline's edge */
 if(want.shadow){const past=+(want.shadow+want.stroke).toFixed(4);assert.equal(p.glow,`${past}em ${past}em 0em ${want.edge}`);}else assert.equal(p.glow,'none');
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
 h.lookAside=on=>text.push(on?'ours aside':'ours');h.lookFirstMs=0;h.lookStandsMs=20;h.lookRehideMs=10;h.lookOverMs=10;h.lookRead=m=>asked.push(m);h.syncSourceHide=()=>{};h.syncEngineHide=()=>text.push(h.lookThrough===true?'game':'hidden');
 return {...g,asked,text,/* the line the reader was told to draw, with its look */line:()=>g.sent.filter(m=>m.type==='textPlace'&&m.text).at(-1)};
}
/* S60: every speaker has a colour, and the height measured with each was a few per cent apart: 31 px and 33 px in one scene */
test('换一个颜色的人说话，字号不跟着变：一部游戏的字高只认第一次量到的',async t=>{
 const g=rig(t),told=[];
 for(const [n,color,tall,text] of [[1,'ffffffff',27,'窓の外はまだ暗かったから'],[2,'ffa0a0f0',29,'先輩今日雨降るそうですよ'],[3,'fff08070',25,'本当早起損気分今日最悪']]){
  B.receive(g.hook,P+`body=${n} at=0 canvas=1280,720 size=26 color=${color} pen=${[...text].map((_,i)=>`${200+i*26},534,26`).join(';')} text=${text}`);await later(120);
  const m=g.asked.at(-1),rgb=[2,4,6].map(i=>parseInt(color.slice(i,i+2),16)),inks=[...text].map(()=>[24,tall]);
  g.hook.lookAnswer({id:m.id,phase:'without',ok:true,look:{ground:[120,130,140]}});g.hook.lookAnswer({id:m.id,phase:'with',ok:true,look:{...MEASURED,fill:rgb,inks,ground:[120,130,140]}});await later(120);
  told.push(/k:[\d.]+/.exec(g.line().look)?.[0]);
 }
 assert.equal(Object.keys(g.hook.glyphLook.looks).length>=3,true,'three colours measured');assert.ok(told[0]);assert.deepEqual(told,[told[0],told[0],told[0]]);
});
/* 2026-12-26: a vertical page of 20 px letters. What is measured above and below a letter there is the letters before and after it */
test('竖排的字：上下紧挨着别的字，量出来的字高不算数，字号还用游戏的',async t=>{
 for(const vertical of [false,true]){
  const g=rig(t,Profiles.profileFor({engine:'unknown',exe:'game.exe'})),h=g.hook,text='陣頭見厳武士達立';
  h.charRects(formatChars({engine:'n2system',line:1,hidden:true,sw:1024,sh:576,rects:[...text].map((_,i)=>vertical?[545,75+i*20,20,20]:[100+i*20,75,20,20]),text,...(vertical?{vertical}:{})}));await later(60);
  const m=g.asked.at(-1);h.lookAnswer({id:m.id,phase:'without',ok:true});h.lookAnswer({id:m.id,phase:'with',ok:true,look:{...MEASURED,stemX:2.2,em:20,inks:[...text].map(()=>[17,25])}});await later(120);
  assert.equal(/;k:/.test(g.line().look),!vertical,vertical?'a column':'a row');
 }
});
test('一句停稳后：先拍没有游戏字的一张，放出来拍第二张，马上再藏好，这一句就换成游戏的画法',async t=>{
 const g=rig(t);say(g,1,LINE);assert.equal(g.line().look,undefined);
 await later(60);assert.deepEqual(g.asked.map(m=>m.phase),['without']);assert.deepEqual(g.text,[],'the game stays hidden until the first picture is there');
 assert.equal(g.asked[0].cells.split(';').length,[...LINE].length);
 g.hook.lookAnswer({id:g.asked[0].id,phase:'without',ok:true});assert.deepEqual(g.text,['game']);assert.equal(g.asked.at(-1).phase,'with');
 assert.deepEqual(g.text,['game'],'nothing of ours goes before the game\'s own text is really there');
 g.hook.lookAnswer({id:g.asked[0].id,phase:'shown',ok:true});assert.deepEqual(g.text,['game','ours aside'],'the two never stand there together');
 g.hook.lookAnswer({id:g.asked[0].id,phase:'with',ok:true,look:MEASURED});
 assert.deepEqual(g.text,['game','ours aside'],'ours takes the new look on where nobody sees it');assert.match(g.line().look,/^o:0\.038/,'the reader paints like the game while the game still stands under it: no line that changes twice');
 await later(120);assert.deepEqual(g.text,['game','ours aside','hidden','ours'],'and comes back as the game\'s goes');assert.equal(g.asked.at(-1).phase,'end');
 assert.equal(g.line().text,LINE);assert.equal(String(g.line().color).replace('#',''),'f4f8fb');assert.match(g.line().look,/^o:0\.038:0d172fff;h:0\.015:0\.015:0:0d172fff;w:0\.104$/);
 const next='窓の外はまだ暗かった';say(g,2,next);assert.equal(g.line().text,next);assert.match(g.line().look,/^o:0\.038/,'the next sentence has it from its first frame');
 await later(60);assert.equal(g.asked.length,3,'one look a colour: the game is not shown again');
});
/* S51 and S60: the first sentence of a game came up in a thin (or another) font and changed a second later, before the player's eyes */
test('第一次见的游戏：第一句刚停稳就量，不等阅读层的字先细后粗；平常那一次再核对，差不多就不再变，也才存下来',async t=>{
 const g=rig(t),h=g.hook,saved=[];h.lookFirstMs=5;h.lookStandsMs=80;h.lookStorage={run:h.layoutRun(),load:()=>null,save:v=>saved.push(JSON.parse(JSON.stringify(v)))};
 const answer=look=>{const {id}=g.asked.at(-1);h.lookAnswer({id,phase:'without',ok:true});h.lookAnswer({id,phase:'with',ok:true,look});return id;};
 say(g,1,LINE);await later(30);assert.equal(g.asked.length,1,'long before the usual moment');const one=answer(MEASURED),look=g.line().look;assert.match(look,/^o:0\.038/);assert.deepEqual(saved,[],'it can have been coming in still');
 await later(160);assert.notEqual(g.asked.at(-1).id,one);assert.equal(g.asked.at(-1).phase,'without','looked at again as usual');
 answer({...MEASURED,stemX:2.75});await later(60);assert.equal(g.line().look,look,'as good as the same: nothing moves');assert.equal(saved.length,1);assert.ok(!JSON.stringify(saved).includes('early'));
 const asked=g.asked.length;say(g,2,'窓の外はまだ暗かった');await later(160);assert.equal(g.asked.length,asked,'and that is it');
});
test('第一句太早量不出来：不算一次失败，平常那一次照样量',async t=>{
 const g=rig(t),h=g.hook;h.lookFirstMs=5;h.lookStandsMs=60;say(g,1,LINE);await later(30);h.lookAnswer({id:g.asked[0].id,phase:'without',ok:true});h.lookAnswer({id:g.asked[0].id,phase:'with',ok:false,reason:'no text'});
 assert.equal(h.glyphLook.tries,0);await later(150);const {id,phase}=g.asked.at(-1);assert.equal(phase,'without');h.lookAnswer({id,phase:'without',ok:true});h.lookAnswer({id,phase:'with',ok:true,look:MEASURED});assert.match(g.line().look,/^o:0\.038/);
});
test('窗口一时截不到图：游戏的字没放出来过，不算失败，后面的句子照样量；为什么没量写进日志',async t=>{
 const g=rig(t),h=g.hook,log=[];h.trace=m=>log.push(m);
 for(let n=1;n<=4;n++){say(g,n,LINE+'国国国国'.slice(0,n));await later(60);h.lookAnswer({id:g.asked.at(-1).id,phase:'without',ok:false,reason:'no window'});await later(20);}
 assert.equal(h.glyphLook.tries,0);assert.deepEqual(g.text,[]);assert.ok(log.some(m=>/not begun \(no window\)/.test(m)));
 say(g,5,'窓の外はまだ暗かった');await later(60);const {id}=g.asked.at(-1);h.lookAnswer({id,phase:'without',ok:true});h.lookAnswer({id,phase:'with',ok:true,look:MEASURED});assert.match(g.line().look,/^o:0\.038/);
});
/* 2026-12-25 うたわれるもの（受赞颂者）, an engine of its own on Direct3D 11: the GPU layer leaves its glyphs out and names no colour. The game
   writes nearly black on a light box; MeguLit wrote white, and the first four sentences have two to four letters each */
test('显卡层藏字的游戏：前几句字再少也先量出颜色，长一点的句子再量准；层只放出来、不撤下',async t=>{
 const g=rig(t,Profiles.profileFor({engine:'unknown',exe:'game.exe'})),h=g.hook,layer=[];h.send=m=>{if(m.type==='gpuRead')layer.push(m.on);};
 const dark={fill:[38,20,18],around:0,below:0,stemX:3.4,em:32},gpu=(line,text,hidden=true)=>formatChars({engine:'gpu',line,hidden,sw:1280,sh:720,viewport:[0,0,1280,720],rects:[...text].map((_,i)=>[340+i*30,550,32,32]),text});
 const look=async(line,text)=>{h.charRects(gpu(line,text));await later(60);const id=g.asked.at(-1)?.id;h.lookAnswer({id,phase:'without',ok:true});assert.equal(layer.at(-1),true);
  assert.equal(L.hold(h,{type:'hookChars',line:gpu(line,text,false)}),true);h.lookAnswer({id,phase:'with',ok:true,look:dark});await later(120);assert.equal(layer.at(-1),false);return id;};
 const first=await look(1,'ゥ‥‥ア‥‥‥');
 assert.equal(String(g.line().color).replace('#',''),'261412');assert.equal(g.line().text,'ゥ‥‥ア‥‥‥');
 const second=await look(2,'躰ガ‥‥咽ガ‥灼ケル');assert.notEqual(second,first);assert.deepEqual(layer,[true,false,true,false]);
 const asked=g.asked.length;h.charRects(gpu(3,'誰カ‥‥水ヲ‥‥水ヲ'));await later(60);assert.equal(g.asked.length,asked,'measured: not looked at again');
 assert.equal(String(g.line().color).replace('#',''),'261412');
 assert.match(fs.readFileSync(path.join(ROOT,'native/HookBridge.cs'),'utf8'),/type=="gpuRead"\)\{GpuReadOnly\(/);
});
/* 2026-12-26: a game that opens on black had its first sentence measured on every start, the original shown for half a second each time:
   what was measured there was never looked at again and so never kept */
test('开场是黑底的游戏：第一句量完再量一次就记下来，下次开游戏不用再把原文放出来',async t=>{
 const g=rig(t),h=g.hook,saved=[];h.lookFirstMs=5;h.lookStorage={run:h.layoutRun(),load:()=>null,save:v=>saved.push(v)};
 const night={...MEASURED,fill:[248,248,248],edge:null,around:0,below:0,ground:[10,12,20]},answer=async()=>{await later(60);const id=g.asked.at(-1).id;h.lookAnswer({id,phase:'without',ok:true,look:{ground:[10,12,20]}});h.lookAnswer({id,phase:'with',ok:true,look:night});await later(120);return id;};
 say(g,1,LINE);const first=await answer();assert.deepEqual(saved,[],'the first look may have caught letters still fading in');
 say(g,2,'窓の外はまだ暗かった');const second=await answer();assert.notEqual(second,first);assert.equal(Object.values(saved.at(-1)||{})[0]?.dark,true,'kept for the next start');
 const asked=g.asked.filter(m=>m.phase==='with').length;say(g,3,'もう一度だけ言うよ');await later(60);h.lookAnswer({id:g.asked.at(-1).id,phase:'without',ok:true,look:{ground:[10,12,20]}});await later(60);
 assert.equal(g.asked.filter(m=>m.phase==='with').length,asked,'still as dark: the original stays hidden');
});
test('放出来的那一刻引擎报的东西先收着，藏好后按顺序交出去',async t=>{
 const g=rig(t),got=[];g.hook.replay=m=>got.push(m.n);say(g,1,LINE);await later(60);
 assert.equal(L.hold(g.hook,{type:'hookEngineDraw',n:0}),false,'nothing waits while the game is hidden');
 g.hook.lookAnswer({id:g.asked[0].id,phase:'without',ok:true});
 assert.equal(L.hold(g.hook,{type:'hookEngineDraw',n:1}),true);assert.equal(L.hold(g.hook,{type:'hookHeartbeat',n:2}),false);
 g.hook.lookAnswer({id:g.asked[0].id,phase:'with',ok:true,look:MEASURED});assert.equal(L.hold(g.hook,{type:'hookEngineDraw',n:3}),true);assert.deepEqual(got,[]);
 await later(120);assert.deepEqual(got,[1,3]);assert.equal(L.hold(g.hook,{type:'hookEngineDraw',n:4}),false);
});
test('看到一半翻到下一句：立刻藏回去，不等画面',async t=>{
 const g=rig(t);say(g,1,LINE);await later(60);g.hook.lookAnswer({id:g.asked[0].id,phase:'without',ok:true});assert.deepEqual(g.text,['game']);
 g.hook.emitSource('窓の外はまだ暗かった','live');assert.deepEqual(g.text,['game','hidden']);assert.equal(g.hook.lookThrough,false);
});
test('游戏放开后不重画自己的字：试三次就不再试，画面留在藏好的样子',async t=>{
 const g=rig(t);
 for(let n=1;n<=5;n++){say(g,n,LINE+'あいうえお'.slice(0,n));await later(60);const m=g.asked.at(-1);if(m?.phase==='without'){g.hook.lookAnswer({id:m.id,phase:'without',ok:true});g.hook.lookAnswer({id:m.id,phase:'with',ok:false,reason:'nothing drawn'});}await later(120);}
 assert.equal(g.asked.filter(m=>m.phase==='without').length,3);assert.equal(g.text.at(-1),'hidden');assert.equal(g.line().look,undefined);
});
/* 2026-12-26: a game that writes each character once. Its text let through, the sentence was over for the engine, and the box stood empty */
test('一个字只画一次的游戏：不放原文出来量，这一句一直留在框里',async t=>{
 const g=rig(t,Profiles.profileFor({engine:'gdi',exe:'game.exe'})),h=g.hook,row=(line,text)=>formatChars({engine:'gdi',line,hidden:true,sw:1280,sh:720,rects:[...text].map((_,i)=>[200+i*26,534,26,26]),text});
 h.charRects(row(1,LINE));await later(120);
 for(const phase of ['without','with'])if(g.asked.length)h.lookAnswer({id:g.asked[0].id,phase,ok:true,look:MEASURED});await later(60);
 assert.equal(g.text.includes('game'),false,'the original is never let through');assert.equal(g.text.includes('ours aside'),false);assert.equal(g.line().text,LINE);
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
 first.hook.lookAnswer({id:m.id,phase:'without',ok:true});first.hook.lookAnswer({id:m.id,phase:'with',ok:true,look:{fill:[120,120,120],edge:null,em:33}});await later(120);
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
 g.hook.lookAnswer({id:m.id,phase:'without',ok:true});g.hook.lookAnswer({id:m.id,phase:'with',ok:true,look:{fill:[120,120,120],edge:null,em:33}});await later(120);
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
 assert.equal(look.color,'rgb(244, 248, 251)');assert.match(look.edge,/^(rgb\(13, 23, 47\)|color\(srgb 0\.0509\d* 0\.0901\d* 0\.1843\d*\))$/);near((look.stroke-.4)/look.size,.076,.004,'outline, both sides of the letter\'s border');
 assert.match(look.order,/stroke/,'the outline lies under the letter, so the letter keeps its thickness');assert.match(look.shadow,/^(rgb\(13, 23, 47\)|color\(srgb 0\.0509)/);
  assert.ok(look.thin<=400&&look.thick>=600&&Number(look.weight)>=look.thin&&Number(look.weight)<=look.thick,JSON.stringify(look));
 /* how thick the letters come out on the screen: as thick as the game's (its strokes: .104 of the font size), light letters too */
 const [x,y,width,height]=look.box,shot=(await page.screenshot({clip:{x,y,width,height}})).toString('base64');
 const drawn=await page.evaluate(async({shot,size})=>{const i=new Image();i.src='data:image/png;base64,'+shot;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const g=c.getContext('2d');g.drawImage(i,0,0);const px=g.getImageData(0,0,c.width,c.height).data,runs=[];
  for(let y=0;y<c.height;y++){let sum=0,most=0;for(let x=0;x<=c.width;x++){const v=x<c.width?Math.max(0,(px[(y*c.width+x)*4]-60)/184):0;if(v>.05){sum+=v;most=Math.max(most,v);}else{if(most>=.6&&sum<=size*.3)runs.push(sum);sum=most=0;}}}runs.sort((a,b)=>a-b);return runs[runs.length>>1]/size;},{shot,size:look.size});
 near(drawn,MEASURED.stemX/MEASURED.em,.012,'strokes on the screen, weight '+look.weight);
 /* the letters are set as high as the game's own were on its picture, whatever font size and cells the engine names; narrow cells squeeze them */
 const set=await page.evaluate(async sent=>{const b=window.__megulitChinese,rec=sent.filter(m=>m.type==='textPlace'&&m.text).at(-1),token=()=>document.querySelector('.sentence-window .sentence-text .char-token');
  const c=document.createElement('canvas').getContext('2d');c.font='100px '+getComputedStyle(token()).fontFamily;const own=[...'今日雨音'].reduce((n,ch)=>{const m=c.measureText(ch);return n+m.actualBoundingBoxAscent+m.actualBoundingBoxDescent;},0)/400,out=[];
  for(const [k,narrow] of [[.85,1],[1.02,1],[1,.75]]){const rects=rec.rects.map((r,i)=>[rec.rects[0][0]+i*r[2]*narrow,r[1],r[2]*narrow,r[3]]);window.readerEvent({...rec,rects,look:rec.look.replace(/;k:.*$/,'')+';k:'+(own*k).toFixed(4)+':今日雨音'});
   const page=sent.filter(m=>m.type==='textPlacePage'&&m.lines?.length).at(-1);if(page)window.readerEvent({...page,lines:page.lines.map(l=>({...l,rects:l.rects.map((r,i)=>[l.rects[0][0]+i*r[2]*narrow,r[1],r[2]*narrow,r[3]])}))});
   await new Promise(r=>setTimeout(r,250));const s=getComputedStyle(token());out.push([parseFloat(s.fontSize)/rec.rects[0][3],parseFloat(s.scale)||1,Number(document.documentElement.style.getPropertyValue('--megulit-gal-line-weight'))]);}
  return out;},sent);
 /* S42: the game stretches its font, so are ours, their strokes with them; letters only set wide apart are not */
 const wide=await page.evaluate(async sent=>{const rec=sent.filter(m=>m.type==='textPlace'&&m.text).at(-1),token=()=>document.querySelector('.sentence-window .sentence-text .char-token'),el=token().closest('.sentence-text');
  const share=()=>{const c=document.createElement('canvas').getContext('2d');c.font='100px '+getComputedStyle(token()).fontFamily;let w=0,h=0;for(const ch of '今日雨音'){const m=c.measureText(ch);h+=m.actualBoundingBoxAscent+m.actualBoundingBoxDescent;w+=m.actualBoundingBoxLeft+m.actualBoundingBoxRight;}return [h/400,w/400];},out=[];
  const at=async(by,cell)=>{const [h,w]=share(),on=l=>l.map((r,i)=>[l[0][0]+i*r[3]*cell,r[1],r[3]*cell,r[3]]);window.readerEvent({...rec,rects:on(rec.rects),look:rec.look.replace(/;k:.*$/,'')+';k:'+h.toFixed(4)+':今日雨音:'+(w*by).toFixed(4)});
   const page=sent.filter(m=>m.type==='textPlacePage'&&m.lines?.length).at(-1);if(page)window.readerEvent({...page,lines:page.lines.map(l=>({...l,rects:on(l.rects)}))});await new Promise(r=>setTimeout(r,250));return parseFloat(getComputedStyle(token()).scale)||1;};
  out.push(await at(1.2,1.2),await at(1,1.2));
  /* a proportional font's kana: as wide as the font has it, not a square squeezed into its cell */
  const kana=[...document.querySelectorAll('.sentence-window .sentence-text .char-token')].find(t=>/[くしりい]/.test(t.textContent)),c=document.createElement('canvas').getContext('2d');c.font='100px "MS PGothic"';const by=kana?c.measureText(kana.textContent).width/100:1;
  if(by<.9){el.style.setProperty('font-family','"MS PGothic"','important');await at(1,by);out.push(parseFloat(getComputedStyle(kana).scale)||1);el.style.removeProperty('font-family');}else out.push(null);
  await at(1,1);return out;},sent);
 near(wide[0],1.2,.02,'as wide as the game\'s');near(wide[1],1,.001,'wide cells alone widen nothing');if(wide[2]!==null)near(wide[2],1,.02,'a narrow kana keeps its shape');
 assert.ok(set[0][2]>set[1][2],'a font set smaller than the cells: strokes as thick as the game\'s, not as large a share of the smaller size: '+set[0][2]+' / '+set[1][2]);near(set[0][0],.85,.01,'letters lower than their cells');near(set[1][0],1,.001,'a difference one cannot see changes nothing');near(set[2][0],1,.01,'as high as they were');near(set[2][1],.75,.01,'and as narrow as their cells');
 /* while the game's own letters stand there ours are gone, the readings and what one can click are not; then they are back */
 const steps=await page.evaluate(async()=>{const at=()=>{const t=document.querySelector('.sentence-window .sentence-text .char-token'),base=document.querySelector('.sentence-window .megulit-ruby-base[data-megulit-reading]');return [getComputedStyle(t).opacity,base&&getComputedStyle(base).opacity,t.getBoundingClientRect().width>0];};
  const out=[];for(const aside of [true,false]){window.readerEvent({type:'textPlace',aside});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));out.push(at());}return out;});
 assert.equal(steps[0][0],'0');assert.equal(steps[1][0],'1');assert.ok(steps[0][2]);assert.notEqual(steps[0][1],'0');
 /* MS Gothic below 23 px: the page draws its outlines, so those are weighed, not the bitmap whose strokes are one pixel at any weight */
 const gothic=await page.evaluate(()=>{const b=window.__megulitChinese,el=document.querySelector('.sentence-window .sentence-text');el.style.setProperty('font-family','"MS Gothic"','important');el.style.setProperty('font-size','20px','important');
  el.style.setProperty('transform','matrix(1,0,.001,1,0,0)','important');const out=[b.lineWeight(.083,'#ffffff'),b.lineWeight(.17,'#ffffff')];for(const p of ['font-family','font-size','transform'])el.style.removeProperty(p);return out;});
 assert.ok(gothic[0]<=450&&gothic[1]>=600,'plain strokes stay plain, bold ones bold: '+gothic);
 /* the game's font becomes known after the line came: its weight is that font's own */
 const other=await page.evaluate(()=>{const b=window.__megulitChinese,root=document.documentElement,at=()=>root.style.getPropertyValue('--megulit-gal-line-weight'),was=at();b.applyGalPreferences({japaneseFont:'notoSerifJP',japaneseFontSource:'game'});
  return new Promise(done=>setTimeout(()=>{const now=at(),el=document.querySelector('.sentence-window .sentence-text'),drawn=Math.round(parseFloat(getComputedStyle(el.querySelector('.char-token')).fontSize)),want=String(b.lineWeight(2.7/26,'#f4f8fb',drawn));done({was,now,want,family:getComputedStyle(el).fontFamily});},700));});
 assert.match(other.family,/Noto Serif JP/);assert.equal(other.now,other.want,JSON.stringify(other));
 /* letters that run from one colour to another: the upper half of the line is the one, the lower half the other, on the outline of the game */
 const u=rig(t);u.hook.lookStorage={run:u.hook.layoutRun(),load:()=>({'-':L.decide({...RUN,fill:[144,218,217]})}),save(){}};say(u,2,'国国国国国国国国');u.hook.deliverSource('国国国国国国国国','live');await later(300);
 const spot=await page.evaluate(async sent=>{for(const m of sent)window.readerEvent(m);await new Promise(r=>setTimeout(r,600));const list=[...document.querySelectorAll('.sentence-window .sentence-text:not(.megulit-old-line) .char-token')].map(n=>n.getBoundingClientRect()).filter(r=>r.width);const a=list[0],z=list.at(-1);return {x:a.x-6,y:a.y-6,width:z.right-a.x+12,height:a.height+12};},[...u.sent.filter(m=>/^textPlace/.test(m.type)),...u.events.filter(m=>m.hookSource)]);
 const picture=(await page.screenshot({clip:spot})).toString('base64');
 const reds=await page.evaluate(async shot=>{const i=new Image();i.src='data:image/png;base64,'+shot;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const g=c.getContext('2d');g.drawImage(i,0,0);const px=g.getImageData(0,0,c.width,c.height).data;
  const mean=(from,to)=>{let n=0,s=0;for(let y=Math.round(from*c.height);y<to*c.height;y++)for(let x=0;x<c.width;x++){const k=(y*c.width+x)*4;if(px[k+1]>195&&px[k+2]>195){n++;s+=px[k];}}return n&&s/n;};return [mean(.15,.4),mean(.6,.85)];},picture);
 assert.ok(reds[0]>50&&reds[0]<130&&reds[1]>160,'the red of the letters above and below the middle: '+reds);
 /* the page of three sentences, the two already read darker */
 const p=await readPage(t);p.hook.glyphLook.looks={...p.hook.glyphLook.looks,earlier:{dim:.5}};tell(p,4,['次の文がここに出てくるはずだ','f0f0f0']);p.hook.deliverSource('次の文がここに出てくるはずだ','live');await later(300);
 const inks=await page.evaluate(async({profile,sent})=>{const wait=ms=>new Promise(r=>setTimeout(r,ms));window.readerEvent({gameProfile:profile});for(const m of sent)window.readerEvent(m);await wait(500);
  const ink=n=>{const s=getComputedStyle(n.querySelector('.char-token')||n);return s.webkitTextFillColor;};return {old:[...document.querySelectorAll('.megulit-old-line')].map(n=>[n.textContent.slice(0,3),ink(n)]),now:ink(document.querySelector('.sentence-window .sentence-text:not(.megulit-old-line)'))};
 },{profile:p.hook.profile,sent:[...p.sent.filter(m=>/^textPlace/.test(m.type)),...p.events.filter(m=>m.hookSource)]});
 assert.deepEqual(inks,{old:[['「でも','rgb(80, 80, 120)'],['適当に','rgb(120, 120, 120)'],['「さっ','rgb(80, 80, 120)']],now:'rgb(240, 240, 240)'});
 /* S51（云端实测）：游戏是 26 px 的粗体 ＭＳ ゴシック，阅读层自己的字号设置是 17 px。读档、重开之后按 17 px 去比粗细，选成了细体。画多大就按多大比 */
 const bold=[];for(const [n,share] of [[5,.1391],[6,.1]]){const v=rig(t);v.hook.lookStorage={run:v.hook.layoutRun(),load:()=>({'-':L.decide({...MEASURED,stemX:share*MEASURED.em})}),save(){}};say(v,n,LINE);v.hook.deliverSource(LINE,'live');await later(300);
  bold.push(await page.evaluate(async({profile,sent})=>{const b=window.__megulitChinese;window.readerEvent({gameProfile:profile});for(const m of sent)window.readerEvent(m);b.applyGalPreferences({japaneseFont:'engine:ＭＳ ゴシック',japaneseFontSource:'game',japaneseSize:17});
   await new Promise(r=>setTimeout(r,500));const t=document.querySelector('.sentence-window .sentence-text:not(.megulit-old-line) .char-token'),s=getComputedStyle(t);return [parseFloat(getComputedStyle(t.closest('.sentence-text')).fontSize),parseFloat(s.fontSize),Number(s.fontWeight)];
  },{profile:v.hook.profile,sent:[...v.sent.filter(m=>/^textPlace/.test(m.type)),...v.events.filter(m=>m.hookSource)]}));}
 assert.ok(bold[0][1]===26&&bold[0][2]>=600&&bold[1][2]<=500,'粗的还是粗的，细的还是细的：'+JSON.stringify(bold));
});
