'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),{createInterface}=require('node:readline');
const {defaultReadingResolver}=require('./reading.cjs');
const {kana,contextual}=require('./furigana.js');
const {numberTokens}=require('./counter-reading.cjs');
const {nameTokens}=require('./name-reading.cjs');
const {contextReadings,dayAndWa}=require('./context-reading.cjs');
const {withSense,senseFirst}=require('./particle-sense.cjs');
const {modernTokens}=require('./old-kana.cjs');
const {readingsIn,gameTokens,unknownNames}=require('./game-reading.cjs');
const {InstallProgress}=require('./install-progress.cjs');
const {conjugation}=require('./morphology.cjs');
const {definitionGroups}=require('./definitions.cjs');
const {writtenForms}=require('./written-forms.cjs');
const Colloquial=require('./colloquial.cjs');
const tags={ 'Ichidan verb':'一段动词（二类动词）','transitive verb':'他动词','intransitive verb':'自动词','noun (common) (futsuumeishi)':'名词','pronoun':'代词','particle':'助词','auxiliary verb':'助动词','auxiliary':'助动词','adverb (fukushi)':'副词','adjective (keiyoushi)':'い形容词','adjectival nouns or quasi-adjectives (keiyodoshi)':'な形容词／形容动词','expressions (phrases, clauses, etc.)':'惯用表达／短语','pre-noun adjectival (rentaishi)':'连体词','conjunction':'接续词','interjection (kandoushi)':'感叹词','suffix':'接尾词','prefix':'接头词','counter':'量词','noun, used as a suffix':'名词（接尾用法）','unclassified':'未分类'};
function chinesePos(tag){
 if(tags[tag])return tags[tag];
 if(/Godan verb/i.test(tag)){const end=/with ['"]?([^'",]+)['"]? ending/i.exec(tag);return '五段动词（一类动词）'+(end?' · '+end[1]+'结尾':'');}
 if(/suru verb/i.test(tag))return 'サ变动词（三类动词）';if(/Kuru verb/i.test(tag))return 'カ变动词（三类动词）';
 if(/Ichidan/i.test(tag))return '一段动词（二类动词）';
 if(/Nidan/.test(tag))return (/upper class/.test(tag)?'上二段动词':'下二段动词')+'（古语）';if(/Yodan/.test(tag))return '四段动词（古语）';
 const extra={"'ku' adjective (archaic)":'ク活用形容词（古语）',"'shiku' adjective (archaic)":'シク活用形容词（古语）',"'taru' adjective":'タリ形容动词','adjective (keiyoushi) - yoi/ii class':'い形容词（良い／いい特殊型）','adverb taking the \'to\' particle':'副词（可接と）','archaic/formal form of na-adjective':'な形容词（古语／正式形式）','auxiliary adjective':'补助形容词','copula':'断定助动词','irregular nu verb':'ナ变动词（古语）','irregular ru verb, plain form ends with -ri':'ラ变动词（古语）','noun or participle which takes the aux. verb suru':'名词／サ变动词','noun or verb acting prenominally':'连体用名词／动词','noun, used as a prefix':'名词（接头用法）',"nouns which may take the genitive case particle 'no'":'名词（可接の）','numeric':'数词','su verb - precursor to the modern suru':'サ变动词（す，古语）','verb unspecified':'动词（类别未指定）'};
 return extra[tag]||tag;
}
/* The dictionary-form reading of an inflected token, from its own reading: 止め とめ + 止める is とめる, 潜っ もぐっ + 潜る is もぐる */
const OKURIGANA=/[ぁ-ゖ]*$/u;
function baseReading(token){
 const said=kana(token.reading||''),surface=kana((token.parts?.[0]||token).surface||''),base=kana(token.derived_from||token.base_form||''),tail=surface.match(OKURIGANA)[0];
 return said.slice(0,said.length-tail.length)+base.match(OKURIGANA)[0];
}
/* An Anki card is headed by the dictionary form, so its reading is that form's: 大きく is 大きい おおきい, 気に入った 気に入る きにいる. The tokenizer's own lexeme
   says it (弾けない ひけない: 弾ける ひける, whatever entry heads the card), else the reading of an entry spelled so that the word was said with, up to its kana ending
   (開いた あいた: あく, not ひらく; 息を吐いた いきをはいた: いきをはく, not the いきをつく of the first entry). '' when neither does. */
const ownLexeme=(lexeme,base)=>lexeme?.base===base?kana(lexeme.reading):lexeme&&lexeme.base+'する'===base?kana(lexeme.reading)+'する':'';
function dictionaryReading(base,said,entries,lexeme){
 if(/^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(base))return base;
 const own=ownLexeme(lexeme,base);if(own)return own;
 const start=kana(said).replace(/^[^ぁ-ゖ]+/u,''),ending=/(?<!出)来る$/.test(base)?'くる':base.match(OKURIGANA)[0]; // 迎えに来て is むかえにきて
 const read=entries.flatMap(e=>e.readings.map(r=>kana(r)+(e.spellings.includes(base)?'':'する'))).filter(r=>r.endsWith(ending)&&start.startsWith(r.slice(0,r.length-ending.length)));
 return read.sort((a,b)=>b.length-a.length)[0]||''; // 裾を摘んだ is つまむ, not つむ
}
/* 持たす → 持つ, 行かす → 行く, 食べさす → 食べる; listed(key, class) says whether JMdict has key as a verb of that class */
const A_ROW={'わ':'う','か':'く','が':'ぐ','さ':'す','た':'つ','な':'ぬ','ば':'ぶ','ま':'む','ら':'る'};
const GODAN_ROW={'う':'ワア行','く':'カ行','ぐ':'ガ行','す':'サ行','つ':'タ行','ぬ':'ナ行','ぶ':'バ行','む':'マ行','る':'ラ行'};
function causativeRoot(base,listed){
 const chars=[...base],end=A_ROW[chars.at(-2)];if(chars.at(-1)!=='す'||!end)return '';
 const head=chars.slice(0,-2).join('');if(listed(head+end,'Godan verb'))return head+end;
 return chars.at(-2)==='さ'&&listed(head+'る','Ichidan verb')?head+'る':'';
}
/* Several words in kana are looked up as one word only where the dictionary means those words. The particles and auxiliaries among them
   show it: they are written in its spelling too (すぐ and に in 直ぐに, なに and か in 何か), or the entry is a phrase of them (のに, かもしれない).
   Otherwise it only sounds alike: は and どう of 俺はどうすれば is not 波動, さん and が not 山河, な, の and か not 七日. */
const CLOSED=new Set(['助詞','助動詞']),PHRASE=/^(?:expressions|conjunction|particle|auxiliary|copula)/,PHRASES=new Set(['つつある','つつも','ともすれば','でもある','じゃーね','あっての']);
const closedWord=t=>CLOSED.has(t.pos)||t.grammar?.[1]==='助動詞語幹';
/* those also written in kanji: これだけ 此れ丈, それほど 其れ程 */
const SMALL_KANJI={だけ:'丈',ほど:'程',ぐらい:'位',くらい:'位',まで:'迄',よう:'様',ばかり:'許り',きり:'切り',っきり:'っ切り',そう:'然う',どう:'如何'};
/* すみません is sorry, not 済む (to end) in the negative: words JMdict lists as they are inflected and that no longer mean what their verb or
   adjective does, by JMdict entry. The verb's own entries follow on the card. */
const LISTED=new Map(Object.entries({1295060:'すみません 済みません すみませ',1985560:'すいません',1610020:'すまない',2083600:'すまん',2853982:'すまぬ',
 1000730:'いけない いけん',1612750:'いけません',2829697:'いかん',1000230:'あかん',1959910:'そら',1008190:'つまらない 詰まらない',2256180:'つまらん',2450680:'つまんない',1184360:'くだらない 下らない',2175080:'くだらん 下らん',
 1211340:'たまらない 堪らない たまんない たまりません 堪りません',2829689:'たまらん 堪らん',1866610:'かまわない 構わない かまわん 構わん',1279670:'かまいません 構いません',2827068:'信じられない 信じられません 信じられん 信じらんない',1384940:'きれない きれません',
 1625780:'はじめまして',1184270:'ください 下さい くださいませ 下さいませ くださいまし 下さいまし',1000930:'いらっしゃいませ',1928670:'だろう だろ',1008420:'でしょう でしょ',1009470:'なら ならば',1007400:'だったら',2840820:'でしたら',
 2272830:'すごく 凄く',2725230:'すっごく',1218370:'危うく あやうく',1309460:'思わず',
 2059630:'ついてくる ついて来る',1495580:'ついていく ついて行く',1012790:'やってくる やって来る',1005600:'しまった',1302050:'まいった 参った',2016840:'やった やったー やったぁ',2002810:'う うぅ うう ううう ううっ'}).flatMap(([id,forms])=>forms.split(' ').map(form=>[form,Number(id)]))); // う……, a groan, is listed as うっ
const FOLLOWED=/(?:さん|ちゃん|くん|君|様|たち|達|先輩|先生|後|あと|後ろ|みんな)$/;
const HERE=/^(?:[こそど]こ|あそこ|こっち|こちら|町|街|村|家|部屋|店|学校|学園|教室|島|駅)$/,FAR=/^(?:どこ|遠く|町|街|村|国|海|山)$/;
const CLOGGED=/^(?:掃除|鼻|喉|のど|息|胸|血管|排水|パイプ|トイレ|差|ゴミ|ごみ|許可|判決|命令|罰|熱|腹|山)$/; // what is blocked (詰まる) or comes down (下る)
const STAINS=/^(?:嘘|匂い|臭い|傷|汚れ|泥|癖|力|自信)$/; // 俺についてきた嘘: stuck to me
const DOOR=/^(?:[開閉鍵扉窓戸蓋門瓶箱錠]|ドア|かぎ|ノブ|ロック)/;
const CUP=/^(?:口|クチ)$/;
const BAD=/^(?:もの|物|遊び|気持ち|考え|想像|妄想|行為|関係)$/; // いけない遊び
/* the words before, as 学校/名詞 に/格助詞, and those that say where or how one goes: どこにもいけない, 歩いていけない, but not 本当に, なのに */
const classed=prev=>prev.map(t=>t.surface.replace(/\s/g,'')+'/'+(t.pos==='助詞'?t.grammar?.[1]:t.pos)).join(' ');
const ALSO='(?: (?:は|も|で|じゃ|だ|って|さえ|すら|しか)\\/\\S+)*(?: \\S+\\/副詞| 、\\/補助記号)*$',RIDES='バス|車|タクシー|新幹線|船|飛行機|バイク|徒歩|歩き';
const GOING=new RegExp(`(?: (?:(?<!(?:^| )(?:本当|ほんと|ほんま|絶対|さすが|流石|の)\\/\\S+ )に|へ|から)\\/格助詞|まで\\/副助詞|(?:${RIDES})\\/\\S+ (?:で\\/格助詞|じゃ\\/\\S+))${ALSO}|[てで]\\/動詞$`);
const DULL=/^(?:話|こと|事|もの|物|モノ|奴|やつ|ヤツ|冗談|ギャグ|嘘|質問|理由|人生|人間|男|女|ネタ|用事|真似|意地|喧嘩|毎日|日常|世界|授業|映画|本|番組|小説|ゲーム|仕事)$/;
const isTwice=([after,next])=>/^[はも]$/.test(after?.surface)&&/^(?:ない|無い)$/.test(next?.base_form); // いけなくもない
/* Whether the words around say it is the listed word. Most of these forms are the verb's own in another sentence (気がすまない, 許可が下らない, そこまではいけない,
   お金がたまらない, 俺に構わない), so each needs a sign of its own; where there is none, the verb stays first. Only いけない is no good unless something says one cannot go, as 今日 in 今日はいけない. */
