'use strict';
/* #1123 (user 2026-11-24, screenshot: 生に縋ろう annotated なま / すが; it is せいにすがろう). The tokens below are SudachiDict Full
   20261015 output for real game lines (taken from E:\MeguLit\data\original-text on 2026-11-26): it reads the lone noun 生 ナマ
   everywhere, 人気 ニンキ in 人気のない, and 四月一日 as しがつ いちにち. core/context-reading.cjs reads them from the words around
   them; core/learning-native.cjs tokenize() runs it, so furigana, the speech button and lookup get the same reading. */
const test=require('node:test'),assert=require('node:assert/strict');
const {contextReadings}=require('../core/context-reading.cjs');
const {numberTokens}=require('../core/counter-reading.cjs');
const {createReadingResolver}=require('../core/reading.cjs');
const {splitReading}=require('../core/furigana.js');

/* tokens from 'surface/READING/grammar' pieces, start and end counted in code points */
function line(spec){let at=0;return spec.split(' ').map(piece=>{const [surface,reading,grammar='名詞,普通名詞,一般']=piece.split('/'),start=at;at+=[...surface].length;
 return {surface,reading,base_form:surface,grammar:grammar.split(','),pos:grammar.split(',')[0],start,end:at,pitch:[1]};});}
const read=tokens=>contextReadings(tokens).map(t=>t.surface+':'+t.reading).join(' ');

test('生 is せい as life, なま as raw',()=>{
 const NOUN='名詞,普通名詞,形状詞可能';
 assert.equal(read(line(`生/ナマ/${NOUN} に/ニ/助動詞,*,* 縋ろう/スガロウ/動詞,一般,*`)),'生:せい に:ニ 縋ろう:スガロウ');
 assert.equal(read(line(`生/ナマ/${NOUN} を/ヲ/助詞,格助詞,* 諦め/アキラメ/動詞,一般,*`)),'生:せい を:ヲ 諦め:アキラメ');
 assert.equal(read(line(`生/ナマ/${NOUN} へ/ヘ/助詞,格助詞,* の/ノ/助詞,格助詞,* 執着/シュウチャク`)),'生:せい へ:ヘ の:ノ 執着:シュウチャク');
 assert.equal(read(line(`人/ヒト の/ノ/助詞,格助詞,* 生/ナマ/${NOUN} が/ガ/助詞,格助詞,* 終わる/オワル/動詞,一般,*`)),'人:ヒト の:ノ 生:せい が:ガ 終わる:オワル');
 assert.equal(read(line(`生/ナマ/${NOUN} が/ガ/助詞,格助詞,* 終わる/オワル/動詞,一般,*`)),'生:ナマ が:ガ 終わる:オワル','が without の before it is left alone');
 assert.equal(read(line(`生/ナマ/${NOUN} で/デ/助詞,格助詞,* 食べる/タベル/動詞,一般,*`)),'生:ナマ で:デ 食べる:タベル');
 assert.equal(read(line(`生/ナマ/${NOUN} の/ノ/助詞,格助詞,* 声/コエ`)),'生:ナマ の:ノ 声:コエ');
 assert.equal(read(line(`生/ナマ/${NOUN} を/ヲ/助詞,格助詞,* もう/モウ/副詞,*,* １/イチ/名詞,数詞,* つ/ツ/接尾辞,名詞的,助数詞`)).split(' ')[0],'生:ナマ','an order is beer');
 const changed=contextReadings(line(`生/ナマ/${NOUN} に/ニ/助動詞,*,*`))[0];
 assert.equal(changed.readingSource,'context');assert.deepEqual(changed.pitch,[],'the UniDic accent of なま does not fit せい');
});

test('人気 is ひとけ before のない, にんき otherwise',()=>{
 assert.equal(read(line('人気/ニンキ の/ノ/助詞,格助詞,* ない/ナイ/形容詞,非自立可能,* 廊下/ロウカ')),'人気:ひとけ の:ノ ない:ナイ 廊下:ロウカ');
 assert.equal(read(line('人気/ニンキ の/ノ/助詞,格助詞,* 絶え/タエ/動詞,一般,* た/タ/助動詞,*,*')).split(' ')[0],'人気:ひとけ');
 assert.equal(read(line('人気/ニンキ が/ガ/助詞,格助詞,* ない/ナイ/形容詞,非自立可能,*')).split(' ')[0],'人気:ニンキ','人気がない is also "not popular"');
 assert.equal(read(line('人気/ニンキ の/ノ/助詞,格助詞,* 店/ミセ')).split(' ')[0],'人気:ニンキ');
});

