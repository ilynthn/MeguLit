// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* それは違う is それ and は, not the adverb それは (very); 着地の時に is a time, not 時に (by the way); そんなわけない is impossible, not easy
   (core/learning-native.cjs, literally). The words are SudachiDict Full 20261015 output (surface/part of speech/dictionary form/normalized
   form), the entries those of JMdict. */
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os');
const {LocalLearning}=require('../core/learning-native.cjs');
const ENTRIES=[
 {id:1006830,spellings:['其の'],readings:['その','そん'],pos:['interjection (kandoushi)','pre-noun adjectival (rentaishi)'],freq_rank:28},
 {id:1006970,spellings:['其れ','其'],readings:['それ'],pos:['pronoun'],freq_rank:19},
 {id:1007000,spellings:['其れで'],readings:['それで'],pos:['conjunction'],freq_rank:846},
 {id:1008490,spellings:[],readings:['と'],pos:['conjunction','noun (common) (futsuumeishi)','particle'],freq_rank:6},
 {id:1157170,spellings:['為る'],readings:['する'],pos:['auxiliary verb','intransitive verb','suffix','suru verb - included','transitive verb'],freq_rank:10},
 {id:1313580,spellings:['事','縡'],readings:['こと'],pos:['noun (common) (futsuumeishi)','noun, used as a suffix'],freq_rank:15},
 {id:1315840,spellings:['時','刻','秋'],readings:['とき'],pos:['adverb (fukushi)','noun (common) (futsuumeishi)'],freq_rank:112},
 {id:1328650,spellings:['殊に','異に'],readings:['ことに'],pos:['adverb (fukushi)'],freq_rank:62206},
 {id:1343100,spellings:['所','処','處'],readings:['ところ','とこ'],pos:['adverb (fukushi)','noun (common) (futsuumeishi)','suffix'],freq_rank:127},
 {id:1343110,spellings:['所で'],readings:['ところで'],pos:['conjunction','particle'],freq_rank:314},
 {id:1502390,spellings:['物'],readings:['もの','もん','モノ'],pos:['noun (common) (futsuumeishi)','noun, used as a suffix','prefix'],freq_rank:52},
 {id:1529520,spellings:['無い'],readings:['ない'],pos:['adjective (keiyoushi)','auxiliary adjective'],freq_rank:37},
 {id:1538330,spellings:['訳'],readings:['わけ','ワケ'],pos:['noun (common) (futsuumeishi)'],freq_rank:2798},
 {id:1640290,spellings:['異にする'],readings:['ことにする'],pos:['expressions (phrases, clauses, etc.)','suru verb - included'],freq_rank:48404},
 {id:1739410,spellings:['訳無い','訳ない'],readings:['わけない'],pos:['adjective (keiyoushi)','expressions (phrases, clauses, etc.)'],freq_rank:10240},
 {id:1956230,spellings:['言'],readings:['げん','こと'],pos:['noun (common) (futsuumeishi)'],freq_rank:7329},
 {id:1982230,spellings:['其れはそうと'],readings:['それはそうと'],pos:['expressions (phrases, clauses, etc.)'],freq_rank:10645},
 {id:2002300,spellings:['その時','其の時'],readings:['そのとき'],pos:['expressions (phrases, clauses, etc.)'],freq_rank:781},
 {id:2020680,spellings:['時'],readings:['じ'],pos:["nouns which may take the genitive case particle 'no'",'suffix'],freq_rank:1610},
 {id:2021540,spellings:['時に'],readings:['ときに'],pos:['adverb (fukushi)','conjunction'],freq_rank:114436},
 {id:2028920,spellings:[],readings:['は'],pos:['particle'],freq_rank:2},
 {id:2028980,spellings:[],readings:['で'],pos:['conjunction','particle'],freq_rank:8},
 {id:2028990,spellings:[],readings:['に'],pos:['particle'],freq_rank:3},
 {id:2029010,spellings:[],readings:['を'],pos:['particle'],freq_rank:4},
 {id:2037230,spellings:['訳がない','わけが無い','訳が無い'],readings:['わけがない'],pos:['adjective (keiyoushi)','expressions (phrases, clauses, etc.)'],freq_rank:1693},
 {id:2095920,spellings:['物'],readings:['ぶつ','ブツ'],pos:['noun (common) (futsuumeishi)','noun, used as a suffix'],freq_rank:0},
 {id:2132050,spellings:[],readings:['ものを'],pos:['conjunction','particle'],freq_rank:7597},
 {id:2134680,spellings:[],readings:['それは','そりゃ','そりゃあ'],pos:['adverb (fukushi)','expressions (phrases, clauses, etc.)'],freq_rank:32613},
 {id:2137720,spellings:['然う'],readings:['そう'],pos:['adverb (fukushi)','interjection (kandoushi)'],freq_rank:27},
 {id:2215340,spellings:['事にする'],readings:['ことにする'],pos:['expressions (phrases, clauses, etc.)','suru verb - included'],freq_rank:590},
 {id:2216210,spellings:[],readings:['それ','それっ'],pos:['interjection (kandoushi)'],freq_rank:0},
 {id:2273780,spellings:['所'],readings:['しょ','じょ'],pos:['counter','suffix'],freq_rank:14575},
 {id:2825955,spellings:[],readings:['をして'],pos:['expressions (phrases, clauses, etc.)'],freq_rank:22613},
 {id:2855684,spellings:[],readings:['それを'],pos:['conjunction'],freq_rank:65934}
];
function words(spec){let at=0;return spec.split(' ').map(piece=>{const [surface,pos,base,normalized]=piece.split('/'),start=at;at+=[...surface].length;
 const grammar=[...pos.split('-'),'*','*','*'].slice(0,4);
 return {surface,reading:surface,base_form:base||surface,normalized:normalized||base||surface,grammar,pos:grammar[0],start,end:at,pitch:[]};});}
