// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 今日 is きょう in 今日一日 and 今日最後の, where SudachiDict reads こんにち, and 今日は and 今晩は are the greeting only where nothing else is said
   (core/context-reading.cjs), and a click on 今日 finds the greeting only there (core/learning-native.cjs). The lines are SudachiDict Full 20261015 output: surface/reading/part of speech/dictionary form; the reading is
   given for 今日 and 今晩 only. */
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os');
const {LocalLearning}=require('../core/learning-native.cjs');
const {contextReadings}=require('../core/context-reading.cjs');
const kana=s=>s.replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96));
function line(spec){let at=0;return spec.split(' ').map(piece=>{const [surface,reading,pos,base]=piece.split('/'),start=at;at+=[...surface].length;
 const grammar=[...pos.split('-'),'*','*'].slice(0,3);
 return {surface,reading:reading||'カナ',base_form:base||surface,normalized:base||surface,grammar,pos:grammar[0],start,end:at,pitch:[9],lexeme:'old'};});}
/* the reading of 今日 or 今晩, and of は where the greeting came apart */
function said(spec){const before=line(spec),tokens=contextReadings(before),i=tokens.findIndex(t=>/^今[日晩]/.test(t.surface));
 return tokens.length>before.length?kana(tokens[i].reading)+' '+kana(tokens[i+1].reading):kana(tokens[i].reading);}
