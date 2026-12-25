// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-26 (a game nobody calibrated, white letters on cream paper): the reader's sentence had the settings' one pixel outline and the readings a
   thin grey one, nothing one could read. Where nobody said how the game outlines its letters the line gets a solid outline of its own width
   (draw.plainOutline); what an engine told, a game with a seed and an outline of the player's own stay as they were. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Profiles=require('../core/profiles/index.cjs'),{BUILTIN}=require('../core/text-defaults.cjs'),{seededFor}=require('./helpers/kirikiri-seeded.cjs');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8'),NIGHT='#101014',SAID=['今日は雨の音で目が覚めた。','「ねえ、もう起きてるの？」','窓を開けると潮のにおいがした。','彼女は黙って首を横に振る。','「それなら駅まで送っていくよ」','時計の針は七時を回っていた。'];
function reader(profile,prefs={}){
 const classes=new Set(),vars=new Map(),preferences={};
 const document={documentElement:{style:{setProperty:(k,v)=>vars.set(k,v),removeProperty:k=>vars.delete(k)}},head:{append(){}},
  body:{classList:{toggle(c,on){on?classes.add(c):classes.delete(c);},contains:c=>classes.has(c)}},querySelector:()=>null,querySelectorAll:()=>[],createElement:()=>({}),addEventListener(){}};
 const b={galStatus(){},galPreferences:()=>preferences,galLayoutInfo:()=>({clientWidth:1280,clientHeight:720}),previewGalPosition(){}};
 const window={__megulitChinese:b,devicePixelRatio:1,__megulitTranslateRequest(){}};
 const ctx={window,document,MeguLitProfile:{get:(k,d)=>Profiles.get(profile,k,d)},MutationObserver:class{observe(){}},getComputedStyle:()=>({getPropertyValue:()=>'',fontSize:'28px'}),Date,setTimeout,clearTimeout};
 vm.createContext(ctx);vm.runInContext(read('web/reader/modules/game-style.js'),ctx);window.MeguLitGameStyle=ctx.MeguLitGameStyle;
 Object.assign(preferences,ctx.MeguLitGameStyle.clean({...BUILTIN,layoutVersion:22,...prefs}));
 for(const f of ['island-source','hook-reader','text-position'])vm.runInContext(read('web/reader/modules/'+f+'.js'),ctx);
 let n=0;
 return {b,preferences,G:ctx.MeguLitGameStyle,classes,outline:()=>classes.has('megulit-plain-outline')?vars.get('--megulit-plain-edge'):null,
  line(color,style){const text=SAID[n%SAID.length];b.lineColorFor(text,++n);if(color)style?b.lineStyleSample({text,style:{fill:color,...style}}):b.lineColorDrawn(text,color);
   return {plain:this.outline(),edge:classes.has('megulit-line-edge')?vars.get('--megulit-gal-line-edge'):null};}};
}
const GAME=Profiles.profileFor({engine:'majiro',exe:'game.exe'});
test('没校准过、没人说过描边：浅色字用近黑实心描边，深色字用白描边',()=>{
 const r=reader(GAME);
 assert.equal(r.line('#ffffff').plain,NIGHT);assert.equal(r.line('#acb6f4').plain,NIGHT);
 assert.deepEqual(r.line('#1a1010'),{plain:'#ffffff',edge:null},'not bare any more');
 assert.equal(r.line().plain,NIGHT,'no colour told: the settings\' white');
});
test('引擎说过描边、阴影或「没有描边」的那句不变；下一句没说的照样有',()=>{
 const r=reader(GAME);
 for(const style of [{edge:'#203040',edgeAlpha:1},{look:'none'},{look:'s:0.07:102030ff'},{shadow:'#000000',own:true}])assert.equal(r.line('#ffffff',style).plain,null,JSON.stringify(style));
 assert.equal(r.line('#ffffff',{edge:'#203040',edgeAlpha:1}).edge,'#203040');
 assert.deepEqual(r.line('#101010',{own:true}),{plain:null,edge:'transparent'},'a dark fill the draw call named without an outline');
 assert.equal(r.line('#ffffff').plain,NIGHT);
});
test('用户自己设过描边（颜色、粗细、关掉）的一律照用户的，改了马上算',()=>{
 for(const prefs of [{japaneseOutlineColor:'#802020'},{rubyOutline:false},{chineseOutlineWidth:2},{textGradient:true}]){const r=reader(GAME,prefs);assert.equal(r.line('#ffffff').plain,null,JSON.stringify(prefs));assert.equal(r.line().plain,null);}
 const r=reader(GAME);r.line('#ffffff');r.preferences.japaneseOutlineWidth=2;r.b.plainOutline();assert.equal(r.outline(),null);
});
test('有种子的游戏和默认值都不变',()=>{
 assert.equal(require('../core/profiles/defaults.cjs').draw.plainOutline,false);
 const seeded=seededFor('majiro');assert.equal(Profiles.get(seeded,'draw.plainOutline',null),false);
 const r=reader(seeded);assert.equal(r.line('#ffffff').plain,null);assert.equal(r.line().plain,null);
});
test('日文、注音、译文的描边一样黑，粗细按各自字号',{timeout:90000},async t=>{
 const open=await require('./helpers/study-reader.cjs').openReader(t,()=>({replies:[]}));if(!open)return;
 const got=await open.page.evaluate(()=>{
  const w=document.createElement('div');w.className='sentence-window';w.innerHTML='<div class="sentence-text" style="font-size:40px!important"><span class="megulit-ruby-base" data-megulit-reading="あめ"><span class="char-token">雨</span></span></div><div class="megulit-cn-row"><div class="megulit-cn-output">雨</div></div>';document.body.append(w);
  document.body.classList.add('megulit-gal-bound','megulit-plain-outline');document.documentElement.style.setProperty('--megulit-plain-edge','#101014');
  const of=(sel,part)=>{const s=getComputedStyle(w.querySelector(sel),part);return {size:parseFloat(s.fontSize),width:parseFloat(s.webkitTextStrokeWidth),color:s.webkitTextStrokeColor};};
  const out={jp:of('.char-token'),ruby:of('.megulit-ruby-base','::before'),cn:of('.megulit-cn-output')};w.remove();document.body.classList.remove('megulit-gal-bound','megulit-plain-outline');return out;});
 for(const [name,x] of Object.entries(got)){assert.equal(x.color,'rgb(16, 16, 20)',name);assert.ok(Math.abs(x.width-Math.max(name==='ruby'?2:1.4,x.size*.1))<.05,name+' '+JSON.stringify(x));}
 assert.ok(got.ruby.width<got.jp.width,'the reading\'s own size: '+JSON.stringify(got));
});