test('中 is じゅう all over a place, a body or a season, ちゅう during something',()=>{
 const CHUU='中/チュウ/接尾辞,名詞的,副詞可能',NI='に/ニ/助詞,格助詞,*',ACT='名詞,普通名詞,サ変可能';
 const naka=(word,reading,grammar)=>read(line(`${word}/${reading}${grammar?'/'+grammar:''} ${CHUU} ${NI}`)).split(' ')[1];
 for(const [word,reading] of [['教室','キョウシツ'],['部屋','ヘヤ'],['クラス','クラス'],['学園','ガクエン'],['屋敷','ヤシキ'],['校舎','コウシャ'],['校内','コウナイ'],['廊下','ロウカ'],['店','ミセ'],['隠れ里','カクレザト'],['周り','マワリ'],['夏','ナツ','名詞,普通名詞,副詞可能'],['喫茶店','キッサテン'],['寮','リョウ'],['頭','アタマ'],['ホール','ホール'],['保健室','ホケンシツ'],['広場','ヒロバ']])
  assert.equal(naka(word,reading),'中:じゅう',word);
 for(const [word,reading,grammar] of [['授業','ジュギョウ',ACT],['登校','トウコウ',ACT],['ゲーム','ゲーム',ACT],['祭り','マツリ'],['ご飯','ゴハン'],['夏休み','ナツヤスミ'],['入り','イリ','動詞,一般,*'],['市','シ'],['館','カン'],['会議','カイギ',ACT],['閉店','ヘイテン',ACT],['入店','ニュウテン'],['退店','タイテン'],['オーバーホール','オーバーホール'],['満室','マンシツ'],['空室','クウシツ'],['周り','マワリ','接尾辞,名詞的,一般'],['全店','ゼンテン'],['出店','シュッテン'],['入寮','ニュウリョウ',ACT],['没頭','ボットウ',ACT],['三頭','さんとう','名詞,数詞,*'],['見まわり','ミマワリ'],['見回り','ミマワリ'],['夜周り','ヨマワリ'],['在室','ザイシツ',ACT],['室','シツ','接尾辞,名詞的,一般'],['開室','かいしつ','動詞,一般,*'],['閉室','へいしつ','動詞,一般,*']])
  assert.equal(naka(word,reading,grammar),'中:チュウ',word);
 assert.equal(read(line(`五/ゴ/名詞,数詞,* クラス/クラス ${CHUU} 四位/しい/名詞,数詞,*`)).split(' ')[2],'中:チュウ','fourth of five');
 assert.equal(read(line(`全/ゼン/接頭辞,*,* 部屋/ヘヤ ${CHUU} で/デ/助動詞,*,*`)).split(' ')[2],'中:チュウ');
 assert.equal(read(line(`在/ザイ/接頭辞,*,* 寮/リョウ ${CHUU} の/ノ/助詞,格助詞,*`)).split(' ')[2],'中:チュウ');
 assert.equal(read(line(`この/コノ/連体詞,*,* 部屋/ヘヤ ${CHUU} で/デ/助動詞,*,*`)).split(' ')[2],'中:じゅう');
 for(const hodo of ['程','ほど'])assert.equal(read(line(`廊下/ロウカ ${CHUU} ${hodo}/ホド/助詞,副助詞,*`)).split(' ')[1],'中:チュウ','なかほど, not じゅう');
 assert.equal(read(line('教室/キョウシツ の/ノ/助詞,格助詞,* 中/ナカ/名詞,普通名詞,副詞可能')).split(' ')[2],'中:ナカ');
 assert.equal(read([{...line('教室/キョウシツ')[0]},{...line(CHUU)[0],start:3,end:4}]).split(' ')[1],'中:チュウ','not written together');
});