const LINES=[
 ['きょう','「//補助記号-括弧開 今日/コンニチ/名詞-普通名詞-副詞可能 一日//名詞-数詞 付き合え//動詞-一般-五段-ワア行/付き合う 」//補助記号-括弧閉'],
 ['きょう','ホント//名詞-普通名詞-一般 あれ//代名詞 は//助詞-係助詞 今日/コンニチ/名詞-普通名詞-副詞可能 一//名詞-数詞 の//助詞-格助詞 惜敗//名詞-普通名詞-サ変可能 でし//助動詞-助動詞-デス-連用形-一般/です た//助動詞-助動詞-タ-終止形-一般 ！//補助記号-句点/!'],
 ['きょう','チャイム//名詞-普通名詞-一般 が//助詞-格助詞 鳴り//動詞-一般-五段-ラ行/鳴る 、//補助記号-読点 今日/コンニチ/名詞-普通名詞-副詞可能 最後の授業//名詞-固有名詞-一般 が//助詞-格助詞 終わる//動詞-非自立可能-五段-ラ行 。//補助記号-句点'],
 ['きょう','もし//副詞 か//助詞-副助詞 し//動詞-非自立可能-サ行変格/する て//助詞-接続助詞 マリ//名詞-固有名詞-地名 は//助詞-係助詞 今日/コンニチ/名詞-普通名詞-副詞可能 二回//名詞-数詞 目//接尾辞-名詞的-一般 の//助詞-格助詞 掃除//名詞-普通名詞-サ変可能 を//助詞-格助詞 し//動詞-非自立可能-サ行変格/する た//助動詞-助動詞-タ-連体形-一般 の//助詞-終助詞 ？//補助記号-句点/?'],
 ['きょう','終わっ//動詞-非自立可能-五段-ラ行/終わる た//助動詞-助動詞-タ-連体形-一般 直後//名詞-普通名詞-副詞可能 、//補助記号-読点 今日/コンニチ/名詞-普通名詞-副詞可能 何度//名詞-普通名詞-一般 目//接尾辞-名詞的-一般 か//助詞-副助詞 の//助詞-格助詞 心配//名詞-普通名詞-サ変形状詞可能 を//助詞-格助詞 する//動詞-非自立可能-サ行変格 。//補助記号-句点'],
 ['きょう','どう//副詞 し//動詞-非自立可能-サ行変格/する て//助詞-接続助詞 も//助詞-係助詞 今日/コンニチ/名詞-普通名詞-副詞可能 学園祭//名詞-普通名詞-一般 に//助詞-格助詞 行き//動詞-非自立可能-五段-カ行/行く たい//助動詞-助動詞-タイ-終止形-一般 。//補助記号-句点'],
 ['きょう','「//補助記号-括弧開 ー//補助記号-一般 まいっ//動詞-非自立可能-五段-ラ行/まいる た//助動詞-助動詞-タ-終止形-一般 よ//助詞-終助詞 もー//助詞-係助詞 今日/コンニチ/名詞-普通名詞-副詞可能 部活//名詞-普通名詞-一般 じゃん//助詞-終助詞 ねー//助詞-終助詞 」//補助記号-括弧閉'],
 ['きょう','「//補助記号-括弧開 で//助詞-格助詞 も//助詞-係助詞 、//補助記号-読点 今日/コンニチ/名詞-普通名詞-副詞可能 終業式//名詞-普通名詞-一般 だ//助動詞-助動詞-ダ-終止形-一般 し//助詞-接続助詞 」//補助記号-括弧閉'],
 ['きょう','「//補助記号-括弧開 例えば//副詞 ―//補助記号-一般 ―//補助記号-一般 今日/コンニチ/名詞-普通名詞-副詞可能 みたい//形状詞-助動詞語幹 に//助動詞-助動詞-ダ-連用形-ニ/だ 喜ばしい//形容詞-一般-形容詞 時//名詞-普通名詞-副詞可能 」//補助記号-括弧閉'],
 ['きょう','…//補助記号-一般 …//補助記号-一般 今日/コンニチ/名詞-普通名詞-副詞可能 1日//名詞-数詞 くらい//助詞-副助詞 考え//動詞-一般-下一段-ア行/考える て//助詞-接続助詞 いい//形容詞-非自立可能-形容詞 か//助詞-終助詞 な//助詞-終助詞 ？//補助記号-句点/?'],
 ['こんにち','これ//代名詞 は//助詞-係助詞 今日/コンニチ/名詞-普通名詞-副詞可能 一般//名詞-普通名詞-一般 に//助詞-格助詞 用い//動詞-一般-上一段-ア行/用いる られ//助動詞-助動詞-レル-連用形-一般/られる て//助詞-接続助詞 いる//動詞-非自立可能-上一段-ア行 。//補助記号-句点'],
 ['こんにち','しかし//接続詞 、//補助記号-読点 今日/コンニチ/名詞-普通名詞-副詞可能 学校教育//名詞-普通名詞-一般 の//助詞-格助詞 問題//名詞-普通名詞-一般 は//助詞-係助詞 大きい//形容詞-一般-形容詞 。//補助記号-句点'],
 ['こんにち','ま//感動詞-フィラー で//接続詞 路頭//名詞-普通名詞-一般 に//助詞-格助詞 迷わし//動詞-一般-五段-サ行/迷わす ちゃ//助詞-接続助詞 ア//名詞-普通名詞-一般 、//補助記号-読点 今日/コンニチ/名詞-普通名詞-副詞可能 冥利//名詞-普通名詞-一般 が//助詞-格助詞 わりい//形容詞-一般-形容詞 じゃ//助動詞-助動詞-ダ-連用形-融合/だ ない//形容詞-非自立可能-形容詞 か//助詞-終助詞 。//補助記号-句点'],
 ['こんにち','オランダ//名詞-固有名詞-地名 イチゴ//名詞-普通名詞-一般 は//助詞-係助詞 今日/コンニチ/名詞-普通名詞-副詞可能 市場//名詞-普通名詞-一般 で//助詞-格助詞 は//助詞-係助詞 、//補助記号-読点 単に//副詞 イチゴ//名詞-普通名詞-一般 と//助詞-格助詞 呼ぶ//動詞-一般-五段-バ行 。//補助記号-句点'],
 ['きょう は','…//補助記号-一般 …//補助記号-一般 今日は/コンニチハ/感動詞-一般 天ぷら//名詞-普通名詞-一般 。//補助記号-句点'],
 ['きょう は','「//補助記号-括弧開 今日は/コンニチハ/感動詞-一般 …//補助記号-一般 …//補助記号-一般 すみ//動詞-一般-五段-マ行/すむ ませ//助動詞-助動詞-マス-未然形-一般/ます ん//助動詞-助動詞-ヌ-終止形-撥音便/ぬ 」//補助記号-括弧閉'],
 ['きょう は','で//助詞-格助詞 は//助詞-係助詞 作り//動詞-一般-五段-ラ行/作る ます//助動詞-助動詞-マス-終止形-一般 ね//助詞-終助詞 。//補助記号-句点 今日は/コンニチハ/感動詞-一般 カレー//名詞-普通名詞-一般 に//助詞-格助詞 し//動詞-非自立可能-サ行変格/する ます//助動詞-助動詞-マス-終止形-一般 。//補助記号-句点'],
 ['きょう は','「//補助記号-括弧開 …//補助記号-句点/. //補助記号-句点/. //補助記号-句点/. 今日は/コンニチハ/感動詞-一般 って//助詞-副助詞 、//補助記号-読点 何//代名詞 ？//補助記号-句点/? 」//補助記号-括弧閉'],
 ['きょう は','「//補助記号-括弧開 今日は/こんにちは/名詞-普通名詞-副詞可能 ？//補助記号-句点/? 」//補助記号-括弧閉'],
 ['こんにちは','「//補助記号-括弧開 今日は/コンニチハ/感動詞-一般 」//補助記号-括弧閉'],
 ['こんにちは','今日は/こんにちは/名詞-普通名詞-副詞可能 ！//補助記号-句点/!'],
 ['こんにちは','「//補助記号-括弧開 今日は/こんにちは/名詞-普通名詞-副詞可能 。//補助記号-句点 いい//形容詞-非自立可能-形容詞 天気//名詞-普通名詞-一般 です//助動詞-助動詞-デス-終止形-一般 ね//助詞-終助詞 」//補助記号-括弧閉'],
 ['こんにちは','今日は/こんにちは/名詞-普通名詞-副詞可能'],
 ['こんにちは','「//補助記号-括弧開 あら//感動詞-一般 ！//補助記号-句点/! 今日は/コンニチハ/感動詞-一般 ☆//補助記号-一般 」//補助記号-括弧閉'],
 ['こんにちは','“//補助記号-括弧開 今日は/コンニチハ/感動詞-一般 ”//補助記号-括弧閉'],
 ['こんばん は','「//補助記号-括弧開 今晩は/コンバンハ/感動詞-一般 …//補助記号-一般 …//補助記号-一般 シーフード//名詞-普通名詞-一般 よ//助詞-終助詞 」//補助記号-括弧閉'],
 ['こんばん は','「//補助記号-括弧開 すみ//動詞-一般-五段-マ行/すむ ませ//助動詞-助動詞-マス-未然形-一般/ます ん//助動詞-助動詞-ヌ-終止形-撥音便/ぬ 。//補助記号-句点 今晩は/コンバンハ/感動詞-一般 約束//名詞-普通名詞-サ変可能 が//助詞-格助詞 ある//動詞-非自立可能-五段-ラ行 から//助詞-接続助詞 」//補助記号-括弧閉'],
 ['こんばんは','「//補助記号-括弧開 今晩は/コンバンハ/感動詞-一般 」//補助記号-括弧閉'],
];
for(const reading of ['きょう','こんにち','きょう は','こんにちは','こんばん は','こんばんは'])test('今日, 今晩 as '+reading,()=>{
 const lines=LINES.filter(l=>l[0]===reading);assert.ok(lines.length);
 assert.deepEqual(lines.map(l=>said(l[1])),lines.map(()=>reading));
});
test('今日 before what one does that day is きょう',()=>{
 const WORDS=['学校','学園','授業','日直','当番','台本','仕事','試験','試合','三人','入学式','文化祭'];
 assert.deepEqual(WORDS.map(w=>said('今日/コンニチ/名詞-普通名詞-副詞可能 '+w+'//名詞-普通名詞-一般')),WORDS.map(()=>'きょう'));
});
test('今日 takes the accent of きょう',()=>assert.deepEqual(contextReadings(line('今日/コンニチ/名詞-普通名詞-副詞可能 一日//名詞-普通名詞-副詞可能'))[0].pitch,[1]));
test('今日 and は keep their places in the line and are the words of their own',()=>{
 const before=line('…//補助記号-一般 今日は/コンニチハ/感動詞-一般 天ぷら//名詞-普通名詞-一般');
 Object.assign(before[1],{readingSource:'dictionary',reading_source:'JMdict',reading_ambiguous:true,subtokens:[{}]});
 const tokens=contextReadings(before);
 assert.ok(tokens.slice(1,3).every(t=>!('subtokens' in t)&&!('reading_source' in t)&&t.reading_ambiguous===false));
 const pick=({surface,base_form,normalized,reading,readingSource,grammar,pos,start,end,pitch,lexeme})=>({surface,base_form,normalized,reading,readingSource,grammar,pos,start,end,pitch,lexeme});
 assert.deepEqual(tokens.slice(1,3).map(pick),[
  {surface:'今日',base_form:'今日',normalized:'今日',reading:'きょう',readingSource:'context',grammar:['名詞','普通名詞','副詞可能'],pos:'名詞',start:1,end:3,pitch:[1],lexeme:null},
  {surface:'は',base_form:'は',normalized:'は',reading:'は',readingSource:undefined,grammar:['助詞','係助詞','*'],pos:'助詞',start:3,end:4,pitch:[],lexeme:null}]);
 assert.deepEqual([tokens.length,tokens[3].surface,tokens[3].start],[4,'天ぷら',4]);
});
test('今日は read by the game itself stays as it is',()=>{
 const tokens=line('今日は/コンニチハ/感動詞-一般 天ぷら//名詞-普通名詞-一般');tokens[0].readingSource='game';
 assert.equal(contextReadings(tokens)[0].reading,'コンニチハ');
});
const ENTRIES=[
 {id:1,spellings:['今日'],readings:['きょう'],definitions:['今天'],pos:['noun (common) (futsuumeishi)']},
 {id:2,spellings:['今日は'],readings:['こんにちは'],definitions:['你好'],pos:['interjection (kandoushi)']},
 {id:3,spellings:['今晩'],readings:['こんばん'],definitions:['今晚'],pos:['noun (common) (futsuumeishi)']},
 {id:4,spellings:['今晩は'],readings:['こんばんは'],definitions:['晚上好'],pos:['interjection (kandoushi)']},
 {id:5,spellings:['今では'],readings:['いまでは'],definitions:['现在'],pos:['expressions (phrases, clauses, etc.)']},
 {id:6,spellings:['今'],readings:['いま'],definitions:['现在'],pos:['noun (common) (futsuumeishi)']}];