/* the word and the first entry of the card for a click at | */
async function clicked(line,spec){
 const L=new LocalLearning(path.join(os.tmpdir(),'megulit-literal'));
 L.tokenize=async()=>words(spec);
 L.load=function(){if(this.index)return;this.index=new Map();this.byId=new Map();this.english=new Map();
  for(const e of ENTRIES){this.byId.set(e.id,{definitions:['-'],...e});for(const k of new Set([...e.spellings,...e.readings]))this.index.set(k,[...(this.index.get(k)||[]),e.id]);}};
 const found=await L.request('lookup_at_position',{text:line.replace('|',''),position:[...line.slice(0,line.indexOf('|'))].length});
 return [found?.surface,found?.entries[0]?.id];
}
/* line, word looked up, first entry, words of the line */
const APART=[
 ['そんな|わけないよな。','わけない',2037230,'そんな/連体詞 わけ/名詞-普通名詞/わけ/訳 ない/形容詞-非自立可能/ない/無い よ/助詞-終助詞 な/助詞-終助詞 。/補助記号-句点'],
 ['する|わけないだろ。','わけないだろ',2037230,'する/動詞-非自立可能/する/為る わけ/名詞-普通名詞/わけ/訳 ない/形容詞-非自立可能/ない/無い だろ/助動詞-助動詞-ダ/だ 。/補助記号-句点'],
 ['そんなの|わけないよ。','わけない',2037230,'そんな/連体詞 の/助詞-格助詞 わけ/名詞-普通名詞/わけ/訳 ない/形容詞-非自立可能/ない/無い よ/助詞-終助詞 。/補助記号-句点'],
 ['俺の|わけない。','わけない',2037230,'俺/代名詞 の/助詞-格助詞 わけ/名詞-普通名詞/わけ/訳 ない/形容詞-非自立可能/ない/無い 。/補助記号-句点'],
 ['|それは違う。','それ',1006970,'それ/代名詞/それ/其れ は/助詞-係助詞 違う/動詞-一般 。/補助記号-句点'],
 ['|それは残念だ。','それ',1006970,'それ/代名詞/それ/其れ は/助詞-係助詞 残念/形状詞-一般 だ/助動詞-助動詞-ダ 。/補助記号-句点'],
 ['|それを取って。','それ',1006970,'それ/代名詞/それ/其れ を/助詞-格助詞 取っ/動詞-一般/取る て/助詞-接続助詞 。/補助記号-句点'],
 ['礼|をして帰る。','を',2029010,'礼/名詞-普通名詞 を/助詞-格助詞 し/動詞-非自立可能/する/為る て/助詞-接続助詞 帰る/動詞-一般 。/補助記号-句点'],
 ['着地の|時に転ぶ。','時',1315840,'着地/名詞-普通名詞 の/助詞-格助詞 時/名詞-普通名詞 に/助詞-格助詞 転ぶ/動詞-一般 。/補助記号-句点'],
 ['機嫌のいい|時に話す。','時',1315840,'機嫌/名詞-普通名詞 の/助詞-格助詞 いい/形容詞-非自立可能/いい/良い 時/名詞-普通名詞 に/助詞-格助詞 話す/動詞-一般 。/補助記号-句点'],
 ['こういう|ときに言う。','とき',1315840,'こう/副詞 いう/動詞-一般/いう/言う とき/名詞-普通名詞/とき/時 に/助詞-格助詞 言う/動詞-一般 。/補助記号-句点'],
 ['抜いた|ときに見た。','とき',1315840,'抜い/動詞-非自立可能/抜く た/助動詞-助動詞-タ とき/名詞-普通名詞/とき/時 に/助詞-格助詞 見/動詞-非自立可能/見る た/助動詞-助動詞-タ 。/補助記号-句点'],
 ['胸の|ところで止まる。','ところ',1343100,'胸/名詞-普通名詞 の/助詞-格助詞 ところ/名詞-普通名詞/ところ/所 で/助詞-格助詞 止まる/動詞-一般 。/補助記号-句点'],
 ['こんな|ところで寝るな。','ところ',1343100,'こんな/連体詞 ところ/名詞-普通名詞/ところ/所 で/助詞-格助詞 寝る/動詞-一般 な/助詞-終助詞 。/補助記号-句点'],
 ['何もない|ところで転ぶ。','ところ',1343100,'何/代名詞 も/助詞-係助詞 ない/形容詞-非自立可能/ない/無い ところ/名詞-普通名詞/ところ/所 で/助詞-格助詞 転ぶ/動詞-一般 。/補助記号-句点'],
 ['好きな|ものを食べる。','もの',1502390,'好き/形状詞-一般 な/助動詞-助動詞-ダ/だ もの/名詞-普通名詞/もの/物 を/助詞-格助詞 食べる/動詞-一般 。/補助記号-句点'],
 ['大切な|ものを、残す。','もの',1502390,'大切/形状詞-一般 な/助動詞-助動詞-ダ/だ もの/名詞-普通名詞/もの/物 を/助詞-格助詞 、/補助記号-読点 残す/動詞-一般 。/補助記号-句点'],
 ['できる|ことにある。','こと',1313580,'できる/動詞-非自立可能/できる/出来る こと/名詞-普通名詞 に/助詞-格助詞 ある/動詞-非自立可能/ある/有る 。/補助記号-句点'],
 ['真白の|ことに詳しい。','こと',1313580,'真白/形状詞-一般/真白/真っ白 の/助詞-格助詞 こと/名詞-普通名詞 に/助詞-格助詞 詳しい/形容詞-一般 。/補助記号-句点']
];
const ONE=[
 ['これくらい|わけないさ。','わけない',1739410,'これ/代名詞/これ/此れ くらい/助詞-副助詞 わけ/名詞-普通名詞/わけ/訳 ない/形容詞-非自立可能/ない/無い さ/助詞-終助詞 。/補助記号-句点'],
 ['|わけないよ。','わけない',1739410,'わけ/名詞-普通名詞/わけ/訳 ない/形容詞-非自立可能/ない/無い よ/助詞-終助詞 。/補助記号-句点'],
 ['|それはそうと、来たか。','それはそうと',1982230,'それ/代名詞/それ/其れ は/助詞-係助詞 そう/副詞 と/助詞-格助詞 、/補助記号-読点 来/動詞-非自立可能/来る た/助動詞-助動詞-タ か/助詞-終助詞 。/補助記号-句点'],
 ['|それで帰った。','それで',1007000,'それ/代名詞/それ/其れ で/助詞-格助詞 帰っ/動詞-一般/帰る た/助動詞-助動詞-タ 。/補助記号-句点'],
 ['その|時に気づいた。','その時',2002300,'その/連体詞/その/其の 時/名詞-普通名詞 に/助詞-格助詞 気づい/動詞-一般/気づく/気付く た/助動詞-助動詞-タ 。/補助記号-句点'],
 ['|時に、君は誰だ。','時に',2021540,'時/名詞-普通名詞 に/助詞-格助詞 、/補助記号-読点 君/代名詞 は/助詞-係助詞 誰/代名詞 だ/助動詞-助動詞-ダ 。/補助記号-句点'],
 ['今更言った|ところで無駄だ。','ところで',1343110,'今更/副詞 言っ/動詞-一般/言う た/助動詞-助動詞-タ ところ/名詞-普通名詞/ところ/所 で/助詞-格助詞 無駄/名詞-普通名詞 だ/助動詞-助動詞-ダ 。/補助記号-句点'],
 ['|ところで、君は誰だ。','ところで',1343110,'ところ/名詞-普通名詞/ところ/所 で/助詞-格助詞 、/補助記号-読点 君/代名詞 は/助詞-係助詞 誰/代名詞 だ/助動詞-助動詞-ダ 。/補助記号-句点'],
 ['言えばいい|ものを、なぜ黙る。','ものを',2132050,'言え/動詞-一般/言う ば/助詞-接続助詞 いい/形容詞-非自立可能/いい/良い もの/名詞-普通名詞/もの/物 を/助詞-格助詞 、/補助記号-読点 なぜ/副詞/なぜ/何故 黙る/動詞-一般 。/補助記号-句点'],
 ['早く来た|ものを。','ものを',2132050,'早く/形容詞-一般/早い 来/動詞-非自立可能/来る た/助動詞-助動詞-タ もの/名詞-普通名詞/もの/物 を/助詞-格助詞 。/補助記号-句点'],
 ['早く来た|ものを','ものを',2132050,'早く/形容詞-一般/早い 来/動詞-非自立可能/来る た/助動詞-助動詞-タ もの/名詞-普通名詞/もの/物 を/助詞-格助詞'],
 ['帰る|ことにした。','ことにした',2215340,'帰る/動詞-一般 こと/名詞-普通名詞 に/助詞-格助詞 し/動詞-非自立可能/する/為る た/助動詞-助動詞-タ 。/補助記号-句点'],
 ['夏は、|ことに暑い。','ことに',1328650,'夏/名詞-普通名詞 は/助詞-係助詞 、/補助記号-読点 こと/名詞-普通名詞 に/助詞-格助詞 暑い/形容詞-一般 。/補助記号-句点']
];
for(const [name,lines] of [['the words are read as the line means them',APART],['the phrase is still found',ONE]])
 for(const [line,surface,id,spec] of lines)test(name+': '+line,async()=>assert.deepEqual(await clicked(line,spec),[surface,id]));
