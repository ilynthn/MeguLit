// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* An Anki card is headed by the dictionary form (大きい), so its reading, its voice and the note it is saved to are that form's. A click on 大きく used
   to give 大きい おおきく, one on 気に入った 気に入る きにいった, each a note of its own beside the right one.
   The words are SudachiDict Full 20261015 and UniDic output (surface/reading/dictionary form/normalized form/part of speech/lexeme/pitch), the entries
   those of JMdict. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {LocalLearning}=require('../core/learning-native.cjs'),{Anki}=require('../core/anki.cjs'),{Reader}=require('../services/reader.cjs');
const ENTRIES=[
 {id:1004550,spellings:['ことが出来る','事ができる','事が出来る'],readings:['ことができる'],pos:['Ichidan verb','expressions (phrases, clauses, etc.)']},
 {id:1221690,spellings:['気になる'],readings:['きになる'],pos:["Godan verb with 'ru' ending",'expressions (phrases, clauses, etc.)']},
 {id:1221740,spellings:['気に入る','気にいる'],readings:['きにいる'],pos:["Godan verb with 'ru' ending",'expressions (phrases, clauses, etc.)']},
 {id:1226360,spellings:['吃驚','喫驚'],readings:['びっくり','ビックリ'],pos:['adverb (fukushi)','intransitive verb','noun or participle which takes the aux. verb suru','noun or verb acting prenominally']},
 {id:1264650,spellings:['限界'],readings:['げんかい'],pos:['noun (common) (futsuumeishi)',"nouns which may take the genitive case particle 'no'"]},
 {id:1283190,spellings:['高い','高価い','高ーい'],readings:['たかい','たかーい','たっけー','たっかーい'],pos:['adjective (keiyoushi)']},
 {id:1315720,spellings:['持つ'],readings:['もつ'],pos:["Godan verb with 'tsu' ending",'intransitive verb','transitive verb']},
 {id:1319210,spellings:['七','７','漆','柒'],readings:['しち','なな','なあ','ひち','な'],pos:['numeric']},
 {id:1326920,spellings:['取り柄','取り得','取柄','取得','取りえ'],readings:['とりえ'],pos:['noun (common) (futsuumeishi)']},
 {id:1346150,spellings:['勝つ','克つ','贏つ'],readings:['かつ'],pos:["Godan verb with 'tsu' ending",'intransitive verb']},
 {id:1358280,spellings:['食べる','喰べる'],readings:['たべる'],pos:['Ichidan verb','transitive verb']},
 {id:1404340,spellings:['息をつく','息を吐く','息を付く'],readings:['いきをつく'],pos:["Godan verb with 'ku' ending",'expressions (phrases, clauses, etc.)']},
 {id:1404975,spellings:['早い','速い','疾い','捷い','迅い'],readings:['はやい','はえー','はっやい','はっやーい','はやーい'],pos:['adjective (keiyoushi)']},
 {id:1419380,spellings:['弾ける'],readings:['はじける'],pos:['Ichidan verb','intransitive verb']},
 {id:1437060,spellings:['摘む','抓む'],readings:['つむ'],pos:["Godan verb with 'mu' ending",'transitive verb']},
 {id:1512670,spellings:['勉強'],readings:['べんきょう'],pos:['intransitive verb','noun (common) (futsuumeishi)','noun or participle which takes the aux. verb suru','transitive verb']},
 {id:1547720,spellings:['来る','來る'],readings:['くる','クる'],pos:['Kuru verb - special class','auxiliary verb','intransitive verb']},
 {id:1578850,spellings:['行く','往く'],readings:['いく','ゆく','イク'],pos:['Godan verb - Iku/Yuku special class','auxiliary verb','intransitive verb']},
 {id:1583260,spellings:['避ける','除ける'],readings:['さける','よける'],pos:['Ichidan verb','intransitive verb','transitive verb']},
 {id:1586420,spellings:['暖かい','温かい','暖い'],readings:['あたたかい','あったかい','あったけー'],pos:['adjective (keiyoushi)']},
 {id:1587040,spellings:['言う','云う','謂う'],readings:['いう','ゆう'],pos:["Godan verb with 'u' ending",'intransitive verb','transitive verb']},
 {id:1588880,spellings:['大きい','巨きい'],readings:['おおきい'],pos:['adjective (keiyoushi)']},
 {id:1598080,spellings:['摘む','摘まむ','撮む','抓む'],readings:['つまむ'],pos:["Godan verb with 'mu' ending",'transitive verb']},
 {id:1605820,spellings:['良い','好い','善い','佳い','吉い','宜い'],readings:['よい','えい'],pos:['adjective (keiyoushi)','suffix']},
 {id:1858020,spellings:['息を吐く','息をはく'],readings:['いきをはく'],pos:["Godan verb with 'ku' ending",'expressions (phrases, clauses, etc.)']},
 {id:2037260,spellings:['迎えに来る','迎えにくる'],readings:['むかえにくる'],pos:['Kuru verb - special class','expressions (phrases, clauses, etc.)']},
 {id:2125270,spellings:['眉をひそめる','眉を顰める'],readings:['まゆをひそめる'],pos:['Ichidan verb','expressions (phrases, clauses, etc.)']},
 {id:2179120,spellings:['ため息をつく','溜息をつく','溜息を吐く','溜め息をつく','ため息を吐く','溜め息を吐く'],readings:['ためいきをつく'],pos:["Godan verb with 'ku' ending",'expressions (phrases, clauses, etc.)']},
 {id:2844997,spellings:['抱く'],readings:['だく'],pos:["Godan verb with 'ku' ending",'transitive verb']},
 {id:2847804,spellings:['耐えきれる'],readings:['たえきれる'],pos:['Ichidan verb','intransitive verb']},
 {id:2864648,spellings:['眉をしかめる','眉を顰める'],readings:['まゆをしかめる'],pos:['Ichidan verb','expressions (phrases, clauses, etc.)']}
];
function words(spec){let at=0;return spec.split(' ').map(piece=>{const [surface,reading,base,normalized,pos,lexeme,pitch]=piece.split('/'),start=at;at+=[...surface].length;
 const grammar=pos.split('|'),[own,said]=(lexeme||'').split('=');
 return {surface,reading,base_form:base||surface,normalized:normalized||base||surface,grammar,pos:grammar[0],start,end:at,pitch:pitch?pitch.split(',').map(Number):[],lexeme:lexeme?{base:own,reading:said}:null};});}