function listedAs(form,{pos,prev,rest,drawn}){
 const [after,next,third]=rest;
 const mark=t=>!t||t.pos==='補助記号',before=prev.at(-1),prior=prev.at(-2),then=after?.surface,person=t=>!!t&&(FOLLOWED.test(t.surface)||t.pos==='代名詞'&&!/(?:こ|っち|ちら)$/.test(t.surface)||t.grammar?.[2]==='人名');
 const clause=prev.slice(prev.findLastIndex(mark)+1),lead=clause.map(t=>t.surface).join(''),said=before?.pos==='助詞'?before.surface:''; // what comes before it since the last mark
 const text=prev.map(t=>t.surface).join(''),earlier=text.slice(0,text.length-lead.length),last=prev.findLast(t=>!mark(t)),asked=/[？?]/.test(earlier.replace(/^\s*(?:え|何)[？?]/,'')); // 宿題は？ やった, but え？ いけない
 const answers=prev.some((t,k)=>/[「『]/.test(t.surface)&&/[」』]/.test(prev[k-1]?.surface)); // 「剣はどうした」「しまった」: put away
 const opens=!answers&&(!before||/[「『。！？!?]$|^ああ$/.test(before.surface)||last?.pos==='感動詞'||prev.every(mark)),bare=clause.every(t=>/^(?:副詞|連体詞|感動詞)$/.test(t.pos));
 const cried=opens&&(mark(after)&&!/^[？?]/.test(then)||/^(?:いけない|いかん|な[あぁ]?|ね[えぇ]?|ぞ|わ)$/.test(then)),joined=t=>/[てで]$/.test(t?.surface)&&!/^(?:助詞|名詞|副詞)$/.test(t.pos);
 if(/^(?:しまった|まいった|参った|やった[ーぁ]?)$/.test(form))return cried&&!asked&&!(then==='ぞ'&&/^[ま参]/.test(form))&&!/^(?:うん|はい|ええ|いや|ああ)$/.test(prior?.surface)&&!(form==='やった'&&/^(?:な|わ)/.test(then)); // しまった！, but 箱にしまった and うん、やった
 if(form==='はじめまして')return !clause.length&&!earlier.endsWith('を、');
 if(!clause.length&&(/^(?:堪|す[まみ]|つま|詰ま|下ら|くだら|たま|思わ)/.test(form)&&(last?.surface==='を'||last?.surface==='が'&&last.grammar?.[1]==='格助詞'||/.(?:では|じゃ)$|(?:だけ|ただ|[こそ]れ|一度)で$|そうは$/.test(earlier.replace(/[、…]+$/,'')))||/^す/.test(form)&&/(?:な(?:いと|ければ|きゃ|くては|くちゃ)|(?:(?<!と)て|[んい]で)も|まだ|気は)[、…]+$/.test(earlier)))return false; // 気が、すまない, ただでは……すまない: as without the comma
 const denied=/^[はも]$/.test(next?.surface)&&/^(?:ない|無い|ありません)$/.test(third?.surface); // いけないことはない
 const so=/^(?:もう)?$/.test(lead)&&after?.pos!=='名詞'&&/(?:から|ので|[ただな]ら|ば)[、…]+$/.test(earlier); // 掃除したから、もう詰まらない: does not clog
 if(/^[す済]/.test(form)&&!/^すっ?ご/.test(form)){ // 気がすまない, 宿題がまだすみません, 払わないですみませんか: is not over
  if(form==='すみませ')return /^(?:[ーぇ]|んっ)/.test(then); // すみませーんでしたっ, すみませんっと謝る: ん is no word of its own there
  const smokes=/^すい/.test(form)&&prev.some(t=>/^(?:タバコ|たばこ|煙草|お?腹|おなか)$/.test(t.surface)); // タバコは、すいません
  const left=/まだ\/副詞(?:(?: \S+\/(?:名詞|接頭辞|接尾辞))+ [がはも]\/助詞)?$/.test(clause.map(t=>t.surface+'/'+t.pos).join(' '))||/(?:ただ|タダ|冗談|無事|遊び|笑い事|怪我|だけ|まま)(?:では|じゃ)$/.test(lead); // まだ宿題がすみませんっ, not まだお仕事中すみませんっ
  if(drawn&&form[0]==='す'&&!smokes&&!left)return true; // どうもすみませんっ, 先輩すみませーん; not ただではすみませんっ
  if(then==='か'||clause.some(t=>/^(?:まだ|もう|ただ)$/.test(t.surface))||smokes)return false;
  return bare||/(?:本当に|ほんとに|急に|いつも|何度も|^では|こちらこそ|[こそ]れは|すまん|すま?[みい]ません)$/.test(lead)||joined(before)&&!/(?:ないで|謝(?:っ|らなく)て)$/.test(lead)&&(after?.pos!=='名詞'||then==='こと')||/(?:時間|時|とき|ところ|とこ|夜分|最中)に$|(?:ところ|とこ|中)$|(?:先日|先程|先ほど|さっき|昨日|昨夜|この前|この間)は$/.test(lead);
 }
 if(/^(?:かま|構)/.test(form)){ // 俺に構わない, 俺には構わなくていい: leaves alone
  if(/^[てで]$/.test(then)&&!/^す/.test(next?.surface))return false; // 泣いても構わないで行った
  if(/(?:[てで]も|って)$/.test(lead))return true;
  if(/^(?:ほう|方)$/.test(then)||after?.base_form==='なる'||then==='と'&&mark(next)||/で、$/.test(earlier))return false;
  return opens||joined(before)&&before.pos!=='形容詞'||prior?.grammar?.[1]==='準体助詞'||/[こそ]れ[はで]$|そりゃ$/.test(lead)||/^(?:俺|オレ|おれ|私|わたし|あたし|僕|ぼく|ボク|うち|こっち)(?:は|も|なら)$/.test(lead)||/(?<!に[はも]?|[をが])(?:別に|べつに|全然|ぜんぜん|全く|まったく|一向に|もちろん|勿論)$/.test(lead);
 }
 if(form==='そら')return pos!=='名詞'&&mark(before)&&!(after?.pos==='助詞'&&!/^[なねよ]$/.test(after.surface)||/^(?:助動詞|接尾辞)$/.test(after?.pos)); // そら、見ろ, そら大変だ (それは), not そらが青い, そらちゃん
 if(form==='あかん'){ // 鍵閉めんとあかん, もうあかん, それはあかんて, not ドアがあかん, なんであかんのや、この扉, ここあかんわ、鍵かかってる
  const [of,by]=[,,...before?.surface==='、'?prev.slice(0,-1):prev].slice(-2),predicate=t=>/^(?:動詞|形容詞|助動詞)$/.test(t?.pos);
  if(predicate(by)&&(/(?:なきゃ|なければ)$/.test(by.surface)||/[ただ]ら$/.test(by.surface)&&after?.surface!=='た')||by?.surface==='と'&&predicate(of)&&/(?:ん|ない)$/.test(of.surface)||by?.surface==='は'&&joined(of)||/^(?:ちゃ|じゃ)$/.test(by?.surface))return true; // 開けようとしたらあかんかった: did not open
  const sentence=prev.slice(prev.findLastIndex(t=>/^(?:句点|括弧閉)$/.test(t.grammar?.[1]))+1),stop=rest.findIndex(t=>mark(t)&&t.surface!=='、'),line=stop<0?rest:rest.slice(0,stop),tail=line.slice(line.findIndex(mark)>>>0);
  if((tail.length>1?tail:[...prev,...rest]).some(t=>DOOR.test(t.normalized)||DOOR.test(t.surface)))return false; // 開けてみた。あかん。, but 「ドア開けて」あかん、寒い
  if((tail[1]?.pos==='連体詞'||!/もう/.test(lead))&&tail.at(-1)?.pos==='名詞'||/^[はが]$/.test(tail.at(-1)?.surface))sentence.push(...tail.filter(t=>t.pos==='名詞')); // なんであかんのや、引き出し, not もうあかん、限界
  return sentence.every(t=>mark(t)||person(t)&&t.surface!=='チャック'||/^(?:副詞|感動詞|接続詞|代名詞|助詞)$/.test(t.pos)||t.grammar?.[2]==='副詞可能'||/^(?:ほんま|ほんと|本当)$/.test(t.surface));
 }
 const forbids=()=>{ // 学校にいけない, 生きてはいけない, そこまではいけない: cannot
  if(cried&&!asked&&!prev.some(t=>/^行/.test(t.base_form))&&!/無理|ごめん|用事|仕事|予定|忙し|嫌だ|断|[はも]いかん/.test(earlier)||/(?:[こそ]れ|まま)では$|[こそ]れは$|[こそ]りゃ$|(?:なきゃ|なければ|なけりゃ|なくちゃ|ねば)$|(?:の|何|なに)が$|(?:[こそ]う|ああ)いうのは$/.test(lead)||before?.grammar?.[1]==='接続助詞'&&said==='と')return true;
  if(/^(?:こと|子)$/.test(then)&&(!clause.length||before.pos==='連体詞'))return !denied;
  if(/(?:生き|暮らし|生活し|養っ|置い|連れ|つい|残し|持っ)(?:て|ちゃ)|だけで|うまく|仲良く|(?:と[はも]?|人では?|なしでは?)やっ(?:て|ちゃ)/.test(lead)||/給料|収入|稼|年金|いないと、/.test(text)||then==='距離')return false;
  return said==='は'&&joined(prior)||before?.surface==='ては'||/(?:ちゃ|じゃ)$/.test(lead)&&[before,prior].some(t=>t?.pos==='動詞');
 };
 if(form==='いかん')return forbids();
 if(/^いけ/.test(form)){ // no good, unless the line says where, how or why one cannot go; 行ける, to do well, is neither
  if(pos==='名詞'||CUP.test(then)||drinks(prev))return false; // 意見, いけない口, お酒はいけない: cannot drink, or no good
  if(forbids())return true;
  if(isTwice(rest))return false; // いけなくもない: is not bad, but 食べちゃいけなくはない
  const said=classed(prev),ahead=rest.map(t=>t.surface).join(''),noun=prev.findLast(t=>!/^(?:助詞|副詞|補助記号)$/.test(t.pos)),goes=GOING.test(said)&&!/(?:しまっ|ちゃっ|じゃっ|なっ|[す過]ぎ)て\/動詞$/.test(said); // いじめたくなっていけない
  if(BAD.test(after?.suru_noun?.surface||then)&&!/(?:やっ|生き)て\/動詞$/.test(said))return true; // not うまくやっていけないものか
  if(/^(?:こと|事(?!\p{Script=Han}))/u.test(ahead))return !denied&&(!goes||/^..?を?(?:し|する)/.test(ahead)||person(noun)||noun?.grammar?.[2]==='副詞可能'); // 妹にいけないことをする, 兄さんにいけないこと, 夜にいけないこと, not 学校にいけないこと
  const refused=/(?:無理|ごめん|用事|仕事|予定|忙し|断)[^、]*$|(?:無理|ごめん)、$/.test(earlier)||!/^[！!]/.test(then)&&(/行(?!くな)[^、]*$/.test(earlier)&&prev.some(t=>/^行/.test(t.base_form))||/来た(?:い|かった)|(?:来(?:ら?れ)?(?:る|ない)|飲み会)\p{L}*[？?]/u.test(earlier)); // ごめん。いけない, 来られる？ いけない
  return !(goes||then==='距離'||after?.base_form==='なる'||/^て、?(?:ごめん|すま|すみ|申し訳|残念)/.test(ahead)
   ||/(?:(?:一|二|ひと|ふた|独)[人り]|自分)\/\S+ (?:で\/格助詞|じゃ\/\S+)(?: は\/係助詞)?(?: 、\/\S+)?$|(?:名詞|接尾辞) と\/格助詞(?: は\/係助詞)?$|うまく\/形容詞$|忙しくて\/形容詞$/.test(said) // 一人でいけない, 友達といけない
   ||/(?:学校|会社|仕事|バイト|部活|病院|トイレ|デート|旅行|パーティー|飲み会|祭り|海|プール)\/\S+(?: 、\/\S+)?$|(?:今夜|今晩|今週|来週|週末|日曜|土曜|当分|日)\/\S+(?: [はも]\/係助詞)?(?: 、\/\S+)?$|今\/\S+$/.test(said)||/[行い]き(?:たくても|た(?:い|かった)(?:んだ)?(?:のに|けど|が))、?$/.test(text)
   ||/(?:生き|暮らし|生活し|養っ|連れ|(?:に[はも]?|とても)つい)(?:ては|ちゃ)$|(?:と[はも]?|人では?|なしでは?|うまく|仲良く|いないと、)やっては$|てしか$/.test(text)||/(?:だけで|給料|収入|稼|年金).*(?:食べ|食っ)ては$/.test(text)||/を(?:置い|残し)ては$/.test(lead)&&prev.some((t,k)=>/^(?:置い|残し)て/.test(t.surface)&&(person(prev[k-2])||/^(?:人|子供|家族|恋人|仲間)$/.test(prev[k-2]?.surface)))
   ||!lead&&then!=='、'&&(mark(after)||/^[なねぞわよのん]/.test(then))&&!/^…*いけ/.test(ahead)&&refused&&!/(?:な(?:きゃ|ければ|けりゃ)|ねば|[いん]と|ちゃ|ては|たら)…*$/.test(earlier)); // not 行かなきゃ…いけない
 }
 if(/^信じ/.test(form))return cried||opens&&/^(?:こと|事|もの|物|話|光景|思い|気持ち|出来事|顔|ほど|くらい|ぐらい)$/.test(then)||/(?<!こ)とは$/.test(lead)||said==='なんて'&&/^(?:動詞|助動詞|形容詞)$/.test(prior?.pos); // 君が, 君なんて信じられない: do not trust you
 if(/^(?:つま|詰ま|くだ|下ら)/.test(form)&&!/^くださ/.test(form)){
  if(said==='を'||/^(?:よう|ため|うち|で)/.test(then)||so||!lead&&/^[はも]$/.test(last?.surface)&&!DULL.test(prev.at(-3)?.surface)&&!person(prev.at(-3))||said==='が'&&prior?.pos==='名詞'&&!DULL.test(prior.surface)&&!person(prior)||[...prev,after].some(t=>CLOGGED.test(t?.surface)||t?.grammar?.[1]==='数詞'))return false;
  return bare&&!/(?:なかなか|もう)$/.test(lead)||after?.pos==='名詞'&&(DULL.test(then)||before.pos!=='助詞')||(DULL.test(prior?.surface)||prior?.grammar?.[1]==='準体助詞');
 }
 if(/^(?:たま|堪)/.test(form))return /^(?:もう|本当に|ほんとに?|実に)?$/.test(lead)&&!/金|ポイント|ストレス|疲れ|水|[貯溜]/.test(text+rest.map(t=>t.surface).join(''))&&!so||joined(before)||said==='は'&&joined(prior)||/(?:ちゃ|じゃ)$/.test(lead)&&[before,prior].some(t=>t?.pos==='動詞'); // お金がたまらない: does not pile up
 if(form==='思わず')return !/^(?:に|とも)$/.test(then)&&!/(?:と[はも]?|って|なんて)[、…]+$/.test(earlier)&&(bare&&!/(?:そう|特に|さほど|全然|全く|あまり|あんまり|大して|たいして|ちっとも)$/.test(lead)||joined(before)||/^[はもが]$/.test(said)&&person(prior)&&!/^[何誰]$/.test(prior.surface)); // そうは思わず, 疑問に思わず, 別に思わず: did not think
 const led=after?.base_form==='た'?next:after;
 if(/^ついて/.test(form))return ![...prev,next].some(t=>STAINS.test(t?.surface))&&(opens&&then!=='た'||/(?:勝手に|一緒に|黙って)$/.test(lead)||said==='に'&&person(prior)&&(mark(led)||/^(?:助詞|助動詞)$/.test(led.pos))); // 力がついてくる, 俺についてきた大きな傷
 if(/^やって/.test(form))return said==='が'&&/^(?:朝|夜|春|夏|秋|冬|時|とき|日|チャンス|嵐)$/.test(prior?.surface)||/^[にへ]$/.test(said)&&!clause.some(t=>t.surface==='を')&&(HERE.test(prior?.surface)||prior?.grammar?.[2]==='地名')||said==='から'&&(FAR.test(prior?.surface)||prior?.grammar?.[2]==='地名'); // 昔からやってきた, 手紙を学校にやってきた
 if(/^きれ/.test(form))return before?.pos==='動詞'&&before.parts?.at(-1)?.pos!=='助詞'; // 食べきれない, 古くなってきれない
 if(/^(?:すご|凄|すっご)く$/.test(form))return after?.pos!=='助詞'&&!/^(?:なる|する|ある|ね[えぇ]|見える|見せる|思える)$/.test(after?.base_form)&&!(mark(after)&&/^[がはも]$/.test(said)); // すごくなる, すごくなんかない, 風もすごく、
 if(/^(?:危|あや)うく$/.test(form))return !mark(after)&&after.base_form!=='なる'&&rest.some(t=>/^(?:ところ|とこ|所|そう)$|かけ/.test(t.surface))&&(bare||joined(before)||person(prior)); // 危うく死ぬところだった, but 彼の立場は危うく、 and 危うく見えた
 if(/^(?:だろ|でしょ)う?$/.test(form))return then!=='が'&&(then!=='と'||(next?.surface==='想像'||next?.pos==='動詞'&&(/^[思想]/.test(next.surface)||/^(?:考え|言|答え)/.test(next.surface)&&!/誰|だれ|何|なん|どこ|どんな|いつ|どう/.test(lead)))&&!/(?:だろ|でしょ)うと/.test(lead)&&!rest.some(t=>/^(?:だろ|でしょ)う/.test(t.surface))); // 誰だろうと, 敵だろうと味方だろうと: whoever it is
 if(/^なら/.test(form))return then!=='に';
 return true;
}
/* An interjection said by itself, as いえ in いえ、違います. Inside a sentence the tokenizer calls other words so (あれ以上, おそっ, ああ見えて, ふぅちゃん), and
   なんだ、あれ？ or 見て、あれ！ points at something: only あれ？ that opens the line is surprise.
   それ、は…… goes on with the particle, and お、お姉ちゃん stammers. */
