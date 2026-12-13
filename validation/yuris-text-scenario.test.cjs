// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* YU-RIS 0.5xx with the scenario kept as plain text (Monochrome Empire 体験版): the story is scenario\*.txt in pac\scenario.ypf,
   an archive of version 0x1F4. Before, the reader only found the one WORD line of the compiled system scripts (a game with "1 line").
   The archives here are written by the test in that layout: names XOR 0xC9, the length byte NOT-ed and swapped through the 0x1F4
   pairs (19 <-> 13 as before, and 20 <-> 46, 24 <-> 17, 10 <-> 3 that only 0x1F4 has), entries zlib-packed with a 64-bit offset. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const yuris=require('../services/original-engines/yuris.cjs');
const SWAP_500=[0x03,0x0A,0x06,0x35,0x0C,0x10,0x11,0x18,0x1C,0x1E,0x09,0x0B,0x0D,0x13,0x15,0x1B,0x20,0x23,0x26,0x29,0x2C,0x2F,0x2E,0x14];
const swap=new Map();for(let i=0;i<SWAP_500.length;i+=2){swap.set(SWAP_500[i],SWAP_500[i+1]);swap.set(SWAP_500[i+1],SWAP_500[i]);}
/* Shift-JIS bytes of the fixture's Japanese, so the test does not depend on an encoder */
const J={
 line1:Buffer.from('926190b693fa82c982e081418376838c835b8393836782cd82a282e782c882a982c182bd8142','hex'),/* 誕生日にも、プレゼントはいらなかった。 */
 line2:Buffer.from('8de796eb817582c582e082a282a282e68176','hex'),/* 咲耶「でもいいよ」 */
 half1:Buffer.from('8e8482cd96858141','hex'),half2:Buffer.from('8de796eb82cc8fce8ae782aa82a082ea82ce8f5c95aa82be82c182bd8142','hex'),/* 私は妹、 | 咲耶の笑顔があれば十分だった。 */
 name:Buffer.from('968396eb8175','hex'),tail:Buffer.from('82c582b78176','hex'),/* 麻耶「 | です」 */
 optA:Buffer.from('8160905f82cc8e76986682cd82c782b182c9','hex'),optB:Buffer.from('8160905f82aa8ad488e182c182c482a282bd','hex'),/* ～神の思惑はどこに | ～神が間違っていた */
};
const ascii=s=>Buffer.from(s,'latin1'),NL=ascii('\r\n');
function ypf(version,mask,entries){
 const index=[],bodies=[];let total=0;
 for(const e of entries)total+=5+ascii(e.name).length+22;
 let at=32+total;
 for(const e of entries){const name=ascii(e.name),packed=e.stored?e.data:zlib.deflateSync(e.data),head=Buffer.alloc(5),tail=Buffer.alloc(22);
  head.writeUInt32LE(0x1234,0);head[4]=(swap.get(name.length)??name.length)^0xff;
  tail[0]=0;tail[1]=e.stored?0:1;tail.writeUInt32LE(e.data.length,2);tail.writeUInt32LE(packed.length,6);tail.writeBigUInt64LE(BigInt(at),10);
  index.push(head,Buffer.from(name.map(c=>c^mask)),tail);bodies.push(packed);at+=packed.length;}
 const header=Buffer.alloc(32);header.write('YPF\0','latin1');header.writeUInt32LE(version,4);header.writeUInt32LE(entries.length,8);header.writeUInt32LE(total,12);
 return Buffer.concat([header,...index,...bodies]);
}
/* a compiled scene without instructions: the system scripts of such a release carry no story */
const emptyYstb=()=>{const b=Buffer.alloc(32);b.write('YSTB','latin1');b.writeUInt32LE(555,4);return b;};
function game(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'yuris-text-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:150}));
 fs.mkdirSync(path.join(dir,'pac'));
 fs.writeFileSync(path.join(dir,'pac','ysbin.ypf'),ypf(0x1f4,0xc9,[{name:'ysbin\\yst00000.ybn',data:emptyYstb()}]));
 const track=Buffer.concat([ascii('//comment'),NL,ascii('#track1'),NL,ascii('\\BG(BLACK, , 800)'),NL,ascii('\\BGM(bgm12)'),NL,NL,
  J.line1,NL,NL,J.half1,ascii('\\R'),J.half2,NL,ascii('\\VO(sakuya_track1_001)'),NL,J.line2,NL,
  J.name,ascii('\\TXSG(102)'),J.tail,NL,ascii('\\SEL.GO(track1_a, track1_b)'),NL,ascii('\\SEL('),J.optA,ascii(', '),J.optB,ascii(')'),NL]);
 fs.writeFileSync(path.join(dir,'pac','scenario.ypf'),ypf(0x1f4,0xc9,[
  {name:'scenario\\track1.txt',data:track},                                   /* 19 characters: stored as 13 */
  {name:'scenario\\rp_mode.txt',data:Buffer.concat([ascii('#RP_track1'),NL,ascii('\\GO(track1)'),NL])}, /* 20: stored as 46, a pair only 0x1F4 has */
  {name:'scenario\\scenario_start.txt',data:Buffer.concat([ascii('\\GO.TITLE'),NL]),stored:true},       /* 27: stored as 21 */
  {name:'scenario\\bg\\title_logo_x.png',data:ascii('PNG')},                  /* 24 with a folder: stored as 17, a pair only 0x1F4 has; not a scene */
 ]));
 return dir;
}
const text=b=>require('../services/original-engines/kit.cjs').SJIS.decode(b);