/* the word a click on the first character finds, from the tokenizer's own words */
async function clicked(spec){
 const L=new LocalLearning(path.join(os.tmpdir(),'megulit-today')),tokens=contextReadings(line(spec));
 L.tokenize=async()=>tokens;
 L.load=function(){if(this.index)return;this.index=new Map();this.byId=new Map();this.english=new Map();
  for(const e of ENTRIES){this.byId.set(e.id,e);for(const k of [...e.spellings,...e.readings])this.index.set(k,[e.id]);}};
 const found=await L.request('lookup_at_position',{text:tokens.map(t=>t.surface).join(''),position:0});
 return found.surface+' '+found.entries.map(e=>e.id).join();
}
test('a click on 今日 finds today where more is said, the greeting where it is all that is said',async()=>{
 const TODAY='今日/キョウ/名詞-普通名詞-副詞可能 は/ハ/助詞-係助詞',TONIGHT='今晩/コンバン/名詞-普通名詞-副詞可能 は/ハ/助詞-係助詞';
 assert.equal(await clicked(TODAY+' 僕//代名詞 だ//助動詞'),'今日 1');
 assert.equal(await clicked(TODAY+' 、//補助記号-読点 雨//名詞-普通名詞-一般'),'今日 1');
 assert.equal(await clicked('今日は/コンニチハ/感動詞-一般 天ぷら//名詞-普通名詞-一般'),'今日 1');
 assert.equal(await clicked(TONIGHT+' 冷える//動詞-一般'),'今晩 3');
 assert.equal(await clicked(TODAY+' ！//補助記号-句点'),'今日は 2');
 assert.equal(await clicked(TODAY),'今日は 2');
 assert.equal(await clicked('今日は/コンニチハ/感動詞-一般 」//補助記号-括弧閉'),'今日は 2');
 assert.equal(await clicked('今/イマ/名詞-普通名詞-副詞可能 で/デ/助詞-格助詞 は/ハ/助詞-係助詞 有名//形状詞-一般'),'今では 5');
});
