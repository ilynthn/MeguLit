// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02 (S01 of the cloud runs) a KiriKiri game whose options are buttons of a plugin, each on a layer of its own: the page was cleared, both
   options stood on the screen, and the only text that came of them was 「！！！ううう」 (the last letter of each, three button pictures). No
   option had a reading or a translation. The script has the words (engine/src/kirikiri/ks.rs options_given_to_a_macro_of_the_game); here: once
   the line is gone and none follows, they are looked for on the picture. Synthetic lines, no game data. */
const test=require('node:test'),assert=require('node:assert/strict');
const Page=require('../core/krkr-choice-page.cjs'),Profiles=require('../core/profiles/index.cjs'),{live}=require('./helpers/engine-body-live.cjs'),{seeded}=require('./helpers/kirikiri-seeded.cjs');
const OPTIONS=['海へ行く！','山へ行く'],BODY='今日はどちらへ行こうか。',NEXT='海は青かった。';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const chars=(line,text,extra='')=>{const n=[...text].length;return `ToMe_CHARS engine=krkr line=${line} hidden=${n&&!extra?1:0} sw=800 sh=600 vx=0 vy=0 vw=0 vh=0 n=${n} rects=${Array.from({length:n},(_,i)=>`${100+i*23},480,23,23`).join(';')}${extra} text=${text}`;};
function game(t,{profile=Profiles.profileFor({engine:'kirikiri'}),after=0}={}){
 const {hook}=live(t,profile,{client:[800,600]}),asked=[];hook.enabled=true;
 hook.setScriptModel([{name:'a.ks',records:[{id:'a#0',index:0,kind:'narration',text:BODY},{id:'a#1',index:1,kind:'narration',text:NEXT}],
  choices:[{id:'a.ks@0',after,options:OPTIONS.map((text,i)=>({text,target:'*to'+i}))}]}]);
 hook.locateChoices=options=>asked.push(options);hook.scriptSync.observe(BODY);
 t.after(()=>{clearTimeout(hook.krkrChoicePage?.timer);clearTimeout(hook.choiceTimer);clearInterval(hook.timer);});
 return {hook,asked,say:(...a)=>hook.charRects(chars(...a))};
}

test('台词收走、剧本接着就是选项：按剧本的原话去画面上找，找到后两项都有位置',async t=>{
 const g=game(t);g.say(1,BODY);g.say(1,'');await wait(450);
 assert.deepEqual(g.asked,[OPTIONS]);
 g.hook.choiceBoxes({serial:1,status:'found',sw:800,sh:600,missed:[],items:OPTIONS.map((text,i)=>({text,x0:300,y0:100+i*100,x1:500,y1:130+i*100}))});
 assert.deepEqual(g.hook.state.hookChoices.items.map(i=>[i.text,i.y0]),[[OPTIONS[0],100],[OPTIONS[1],200]]);
});

test('游戏为了选项把对话框收起来：找选项这段时间照样能取画面，台词回来就停',async t=>{
 const {GalNative}=require('../core/gal-native.cjs');
 const g=game(t),sent=[],gal=Object.assign(Object.create(GalNative.prototype),{hooks:g.hook,send:m=>sent.push(m),artScan(){}}),last=()=>sent.filter(m=>m.type==='visualActivity').at(-1);
 g.say(1,BODY);gal.visualEvent({type:'hookDialog',engine:'krkr',visible:false});
 assert.deepEqual([last().paused,!!last().looks],[true,false]);
 g.say(1,'');await wait(450);gal.visualEvent({choiceGroup:true});gal.visualEvent({type:'hookDialog',engine:'krkr',visible:false});
 assert.deepEqual([last().paused,last().looks],[true,true]);
 g.say(2,NEXT);gal.visualEvent({type:'hookDialog',engine:'krkr',visible:true});
 assert.equal(!!last().looks,false);
});