test('a release that keeps its scenario as plain text: the story lines are read, with the voice before a line',t=>{
 const dir=game(t),scenes=yuris.scenes(dir);
 assert.deepEqual(scenes.map(s=>s.name),['rp_mode.txt','scenario_start.txt','track1.txt'],'the text files of scenario\\, not the picture beside them');
 const track=yuris.parse(scenes.find(s=>s.name==='track1.txt').read());
 assert.deepEqual(track.lines,[text(J.line1),text(J.half1)+text(J.half2),text(J.line2)],'comments, labels and macros are no lines; \\R only breaks the line on screen; a line with the player\'s own string is left out');
 assert.deepEqual(track.voices,[null,null,'sakuya_track1_001'],'\\VO voices the line after it');
 assert.ok(track.anchors.includes('BLACK')&&track.anchors.includes('bgm12')&&track.anchors.includes('track1_a'));
 assert.deepEqual(yuris.parse(scenes.find(s=>s.name==='rp_mode.txt').read()).lines,[]);
 assert.deepEqual(yuris.sources(dir).map(f=>path.basename(f)),['ysbin.ypf','scenario.ypf'],'the scenario archive is one of the game\'s script sources');
});


test('ERIS scenario text preserves VO, R, TXSG and matching SEL.GO slots only offline',t=>{
 const dir=game(t);
 const scenes=yuris.semanticScenes(dir,dir);
 assert.deepEqual(scenes.map(x=>x.name),['track1.txt']);
 const [scene]=scenes;
 const [narration,broken,name,line,hidden,template]=scene.records;
 assert.deepEqual([narration.kind,narration.text],['narration',text(J.line1)]);
 assert.deepEqual([broken.text,broken.controls],[text(J.half1)+text(J.half2),[{type:'break',at:text(J.half1).length}]]);
 assert.deepEqual([name.kind,name.text,line.kind,line.speaker,line.text,line.voice],
  ['speaker-name','咲耶','dialogue','咲耶','「でもいいよ」','sakuya_track1_001']);
 assert.deepEqual([hidden.text,template.text,template.refs],['麻耶','「です」',[{start:1,end:1,ref:'TXSG(102)'}]]);
 const {ScriptLineSync}=require('../core/script-line-sync.cjs');
 const sync=new ScriptLineSync(scenes);
 assert.equal(sync.observe('「花子です」')?.id,template.id);
 assert.deepEqual(scene.choices.map(g=>[g.after,g.options]),[[template.index,[
  {text:text(J.optA),target:'track1_a',targetKind:'label'},{text:text(J.optB),target:'track1_b',targetKind:'label'}
 ]]]);
 assert.deepEqual(yuris.semanticScenes(dir,dir,{live:true}),[]);
});