function saidAlone(t,{prev,next}){
 const free=x=>!x||/^(?:補助記号|感動詞)$/.test(x.pos),join=list=>list.map(x=>x.surface).join('');
 if(t.surface==='あれ')return /(?:^|[「『（(。]|(?:え|ん)[っーぇ]*[？?])$/.test(join(prev))&&/^[…‥]*[？?]/.test(join(next));
 const word=x=>!/^[、…‥―]$/.test(x.surface);
 const quoted=/^[「『“]$/.test(prev.at(-1)?.surface)&&/^[」』”]$/.test(next[0]?.surface); // 俺『は』
 if(t.surface==='は'&&!free(prev.slice(0,quoted?-1:undefined).findLast(word)))return false;
 const then=next.find(x=>word(x)&&!(/^お+$/.test(x.surface)&&x.pos==='感動詞'));
 if(t.surface==='お'&&/^(?:お|にい|ねえ|かあ|とう|じい|ばあ)/.test(kana(then?.reading))&&!(then.pos==='感動詞'&&/^お(?:[いうぅおぉっー]|や$)/.test(then.surface)))return false;
 return free(prev.at(-1))&&(free(next[0])||/^(?:もう|そう)$/.test(next[0].surface));
}
const ROOT=/(?:ない|ません|来る|くる|行く|いく|(?:あか|いけ|^)ん)$/; // what goes on to be inflected
const CLASS=[['形容詞',/adjective \(/],['副詞',/adverb/],['接続詞',/conjunction/],['連体詞',/prenominally/],['動詞',/ verb /],['感動詞',/interjection/]];
/* すみませーん, 分かりませぇんっ, 行きませんっ, してませんー: ません said long or cut short. SudachiDict cuts it into ませ, the mark and an interjection ん; what
   follows ませ, over the game's line break too, is the ん of ません. いらっしゃいませ～ん and 行ってらっしゃいませ～ん are greetings. */
function wholeMasen(tokens){
 const out=[];
 for(let i=0;i<tokens.length;i++){
  let k=i+1;out.push(tokens[i]);if(tokens[i].surface!=='ませ')continue;
  while(/^[ーぇ～\r\n]+$/.test(tokens[k]?.surface))k++;
  const n=tokens[k];if(!/^んー*っ?$/.test(n?.surface)||k===i+1&&n.surface==='ん'||k>i+1&&/(?:らっしゃ|くださ|下さ|なさ)い$/.test(tokens[i-1]?.surface))continue;
  const said=tokens.slice(i+1,k+1).filter(t=>/\S/.test(t.surface));i=k;
  out.push({...n,start:out.at(-1).end,surface:said.map(t=>t.surface).join(''),reading:said.map(t=>t.reading).join(''),pos:'助動詞',grammar:['助動詞','*','*','*','助動詞-ヌ','終止形-撥音便'],base_form:'ぬ',normalized:'ず',pitch:[],written:'ん'});
 }
 return out;
}
/* the token as the listed word: いけなかった is いけない in the past, not 行ける */
function listed(t,{prev,next},byId){
 const {parts}=t;
 for(let k=parts.length;k;k--){
  const last=parts[k-1],stem=parts.slice(0,k-1).map(p=>p.surface).join(''),root=/^ね[えぇー]?$/.test(last.surface)?'ない':/^あかんかっ$/.test(stem+last.surface)?'ん':last.base_form,form=[stem+(last.written||last.surface),ROOT.test(root)&&stem+root].map(x=>x&&x.replace(/\s/g,'')).find(x=>LISTED.has(x)),id=LISTED.get(form); // the game's line break may stand in い｜けない
  if(!byId.has(id)||t.within||k<parts.length&&!ROOT.test(form)||!listedAs(form,{pos:parts[0].pos,prev,rest:[...parts.slice(k),...next],drawn:last.written}))continue;
  const cut=form==='すみませ'?'ん':'',word=form+cut;
  const head={...last,surface:stem+last.surface,base_form:word,normalized:word,reading:parts.slice(0,k).map(p=>p.reading).join('')+cut,start:parts[0].start,pos:k===1&&last.pos==='助動詞'?last.pos:form.endsWith('ない')?'形容詞':(CLASS.find(([,p])=>p.test(byId.get(id).pos))||[parts[0].pos])[0]};
  return {...t,base_form:word,normalized:word,derived_from:undefined,derivation:undefined,lookup_from:undefined,parts:[head,...parts.slice(k)],listed:id,plain:t};
 }
 return t;
}
/* Whether the words before いける make it 行く, can go: 歩いていける, 会いにいける, どこへでもいける, 学校に行ける. いける is to do well and to taste good too (試してみていける,
   つまみにいける, この中にいけるやつ, 意外といける), so only what cannot be those counts. */
const ONWARD=/^(?:生きる|遣る|歩く|飛ぶ|進む|上る|連れる|守る|見守る|乗り越える|立ち向かう)$/,ERRAND=/^(?:会う|迎える|助ける|遊ぶ|見る|買う|食べる|飲む|探す|取る)$/;
const PLACE=/^(?:学校|家|駅|店|海|空|海外|旅行|買い物|デート|パーティー)$/,EVEN='(?: (?:で|も|だ|って|だって)\\/\\S+)';
const ANYWHERE=new RegExp(` へ\\/格助詞${EVEN}*$|(?:^| )どこ\\/代名詞 (?:に\\/格助詞${EVEN}+|まで\\/副助詞${EVEN}*)$|(?:^| )(?:そこ|遠く)\\/\\S+ まで\\/副助詞$`);
function canGo(prev,kanji){
 const before=prev.at(-1),to=prev.at(-2);
 if(before?.surface==='に'&&to&&(to.pos==='動詞'&&(kanji||ERRAND.test(to.normalized))||kanji&&(to.grammar?.[2]==='地名'||PLACE.test(to.surface))))return true;
 return ONWARD.test(before?.normalized)&&before.parts.length===2&&/^[てで]$/.test(before.parts[1].surface)||ANYWHERE.test(classed(prev.slice(-5)));
}
/* 酒は行けない and ビールはあまり行けない: cannot drink, but not 酒の席に, 酒のせいで, 酒だから */
const DRINK=/(?:(?<!飲)酒|焼酎|ビール|ワイン|ウ[イィ]スキー|ブランデー|シャンパン|カクテル|アルコール)\//,SOBER=/^(?:\S+\/(?:動詞|形容詞|接続助詞)|[^、…]+\/補助記号|(?:に|へ|で)\/格助詞)/;
const drinks=prev=>{const words=classed(prev).split(' ');for(let i=words.length;i--;){if(DRINK.test(words[i]))return true;if(SOBER.test(words[i])&&!/^本当\/\S+ に/.test(words.slice(i-1,i+1).join(' ')))return false;}return false;};
/* 学校に行けない is 行く too. JMdict has 行ける only for doing well, tasting good and holding one's drink, which its imperative (病院いけよ) does not mean, and its negative
   only of a drink. いけない (no good) is next to it on the card. */
function going(t,{prev,next},byId){
 if(!/^[行い]ける$/.test((t.plain||t).base_form)||t.normalized!=='行く'&&!t.listed||!byId.has(1578850))return t; // not 花をいけず (生ける)
 if(t.listed)return {...t,plain:going(t.plain,{prev,next},byId)};
 const [head,then]=t.parts;
 if(CUP.test(next[0]?.surface)||drinks(prev))return t; // お酒は行けない, 行けない口だ
 const negative=t.parts.some(p=>/^(?:ない|ね[えぇー]|ぬ|ず|へん)$/.test(p.base_form))&&then?.base_form!=='てる'&&!isTwice(next); // いけてない: is not cool
 if(!negative&&!/命令/.test(head.grammar?.[5])&&!/けよっ$/.test(head.surface)&&(then?.surface==='って'||!canGo(prev,head.surface[0]==='行')))return t; // あっちに行けって: told to go
 const go={...t,derived_from:t.base_form.replace(/ける$/,'く'),derivation:'potential',listed:1578850,plain:t};
 return negative&&byId.has(1000730)?{...go,plain:{...t,listed:1000730,plain:t}}:go;
}
/* そう in そう言う is the adverb, not the そう of 嬉しそう; おいた is 置く, not 奥 */
const OPEN=new Set(['副詞','動詞','形容詞','接続詞','形状詞','感動詞']);
/* それは is それ and は wherever a line says it, not the adverb (very); をして is not the old causative */
const APART=new Set(['それは','それを','をして']);
/* 着地の時に, できることに, 胸のところで: after what describes it the noun is a noun, not the adverb 時に (by the way) or 殊に. 優しく, 優しくて and 簡単に describe
   nothing that follows. */
const describes=t=>!!t&&!/(?:^に|[てで])$/.test(t.surface)&&!(t.pos==='形容詞'&&t.surface.endsWith('く'))&&(['動詞','形容詞','連体詞','助動詞'].includes(t.pos)||t.pos==='接尾辞'&&t.surface.endsWith('い'));
const PLAIN=new Set(['ことに','ことなく','時に','ときに','時には','ときには','所で','ところで','ところが','ところを','ものを']);
/* と言った, と言う, と言って and と言い written with 言: 「いい」と言った。 is what someone said, two words. Written alike, といった (such as) and という (called) describe the
   noun that follows, 美人と言われる and それを『愛』と言う are what one is called, といって (even so) opens its clause or stands after これ, and といい goes in pairs. */
const SAID_LAST=/^(?:$|(?![、\p{Ps}\p{Pi}\p{Pd}])\p{P}|\p{Pd}+(?:$|[」』])|ように|ない|けど|から|まで|んだ|んです|んじゃ|の(?:だ|です|か|に|なら|\p{P}))/u,SAID_THEN=/(?:(?<!まし)て|で|たら|なら|ば|おう)$/;
/* what is said is what something is called: 馬鹿と言う, 『桜』と言う, それを浮いてると言う, 状況を『イった』と言う, 理沙、と言います */
function calls(before,prev,said){
 const noun=t=>/^(?:名詞|接尾辞)$/.test(t?.pos);
 if(noun(before))return !/二度$/.test(said);
 if(/^[」』”、]$/.test(before?.surface)&&noun(prev.at(-2)))return true;
 return /を[「『“].*[」』”]$/.test(said)||/(?:[そこあ]れ|いうの)を[^。！？!?]*$/.test(said);
}
function saysSo(key,surface,before,after,rest,prev,said){
 if(/^(?:する|ない|何だ|なんだ|か|うん)と$/.test(key))return /^言/.test(rest); // 違うとする｜と言う
 if(key==='と言い')return /^(?:つつ|ながら|出し|続け)/.test(rest);
 if(!/^と言(?:った|って|う)$/.test(key)||/^(?:代名詞|連体詞)$/.test(before?.pos)||/^(?:か|から|そう|こう|ああ|どう)$/.test(before?.surface))return false;
 if(key==='と言って')return !!before&&!/^[、。！？!?…]$/.test(before.surface);
 if(key==='と言う'&&(calls(before,prev,said)||/^と言われ/.test(surface)&&/^[」』”]$/.test(before?.surface)))return false;
 return SAID_THEN.test(surface)||SAID_LAST.test(rest)||after?.pos==='助詞'&&/^[がしねよわなぞ]/.test(rest)||key==='と言った'&&rest[0]==='か';
}
function literally(key,surface,before,after,rest,prev,said){
 if(/^いい(?:か[もら]?|よう?|ぞ|ね|って[言い]う)$/.test(key)&&before?.surface==='が'&&prev.at(-2)?.surface==='方')return true; // 行った方がいい｜かも is not いい鴨, お前の方がいい加減に is as listed
 if(APART.has(key)||saysSo(key,surface,before,after,rest,prev,said))return true;
 if(!PLAIN.has(key)||!describes(before)&&!(before?.pos==='助詞'&&(/^(?:の|って)$/.test(before.surface)||before.surface==='なんて'&&!/^(?:時|とき)/.test(key))))return false;
 if(key==='ところで'||key==='所で')return !/[ただ]$/.test(before.surface); // 言ったところで: even if
 if(key==='ところを')return !/^[\s、…]*(?:本当に|大変|誠に|まことに|わざわざ)?(?:すみま|すいま|済みま|申し訳|申しわけ|失礼|ごめ|恐れ入)/.test(rest); // お忙しいところをすみません: although
 if(key!=='ものを'||after&&!/^[、。」』！？…]/.test(after.surface))return true;
 /* 言えばいいものを、 早く来たものを。 although; 大切なものを、 お好きなものを」 things */
 return !/ば(?!か)|なら|たら/.test(said.split(/[、。」』！？…]/).at(-1))&&(after?.surface==='、'||/^[なの]$/.test(before.surface));
}
/* A suffix belongs to the word before it: みさきちゃん｜と, 食べやすさ｜も, 楽しげ｜に, 強がっ｜たり, 言いよう｜が｜ある, 見かね｜て are not ちゃんと, 然も, 実に, がったり, 用がある
   and 予て. SudachiDict finds one in 大丈夫｜さがしに行く, 椅子｜がったり and 世の中｜げに恐ろしき too, so the word before has to be one that takes it, and what follows ちゃん, さ and がっ has to fit. */
function endsWordBefore(key,run,said,rest,listed){
 const [first,then]=run,s=first.surface,next=then?.surface,before=said.at(-1);
 if(first.grammar?.[0]!=='接尾辞'||before?.end!==first.start)return false; // a line break may stand between them
 const stem=before.parts.at(-1),is=stem.grammar,quality=/^語幹/.test(is[5])||is[0]==='形状詞'||/形状詞可能$/.test(is[2]);
 if(s==='ちゃん')return key==='ちゃんと'&&isCalled(said,rest);
 if(s==='さ')return !/^さもあり/.test(key)&&(/^さもな/.test(key)?/^語幹/.test(is[5]):quality)&&/^(?:も|だ(?:っ.*|ろ.*)?|で|じゃ|なら?|ばかり|こそ|げ)$/.test(next); // 優しさ｜も, 無垢さ｜だ, not 大丈夫｜さがしに, きも｜さわるな, 無理｜さもないと
 if(s==='がっ')return /^(?:て|たり)/.test(next)&&(/^語幹/.test(is[5])||listed(before.surface+'がる').length>0); // 強がっ｜たり, not 椅子｜がったり倒れた, 嫌｜がっしゅくの準備
 if(key==='げに')return quality||/^さ$|深$/.test(stem.surface); // 悲しげ, 頼りなさげ, 興味深げ, not 世の中｜げに恐ろしき
 if(/^(?:かねて|ようがある)$/.test(key))return /^連用形/.test(is[5]); // 決めかねて, 言いよう｜が｜ある, not 先生｜かねてからの, 街に出る｜ようがある
 return /^様に/.test(key)&&(!/^様にな/.test(key)||listed(before.surface+s).length>0&&!/^(?:俺|お前|人|皆|みな)$/.test(before.surface)); // 花子様｜に言う (様 is taken at SudachiDict's word), 王様｜になる, not 俺様になってる, スーツ様になってる
}
/* Somebody called ～ちゃん and what is done with her: みさきちゃん｜と試合, 由美ちゃん｜と話した. The noun may have lost its particle (宿題ちゃんとやった？) and the name its comma (由美ちゃんと食べてる？,
   由美ちゃんと友達できた？, 由美ちゃんと早苗さんに連絡して): ちゃんと stays unless the words after say that she is the one it is done with. */
const WITH=/^、?(?:一緒|遊(?:ん|ぶ|び(?:た|ま|に[行い]))|仲[良直]|付き合|会(?:った|いた|って[なたる])|(?:喧嘩|試合|デート|結婚|エッチ|セックス)(?:を?[しす]|でき)|(?:二人|ふたり)(?:で|きり|、)|出[か掛]ける(?:約束|予定)|友達にな|違って、|逆だ|同じ(?:クラス|学校|高校|大学|部屋|歳))/;
const isPerson=t=>t?.grammar?.[1]==='固有名詞'||t?.readingSource==='name';
function isCalled(said,rest){
 const name=said.at(-1),part=name.grammar[3],[{surface:next}={},title,more,last]=rest,[after,then]=[0,2].map(n=>rest.slice(n).map(t=>t.surface).join(''));
 if(/^(?:ね[ぇー]|に[ぃー])$/.test(name.surface))return said.at(-2)?.surface==='お'&&WITH.test(after); // おねぇちゃんと一緒, not ねぇちゃんと一緒にいて
 if(/^の(?:こと|[\p{Script=Han}\p{Script=Katakana}―])/u.test(after))return true; // 桜ちゃんとの会話, not 薬ちゃんとのませて
 if(part!=='名'&&(name.readingSource!=='name'||part==='姓'))return false; // a given name, or one of the game's cast: not 宿題ちゃんとやった, 箱根ちゃんと二人で行こう, 田中ちゃんと試合できるのか
 if(name.readingSource!=='name'&&/^(?:よな|かよ|てるよ)$/.test(name.surface)&&said.length>1&&said.at(-2).pos!=='補助記号')return false; // 約束した｜よなちゃんと一緒に帰るって: よな is tagged as a name
 if(next==='か')return isPerson(title)||/^か(?:$|ね?\p{P}|が\p{Script=Han})/u.test(after); // みさきちゃんとか、, not みさきちゃんとかえしてね
 if((/^(?:ちゃん|くん)$/.test(title?.surface)||/^(?:さん|君)$/.test(title?.surface)&&isPerson(rest[0]))&&(!more||/^(?:[はがでねな]|だ.*|\p{P}+)$/u.test(more.surface)||more.surface==='と'&&(!last||/^(?:補助記号|代名詞)$/.test(last.pos)||isPerson(last))||/^の(?:組|二人|仲|関係)/.test(then)))return true; // 杏ちゃんと椋ちゃんは, not 由美ちゃんと早苗さんに
 if(/^[はも]$/.test(next))return /^は、/.test(after)||WITH.test(after.slice(1)); // みさきちゃんとは仲直りした, not 由美ちゃんとは言ってない
 return WITH.test(after)||/^いう(?:子|人|名前|わけだ)/.test(after)||isTold(rest);
}
/* 昨日話した。, a plain statement: 話した？, 話して, 話すんだ and 話してる may be how she does it, 気持ちを話す and 先生に話す are what she tells */
function isTold(rest){
 const at=rest.findIndex(t=>t.pos==='動詞'),verb=rest[at],after=rest.slice(at+1).map(t=>t.surface).join('');
 return /^(?:話す|喋る)$/.test(verb?.normalized)&&rest.slice(0,at).every(t=>t.surface==='、'||t.pos==='副詞'||t.grammar[2]==='副詞可能')&&/^(?:終止形|連体形)/.test(verb.parts.at(-1).grammar[5])
  &&!/てい?る$/.test(verb.surface)&&(/^(?!\P{L}*[？?！!])(?:$|\P{L}|約束|予定)/u.test(after)||/た$/.test(verb.surface)&&/^こと/.test(after));
}
/* 外に (そとに), 誰が (だれが) and 神様に are not 外に ほかに, 誰が たが and 様に ように, written alike */
const MISREAD=new Set(['素で','如何に','有体に','直に','愛しの','徒に','何時まで','今日は']); // the tokenizer reads 直に ちょくに and 愛しの あいしの; dayAndWa() tells 今日は apart
function saidOtherwise(entry,key,run,before,inflected){
 const last=run.at(-1);
 if(last.pos==='助詞'?/^(?:ちゃ|い|ばかり)$/.test(last.surface):!['だ','です'].includes(last.base_form))return false; // 守護る is まもる
 if(MISREAD.has(key)||/^[時後]に$/.test(key)&&!(before&&(['名詞','接尾辞'].includes(before.pos)||/[ただの]$/.test(before.surface))))return false; // 時に強い, それが後に: not ランチ時に, 食べた後に
 const read=t=>(t.parts||[t]).map(p=>p.reading||p.surface).join(''),said=kana(run.slice(0,-1).map(read).join('')+(inflected?last.base_form:read(last)));
 return !/\p{Script=Han}/u.test(said)&&!entry.readings.some(r=>kana(r)===said); // a word nobody read decides nothing
}
/* はいはい、わかった and はいはいと答えた are what is said: not はいはいする, はいはいが上手, はいはいって、何ヶ月から？, はいはいっていうのは, はいはいと言っても */
const isAnswer=(before,after,more,last)=>{const alone=t=>!t||/^(?:補助記号|感動詞)$/.test(t.pos),quoted=/^(?:っ?と|って)$/.test(after?.surface)&&(!more||more.pos==='補助記号'&&(after.surface!=='って'||more.surface!=='、')||/^(?:言う|答える|返す|返事|認める|頷く)/.test(more.normalized)&&!/(?:[言い]う|えば)$/.test(more.surface)&&last?.surface!=='も');return (alone(before)||quoted)&&(alone(after)||quoted||after.pos==='代名詞'||after.surface==='そう'||after.normalized==='分かる'||more?.surface==='いっ');}; // はいはいはいっ is read はいはい, は, いっ
function meansWords(entry,key,run){
 const pos=entry?.pos||[],small=run.filter(t=>closedWord(t)||t.pos==='副詞'&&/^[そこど]う$/.test(t.surface));
 if(run[0].surface==='そう'&&run[0].grammar?.[1]==='助動詞語幹'&&run.slice(1).every(closedWord)&&!(run[0].pos==='名詞'&&/^そう(?:だ|です)$/.test(key)))return false; // 降りそうだ is not そうだ, yes; 降るそうだ is its 'I heard'
 if(run[0].pos==='代名詞'&&pos.some(p=>/^(?:auxiliary|copula)/.test(p)))return false; // なんだ is 何だ, not なのだ
 if(key.includes('ー')&&pos.some(p=>p.startsWith('adjective')))return true; // ひでー, はえー
 const noun=pos.every(p=>/^(?:noun (?:\(|or part)|adjectival noun|(?:in)?transitive )/.test(p)),[said,[then,more,last]]=run.near;
 const here=[...run,then].map(t=>t?.surface).join('').replace(/\s/g,'');
 if(noun&&/^(?:もうあ[^く]|おまたせ)/.test(here)||/^しまー*すっ/.test(here))return false; // もうあかん is not 猛悪 (もうあく), nor 盲唖 and かん, おまたせ not 雄松 (おまつ), しますっ not 島 and すっ
 if(noun&&run.every(t=>t.pos==='感動詞'&&t.surface===run[0].surface)&&isAnswer(said.at(-1),then,more,last)&&!said.some(t=>/^赤(?:ちゃん|ん坊)$/.test(t.surface)))return false; // はいはい is yes, yes, not 這い這い
 if(!small.length||pos.some(p=>PHRASE.test(p))||PHRASES.has(key))return true;
 const written=(entry.spellings||[]).map(kana);
 if(written.length)return written.some(s=>small.every(t=>[t.surface,t.base_form,SMALL_KANJI[t.surface]].some(k=>k&&s.includes(kana(k)))));
 /* an entry in kana only: どちらか, そんなん, えっと, but not もんじゃ, the dish, of もん and じゃ */
 return !closedWord(run[0])&&(['代名詞','連体詞'].includes(run[0].pos)||!pos.every(p=>/^(?:noun|suffix)/.test(p)));
}
class LocalLearning{
 constructor(folder,onStatus=()=>{}){this.folder=folder;this.onStatus=onStatus;this.pending=new Map();this.serial=0;this.cache=new Map();this.readings=defaultReadingResolver();this.names=new Map();this.progress={stage:this.installed()?'ready':'idle',percent:this.installed()?100:null};}
 python(){const layout=require('./layout.cjs');if(process.platform==='darwin')return require('./macos-reading.cjs').python(layout.root);return fs.existsSync(layout.python)?layout.python:'python.exe';}
 runtimeFolder(){return require('./layout.cjs').reading;}
 installedFolder(){return process.platform==='darwin'?require('./macos-reading.cjs').installedFolder(require('./layout.cjs').root,this.runtimeFolder()):this.runtimeFolder();}
 installed(){return fs.existsSync(path.join(this.installedFolder(),'sudachidict_full/resources/system.dic'));}
 status(){
  const installed=this.installed();
  const progress=installed?{stage:'ready',percent:100}:{stage:'idle',percent:null};
  return {learningInstalled:installed,learningProgress:this.installing||this.progress.stage==='error'?this.progress:progress};
 }
 async install(retry=false,force=false,only=null){
  if(this.closed)throw Error('本地辞书已关闭');
  const SPECS={sudachi:['sudachidict_full==20261015'],unidic:['unidic-lite==1.0.8']},ALL=['sudachipy==0.7.0','sudachidict_full==20261015','fugashi==1.5.2','unidic-lite==1.0.8'];
  const packages=Array.isArray(only)&&only.length?[...new Set(only.flatMap(id=>SPECS[id]||[]))]:ALL;
  const previous=this.installing;
  if(!previous&&this.installError&&!retry)throw Error(this.installError);
  if(previous&&force===this.installRequest.force&&packages.every(pkg=>this.installRequest.packages.includes(pkg))){
   this.installRequest.retry||=retry;return previous;
  }
  const request={force,packages,retry};
  const start=async()=>{
   if(this.closed)throw Error('本地辞书已关闭');
   if(this.installError&&!request.retry)throw Error(this.installError);
   if(request.retry)this.installError='';
   const reporter=new InstallProgress(value=>{this.progress=value;this.onStatus({learningProgress:value,learningInstalled:value.stage==='ready'});});
   try{await this.runInstall(force,packages,reporter);}catch(e){reporter.finish(false);this.installError=e.message;this.onStatus({learningMessage:e.message});throw e;}
   finally{this.installer=null;}
  };
  this.installRequest=request;
  const job=(previous?previous.catch(()=>{}).then(start):start()).finally(()=>{
   if(this.installing===job){this.installing=null;this.installRequest=null;}
  });
  this.installing=job;return job;
 }
 async runInstall(force,packages,reporter){
  const ready=!force&&await require('./python-installer.cjs').dictionariesReady(this.python(),this.installedFolder());
  if(this.closed)throw Error('本地辞书已关闭');
  if(ready){this.progress={stage:'ready',percent:100};this.onStatus({learningProgress:this.progress,learningInstalled:true,learningMessage:'SudachiDict Full 已安装，离线词典可用'});return;}
  await require('./python-installer.cjs').ensurePip(this.python(),require('./layout.cjs').root);
  // Repair overwrites the dictionary files; the worker keeps them open (locked on Windows), so stop it first.
  if(force&&this.worker){const old=this.worker;this.worker=null;await new Promise(r=>{old.once('exit',r);try{old.stdin.end();old.kill();}catch{r();}setTimeout(r,3000);});this.cache.clear();}
  if(this.closed)throw Error('本地辞书已关闭');
  reporter.update({stage:'resolve',percent:null});
  this.onStatus({learningMessage:'正在安装 SudachiDict Full 本地组件，首次需要下载较大的词典；完成后分词、注音、查词均离线'});
  return new Promise((resolve,reject)=>{
   const progressBar=process.platform==='darwin'?'off':'raw';
   const child=spawn(this.python(),['-m','pip','install','--target',this.runtimeFolder(),'--upgrade','--no-compile','--disable-pip-version-check','--progress-bar',progressBar,...(force?['--force-reinstall','--no-deps','--no-cache-dir']:[]),...packages],{windowsHide:true,stdio:['ignore','pipe','pipe']});
   // Keep pip's own output so a failed install says why (logs/dictionary-install.log and the error message).
   const logFile=path.join(require('./layout.cjs').logs,'dictionary-install.log');let tail='';const keep=(d)=>{const t=d.toString();tail=(tail+t).slice(-20000);try{fs.appendFileSync(logFile,t.replace(/\r(?!\n)/g,'\n').split('\n').filter(l=>!/^Progress \d+ of \d+/.test(l)).join('\n'));}catch{}};
   try{fs.appendFileSync(logFile,'\n===== '+new Date().toISOString()+' pip install '+(force?'(repair) ':'')+packages.join(' ')+'\n');}catch{}
   this.installer=child;child.stdout.on('data',data=>{reporter.feed(data,'out');keep(data);});child.stderr.on('data',data=>{reporter.feed(data,'err');keep(data);});
   child.on('error',()=>reject(Error('无法启动本地 Python，请安装 Python 3.13 并重启新版启动器')));
   child.on('exit',code=>{this.installer=null;if(code===0&&this.installed()){reporter.finish(true);this.onStatus({learningMessage:'SudachiDict Full 已安装，分词／注音／点读全部就绪'});resolve();}else{const lines=tail.split(/\r?\n/).map(l=>l.trim()).filter(l=>l&&!/^Progress \d+ of \d+/.test(l));const why=[...lines].reverse().find(l=>/error|could not|denied|permission|timed out|connection|ssl|winerror|拒绝|访问/i.test(l))||lines.at(-1)||'';reject(Error('词典下载或安装失败'+(why?'：'+why.slice(0,220):'')+'（完整输出见 logs\\dictionary-install.log）'));}});
  });
 }
 async ready(){
  if(this.closed)throw Error('本地辞书已关闭');
  while(this.installing)await this.installing.catch(()=>{});
  if(this.closed)throw Error('本地辞书已关闭');
  /* 2026-12-08 (perf): a running worker has the dictionary open (mapped: Windows cannot delete it), so the files are asked about
     only when there is none to start; a novel chapter called this check once per paragraph */
  if(this.worker){await this.starting;return this.preparing;}
  if(!this.installed()){await this.install();return this.ready();}
  if(this.worker){await this.starting;return this.preparing;}
  /* 2026-12-08 (perf): the dictionary indexes are built while the worker's Python starts (about a second), not after it */
  try{const starting=this.spawnWorker();this.preparing=this.preload();await starting;await this.preparing;}
  catch(error){
   // User report (2026-11-09): the worker died on start (a half-finished install) and every lookup said
   // "reinstall in settings" without saying where. Repair the reading components once on our own, then retry.
   // A missing standard-library module (zipfile, encodings…) means MeguLit's own Python is damaged; reinstalling the
   // dictionaries cannot fix that, the base runtime has to be set up again (the launcher does it on next start).
   const missing=/No module named '([^'.]+)/.exec(String(error?.message||''))?.[1];
   if(missing&&!['sudachipy','sudachidict_full','fugashi','unidic_lite'].includes(missing))throw Error('MeguLit 自带的 Python 不完整（缺少 '+missing+'），重装词典修不好：请完全退出 MeguLit（托盘图标也退出）再打开，会自动重新下载基础组件');
   if(this.selfRepaired)throw this.workerError(error);
   this.selfRepaired=true;this.onStatus({learningMessage:'分词组件无法启动，正在自动修复（重新下载 Sudachi 组件）…'});
   try{await this.install(true,true);}catch(again){throw this.workerError(again);}
   return this.ready();
  }
 }
 /* builds the lookup and reading indexes now; a missing dictionary is reported by the call that needs it, as before */
 async preload(){
  try{
   if(!this.index&&require('./jmdict-index.cjs').open())this.load();
   if(!this.index){
    const {entriesInPieces,breather}=require('./jmdict-file.cjs'),breath=breather(),index=new Map(),byId=new Map(),{lookupKeys}=require('./jmdict-index.cjs');
    for(const entry of await entriesInPieces(path.join(require('./paths.cjs').resources,'jmdict.json'),breath)){
     if(this.index)break;byId.set(entry.id,entry);for(const key of lookupKeys(entry)){const ids=index.get(key)||[];ids.push(entry.id);index.set(key,ids);}
     const wait=breath();if(wait)await wait;
    }
    if(!this.index)Object.assign(this,{index,byId});
   }
  }catch{}
  try{if(this.readings?.prepare)await this.readings.prepare();else this.readings?.lookup?.('');}catch{}
 }
 workerError(error){const why=String(error?.message||'').slice(0,200);return Error('分词组件无法运行，自动修复后仍失败：请按 Alt+T → 设置 → 词典 → 「修复 / 重新下载」'+(why?'（'+why+'）':''));}
 // Starts reading-worker.py and resolves once it reports ready; a crash before that rejects with its last stderr
 // line, which is also kept in logs/reading-worker.log so a failed start can be diagnosed.
 spawnWorker(){
  const child=spawn(this.python(),[path.join(__dirname,'reading-worker.py')],{windowsHide:true,cwd:__dirname,env:{...process.env,MEGULIT_READING_RUNTIME:this.runtimeFolder()},stdio:['pipe','pipe','pipe']});this.worker=child;
  let stderr='',ready=false;child.stdin.on('error',()=>{});child.stderr.on('data',d=>{stderr=(stderr+d.toString()).slice(-6000);});
  const log=text=>{try{fs.appendFileSync(path.join(require('./layout.cjs').logs,'reading-worker.log'),'\n===== '+new Date().toISOString()+'\n'+text+'\n');}catch{}};
  this.starting=new Promise((resolve,reject)=>{
   const fail=error=>{if(this.worker===child)this.worker=null;this.inFlight?.delete(child);const last=stderr.split(/\r?\n/).map(l=>l.trim()).filter(Boolean).at(-1)||(error?.message||'');if(stderr||error)log((error?.message||'exit')+'\n'+stderr);
    for(const [id,p] of this.pending){if(p.child&&p.child!==child)continue;clearTimeout(p.timer);this.pending.delete(id);p.reject(this.workerError(Error(last)));}if(!ready)reject(Error(last||'worker exited'));};
   child.on('error',fail);child.on('exit',code=>fail(code?Error('exit code '+code):null));
   createInterface({input:child.stdout}).on('line',line=>{let m;try{m=JSON.parse(line);}catch{return;}if(m.type==='ready'){ready=true;this.runtimeInfo=m;this.onStatus({learningMessage:'实际运行：'+m.dictionary+' '+m.dictionaryVersion+' / SudachiPy '+m.engineVersion+' ＋本机 JMdict'});resolve();return;}this.answer(m);});
  });
  this.starting.catch(()=>{});return this.starting;
 }
 /* a worker's reply to raw() */
 answer(m){const p=this.pending.get(m.id);if(!p)return;clearTimeout(p.timer);this.pending.delete(m.id);if(p.child)this.settled(p.child);m.error?p.reject(Error(m.error)):p.resolve(m.tokens);}
 /* 2026-12-08 (perf, docs/perf-baseline.md): helper tokenizer processes for bulk work. A novel chapter sends eight paragraphs at
    once (services/novel/annotate.cjs); when four or more wait on the worker a helper starts (at most two, a quarter of the CPU
    cores, and only with 1.5 GB of memory free: each SudachiDict Full process takes about 170 MB) and shares the queue; a helper
    idle for a minute ends. Only explicit batches can start helpers: skipping reader lines can also queue several requests.
    A helper that ends hands its requests back to the
    worker. Every process gives the same tokens for the same text. */
 poolLimit(){const os=require('node:os');return os.freemem()<1.5*1024**3?0:Math.min(2,Math.floor((os.availableParallelism?.()||os.cpus().length)/4));}
 route(batch){
  this.helpers??=[];this.inFlight??=new Map();const busy=c=>this.inFlight.get(c)||0;
  if(batch&&busy(this.worker)>=4&&this.helpers.length<this.poolLimit())this.startHelper();
  let best=this.worker;for(const h of this.helpers)if(h.ready&&busy(h.child)<busy(best))best=h.child;return best;
 }
 sent(child){this.inFlight??=new Map();this.inFlight.set(child,(this.inFlight.get(child)||0)+1);const h=this.helpers?.find(x=>x.child===child);if(h)clearTimeout(h.idle);}
 settled(child){const n=Math.max(0,(this.inFlight?.get(child)||1)-1);if(n)this.inFlight.set(child,n);else this.inFlight?.delete(child);const h=this.helpers?.find(x=>x.child===child);
  if(h&&!n)this.idleHelper(h);}
 /* A short batch may finish before Python reports ready. Even a helper that never took a request must retire. */
 idleHelper(h){
  clearTimeout(h.idle);
  h.idle=setTimeout(()=>{h.ready=false;try{h.child.stdin.end();}catch{}},60000);
  h.idle.unref?.();
 }
 /* one more reading-worker.py (a helper); tests give a stand-in */
 spawnTokenizer(){return spawn(this.python(),[path.join(__dirname,'reading-worker.py')],{windowsHide:true,cwd:__dirname,env:{...process.env,MEGULIT_READING_RUNTIME:this.runtimeFolder()},stdio:['pipe','pipe','ignore']});}
 startHelper(){
  const child=this.spawnTokenizer();
  const h={child,ready:false,idle:null};this.helpers.push(h);
  h.end=()=>{if(!this.helpers.includes(h))return;this.helpers=this.helpers.filter(x=>x!==h);clearTimeout(h.idle);this.inFlight.delete(child);
   for(const [id,p] of this.pending)if(p.child===child){if(this.worker&&!this.closed){p.child=this.worker;this.writeRaw(id,p);}else{clearTimeout(p.timer);this.pending.delete(id);p.reject(Error('本地辞书已关闭'));}}};
  child.stdin.on('error',h.end);child.on('error',h.end);child.on('exit',h.end);
  createInterface({input:child.stdout}).on('line',line=>{let m;try{m=JSON.parse(line);}catch{return;}if(m.type==='ready'){h.ready=!this.closed;if(h.ready)this.idleHelper(h);return;}this.answer(m);});
 }
 /* 2026-11-21 (user group: 「黒
ずんでいた」, 「見つ
めていた」, 「汗
ばんでいた」 wrapped by the game): a line break inside a sentence is the
    game's layout, not a word boundary; SudachiDict cut every word it ran through (黒 / ず / ん, 見 / つ / め). The sentence is tokenized
    without its line breaks and every token's start / end (code points) is mapped back onto the text as given; the breaks come back as
    blank tokens, so callers see the same text and indices as before. */
 async tokenizeWhole(text,options){
  const lineBreak=c=>c==='\u000d'||c==='\u000a';
  if(![...text].some(lineBreak))return this.tokenize(text,options);
  const chars=[...text],keep=[];chars.forEach((c,i)=>{if(!lineBreak(c))keep.push(i);});
  const flat=keep.map(i=>chars[i]).join('');if(!flat)return this.tokenize(text,options);
  const tokens=await this.tokenize(flat,options),at=k=>k>=keep.length?chars.length:keep[k],out=[];
  /* a token of no length (SudachiDict adds one after 「‥‥」) stays at the end of the word before it: behind the break it gave that break twice */
  let pos=0;for(const t of tokens){const start=t.end>t.start?at(t.start):pos,end=t.end>t.start?keep[Math.min(t.end,keep.length)-1]+1:pos;
   if(start>pos){const gap=chars.slice(pos,start).join('');out.push({surface:gap,base_form:gap,normalized:gap,reading:'',pos:'空白',start:pos,end:start});}
   out.push({...t,start,end,surface:chars.slice(start,end).join('')});pos=end;}
  if(pos<chars.length){const gap=chars.slice(pos).join('');out.push({surface:gap,base_form:gap,normalized:gap,reading:'',pos:'空白',start:pos,end:chars.length});}
  return out;
 }
 /* names: read the running game's character names (the reader); other pages (daily news, examples, grammar counts)
    read the text without them. */
 async tokenize(text,{names=false,batch=false}={}){
  /* the game's own readings (core/game-reading.cjs) apply to the reader page only, like names; they can grow while the game
     runs, so the ones found in this text are part of the cache key */
  const found=()=>names&&typeof this.gameReadings==='function'?readingsIn(text,this.gameReadings(text)||{},this.names):[],keyOf=list=>(names?'names\u0000':'')+(list.length?JSON.stringify(list)+'\u0000':'')+text;
  const key=keyOf(found());
  if(this.cache.has(key))return this.cache.get(key);
  // The reader and another consumer can ask for the same line before the first reply.
  // Keep that promise in the same bounded cache. A failed or re-keyed job can't mask a retry.
  const job=this.tokenizeLine(text,names,batch,found,keyOf);
  this.keepTokens(key,job);
  try{return await job;}finally{if(this.cache.get(key)===job)this.cache.delete(key);}
 }
 keepTokens(key,value){this.cache.set(key,value);if(this.cache.size>200)this.cache.delete(this.cache.keys().next().value);}
 async tokenizeLine(text,names,batch,found,keyOf){
  await this.ready();
  const tokens=await modernTokens(text,await this.raw(text,{batch}),line=>this.raw(line,{batch}));
  /* 2026-11-23 (user: the speech button said わたくし and ぶん where furigana showed わたし and ふん): furigana, the speech
     button, lookup and cards all read these tokens, so the contextual readings (私 わたし, 10分 じゅっぷん) are settled here
     once instead of in the reader page only. Numbers first: JMdict would otherwise join the counter with what follows
     (10分だけ as 10 + 分だけ ぶんだけ, 3本の as 3 + 本の ほんの). */
  const plain=writtenForms(await this.strayAffixes(tokens),key=>this.listing(key));
  /* RRFZ #1192: read after the last await, like the names: a game switched meanwhile (useGameReadings) never gets the old game's
     readings, and the result is kept under the key of the readings it was made with */
  const game=found();
  const own=names?unknownNames(this.withNames(gameTokens(plain,game))):plain;
  const corrected=this.withRuby(contextual(text,this.readings.settle(contextReadings(numberTokens(this.dictionaryWords(numberTokens(own)),true)))));this.keepTokens(keyOf(game),corrected);return corrected;
 }
 /* SudachiDict tokens for a text as the worker gives them. */
 raw(text,{batch=false}={}){return new Promise((resolve,reject)=>{
  const id=++this.serial,child=this.route(batch);
  const timer=setTimeout(()=>this.answer({id,error:'本地分词等待超时，请检查 Full 组件状态'}),45000);
  const p={resolve,reject,timer,text,child};this.pending.set(id,p);this.writeRaw(id,p);
 });}
 writeRaw(id,{child,text}){
  this.sent(child);
  const written=error=>{
   if(!error||this.pending.get(id)?.child!==child)return;
   const helper=this.helpers.find(h=>h.child===child);
   if(helper)helper.end();else this.answer({id,error:error.message||String(error)});
  };
  try{child.stdin.write(JSON.stringify({id,text})+'\n',written);}catch(error){written(error);}
 }
 /* A noun-like suffix with no word before it, or a prefix with none after it, is the word itself (user, 2026-11-23):
    SudachiDict read そのうち上の二人 with 上 as the suffix ジョウ (理論上), いとしき人 with 人 as ニン (三人) and ばか者 with 者
    as シャ. A kana word, a mark or the line edge is no word to attach to, so the kanji takes the reading SudachiDict gives
    it on its own (上 ウエ, 人 ヒト, 者 モノ) when that is a common noun or an adjective. Productive suffixes stay: 的 and 風
    are 形状詞的 (ちゃん的には), a suffix after a 連用形 is the way of doing (さわり方 かた, 絡まれ方), one after a pronoun or an activity
    keeps its reading (あんた方, おでかけ中 ちゅう, しごと上 じょう), a prefix
    before more kana is a split word (小さき, 小じゃれた), and a lone reading that is a name or a particle
    (好 ヨシミ, 達 トオル, 宛 ズツ) is no word either. Judged on 44k real game lines. */
 async strayAffixes(tokens){
  if(!Array.isArray(tokens))return tokens;const out=[];this.alone??=new Map();
  const loose=t=>!t||/^[\p{Script=Hiragana}ー]+$/u.test(t.surface||'')||t.pos==='補助記号'||!String(t.surface||'').trim();
  const g=t=>Array.isArray(t?.grammar)?t.grammar:[];
  const stray=(t,before,after)=>g(t)[0]==='接尾辞'?g(t)[1]==='名詞的'&&loose(before)&&g(before)[0]!=='代名詞'&&g(before)[2]!=='サ変可能'&&!String(g(before)[5]).startsWith('連用形')&&!/^[\p{Script=Han}々]/u.test(after?.surface||''):
   g(t)[0]==='接頭辞'&&(!after||!after.surface.trim()||['補助記号','記号','助詞'].includes(g(after)[0]));
  for(let i=0;i<tokens.length;i++){
   const t=tokens[i];
   if(!t||!/[\p{Script=Han}々]/u.test(t.surface||'')||!stray(t,tokens[i-1],tokens[i+1])){out.push(t);continue;}
   if(!this.alone.has(t.surface)){const own=await this.raw(t.surface),o=own[0],k=g(o);this.alone.set(t.surface,own.length===1&&o.surface===t.surface&&o.reading&&(k[0]==='名詞'&&k[1]==='普通名詞'||k[0]==='形容詞')?o:null);if(this.alone.size>500)this.alone.delete(this.alone.keys().next().value);}
   const own=this.alone.get(t.surface);
   out.push(own&&own.reading!==t.reading?{...t,reading:own.reading,grammar:own.grammar,pos:own.pos,base_form:own.base_form,normalized:own.normalized,pitch:own.pitch||[],lexeme:own.lexeme||null}:t);
  }
  return out;
 }
 /* The running game's character names from VNDB (name-reading.cjs); null when no game is bound. Furigana made with the
    previous game's names is dropped; tokenize() reads the names after its last await, so a call still running when the
    game changes uses the new ones. */
 useNames(names){this.names=names instanceof Map?names:new Map();this.cache.clear();}
 /* fn(text) → {line, learned, script}: the running game's own readings (services/reader.cjs bindReadings); null when no game is bound */
 useGameReadings(fn){this.gameReadings=typeof fn==='function'?fn:null;this.cache.clear();}
 withNames(tokens){return nameTokens(tokens,this.names);}
 /* Adjacent tokens that together spell one JMdict word are that word (user 2026-11-03: Sudachi split 後一歩 into 後一 ゴイチ +
    歩 アユミ; 2026-11-27: 何時の間にか was 何時 の 間 に か, read なんじのあいだにか, 「把这种用法一次性全部做好」). One general path for
    idioms, 熟字訓 and 当て字, written in kanji or kanji + kana (いつの間にか):
    - longest first, up to 12 tokens / 24 characters (proverbs), never across punctuation, a gap, a game ruby or a character name;
    - the word is found under any spelling JMdict lists for it (何時の間にか is the second spelling of いつの間にか), entries headed by
      the spelling first; a reading restricted to other spellings (re_restr), a kana-only one, or one marked irregular / outdated /
      rare / search-only does not count;
    - several readings: when the tokens already read as one of them nothing changes; otherwise the entries' first reading when
      they agree, or the one of the only entry JMdict marks common (news1 ichi1 spec1 spec2 gai1); else unchanged;
    - one word with particles or endings (今日は こんにちは, 正面に まともに, 後に のちに, 誰が たが in JMdict) is mostly that word and
      its particles as SudachiDict chose: it becomes the JMdict word only when the entry is common (何より, 他にも, 時には) or a
      noun made with ず (役立たず), never under a spelling JMdict marks rare or irregular (外に ほかに, 私か ひそか), and an
      interjection (今日は) only when it is the whole line;
    - never from the middle of a word (聖女様に, 病院側から: 様 and 側 are suffixes), never an inflected verb taken for a noun
      spelled the same (説明し, 説き明かし: the verb 説明する);
    - an emphatic っ after the word (いつの間にっ) stays after the dictionary reading.
    The ruby is cut back onto each kanji by JmdictFurigana (withRuby) or splitReading (何時 いつ, 間 ま). Checked on the whole
    game corpus: see validation/dictionary-phrases.test.cjs. */
 dictionaryWords(tokens){
  if(!Array.isArray(tokens)||tokens.length<2)return tokens;this.load();const out=[];
  /* 2026-12-08 (perf, docs/perf-baseline.md): the three checks that skip most runs are answered from per-token tables instead of
     slicing and joining every run (up to eleven per token, a novel chapter's largest JavaScript cost): reach[i] is the last
     token a run from i may end on (no blank, mark, game or name reading, no gap), han/chars count kanji tokens and code points
     before each token, lead[i] says only marks or blanks come before token i. The runs that pass are the same ones as before. */
  const n=tokens.length,ok=tokens.map(t=>!(!t.surface?.trim()||t.pos==='補助記号'||t.readingSource==='game'||t.readingSource==='name'));
  const reach=new Array(n),han=new Array(n+1).fill(0),chars=new Array(n+1).fill(0),lead=new Array(n+1).fill(true);
  for(let m=n-1;m>=0;m--)reach[m]=!ok[m]?m-1:m+1<n&&ok[m+1]&&tokens[m].end===tokens[m+1].start?reach[m+1]:m;
  for(let m=0;m<n;m++){const t=tokens[m],text=String(t.surface);han[m+1]=han[m]+(/[\p{Script=Han}々]/u.test(text)?1:0);chars[m+1]=chars[m]+[...text].length;lead[m+1]=lead[m]&&(t.pos==='補助記号'||!t.surface?.trim());}
  for(let i=0;i<tokens.length;i++){let best=null,stop=i;
   for(let j=Math.min(tokens.length,i+12)-1;j>i&&!best;j--){
    if(j>reach[i]||han[j+1]===han[i]||chars[j+1]-chars[i]>24)continue;
    const part=tokens.slice(i,j+1),surface=part.map(t=>t.surface).join('');
    /* idiomReading finds a reading only under one of these spellings (the run, the run without a final っ, the run ending in its
       verb's or adjective's dictionary form); when JMdict lists none of them the run is skipped here, before its reading and
       options are worked out (most runs of a line) */
    {const last=part.at(-1),g=last.grammar?.[0];
     if(!this.index.has(surface)&&!(/[っッ]$/u.test(surface)&&this.index.has(surface.slice(0,-1)))&&!((g==='動詞'||g==='形容詞')&&last.base_form&&last.base_form!==last.surface&&this.index.has(part.slice(0,-1).map(t=>t.surface).join('')+last.base_form)))continue;}
    const before=tokens[i-1];if(part[0].grammar?.[0]==='接尾辞'&&before?.end===part[0].start&&(['名詞','接頭辞','接尾辞'].includes(before.grammar?.[0])||/[\p{Script=Han}々]$/u.test(before.surface||'')))continue;
    const particle=t=>['助詞','助動詞'].includes(t.grammar?.[0]||t.pos),words=part.filter(t=>!particle(t)&&!/^[っッー～]+$/u.test(t.surface)).length;if(!words)continue;
    const said=kana(part.map(t=>t.reading||'').join(''));
    const [reading,base]=this.idiomReading(part,surface,said,{single:words<2,particles:part.some(particle),verbForm:part.find((t,k)=>['動詞','形容詞'].includes(t.grammar?.[0])&&t.base_form!==t.surface&&part.slice(k+1).every(particle))?.grammar||null,endsAux:part.some(t=>t.grammar?.[0]==='助動詞'&&['ず','ぬ'].includes(t.surface)),noun:part.at(-1).grammar?.[0]==='動詞'&&part.at(-1).base_form!=='する'&&/^連用形-一般/.test(part.at(-1).grammar?.[5]||''),standalone:lead[i]&&(!tokens[j+1]||/^[。！？!?」』]/u.test(tokens[j+1].surface||''))});
    if(!reading||said===reading||surface==='と言う')continue; // 言う is read ゆう at the end of a clause; contextReadings settles it, and the words stay two
    best={...tokens[i],surface,base_form:base,normalized:base,end:tokens[j].end,reading,reading_source:'JMdict 词语读音',readingSource:'dictionary',pitch:[],lexeme:null,reading_ambiguous:false,subtokens:part};stop=j;}
   out.push(best||tokens[i]);i=stop;}
  return out;
 }
 /* the JMdict entries that list a spelling */
 listing(key){this.load();return (this.index.get(key)||[]).map(id=>this.byId.get(id)).filter(e=>e?.spellings?.includes(key));}
 /* The JMdict reading of joined tokens, and the dictionary form it was found under. An idiom ending in a verb or an
    adjective is listed in its dictionary form: 性に合わない is 性に合う しょうにあう, which SudachiDict read せいにあわ
    (user, 2026-11-23). The inflected tail replaces the dictionary-form tail (あう → あわ) under a kanji stem that keeps its
    reading; 来る does not (来た き, 来ない こ), and a kana-only tail like なかっ has no stem to keep (気もない けもない). */
 idiomReading(part,surface,said='',how={}){
  const exact=this.phraseReading(surface,said,how);if(exact===false)return [];if(exact)return [exact,surface];
  const tail=/[っッ]$/u.test(surface)&&part.at(-1).surface.length>1&&!/促音便/.test(part.at(-1).grammar?.[5]||'')?this.phraseReading(surface.slice(0,-1),said.replace(/っ$/u,''),how):null;
  if(tail===false)return [];if(tail)return [tail+'っ',surface.slice(0,-1)];
  const last=part.at(-1),g=last.grammar?.[0];if(g!=='動詞'&&g!=='形容詞'||last.grammar?.[4]==='カ行変格'||!last.base_form||last.base_form===last.surface)return [];
  let cut=0;while(cut<last.surface.length&&last.surface[cut]===last.base_form[cut])cut++;
  const from=last.base_form.slice(cut),to=last.surface.slice(cut);
  if(!/[\p{Script=Han}々]/u.test(last.surface.slice(0,cut))||!/^[\p{Script=Hiragana}]+$/u.test(from)||!/^[\p{Script=Hiragana}]*$/u.test(to))return [];
  const base=part.slice(0,-1).map(t=>t.surface).join('')+last.base_form,found=this.phraseReading(base,said.endsWith(to)?said.slice(0,said.length-to.length)+from:'',{...how,verbForm:false});
  if(!found||!found.endsWith(from)||from==='い'&&found.endsWith('いい'))return [];
  return [found.slice(0,found.length-from.length)+to,base];
 }
 /* null: JMdict has no word spelled so; false: the tokens read as it already; '': no reading is clear (an inflected verb
    may still be the dictionary form of an idiom); else the reading (see dictionaryWords). A reading must keep the kana the text
    is written with (目をつむる is not めをつぶる). The new reading comes from the entries headed by the spelling, else the ones that
    list it; an archaic or obsolete entry (出ず いず, 一文字 ひともじ) is never chosen, but still makes the choice unclear. how:
    - particles: a spelling JMdict marks rare or irregular (外に ほかに, 私か ひそか, 何の どの) only as a kanji word Sudachi
      split (一寸 ちょっと), never across a particle;
    - verbForm: the tokens end in an inflected verb or adjective (and its endings), so the word is a verb, adjective or
      expression (何気なく, 釘付ける), a noun made from it with a negative ず (役立たず, 開かずの) or from its 連用形 (いつも通り),
      or an adverb from an adjective (間もなく, 品良く); not a noun or adverb spelled the same (説明し 説き明かし, 降って くだって);
    - single: one word with particles; only a common entry or a ず noun, and an interjection (今日は こんにちは) only when it
      is the whole line (standalone).
    いい adjectives (格好良い) inflect from よい: their tail is not replaced (idiomReading), and an っ that is a verb's 促音便
    (は行っ, 前言っ: 行っ, 言っ) is no emphatic っ. */
 phraseReading(surface,said,how={}){
  const listed=(this.index.get(surface)||[]).map(id=>this.byId.get(id)).filter(e=>e?.spellings?.includes(surface)).map(e=>({e,common:(e.priority||[]).some(p=>COMMON.has(p)),noun:e.pos?.every(p=>/^noun|nouns which/.test(p)),
   verbal:e.pos?.some(p=>VERBAL.test(p)),adverb:e.pos?.some(p=>/^adverb/.test(p)),odd:(e.ke_inf?.[e.spellings.indexOf(surface)]||[]).some(x=>['rK','iK','oK','sK'].includes(x)),interjection:e.pos?.every(p=>/interjection/.test(p)),
   readings:validReadings(e,surface).filter(r=>keepsKana(surface,r))})).filter(w=>w.readings.length);
  if(!listed.length)return null;
  if(said&&listed.some(w=>w.readings.includes(said)))return false;
  const headed=listed.filter(w=>w.e.spellings[0]===surface);
  const all=headed.length?headed:listed;let words=all.filter(w=>!(w.e.misc||[]).some(m=>m==='arch'||m==='obs'));
  if(how.particles)words=words.filter(w=>!w.odd);
  if(how.verbForm)words=words.filter(w=>w.verbal||w.noun&&(how.endsAux||how.noun)||w.adverb&&(how.verbForm[0]==='形容詞'||how.noun));
  if(how.single)words=words.filter(w=>(w.common||how.verbForm&&w.noun&&how.endsAux)&&(!w.interjection||how.standalone));
  if(!words.length)return '';
  const first=[...new Set(all.map(w=>w.readings[0]))];if(first.length===1)return words.length?first[0]:'';
  const common=[...new Set(words.filter(w=>w.common).map(w=>w.readings[0]))];return common.length===1?common[0]:'';
 }
 compounds(tokens){
  this.load();const output=[];
  for(let i=0;i<tokens.length;i++){
    let best=null,stop=i,surface=tokens[i].surface;
    const numeric=tokens[i].grammar?.[1]==='数詞'||/^[0-9０-９一二三四五六七八九十百千万]+$/.test(surface);
    if(numeric)for(let j=i+1;j<Math.min(tokens.length,i+5);j++){
      if(tokens[j-1].end!==tokens[j].start||!tokens[j].surface.trim())break;
      surface+=tokens[j].surface;
      const readings=this.compoundReadings(surface);
      if(readings.length===1){best={...tokens[i],surface,base_form:surface,normalized:surface,end:tokens[j].end,reading:readings[0],reading_source:'JMdict 复合词书写读音',subtokens:tokens.slice(i,j+1)};stop=j;}
    }
    output.push(best||tokens[i]);if(best)i=stop;
  }
  return output;
 }
 compoundReadings(surface){
  const entries=(this.index.get(surface)||[]).map(id=>this.byId.get(id));
  const headwords=entries.filter(e=>!e.spellings?.length||e.spellings[0]===surface);
  // A fully kanji compound can be a valid spelling variant of the same word.
  // Mixed spellings keep the headword rule so an inflected verb cannot borrow
  // the reading of a different verb that lists it as an alternative.
  const matches=headwords.length||!/^\p{Script=Han}+$/u.test(surface)?headwords:entries;
  return [...new Set(matches.flatMap(e=>e.readings).map(kana))];
 }
 /* Per-kanji ruby from JmdictFurigana (runtime/dictionaries/jmdict-furigana.json, built by tools/build-jmdict.cjs) for the
    words dictionaryWords joins: splitReading can only cut a reading at okurigana, so 後一歩 got one ruby あといっぽ over three
    kanji and 一寸法師 いっすんぼうし over four. Such a word whose spelling and reading JmdictFurigana aligns gets token.ruby =
    {reading, parts} (parts in code points of the token: 後 あと 一 いっ 歩 ぽ; 熟字訓 stay together: 何時 いつ); an inflected
    idiom uses the alignment of its dictionary form for the kanji before the ending. furigana.js annotations() uses it while the
    token still reads so (contextual() may change a reading); without the file, splitReading works as before.
    Only the joined words: on every compound (自分 自 じ 分 ぶん) it changed the ruby of 754,489 of 1,162,894 corpus lines, a
    change of look the user did not ask for; the joined words are where the old ruby was wrong. */
 withRuby(tokens){
  if(!Array.isArray(tokens))return tokens;
  if(this.furigana===undefined){this.furigana=null;try{const file=path.join(require('./paths.cjs').resources,'jmdict-furigana.json');if(fs.existsSync(file))this.furigana=new Map(Object.entries(JSON.parse(fs.readFileSync(file,'utf8'))));}catch{}}
  if(!this.furigana)return tokens;
  return tokens.map(t=>{const ruby=t?.subtokens&&t.reading_source==='JMdict 词语读音'&&rubyParts(this.furigana,t);return ruby?{...t,ruby}:t;});
 }
 load(){
  if(this.index)return;
  /* the prebuilt dictionary index (core/jmdict-index.cjs) answers key by key: nothing to parse */
  const built=require('./jmdict-index.cjs').open();if(built){Object.assign(this,{index:built.keys,byId:built.entries,builtEnglish:built.english});return;}
  /* 2026-12-08 (perf): jmdict.json is parsed once for this index and the reading index (core/jmdict-file.cjs); the English
     senses (76 MB) are read only when an English learner first needs them (englishEntries) */
  const root=require('./paths.cjs').resources,index=new Map(),byId=new Map(),{lookupKeys}=require('./jmdict-index.cjs');
  for(const entry of require('./jmdict-file.cjs').entries(path.join(root,'jmdict.json'))){byId.set(entry.id,entry);for(const key of lookupKeys(entry)){const ids=index.get(key)||[];ids.push(entry.id);index.set(key,ids);}}
  Object.assign(this,{index,byId});
 }
 /* English senses for the English learner mode */
 englishEntries(){
  if(this.english)return this.english;if(this.builtEnglish)return this.english=this.builtEnglish;const english=new Map(),backup=path.join(require('./paths.cjs').resources,'jmdict.english.json');
  if(fs.existsSync(backup))for(const entry of JSON.parse(fs.readFileSync(backup,'utf8')))english.set(entry.id,entry);
  return this.english=english;
 }
 adapt(entry,language,sense){
  this.load();const selected=senseFirst(language==='en'?(this.englishEntries().get(entry.id)||entry):(this.byId.get(entry.id)||entry),sense,language);
  return {...selected,pos:language==='en'?selected.pos:selected.pos.map(chinesePos),definition_groups:definitionGroups(selected,language)};
 }
 adaptResult(result,language){if(Array.isArray(result))return result.map(r=>this.adaptResult(r,language));if(!result)return result;return {...result,entries:(result.entries||[]).map(e=>this.adapt(e,language)),related_entries:(result.related_entries||[]).map(e=>this.adapt(e,language))};}
 /* #1111 (user 2026-11-24: 异表记 must not merge words only because they read alike): the index holds readings too, so a word
    written in kana (きる, ひきちぎる) found every entry read so, and the most frequent homophone (着る for 切る) headed the card. A
    word is now first found by a spelling an entry lists, the tokenizer's lemma included (Sudachi normalizes ひきちぎる to 引き千切る,
    服をきる to 着る); entries that only share the reading follow, marked match:'reading' (the card lists them as homophones, never
    as other spellings of the word). Only when no entry is spelled so do readings find the word, as before. */
 entries(token,language){
  if(token.listed)return [this.entryFor(token.listed,token,language),...this.entries(token.plain,language).filter(e=>e.id!==token.listed)];
  this.load();const keys=[token.derived_from,token.lookup_from,token.base_form,token.normalized,token.surface].filter(Boolean);
  const spelled=key=>(this.index.get(key)||[]).filter(id=>this.byId.get(id)?.spellings?.includes(key));
  let ids=[],homophones=[],lemma=[],hit='';for(const key of keys){ids=spelled(key);if(ids.length){hit=key;break;}}
  /* RRFZ #1192 (めっちゃ→目茶, やっぱり→矢張り, ちっちゃい→小さい, すっごく→凄い): Sudachi normalizes a colloquial kana word to a kanji lemma read
     otherwise; that lemma heads the card only when it is read as the word is. Otherwise the entries read exactly as the kana word keep
     the head, and the word itself is never listed as its own homophone. */
  /* RRFZ #1289 review 2 (イイ→イイ Iran-Iraq, ちょ→著, よー→嘿, いふ→畏怖, こひ→虎皮): the word's own entry is looked up in hiragana too
     (メッチャ, ヤッパリ) and must be the same part of speech as the token (ありがと is ありがと, not 有難う); a noun or old-spelling noun read alike stays a
     homophone and the lemma keeps the head. The lemma follows the word's own entry rather than disappearing (イイ keeps 良い). */
  const sameKana=key=>[...new Set([...(this.index.get(key)||[]),...(this.index.get(kana(key))||[])])];
  if(hit&&hit===token.normalized&&hit!==token.base_form&&/^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(token.base_form||'')){
   const said=new Set([kana(token.reading||''),kana(token.base_form)].filter(Boolean)),reads=id=>(this.byId.get(id)?.readings||[]).some(r=>said.has(kana(r)));
   if(!ids.some(reads)){const own=sameKana(token.base_form).filter(id=>reads(id)&&samePos(token.pos,this.byId.get(id)?.pos));if(own.length){lemma=ids;ids=own;}}
  }
  if(!ids.length)for(const key of keys){ids=this.index.get(key)||[];if(ids.length)break;}
  else{const written=keys.find(k=>/^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(k));if(written)homophones=sameKana(written).filter(id=>!ids.includes(id)&&!lemma.includes(id));}
  /* a particle or an auxiliary (で, でし, に) is never the noun that only sounds alike (出, 弟子, 荷): the entries of its own class lead */
  const closed=['助詞','助動詞'].includes(token.pos),own=OPEN.has(token.pos)&&!token.within&&!['助動詞語幹','タリ'].includes(token.grammar?.[1]), // 点々と is an adverb in JMdict
   fits=e=>(token.run?meansWords(e,token.base_form,token.run):own?samePos(token.pos,e.pos):!closed||(e.pos||[]).some(p=>/particle|auxiliary|copula/.test(p)))?0:1;
  /* an inflected word is read as its dictionary form is: 回転を止めた (とめ) headed the card with 止める やめる, 鈍く (にぶく) with 遅い */
  const read=new Set([kana(token.reading||''),baseReading(token)]),order=list=>[...list].sort((a,b)=>{
   const left=this.byId.get(a),right=this.byId.get(b),match=e=>e.readings.some(r=>read.has(kana(r)))?0:1;
   return fits(left)-fits(right)||match(left)-match(right)||(left.freq_rank||999999)-(right.freq_rank||999999);
  });
  const reached=new Set(homophones);ids=[...order(ids),...order(lemma),...order(homophones)];
  const noun=token.suru_noun;if(noun){ // 取得する (しゅとく) is not 取り柄, spelled alike. A word that is rare or not ranked is a slip of the tagger: 胡坐する is あぐら, not こざ
   const at=ids.findIndex(id=>{const e=this.byId.get(id);return e.spellings?.[0]===noun.surface&&e.freq_rank&&e.freq_rank<30000&&e.pos.some(p=>/takes the aux. verb suru/.test(p))&&e.readings.some(r=>kana(r)===kana(noun.reading));});
   if(at>0)ids.unshift(...ids.splice(at,1));
  }
  return ids.slice(0,20).map(id=>{if(reached.has(id))return {...this.entryFor(id,token,language),match:'reading'};return this.entryFor(id,token,language);});
 }
 entryFor(id,token,language){
  const entry=this.adapt(this.byId.get(id),language,token.sense),conjugation=token.grammar?.[4]||'';
  if(language==='zh'&&token.derived_from){ // the token's class is that of 勝てる or 持たす; 勝つ and 持つ have their own
   const row=GODAN_ROW[[...token.derived_from].at(-1)];return {...entry,pos:entry.pos.map(p=>/五段动词/.test(p)?'五段动词（一类动词 · '+row+'）':p)};
  }
  if(language==='zh'&&/上一段|下一段|五段/.test(conjugation)){
   const match=conjugation.match(/(上一段|下一段|五段)(?:-(.+))?/),label=match[1]+'动词（'+(match[1]==='五段'?'一类':'二类')+'动词'+(match[2]?' · '+match[2]:'')+'）';
   return {...entry,pos:entry.pos.map(p=>/一段动词|五段动词/.test(p)?label:p)};
  }return entry;
 }
 // A noun that takes する (JMdict "takes the aux. verb suru", or Sudachi サ変可能) followed by する is one サ変 verb:
 // 検分して was explained as the noun 検分 plus する (user, 2026-11-03). Nouns that cannot take する stay separate.
 suruNoun(t,n){if(t?.pos!=='名詞'||n?.pos!=='動詞'||n.base_form!=='する'||n.start!==t.end)return false;if(t.grammar?.[2]==='サ変可能')return true;
  return (this.index?.get(t.base_form)||[]).some(id=>this.byId.get(id).pos.some(p=>/takes the aux. verb suru/.test(p)));}
 groups(tokens){
  const groups=[];tokens=wholeMasen(tokens);
  for(let i=0;i<tokens.length;i++){
   let t=tokens[i];if(!t.surface.trim())continue;
   if(this.suruNoun(t,tokens[i+1])){const n=tokens[i+1];t={...n,start:t.start,surface:t.surface+n.surface,base_form:t.base_form+'する',normalized:(t.normalized||t.base_form)+'する',reading:(t.reading||'')+(n.reading||''),lookup_from:t.base_form,suru_noun:t};i++;}let end=t.end,surface=t.surface,aux=[],parts=[t];
   if(['動詞','形容詞','助動詞'].includes(t.pos))while(i+1<tokens.length){const n=tokens[i+1],connect=n.pos==='助詞'&&['て','で','ば'].includes(n.surface),support=parts.some(p=>['て','で'].includes(p.surface))&&n.pos==='動詞'&&n.grammar?.[1]==='非自立可能'&&['いる','居る','おく','置く','しまう','みる','見る','くる','来る','いく','行く'].includes(n.base_form);if(n.start!==end||!(n.pos==='助動詞'||connect||support||t.pos==='形容詞'&&n.pos==='形容詞'&&n.grammar?.[1]==='非自立可能'&&n.base_form==='ない'))break;i++;end=n.end;surface+=n.surface;aux.push(n.base_form);parts.push(n);}
   const group={...t,end,surface,aux,parts};if(!this.index?.has(t.base_form)&&/[上下]一段/.test(t.grammar?.[4]||'')&&t.base_form.endsWith('る')){const chars=[...t.base_form],e=chars.at(-2),map={'え':'う','け':'く','げ':'ぐ','せ':'す','て':'つ','ね':'ぬ','べ':'ぶ','め':'む','れ':'る'},last=map[e];if(last){const root=chars.slice(0,-2).join('')+last;const ids=this.index?.get(root)||[];if(ids.some(id=>this.byId.get(id).pos.some(p=>p.includes('Godan verb')))){group.derived_from=root;group.derivation='potential';}}}
   /* the short causative (持たされる, 座らす, 食べさす) is one verb in す to SudachiDict; JMdict lists it only for some verbs, and the card
      of 持たされた showed 持 じ: it is looked up as the verb it is made from. Its imperative stays out: SudachiDict also
      cuts 笑わせ｜てる there, which is 笑わせる */
   if(t.grammar?.[4]==='五段-サ行'&&!/命令/.test(t.grammar[5]||'')&&![t.base_form,t.normalized,surface].some(k=>this.index?.has(k))){const root=causativeRoot(t.base_form,(key,kind)=>(this.index?.get(key)||[]).some(id=>this.byId.get(id).pos.some(p=>p.includes(kind))));if(root){group.derived_from=root;group.derivation='causative';}}
   groups.push(group);
  }return groups;
 }
 /* #1131 (user 2026-11-24: the speech button, the furigana and the lookup card each said another reading): the line is read
    as furigana and lookup read it, without the game's line breaks (tokenizeWhole), so a word the game wrapped is one word here too. */
 async word(args,entryId,options){
  const result=await this.request('lookup_exact',{...args,entryId},'zh',options),tokens=await this.tokenizeWhole(args.text,options),token=tokens.find(t=>t.start===args.start&&t.end===args.end),head=tokens.find(t=>t.start===args.start),entry=result.entries?.find(e=>e.id===entryId)||result.entries?.[0],m=result.morphology||{};
  let chosen=token,reading=token?.reading||m.reading||'',surface=result.surface,pronunciationForm='surface';
  if(!chosen&&head?.lexeme?.base===m.base&&entry?.readings?.some(r=>kana(r)===kana(head.lexeme.reading))){chosen=head;reading=head.lexeme.reading;surface=m.base;pronunciationForm='lemma';}
  /* 2026-11-19 (user, 千恋＊万花: うたたね could not be mined, 「当前词没有确定读音」): Sudachi cut the line うたた｜ねし, so a selection
     ending inside a token had no reading. selectedReading(): a word written only in kana reads as written; with kanji, the
     dictionary reading when the entry is spelled as selected and has one reading (before the joined token readings: いつの間にか
     is いつのまにか, not いつのあいだにか). Nothing else: a token piece is never used, a rare word without an entry stays unread. */
  const selected=[...args.text].slice(args.start,args.end).join(''),fixed=!chosen?selectedReading(selected,entry):null;if(fixed){reading=fixed.reading;surface=selected;pronunciationForm=fixed.form;}
  // A selection spanning several tokens (e.g. 木曜日の空) reads as the sentence-context readings joined in order.
  let phrase=false;if(!chosen&&!fixed){const inside=tokens.filter(t=>t.start>=args.start&&t.end<=args.end).sort((a,b)=>a.start-b.start);if(inside.length>1&&inside[0].start===args.start&&inside.at(-1).end===args.end&&inside.every((t,i)=>i===0||inside[i-1].end===t.start)&&inside.every(t=>t.reading||!/[一-龯々]/.test(t.surface))){reading=inside.map(t=>t.reading||t.surface).join('');
   /* readings settled here are hiragana, the tokenizer's katakana (生に縋る was せいニスガル on the card): one kana, katakana only as written */
   if(/[ぁ-ゖ]/u.test(reading)&&/[ァ-ヶ]/u.test(reading))reading=inside.map(t=>{const said=kana(t.reading||t.surface);return kana(t.surface)===said?t.surface:said;}).join('');
   surface=[...args.text].slice(args.start,args.end).join('');phrase=true;pronunciationForm='phrase';}}
  // Separate digit tokens lose the counter pronunciation in a multi-digit minute count.
  const minute = /^([1-9][0-9]?)分$/u.exec(selected.normalize('NFKC'));
  if (minute) {
    const n = Number(minute[1]), tens = Math.floor(n / 10), ones = n % 10;
    const digits = ['', 'イチ', 'ニ', 'サン', 'ヨン', 'ゴ', 'ロク', 'ナナ', 'ハチ', 'キュウ'];
    const minutes = ['ジュップン','イップン','ニフン','サンプン','ヨンプン','ゴフン','ロップン','ナナフン','ハップン','キュウフン'];
    const fraction = [...args.text][args.end] === 'の' && tokens.some(t=>t.start===args.end+1 && t.grammar?.[1]==='数詞');
    const prefix = tens > 1 ? digits[tens] : '';
    reading = fraction ? prefix + (tens ? 'ジュウ' : '') + digits[ones] + 'ブン'
                       : prefix + (tens && ones ? 'ジュウ' : '') + minutes[ones];
    surface = selected; chosen = null; phrase = true; pronunciationForm = 'phrase';
  }
  // A VNDB character name is the reading even where the dictionary entry is another word (希 まれ for Nozomi).
  /* #1131: the word's own token is what the furigana shows, so the speech button says that reading even when the card's
     dictionary entry spells it otherwise; only the lemma path (a token the selection does not match) is checked against the entry */
  const ambiguous=!reading||!!chosen?.reading_ambiguous||!phrase&&!fixed&&!(chosen&&chosen===token)&&chosen?.readingSource!=='name'&&chosen?.readingSource!=='game'&&!!entry&&!entry.readings?.some(r=>kana(r)===kana(reading));
  /* A piece of a number word (分 of 10分): the furigana reads the whole word (じゅっぷん), so the speech button says that word;
     the card keeps the selected word. */
  const number=!token&&tokens.find(t=>(t.readingSource==='number'||t.readingSource==='name'||t.readingSource==='game')&&t.start<=args.start&&args.end<=t.end);
  const spoken=number?{surface:number.surface,reading:number.reading,pitch:[],ambiguous:false,...(number.parts?{parts:number.parts}:{})}:null;
  const base=m.base||result.surface,lexeme=head?.lexeme,baseReading=base!==surface?dictionaryReading(base,reading,this.spelled(base),lexeme):'';
  return {...(spoken?{spoken}:{}),...(chosen?.parts?{parts:chosen.parts}:{}),surface,clickedSurface:result.surface,base,reading,...(baseReading?{baseReading,basePitched:!!chosen?.pitch?.length&&!!ownLexeme(lexeme,base)}:{}),pitch:chosen?.pitch||[],pitchSource:chosen?.pitch_source||(phrase?'词组 · 音调由语音引擎估计':'UniDic 未匹配 · 音调由语音引擎估计'),pronunciationForm,ambiguous,pos:m.wordClass||entry?.pos?.join('、')||'',meaning:entry?.definition_groups?.map(g=>g.text).join('\n')||entry?.definitions?.join('\n')||'',sentence:args.text};
 }
 /* the entries spelled as base, or as base without する */
 spelled(base){this.load();return [base,...(base.endsWith('する')?[base.slice(0,-2)]:[])].flatMap(k=>this.index.get(k)||[]).map(id=>this.byId.get(id));}
 /* What a card is made of: its Word is the dictionary form, so the reading, the pitch and the voice are that form's too, not those of the form in the
    line (大きい おおきい, not おおきく; 勝つ ①, not 勝てる ②). saidReading finds the card made before that. */
 async card(word){
  let pitch=word.pitch;
  if(!word.basePitched){const [first,...rest]=await this.tokenize(word.base).catch(()=>[]),ending=rest.map(t=>t.surface).join('');pitch=first&&/^(?:する)?$/.test(ending)&&kana(first.reading)+ending===word.baseReading?first.pitch||[]:[];} // 気になる has not the pitch of 気
  return {...word,surface:word.base,reading:word.baseReading,pitch,saidReading:word.reading};
 }

 async request(command,args,language='zh',options){
  const text=args.text;if(typeof text!=='string'||[...text].length>4000)throw Error('无效查词文本');
  const tokens=await this.tokenizeWhole(text,options);if(command==='tokenize_text')return tokens;
  this.load();const groups=this.groups(tokens).flatMap(t=>{
    const found=[t.base_form,t.normalized,t.surface].some(k=>this.index.has(k));
    return !found&&t.subtokens?.length>1?this.groups(t.subtokens):[t];
  }).map((t,i,all)=>{const near={prev:all.slice(Math.max(0,i-8),i),next:all.slice(i+1,i+13)};
   return going(listed(t.pos==='感動詞'&&!saidAlone(t,near)?{...t,within:true}:t,near,this.byId),near,this.byId);});
  const make=t=>{const morphology=conjugation(t,language);return {start:t.start,end:t.end,surface:t.surface,entries:this.entries(t,language),related_entries:[],morphology,deconjugated_from:morphology.forms.length?[morphology.forms.join(' · '),morphology.rules.join('；')].filter(Boolean).join('｜'):null};};
  /* QQ group (舐めんなし, わかんねえ, ええやん: the card stayed empty): when neither SudachiDict nor JMdict knows the word, it is read
     colloquially (core/colloquial.cjs: dialect ending cut, contractions written out, deinflected), else its longest prefix that is
     listed. The card says which: colloquial.dialect / colloquial.prefix and match_note. */
  const spoken=(surface,start,parts=[],word=Infinity)=>{const listed=key=>(this.index.get(key)||[]).map(id=>this.byId.get(id)).filter(Boolean);let r=Colloquial.resolve(surface,listed);if(!r)return null;
   if(anotherWord(r,groups.find(t=>t.start===start),listed))return null;
   if(r.prefix&&[...r.matched].length>=word)r={...r,prefix:false,rest:''}; // a click reads on past its own token: what follows is the next word, not an unread rest
   const out=make({surface:r.matched,base_form:r.base,normalized:r.base,start,end:start+[...r.matched].length,aux:[],parts});if(!out.entries.length)return null;
   out.match_note=Colloquial.describe(r,language);out.colloquial={base:r.base,matched:r.matched,rest:r.rest,prefix:r.prefix,rewritten:!!(r.rules.length||r.dialect||r.cut),rules:r.rules,standard:r.standard||'',dialect:r.dialect?{ending:r.dialect.ending,region:r.dialect.region,note:r.dialect.note}:null};return out;};
  if(command==='scan_sentence')return groups.map(make).filter(r=>r.entries.length);
  let group=command==='lookup_exact'?groups.find(t=>t.start===args.start&&t.end===args.end):groups.find(t=>args.position>=t.start&&args.position<t.end);
  /* 2026-11-21 (user group, 「全身はじっとりと汗
ばんでいた」 wrapped after 汗: 汗 and ばんで looked up apart, 汗ばむ never found): SudachiDict Full
     splits 汗ばむ into 汗 + the suffix ばむ with or without the line break, and the merge below only joined surfaces (汗ばん is no
     headword). A run of groups is also tried as its earlier surfaces + the last group's dictionary form (汗 + ばむ); a line break or
     blank inside the run (the game's own wrap) is skipped, never a word boundary. */
  const blankGroup=t=>t.pos==='空白'||/^[\s　]+$/u.test(t.surface||'');
  const lemmaOf=(run)=>{const last=run[run.length-1],base=last.base_form||last.surface;return run.slice(0,-1).map(t=>t.surface).join('')+base;};
  if(command==='lookup_at_position'&&group){const index=groups.indexOf(group);let best=group;for(let a=Math.max(0,index-5);a<=index;a++){if(blankGroup(groups[a]))continue;let surface='',parts=[],run=[];for(let z=a;z<Math.min(groups.length,a+8);z++){const t=groups[z];if(z>a&&groups[z-1].end!==t.start&&[...text].slice(groups[z-1].end,t.start).join('').trim()||t.pos==='補助記号')break;if(blankGroup(t))continue;surface+=t.surface;run.push(t.plain||t);parts.push(...((t.plain||t).parts||[t]));if(surface.length>60)break;
    if(z<index||surface.length<=best.surface.length||dayAndWa(surface,groups[z+1]))continue;let key=this.index.has(surface)?surface:run.length>1&&this.index.has(lemmaOf(run))?lemmaOf(run):'';if(!key)continue;
    /* the game's own line break may stand after 俺の, 好きな or そんな, which end no sentence as なんなの and あの do */
    const last=groups[a-1],before=last&&(last.end===groups[a].start||last.surface==='の'&&last.grammar?.[1]==='格助詞'||last.surface==='な'||last.pos==='連体詞'&&last.surface!=='あの')?last:null,after=groups[z+1]?.start===t.end?groups[z+1]:null;
    if(run.length>1&&literally(key,surface,before,after,[...text].slice(t.end).join(''),groups.slice(0,a),[...text].slice(0,groups[a].start).join('')))continue;
    if(endsWordBefore(key,run,groups.slice(0,a),groups.slice(z+1),k=>(this.index.get(k)||[]).map(id=>this.byId.get(id))))continue;
    if(/^(?:わけない|訳ない|訳無い)$/.test(key)&&describes(before))key=key[0]==='訳'?'訳がない':'わけがない'; // そんなわけない: impossible, not easy
    const words=run.slice();words.near=[groups.slice(0,a),groups.slice(z+1)];if(!this.index.get(key).some(id=>meansWords(this.byId.get(id),key,words)&&!saidOtherwise(this.byId.get(id),key,words,before,key!==surface)))continue;
    const readings=[...new Set(this.index.get(key).flatMap(id=>this.byId.get(id).readings))];best={...groups[a],listed:undefined,plain:undefined,derived_from:undefined,derivation:undefined,start:groups[a].start,end:t.end,surface,base_form:key,normalized:key,reading:readings.length===1?readings[0]:parts.map(p=>p.reading||'').join(''),parts:parts.slice(),aux:[],run:words};}}group=best;}
  if(command==='lookup_at_position'&&Number(args.skip)>0)return null;
  if(group){const next=groups.findIndex(t=>t.start>=group.end),at=groups.findIndex(t=>t.start===group.start);group=withSense(group,groups.slice(0,at),next<0?[]:groups.slice(next,next+12));}
  if(command==='lookup_at_position'&&group){const found=make(group);if(found.entries.length)return found;
   /* the clicked word and what follows it up to punctuation or a blank (舐め｜ん｜な｜し): the longest reading that covers the click */
   const chars=[...text];let end=group.start;while(end<chars.length&&end-group.start<24&&!/[\s　、。，．！？!?…‥「」『』（）()〔〕【】―─～〜・]/u.test(chars[end]))end++;
   const hit=spoken(chars.slice(group.start,end).join(''),group.start,group.parts||[group],group.end-group.start);return hit&&hit.end>args.position?hit:found;}
  if(command==='lookup_exact'){
   const length=[...text].length;if(!Number.isSafeInteger(args.start)||!Number.isSafeInteger(args.end)||args.start<0||args.end<=args.start||args.end>length)throw Error('无效选区');
   const surface=[...text].slice(args.start,args.end).join(''),inside=groups.filter(t=>t.end>args.start&&t.start<args.end);let analysis=inside.map(make),wholeMatch=!!group||this.index.has(surface),word=group?null:tokens.find(t=>t.start===args.start&&t.end===args.end&&['助詞','助動詞','動詞','形容詞'].includes(t.pos)),exact=group?make(group):word?make({...word,aux:[],parts:[word]}):make({surface,base_form:surface,start:args.start,end:args.end,aux:[],parts:[]});
   /* a selection over the game's line break (汗 / ばんで) or a stem + conjugated suffix: the run's surfaces + its last word's dictionary form */
   if(!exact.entries.length){const run=inside.filter(t=>!blankGroup(t)).map(t=>t.plain||t);let key='';for(let k=run.length;k>=2&&!key;k--){const c=lemmaOf(run.slice(0,k));if(this.index.has(c))key=c;}const flat=surface.replace(/[\s　]+/gu,'');const k=this.index.has(flat)&&flat!==surface?flat:key&&this.index.has(key)?key:'';if(k){exact=make({surface,base_form:k,normalized:k,start:args.start,end:args.end,parts:run.flatMap(t=>t.parts||[t])});exact.match_note=k===flat?'':'辞书原形：'+k;wholeMatch=true;}}
   if(!exact.entries.length){const expressive=surface.replace(/っ(?=[か-こさ-そた-とは-ほ])/gu,'');if(expressive!==surface&&this.index.has(expressive)){exact=make({surface,base_form:expressive,start:args.start,end:args.end,parts:inside.flatMap(t=>t.parts||[t])});exact.match_note='口语促音强调写法；辞书原形：'+expressive;wholeMatch=true;}}
   /* a colloquial reading of the whole selection comes first; a mere prefix only when the words inside give nothing (黒｜ずん over a line break is 黒ずむ, not 黒).
      A reading that rewrote nothing (no contraction, no dialect ending, no particle cut) is a plain deinflection guess: when the words
      inside are already listed it must not replace them (赤｜らめ over a line break is 赤らめる, not 赤らむ). */
   if(!exact.entries.length){const hit=spoken(surface.replace(/[\s　]+/gu,''),args.start,inside.flatMap(t=>t.parts||[t]));if(hit&&(hit.colloquial.rewritten&&!hit.colloquial.prefix||!analysis.some(a=>a.entries.length))){exact=hit;wholeMatch=!hit.colloquial.prefix;}}
   if(!exact.entries.length)exact.entries=[...new Map(analysis.flatMap(a=>a.entries).map(e=>[e.id,e])).values()].slice(0,20);
   /* the card names the entry clicked in the line, which the selection alone may not find: そんな|わけない is 訳がない */
   if(this.byId.has(args.entryId)&&!exact.entries.some(e=>e.id===args.entryId))exact.entries=[...exact.entries,this.adapt(this.byId.get(args.entryId),language)];
   exact.selection_analysis={surface,exact:wholeMatch,parts:analysis,source:'SudachiDict Full ＋ JMdict（本地）'};return exact;
  }
  return group?make(group):null;
 }
 stop(){this.closed=true;try{require('./jmdict-index.cjs').close();}catch{}this.worker?.stdin.end();for(const h of this.helpers||[]){clearTimeout(h.idle);try{h.child.stdin.end();}catch{}}this.installer?.kill();for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(Error('本地辞书已关闭'));}this.pending.clear();this.inFlight?.clear();}
}
/* The first characters of an unlisted word are often another word: 岡崎 showed 岡 丘, 春原 春, ハチロク 蜂, くちゅ 口. A name is only the listed word that
   begins with it (中出｜し) or the verb SudachiDict took for a name (渡｜さん is 渡す, なで is なでる). A kana word cut short is another word too, unless it is
   the same word said longer (はははは, バカー, ばかばか) or the part is long enough to be sure (カロリーゼロ, ガンバレー).
   A word with kanji keeps its first part (斜め下 is 斜め + 下). */