test('身体中 is からだじゅう, 家中 うちじゅう except the men of a clan',()=>{
 assert.equal(read(line('身体中/しんたいじゅう が/ガ/助詞,格助詞,*')).split(' ')[0],'身体中:からだじゅう');
 assert.equal(read(line('家中/カチュウ の/ノ/助詞,格助詞,* どこ/ドコ/代名詞,*,*')).split(' ')[0],'家中:うちじゅう');
 assert.equal(read(line('家中/カチュウ を/ヲ/助詞,格助詞,*')).split(' ')[0],'家中:うちじゅう');
 for(const [word,reading] of [['者','モノ'],['侍','サムライ'],['武士','ブシ'],['家臣','カシン'],['家老','カロウ'],['若侍','ワカザムライ'],['方々','カタガタ']])assert.equal(read(line(`家中/カチュウ の/ノ/助詞,格助詞,* ${word}/${reading}`)).split(' ')[0],'家中:カチュウ',word);
 assert.equal(read(line('家中/カチュウ の/ノ/助詞,格助詞,* 家具/カグ')).split(' ')[0],'家中:うちじゅう');
 for(const house of ['御/ゴ/接頭辞,*,*','ご/ゴ/接頭辞,*,*','上杉/ウエスギ/名詞,固有名詞,人名'])assert.equal(read(line(`${house} 家中/カチュウ に/ニ/助詞,格助詞,*`)).split(' ')[1],'家中:カチュウ',house);
});

test('the first of a month is ついたち, a day on its own いちにち',()=>{
 const NUM='名詞,数詞,*',CTR='接尾辞,名詞的,助数詞';
 const date=numberTokens(line(`四/ヨン/${NUM} 月/ガツ/${CTR} 一/イチ/${NUM} 日/ニチ/${CTR} に/ニ/助詞,格助詞,*`));
 assert.deepEqual(date.map(t=>t.surface+':'+t.reading),['四月:しがつ','一日:ついたち','に:ニ']);
 assert.equal(numberTokens(line(`4/ヨン/${NUM} 月/ガツ/${CTR} 1/イチ/${NUM} 日/ニチ/${CTR}`))[1].reading,'ついたち');
 assert.equal(numberTokens(line(`一/イチ/${NUM} 日/ニチ/${CTR} 中/チュウ/接尾辞,名詞的,副詞可能`))[0].reading,'いちにち');
});

test('the resolver keeps a context reading (sentence cards, UniDic engine)',()=>{
 const resolver=createReadingResolver(require('node:path').join(__dirname,'fixtures','missing-jmdict.json'));
 const out=resolver.resolve(line('生/ナマ/名詞,普通名詞,形状詞可能 に/ニ/助動詞,*,* 縋ろう/スガロウ/動詞,一般,*'));
 assert.equal(out[0].reading,'せい');assert.equal(out[0].readingSource,'context');
});

/* User 2026-11-26: いつのまにか / 何時の間にか annotated なんじのあいだ. Tokens are SudachiDict Full 20261015 output as LocalLearning.tokenize
   hands them to contextReadings (after the JMdict joins: 何時か, 何時まで, 何時も are one token). Corpus check, 10083 lines from 54 games
   (E:\MeguLit\data\original-text, every line with 何時 / の間に / 何処 / 何故 / 其処 / 此処 / 彼処 / 一寸 / 兎に角 / 矢張 / 流石 / 呉々 /
   可笑し / 所謂 / 暫く / 勿論 / 成程 / 一体, 10% of the 出来 lines): 263 tokens changed, read one by one: 間 あいだ→ま 7, 何時 → いつ 1
   (何時の間に), 何時 → なんじ 132 (+ 何時か 2, 何時まで 2, 何時頃 1), 矢張 やばり→やはり 112 (逆転裁判 矢張政志), 彼処 あすこ→あそこ 4,
   一寸 → いっすん 1, 出来 しゅったい→でき 1. None wrong; 何時に呼び出されてよーが is なんじ or いつ. Left alone: 56 何時 いつ (何時から,
   何時だった, 何時です…: either reading) and 9 Japanese 何時 なんどき (何時になったら, 何時届くか, 毎朝何時から…: no plain clue). */
/* 2026-11-27: 何時の間にか, いつの間に and the other phrases are joined into their JMdict word by LocalLearning.dictionaryWords before
   this runs (validation/dictionary-phrases.test.cjs); contextReadings no longer lists phrases and leaves 間 as it is. */
test('phrases are the dictionary path\'s; 何 before a particle is なに, 言う is いう',()=>{
 const P='助詞,格助詞,*',N='名詞,普通名詞,一般';
 assert.equal(read(line(`いつ/イツ/代名詞,*,* の/ノ/${P} 間/アイダ/${N} に/ニ/${P} か/カ/助詞,副助詞,*`)),'いつ:イツ の:ノ 間:アイダ に:ニ か:カ');
 assert.equal(read(line(`二人/フタリ/${N} の/ノ/${P} 間/アイダ/${N} に/ニ/${P}`)).split(' ')[2],'間:アイダ','between two people stays あいだ');
 assert.equal(read(line(`何/ナン/代名詞,*,* を/ヲ/${P} 言う/ユウ/動詞,一般,*`)),'何:なに を:ヲ 言う:いう');
 assert.equal(read(line(`何/ナン/代名詞,*,* より/ヨリ/${P}`)).split(' ')[0],'何:なに');
 assert.equal(read(line(`何/ナン/代名詞,*,* で/デ/${P}`)).split(' ')[0],'何:ナン','なん before d, t, n');
 assert.equal(read(line(`何/ナン/代名詞,*,* 回/カイ/名詞,普通名詞,助数詞可能`)).split(' ')[0],'何:ナン','before a counter');
 const a=contextReadings(line(`何/ナン/代名詞,*,* を/ヲ/${P}`));assert.deepEqual(contextReadings(a),a,'running it twice changes nothing');
});