test('ERIS does not carry a VO or SEL.GO across a label or mismatch',t=>{
 const dir=game(t),file=path.join(dir,'pac','scenario.ypf');
 const {sjis}=require('./helpers/engine-fixtures.cjs');
 const source=['\\VO(older)','#route','\\TXSG(104)「朝」','\\SEL.GO(a)','\\SEL(北,南)',
  '\\SEL.GO(a,b)','#stop','\\SEL(東,西)','\\SEL.GO(a,,c)','\\SEL(春,,秋)'].join('\r\n');
 fs.writeFileSync(file,ypf(0x1f4,0xc9,[{name:'scenario\\track1.txt',data:sjis(source)}]));
 const [scene]=yuris.semanticScenes(dir,dir);
 assert.deepEqual(scene?.records.map(r=>r.text),['「朝」','北','南','東','西','春','秋']);
 const row=scene.records[0];
 assert.deepEqual([row.kind,row.text,row.speakerRef,row.speaker,row.voice],['dialogue','「朝」','TXSG(104)',undefined,undefined]);
 assert.deepEqual(scene.choices.map(g=>g.options.map(o=>[o.text,o.target])),[
  [['北',undefined],['南',undefined]],[['東',undefined],['西',undefined]],[['春','a'],['秋','c']]
 ]);
});

test('archive version 0x1F4: its own length pairs, and the name mask its scene archive proved',t=>{
 const dir=game(t),{ypfList,ypfRead}=yuris._internal,file=path.join(dir,'pac','scenario.ypf'),list=ypfList(file);
 assert.deepEqual(list.map(e=>e.name),['scenario\\track1.txt','scenario\\rp_mode.txt','scenario\\scenario_start.txt','scenario\\bg\\title_logo_x.png']);
 assert.equal(ypfRead(file,list[2]).toString('latin1'),'\\GO.TITLE\r\n','a stored entry');
 /* the same directory under the older pairs does not parse: 46 would be read as 50 characters */
 const older=Buffer.from(fs.readFileSync(file));older.writeUInt32LE(0x1e0,4);fs.writeFileSync(path.join(dir,'older.ypf'),older);
 assert.equal(ypfList(path.join(dir,'older.ypf')),null);
 /* without the scene archive beside it nothing proves the mask: the archive is not read (a mask is never guessed from a name) */
 const alone=fs.mkdtempSync(path.join(os.tmpdir(),'yuris-alone-'));t.after(()=>fs.rmSync(alone,{recursive:true,force:true,maxRetries:10,retryDelay:150}));
 fs.copyFileSync(file,path.join(alone,'scenario.ypf'));
 assert.equal(ypfList(path.join(alone,'scenario.ypf')),null);
});

test('a compiled scene is still parsed as before',()=>{
 assert.deepEqual(yuris.parse(emptyYstb()),{lines:[],anchors:[]});
});

