// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02 WHITE ALBUM2（白色相簿2）: after a restart the hero's name 春希 was read もの on every line. One line of the script writes もの
   beside it, no dictionary lists the name, and the game's character names had not come from VNDB (offline). What an author writes beside
   a word belongs to that line; another line may use it only when it is how the word is read. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-reading-scope-'));process.env.MEGULIT_ROOT=process.env.MEGULIT_WORK=root;
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));
const dictionary=path.join(root,'runtime','dictionaries');fs.mkdirSync(dictionary,{recursive:true});
/* the readings JMdict gives these spellings */
fs.writeFileSync(path.join(dictionary,'jmdict.json'),JSON.stringify(Object.entries({春:['はる'],希:['まれ','き'],千:['せん','ち'],草:['くさ','そう'],十:['じゅう','とお','と'],郎:['ろう'],
 北:['きた','ほく'],原:['はら','げん'],学:['がく'],校:['こう'],風:['かぜ','ふう'],剣:['けん','つるぎ'],聖:['せい','ひじり']}).map(([spelling,readings],id)=>({id,spellings:[spelling],readings}))));
const {scriptReadings,readingsIn}=require('../core/game-reading.cjs'),{GameRuby}=require('../core/game-ruby.cjs');
const {LocalLearning}=require('../core/learning-native.cjs'),{annotations,withGameRuby}=require('../core/furigana.js');
const KEY='a'.repeat(64),LINE='「春希…くん」';
/* what stands over the line: the tokens' readings, then the game's words the page lays over them (web/reader/modules/gal.js) */
async function shown({script=null,learned={},line=[],names=null}){
 const learning=new LocalLearning(root);learning.ready=async()=>{};
 learning.raw=async()=>[['「','「'],['春希','ハルキ'],['…','…'],['くん','クン'],['」','」']].reduce((out,[surface,reading])=>{const start=out.at(-1)?.end||0;
  return [...out,{surface,reading,start,end:start+surface.length,base_form:surface,normalized:surface,pos:'名詞',grammar:['名詞']}];},[]);
 learning.useNames(names);learning.useGameReadings(()=>({script,learned,line}));
 const tokens=await learning.request('tokenize_text',{text:LINE},'zh',{names:true});
 return withGameRuby(LINE,annotations(LINE,tokens),{...learned,...Object.fromEntries(line)}).map(x=>x.reading).join(' ');
}
test('a gloss one line of the script writes beside a name is not how the name is read on the others',async()=>{
 const gloss=[['春希','もの']];
 assert.equal(await shown({script:scriptReadings([null,gloss])}),'はるき');
 assert.equal(await shown({script:scriptReadings([gloss,null,gloss])}),'はるき','nor when two lines write it');
 assert.equal(await shown({script:scriptReadings([gloss]),line:gloss}),'もの','the line that carries it shows it');
});
test('nor does a gloss seen while playing, now or after a restart',async()=>{
 const folder=path.join(root,'config');fs.mkdirSync(folder);
 const store=new GameRuby(folder);assert.equal(await shown({learned:store.learn(KEY,[['春希','もの']])}),'はるき');
 fs.writeFileSync(path.join(folder,'game-ruby.json'),JSON.stringify({version:1,works:{[KEY]:{春希:'もの',草十郎:'そうじゅうろう'}}}));
 const again=new GameRuby(folder);assert.equal(await shown({learned:again.dict(KEY)}),'はるき','what an earlier version saved');
 assert.deepEqual(again.dict(KEY),{草十郎:'そうじゅうろう'});
});
test('the reading the game gives a name is used everywhere when the kanji read so, or the character list says so',()=>{
 const on=(base,reading,names)=>readingsIn(base+'が',{script:scriptReadings([[[base,reading]]])},names).map(x=>x[1]).join();
 assert.equal(on('春希','はるき'),'はるき');assert.equal(on('草十郎','そうじゅうろう'),'そうじゅうろう');
 assert.equal(on('北原春希','きたはらはるき'),'きたはらはるき');assert.equal(on('春々','はるばる'),'はるばる');
 assert.equal(on('学校','がっこう'),'がっこう','a reading shortened before the next kanji');
 assert.equal(on('千晶','ちあき'),'ちあき','晶 is in no dictionary, 千 reads ち');
 assert.equal(on('聖剣','エクスカリバー'),'','a name for the thing, not its reading');
 assert.equal(on('晶瑛','あきら'),'','nothing bears it out');assert.equal(on('晶瑛','あきら',new Map([['晶瑛','あきら']])),'あきら');
});
test('the names of the running game decide for the readings learned while playing too',()=>{
 const store=new GameRuby(null);let names=new Map();store.names=()=>names;
 assert.deepEqual(store.learn(KEY,[['晶瑛','あきら'],['春希','はるき']]),{春希:'はるき'});
 names=new Map([['晶瑛','あきら'],['春希','しゅんき']]);assert.deepEqual(store.dict(KEY),{晶瑛:'あきら'});
});