/* SudachiDict reads the pronoun 何 ナン everywhere, so 何か, 何してるの and 何、 were annotated なんか, なんしてるの, なん. The
   pieces are its output for real game lines and common phrases; a counter has 何 as 名詞,数詞. */
test('何 is なに as a word of its own, なん before だ, で, の, と, the endings said with なん and counters',()=>{
 const PRON='代名詞,*,*',AUX='助動詞,*,*',ADV='助詞,副助詞,*',END='助詞,終助詞,*',P='助詞,格助詞,*';
 const nani=spec=>contextReadings(line(`何/ナン/${PRON}${spec?' '+spec:''}`))[0].reading;
 for(const [text,spec] of Object.entries({
  '何かあった':`か/カ/${ADV} あっ/アッ/動詞,非自立可能,*`,'何かな':`か/カ/${END} な/ナ/${END}`,'何か知ら':`か知ら/カシラ/${END}`,'何してるの':`し/シ/動詞,非自立可能,* てる/テル/${AUX}`,
  '何できるの':'できる/デキル/動詞,非自立可能,*','何言ってんだ':'言っ/イッ/動詞,一般,*','何食べたい':'食べ/タベ/動詞,一般,*','何勝手に':'勝手に/カッテニ/副詞,*,*',
  '何その顔':'その/ソノ/連体詞,*,*','何あれ':`あれ/アレ/${PRON}`,'何呑気に':'呑気/ノンキ/形状詞,一般,*','何、これ':'、/、/補助記号,読点,*','何？':'？/?/補助記号,句点,*',
  '何っ':'っ/ッ/補助記号,一般,*','何ィ！':`ィ/ィ/${END}`,'何すんの':'すん/スン/感動詞,一般,*','何さ':'さ/サ/接尾辞,名詞的,一般','何させる気':`させる/サセル/${AUX}`,
  '何、それ':`、/、/補助記号,読点,* それ/ソレ/${PRON}`,'何、なんですの':`、/、/補助記号,読点,* なん/ナン/${PRON} です/デス/${AUX}`,'何？　だって':`？/?/補助記号,句点,* だ/ダ/${AUX} って/ッテ/${ADV}`,'何、と思う':`、/、/補助記号,読点,* と/ト/${P}`,
  '何か国語の本':`か/カ/${ADV} 国語/コクゴ の/ノ/${P}`,'何すんだ':`すん/スン/動詞,一般,* だ/ダ/${AUX}`,'何やかんやで':`や/ヤ/${ADV} かん/カン/${PRON}`,'何いい':'いい/イイ/形容詞,非自立可能,*','何 ':' ／/キゴウ/空白,*,*',
  '何それで':'それで/ソレデ/接続詞,*,*','何やんだ':`や/ヤ/${AUX} ん/ン/助詞,準体助詞,* だ/ダ/${AUX}`,'何やろう':`やろう/ヤロウ/${AUX}`,'何すな':`す/ス/${AUX} な/ナ/${END}`,
  '何……なら':`…/…/補助記号,一般,* なら/ナラ/${AUX}`,'何、でもいい':`、/、/補助記号,読点,* で/デ/${P} も/モ/助詞,係助詞,* いい/イイ/形容詞,非自立可能,*`,'何、これもない':`、/、/補助記号,読点,* これ/コレ/${PRON} も/モ/助詞,係助詞,* ない/ナイ/形容詞,非自立可能,*`,'何、だから':'、/、/補助記号,読点,* だから/ダカラ/接続詞,*,*',
  '何やら':`やら/ヤラ/${ADV}`,'何に使う':`に/ニ/${P} 使う/ツカウ/動詞,一般,*`,'何には':`に/ニ/${P} は/ハ/助詞,係助詞,*`,'何に':`に/ニ/${P}`,'何やかや':`や/ヤ/${AUX} か/カ/${END} や/ヤ/${END}`,'何':''}))assert.equal(nani(spec),'なに',text);
 for(const [text,spec] of Object.entries({
  '何だ':`だ/ダ/${AUX}`,'何ですか':`です/デス/${AUX} か/カ/${END}`,'何なの':`な/ナ/${AUX}`,'何の話':`の/ノ/${P} 話/ハナシ`,'何と':`と/ト/${P}`,'何て言う':`て/テ/${ADV}`,
  '何つった':`つっ/ツッ/${AUX}`,'何じゃそりゃ':`じゃ/ジャ/${P} そりゃ/ソリャ/${PRON}`,'何やねん':`や/ヤ/${AUX} ねん/ネン/${END}`,'何やろ':`やろ/ヤロ/${AUX}`,
  '何やと':`や/ヤ/${ADV} と/ト/${P}`,'何っすか':`っす/ッス/${AUX} か/カ/${END}`,'何すか':`す/ス/${AUX} か/カ/${END}`,'何ぞ用か':'ぞ/ゾ/助詞,係助詞,* 用/ヨウ',
  '何スか':`ス/ス/${AUX} か/カ/${END}`,'何すよ':`す/ス/${AUX} よ/ヨ/${END}`,'何ッスか':`ッス/ッス/${AUX} か/カ/${END}`,'何ンだ':`ン/ン/助詞,準体助詞,* だ/ダ/${AUX}`,'何デス':`デス/デス/${AUX}`,
  '何っつーか':`っつー/ッツー/${AUX}`,'何っちゅう':`っちゅう/ッチュウ/${AUX}`,'何やそれ':`や/ヤ/${ADV} それ/ソレ/${PRON}`,'何ば':'ば/バ/助詞,係助詞,*','何ばい':`ばい/バイ/${END}`,'何にもない':`に/ニ/${P} も/モ/助詞,係助詞,* ない/ナイ/形容詞,非自立可能,*`,'何んだ':'ん/ン/助詞,準体助詞,*','何どす':`どす/ドス/${AUX}`,
  '何……だと':`…/…/補助記号,一般,* …/…/補助記号,一般,* だ/ダ/${AUX} と/ト/${P}`,'何、ですって':`、/、/補助記号,読点,* です/デス/${AUX}`,'何……なの':`……/…/補助記号,一般,* な/ナ/${AUX} の/ノ/${END}`,
  '何か国語':`か/カ/${ADV} 国語/コクゴ 話せる/ハナセル/動詞,一般,*`,'何回した':`回し/マワシ/動詞,一般,* た/タ/${AUX}`,'何点した':`点し/トモシ/動詞,一般,* た/タ/${AUX}`,'何回せん':'回せん/マワセン/動詞,一般,*','何発した':`発し/ハッシ/動詞,一般,* た/タ/${AUX}`,'何発する':'発する/ハッスル/動詞,一般,*','何倍する':'倍する/バイスル/動詞,一般,*',
  '何なのっ':'なのっ/ナノッ/動詞,一般,*','何のっ':'のっ/ノッ/副詞,*,*','何だーっ':'だーっ/ダーッ/副詞,*,*','何じゃぁー':'じゃぁー/ジャァー/接続詞,*,*','何やとっ':'やとっ/ヤトッ/動詞,一般,*',
  '何……でもない':`…/…/補助記号,一般,* で/デ/${P} も/モ/助詞,係助詞,* ない/ナイ/形容詞,非自立可能,*`,'何着した':`着し/キシ/動詞,一般,* た/タ/${AUX}`,'何クール':'クール/クール/形状詞,一般,*',
  '何らかの':'ら/ラ/接尾辞,名詞的,一般 か/カ/助詞,副助詞,*','何か国':`か国/かこく/${ADV}`,'何種類':'種類/シュルイ'}))assert.equal(nani(spec),'ナン',text);
 for(const counter of ['匹/ヒキ/接尾辞,名詞的,助数詞','切れ/キレ/名詞,普通名詞,助数詞可能','か月/カゲツ/名詞,普通名詞,助数詞可能'])
  assert.equal(contextReadings(line(`何/ナン/名詞,数詞,* ${counter}`))[0].reading,'ナン',counter);
 for(const counter of ['月/ツキ','所/ショ','条/ジョウ'])assert.equal(contextReadings(line(`何/ナン/${PRON} か${counter.replace('/','/カ')}/${ADV}`))[0].reading,'ナン',counter);
 for(const before of ['3/サン/名詞,数詞,* 対/タイ','十/ジュウ/名詞,数詞,*'])assert.equal(contextReadings(line(`${before} 何/ナン/${PRON}`)).at(-1).reading,'ナン',before);
 assert.equal(contextReadings(line(`なな/ナナ/名詞,数詞,* 何/ナン/${PRON} を/ヲ/${P}`))[1].reading,'なに','a stutter (なな何を), not a digit');
 assert.equal(contextReadings(line(`三人/さんにん/名詞,数詞,* 何/ナン/${PRON} を/ヲ/${P}`))[1].reading,'なに','三人何を話してた: a count, not a digit');
 {const apart=line(`十/ジュウ/名詞,数詞,* 何/ナン/${PRON} を/ヲ/${P}`);for(const t of apart.slice(1)){t.start++;t.end++;}assert.equal(contextReadings(apart)[1].reading,'なに');}
 for(const mark of '…‥．.―—─ー～〜、，,。っッ')assert.equal(nani(`${mark}/${mark}/補助記号,一般,* だ/ダ/${AUX}`),'ナン','何'+mark+'だ');
 assert.equal(contextReadings(line('何/ナン/名詞,数詞,* か/カ/助詞,副助詞,*'))[0].reading,'ナン','a numeral 何 is left alone');
 const gap=line(`何/ナン/${PRON} だ/ダ/${AUX}`);gap[1].start++;gap[1].end++;
 assert.equal(contextReadings(gap)[0].reading,'なに','a word after a gap says nothing about 何');
 assert.deepEqual(contextReadings(line(`何/ナン/${PRON} か/カ/${ADV}`))[0].pitch,[1],'UniDic gives なに the accent of なん, so the card keeps its pitch');
});