const {ScriptLineSync,scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {read:readModel}=require('../services/script-model.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const erisModels=dir=>yuris.semanticScenes?.(dir,dir,{fields:true})||[];
function archive(dir,base,entries){
 const parts=Object.entries(entries).map(([key,value])=>({name:sjis(key),
  data:Buffer.isBuffer(value)?value:sjis(value.join('\r\n')),stored:base==='cgsys'}));
 fs.writeFileSync(path.join(dir,'pac',base+'.ypf'),ypf(0x1f4,0xc9,parts));
}
function project(t,lines,settings={},clips=[]){
 const dir=game(t);
 archive(dir,'scenario',{'scenario\\start.txt':lines});
 if(Object.keys(settings).length)archive(dir,'script',settings);
 if(clips.length)archive(dir,'voice',Object.fromEntries(clips.map(key=>[key,Buffer.from('OggS')])));
 return dir;
}
test('ERIS saved voices require a literal VO immediately before the message',t=>{
 const gv=require('../services/game-voice.cjs');
 const dir=project(t,['\\VO("dir\\clip")','変数の声。','\\VO("x(/clip")','式の声。',
  '\\VO(dir\\clip)','未確定の声。','\\VO(name(clip))','式の続き。',
  '\\VO(clip)','\\FACE(顔)','顔を変えた。','\\VO(clip)','\\AC(0)','待ち時間。',
  '\\VO(clip)','\\GO(end)','別の場面。','\\VO(clip)','確かな声。']);
 // This text-only archive has no YSCM and needs no native reader.
 const recorded=Buffer.from('OggS-original-recording'),clip=Buffer.from('OggS-script-recording');
 fs.writeFileSync(path.join(dir,'clip.ogg'),clip);
 const uncertain=['変数の声。','式の声。','未確定の声。','式の続き。','顔を変えた。','待ち時間。','別の場面。'];
 for(const text of uncertain)assert.ok(gv.remember(dir,text,recorded));
 gv.scan(dir,dir,{engine:'yuris'});
 assert.deepEqual(uncertain.map(text=>[text,gv.verdict(dir,text),gv.find(dir,text)?.source]),
  uncertain.map(text=>[text,'unknown','runtime']));
 for(const text of uncertain)assert.deepEqual(gv.find(dir,text)?.data,recorded);
 assert.deepEqual(gv.find(dir,'確かな声。')?.data,clip);
 gv._reset();
});

test('ERIS saved voices do not use a partial scenario when a compiled reader is missing',t=>{
 const gv=require('../services/game-voice.cjs'),text='両方の場面。';
 const dir=project(t,['\\VO(clip)',text]);
 const table=Buffer.concat([Buffer.alloc(16),ascii('WORD\0\0RETURNCODE\0\0')]);
 table.write('YSCM');table.writeUInt32LE(2,8);
 archive(dir,'ysbin',{'ysbin\\yst00000.ybn':emptyYstb(),'ysbin\\ysc.ybn':table});
 const recorded=Buffer.from('OggS-original-recording');
 fs.writeFileSync(path.join(dir,'clip.ogg'),Buffer.from('OggS-script-recording'));
 assert.ok(gv.remember(dir,text,recorded));
 gv.scan(dir,dir,{engine:'yuris'});
 assert.equal(gv.verdict(dir,text),'unknown');
 assert.deepEqual(gv.find(dir,text)?.data,recorded);
 gv._reset();
});

const actors='script\\userdefine\\キャラ名定義.txt';
const main='script\\puserdefine\\メイン定義.txt';
const screen='script\\puserdesign\\メイン画面設計.txt';
const fonts='script\\userdefine\\文字定義.txt';
const folders='script\\puserdefine\\フォルダ定義.txt';
const voiceMap='script\\userdefine\\キャラ番号・音声定義.txt';
const portrait='script\\userdefine\\立ち絵マクロ命令定義.txt';
const substitutions='script\\puserdefine\\システム用置換マクロ定義.txt';
const routine=(key,...lines)=>['#=ES.'+key,...lines,'RETURN[]'];
const nameTable=(...extra)=>routine('CHARNAME.DEFINE','\\CHAR.NAME.MARK("「")','\\CHAR.NAME.MARK("（")',
 '\\CHAR.NAME("少女","？？？","")','\\CHAR.NAME("先輩","冬","")',...extra);

test('ERIS fields separate internal, literal, masked and player-controlled names with exact markers',t=>{
 const dir=project(t,['夜が明けた。','少女「誰？」','先輩（どうしよう）',
  '主人公「私は\\TXSG(3)です」','友達「\\TXSL(5)です」','立絵「そう」','別人「そのまま」','両方「はい」'],
  {[actors]:nameTable('\\CHAR.NAME("主人公","仮名","",3)','\\CHAR.NAME("友達","","",,5)','\\CHAR.NAME("両方","仮名","",4,5)',
     '\\CHAR.NAME("立絵","","plate.png")','\\CHAR.NAME("先輩","古い名","")')});
 const models=erisModels(dir),rows=models[0]?.records.filter(isBody);
 assert.equal(rows?.[1]?.speakerId,'少女');
 const [narration,hidden,other,player,local,image,unlisted,both]=rows;
 assert.deepEqual([both.speakerId,both.speaker,both.speakerRef],['両方',undefined,undefined]);
 assert.deepEqual([narration.kind,hidden.kind,hidden.text,hidden.speaker,scriptFields(hidden).hiddenName],
  ['narration','dialogue','「誰？」','？？？',true]);
 assert.deepEqual([other.speaker,other.kind,other.role,other.text],['冬','unknown','body','（どうしよう）']);
 assert.deepEqual([player.speaker,player.speakerRef,local.speakerRef], [undefined,'TXSG(3)','TXSL(5)']);
 const sync=new ScriptLineSync(models);
 assert.equal(scriptFields(sync.observe('「私は夏子です」')).speaker,'夏子');
 assert.equal(scriptFields(sync.observe('「千春です」')).speaker,'千春');
 assert.deepEqual([image.speakerId,image.speaker,unlisted.speaker,unlisted.text],['立絵',undefined,undefined,'別人「そのまま」']);
 assert.deepEqual(models[0].records.filter(r=>r.kind==='speaker-name').map(r=>r.text),['？？？','冬']);
});

test('ERIS fields associate declared portraits and face commands with the right voice channels, without assigning volume groups to actors',t=>{
 const settings={
  [actors]:nameTable(),
  [voiceMap]:routine('VOICE.DEFINE','\\VO.PATH.STR("AB_","CD_")','\\VO.PATH.FOLDER("group/")','\\VO.PATHDEF(4)',
   '\\VO.PATH.STR("ab_1")','\\VO.PATH.FOLDER("ambiguous/")','\\VO.PATHDEF(7)'),
  [portrait]:routine('ST.MACRO.DEFINE','\\ST.MACRO("立ち絵","ST")'),
 };
 const dir=project(t,['\\VO(ab_1)','\\立ち絵(春,100,\\PM)','少女「春」',
  '\\VO2(ab_2)','\\VO10(cd_b)','\\FACE(顔)','先輩「冬」',
  '\\VO(ab_1)','\\VO2(ab_2)','\\VO1()','少女「秋」','\\VO(ab_1)','\\どこか(春)','先輩「夏」',
  '\\VO(ab_1)','#here','朝。','\\VO(ab_1)','\\VO()','夕焼け。','\\VO(cd_b)','\\GO(route)','彼女。'],
  settings,['voice\\group\\ab_1.ogg','voice\\group\\ab_2.wav','voice\\group\\cd_b.ogg','voice\\ambiguous\\ab_1.ogg']);
 const rows=erisModels(dir)[0]?.records.filter(isBody);
 assert.equal(rows?.[0].voice,'ab_1');
 assert.deepEqual(rows[0].voiceTracks,[{voice:'ab_1',channel:1,file:'voice\\group\\ab_1.ogg'}]);
 assert.equal(scriptFields(rows[0]).voiceOwner,'unknown');
 assert.deepEqual(rows[1].voiceTracks.map(v=>[v.channel,v.voice]),[[2,'ab_2'],[10,'cd_b']]);
 assert.deepEqual([rows[1].voice,rows[1].face.key,rows[2].voice,rows[2].face],[undefined,'顔','ab_2',undefined]);
 assert.ok(rows.slice(3).every(r=>!r.voice&&!r.voiceTracks));
});

test('ERIS fields keep explicit text colours, gradients and horizontal and vertical sizes confined to their line',t=>{
 const dir=project(t,['先輩「\\TC(0x001234)春\\TS(32,40)風\\TS()\\TC()。」',
  '\\TC(0xff0000,0x0000ff)海\\TC()へ。','\\TS(19)雪。','雪は白い。','\\TS(2,?)未確定','前\\TC(0,@L(4))後'],
  {[actors]:nameTable()});
 const rows=erisModels(dir)[0]?.records.filter(isBody);
 assert.deepEqual(rows?.map(r=>r.text),['「春風。」','海へ。','雪。','雪は白い。']);
 const [a,b,c,d]=rows;
 assert.deepEqual(a.colors,[{start:1,end:3,color:'#001234'}]);
 assert.deepEqual(a.effects,[{type:'sizeX',value:'32',start:2,end:3},{type:'sizeY',value:'40',start:2,end:3}]);
 assert.deepEqual(b.effects,[{type:'gradient',value:'#ff0000,#0000ff',start:0,end:1}]);
 assert.deepEqual([a.size,b.colors,c.size,d.size,d.effects,d.colors],[undefined,undefined,19,undefined,undefined,undefined]);
});

test('ERIS fields take ruby delimiters from the game and reproject controls on either side of an observed name',t=>{
 const ruby=routine('GAMEMAIN.DEFINE','@T(36,21)=1','$T(36,25)="〔"','$T(36,26)="／"','$T(36,27)="〕"');
 const body='\\R\\TC(0x00ffff)\\TXSG(2)\\TC()\\Cと〔空／そら〕\\P。';
 const dir=project(t,[body,'≪星／ほし≫。','〔海／うみ／。〕。','〔雪／〕。','〔／中〕。','〔未完／うた。'],{[main]:ruby});
 const scenes=erisModels(dir),rows=scenes[0]?.records.filter(isBody);
 assert.deepEqual(rows?.map(s=>s.text),['と空。','≪星／ほし≫。','海。','雪。']);
 const hit=scriptFields(new ScriptLineSync(scenes).observe('白川 春と空。'));
 assert.deepEqual(hit.ruby,[['空','そら']]);
 assert.deepEqual(hit.readings,[{start:5,end:6,reading:'そら'}]);
 assert.deepEqual(hit.colors,[{start:0,end:4,color:'#00ffff'}]);
 assert.deepEqual(hit.controls.map(c=>[c.type,c.at]),[['break',0],['wait',4],['page',6],['clear',6]]);
 assert.deepEqual(rows[2].ruby,[['海','うみ／。']]);
 assert.equal(rows[3].ruby,undefined);
 for(const token of ['@T(36,21)=0','$T(36,26)="〔"','$T(36,25)="〔〔"']){
  const config=[...ruby.slice(0,-1),token,'RETURN[]'];
  const [disabled]=erisModels(project(t,['〔雨／あめ〕。'],{[main]:config}));
  assert.equal(disabled.records[0].text,'〔雨／あめ〕。');
 }
});

test('ERIS fields separate authored auto controls from explicit commands and honor declared case aliases',t=>{
 const config=routine('REPLACEMACRO.DEFINE2','\\REPMACRO.DEF("r", $_CHR(0xEF)+$_CHR(0xF0))',
  '\\REPMACRO.DEF("c", $_CHR(0xEF)+$_CHR(0xF3))','\\REPMACRO.DEF("p", $_CHR(0xEF)+$_CHR(0xF2))');
 const dir=project(t,['\\AC(0)','\\AR','\\AP(0)','夜\\r空\\cと\\p星。','二行目。','#start','次の行。'],
  {[substitutions]:config});
 const [scene]=erisModels(dir);
 assert.equal(scene?.records[0]?.text,'夜空と星。');
 const [a,b,c]=scene.records;
 assert.deepEqual(a.controls.map(m=>[m.type,m.at]),[['break',1],['wait',2],['page',3],['clear',3]]);
 assert.deepEqual(a.pageControl,{autoWait:false,autoBreak:true,autoPage:false});
 assert.deepEqual(b.pageControl,a.pageControl);
 assert.equal(c.pageControl,undefined);
 const without=erisModels(project(t,['朝\\r昼','夜\\R空','事実。']));
 assert.deepEqual(without[0].records.map(r=>r.text),['夜空','事実。']);
});

test('ERIS fields distinguish a missing button, disabled one, a variable condition, shuffling and timeout fallthrough',t=>{
 const dir=project(t,['選ぶ。','\\SEL.GO(old,missing,gate,new)','\\SEL.A(0,1,1,1)','\\SEL.E(1,0,@L(1),1)',
  '\\SEL.TIME(5500)','\\SEL.RND(1)','\\SEL(以前,消える,条件,先へ)','\\SEL.GO(a,b)','#reset','\\SEL("山,川",海)',
  '\\SEL.GO(a,b,c)','\\SEL(冬,夏)','\\SEL.GO(a,,c)','\\SEL(雪,,春)']);
 const [scene]=erisModels(dir);
 const [first,reset,mismatch,blank]=scene?.choices||[];
 assert.deepEqual(first?.options.map(o=>[o.text,o.target,o.targetKind]),[
  ['以前','old','label'],['条件','gate','label'],['先へ','new','label']]);
 assert.deepEqual([first.after,first.randomized,first.timeLimitMs,first.timeout],[0,true,5500,'fallthrough']);
 assert.equal(first.options[0].enabledWhen,false);
 assert.deepEqual([first.options[1].conditional,first.options[1].condition,first.options[1].enabledWhen],[true,'@L(1)',true]);
 assert.deepEqual(reset.options.map(o=>o.text),['山,川','海']);
 assert.ok([reset,mismatch].every(g=>!g.timeLimitMs&&!g.randomized&&g.options.every(o=>!o.target)));
 assert.deepEqual(blank.options.map(o=>[o.text,o.target]),[['雪','a'],['春','c']]);
});

test('ERIS fields keep prompts, gallery unlocks and branch references outside the line stream',t=>{
 const dir=project(t,['/*','\\VO(test)','再生しない。','*/','\\DIALOG("読んだ？//まだ","確認")',
  '\\DIALOG.YESNO(@L(1),"分岐、しますか？","窓",1)','\\GO.IF(@L(1)==1, yes, no)',
  '#yes','\\RP.SET(already)','雪が降る。','\\RP.END(replay1)','\\GO(done)','#no','春になった。']);
 const [m]=erisModels(dir),rows=m?.records;
 assert.deepEqual(rows?.filter(isBody).map(r=>[r.text,r.voice]),[['雪が降る。',undefined],['春になった。',undefined]]);
 assert.deepEqual(rows.filter(r=>r.kind==='system').map(r=>r.text),['読んだ？//まだ','確認','分岐、しますか？','窓']);
 assert.deepEqual(rows.filter(r=>r.role==='branch').map(r=>[r.target,r.targetKind,r.condition?.arm]),[
  ['yes','label','true'],['no','label','false'],['done','label',undefined]]);
 assert.deepEqual(rows.filter(r=>r.kind==='recollection').map(r=>[scriptFields(r).recollectionId,r.target]),[
  ['already',undefined],['replay1',undefined]]);
 assert.deepEqual(m.choices,[]);
});

function layout(conditional=false){
 return [...routine('GAMEMAIN.BTDEF','GOSUB[#=ES.GAMEMAIN2.BTDEF]'),
  ...routine('GAMEMAIN2.BTDEF','IF[1]','\\BT.XY(0,0)','\\BT.SET.DX(TIP.MESW)',
   ...(conditional?['IF[@L(1)==1]']:[]),'\\BT.CGSYS("menu/tx")','//\\BT.XY(0,0)','\\BT.XY(95,310)','\\BT.SET.DX(TIP.MESW.TX)',
   ...(conditional?['IFEND[]']:[]),'\\BT.CGSYS("menu/other")','\\BT.XY(5,10)','\\BT.SET.DX(TIP.MESW.TX2)','IFEND[]')];
}
function pngHeader(w,h){
 const bytes=Buffer.alloc(24);
 bytes.write('89504e470d0a1a0a0000000d49484452',0,'hex');
 bytes.writeUInt32BE(w,16);bytes.writeUInt32BE(h,20);
 return bytes;
}

test('ERIS fields use the designated TDDEF and the message text layer only, never the active save or screen canvas',t=>{
 const config={
  [main]:routine('GAMEMAIN.DEFINE','$T(36,18)="SM"','@T(36,12)=1','@T(36,44)=1','@T(36,16)=0x103040',
   '@T(36,17)=0x000001','@T(36,33)=1'),
  [fonts]:routine('FONT.DEFINE','\\TD.SIZE(41,41)','\\TD.COLOR(0,0)','\\TDDEF(M)',
   '\\TD.SIZE(19,19)','\\TD.COLOR(0x119966,-1)','\\TDDEF(SM)'),
  [folders]:routine('FOLDER.DEFINE','$T(38,31)="pictures/"'),[screen]:layout(),
 };
 const dir=project(t,['夜空です。'],config);
 const files={'pictures\\menu\\tx.png':pngHeader(760,146),'pictures\\menu\\other.png':pngHeader(2,3)};
 archive(dir,'cgsys',files);
 const row=erisModels(dir)[0]?.records[0];
 assert.deepEqual(row?.window,{id:'ES.GAMEMAIN.TIP.MESW.TX',x:95,y:310,w:760,h:146});
 const f=scriptFields(row);
 assert.deepEqual(f.styleDefaults,{size:19,color:'#119966',bold:true,changeReadColor:true,readColor:'#103040',readGradientEnd:'#000001'});
 for(const key of ['layout','align','color','size','read','backlog'])assert.equal(f[key],'unknown');
 const dynamic=project(t,['夜です。'],{...config,[screen]:layout(true)});
 archive(dynamic,'cgsys',files);
 assert.equal(erisModels(dynamic)[0].records[0].window,undefined);
 const corrupt=project(t,['海です。'],config);
 archive(corrupt,'cgsys',{'pictures\\menu\\tx.png':Buffer.alloc(24)});
 assert.deepEqual(erisModels(corrupt)[0].records[0].window,{id:'ES.GAMEMAIN.TIP.MESW.TX',x:95,y:310});
});

test('ERIS fields fingerprint companion tables only offline and recover from replacement, ambiguity and truncation',t=>{
 const dir=project(t,['\\VO(clip)','少女「夜」'],{[actors]:nameTable()},['voice\\clip.ogg','voice\\clip.wav']);
 const read=()=>readModel(dir,path.join(dir,'game.exe'),'yuris')?.[0]?.records.find(r=>r.kind==='dialogue');
 const legacy=yuris.semanticScenes(dir,dir);
 const names=files=>files.map(f=>path.basename(f));
 const normal=names(yuris.semanticSources(dir,dir)),live=names(yuris.semanticSources(dir,dir,{live:true}));
 assert.equal(read()?.speaker,'？？？');
 assert.equal(read().voiceTracks[0].file,undefined);
 assert.deepEqual(normal,['megulit-engine'+(process.platform==='win32'?'.exe':''),'ysbin.ypf','scenario.ypf']);
 assert.deepEqual(live,normal);
 assert.deepEqual(names(yuris.semanticSources(dir,dir,{fields:true,live:true})),normal);
 assert.deepEqual(names(yuris.semanticSources(dir,dir,{fields:true})),[...normal,'script.ypf','voice.ypf']);
 archive(dir,'script',{[actors]:routine('CHARNAME.DEFINE','\\CHAR.NAME.MARK("「")','\\CHAR.NAME("少女","花","")')});
 assert.equal(read()?.speaker,'花');
 archive(dir,'voice',{'voice\\clip.ogg':Buffer.from('OggS')});
 assert.equal(read()?.voiceTracks[0].file,'voice\\clip.ogg');
 assert.deepEqual(yuris.semanticScenes(dir,dir),legacy);
 fs.writeFileSync(path.join(dir,'pac','script.ypf'),Buffer.from('YPF'));
 const recovered=erisModels(dir)[0].records.find(isBody);
 assert.equal(recovered.speaker,undefined);
 assert.equal(recovered.text,'少女「夜」');
 assert.equal(yuris.semanticScenes(dir,dir,{live:true,fields:true}).length,0);
});

test('ERIS fields require a complete literal declaration, preserve equals in prose and skip operator-only rows',t=>{
 const dir=project(t,['====','少女「計算は1=1」','二行\\R23回','\\VO(一)','\\VOICE(声)','他の人。','\\AC(0)','#jump','次へ。'],
  {[actors]:nameTable().slice(0,-1),[main]:routine('GAMEMAIN.DEFINE','IF[@G(2)]','@T(36,12)=1','IFEND[]')});
 const rows=erisModels(dir)[0]?.records.filter(isBody);
 assert.deepEqual(rows?.map(r=>r.text),['少女「計算は1=1」','二行23回','他の人。','次へ。']);
 assert.equal(rows[0].speaker,undefined);
 assert.equal(rows[0].styleDefaults,undefined);
 assert.deepEqual(rows[1].controls,[{at:2,type:'break'}]);
 assert.ok(rows.every(r=>!r.voice&&!r.pageControl));
});
