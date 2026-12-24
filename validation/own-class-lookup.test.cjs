// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A kana word heads its card with the entry of its own part of speech: そう in そう思う is the adverb, not the そう of 嬉しそう, and おいた is
   置く, not 奥 (core/learning-native.cjs, entries). そうだ after 降り is that そう too, not そうだ, yes; after 行く it is hearsay, which JMdict lists under そうだ. The words are SudachiDict Full 20261015 output
   (surface/part of speech/dictionary form/normalized form), the entries those of JMdict. */
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os');
const {LocalLearning}=require('../core/learning-native.cjs');
const ENTRIES=[
 {id:1003000,spellings:[],readings:['からから','カラカラ','カラッカラ'],pos:['adjectival nouns or quasi-adjectives (keiyodoshi)','adverb (fukushi)',"adverb taking the 'to' particle","nouns which may take the genitive case particle 'no'"],freq_rank:17657},
 {id:1006610,spellings:[],readings:['そう','そっ','そー','そ〜','そお','そーお','そーう','そおお','そぅ'],pos:['adjectival nouns or quasi-adjectives (keiyodoshi)','auxiliary'],freq_rank:27},
 {id:1006650,spellings:[],readings:['そうだ','そだ'],pos:['expressions (phrases, clauses, etc.)','interjection (kandoushi)'],freq_rank:8286},
 {id:1007870,spellings:['点々','点点'],readings:['ちょぼちょぼ','チョボチョボ'],pos:['adjectival nouns or quasi-adjectives (keiyodoshi)','adverb (fukushi)',"adverb taking the 'to' particle",'noun (common) (futsuumeishi)'],freq_rank:184445},
 {id:1158880,spellings:['違う'],readings:['ちがう'],pos:["Godan verb with 'u' ending",'expressions (phrases, clauses, etc.)','intransitive verb'],freq_rank:120},
 {id:1179320,spellings:['奥','奧'],readings:['おく'],pos:['noun (common) (futsuumeishi)'],freq_rank:249},
 {id:1219510,spellings:['嬉しい','欣しい'],readings:['うれしい'],pos:['adjective (keiyoushi)'],freq_rank:275},
 {id:1220210,spellings:['机','案'],readings:['つくえ','つき'],pos:['noun (common) (futsuumeishi)'],freq_rank:1282},
 {id:1265320,spellings:['古訓'],readings:['こくん'],pos:['noun (common) (futsuumeishi)'],freq_rank:7295},
 {id:1293700,spellings:['最も','尤も'],readings:['もっとも','もとも'],pos:['adverb (fukushi)'],freq_rank:2601},
 {id:1375610,spellings:['成る','為る'],readings:['なる'],pos:["Godan verb with 'ru' ending",'auxiliary verb','intransitive verb'],freq_rank:20},
 {id:1400120,spellings:['操舵'],readings:['そうだ'],pos:['intransitive verb','noun (common) (futsuumeishi)','noun or participle which takes the aux. verb suru'],freq_rank:59587},
 {id:1401940,spellings:['草花'],readings:['くさばな','そうか'],pos:['noun (common) (futsuumeishi)'],freq_rank:22339},
 {id:1404975,spellings:['早い','速い','疾い','捷い','迅い'],readings:['はやい','はえー','はっやい','はっやーい','はやーい'],pos:['adjective (keiyoushi)'],freq_rank:573},
 {id:1421850,spellings:['置く'],readings:['おく'],pos:["Godan verb with 'ku' ending",'auxiliary verb','transitive verb'],freq_rank:349},
 {id:1430610,spellings:['直ぐ'],readings:['すぐ'],pos:['adjectival nouns or quasi-adjectives (keiyodoshi)','adverb (fukushi)','noun (common) (futsuumeishi)'],freq_rank:430},
 {id:1430620,spellings:['直ぐに'],readings:['すぐに'],pos:['adverb (fukushi)'],freq_rank:231},
 {id:1529520,spellings:['無い'],readings:['ない'],pos:['adjective (keiyoushi)','auxiliary adjective'],freq_rank:37},
 {id:1535810,spellings:['尤も'],readings:['もっとも'],pos:['adjectival nouns or quasi-adjectives (keiyodoshi)','conjunction','noun (common) (futsuumeishi)'],freq_rank:3224},
 {id:1587610,spellings:['嫌','厭'],readings:['いや','や','イヤ'],pos:['adjectival nouns or quasi-adjectives (keiyodoshi)','interjection (kandoushi)'],freq_rank:94},
 {id:1598460,spellings:['点々','点点'],readings:['てんてん'],pos:['adverb (fukushi)',"adverb taking the 'to' particle",'noun (common) (futsuumeishi)'],freq_rank:18826},
 {id:1605840,spellings:['様'],readings:['よう'],pos:['noun (common) (futsuumeishi)','noun, used as a suffix'],freq_rank:152},
 {id:1616370,spellings:['嬉しそう'],readings:['うれしそう'],pos:['adjectival nouns or quasi-adjectives (keiyodoshi)'],freq_rank:1054},
 {id:1628500,spellings:[],readings:['です'],pos:['auxiliary verb','copula'],freq_rank:18},
 {id:1647520,spellings:['措く','擱く'],readings:['おく'],pos:["Godan verb with 'ku' ending",'transitive verb'],freq_rank:88614},
 {id:1671840,spellings:['無才'],readings:['むさい'],pos:['noun (common) (futsuumeishi)',"nouns which may take the genitive case particle 'no'"],freq_rank:120467},
 {id:1746400,spellings:['国利'],readings:['こくり'],pos:['noun (common) (futsuumeishi)'],freq_rank:204778},
 {id:1896380,spellings:['出'],readings:['で'],pos:['noun (common) (futsuumeishi)','noun, used as a suffix'],freq_rank:8},
 {id:2008080,spellings:[],readings:['こっくり','コックリ','こくり','コクリ'],pos:['adverb (fukushi)',"adverb taking the 'to' particle",'noun or participle which takes the aux. verb suru','noun or verb acting prenominally'],freq_rank:0},
 {id:2008670,spellings:[],readings:['そうですね'],pos:['expressions (phrases, clauses, etc.)'],freq_rank:971},
 {id:2028970,spellings:[],readings:['か'],pos:['adverb (fukushi)','particle','prefix','suffix'],freq_rank:12},
 {id:2028980,spellings:[],readings:['で'],pos:['conjunction','particle'],freq_rank:8},
 {id:2028990,spellings:[],readings:['に'],pos:['particle'],freq_rank:3},
 {id:2029080,spellings:[],readings:['ね','ねー','ねえ','ねぇ'],pos:['interjection (kandoushi)','particle'],freq_rank:17},
 {id:2089020,spellings:[],readings:['だ'],pos:['auxiliary verb','copula'],freq_rank:9},
 {id:2093030,spellings:[],readings:['そうか'],pos:['expressions (phrases, clauses, etc.)'],freq_rank:19422},
 {id:2109290,spellings:['違う'],readings:['たがう'],pos:["Godan verb with 'u' ending",'intransitive verb'],freq_rank:166035},
 {id:2122040,spellings:[],readings:['こくん','コクン'],pos:["adverb taking the 'to' particle"],freq_rank:7295},
 {id:2137720,spellings:['然う'],readings:['そう'],pos:['adverb (fukushi)','interjection (kandoushi)'],freq_rank:27},
 {id:2141080,spellings:[],readings:['そうにない'],pos:['adjective (keiyoushi)','expressions (phrases, clauses, etc.)'],freq_rank:11663},
 {id:2409190,spellings:['様だ'],readings:['ようだ'],pos:['auxiliary verb','copula'],freq_rank:76656},
 {id:2439650,spellings:[],readings:['カラカラ'],pos:['noun (common) (futsuumeishi)'],freq_rank:9663},
 {id:2453120,spellings:['杳'],readings:['よう'],pos:["'taru' adjective","adverb taking the 'to' particle"],freq_rank:102052},
 {id:2609760,spellings:['走'],readings:['そう'],pos:['suffix'],freq_rank:24525},
 {id:2610240,spellings:[],readings:['むさい','ムサイ','ムサい','むっさい'],pos:['adjective (keiyoushi)'],freq_rank:0},
 {id:2654270,spellings:[],readings:['て','で'],pos:['conjunction','particle'],freq_rank:0},
 {id:2710010,spellings:[],readings:['やだ','ヤダ','ヤーダ','やーだ'],pos:['interjection (kandoushi)'],freq_rank:994},
 {id:2831328,spellings:[],readings:['そうだね','そうだよね'],pos:['expressions (phrases, clauses, etc.)'],freq_rank:841},
 {id:2837492,spellings:[],readings:['そうです'],pos:['expressions (phrases, clauses, etc.)','interjection (kandoushi)'],freq_rank:3534},
 {id:2844070,spellings:['腰'],readings:['こし','よう'],pos:['counter'],freq_rank:299},
 {id:2845540,spellings:['狐狗狸'],readings:['こっくり','こくり','コックリ'],pos:['noun (common) (futsuumeishi)'],freq_rank:122526},
 {id:2861922,spellings:[],readings:['そうになる'],pos:["Godan verb with 'ru' ending",'expressions (phrases, clauses, etc.)'],freq_rank:12845}
];
function words(spec){let at=0;return spec.split(' ').map(piece=>{const [surface,pos,base,normalized]=piece.split('/'),start=at;at+=[...surface].length;
 const grammar=[...pos.split('-'),'*','*','*'].slice(0,4);
 return {surface,reading:surface,base_form:base||surface,normalized:normalized||base||surface,grammar,pos:grammar[0],start,end:at,pitch:[]};});}