function learning(spec){
 const L=new LocalLearning(path.join(os.tmpdir(),'megulit-card-reading'));
 L.tokenizeWhole=async()=>words(spec);L.tokenize=async text=>words(ALONE[text]||spec);
 L.load=function(){if(this.index)return;this.index=new Map();this.byId=new Map();this.english=new Map();
  for(const e of ENTRIES){this.byId.set(e.id,{definitions:['-'+e.id],...e});for(const k of new Set([...e.spellings,...e.readings]))this.index.set(k,[...(this.index.get(k)||[]),e.id]);}};
 return L;
}
/* a click on the word between the bars, 「＋ Anki」, and what Anki then holds */
function desk(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-card-')),notes=[],spoken=[];t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 t.mock.method(Anki.prototype,'prepareModel',async()=>({available:['Word','WordReading','Pitch','PartOfSpeech','Meaning','Sentence','Audio'],owned:true}));
 t.mock.method(Anki.prototype,'call',async(c,action,p)=>{
  if(action==='findNotes'){const tag=/tag:megulit::([a-f0-9]{64})/.exec(p.query)?.[1],word=/Word:"([^"]*)"/.exec(p.query)?.[1];
   return notes.filter(n=>tag?n.tags.includes('megulit::'+tag):/tag:megulit::cardkey/.test(p.query)?false:n.fields.Word===word).map(n=>n.id);}
  if(action==='notesInfo')return p.notes.map(id=>notes.find(n=>n.id===id)).map(n=>({noteId:n.id,fields:Object.fromEntries(Object.entries(n.fields).map(([k,value])=>[k,{value}]))}));
  if(action==='addNote'){notes.push({id:notes.length+1,...p.note});return notes.length;}
  if(action==='updateNoteFields'){Object.assign(notes.find(n=>n.id===p.note.id).fields,p.note.fields);return null;}
  if(action==='addTags'){for(const id of p.notes)notes.find(n=>n.id===id).tags.push(p.tags);return null;}
  if(action==='createDeck')return 1;
  if(action==='storeMediaFile')return p.filename;
  throw Error('unexpected '+action);
 });
 const mine=async(line,spec,ruby,args)=>{
  const [before,word]=line.split('|'),start=[...before].length,L=learning(spec),config={ankiAudio:true,ankiGameMedia:false,ankiVoiceIsolate:false,ankiDeck:'test',ankiModel:'test'};
  const reader=Object.assign(Object.create(Reader.prototype),{root,gameId:'',runtime:{config:()=>config,learning:()=>L,emit:()=>{},services:()=>({ensureSpeech:async()=>{}}),
   speech:()=>({synthesize:async w=>{spoken.push([w.surface,w.reading,w.pitch]);return {data:'UklGRg=='};}})},gal:ruby?{gameRuby:{dict:()=>ruby}}:null,
   sentenceTranslation:()=>({translation:'',translationSource:''}),prepareMiningModel:async()=>{},mine:async()=>null,invoke:async()=>({entries:[]})});
  return reader.v4('anki',{text:line.replaceAll('|',''),start,end:start+[...word].length,...args});
 };
 return {mine,notes,spoken,cards:()=>notes.map(n=>[n.fields.Word,n.fields.WordReading]),pitches:()=>notes.map(n=>n.fields.Pitch)};
}
/* the dictionary forms by themselves */
const ALONE={
 '気に入る':'気に入る/キニイル///動詞|一般|*|*|五段-ラ行|終止形-一般',
 '耐えきれる':'耐え/タエ/耐える//動詞|一般|*|*|下一段-ア行|連用形-一般/耐える=タエル/2 きれる/キレル//切れる/動詞|非自立可能|*|*|下一段-ラ行|終止形-一般/きれる=キレル/2',
 '勉強する':'勉強/ベンキョウ///名詞|普通名詞|サ変可能/勉強=ベンキョウ/0 する/スル//為る/動詞|非自立可能|*|*|サ行変格|終止形-一般/する=スル/0',
 '抱く':'抱く/だく///動詞|一般|*|*|五段-カ行|終止形-一般',
 'びっくりする':'びっくり/ビックリ///名詞|普通名詞|サ変可能/びっくり=ビックリ/3 する/スル//為る/動詞|非自立可能|*|*|サ行変格|終止形-一般/する=スル/0',
 '取得する':'取得/シュトク///名詞|普通名詞|サ変可能/取得=シュトク/0 する/スル//為る/動詞|非自立可能|*|*|サ行変格|終止形-一般/する=スル/0',
 '弾ける':'弾ける/はじける///動詞|一般|*|*|下一段-カ行|終止形-一般/弾ける=ヒケル',
 '勝つ':'勝つ/カツ///動詞|一般|*|*|五段-タ行|終止形-一般/勝つ=カツ/1',
 '持つ':'持つ/モツ///動詞|一般|*|*|五段-タ行|終止形-一般/持つ=モツ/1',
 '早い':'早い/ハヤイ///形容詞|一般|*|*|形容詞|終止形-一般/早い=ハヤイ/2',
 'ビックリする':'ビックリ/ビックリ//びっくり/名詞|普通名詞|サ変可能/ビックリ=ビックリ/3 する/スル//為る/動詞|非自立可能|*|*|サ行変格|終止形-一般/する=スル/0',
 '気になる':'気/キ///名詞|普通名詞|一般/気=キ/0 に/ニ///助詞|格助詞/に=ニ なる/ナル//成る/動詞|非自立可能|*|*|五段-ラ行|終止形-一般/なる=ナル/1',
 '息を吐く':'息/イキ///名詞|普通名詞|一般/息=イキ/1 を/ヲ///助詞|格助詞/を=ヲ 吐く/ハク///動詞|一般|*|*|五段-カ行|終止形-一般/吐く=ハク/1',
 '眉を顰める':'眉/マユ///名詞|普通名詞|一般/眉=マユ/1 を/ヲ///助詞|格助詞/を=ヲ 顰める/シカメル///動詞|一般|*|*|下一段-マ行|終止形-一般/顰める=シカメル/0,3',
 '迎えに来る':'迎え/ムカエ/迎える//動詞|一般|*|*|下一段-ア行|連用形-一般/迎える=ムカエル/0 に/ニ///助詞|格助詞/に=ニ 来る/クル///動詞|非自立可能|*|*|カ行変格|終止形-一般/来る=クル/1',
 'ことが出来る':'こと/コト///名詞|普通名詞|一般/こと=コト/2 が/ガ///助詞|格助詞/が=ガ 出来る/デキル///動詞|非自立可能|*|*|上一段-カ行|終止形-一般/出来る=デキル/2'
};
const LINES={
 '声が|大きく|なる。':'声/コエ///名詞|普通名詞|一般/声=コエ/1 が/ガ///助詞|格助詞/が=ガ 大きく/オオキク/大きい//形容詞|一般|*|*|形容詞|連用形-一般/大きい=オオキイ/3 なる/ナル//成る/動詞|非自立可能|*|*|五段-ラ行|終止形-一般/なる=ナル/1 。/。///補助記号|句点',
 '値段が|高く|なる。':'値段/ネダン///名詞|普通名詞|一般/値段=ネダン/0 が/ガ///助詞|格助詞/が=ガ 高く/タカク/高い//形容詞|一般|*|*|形容詞|連用形-一般/高い=タカイ/2 なる/ナル//成る/動詞|非自立可能|*|*|五段-ラ行|終止形-一般/なる=ナル/1 。/。///補助記号|句点',
 '彼女が|気に入った|。':'彼女/カノジョ///代名詞/彼女=カノジョ/1 が/ガ///助詞|格助詞/が=ガ 気に入っ/キニイッ/気に入る//動詞|一般|*|*|五段-ラ行|連用形-促音便 た/タ///助動詞|*|*|*|助動詞-タ|終止形-一般/た=タ 。/。///補助記号|句点',
 '|気に入る|。':'気に入る/キニイル///動詞|一般|*|*|五段-ラ行|終止形-一般 。/。///補助記号|句点',
 '|耐えきれなかった|。':'耐え/タエ/耐える//動詞|一般|*|*|下一段-ア行|連用形-一般/耐える=タエル/2 きれ/キレ/きれる/切れる/動詞|非自立可能|*|*|下一段-ラ行|未然形-一般/きれる=キレル/2 なかっ/ナカッ/ない//助動詞|*|*|*|助動詞-ナイ|連用形-促音便/ない=ナイ た/タ///助動詞|*|*|*|助動詞-タ|終止形-一般/た=タ 。/。///補助記号|句点',
 '|勉強した|。':'勉強/ベンキョウ///名詞|普通名詞|サ変可能/勉強=ベンキョウ/0 し/シ/する/為る/動詞|非自立可能|*|*|サ行変格|連用形-一般/する=スル/0 た/タ///助動詞|*|*|*|助動詞-タ|終止形-一般/た=タ 。/。///補助記号|句点',
 'もう|限界|だ。':'もう/モウ///副詞/もう=モウ/0,1 限界/ゲンカイ///名詞|普通名詞|一般/限界=ゲンカイ/0 だ/ダ///助動詞|*|*|*|助動詞-ダ|終止形-一般/だ=ダ 。/。///補助記号|句点',
 '|食べた|。':'食べ/タベ/食べる//動詞|一般|*|*|下一段-バ行|連用形-一般/食べる=タベル/2 た/タ///助動詞|*|*|*|助動詞-タ|終止形-一般/た=タ 。/。///補助記号|句点',
 '今すぐ|行こう|。':'今/イマ///名詞|普通名詞|副詞可能/今=イマ/1 すぐ/スグ//直ぐ/副詞/すぐ=スグ/1 行こう/イコウ/行く//動詞|非自立可能|*|*|五段-カ行|意志推量形/行く=イク/0 。/。///補助記号|句点',
 '|抱いて|。':'抱い/だい/抱く//動詞|一般|*|*|五段-カ行|連用形-イ音便 て/テ///助詞|接続助詞/て=テ 。/。///補助記号|句点',
 '|びっくりした|。':'びっくり/ビックリ///名詞|普通名詞|サ変可能/びっくり=ビックリ/3 し/シ/する/為る/動詞|非自立可能|*|*|サ行変格|連用形-一般/する=スル/0 た/タ///助動詞|*|*|*|助動詞-タ|終止形-一般/た=タ 。/。///補助記号|句点',
 '|良く|なる。':'良く/ヨク/良い//形容詞|非自立可能|*|*|形容詞|連用形-一般/良い=ヨイ/1 なる/ナル//成る/動詞|非自立可能|*|*|五段-ラ行|終止形-一般/なる=ナル/1 。/。///補助記号|句点',
 '|温かく|なる。':'温かく/アタタカク/温かい//形容詞|一般|*|*|形容詞|連用形-一般/温かい=アタタカイ/4 なる/ナル//成る/動詞|非自立可能|*|*|五段-ラ行|終止形-一般/なる=ナル/1 。/。///補助記号|句点',
 '|言え|。':'言え/イエ/言う//動詞|一般|*|*|五段-ワア行|命令形/言う=イウ/0 。/。///補助記号|句点',
 '|避け|、':'避け/サケ/避ける//動詞|一般|*|*|下一段-カ行|連用形-一般/避ける=サケル/2 、/、///補助記号|読点',
 '免許を|取得した|。':'免許/メンキョ///名詞|普通名詞|サ変可能/免許=メンキョ/1 を/ヲ///助詞|格助詞/を=ヲ 取得/シュトク///名詞|普通名詞|サ変可能/取得=シュトク/0 し/シ/する/為る/動詞|非自立可能|*|*|サ行変格|連用形-一般/する=スル/0 た/タ///助動詞|*|*|*|助動詞-タ|終止形-一般/た=タ 。/。///補助記号|句点',
 'ピアノが|弾けない|。':'ピアノ/ピアノ///名詞|普通名詞|一般/ピアノ=ピアノ/0 が/ガ///助詞|格助詞/が=ガ 弾け/ヒケ/弾ける//動詞|一般|*|*|下一段-カ行|未然形-一般/弾ける=ヒケル/0 ない/ナイ///助動詞|*|*|*|助動詞-ナイ|終止形-一般/ない=ナイ 。/。///補助記号|句点',
 '彼に|勝つ|。':'彼/カレ///代名詞/彼=カレ/1 に/ニ///助詞|格助詞/に=ニ 勝つ/カツ///動詞|一般|*|*|五段-タ行|終止形-一般/勝つ=カツ/1 。/。///補助記号|句点',
 '彼に|勝てる|。':'彼/カレ///代名詞/彼=カレ/1 に/ニ///助詞|格助詞/に=ニ 勝てる/カテル//勝つ/動詞|一般|*|*|下一段-タ行|終止形-一般/勝てる=カテル/2 。/。///補助記号|句点',
 '本を|持つ|。':'本/ホン///名詞|普通名詞|一般/本=ホン/1 を/ヲ///助詞|格助詞/を=ヲ 持つ/モツ///動詞|一般|*|*|五段-タ行|終止形-一般/持つ=モツ/1 。/。///補助記号|句点',
 '本を|持たされた|。':'本/ホン///名詞|普通名詞|一般/本=ホン/1 を/ヲ///助詞|格助詞/を=ヲ 持たさ/モタサ/持たす//動詞|一般|*|*|五段-サ行|未然形-一般/持たす=モタス/2 れ/レ/れる//助動詞|*|*|*|助動詞-レル|連用形-一般/れる=レル た/タ///助動詞|*|*|*|助動詞-タ|終止形-一般/た=タ 。/。///補助記号|句点',
 '早く|来い|。':'早く/ハヤク/早い//形容詞|一般|*|*|形容詞|連用形-一般/早い=ハヤイ/2 来い/コイ/来る//動詞|非自立可能|*|*|カ行変格|命令形/来る=クル/1 。/。///補助記号|句点',
 'だから…|早く|、':'だ/ダ///助動詞|*|*|*|助動詞-ダ|終止形-一般/だ=ダ から/カラ///助詞|接続助詞/から=カラ …/．/.//補助記号|句点 /．/.//補助記号|句点 /．/.//補助記号|句点 早く/ハヤク/早い//形容詞|一般|*|*|形容詞|連用形-一般/早い=ハヤイ/2 、/、///補助記号|読点',
 '|ビックリした|。':'ビックリ/ビックリ//びっくり/名詞|普通名詞|サ変可能/ビックリ=ビックリ/3 し/シ/する/為る/動詞|非自立可能|*|*|サ行変格|連用形-一般/する=スル/0 た/タ///助動詞|*|*|*|助動詞-タ|終止形-一般/た=タ 。/。///補助記号|句点',
 '彼女が|気になって|いる。':'彼女/カノジョ///代名詞/彼女=カノジョ/1 が/ガ///助詞|格助詞/が=ガ 気/キ///名詞|普通名詞|一般/気=キ/0 に/ニ///助詞|格助詞/に=ニ なっ/ナッ/なる/成る/動詞|非自立可能|*|*|五段-ラ行|連用形-促音便/なる=ナル/1 て/テ///助詞|接続助詞/て=テ いる/イル//居る/動詞|非自立可能|*|*|上一段-ア行|終止形-一般/いる=イル/0 。/。///補助記号|句点',
 '俺は|息を吐いた|。':'俺/オレ///代名詞/俺=オレ/0 は/ハ///助詞|係助詞/は=ハ 息/イキ///名詞|普通名詞|一般/息=イキ/1 を/ヲ///助詞|格助詞/を=ヲ 吐い/ハイ/吐く//動詞|一般|*|*|五段-カ行|連用形-イ音便/吐く=ハク/1 た/タ///助動詞|*|*|*|助動詞-タ|終止形-一般/た=タ 。/。///補助記号|句点',
 '彼は|眉を顰めた|。':'彼/カレ///代名詞/彼=カレ/1 は/ハ///助詞|係助詞/は=ハ 眉/マユ///名詞|普通名詞|一般/眉=マユ/1 を/ヲ///助詞|格助詞/を=ヲ 顰め/シカメ/顰める//動詞|一般|*|*|下一段-マ行|連用形-一般/顰める=シカメル/0,3 た/タ///助動詞|*|*|*|助動詞-タ|終止形-一般/た=タ 。/。///補助記号|句点',
 '深く|ため息を吐いた|。':'深く/フカク/深い//形容詞|一般|*|*|形容詞|連用形-一般/深い=フカイ/2 ため息/タメイキ//溜め息/名詞|普通名詞|一般/ため息=タメイキ/3 を/ヲ///助詞|格助詞/を=ヲ 吐い/ハイ/吐く//動詞|一般|*|*|五段-カ行|連用形-イ音便/吐く=ハク/1 た/タ///助動詞|*|*|*|助動詞-タ|終止形-一般/た=タ 。/。///補助記号|句点',
 '君を|迎えに来て|くれた。':'君/キミ///代名詞/君=キミ/0 を/ヲ///助詞|格助詞/を=ヲ 迎え/ムカエ/迎える//動詞|一般|*|*|下一段-ア行|連用形-一般/迎える=ムカエル/0 に/ニ///助詞|格助詞/に=ニ 来/キ/来る//動詞|非自立可能|*|*|カ行変格|連用形-一般/来る=クル/1 て/テ///助詞|接続助詞/て=テ くれ/クレ/くれる/呉れる/動詞|非自立可能|*|*|下一段-ラ行|連用形-一般/くれる=クレル/0 た/タ///助動詞|*|*|*|助動詞-タ|終止形-一般/た=タ 。/。///補助記号|句点',
 '逃げる|ことが出来た|。':'逃げる/ニゲル///動詞|一般|*|*|下一段-ガ行|連体形-一般/逃げる=ニゲル/2 こと/コト///名詞|普通名詞|一般/こと=コト/2 が/ガ///助詞|格助詞/が=ガ 出来/デキ/出来る//動詞|非自立可能|*|*|上一段-カ行|連用形-一般/出来る=デキル/2 た/タ///助動詞|*|*|*|助動詞-タ|終止形-一般/た=タ 。/。///補助記号|句点',
 '裾を|摘んだ|。':'裾/スソ///名詞|普通名詞|一般/裾=スソ/0 を/ヲ///助詞|格助詞/を=ヲ 摘ん/つまん/摘む//動詞|一般|*|*|五段-マ行|連用形-撥音便 だ/ダ//た/助動詞|*|*|*|助動詞-タ|終止形-一般/だ=ダ 。/。///補助記号|句点',
 '花を|摘んだ|。':'花/ハナ///名詞|普通名詞|一般/花=ハナ/2 を/ヲ///助詞|格助詞/を=ヲ 摘ん/ツン/摘む//動詞|一般|*|*|五段-マ行|連用形-撥音便/摘む=ツム/0 だ/ダ//た/助動詞|*|*|*|助動詞-タ|終止形-一般/だ=ダ 。/。///補助記号|句点',
 '|７|だ。':'７/なな/7//名詞|数詞 だ/ダ///助動詞|*|*|*|助動詞-ダ|終止形-一般/だ=ダ 。/。///補助記号|句点'
};
for(const [line,word,reading] of [
 ['声が|大きく|なる。','大きい','おおきい'],
 ['値段が|高く|なる。','高い','たかい'],
 ['彼女が|気に入った|。','気に入る','きにいる'],
 ['|気に入る|。','気に入る','きにいる'],
 ['|耐えきれなかった|。','耐えきれる','たえきれる'],
 ['|勉強した|。','勉強する','べんきょうする'],
 ['もう|限界|だ。','限界','げんかい'],
 ['|食べた|。','食べる','たべる'],
 ['今すぐ|行こう|。','行く','いく'],
 ['|抱いて|。','抱く','だく'],
 ['|びっくりした|。','びっくりする',''],
 ['|良く|なる。','良い','よい'],
 ['|温かく|なる。','温かい','あたたかい'],
 ['|言え|。','言う','いう'],
 ['|避け|、','避ける','さける'],
 ['免許を|取得した|。','取得する','しゅとくする'],
 ['ピアノが|弾けない|。','弾ける','ひける'],
 ['彼に|勝つ|。','勝つ','かつ'],
 ['彼に|勝てる|。','勝つ','かつ'],
 ['本を|持つ|。','持つ','もつ'],
 ['本を|持たされた|。','持つ','もつ'],
 ['早く|来い|。','来る','くる'],
 ['だから…|早く|、','早い','はやい'],
 ['|ビックリした|。','ビックリする',''],
 ['彼女が|気になって|いる。','気になる','きになる'],
 ['俺は|息を吐いた|。','息を吐く','いきをはく'],
 ['彼は|眉を顰めた|。','眉を顰める','まゆをしかめる'],
 ['深く|ため息を吐いた|。','ため息を吐く','ためいきをはいた'],
 ['君を|迎えに来て|くれた。','迎えに来る','むかえにくる'],
 ['逃げる|ことが出来た|。','ことが出来る','ことができる'],
 ['裾を|摘んだ|。','摘む','つまむ'],
 ['花を|摘んだ|。','摘む','つむ']
])test('the card of '+line+' reads '+(reading||'nothing, being kana'),async t=>{
 const {mine,cards}=desk(t);await mine(line,LINES[line]);assert.deepEqual(cards(),[[word,reading]]);
});
test('the card speaks its word, the speech button the word in the line',async t=>{
 const {mine,spoken}=desk(t),line='声が|大きく|なる。';await mine(line,LINES[line]);
 assert.deepEqual(spoken[0],['大きい','おおきい',[3]]);
 const said=await learning(LINES[line]).word({text:line.replaceAll('|',''),start:2,end:5});
 assert.deepEqual([said.surface,said.reading],['大きく','オオキク']);
});
test('so is a word in kana, and a word in its dictionary form is left as it was read',async()=>{
 const word=async line=>{const [before,word]=line.split('|'),start=[...before].length;return learning(LINES[line]).word({text:line.replaceAll('|',''),start,end:start+[...word].length});};
 assert.equal((await word('|びっくりした|。')).baseReading,'びっくりする');assert.equal((await word('もう|限界|だ。')).baseReading,undefined);
 assert.equal((await word('|７|だ。')).baseReading,undefined);
});
test('the pitch is that of the word on the card: 勝つ ①, not 勝てる ②',async t=>{
 const {mine,cards,pitches,spoken,notes}=desk(t);for(const line of ['彼に|勝てる|。','本を|持たされた|。','|勉強した|。'])await mine(line,LINES[line]);
 for(const line of ['彼女が|気になって|いる。','|耐えきれなかった|。']){await mine(line,LINES[line]);assert.equal(pitches().pop(),'','not the pitch of its first word');notes.pop();}
 assert.deepEqual(cards(),[['勝つ','かつ'],['持つ','もつ'],['勉強する','べんきょうする']]);assert.deepEqual(pitches(),['①','①','⓪']);assert.deepEqual(spoken.filter(w=>w[0]==='勝つ'),[['勝つ','かつ',[1]]]);
});
test('a card keeps its pitch when another form of the word is added',async t=>{
 const {mine,cards,pitches,notes}=desk(t);for(const line of ['彼に|勝つ|。','彼に|勝てる|。','本を|持つ|。','本を|持たされた|。'])await mine(line,LINES[line]);
 assert.deepEqual(cards(),[['勝つ','かつ'],['持つ','もつ']]);assert.deepEqual(pitches(),['①','①']);
 await mine('|気に入る|。',LINES['|気に入る|。']);notes[2].fields.Pitch='⓪';await mine('彼女が|気に入った|。',LINES['彼女が|気に入った|。']);assert.equal(notes.length,3);assert.equal(pitches()[2],'⓪');
});
test('the pitch picked on the card of 大きく goes to that of 大きい',async t=>{
 const {mine,pitches}=desk(t),line='声が|大きく|なる。',spec=LINES[line].replace('=オオキイ/3','=オオキイ/1,3');assert.notEqual(spec,LINES[line]);
 await mine(line,spec,null,{pitchChoice:1});assert.deepEqual(pitches(),['①']);
});
test('花を摘んだ and 裾を摘んだ are two words, each with a note of its own',async t=>{
 const {mine,cards}=desk(t);for(const line of ['花を|摘んだ|。','裾を|摘んだ|。','花を|摘んだ|。'])await mine(line,LINES[line]);
 assert.deepEqual(cards(),[['摘む','つむ'],['摘む','つまむ']]);
});
test('気に入った and 気に入る are one note',async t=>{
 const {mine,cards}=desk(t);for(const line of ['彼女が|気に入った|。','|気に入る|。','彼女が|気に入った|。'])await mine(line,LINES[line]);
 assert.deepEqual(cards(),[['気に入る','きにいる']]);
});
for(const reading of ['オオキク','おおきく'])test('a note saved with the reading of the line ('+reading+') is found again and put right',async t=>{
 const {mine,cards,notes}=desk(t),line='声が|大きく|なる。';
 const old={surface:'大きく',base:'大きい',reading,pitch:[],pos:'',meaning:'',sentence:'声が大きくなる。'};
 await new Anki().sync(old,{ankiDeck:'test',ankiModel:'test'},null);assert.deepEqual(cards(),[['大きい','おおきく']]);
 const again=await mine(line,LINES[line]);
 assert.equal(again.id,notes[0].id);assert.deepEqual(cards(),[['大きい','おおきい']]);
 const L=LINES[line],plain='声が|大きい|。',next=await mine(plain,L.split(' ').slice(0,2).join(' ')+' 大きい/オオキイ///形容詞|一般|*|*|形容詞|終止形-一般/大きい=オオキイ/3 。/。///補助記号|句点');
 assert.deepEqual([next.id,next.updated,notes.length],[again.id,true,1]);
});
test('a card of ビックリした, read as it is written, is found as well',async t=>{
 const {mine,notes}=desk(t),line='|ビックリした|。',L=learning(LINES[line]),{baseReading,...old}=await L.word({text:'ビックリした。',start:0,end:6});
 assert.deepEqual([old.reading,baseReading],['ビックリした','ビックリする']);
 await new Anki().sync(old,{ankiDeck:'test',ankiModel:'test'},null);const again=await mine(line,LINES[line]);assert.deepEqual([again.updated,notes.length],[true,1]);
});
test('a reading the game writes over the word stays that of the card',async t=>{
 const {mine,cards}=desk(t),line='声が|大きく|なる。';await mine(line,LINES[line],{'大きく':'でかく'});
 assert.deepEqual(cards(),[['大きい','でかく']]);
});
test('without a lexeme the reading is the one that begins as the word was said',async()=>{
 const line='|避け|、',said=async reading=>{const L=learning(LINES[line]);L.tokenizeWhole=async()=>words(LINES[line]).map((w,i)=>({...w,lexeme:null,...(i?{}:{reading})}));return (await L.word({text:'避け、',start:0,end:2})).baseReading;};
 assert.deepEqual([await said('サケ'),await said('ヨケ'),await said('．．ヨケ')],['さける','よける','よける']);
});
test('without a lexeme 勉強した is still 勉強する, and an entry read quite otherwise says nothing',async()=>{
 const bare=async line=>{const [before,word]=line.split('|'),start=[...before].length,L=learning(LINES[line]);L.tokenizeWhole=async()=>words(LINES[line]).map(w=>({...w,lexeme:null}));
  return (await L.word({text:line.replaceAll('|',''),start,end:start+[...word].length})).baseReading;};
 assert.deepEqual([await bare('|勉強した|。'),await bare('ピアノが|弾けない|。')],['べんきょうする',undefined]);
});
test('the pitch is left open when the word by itself is read otherwise or cannot be read',async()=>{
 const line='彼に|勝てる|。',L=learning(LINES[line]),word=await L.word({text:'彼に勝てる。',start:2,end:5}),alone=words(ALONE['勝つ']);
 L.tokenize=async()=>alone;assert.deepEqual((await L.card(word)).pitch,[1]);
 L.tokenize=async()=>alone.map(w=>({...w,reading:'マサツ'}));assert.deepEqual((await L.card(word)).pitch,[]);
 L.tokenize=async()=>{throw Error('worker gone');};const card=await L.card(word);assert.deepEqual([card.surface,card.reading,card.pitch],['勝つ','かつ',[]]);
});
test('of two readings that fit, the longer one is what was said',async()=>{
 const line='声が|大きく|なる。',L=learning(LINES[line]);L.load();const entry=L.byId.get(1588880);
 L.byId.set(1588880,{...entry,readings:['おおきさ','おきい','おおきい']});L.tokenizeWhole=async()=>words(LINES[line]).map(w=>({...w,lexeme:null,reading:w.surface==='大きく'?'オオキク':w.reading}));
 assert.equal((await L.word({text:line.replaceAll('|',''),start:2,end:5})).baseReading,'おおきい');
 L.byId.set(1588880,{...entry,readings:['でっきい']});
 assert.equal((await L.word({text:line.replaceAll('|',''),start:2,end:5})).baseReading,undefined);
});
test('a card found under its old reading is saved even when its new tag is not',async t=>{
 const {mine,cards,notes}=desk(t),line='声が|大きく|なる。',call=Anki.prototype.call;
 await new Anki().sync({surface:'大きく',base:'大きい',reading:'オオキク',pitch:[],pos:'',meaning:'',sentence:''},{ankiDeck:'test',ankiModel:'test'},null);
 const asked=[];t.mock.method(Anki.prototype,'call',async function(c,action,p){asked.push(action);if(action==='addTags'&&asked.filter(a=>a==='addTags').length===1)throw Error('timeout');return call.call(this,c,action,p);});
 const first=await mine(line,LINES[line]);assert.deepEqual([first.updated,cards()],[true,[['大きい','おおきい']]]);
 const again=await mine(line,LINES[line]);assert.deepEqual([again.updated,notes.length],[true,1]);assert.equal(asked.filter(a=>a==='addTags').length,2);
 await mine(line,LINES[line]);assert.equal(asked.filter(a=>a==='addTags').length,2,'a card with its tag gets it no more');
});
