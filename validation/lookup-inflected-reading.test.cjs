// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A word clicked in an inflected form (回転を止めた): the entries spelled alike are ordered by how the word is read, and an inflected token's
   reading (とめ) is no entry's reading, so the most frequent entry headed the card: 止める やめる under the furigana と, 遅い for 鈍く,
   潜る くぐる for 潜った もぐった. JMdict rows are jmdict.json entries trimmed to the fields used; tokens are SudachiDict Full 20261015 output. */
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os');
const {LocalLearning}=require('../core/learning-native.cjs');
const {createReadingResolver}=require('../core/reading.cjs');
const V5=r=>["Godan verb with '"+r+"' ending"],V1=['Ichidan verb'],ADJ=['adjective (keiyoushi)'],row=(id,spellings,readings,pos,freq_rank)=>({id,spellings,readings,pos,freq_rank,kana_only:false,ke_inf:spellings.map(()=>[]),re_inf:readings.map(()=>[]),re_restr:readings.map(()=>[]),re_nokanji:readings.map(()=>false),priority:[],definitions:['-']});
const JM=[
 row(1,['止める','已める'],['やめる'],V1,100),row(2,['止める','停める'],['とめる'],V1,300),
 row(3,['遅い','鈍い'],['おそい'],ADJ,200),row(4,['鈍い'],['にぶい'],ADJ,4000),row(5,['鈍い'],['のろい'],ADJ,9000),
 row(6,['潜る'],['くぐる'],V5('ru'),500),row(7,['潜る'],['もぐる'],V5('ru'),900),
 row(8,['弾ける'],['はじける'],V1,900),row(9,['弾く'],['ひく'],V5('ku'),400),row(10,['弾く'],['はじく'],V5('ku'),300),
 row(11,['来る'],['きたる'],V5('ru'),30),row(12,['来る'],['くる'],['Kuru verb - special class'],10),
 row(15,['惚ける','呆ける'],['ぼける'],V1,900),row(16,['惚ける'],['とぼける'],V1,100),row(17,['僕'],['ぼく'],['pronoun'],20),row(18,['僕'],['しもべ'],['noun'],5000),
 row(13,['捲る'],['まくる'],V5('ru'),100),row(14,['捲る'],['めくる'],V5('ru'),900),
];
const VERB='動詞,一般,*,*,',TA=['た','タ','助動詞,*,*,*,助動詞-タ,終止形-一般','た'];
const LINES={
 '止めた':[['止め','トメ',VERB+'下一段-マ行,連用形-一般','止める'],TA],
 '止めろ':[['止めろ','ヤメロ',VERB+'下一段-マ行,命令形','止める']],
 '止める':[['止める','トメル',VERB+'下一段-マ行,終止形-一般','止める']],
 '鈍く':[['鈍く','ニブク','形容詞,一般,*,*,形容詞,連用形-一般','鈍い']],
 '潜った':[['潜っ','モグッ',VERB+'五段-ラ行,連用形-促音便','潜る'],TA],
 '弾いた':[['弾い','ヒイ',VERB+'五段-カ行,連用形-イ音便','弾く'],TA],
 '来た':[['来','キ','動詞,非自立可能,*,*,カ行変格,連用形-一般','来る'],TA],
 'ボケた':[['ボケ','ボケ',VERB+'下一段-カ行,連用形-一般','ボケる','惚ける'],TA],
 'ｼﾓﾍﾞ':[['ｼﾓﾍﾞ','シモベ','名詞,普通名詞,一般,*,*,*','シモベ','僕']],
 'めくった':[['めくっ','メクッ',VERB+'五段-ラ行,連用形-促音便','めくる','捲る'],TA],
};
function learning(){
 const L=new LocalLearning(path.join(os.tmpdir(),'megulit-lookup-inflected'));L.ready=async()=>{};
 L.raw=async text=>{let at=0;return (LINES[text]||[]).map(([surface,reading,pos,base,normalized=base])=>{const grammar=pos.split(','),t={surface,reading,grammar,pos:grammar[0],base_form:base,normalized,start:at,end:at+[...surface].length,pitch:[]};at=t.end;return t;});};
 L.readings=createReadingResolver(path.join(os.tmpdir(),'no-jmdict.json'));L.furigana=null;
 L.load=function(){if(this.index)return;const index=new Map(),byId=new Map();for(const e of JM){byId.set(e.id,e);for(const k of [...e.spellings,...e.readings])index.set(k,[...(index.get(k)||[]),e.id]);}Object.assign(this,{index,byId,english:new Map()});};
 return L;
}
const card=async text=>(await learning().request('lookup_at_position',{text,position:0},'zh')).entries.map(e=>e.id);
test('the entry read as the word is read heads the card for an inflected word',async()=>{
 assert.deepEqual(await card('止めた'),[2,1],'とめた is 止める とめる');
 assert.deepEqual(await card('止めろ'),[1,2],'やめろ is 止める やめる');
 assert.deepEqual(await card('鈍く'),[4,3,5]);
 assert.deepEqual(await card('潜った'),[7,6]);
 assert.deepEqual(await card('弾いた'),[9,10],'a stem that ends in a sound change (ひい)');
 assert.deepEqual(await card('ボケた'),[15,16],'katakana');
 assert.deepEqual((await card('めくった'))[0],14,'a word in kana: 捲る めくる, not まくる');
});
test('the dictionary form and an irregular verb are ordered as before',async()=>{
 assert.deepEqual(await card('止める'),[2,1]);
 assert.equal((await card('ｼﾓﾍﾞ'))[0],18,'half-width katakana');
 assert.deepEqual(await card('来た'),[12,11],'き + 来る matches no entry, the frequent one leads');
});