test('a card for a selection over several words is read in one kana, not なにカ',async()=>{
 const os=require('node:os'),path=require('node:path'),{LocalLearning}=require('../core/learning-native.cjs');
 const card=async(text,spec,end)=>{
  const L=new LocalLearning(path.join(os.tmpdir(),'megulit-context-learning'));L.ready=async()=>{};L.load=function(){this.index??=new Map();this.byId??=new Map();this.english??=new Map();};
  L.request=async()=>({surface:text.slice(0,end),entries:[]});L.tokenizeWhole=async()=>contextReadings(line(spec));
  return (await L.word({text,start:0,end})).reading;
 };
 const ADV='助詞,副助詞,*';
 assert.equal(await card('何か言う',`何/ナン/代名詞,*,* か/カ/${ADV} 言う/ユウ/動詞,一般,*`,2),'なにか');
 assert.equal(await card('何かテレビ',`何/ナン/代名詞,*,* か/カ/${ADV} テレビ/テレビ/名詞,普通名詞,一般`,5),'なにかテレビ','a katakana word stays as written');
 assert.equal(await card('何かサボってる',`何/ナン/代名詞,*,* か/カ/${ADV} サボっ/サボッ/動詞,一般,* てる/テル/助動詞,*,*`,7),'なにかサボってる');
 assert.equal(await card('木の下',`木/キ/名詞,普通名詞,一般 の/ノ/助詞,格助詞,* 下/シタ/名詞,普通名詞,一般`,3),'キノシタ','one kana already: unchanged');
});

