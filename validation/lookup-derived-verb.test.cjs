// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A verb SudachiDict makes from another verb and JMdict does not list: the short causative (持たされた is 持たす + れた, the card showed 持 じ) is looked
   up as the verb it is made from, and that verb keeps its own class (the card of 勝てる called 勝つ 下一段). JMdict rows are jmdict.json entries
   trimmed to the fields used; tokens are SudachiDict Full 20261015 output. */
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os');
const {LocalLearning}=require('../core/learning-native.cjs');
const {createReadingResolver}=require('../core/reading.cjs');
const V5=r=>["Godan verb with '"+r+"' ending"],V1=['Ichidan verb'],row=(id,spelling,reading,pos,freq_rank)=>({id,spellings:spelling.split(' '),readings:[reading],pos,freq_rank,kana_only:false,ke_inf:spelling.split(' ').map(()=>[]),re_inf:[[]],re_restr:[[]],re_nokanji:[false],priority:[],definitions:['-']});
const JM=[
 row(1,'持つ','もつ',V5('tsu'),100),row(2,'持','じ',['noun'],50),row(3,'行く','いく',["Godan verb - Iku/Yuku special class"],20),row(4,'行','ぎょう',['noun'],60),
 row(5,'食べる','たべる',V1,80),row(6,'勝つ','かつ',V5('tsu'),90),row(7,'笑う','わらう',V5('u'),70),row(8,'笑わせる','わらわせる',V1,900),
 row(9,'飲む','のむ',V5('mu'),75),row(10,'飲ます','のます',V5('su'),950),row(11,'開く','あく',V5('ku'),30),row(12,'開く','ひらく',V5('ku'),40),
 row(13,'聞く 聴く','きく',V5('ku'),25),row(14,'聞かす','きかす',V5('su'),960),row(15,'話す','はなす',V5('su'),35),row(16,'石','いし',['noun'],99),
 row(17,'盲探り','めくらさぐり',['noun'],999),row(18,'捲る','めくる',V5('ru'),500),row(19,'油そば','あぶらそば',['noun'],998),row(20,'炙る','あぶる',V5('ru'),501),row(21,'取る','とる',V5('ru'),22),row(22,'睨む','にらむ',V5('mu'),400),row(23,'睨めっこ','にらめっこ',['noun'],997),
];
const VERB='動詞,一般,*,*,',RE=['れ','レ','助動詞,*,*,*,助動詞-レル,連用形-一般','れる'],TA=['た','タ','助動詞,*,*,*,助動詞-タ,終止形-一般','た'];
const LINES={
 '持たされた':[['持たさ','モタサ',VERB+'五段-サ行,未然形-一般','持たす'],RE,TA],
 '行かして':[['行かし','イカシ',VERB+'五段-サ行,連用形-一般','行かす'],['て','テ','助詞,接続助詞,*,*,*,*','て']],
 '食べさす':[['食べさす','タベサス',VERB+'五段-サ行,終止形-一般','食べさす']],
 '開かされた':[['開かさ','ヒラカサ',VERB+'五段-サ行,未然形-一般','開かす'],RE,TA],
 '話さす':[['話さす','ハナサス',VERB+'五段-サ行,終止形-一般','話さす']],
 '勝てる':[['勝てる','カテル',VERB+'下一段-タ行,終止形-一般','勝てる','勝つ']],
 '笑わせてる':[['笑わせ','ワラワセ',VERB+'五段-サ行,命令形','笑わす'],['てる','テル','助動詞,*,*,*,下一段-タ行,終止形-一般','てる']],
 '飲まされた':[['飲まさ','ノマサ',VERB+'五段-サ行,未然形-一般','飲ます'],RE,TA],
 '聴かされた':[['聴かさ','キカサ',VERB+'五段-サ行,未然形-一般','聴かす','聞かす'],RE,TA],
 '食べさせられた':[['食べ','タベ',VERB+'下一段-バ行,未然形-一般','食べる'],['させ','サセ','助動詞,*,*,*,下一段-サ行,未然形-一般','させる'],['られ','ラレ','助動詞,*,*,*,助動詞-レル,連用形-一般','られる'],TA],
 '持たされて':[['持たさ','モタサ',VERB+'五段-サ行,未然形-一般','持たす'],RE,['て','テ','助詞,接続助詞,*,*,*,*','て']],
 '持たされない':[['持たさ','モタサ',VERB+'五段-サ行,未然形-一般','持たす'],['れ','レ','助動詞,*,*,*,助動詞-レル,未然形-一般','れる'],['ない','ナイ','助動詞,*,*,*,助動詞-ナイ,終止形-一般','ない']],
 '笑わそう':[['笑わそう','ワラワソウ',VERB+'五段-サ行,意志推量形','笑わす']],
 'めくらさぐり':[['めくらさ','メクラサ',VERB+'五段-サ行,未然形-一般','めくらす','捲らす'],['ぐり','グリ','副詞,*,*,*,*,*','ぐり']],
 'あぶらそば':[['あぶらそ','アブラソ',VERB+'五段-サ行,意志推量形','あぶらす','炙らす'],['ば','バ','助詞,接続助詞,*,*,*,*','ば']],
 'にらめっこ':[['にらめ','ニラメ',VERB+'下一段-マ行,連用形-一般','にらめる','睨める'],['っこ','ッコ','接尾辞,名詞的,一般,*,*,*','っこ']],
 '石さす':[['石さす','イシサス',VERB+'五段-サ行,終止形-一般','石さす']],
 '食べたす':[['食べたす','タベタス',VERB+'五段-サ行,終止形-一般','食べたす']],
 /* not SudachiDict output: made up to try each condition alone */
 '飲まし':[['飲まし','ノマシ',VERB+'五段-サ行,連用形-一般','飲ます','呑ます']],
 '食べらす':[['食べらす','タベラス',VERB+'五段-サ行,終止形-一般','食べらす']],
 '取さす':[['取さす','トサス',VERB+'五段-サ行,終止形-一般','取さす']],
 '石化す':[['石化す','セッカス',VERB+'五段-サ行,終止形-一般','石化す']],
};
function learning(){
 const L=new LocalLearning(path.join(os.tmpdir(),'megulit-lookup-derived'));L.ready=async()=>{};
 L.raw=async text=>{let at=0;return (LINES[text]||[]).map(([surface,reading,pos,base,normalized=base])=>{const grammar=pos.split(','),t={surface,reading,grammar,pos:grammar[0],base_form:base,normalized,start:at,end:at+[...surface].length,pitch:[]};at=t.end;return t;});};
 L.readings=createReadingResolver(path.join(os.tmpdir(),'no-jmdict.json'));L.furigana=null;
 L.load=function(){if(this.index)return;const index=new Map(),byId=new Map();for(const e of JM){byId.set(e.id,e);for(const k of [...e.spellings,...e.readings])index.set(k,[...(index.get(k)||[]),e.id]);}Object.assign(this,{index,byId,english:new Map()});};
 return L;
}
const click=(text,language='zh')=>learning().request('lookup_at_position',{text,position:0},language);
test('a short causative is looked up as the verb it is made from',async()=>{
 for(const [text,id,base,forms,rule,wordClass] of [
  ['持たされた',1,'持つ',['使役受身','た形／过去形'],'つ→た＋す→さ＋れる','五段动词（一类）'],
  ['行かして',3,'行く',['使役形','て形'],'く→か＋す','五段动词（一类）'],
  ['食べさす',5,'食べる',['使役形'],'去る＋さす','一段动词（二类）'],
  ['話さす',15,'話す',['使役形'],'す→さ＋す','五段动词（一类）'],
 ]){
  const r=await click(text),m=r.morphology;
  assert.deepEqual([r.surface,r.entries[0]?.id,m.base,m.forms,m.rules[0],m.wordClass,m.ambiguity],[text,id,base,forms,rule,wordClass,''],text);
 }
 assert.deepEqual((await click('持たされて')).morphology.rules,['つ→た＋す→さ＋れる','れる→れ＋て'],'て follows れる');
 assert.equal((await click('持たされない')).morphology.rules[1],'れる→れ＋ない');
 assert.deepEqual((await click('笑わそう')).morphology.forms,['使役形','意志形']);
 assert.equal((await click('行かして')).morphology.rules[1],'す→し＋て','行かす is conjugated as a verb in す, without the exception of 行く');
 assert.equal((await click('食べさす','en')).morphology.wordClass,'Ichidan verb (class 2)');
 assert.equal((await click('持たされた','en')).morphology.wordClass,'Godan verb (class 1)');
});
test('it is the verb of the reading the line has (開かされた ひらかされた is ひらく, not あく)',async()=>assert.equal((await click('開かされた')).entries[0].id,12));
test('the verb a word is made from keeps its own class',async()=>{
 const pos=async text=>(await click(text)).entries[0].pos;
 assert.deepEqual(await pos('勝てる'),await pos('持たされた'));assert.equal((await pos('勝てる'))[0],'五段动词（一类动词 · タ行）','the label a click on 勝つ has');
 assert.match((await pos('食べさす'))[0],/^一段动词/);assert.match((await pos('飲まされた'))[0],/^五段动词（一类动词 · サ行）/,'a listed verb is labelled as before');
});
test('a causative that is listed, and the imperative SudachiDict cuts out of 笑わせてる, are read as before',async()=>{
 const listed=await click('飲まされた');assert.deepEqual([listed.entries[0].id,listed.morphology.forms],[10,['れる／られる形','た形／过去形']]);
 const full=await click('食べさせられた');assert.deepEqual([full.entries[0].id,full.morphology.forms,full.morphology.rules[0]],[5,['使役受身','た形／过去形'],'去る＋させる→去る＋られる']);
 assert.equal((await click('聴かされた')).entries[0].id,14);
 assert.equal((await click('笑わせてる')).entries[0].id,8);
 assert.notEqual((await click('石化す')).morphology.base,'石く','no verb is made up');
 assert.notEqual((await click('石さす')).morphology.base,'石る','no verb is made up');
 for(const text of ['食べたす','食べらす','取さす'])assert.ok(!(await click(text)).morphology.forms.includes('使役形'),text+' is no causative');
 assert.equal((await click('飲まし')).entries[0].id,10);
});
test('a listed word that SudachiDict cuts at a causative or potential stays that word (めくらさ｜ぐり, にらめ｜っこ)',async()=>{
 for(const [text,id] of [['めくらさぐり',17],['あぶらそば',19],['にらめっこ',23]]){const r=await click(text);assert.deepEqual([r.surface,r.entries[0].id,r.morphology.forms.includes('使役形')],[text,id,false],text);}
 const L=learning(),whole=await L.request('lookup_exact',{text:'あぶらそば',start:0,end:5});assert.equal(whole.entries[0].id,19);
});