test('后面接着来了下一句、剧本这里没有选项、引擎自己报了选项：都不去找',async t=>{
 const next=game(t);next.say(1,BODY);next.say(1,'');next.say(2,NEXT);await wait(450);
 assert.deepEqual(next.asked,[]);
 const none=game(t,{after:1});none.say(1,BODY);none.say(1,'');await wait(450);
 assert.deepEqual(none.asked,[]);
 const typed=game(t);typed.say(1,BODY);typed.say(1,'');typed.say(2,OPTIONS[0],' role=choice box=100,480,200,23');await wait(450);
 assert.deepEqual(typed.asked,[]);assert.equal(typed.hook.state.hookChoices||null,null);
});

test('找的途中台词又回到页面上：不留下空的选项',async t=>{
 const g=game(t);g.say(1,BODY);g.say(1,'');await wait(450);
 assert.equal(g.hook.state.hookChoices.geometryPending,true);
 g.say(1,BODY);assert.equal(g.hook.state.hookChoices,null);
});

test('快进还扣着最后一句时先不找，停下后再找',async t=>{
 const g=game(t);g.hook.skipKey=true;g.say(1,BODY);g.say(1,'');await wait(450);
 assert.deepEqual(g.asked,[]);g.hook.skipKey=false;await wait(350);
 assert.deepEqual(g.asked,[OPTIONS]);
});

test('已适配的吉里吉里游戏照旧：收走台词只是收走台词',async t=>{
 const g=game(t,{profile:seeded()});g.say(1,BODY);g.say(1,'');await wait(450);
 assert.deepEqual(g.asked,[]);
});

/* 2027-01-02 (S01 of the cloud runs) a save loaded right at its options: the dialogue layer came up, no line and no clear was reported, the
   script stood, and the options had neither reading nor translation. The line of the page before the load is no clue to where the script is */
function loaded(t,o){
 const g=game(t,{after:1,...o}),looks=[];g.hook.lookChoices=(bottom,line,emptied)=>looks.push({bottom,emptied});
 const see=texts=>g.hook.choiceBoxes({type:'hookChoiceBoxes',look:true,id:g.hook.choiceLookId,status:texts.length?'found':'miss',sw:800,sh:600,items:texts.map((text,i)=>({text,sure:.99,x0:300,y0:100+i*100,x1:500,y1:130+i*100}))});
 const load=()=>{g.say(1,BODY);Page.shown?.(g.hook);g.hook.scriptState(true,false);};
 return {...g,looks,see,load,shown:()=>g.hook.state.hookChoices?.items.map(i=>[i.text,i.y0])||null};
}

test('读档直接落在选项画面：画面上读到的字和剧本的一组选项对得上，就按剧本的原话给注音和译文；剧本往下走就收走',async t=>{
 const g=loaded(t);g.load();await wait(450);
 assert.deepEqual(g.looks,[{bottom:1,emptied:true}]);
 g.see([]);assert.equal(g.shown(),null);
 g.see(['海へ行く!',OPTIONS[1]]);assert.deepEqual(g.shown(),[[OPTIONS[0],100],[OPTIONS[1],200]]);
 assert.equal(g.hook.state.hookChoices.drawn,true);
 g.hook.scriptState(false,true);assert.equal(g.shown(),null);assert.equal(g.looks.at(-1).bottom,0,'画面也不再看了');
});

test('标题、存档页和剧本里没有的字：剧本停着也不当成选项',async t=>{
 const g=loaded(t);g.load();await wait(450);
 g.see(['はじめから','つづきから']);assert.equal(g.shown(),null);
 g.see(['第一章','第二章']);assert.equal(g.shown(),null);
});

test('台词还在页面上、已适配的游戏：剧本停住不去看画面',async t=>{
 const line=loaded(t);line.say(1,BODY);line.hook.scriptState(true,false);await wait(450);assert.deepEqual(line.looks,[]);
 const fixed=loaded(t,{profile:seeded()});fixed.load();await wait(450);assert.deepEqual(fixed.looks,[]);
});