/* the word and the first entry of the card for a click at | */
async function clicked(line,spec){
 const L=new LocalLearning(path.join(os.tmpdir(),'megulit-class'));
 L.tokenize=async()=>words(spec);
 L.load=function(){if(this.index)return;this.index=new Map();this.byId=new Map();this.english=new Map();
  for(const e of ENTRIES){this.byId.set(e.id,{definitions:['-'],...e});for(const k of new Set([...e.spellings,...e.readings]))this.index.set(k,[...(this.index.get(k)||[]),e.id]);}};
 const found=await L.request('lookup_at_position',{text:line.replace('|',''),position:[...line.slice(0,line.indexOf('|'))].length});
 return [found?.surface,found?.entries[0]?.id];
}
/* line, word looked up, first entry, words of the line */
const APART=[
 ['まだ|そう思う。','そう',2137720,'まだ/副詞/まだ/未だ そう/副詞 思う/動詞-一般 。/補助記号-句点'],
 ['「|そう、それだ」','そう',2137720,'「/補助記号-括弧開 そう/副詞 、/補助記号-読点 それ/代名詞/それ/其れ だ/助動詞-助動詞-ダ 」/補助記号-括弧閉'],
 ['雨が降り|そうだ。','そう',1006610,'雨/名詞-普通名詞 が/助詞-格助詞 降り/動詞-一般/降る そう/形状詞-助動詞語幹 だ/助動詞-助動詞-ダ 。/補助記号-句点'],
 ['医者だ|そうですね。','そうです',2837492,'医者/名詞-普通名詞 だ/助動詞-助動詞-ダ そう/名詞-助動詞語幹 です/助動詞-助動詞-デス ね/助詞-終助詞 。/補助記号-句点'],
 ['降り|そうです。','そう',1006610,'降り/動詞-一般/降る そう/形状詞-助動詞語幹 です/助動詞-助動詞-デス 。/補助記号-句点'],
 ['楽し|そうだね。','そう',1006610,'楽し/形容詞-一般/楽しい そう/形状詞-助動詞語幹 だ/助動詞-助動詞-ダ ね/助詞-終助詞 。/補助記号-句点'],
 ['勝て|そうだね。','そう',1006610,'勝て/動詞-一般/勝てる/勝つ そう/形状詞-助動詞語幹 だ/助動詞-助動詞-ダ ね/助詞-終助詞 。/補助記号-句点'],
 ['泣き|そうな顔だ。','そう',1006610,'泣き/動詞-一般/泣く そう/形状詞-助動詞語幹 な/助動詞-助動詞-ダ/だ 顔/名詞-普通名詞 だ/助動詞-助動詞-ダ 。/補助記号-句点'],
 ['机に|おいた本。','おいた',1421850,'机/名詞-普通名詞 に/助詞-格助詞 おい/動詞-非自立可能/おく た/助動詞-助動詞-タ 本/名詞-普通名詞 。/補助記号-句点'],
 ['「|で、それは？」','で',2028980,'「/補助記号-括弧開 で/接続詞 、/補助記号-読点 それ/代名詞/それ/其れ は/助詞-係助詞 ？/補助記号-句点/? 」/補助記号-括弧閉'],
 ['|こくりと頷く。','こくり',2008080,'こくり/副詞 と/助詞-格助詞 頷く/動詞-一般 。/補助記号-句点'],
 ['「|こくん。」','こくん',2122040,'「/補助記号-括弧開 こくん/副詞 。/補助記号-句点 」/補助記号-括弧閉'],
 ['喉が|カラカラだ。','カラカラ',1003000,'喉/名詞-普通名詞 が/助詞-格助詞 カラカラ/形状詞-一般/カラカラ/からから だ/助動詞-助動詞-ダ 。/補助記号-句点'],
 ['|もっとも、話すことはない。','もっとも',1535810,'もっとも/接続詞/もっとも/尤も 、/補助記号-読点 話す/動詞-一般 こと/名詞-普通名詞 は/助詞-係助詞 ない/形容詞-非自立可能/ない/無い 。/補助記号-句点'],
 ['|むさいおっさんだ。','むさい',2610240,'むさい/形容詞-一般 おっさん/名詞-普通名詞 だ/助動詞-助動詞-ダ 。/補助記号-句点']
];
const ONE=[
 ['「|そうかな」','そうか',2093030,'「/補助記号-括弧開 そう/副詞 か/助詞-終助詞 な/助詞-終助詞 」/補助記号-括弧閉'],
 ['「|そうだ！」','そうだ',1006650,'「/補助記号-括弧開 そう/副詞 だ/助動詞-助動詞-ダ ！/補助記号-句点/! 」/補助記号-括弧閉'],
 ['嬉し|そうだ。','嬉しそう',1616370,'嬉し/形容詞-一般/嬉しい そう/形状詞-助動詞語幹 だ/助動詞-助動詞-ダ 。/補助記号-句点'],
 ['行く|そうです。','そうです',2837492,'行く/動詞-非自立可能 そう/名詞-助動詞語幹 です/助動詞-助動詞-デス 。/補助記号-句点'],
 ['来ない|そうだ。','そうだ',1006650,'来/動詞-非自立可能/来る ない/助動詞-助動詞-ナイ そう/名詞-助動詞語幹 だ/助動詞-助動詞-ダ 。/補助記号-句点'],
 ['シーツに|点々と染みを作る。','点々',1598460,'シーツ/名詞-普通名詞 に/助詞-格助詞 点々/形状詞-タリ と/助詞-格助詞 染み/名詞-普通名詞 を/助詞-格助詞 作る/動詞-一般 。/補助記号-句点'],
 ['勝て|そうにない。','そうにない',2141080,'勝て/動詞-一般/勝てる/勝つ そう/形状詞-助動詞語幹 に/助動詞-助動詞-ダ/だ ない/形容詞-非自立可能/ない/無い 。/補助記号-句点'],
 ['負け|そうになる。','そうになる',2861922,'負け/動詞-一般/負ける そう/形状詞-助動詞語幹 に/助動詞-助動詞-ダ/だ なる/動詞-非自立可能/なる/成る 。/補助記号-句点'],
 ['見える|ようだ。','ようだ',2409190,'見える/動詞-一般 よう/形状詞-助動詞語幹 だ/助動詞-助動詞-ダ 。/補助記号-句点'],
 ['見えた|よう、だけど。','よう',1605840,'見え/動詞-一般/見える た/助動詞-助動詞-タ よう/形状詞-助動詞語幹 、/補助記号-読点 だ/助動詞-助動詞-ダ けど/助詞-接続助詞/けど/けれど 。/補助記号-句点'],
 ['意見が|違うようだ。','違う',1158880,'意見/名詞-普通名詞 が/助詞-格助詞 違う/動詞-一般 よう/形状詞-助動詞語幹 だ/助動詞-助動詞-ダ 。/補助記号-句点'],
 ['|はやく来い。','はやく',1404975,'はやく/形容詞-一般/はやい 来い/動詞-非自立可能/来る 。/補助記号-句点'],
 ['|やだったら言え。','やだったら',2710010,'や/形状詞-一般 だっ/助動詞-助動詞-ダ/だ たら/助動詞-助動詞-タ/た 言え/動詞-一般/言う 。/補助記号-句点'],
 ['すぐ|に来た。','すぐに',1430620,'すぐ/副詞/すぐ/直ぐ に/助詞-格助詞 来/動詞-非自立可能/来る た/助動詞-助動詞-タ 。/補助記号-句点'],
 ['|机を拭く。','机',1220210,'机/名詞-普通名詞 を/助詞-格助詞 拭く/動詞-一般 。/補助記号-句点']
];
for(const [name,lines] of [['the entry of its own class leads',APART],['found as before',ONE]])
 for(const [line,surface,id,spec] of lines)test(name+': '+line,async()=>assert.deepEqual(await clicked(line,spec),[surface,id]));