test('何時 is なんじ only where the time of day is plain',()=>{
 const P='助詞,格助詞,*',N='名詞,普通名詞,一般',Q='？/?/補助記号,句点,*',PRON='代名詞,*,*';
 const first=spec=>{const t=contextReadings(line(spec)).find(t=>t.surface.startsWith('何時'));return t.surface+':'+t.reading;};
 assert.equal(first(`今/イマ/${N} 何時/ナンドキ/${N} ${Q}`),'何時:なんじ','今何時？');
 assert.equal(first(`今/イマ/${N} 、/、/補助記号,読点,* 何時/イツ/${PRON} だ/ダ/助動詞,*,* ${Q}`),'何時:なんじ','今、何時だ？');
 assert.equal(first(`そもそも/ソモソモ/副詞,*,* 今/イマ/${N} は/ハ/助詞,係助詞,* 何時/イツ/${PRON} だ/ダ/助動詞,*,* 。/。/補助記号,句点,*`),'何時:なんじ');
 assert.equal(first(`今/イマ/${N} 何時か/いつか/副詞,*,* な/ナ/助詞,終助詞,*`),'何時か:なんじか','今何時かな');
 assert.equal(splitReading('何時か','なんじか')[0].reading,'なんじ','the ruby of 何時か sits on 何時');
 assert.equal(first(`何時/イツ/${PRON} だ/ダ/助動詞,*,* と/ト/${P} 思っ/オモッ/動詞,一般,* てる/テル/助動詞,*,*`),'何時:なんじ');
 assert.equal(first(`何日/ナンニチ/${N} の/ノ/${P} 何時/ナンドキ/${N} だ/ダ/助動詞,*,*`),'何時:なんじ');
 assert.equal(first(`バイト/バイト/${N} 終わる/オワル/動詞,一般,* の/ノ/${P} 何時/ナンドキ/${N} ${Q}`),'何時:なんじ');
 assert.equal(first(`何時/イツ/${PRON} に/ニ/${P} 起きる/オキル/動詞,一般,*`),'何時:なんじ');
 assert.equal(first(`何時/イツ/${PRON} くらい/クライ/助詞,副助詞,* に/ニ/${P} 寝る/ネル/動詞,一般,*`),'何時:なんじ');
 assert.equal(first(`何時/イツ/${PRON} の/ノ/${P} 便/ビン/${N}`),'何時:なんじ');
 assert.equal(first(`「/「/補助記号,括弧開,* ……/……/補助記号,一般,* 何時/ナンドキ/${N} な/ナ/助動詞,*,* の/ノ/助詞,準体助詞,* ${Q}`),'何時:なんじ');
 assert.equal(read(line(`何時/イツ/${PRON} から/カラ/${P} 何時まで/いつまで/副詞,*,*`)),'何時:なんじ から:カラ 何時まで:なんじまで');
 assert.equal(first(`何時/ナンドキ/${N} で/デ/${P} も/モ/助詞,係助詞,* いい/イイ/形容詞,非自立可能,*`),'何時:いつ','何時でも');
 assert.equal(first(`今/イマ/${N} は/ハ/助詞,係助詞,* 何時/イツ/${PRON} で/デ/${P} も/モ/助詞,係助詞,*`),'何時:イツ','今は何時でも');
 assert.equal(first(`何時も/イツモ/副詞,*,* 一緒/イッショ/${N} だ/ダ/助動詞,*,*`),'何時も:イツモ');
 assert.equal(first(`何時/イツ/${PRON} か/カ/助詞,副助詞,* 会える/アエル/動詞,一般,*`),'何時:イツ','何時か会える');
 assert.equal(first(`何時/イツ/${PRON} に/ニ/${P} なっ/ナッ/動詞,非自立可能,* たら/タラ/助動詞,*,*`),'何時:イツ','何時になったら');
 assert.equal(first(`何時まで/いつまで/副詞,*,* 待つ/マツ/動詞,一般,*`),'何時まで:いつまで');
 assert.equal(first(`先輩/センパイ/${N} は/ハ/助詞,係助詞,* 何時/イツ/${PRON} から/カラ/${P} 気付い/キヅイ/動詞,一般,*`),'何時:イツ','no clue: left alone');
 assert.equal(first(`郵便/ユウビン/${N} だ/ダ/助動詞,*,* と/ト/${P} 何時/ナンドキ/${N} 届く/トドク/動詞,一般,*`),'何時:ナンドキ','no clue: left alone');
 assert.equal(first(`何時間/ナンジカン/${N} も/モ/助詞,係助詞,*`),'何時間:ナンジカン');
});

