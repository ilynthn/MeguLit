'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../web/reader/underline-style.js'),'utf8').replace(/^export /gm,'')+
 fs.readFileSync(path.join(__dirname,'../web/reader/word-status.js'),'utf8').replace(/^import .+;\r?\n/gm,'');

test('redrawing part of an unchanged sentence restores its word underlines',async()=>{
 const character=textContent=>({textContent,dataset:{},style:{removeProperty(){}}});
 const chars=[character('読'),character('む')],host={isConnected:true,querySelectorAll:()=>chars};
 let notify,timer,calls=0;const events={};
 const prefs={word_highlight_enabled:true,underline_mined_words:true,status_underline_width:3,word_level_colors:{2:'#8844AA'}};
 const window={__megulitNativePreferences:prefs,
  __megulitChinese:{localTokenize:async()=>[{surface:'読む',start:0,end:2}]},
  __megulitInvoke:async cmd=>{if(cmd==='get_settings')return {...prefs,status_underline_width:0};calls++;return [{spelling:'読む',status:2}];}};
 vm.runInNewContext(source,{window,document:{querySelectorAll:()=>[host],documentElement:{}},
  MutationObserver:class{constructor(fn){notify=fn;}observe(){}},addEventListener(name,fn){events[name]=fn;},setTimeout(fn){timer=fn;}});
 const flush=async()=>{timer();await new Promise(resolve=>setImmediate(resolve));};
 await flush();
 assert.equal(chars[1].dataset.wordStatus,'2');
 notify();await flush();assert.equal(calls,1);
 chars[1]=character('む');notify();await flush();
 assert.equal(chars[1].dataset.wordStatus,'2');
 assert.equal(chars[1].style.textDecoration,'underline');
 assert.equal(chars[1].style.textDecorationColor,'#8844AA');
 assert.equal(chars[1].style.textDecorationThickness,'3px');
 events['megulit-word-status-changed']();await new Promise(resolve=>setImmediate(resolve));await flush();
 assert.equal(chars[1].dataset.wordStatus,'2');
 assert.equal(chars[1].style.textDecorationThickness,'0px');
 assert.equal(chars[1].style.textDecoration,'none');
});

test('a width under one device pixel fades the line instead of drawing it as thick as 1',async()=>{
 const char={textContent:'読',dataset:{},style:{removeProperty(){}}},host={isConnected:true,querySelectorAll:()=>[char]};let timer;
 const prefs={word_highlight_enabled:true,underline_mined_words:true,status_underline_width:0.3,word_level_colors:{2:'#8844AA'}};
 const window={__megulitNativePreferences:prefs,devicePixelRatio:1,__megulitChinese:{localTokenize:async()=>[{surface:'読',start:0,end:1}]},__megulitInvoke:async()=>[{spelling:'読',status:2}]};
 vm.runInNewContext(source,{window,document:{querySelectorAll:()=>[host],documentElement:{}},MutationObserver:class{observe(){}},addEventListener(){},setTimeout(fn){timer=fn;}});
 timer();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(char.style.textDecoration,'underline');
 assert.equal(char.style.textDecorationThickness,'1px');
 assert.equal(char.style.textDecorationColor,'color-mix(in srgb, #8844AA 30%, transparent)');
});

/* ほたるゆき（萤雪）: the sentence of before (its characters made anew) and the one being typed were split again at every character, and the readings waited behind them */
test('a sentence being typed is split once, when it is there; one that stands is not split again; with the underlines off none is',async()=>{
 for(const on of [true,false]){
  const make=text=>[...text].map(textContent=>({textContent,dataset:{},style:{removeProperty(){}}}));
  let old=make('前の文。'),now=make('');const asked=[],timers=[];let notify;
  const window={__megulitNativePreferences:{word_highlight_enabled:on,underline_mined_words:on,status_underline_width:1,word_level_colors:{}},
   __megulitChinese:{localTokenize:async text=>{asked.push(text);return [{surface:text,start:0,end:text.length}];}},__megulitInvoke:async()=>[{spelling:'彼女は歩いた。',status:1}]};
  const hosts=[{isConnected:true,querySelectorAll:()=>old},{isConnected:true,querySelectorAll:()=>now}];
  vm.runInNewContext(source,{window,document:{querySelectorAll:()=>hosts,documentElement:{}},MutationObserver:class{constructor(fn){notify=fn;}observe(){}},addEventListener(){},setTimeout(fn){timers.push(fn);}});
  const flush=async()=>{for(const fn of timers.splice(0))fn();await new Promise(r=>setImmediate(r));};
  await flush();
  for(let n=1;n<=7;n++){now=make('彼女は歩いた。'.slice(0,n));old=make('前の文。');notify();await flush();}
  await flush();await flush();
  if(!on){assert.deepEqual(asked,[]);continue;}
  assert.deepEqual(asked.filter(t=>t==='前の文。').length,1);
  assert.ok(asked.length<=3,asked.join(' / '));assert.equal(asked.at(-1),'彼女は歩いた。');
  assert.equal(now[0].dataset.wordStatus,'1','and it has its underline');
 }
});
