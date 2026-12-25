// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* ません said long or cut short: すみませーん, 分かりませーん, 行きませんっ. SudachiDict cuts it after ませ, so the card stopped there (行きませ, the polite form without the
   negative) and the speech button said すみませ. The words are SudachiDict Full 20261015 output (surface/part of speech/reading/dictionary form/normalized form),
   the entries those of JMdict. */
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os'),fs=require('node:fs');
const {LocalLearning}=require('../core/learning-native.cjs');
const {Speech}=require('../core/speech.cjs');
const ENTRIES=[
 {id:1000930,spellings:[],readings:['いらっしゃいませ','いらしゃいませ'],pos:['expressions (phrases, clauses, etc.)'],freq_rank:5273},
 {id:1000940,spellings:['居らっしゃる'],readings:['いらっしゃる'],pos:['Godan verb - -aru special class','auxiliary verb','intransitive verb'],freq_rank:101263},
 {id:1006610,spellings:[],readings:['そう','そっ','そー','そ〜','そお','そーお','そーう','そおお','そぅ'],pos:['adjectival nouns or quasi-adjectives (keiyodoshi)','auxiliary'],freq_rank:27},
 {id:1157090,spellings:['為さる','爲さる'],readings:['なさる'],pos:['Godan verb - -aru special class','transitive verb'],freq_rank:1264},
 {id:1157170,spellings:['為る'],readings:['する'],pos:['auxiliary verb','intransitive verb','suffix','suru verb - included','transitive verb'],freq_rank:10},
 {id:1176700,spellings:['沿う'],readings:['そう'],pos:["Godan verb with 'u' ending",'intransitive verb'],freq_rank:7995},
 {id:1184270,spellings:['下さい'],readings:['ください'],pos:['expressions (phrases, clauses, etc.)'],freq_rank:892},
 {id:1184280,spellings:['下さる'],readings:['くださる'],pos:['Godan verb - -aru special class','transitive verb'],freq_rank:4405},
 {id:1189670,spellings:['佳'],readings:['か'],pos:['adjectival nouns or quasi-adjectives (keiyodoshi)','noun (common) (futsuumeishi)'],freq_rank:72130},
 {id:1189940,spellings:['加'],readings:['か'],pos:['noun (common) (futsuumeishi)'],freq_rank:45771},
 {id:1190710,spellings:['可'],readings:['か'],pos:['noun (common) (futsuumeishi)','noun, used as a suffix'],freq_rank:18172},
 {id:1192680,spellings:['科'],readings:['か'],pos:['noun (common) (futsuumeishi)','noun, used as a suffix'],freq_rank:17702},
 {id:1195710,spellings:['課'],readings:['か'],pos:['counter','noun (common) (futsuumeishi)','noun, used as a suffix'],freq_rank:21041},
 {id:1196540,spellings:['蚊'],readings:['か','カ'],pos:['noun (common) (futsuumeishi)'],freq_rank:14990},
 {id:1197760,spellings:['蛾'],readings:['が','ガ'],pos:['noun (common) (futsuumeishi)'],freq_rank:33537},
 {id:1202270,spellings:['絵','画'],readings:['え','が'],pos:['noun (common) (futsuumeishi)'],freq_rank:2420},
 {id:1221520,spellings:['気','氣'],readings:['き'],pos:['noun (common) (futsuumeishi)'],freq_rank:301},
 {id:1221580,spellings:['気が済む','気がすむ'],readings:['きがすむ'],pos:["Godan verb with 'mu' ending",'expressions (phrases, clauses, etc.)'],freq_rank:4807},
 {id:1241450,spellings:['琴','箏','筝'],readings:['こと','そう'],pos:['noun (common) (futsuumeishi)'],freq_rank:33207},
 {id:1270350,spellings:['御座る','ご座る','厶る'],readings:['ござる'],pos:["Godan verb with 'ru' ending",'auxiliary verb','intransitive verb'],freq_rank:31680},
 {id:1272690,spellings:['候'],readings:['そろ','そう','さう','す'],pos:['auxiliary'],freq_rank:0},
 {id:1281020,spellings:['考える','勘える','稽える'],readings:['かんがえる'],pos:['Ichidan verb','transitive verb'],freq_rank:100},
 {id:1290810,spellings:['左右'],readings:['さゆう','そう'],pos:['noun (common) (futsuumeishi)','noun or participle which takes the aux. verb suru','transitive verb'],freq_rank:1525},
 {id:1295060,spellings:['済みません'],readings:['すみません','スミマセン'],pos:['expressions (phrases, clauses, etc.)','interjection (kandoushi)'],freq_rank:897},
 {id:1295070,spellings:['済む','濟む'],readings:['すむ'],pos:["Godan verb with 'mu' ending",'intransitive verb'],freq_rank:763},
 {id:1296400,spellings:['有る','在る'],readings:['ある'],pos:["Godan verb with 'ru' ending (irregular verb)",'auxiliary verb','intransitive verb'],freq_rank:25},
 {id:1298670,spellings:['刷る','摺る'],readings:['する'],pos:["Godan verb with 'ru' ending",'transitive verb'],freq_rank:34248},
 {id:1319030,spellings:['鹿'],readings:['しか','かせぎ','か','ろく','シカ'],pos:['noun (common) (futsuumeishi)'],freq_rank:19593},
 {id:1334040,spellings:['住む'],readings:['すむ'],pos:["Godan verb with 'mu' ending",'intransitive verb'],freq_rank:999},
 {id:1363050,spellings:['申し訳','申しわけ','申訳','申し分け','申分け','申し訳け','申分'],readings:['もうしわけ'],pos:['noun (common) (futsuumeishi)','noun or participle which takes the aux. verb suru'],freq_rank:6477},
 {id:1370320,spellings:['図','圖'],readings:['ず'],pos:['noun (common) (futsuumeishi)','noun, used as a suffix'],freq_rank:9505},
 {id:1373680,spellings:['澄む','清む'],readings:['すむ'],pos:["Godan verb with 'mu' ending",'intransitive verb'],freq_rank:4745},
 {id:1375190,spellings:['姓'],readings:['せい','しょう','そう'],pos:['noun (common) (futsuumeishi)'],freq_rank:15958},
 {id:1375610,spellings:['成る','為る'],readings:['なる'],pos:["Godan verb with 'ru' ending",'auxiliary verb','intransitive verb'],freq_rank:20},
 {id:1398030,spellings:['僧'],readings:['そう'],pos:['noun (common) (futsuumeishi)'],freq_rank:39392},
 {id:1398670,spellings:['双'],readings:['そう'],pos:['counter','noun (common) (futsuumeishi)','noun, used as a suffix'],freq_rank:41248},
 {id:1399250,spellings:['喪'],readings:['も','そう'],pos:['noun (common) (futsuumeishi)',"nouns which may take the genitive case particle 'no'"],freq_rank:48745},
 {id:1399540,spellings:['層'],readings:['そう'],pos:['counter','noun (common) (futsuumeishi)','noun, used as a suffix'],freq_rank:9872},
 {id:1399590,spellings:['想'],readings:['そう'],pos:['noun (common) (futsuumeishi)'],freq_rank:39288},
 {id:1399990,spellings:['操'],readings:['みさお','そう'],pos:['noun (common) (futsuumeishi)'],freq_rank:27949},
 {id:1400810,spellings:['相'],readings:['そう'],pos:['noun (common) (futsuumeishi)'],freq_rank:28209},
 {id:1401470,spellings:['総'],readings:['そう'],pos:['prefix'],freq_rank:15686},
 {id:1402240,spellings:['藻'],readings:['も'],pos:['noun (common) (futsuumeishi)',"nouns which may take the genitive case particle 'no'"],freq_rank:45003},
 {id:1420470,spellings:['知る','識る'],readings:['しる'],pos:["Godan verb with 'ru' ending",'transitive verb'],freq_rank:92},
 {id:1420490,spellings:['知れる'],readings:['しれる'],pos:['Ichidan verb','intransitive verb'],freq_rank:1448},
 {id:1440810,spellings:['添う','副う'],readings:['そう'],pos:["Godan verb with 'u' ending",'intransitive verb'],freq_rank:18352},
 {id:1547720,spellings:['来る','來る'],readings:['くる','クる'],pos:['Kuru verb - special class','auxiliary verb','intransitive verb'],freq_rank:75},
 {id:1567440,spellings:['掏る'],readings:['する','スる'],pos:["Godan verb with 'ru' ending",'transitive verb'],freq_rank:111009},
 {id:1578850,spellings:['行く','往く'],readings:['いく','ゆく','イク'],pos:['Godan verb - Iku/Yuku special class','auxiliary verb','intransitive verb'],freq_rank:65},
 {id:1581200,spellings:['曾','曽'],readings:['ひい','ひ','そう'],pos:['prefix'],freq_rank:60750},
 {id:1581900,spellings:['剃る'],readings:['そる','する'],pos:["Godan verb with 'ru' ending",'transitive verb'],freq_rank:21245},
 {id:1584680,spellings:['面'],readings:['おもて','おも','も','もて'],pos:['noun (common) (futsuumeishi)'],freq_rank:66025},
 {id:1586840,spellings:['或る','或'],readings:['ある'],pos:['pre-noun adjectival (rentaishi)'],freq_rank:25},
 {id:1587190,spellings:['生ける','活ける'],readings:['いける'],pos:['Ichidan verb','noun or verb acting prenominally','transitive verb'],freq_rank:20845},
 {id:1591270,spellings:['来る','来たる'],readings:['きたる'],pos:["Godan verb with 'ru' ending",'intransitive verb','pre-noun adjectival (rentaishi)'],freq_rank:17425},
 {id:1595910,spellings:['擦る','擂る','摩る','磨る'],readings:['する'],pos:["Godan verb with 'ru' ending",'transitive verb'],freq_rank:2134},
 {id:1606560,spellings:['分かる','解る','判る','分る','理解る'],readings:['わかる'],pos:["Godan verb with 'ru' ending",'interjection (kandoushi)','intransitive verb'],freq_rank:62},
 {id:1607150,spellings:[],readings:['ー'],pos:['unclassified'],freq_rank:0},
 {id:1612030,spellings:['申し訳ありません','申しわけありません'],readings:['もうしわけありません'],pos:['expressions (phrases, clauses, etc.)'],freq_rank:2833},
 {id:1612750,spellings:['行けません'],readings:['いけません'],pos:['expressions (phrases, clauses, etc.)'],freq_rank:2275},
 {id:1612780,spellings:['お帰り','御帰り'],readings:['おかえり'],pos:['interjection (kandoushi)','noun (common) (futsuumeishi)'],freq_rank:4319},
 {id:1631370,spellings:['行ける'],readings:['いける','イケる'],pos:['Ichidan verb','intransitive verb'],freq_rank:1710},
 {id:1863520,spellings:['戈'],readings:['か'],pos:['noun (common) (futsuumeishi)'],freq_rank:0},
 {id:1887210,spellings:['棲む','栖む'],readings:['すむ'],pos:["Godan verb with 'mu' ending",'intransitive verb'],freq_rank:18578},
 {id:1912240,spellings:['裳'],readings:['も'],pos:['noun (common) (futsuumeishi)'],freq_rank:91029},
 {id:1919060,spellings:['架'],readings:['か'],pos:['noun (common) (futsuumeishi)'],freq_rank:76470},
 {id:1985560,spellings:[],readings:['すいません','すんません','スイマセン','スンマセン','すぃません'],pos:['expressions (phrases, clauses, etc.)'],freq_rank:4161},
 {id:2006580,spellings:['気'],readings:['げ'],pos:['suffix'],freq_rank:7615},
 {id:2027990,spellings:['槽'],readings:['そう'],pos:['noun (common) (futsuumeishi)'],freq_rank:211874},
 {id:2028930,spellings:[],readings:['が','ヶ','ケ'],pos:['conjunction','particle'],freq_rank:5},
 {id:2028940,spellings:[],readings:['も'],pos:['adverb (fukushi)','particle'],freq_rank:7},
 {id:2028970,spellings:[],readings:['か'],pos:['adverb (fukushi)','particle','prefix','suffix'],freq_rank:12},
 {id:2033880,spellings:['笙'],readings:['しょう','そう'],pos:['noun (common) (futsuumeishi)'],freq_rank:99504},
 {id:2035430,spellings:['埋ける'],readings:['いける'],pos:['Ichidan verb','transitive verb'],freq_rank:0},
 {id:2056740,spellings:['模する','摸する'],readings:['もする'],pos:['suru verb - special class','transitive verb'],freq_rank:10201},
 {id:2056760,spellings:['化'],readings:['か'],pos:['suffix'],freq_rank:4237},
 {id:2077160,spellings:['艘'],readings:['そう'],pos:['counter'],freq_rank:59933},
 {id:2083110,spellings:['日'],readings:['か'],pos:['counter','noun, used as a suffix'],freq_rank:95068},
 {id:2100260,spellings:['顆'],readings:['か'],pos:['counter','noun (common) (futsuumeishi)'],freq_rank:134755},
 {id:2136070,spellings:[],readings:['そうかもしれない','そうかもしれません'],pos:['expressions (phrases, clauses, etc.)'],freq_rank:2537},
 {id:2137720,spellings:['然う'],readings:['そう'],pos:['adverb (fukushi)','interjection (kandoushi)'],freq_rank:27},
 {id:2139720,spellings:[],readings:['ん'],pos:['interjection (kandoushi)','particle'],freq_rank:16},
 {id:2147200,spellings:['過'],readings:['か'],pos:['prefix'],freq_rank:30953},
 {id:2159100,spellings:['下'],readings:['か'],pos:['suffix'],freq_rank:6331},
 {id:2187130,spellings:['果'],readings:['か'],pos:['counter','noun (common) (futsuumeishi)'],freq_rank:91490},
 {id:2220280,spellings:['家'],readings:['か'],pos:['suffix'],freq_rank:152521},
 {id:2220320,spellings:['箇','個','个'],readings:['か','カ','ケ','ヶ'],pos:['counter'],freq_rank:124929},
 {id:2220800,spellings:['我'],readings:['が'],pos:['noun (common) (futsuumeishi)'],freq_rank:37646},
 {id:2224630,spellings:['雅'],readings:['が'],pos:['adjectival nouns or quasi-adjectives (keiyodoshi)','noun (common) (futsuumeishi)'],freq_rank:161669},
 {id:2232110,spellings:['賀'],readings:['が'],pos:['noun (common) (futsuumeishi)'],freq_rank:78087},
 {id:2233680,spellings:['気'],readings:['ぎ'],pos:['suffix'],freq_rank:132683},
 {id:2233690,spellings:['気'],readings:['け'],pos:['noun (common) (futsuumeishi)','noun, used as a prefix','noun, used as a suffix'],freq_rank:178759},
 {id:2248560,spellings:['火'],readings:['か'],pos:['noun (common) (futsuumeishi)'],freq_rank:0},
 {id:2249010,spellings:['徒'],readings:['ず'],pos:['noun (common) (futsuumeishi)'],freq_rank:0},
 {id:2249280,spellings:['荘','庄'],readings:['しょう','そう'],pos:['noun (common) (futsuumeishi)','noun, used as a suffix'],freq_rank:47283},
 {id:2253330,spellings:['夏'],readings:['か'],pos:['noun (common) (futsuumeishi)'],freq_rank:0},
 {id:2253390,spellings:['宋'],readings:['そう'],pos:['noun (common) (futsuumeishi)'],freq_rank:131137},
 {id:2406720,spellings:['壮','草'],readings:['そう'],pos:['adjectival nouns or quasi-adjectives (keiyodoshi)','counter','noun (common) (futsuumeishi)'],freq_rank:96878},
 {id:2414580,spellings:['草'],readings:['そう'],pos:['noun (common) (futsuumeishi)'],freq_rank:0},
 {id:2414600,spellings:['装'],readings:['そう'],pos:['noun (common) (futsuumeishi)','noun, used as a suffix'],freq_rank:38060},
 {id:2423290,spellings:['荷'],readings:['か'],pos:['counter','suffix'],freq_rank:0},
 {id:2429460,spellings:['菓'],readings:['か'],pos:['counter','noun (common) (futsuumeishi)','suffix'],freq_rank:87305},
 {id:2441300,spellings:[],readings:['ぬ','ん'],pos:['auxiliary verb'],freq_rank:5245},
 {id:2609760,spellings:['走'],readings:['そう'],pos:['suffix'],freq_rank:24525},
 {id:2639080,spellings:['甑'],readings:['こしき','そう'],pos:['noun (common) (futsuumeishi)'],freq_rank:164334},
 {id:2651980,spellings:['香'],readings:['か'],pos:['noun (common) (futsuumeishi)'],freq_rank:68423},
 {id:2681340,spellings:['叢'],readings:['そう'],pos:['noun (common) (futsuumeishi)','noun, used as a suffix'],freq_rank:159194},
 {id:2731770,spellings:[],readings:['ズ','ず'],pos:['suffix'],freq_rank:30975},
 {id:2759530,spellings:[],readings:['ン','うん','ん'],pos:['noun, used as a prefix'],freq_rank:0},
 {id:2783700,spellings:['寝'],readings:['ぬ'],pos:["Nidan verb (lower class) with 'nu' ending (archaic)",'intransitive verb'],freq_rank:152521},
 {id:2815560,spellings:['寡'],readings:['か'],pos:['noun (common) (futsuumeishi)'],freq_rank:0},
 {id:2827787,spellings:['価'],readings:['か'],pos:['counter','noun, used as a suffix'],freq_rank:139949},
 {id:2829645,spellings:[],readings:['ず'],pos:['auxiliary verb'],freq_rank:0},
 {id:2834041,spellings:['駕'],readings:['が'],pos:['noun (common) (futsuumeishi)'],freq_rank:92906},
 {id:2842901,spellings:['華'],readings:['か'],pos:['noun (common) (futsuumeishi)'],freq_rank:176020},
 {id:2843246,spellings:['頭'],readings:['ず'],pos:['noun (common) (futsuumeishi)'],freq_rank:0},
 {id:2843362,spellings:['惣'],readings:['そう'],pos:['noun (common) (futsuumeishi)'],freq_rank:86325},
 {id:2843365,spellings:['疎雨','疏雨','踈雨'],readings:['そう'],pos:['noun (common) (futsuumeishi)'],freq_rank:0},
 {id:2843386,spellings:['奏'],readings:['そう'],pos:['noun (common) (futsuumeishi)'],freq_rank:36000},
 {id:2843387,spellings:['叟'],readings:['そう'],pos:['noun (common) (futsuumeishi)'],freq_rank:145627},
 {id:2843388,spellings:['曹'],readings:['そう'],pos:['noun (common) (futsuumeishi)'],freq_rank:67242},
 {id:2843390,spellings:['葬'],readings:['そう'],pos:['noun (common) (futsuumeishi)','noun, used as a suffix'],freq_rank:56814},
 {id:2843391,spellings:['躁'],readings:['そう'],pos:['noun (common) (futsuumeishi)'],freq_rank:67981},
 {id:2843960,spellings:[],readings:['ん','む'],pos:['auxiliary verb'],freq_rank:0},
 {id:2844158,spellings:['禍'],readings:['か'],pos:['noun (common) (futsuumeishi)','noun, used as a suffix'],freq_rank:211874},
 {id:2844287,spellings:['宗'],readings:['そう'],pos:['noun (common) (futsuumeishi)'],freq_rank:66955},
 {id:2861095,spellings:[],readings:['ぬ'],pos:['auxiliary verb','irregular nu verb'],freq_rank:0},
 {id:2864699,spellings:['痴れる'],readings:['しれる'],pos:['Ichidan verb','intransitive verb'],freq_rank:80849},
 {id:2870322,spellings:[],readings:['んっ','んんっ','んーっ','ん〜っ'],pos:['interjection (kandoushi)'],freq_rank:522},
 {id:2872109,spellings:['お帰りなさいませ'],readings:['おかえりなさいませ'],pos:['expressions (phrases, clauses, etc.)','interjection (kandoushi)'],freq_rank:15687}
];
function words(spec){let at=0;return spec.split(' ').map(piece=>{const [surface,pos,reading,base,normalized]=piece.split('/'),start=at;at+=[...surface].length;
 const grammar=[...pos.split('|'),'*','*','*','*','*'].slice(0,6);
 return {surface,reading,base_form:base||surface,normalized:normalized||base||surface,grammar,pos:grammar[0],start,end:at,pitch:[]};});}