test('other kanji spellings: SudachiDict reads them right, these four are fixed',()=>{
 const P='助詞,格助詞,*',ADV='副詞,*,*';
 assert.equal(read(line(`何処/ドコ/代名詞,*,* へ/ヘ/${P} 行く/イク/動詞,非自立可能,*`)),'何処:ドコ へ:ヘ 行く:イク');
 assert.equal(read(line(`一寸/チョット/${ADV} 待っ/マッ/動詞,一般,* て/テ/助詞,接続助詞,*`)).split(' ')[0],'一寸:チョット');
 assert.equal(read(line(`一寸/チョット/${ADV} たり/タリ/助詞,副助詞,* と/ト/${P} も/モ/助詞,係助詞,*`)).split(' ')[0],'一寸:いっすん','一寸たりとも');
 assert.equal(read(line(`一寸/チョット/${ADV} の/ノ/${P} こと/コト/名詞,普通名詞,一般 で/デ/助詞,格助詞,*`)).split(' ')[0],'一寸:チョット','一寸のことで is ちょっと (review #1266)');
 assert.equal(read(line(`一寸/チョット/${ADV} の/ノ/${P} 虫/ムシ/名詞,普通名詞,一般`)).split(' ')[0],'一寸:いっすん','一寸の虫 is いっすん');
 assert.equal(read(line(`彼処/アスコ/代名詞,*,* に/ニ/${P} 見える/ミエル/動詞,一般,*`)).split(' ')[0],'彼処:あそこ');
 assert.equal(read(line('彼処/アスコ/代名詞,*,*')),'彼処:あそこ','a line of its own');
 assert.equal(read(line(`矢張/ヤバリ/名詞,固有名詞,人名 の/ノ/${P} 撮っ/トッ/動詞,一般,*`)).split(' ')[0],'矢張:やはり');
 assert.equal(read(line(`料理/リョウリ/名詞,普通名詞,サ変可能 出来/シュッタイ/名詞,普通名詞,サ変可能 なく/ナク/助動詞,*,* ない/ナイ/形容詞,非自立可能,*`)).split(' ')[1],'出来:でき');
 for(const [w,r] of [['兎に角','トニカク'],['矢張り','ヤハリ'],['流石','サスガ'],['勿論','モチロン'],['成程','ナルホド'],['暫く','シバラク'],['一体','イッタイ'],['何故','ナゼ'],['此処','ココ'],['其処','ソコ']])
  assert.equal(read(line(`${w}/${r}/${ADV}`)),`${w}:${r}`);
});

