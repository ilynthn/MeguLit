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
 {id:1157090,spellings:['為さる','爲さる'],readings:['なさる'],pos:['Godan verb - -aru special class','transitive verb'],freq_rank:1264},
 {id:1157170,spellings:['為る'],readings:['する'],pos:['auxiliary verb','intransitive verb','suffix','suru verb - included','transitive verb'],freq_rank:10},
 {id:1184270,spellings:['下さい'],readings:['ください'],pos:['expressions (phrases, clauses, etc.)'],freq_rank:892},
 {id:1184280,spellings:['下さる'],readings:['くださる'],pos:['Godan verb - -aru special class','transitive verb'],freq_rank:4405},
 {id:1270350,spellings:['御座る','ご座る','厶る'],readings:['ござる'],pos:["Godan verb with 'ru' ending",'auxiliary verb','intransitive verb'],freq_rank:31680},
 {id:1281020,spellings:['考える','勘える','稽える'],readings:['かんがえる'],pos:['Ichidan verb','transitive verb'],freq_rank:100},
 {id:1295060,spellings:['済みません'],readings:['すみません','スミマセン'],pos:['expressions (phrases, clauses, etc.)','interjection (kandoushi)'],freq_rank:897},
 {id:1295070,spellings:['済む','濟む'],readings:['すむ'],pos:["Godan verb with 'mu' ending",'intransitive verb'],freq_rank:763},
 {id:1298670,spellings:['刷る','摺る'],readings:['する'],pos:["Godan verb with 'ru' ending",'transitive verb'],freq_rank:34248},
 {id:1334040,spellings:['住む'],readings:['すむ'],pos:["Godan verb with 'mu' ending",'intransitive verb'],freq_rank:999},
 {id:1373680,spellings:['澄む','清む'],readings:['すむ'],pos:["Godan verb with 'mu' ending",'intransitive verb'],freq_rank:4745},
 {id:1375610,spellings:['成る','為る'],readings:['なる'],pos:["Godan verb with 'ru' ending",'auxiliary verb','intransitive verb'],freq_rank:20},
 {id:1420470,spellings:['知る','識る'],readings:['しる'],pos:["Godan verb with 'ru' ending",'transitive verb'],freq_rank:92},
 {id:1547720,spellings:['来る','來る'],readings:['くる','クる'],pos:['Kuru verb - special class','auxiliary verb','intransitive verb'],freq_rank:75},
 {id:1567440,spellings:['掏る'],readings:['する','スる'],pos:["Godan verb with 'ru' ending",'transitive verb'],freq_rank:111009},
 {id:1578850,spellings:['行く','往く'],readings:['いく','ゆく','イク'],pos:['Godan verb - Iku/Yuku special class','auxiliary verb','intransitive verb'],freq_rank:65},
 {id:1581900,spellings:['剃る'],readings:['そる','する'],pos:["Godan verb with 'ru' ending",'transitive verb'],freq_rank:21245},
 {id:1587190,spellings:['生ける','活ける'],readings:['いける'],pos:['Ichidan verb','noun or verb acting prenominally','transitive verb'],freq_rank:20845},
 {id:1591270,spellings:['来る','来たる'],readings:['きたる'],pos:["Godan verb with 'ru' ending",'intransitive verb','pre-noun adjectival (rentaishi)'],freq_rank:17425},
 {id:1595910,spellings:['擦る','擂る','摩る','磨る'],readings:['する'],pos:["Godan verb with 'ru' ending",'transitive verb'],freq_rank:2134},
 {id:1606560,spellings:['分かる','解る','判る','分る','理解る'],readings:['わかる'],pos:["Godan verb with 'ru' ending",'interjection (kandoushi)','intransitive verb'],freq_rank:62},
 {id:1607150,spellings:[],readings:['ー'],pos:['unclassified'],freq_rank:0},
 {id:1612750,spellings:['行けません'],readings:['いけません'],pos:['expressions (phrases, clauses, etc.)'],freq_rank:2275},
 {id:1612780,spellings:['お帰り','御帰り'],readings:['おかえり'],pos:['interjection (kandoushi)','noun (common) (futsuumeishi)'],freq_rank:4319},
 {id:1631370,spellings:['行ける'],readings:['いける','イケる'],pos:['Ichidan verb','intransitive verb'],freq_rank:1710},
 {id:1887210,spellings:['棲む','栖む'],readings:['すむ'],pos:["Godan verb with 'mu' ending",'intransitive verb'],freq_rank:18578},
 {id:1985560,spellings:[],readings:['すいません','すんません','スイマセン','スンマセン','すぃません'],pos:['expressions (phrases, clauses, etc.)'],freq_rank:4161},
 {id:2035430,spellings:['埋ける'],readings:['いける'],pos:['Ichidan verb','transitive verb'],freq_rank:0},
 {id:2056740,spellings:['模する','摸する'],readings:['もする'],pos:['suru verb - special class','transitive verb'],freq_rank:10201},
 {id:2139720,spellings:[],readings:['ん'],pos:['interjection (kandoushi)','particle'],freq_rank:16},
 {id:2441300,spellings:[],readings:['ぬ','ん'],pos:['auxiliary verb'],freq_rank:5245},
 {id:2759530,spellings:[],readings:['ン','うん','ん'],pos:['noun, used as a prefix'],freq_rank:0},
 {id:2843960,spellings:[],readings:['ん','む'],pos:['auxiliary verb'],freq_rank:0},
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
  ['|すみませ〜ん。','すみませ〜ん',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます 〜/補助記号|一般/キゴウ ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['|すみませんっ。','すみませんっ',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます んっ/感動詞|一般/ンッ 。/補助記号|句点/。'],
  ['すみませ|んっ。','すみませんっ',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます んっ/感動詞|一般/ンッ 。/補助記号|句点/。'],
  ['|すみませんー。','すみませんー',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます んー/感動詞|フィラー/ンー 。/補助記号|句点/。'],
  ['|すみませんーーーっ！','すみませんーーーっ',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|未然形-一般/マセ/ます んーーーっ/感動詞|一般/ンーッ/んーっ/んっ ！/補助記号|句点/!/!'],
  ['|すみませーん\nお待たせしました。','すみませーん',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/助詞|格助詞/ン お/接頭辞/オ/お/御 待た/動詞|一般|*|*|五段-タ行|未然形-一般/マタ/待つ せ/助動詞|*|*|*|下一段-サ行|連用形-一般/セ/せる し/動詞|非自立可能|*|*|サ行変格|連用形-一般/シ/する/為る まし/助動詞|*|*|*|助動詞-マス|連用形-一般/マシ/ます た/助動詞|*|*|*|助動詞-タ|終止形-一般/タ 。/補助記号|句点/。'],
  ['お待たせして|すみませーん、今行きます。','すみませーん',1295060,'','お/接頭辞/オ/お/御 待た/動詞|一般|*|*|五段-タ行|未然形-一般/マタ/待つ せ/助動詞|*|*|*|下一段-サ行|連用形-一般/セ/せる し/動詞|非自立可能|*|*|サ行変格|連用形-一般/シ/する/為る て/助詞|接続助詞/テ すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 、/補助記号|読点/、 今/名詞|普通名詞|副詞可能/イマ 行き/動詞|非自立可能|*|*|五段-カ行|連用形-一般/イキ/行く ます/助動詞|*|*|*|助動詞-マス|終止形-一般/マス 。/補助記号|句点/。'],
  ['|すみませ\nーん。','すみませ\nーん',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['|すみませー\nん。','すみませー\nん',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
  ['|すみませーんけど、通して。','すみませーん',1295060,'','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/助動詞|*|*|*|助動詞-ヌ|終止形-撥音便/ン/ぬ/ず けど/助詞|接続助詞/ケド/けど/けれど 、/補助記号|読点/、 通し/動詞|非自立可能|*|*|五段-サ行|連用形-一般/トオシ/通す て/助詞|接続助詞/テ 。/補助記号|句点/。'],
  ['|すみませーんでした。','すみませーんでした',1295060,'た形／过去形','すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/助詞|準体助詞/ン/ん/の でし/助動詞|*|*|*|助動詞-デス|連用形-一般/デシ/です た/助動詞|*|*|*|助動詞-タ|終止形-一般/タ 。/補助記号|句点/。'],
  ['宿題がまだ|すみませーん。','すみませーん',1295070,'礼貌否定形','宿題/名詞|普通名詞|一般/シュクダイ が/助詞|格助詞/ガ まだ/副詞/マダ/まだ/未だ すみ/動詞|一般|*|*|五段-マ行|連用形-一般/スミ/すむ ませ/助動詞|*|*|*|助動詞-マス|命令形/マセ/ます ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。'],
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
  ['|分かりますーん。','分かります',1606560,'礼貌形','分かり/動詞|一般|*|*|五段-ラ行|連用形-一般/ワカリ/分かる ます/助動詞|*|*|*|助動詞-マス|終止形-一般/マス ー/補助記号|一般/ー ん/感動詞|一般/ン/ん/んっ 。/補助記号|句点/。']
 ]]
];
for(const [name,lines] of LINES)for(const [line,surface,id,forms,spec] of lines)test(name+': '+line.replace('\n','⏎'),async()=>{
 const found=await learning(spec).request('lookup_at_position',{text:line.replace('|',''),position:at(line)});
 assert.deepEqual([found.surface,found.entries[0].id,found.morphology.forms.join('·')],[surface,id,forms]);
});

test('a break of two characters, and the tokens of an ordinary ません',async()=>{
 const spec=line=>LINES.flatMap(([,lines])=>lines).find(l=>l[0]===line).at(-1);
 const found=await learning(spec('|すみませー\nん。')).request('lookup_at_position',{text:'すみませー\r\nん。',position:0});assert.deepEqual([found.surface,found.entries[0].id],['すみませー\r\nん',1295060]);
 const L=learning(''),tokens=words(spec('|行きません。'));L.load();assert.equal(L.groups(tokens)[0].parts.at(-1),tokens[2]);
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