function learning(spec){
 const L=new LocalLearning(path.join(os.tmpdir(),'megulit-long-masen'));L.ready=async()=>{};L.raw=async()=>words(spec);
 L.load=function(){if(this.index)return;this.index=new Map();this.byId=new Map();this.english=new Map();
  for(const e of ENTRIES){this.byId.set(e.id,{definitions:['-'+e.id],...e});for(const k of new Set([...e.spellings,...e.readings]))this.index.set(k,[...(this.index.get(k)||[]),e.id]);}};
 return L;
}
const at=line=>[...line.slice(0,line.indexOf('|'))].length;
/* line, word looked up, first entry of the card, its forms, words of the line */
const LINES=[
 ['said whole',[
  ['|すみませーん。','すみませーん',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['すみませ|ーん。','すみませーん',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['すみませー|ん。','すみませーん',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['|すみませーんっ！','すみませーんっ',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー んっ/感動詞|一般/ンッ ！/補助記号|句点/!/!'],
  ['|すみませぇーーーーんっ！','すみませぇーーーーんっ',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ぇ/補助記号|一般/ェ ーーーー/補助記号|一般/ー/ー んっ/感動詞|一般/ンッ ！/補助記号|句点/!/!'],
  ['|すみませぇん。','すみませぇん',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ぇ/補助記号|一般/ェ ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['|すみませ～ん。','すみませ～ん',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ～/補助記号|一般/~/~ ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['|すみませんっ。','すみませんっ',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます んっ/感動詞|一般/ンッ 。/補助記号|句点/。'],
  ['すみませ|んっ。','すみませんっ',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます んっ/感動詞|一般/ンッ 。/補助記号|句点/。'],
  ['|すみませんー。','すみませんー',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます んー/感動詞|フィラー/ンー 。/補助記号|句点/。'],
  ['|すみませんーーーっ！','すみませんーーーっ',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます んーーーっ/感動詞|一般/ンーッ/んーっ/んっ ！/補助記号|句点/!/!'],
  ['|すみませーん\nお待たせしました。','すみませーん',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/助詞|格助詞/ン お/接頭辞/オ/お/御 待た/動詞|一般|*|*|五段-タ行|未然形-一般/マタ/待つ せ/助動詞|*|*|*|下一段-サ行|連用形-一般/セ/せる し/動詞|非自立可能|*|*|サ行変格|連用形-一般/シ/する/為る まし/助動詞|*|*|*|助動詞-マス|連用形-一般/マシ/ます た/助動詞|*|*|*|助動詞-タ|終止形-一般/タ 。/補助記号|句点/。'],
  ['お待たせして|すみませーん、今行きます。','すみませーん',1295060,'','お/接頭辞/オ/お/御 待た/動詞|一般|*|*|五段-タ行|未然形-一般/マタ/待つ せ/助動詞|*|*|*|下一段-サ行|連用形-一般/セ/せる し/動詞|非自立可能|*|*|サ行変格|連用形-一般/シ/する/為る て/助詞|接続助詞/テ すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 、/補助記号|読点/、 今/名詞|普通名詞|副詞可能/イマ 行き/動詞|非自立可能|*|*|五段-カ行|連用形-一般/イキ/行く ます/助動詞|*|*|*|助動詞-マス|終止形-一般/マス 。/補助記号|句点/。'],
  ['どうも|すみませんっ！','すみませんっ',1295060,'','どう/副詞/ドウ も/助詞|係助詞/モ すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます んっ/感動詞|一般/ンッ ！/補助記号|句点/!/!'],
  ['ほんと|すみませーん。','すみませーん',1295060,'','ほんと/名詞|普通名詞|一般/ホント/ほんと/本当 すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['先輩|すみませーん。','すみませーん',1295060,'','先輩/名詞|普通名詞|一般/センパイ すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['夜分|すみませーんでした。','すみませーんでした',1295060,'た形／过去形','夜分/名詞|普通名詞|一般/ヤブン すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/助詞|準体助詞/ン/ん/の でし/助動詞|*|*|*|助動詞-デス|連用形-一般/デシ/です た/助動詞|*|*|*|助動詞-タ|終止形-一般/タ 。/補助記号|句点/。'],
  ['どうも|すいませーん。','すいませーん',1985560,'','どう/副詞/ドウ も/助詞|係助詞/モ すい/動詞|一般|*|*|五段-マ行|連用形-イ音便/スイ/すむ ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['|すみませ\nーん。','すみませーん',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['|すみませー\nん。','すみませーん',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['|すみませーんけど、通して。','すみませーん',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/助動詞|*|*|*|助動詞-ヌ|終止形-撥音便/ン/ぬ/ず けど/助詞|接続助詞/ケド/けど/けれど 、/補助記号|読点/、 通し/動詞|非自立可能|*|*|五段-サ行|連用形-一般/トオシ/通す て/助詞|接続助詞/テ 。/補助記号|句点/。'],
  ['|すみませーんでした。','すみませーんでした',1295060,'た形／过去形','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/助詞|準体助詞/ン/ん/の でし/助動詞|*|*|*|助動詞-デス|連用形-一般/デシ/です た/助動詞|*|*|*|助動詞-タ|終止形-一般/タ 。/補助記号|句点/。'],
  ['宿題がまだ|すみませーん。','すみませーん',1295070,'礼貌否定形','宿題/名詞|普通名詞|一般/シュクダイ が/助詞|格助詞/ガ まだ/副詞/マダ/まだ/未だ すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['気が|すみませんっ！','気がすみませんっ',1221580,'礼貌否定形','気/名詞|普通名詞|一般/キ が/助詞|格助詞/ガ すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます んっ/感動詞|一般/ンッ ！/補助記号|句点/!/!'],
  ['ただでは|すみませんっ！','すみませんっ',1295070,'礼貌否定形','ただ/名詞|普通名詞|一般/タダ/ただ/只 で/助詞|格助詞/デ は/助詞|係助詞/ハ すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます んっ/感動詞|一般/ンッ ！/補助記号|句点/!/!'],
  ['ただじゃ|すみませんっ！','すみませんっ',1295070,'礼貌否定形','ただ/接続詞/タダ/ただ/唯 じゃ/接続詞/ジャ/じゃ/で すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます んっ/感動詞|一般/ンッ ！/補助記号|句点/!/!'],
  ['では|すみませーん。','すみませーん',1295060,'','で/助詞|格助詞/デ は/助詞|係助詞/ハ すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['これだけで|すみませーん。','すみませーん',1295060,'','これ/代名詞/コレ/これ/此れ だけ/助詞|副助詞/ダケ で/助詞|格助詞/デ すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['タバコは|すいませんっ。','すいませんっ',1295070,'礼貌否定形','タバコ/名詞|普通名詞|一般/タバコ は/助詞|係助詞/ハ すい/動詞|一般|*|*|五段-マ行|連用形-イ音便/スイ/すむ ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます んっ/感動詞|一般/ンッ 。/補助記号|句点/。'],
  ['|すいませーん。','すいませーん',1985560,'','すい/動詞|一般|*|*|五段-マ行|連用形-イ音便/スイ/すむ ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['|すいませんっ。','すいませんっ',1985560,'','すい/動詞|一般|*|*|五段-マ行|連用形-イ音便/スイ/すむ ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます んっ/感動詞|一般/ンッ 。/補助記号|句点/。'],
  ['|済みませーん。','済みませーん',1295060,'','済み/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/済む ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['|分かりませーん。','分かりませーん',1606560,'礼貌否定形','分かり/動詞|一般|*|*|五段-ラ行|連用形-一般/ワカリ/分かる ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['|知りませ～ん。','知りませ～ん',1420470,'礼貌否定形','知り/動詞|一般|*|*|五段-ラ行|連用形-一般/シリ/知る ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ～/補助記号|一般/~/~ ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['誰も|来てませーん。','来てませーん',1547720,'て形·ている形·礼貌否定形','誰/代名詞/ダレ も/助詞|係助詞/モ 来/動詞|非自立可能|*|*|カ行変格|連用形-一般/キ/来る て/助動詞|*|*|*|下一段-タ行|連用形-一般/テ/てる ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['もう|考えられませ～ん。','考えられませ～ん',1281020,'れる／られる形·礼貌否定形','もう/副詞/モウ 考え/動詞|一般|*|*|下一段-ア行|未然形-一般/カンガエ/考える られ/助動詞|*|*|*|助動詞-レル|連用形-一般/ラレ/られる ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ～/補助記号|一般/~/~ ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['|行きませんっ！','行きませんっ',1578850,'礼貌否定形','行き/動詞|非自立可能|*|*|五段-カ行|連用形-一般/イキ/行く ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます んっ/感動詞|一般/ンッ ！/補助記号|句点/!/!'],
  ['何も|してませんーーーっ！','してませんーーーっ',1157170,'て形·ている形·礼貌否定形','何/代名詞/ナン も/助詞|係助詞/モ し/動詞|非自立可能|*|*|サ行変格|連用形-一般/シ/する/為る て/助動詞|*|*|*|下一段-タ行|連用形-一般/テ/てる ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます んーーーっ/感動詞|一般/ンーッ/んーっ/んっ ！/補助記号|句点/!/!'],
  ['|いけませーん。','いけませーん',1612750,'','いけ/動詞|非自立可能|*|*|下一段-カ行|連用形-一般/イケ/いける/行く ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['使っては|いけませんっ。','いけませんっ',1612750,'','使っ/動詞|一般|*|*|五段-ワア行|連用形-促音便/ツカッ/使う て/助詞|接続助詞/テ は/助詞|係助詞/ハ いけ/動詞|非自立可能|*|*|下一段-カ行|連用形-一般/イケ/いける/行く ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます んっ/感動詞|一般/ンッ 。/補助記号|句点/。'],
  ['悪党では|ございませんっ！','ございませんっ',1270350,'礼貌否定形','悪党/名詞|普通名詞|一般/アクトウ で/助詞|格助詞/デ は/助詞|係助詞/ハ ござい/動詞|非自立可能|*|*|五段-ラ行|連用形-イ音便/ゴザイ/ござる/御座る ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます んっ/感動詞|一般/ンッ ！/補助記号|句点/!/!'],
  ['そんなものは|ございませーん。','ございませーん',1270350,'礼貌否定形','そんな/連体詞/ソンナ もの/名詞|普通名詞|サ変可能/モノ/もの/物 は/助詞|係助詞/ハ ござい/動詞|非自立可能|*|*|五段-ラ行|連用形-イ音便/ゴザイ/ござる/御座る ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['誰も|いらっしゃいませんっ。','いらっしゃいませんっ',1000940,'礼貌否定形','誰/代名詞/ダレ も/助詞|係助詞/モ いらっしゃい/動詞|非自立可能|*|*|五段-ラ行|連用形-イ音便/イラッシャイ/いらっしゃる ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます んっ/感動詞|一般/ンッ 。/補助記号|句点/。']
 ]],
 ['as before',[
  ['|すみません。','すみません',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます ん/助動詞|*|*|*|助動詞-ヌ|終止形-撥音便/ン/ぬ/ず 。/補助記号|句点/。'],
  ['|すみませんか。','すみません',1295070,'礼貌否定形','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます ん/助動詞|*|*|*|助動詞-ヌ|終止形-撥音便/ン/ぬ/ず か/助詞|終助詞/カ 。/補助記号|句点/。'],
  ['|すみませ……ん。','すみませ',1295070,'礼貌形','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます …/補助記号|句点/．/. …/補助記号|一般/… ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['|すみませ。んっ？','すみませ',1295070,'礼貌形','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます 。/補助記号|句点/。 んっ/感動詞|一般/ンッ ？/補助記号|句点/?/?'],
  ['|行きません。','行きません',1578850,'礼貌否定形','行き/動詞|非自立可能|*|*|五段-カ行|連用形-一般/イキ/行く ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます ん/助動詞|*|*|*|助動詞-ヌ|終止形-撥音便/ン/ぬ/ず 。/補助記号|句点/。'],
  ['|いらっしゃいませー。','いらっしゃいませ',1000930,'','いらっしゃい/動詞|非自立可能|*|*|五段-ラ行|連用形-イ音便/イラッシャイ/いらっしゃる ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー 。/補助記号|句点/。'],
  ['|いらっしゃいませ～ん。','いらっしゃいませ',1000930,'','いらっしゃい/動詞|非自立可能|*|*|五段-ラ行|連用形-イ音便/イラッシャイ/いらっしゃる ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ～/補助記号|一般/~/~ ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['|おかえりなさいませ～んっ。','おかえりなさいませ',2872109,'','おかえり/感動詞|一般/オカエリ なさい/動詞|非自立可能|*|*|五段-ラ行|連用形-イ音便/ナサイ/なさる/為さる ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ～/補助記号|一般/~/~ んっ/感動詞|一般/ンッ 。/補助記号|句点/。'],
  ['お座り|下さいませ～ん。','下さいませ',1184270,'','お/接頭辞/オ/お/御 座り/動詞|一般|*|*|五段-ラ行|連用形-一般/スワリ/座る 下さい/動詞|非自立可能|*|*|五段-ラ行|連用形-イ音便/クダサイ/下さる ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ～/補助記号|一般/~/~ ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['お座り|くださいませーん。','くださいませ',1184270,'','お/接頭辞/オ/お/御 座り/動詞|一般|*|*|五段-ラ行|連用形-一般/スワリ/座る ください/動詞|非自立可能|*|*|五段-ラ行|連用形-イ音便/クダサイ/くださる/下さる ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['|分かりますーん。','分かります',1606560,'礼貌形','分かり/動詞|一般|*|*|五段-ラ行|連用形-一般/ワカリ/分かる ます/助動詞|*|*|*|助動詞-マス|終止形-一般/マス ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['|行ってらっしゃいませ～ん。','行ってらっしゃいませ',1578850,'礼貌形·命令形','行っ/動詞|非自立可能|*|*|五段-カ行|連用形-促音便/イッ/行く てらっしゃい/助動詞|*|*|*|五段-ラ行|連用形-イ音便/テラッシャイ/てらっしゃる ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ～/補助記号|一般/~/~ ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['昨日は|すみませーんでしたっ。','すみませ',1295060,'命令形','昨日/名詞|普通名詞|副詞可能/キノウ は/助詞|係助詞/ハ すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー んで/接続詞/ンデ/んで/で し/動詞|非自立可能|*|*|サ行変格|連用形-一般/シ/する/為る たっ/助動詞|*|*|*|五段-ラ行|連用形-促音便/タッ/たる 。/補助記号|句点/。'],
  ['昨日は|すみませぇんでしたっ。','すみませ',1295060,'命令形','昨日/名詞|普通名詞|副詞可能/キノウ は/助詞|係助詞/ハ すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ぇ/補助記号|一般/ェ んで/接続詞/ンデ/んで/で し/動詞|非自立可能|*|*|サ行変格|連用形-一般/シ/する/為る たっ/助動詞|*|*|*|五段-ラ行|連用形-促音便/タッ/たる 。/補助記号|句点/。'],
  ['さぼって|すみませんっと神様に謝る。','すみませ',1295060,'','さぼっ/動詞|一般|*|*|五段-ラ行|連用形-促音便/サボッ/さぼる/サボる て/助詞|接続助詞/テ すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます んっと/感動詞|フィラー/ンット/んっと/うんと 神/名詞|普通名詞|一般/カミ 様/接尾辞|名詞的|一般/サマ に/助詞|格助詞/ニ 謝る/動詞|一般|*|*|五段-ラ行|終止形-一般/アヤマル 。/補助記号|句点/。'],
  ['|申し訳ありませ\nん。','申し訳ありません',1612030,'','申し訳/名詞|普通名詞|一般/モウシワケ あり/動詞|非自立可能|*|*|五段-ラ行|連用形-一般/アリ/ある/有る ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます ん/助動詞|*|*|*|助動詞-ヌ|終止形-撥音便/ン/ぬ/ず 。/補助記号|句点/。'],
  ['そうかも|しれませ\nん。','そうかもしれません',2136070,'','そう/副詞/ソウ か/助詞|副助詞/カ も/助詞|係助詞/モ しれ/動詞|一般|*|*|下一段-ラ行|連用形-一般/シレ/しれる/知れる ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます ん/助動詞|*|*|*|助動詞-ヌ|終止形-撥音便/ン/ぬ/ず 。/補助記号|句点/。'],
  ['|知りませ〜ん。','知りませ',1420470,'礼貌形','知り/動詞|一般|*|*|五段-ラ行|連用形-一般/シリ/知る ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます 〜/補助記号|一般/キゴウ ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。']
 ]]
];
for(const [name,lines] of LINES)for(const [line,surface,id,forms,spec] of lines)test(name+': '+line.replace('\n','⏎'),async()=>{
 const found=await learning(spec).request('lookup_at_position',{text:line.replace('|',''),position:at(line)});
 assert.deepEqual([found.surface,found.entries[0].id,found.morphology.forms.join('·')],[surface,id,forms]);
});

test('a break of two characters, and the tokens of an ordinary ません',async()=>{
 const spec=line=>LINES.flatMap(([,lines])=>lines).find(l=>l[0]===line).at(-1);
 const found=await learning(spec('|すみませー\nん。')).request('lookup_at_position',{text:'すみませー\r\nん。',position:0});assert.deepEqual([found.surface,found.entries[0].id],['すみませーん',1295060]);
 const L=learning(''),tokens=words(spec('|行きません。'));L.load();assert.equal(L.groups(tokens)[0].parts.at(-1),tokens[2]);
});
test('the card reads the word to its end',async()=>{
 const found=await learning(LINES[0][1].find(l=>l[0]==='|分かりませーん。').at(-1)).request('lookup_at_position',{text:'分かりませーん。',position:0});assert.equal(found.morphology.reading,'わかりませーん');
});
const word=async line=>{const L=learning(LINES[0][1].find(l=>l[0]===line).at(-1)),text=line.replace('|',''),{start,end,entries}=await L.request('lookup_at_position',{text,position:at(line)});return L.word({text,start,end},entries[0].id);};
for(const [line,said] of [['|すみませーん。','すみませーん'],['すみませー|ん。','すみませーん'],['|すみませぇーーーーんっ！','すみませぇーーーーんっ'],['|すみませんっ。','すみませんっ'],['|済みませーん。','スミマセーン'],['|すみませー\nん。','スミマセー\nン'],['|いけませーん。','いけませーん']])
 test('the speech button says '+said.replace('\n','⏎'),async()=>{const w=await word(line);assert.equal(w.reading,said);assert.equal(w.ambiguous,false);});
test('AivisSpeech is asked for the whole すみませーん',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-long-masen-')),asked=[],wav=Buffer.alloc(48);wav.write('RIFF');wav.write('WAVE',8);
 const mora=text=>({text,vowel:'a',pitch:5}),answer=body=>({ok:true,json:async()=>body,arrayBuffer:async()=>wav});
 const speech=new Speech(dir,async url=>{const u=new URL(url);asked.push(u.pathname+' '+(u.searchParams.get('text')||''));
  return answer(u.pathname==='/speakers'?[{name:'a',styles:[{id:1,name:'n'}]}]:{accent_phrases:[{moras:['ス','ミ','マ','セ','エ','ン'].map(mora),accent:4}]});});
 try{await speech.synthesize(await word('|すみませーん。'),{aivisSpeaker:1});assert.deepEqual(asked,['/speakers ','/audio_query すみませーん','/synthesis ']);}
 finally{fs.rmSync(dir,{recursive:true,force:true});}
});