/* 2026-12-31, サクラノ詩（樱之诗）: 風に舞う was annotated ふうにまう. SudachiDict output of 2026-10-15 */
test('風 is かぜ, the wind, and ふう only where it says in what manner',()=>{
 const NI='に/ニ/助動詞,*,*',F='風/フウ/名詞,普通名詞,形状詞可能',K='風/カゼ/名詞,普通名詞,一般',V=(w,r,base)=>`${w}/${r}/動詞,一般,*`+(base?`/${base}`:''),DE='に/ニ/助詞,格助詞,*';
 const verb=(spec,base)=>{const t=line(spec);for(const x of t)if(x.surface in base)x.base_form=base[x.surface];const o=contextReadings(t).find(x=>x.surface==='風');return o.reading;};
 for(const [spec,base={}] of [
  [`花びら/ハナビラ が/ガ/助詞,格助詞,* ${F} ${NI} ${V('舞う','マウ')}`],[`「/「/補助記号,括弧開,* ${F} ${NI} ${V('舞う','マウ')}`],[`${F} ${NI} ${V('揺れる','ユレル')}`],[`まだ/マダ/副詞,*,* ${F} ${NI} ほんのり/ホンノリ/副詞,*,*`],
  [`春/ハル の/ノ/助詞,格助詞,* ${F} ${NI} ${V('舞っ','マッ')}`,{舞っ:'舞う'}],[`${V('吹きつける','フキツケル')} ${F} ${NI} 片っ端/カタッパシ`],['そのまま/ソノママ/名詞,普通名詞,副詞可能 風/フウ/接尾辞,形状詞的,* と/ト/助詞,格助詞,* 共/トモ'],['いい/イイ/形容詞,非自立可能,* '+F+' だ/ダ/助動詞,*,*']])
  assert.equal(verb(spec,base),'かぜ',spec);
 for(const spec of [`こんな/コンナ/連体詞,*,* ${F} ${NI} ${V('舞う','マウ')}`,`いう/イウ/動詞,一般,* ${F} ${NI} ${V('揺れる','ユレル')}`,`平気/ヘイキ な/ナ/助動詞,*,* ${F} ${NI} ${V('笑う','ワラウ')}`,`他人/タニン の/ノ/助詞,格助詞,* ${F} ${NI} ${V('見える','ミエル')}`,`今/イマ/名詞,普通名詞,副詞可能 風/フウ/接尾辞,形状詞的,* ${NI} ${V('言う','ユウ')}`])
  assert.equal(verb(spec,{}),'フウ',spec);
 assert.equal(verb(`知ら/シラ/動詞,一般,* ない/ナイ/助動詞,*,* ${K} を/ヲ/助詞,格助詞,* ${V('装う','ヨソオウ')}`,{}),'ふう','風を装う');
 assert.equal(verb(`と/ト/助詞,格助詞,* いっ/イッ/動詞,一般,* た/タ/助動詞,*,* ${K} で/デ/助詞,格助詞,*`,{}),'ふう','といった風で');
 assert.equal(verb(`${K} ${DE} ${V('舞う','マウ')}`,{}),'カゼ');
});
