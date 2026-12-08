// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* #658, docs/assumptions-audit.md「单词状态着色」3: the word list keeps one row per spelling and reading, so 辛い can be saved as
   つらい (level 1) and as からい (level 5). The reader looked the rows up by spelling and painted with the last one, so the underline
   colour followed the database's return order, not the word on screen. It must follow the tokenizer's reading of the token, and
   when the reading does not tell the rows apart, the least known row, whatever the order. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../web/reader/underline-style.js'),'utf8').replace(/^export /gm,'')+
 fs.readFileSync(path.join(__dirname,'../web/reader/word-status.js'),'utf8').replace(/^import .+;\r?\n/gm,'');

const COLORS={1:'#aa0000',2:'#00aa00',3:'#0000aa',4:'#aaaa00',5:'#00aaaa'};
const PREFS={word_highlight_enabled:true,underline_mined_words:true,status_underline_width:2,word_level_colors:COLORS};
async function paint(text,tokens,rows){
 const chars=[...text].map(textContent=>({textContent,dataset:{},style:{removeProperty(){}}}));
 const host={isConnected:true,querySelectorAll:()=>chars};let timer=null;
 const window={__megulitNativePreferences:PREFS,devicePixelRatio:1,__megulitChinese:{localTokenize:async()=>tokens},__megulitInvoke:async cmd=>cmd==='word_states'?rows:PREFS};
 vm.runInNewContext(source,{window,document:{querySelectorAll:()=>[host],documentElement:{}},MutationObserver:class{observe(){}},addEventListener(){},setTimeout(fn){timer=fn;}});
 timer();for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r));
 return chars.map(c=>c.dataset.wordStatus===undefined?null:{status:c.dataset.wordStatus,color:c.style.textDecorationColor});}
const TSURAI={spelling:'辛い',reading:'つらい',status:1},KARAI={spelling:'辛い',reading:'からい',status:5};
const both=async(text,tokens)=>[await paint(text,tokens,[TSURAI,KARAI]),await paint(text,tokens,[KARAI,TSURAI])];

test('#658: two saved words with one spelling (辛い つらい / からい) paint the same whatever order the database returns them in', async () => {
 const [a,b]=await both('辛い',[{surface:'辛い',base_form:'辛い',start:0,end:2}]);
 assert.deepEqual(a,b);
});

test('the token\'s reading picks its own saved word: つらい paints level 1, からい level 5, in either order', async () => {
 for(const [reading,status] of [['つらい','1'],['ツライ','1'],['からい','5'],['カライ','5']]){
  const [a,b]=await both('辛い',[{surface:'辛い',base_form:'辛い',reading,start:0,end:2}]);
  assert.deepEqual(a,b,reading);assert.deepEqual(a[0],{status,color:COLORS[status]},reading);assert.deepEqual(a[1],{status,color:COLORS[status]},reading);}
});

test('an inflected form is matched on the reading of its stem (辛かった からかった → からい)', async () => {
 const tokens=[{surface:'辛かった',base_form:'辛い',reading:'カラカッタ',start:0,end:4}];
 const [a,b]=await both('辛かった',tokens);
 assert.deepEqual(a,b);assert.ok(a.every(c=>c&&c.status==='5'),JSON.stringify(a));
});

test('without a reading that tells them apart, the least known saved word is painted', async () => {
 for(const reading of [undefined,'','しんい']){
  const [a,b]=await both('辛い',[{surface:'辛い',base_form:'辛い',reading,start:0,end:2}]);
  assert.deepEqual(a,b,String(reading));assert.equal(a[0].status,'1',String(reading));}
});

test('a spelling saved once keeps its level whatever reading the token has (unchanged)', async () => {
 const out=await paint('辛い',[{surface:'辛い',base_form:'辛い',reading:'からい',start:0,end:2}],[TSURAI]);
 assert.deepEqual(out[0],{status:'1',color:COLORS[1]});
});