const DRAWN=/[ーっッぁぃぅぇぉァィゥェォ]/gu;
function anotherWord(hit,token,listed){
 if(!token)return false;const surface=token.surface.replace(/\s+/gu,''),length=[...hit.matched].length,word=[...surface].length,kanaOnly=/^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(surface);
 if(token.readingSource==='name'||token.grammar?.[1]==='固有名詞'&&!(kanaOnly&&token.grammar[2]==='一般'))return length<word||!kana(hit.base).startsWith(kana(surface));
 if(length>=word||!kanaOnly)return false;if(hit.dialect)return true;if(length>=4)return false;
 const said=surface.replace(DRAWN,''),core=hit.matched.replace(DRAWN,''),times=said.length/(core.length||1),again=core.repeat(Math.ceil(times)).startsWith(said);
 if(!again)return true;if(times>1&&Number.isInteger(times)||times===1&&/^[\p{Script=Katakana}ー]+$/u.test(surface))return false;
 return listed(hit.base).some(e=>e.spellings?.length); // ははは is listed as a sound itself; じゅっ, しゅっ are sounds, not 呪, 種
}
/* {reading, parts} for a token from the JmdictFurigana map, or null (see withRuby) */
function rubyParts(map,t){
 const surface=String(t.surface||''),reading=kana(t.reading||'');if(!reading||!/[\p{Script=Han}々〆ヶ][\p{Script=Han}々〆ヶ]/u.test(surface))return null;
 const parse=(spec,limit)=>{const parts=[];for(const piece of String(spec).split(';')){const m=/^(\d+)(?:-(\d+))?:(.+)$/.exec(piece);if(!m)return null;const start=Number(m[1]),end=Number(m[2]??m[1])+1;if(end>limit)return null;parts.push({start,end,reading:m[3]});}return parts;};
 const chars=[...surface],spelled=parts=>{let out='',k=0;while(k<chars.length){const p=parts.find(x=>x.start===k);if(p){out+=p.reading;k=p.end;}else out+=kana(chars[k++]);}return out;};
 let parts=map.has(surface+'|'+reading)?parse(map.get(surface+'|'+reading),chars.length):null;
 if(!parts&&t.base_form&&t.base_form!==surface){const base=[...t.base_form];let cut=0;while(cut<chars.length&&cut<base.length&&chars[cut]===base[cut])cut++;
  const tail=kana(chars.slice(cut).join('')),from=kana(base.slice(cut).join(''));
  if(cut&&reading.endsWith(tail)&&!/[\p{Script=Han}]/u.test(tail+from)){const key=t.base_form+'|'+reading.slice(0,reading.length-tail.length)+from;if(map.has(key))parts=parse(map.get(key),base.length)?.filter(p=>p.end<=cut)||null;}}
 if(!parts||!parts.length||spelled(parts)!==reading)return null;
 return {reading,parts};
}
const VERBAL=/^(?:Godan|Ichidan|Nidan|Yodan|Kuru verb|irregular|su verb|suru verb|adjective \(|'ku'|'shiku'|expressions|auxiliary|transitive verb|intransitive verb)/;
/* the kana of a spelling stay in its reading, in order; kanji, digits and marks read as anything but a particle を (ちょっかい出す
   is not ちょっかいをだす) */
function keepsKana(surface,reading){const re=(String(surface).match(/[\p{Script=Hiragana}\p{Script=Katakana}ー]+|[^\p{Script=Hiragana}\p{Script=Katakana}ー]+/gu)||[]).map(run=>/^[\p{Script=Hiragana}\p{Script=Katakana}ー]/u.test(run)?kana(run):'(?!を).+').join('');return new RegExp('^'+re+'$','u').test(reading);}
const COMMON=new Set(['news1','ichi1','spec1','spec2','gai1']);
/* the readings an entry's spelling can have (re_restr), in JMdict order, without kana-only, irregular, outdated, rare or
   search-only ones */
function validReadings(entry,spelling){
 return [...new Set((entry.readings||[]).filter((r,k)=>!entry.re_nokanji?.[k]&&!(entry.re_restr?.[k]?.length&&!entry.re_restr[k].includes(spelling))&&!(entry.re_inf?.[k]||[]).some(x=>['ik','ok','sk','rk'].includes(x))).map(kana))];
}
/* The reading a selection has by itself (see word()): kana as written, or the one dictionary reading of an entry spelled so. */
/* Sudachi part of speech -> the JMdict tags an entry needs to be the same word class; a class not listed here (nouns)
   never takes a kana word's own entry over its lemma. A token without a part of speech accepts any entry that is not only a noun or
   an interjection. */
const posClasses={'形容詞':/adjective \(keiyoushi\)|'(ku|shiku)' adjective/,'副詞':/^adverb/,'動詞':/(Godan|Ichidan|Nidan|Yodan|Kuru) verb|suru verb|su verb|irregular (ru|nu) verb/,'形状詞':/keiyodoshi|'taru' adjective|na-adjective/,'連体詞':/pre-noun adjectival/,'助動詞':/auxiliary|copula/,'接続詞':/conjunction/,'感動詞':/interjection/};
function samePos(tokenPos,entryPos){const tags=entryPos||[];if(!tokenPos)return !tags.length||tags.some(p=>!/noun|interjection|expressions|suffix|prefix|counter|numeric|unclassified/.test(p));const want=posClasses[tokenPos];return !!want&&tags.some(p=>want.test(p));}
function selectedReading(text,entry){const t=String(text||'').trim();if(!t)return null;if(/^[\p{Script=Hiragana}\p{Script=Katakana}ー～〜]+$/u.test(t))return {reading:t,form:'kana'};
 const readings=[...new Set((entry?.readings||[]).map(kana).filter(Boolean))];return entry?.spellings?.includes(t)&&readings.length===1?{reading:readings[0],form:'dictionary'}:null;}
module.exports={LocalLearning,chinesePos,selectedReading,validReadings};
