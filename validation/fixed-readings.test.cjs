// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Words SudachiDict gives a reading that is not the one said today (core/context-reading.cjs, SAID).
   The lines are SudachiDict Full 20261015 output: surface/reading/part of speech/dictionary form; the reading is given for the word only. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {contextReadings}=require('../core/context-reading.cjs');
const {createReadingResolver}=require('../core/reading.cjs');
const kana=s=>s.replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96));
function line(spec){let at=0;return spec.split(' ').map(piece=>{const [surface,reading,pos,base]=piece.split('/'),start=at;at+=[...surface].length;
 const grammar=[...pos.split('-'),'*','*'].slice(0,3);
 return {surface,reading:reading||'カナ',base_form:base||surface,grammar,pos:grammar[0],start,end:at,pitch:[9]};});}
const LINES=[
 ['間近','まぢか','顔//名詞-普通名詞-一般 が//助詞-格助詞 間近/マジカ/形状詞-一般 に//助動詞-助動詞-ダ-連用形-ニ/だ 迫る//動詞-一般-五段-ラ行 。//補助記号-句点'],
 ['間近い','まぢかい','完成//名詞-普通名詞-サ変可能 も//助詞-係助詞 間近い/マジカイ/形容詞-一般-形容詞 。//補助記号-句点'],
 ['身近','みぢか','身近/ミジカ/形状詞-一般 な//助動詞-助動詞-ダ-連体形-一般/だ 人//名詞-普通名詞-一般 の//助詞-格助詞 話//名詞-普通名詞-サ変可能 。//補助記号-句点'],
 ['手近','てぢか','手近/テジカ/名詞-普通名詞-形状詞可能 な//助動詞-助動詞-ダ-連体形-一般/だ 椅子//名詞-普通名詞-一般 に//助詞-格助詞 座る//動詞-一般-五段-ラ行 。//補助記号-句点'],
 ['鼻血','はなぢ','鼻血/ハナジ/名詞-普通名詞-一般 を//助詞-格助詞 拭い//動詞-一般-五段-カ行/拭く た//助動詞-助動詞-タ-終止形-一般 。//補助記号-句点'],
 ['明後日','あさって','本番//名詞-普通名詞-一般 は//助詞-係助詞 明後日/ミョウゴニチ/名詞-普通名詞-副詞可能 だ//助動詞-助動詞-ダ-終止形-一般 。//補助記号-句点'],
 ['昼飯','ひるめし','昼飯/チュウハン/名詞-普通名詞-一般 も//助詞-係助詞 出る//動詞-一般-下一段-ダ行 。//補助記号-句点'],
 ['素性','すじょう','彼女//代名詞 の//助詞-格助詞 素性/ソセイ/名詞-普通名詞-一般 が//助詞-格助詞 ばれ//動詞-一般-下一段-ラ行/ばれる た//助動詞-助動詞-タ-終止形-一般 。//補助記号-句点'],
 ['素性','すじょう','素性/ソセイ/名詞-普通名詞-一般 調査//名詞-普通名詞-サ変可能 を//助詞-格助詞 頼む//動詞-一般-五段-マ行 。//補助記号-句点'],
 ['素性','そせい','素性/ソセイ/名詞-普通名詞-一般 判定//名詞-普通名詞-サ変可能 を//助詞-格助詞 する//動詞-非自立可能-サ行変格 。//補助記号-句点'],
 ['素性','そせい','素性/ソセイ/名詞-普通名詞-一般 を//助詞-格助詞 抽出//名詞-普通名詞-サ変可能 する//動詞-非自立可能-サ行変格 。//補助記号-句点'],
 ['素性','そせい','主辞//名詞-普通名詞-一般 素性/ソセイ/名詞-普通名詞-一般 を//助詞-格助詞 使う//動詞-一般-五段-ワア行 。//補助記号-句点'],
 ['近々','ちかぢか','近々/チカジカ/名詞-普通名詞-副詞可能 また//副詞 来//動詞-非自立可能-カ行変格/来る ます//助動詞-助動詞-マス-終止形-一般 。//補助記号-句点'],
 ['間近く','まぢかく','間近く/マジカク/形容詞-一般-形容詞/間近い 迫っ//動詞-一般-五段-ラ行/迫る た//助動詞-助動詞-タ-終止形-一般 。//補助記号-句点'],
 ['間近かっ','まぢかかっ','別れ//名詞-普通名詞-一般 は//助詞-係助詞 間近かっ/マジカカッ/形容詞-一般-形容詞/間近い た//助動詞-助動詞-タ-終止形-一般 。//補助記号-句点'],
 ['正気','しょうき','「//補助記号-括弧開 正気/セイキ/名詞-普通名詞-一般 に//助詞-格助詞 戻っ//動詞-一般-五段-ラ行/戻る た//助動詞-助動詞-タ-終止形-一般 な//助詞-終助詞 」//補助記号-括弧閉'],
 ['一物','いちもつ','胸//名詞-普通名詞-一般 に//助詞-格助詞 手//名詞-普通名詞-助数詞可能 を//助詞-格助詞 当て//動詞-一般-下一段-タ行/当てる 一物/イチブツ/名詞-普通名詞-一般 を//助詞-格助詞 隠し//動詞-一般-五段-サ行/隠す た//助動詞-助動詞-タ-終止形-一般 。//補助記号-句点'],
 ['頭数','あたまかず','頭数/トウスウ/名詞-普通名詞-一般 を//助詞-格助詞 数える//動詞-一般-下一段-ア行 。//補助記号-句点'],
 ['頭数','あたまかず','そもそも//名詞-普通名詞-副詞可能 頭数/トウスウ/名詞-普通名詞-一般 に//助詞-格助詞 入れる//動詞-一般-下一段-ラ行 な//助詞-終助詞 。//補助記号-句点'],
 ['頭数','あたまかず','全く//副詞 頭数/トウスウ/名詞-普通名詞-一般 が//助詞-格助詞 足り//動詞-一般-上一段-ラ行/足りる ない//助動詞-助動詞-ナイ-終止形-一般 。//補助記号-句点'],
 ['頭数','とうすう','飼育//名詞-普通名詞-サ変可能 頭数/トウスウ/名詞-普通名詞-一般 が//助詞-格助詞 増え//動詞-一般-下一段-ア行/増える た//助動詞-助動詞-タ-終止形-一般 。//補助記号-句点'],
 ['頭数','とうすう','牛//名詞-普通名詞-一般 の//助詞-格助詞 頭数/トウスウ/名詞-普通名詞-一般 を//助詞-格助詞 調査//名詞-普通名詞-サ変可能 する//動詞-非自立可能-サ行変格 。//補助記号-句点'],
 ['頭数','とうすう','多//接頭辞 頭数/トウスウ/名詞-普通名詞-一般 の//助詞-格助詞 飼育//名詞-普通名詞-サ変可能 だ//助動詞-助動詞-ダ-終止形-一般 。//補助記号-句点'],
 ['城内','じょうない','城内/キウチ/名詞-固有名詞-人名 の//助詞-格助詞 兵士//名詞-普通名詞-一般 が//助詞-格助詞 集まる//動詞-一般-五段-ラ行 。//補助記号-句点'],
 ['城内','じょうない','城内/キウチ/名詞-固有名詞-人名 は//助詞-係助詞 騒然//形状詞-タリ と//助詞-格助詞 し//動詞-非自立可能-サ行変格/する た//助動詞-助動詞-タ-終止形-一般 。//補助記号-句点'],
 ['城内','じょうない','城内/キウチ/名詞-固有名詞-人名'],
 ['城内','きうち','城内/キウチ/名詞-固有名詞-人名 さん//接尾辞-名詞的-一般 が//助詞-格助詞 来//動詞-非自立可能-カ行変格/来る た//助動詞-助動詞-タ-終止形-一般 。//補助記号-句点'],
 ['城内','きうち','城内/キウチ/名詞-固有名詞-人名 先生//名詞-普通名詞-一般 、//補助記号-読点 待っ//動詞-一般-五段-タ行/待つ て//助詞-接続助詞 。//補助記号-句点'],
 ['跫音','あしおと','廊下//名詞-普通名詞-一般 で//助詞-格助詞 跫音/キョウオン/名詞-普通名詞-一般 が//助詞-格助詞 し//動詞-非自立可能-サ行変格/する た//助動詞-助動詞-タ-終止形-一般 。//補助記号-句点'],
 ['転生','てんせい','異世界//名詞-普通名詞-一般 に//助詞-格助詞 転生/テンショウ/名詞-普通名詞-サ変可能 し//動詞-非自立可能-サ行変格/する た//助動詞-助動詞-タ-終止形-一般 。//補助記号-句点'],
 ['隙','すき','みんな//名詞-普通名詞-副詞可能 が//助詞-格助詞 考え//動詞-一般-下一段-ア行/考える て//助詞-接続助詞 いる//動詞-非自立可能-上一段-ア行 隙/ヒマ/名詞-普通名詞-形状詞可能 に//助動詞-助動詞-ダ-連用形-ニ/だ 、//補助記号-読点 逃げ//動詞-一般-下一段-ガ行/逃げる た//助動詞-助動詞-タ-終止形-一般 。//補助記号-句点'],
 ['隙','すき','おまえ//代名詞 ほど//助詞-副助詞 隙/ヒマ/名詞-普通名詞-形状詞可能 だらけ//接尾辞-形状詞的 な//助動詞-助動詞-ダ-連体形-一般/だ 奴//名詞-普通名詞-一般 は//助詞-係助詞 い//動詞-非自立可能-上一段-ア行/いる ない//助動詞-助動詞-ナイ-終止形-一般 。//補助記号-句点'],
 ['隙','ひま','あまり//副詞 隙/ヒマ/名詞-普通名詞-形状詞可能 な//助動詞-助動詞-ダ-連体形-一般/だ 晩//名詞-普通名詞-副詞可能 に//助詞-格助詞 来//動詞-非自立可能-カ行変格/来る た//助動詞-助動詞-タ-終止形-一般 。//補助記号-句点'],
 ['木偶','でく','あの//連体詞 木偶/モクグウ/名詞-普通名詞-一般 人形//名詞-普通名詞-一般 に//助詞-格助詞 は//助詞-係助詞 魂//名詞-普通名詞-一般 が//助詞-格助詞 ない//形容詞-非自立可能-形容詞 。//補助記号-句点'],
 ['木偶','もくぐう','木偶/モクグウ/名詞-普通名詞-一般 が//助詞-格助詞 並ぶ//動詞-一般-五段-バ行 。//補助記号-句点'],
];
const PITCH={'間近':[0,1],'間近い':[],'身近':[0],'手近':[],'鼻血':[0],'明後日':[2],'昼飯':[0],'素性':[],'正気':[0,1],'一物':[],'頭数':[],'城内':[1],'跫音':[0,3,4],'転生':[0],'隙':[0],'木偶':[],'近々':[],'間近く':[],'間近かっ':[]};
test('明後日, 素性, 身近 and other words are read as they are said',()=>{
 const said=LINES.map(([word,,spec])=>{const tokens=line(spec);return word+' '+kana(contextReadings(tokens)[tokens.findIndex(t=>t.surface===word)].reading);});
 assert.deepEqual(said,LINES.map(([word,reading])=>word+' '+reading));
});
test('the accent of the old reading goes, and the one of the new reading comes where SudachiDict has it',()=>{
 const pitch=Object.fromEntries(LINES.filter(([,reading])=>!['きうち','ひま','もくぐう','とうすう','そせい'].includes(reading)).map(([word,,spec])=>{const tokens=line(spec),i=tokens.findIndex(t=>t.surface===word);return [word,contextReadings(tokens)[i].pitch];}));
 assert.deepEqual(pitch,PITCH);
});
test('無性 in 無性に keeps むしょう, though the dictionary lists 無性 alone as むせい only',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-fixed-')),file=path.join(dir,'jmdict.json');
 fs.writeFileSync(file,JSON.stringify([{spellings:['無性'],readings:['むせい']},{spellings:['無性に'],readings:['むしょうに']}]));
 const settle=spec=>kana(createReadingResolver(file).settle(line(spec))[0].reading);
 try{
  assert.equal(settle('無性/ムショウ/名詞-普通名詞-一般 に/ニ/助詞-格助詞 腹//名詞-普通名詞-一般'),'むしょう');
  assert.equal(settle('無性/ムショウ/名詞-普通名詞-一般 の/ノ/助詞-格助詞 花//名詞-普通名詞-一般'),'むせい');
  assert.equal(settle('無性/ムショウ/名詞-普通名詞-一般'),'むせい');
  assert.equal(settle('無性/ムジョウ/名詞-普通名詞-一般 に/ニ/助詞-格助詞'),'むせい');
  const apart=line('無性/ムショウ/名詞-普通名詞-一般 に/ニ/助詞-格助詞');apart[1].start++;apart[1].end++;
  assert.equal(kana(createReadingResolver(file).settle(apart)[0].reading),'むせい');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('novels and example cards (resolve) read 姐さん ねえさん, not 姐 あね',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-fixed-')),file=path.join(dir,'jmdict.json');
 fs.writeFileSync(file,JSON.stringify([{spellings:['姉','姐'],readings:['あね']},{spellings:['姉さん','姐さん'],readings:['ねえさん','あねさん']},
  {spellings:['傍','端'],readings:['はた']},{spellings:['側','傍'],readings:['そば']},{spellings:['側から','傍から'],readings:['そばから']},{spellings:['端から','傍から'],readings:['はたから']},
  {spellings:['多'],readings:['た']},{spellings:['大過ぎる','多過ぎる'],readings:['おおすぎる']}]));
 const resolve=spec=>{const [token]=createReadingResolver(file).resolve(line(spec));return token.reading+' '+token.readingSource;};
 try{
  assert.equal(resolve('姐/ネエ/名詞-普通名詞-一般 さん/サン/接尾辞-名詞的-一般'),'ねえ dictionary');
  assert.equal(resolve('姐/ネエ/名詞-普通名詞-一般 が/ガ/助詞-格助詞'),'あね dictionary');
  assert.equal(resolve('傍/ソバ/名詞-普通名詞-副詞可能 から/カラ/助詞-格助詞'),'はた dictionary','はたから is the same word');
  assert.equal(resolve('多/オー/形容詞-一般 過ぎる/スギル/動詞-非自立可能'),'た dictionary','no long mark over kanji');
  assert.equal(resolve('多/オオ/形容詞-一般 過ぎる/スギル/動詞-非自立可能'),'おお dictionary');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
