// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const reader=id=>require('../services/original-engines/'+id+'.cjs');
const {ddp2,hxb}=require('./helpers/engine-fixtures-f4b.cjs');
function game(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'scenario-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return dir;
}

const hex=s=>Buffer.from(s,'hex');
const ptr=n=>{const b=Buffer.alloc(3);b.writeUIntBE(n,0,3);return b;};
const literal=s=>Buffer.concat([hex('ff0180'),Buffer.from(s+'\0','utf16le')]);
const say=(text,voice,n)=>Buffer.concat([hex('030d36'),literal(text),literal(voice),hex('ff02'),Buffer.from([n]),hex('ff020e0123ff020d20ff00')]);
const option=s=>Buffer.concat([hex('030d32ff020d0c'),literal(s),hex('ff0201ff00')]);
function wide({badTarget=false,badIndex=false,who='春',firstText='\\n朝です。'}={}){
 const prefix=hex('261eff0054ff000000');
 const bg=Buffer.concat([hex('030d35ff0205'),literal('背景の庭'),hex('ff00')]);
 const first=16+prefix.length+bg.length;
 const a=say(firstText,'',0),b=say(who+'\\n「おは\\nよう」','v_01',1);
 const menu=Buffer.concat([hex('030d32ff020d0bff0201ff00'),option('右へ'),option('左へ'),hex('030d32ff020d0dff002a10ff0002')]);
 const left=first+a.length+b.length+menu.length+6,c=say('\\n左です。','',2),right=left+c.length,d=say('\\n右です。','',3);
 const index=right+d.length;
 prefix.writeUIntBE(index,6,3);
 const buf=hxb(Buffer.concat([prefix,bg,a,b,menu,ptr(badTarget?index:right),ptr(left),c,d,hex('2a10ff0004'),
  ptr(badIndex?first-1:first),ptr(first+a.length),ptr(left),ptr(right),hex('290000a1ff')]));
 buf.write('DDWu');buf.writeUInt16BE(0x0515,12);
 return {buf,left,right};
}

test('DDSystem reads indexed Unicode messages and reversed branch addresses from Data',t=>{
 const dir=game(t),{buf,left,right}=wide();
 fs.mkdirSync(path.join(dir,'Data'));
 fs.writeFileSync(path.join(dir,'Data','text.dat'),ddp2([{data:buf,pack:true}]));
 const result=reader('scenes').read('ddsystem',dir)[0];
 assert.deepEqual(result?.lines,['朝です。','「おはよう」','左です。','右です。']);
 assert.deepEqual(result.who,['','春','','']);
 assert.deepEqual(result.voices,[null,'v_01',null,null]);
 const [model]=reader('ddsystem').semanticScenes(dir);
 assert.deepEqual(model.records.map(r=>r.kind),['narration','speaker-name','dialogue','choice','choice','narration','narration']);
 assert.deepEqual(model.choices[0].options,[{text:'右へ',target:right,targetKind:'byte'},{text:'左へ',target:left,targetKind:'byte'}]);
 assert.equal(model.choices[0].after,2);
 assert.equal(model.records[2].voice,'v_01');
});

test('DDSystem rejects damaged indexes and never guesses missing destinations',()=>{
 const dd=reader('ddsystem'),parse=b=>dd.engine.parse(dd.decryptHxb(b));
 assert.deepEqual(parse(wide({badIndex:true}).buf).lines,[]);
 assert.deepEqual(parse(wide().buf.subarray(0,-1)).lines,[]);
 const damaged=parse(wide({badTarget:true}).buf);
 assert.equal(damaged.lines.length,4);
 assert.equal(damaged.choices?.length||0,0);
});

test('RPG Maker links choices by event, page, indent and 402 index, never from sound effects',t=>{
 const dir=game(t),data=path.join(dir,'data');
 fs.mkdirSync(data);
 const cmd=(code,parameters=[],indent=0)=>({code,parameters,indent});
 const list=[cmd(250,[{name:'Bell'}]),cmd(101,['',0,0,2,'\\N[1]']),cmd(401,['初めての']),cmd(401,['朝だ。']),
  cmd(102,[['出る','残る']]),cmd(402,[1]),cmd(102,[['待つ']],1),cmd(402,[0],1),cmd(404,[],1),cmd(402,[0]),cmd(404)];
 const other=[cmd(102,[['次へ']]),cmd(404),cmd(402,[0])];
 const map={events:[null,{id:7,pages:[{list},{list:other}]}]};
 for(const [name,doc] of Object.entries({System:{},MapInfos:[],Map001:map,Actors:[null,{name:'花'}]}))
  fs.writeFileSync(path.join(data,name+'.json'),JSON.stringify(doc));
 const rpg=reader('rpgmaker'),[a,b]=rpg.semanticScenes?.(dir)||[];
 assert.deepEqual(a?.records.map(r=>r.text),['初めての\n朝だ。','出る','残る','待つ']);
 assert.deepEqual([a.records[0].speakerRef,a.records[0].speakerDefault],['N[1]','花']);
 assert.equal(a.records[0].voice,undefined);
 assert.equal(a.choices[0].after,0);
 assert.equal(a.choices[0].options[0].targetKind,'index');
 assert.deepEqual(a.choices.map(g=>g.options.map(o=>o.target)),[[9,5],[7]]);
 assert.equal(b.choices[0].after,-1);
 assert.equal(b.choices[0].options[0].target,undefined);
 assert.deepEqual(reader('scenes').read('rpgmaker',dir)[0].keys,['e7.p0:m#1','e7.p0:c#1','e7.p0:c#2','e7.p0:c#3','e7.p1:c#1']);
});

test('RGSS XP uses the same event model after expansion of the 101 first line',t=>{
 const dir=game(t),R=require('./helpers/engine-fixtures-rgss.cjs');
 const data=R.map([[[R.cmd(101,['今日は']),R.cmd(401,['晴れだ。']),R.cmd(102,[['進む','戻る'],2]),R.cmd(402,[0]),R.cmd(402,[1]),R.cmd(404,[])]]]);
 fs.writeFileSync(path.join(dir,'Game.rgssad'),R.rgssadV1({'Data\\Map001.rxdata':R.marshal(data,{ace:false})}));
 const [model]=reader('rgss').semanticScenes?.(dir)||[];
 assert.equal(model?.records[0].text,'今日は\n晴れだ。');
 assert.deepEqual(model.choices[0].options.map(o=>o.target),[3,4]);
});

test('07th associates only direct SelectResult arms with literal sections',()=>{
 const script=[
  'Item[0]="海へ"; Item[1]="山へ"; Select(2,Item);',
  'if(LoadValueFromLocalWork(SelectResult)==1){SetGlobalFlag(flag,TRUE);CallSection("mountain");}',
  'if(LoadValueFromLocalWork(SelectResult)==0){CallSection("sea");}',
  'Select(2,Item); CallSection("unrelated");',
 ].join('\n');
 const model=reader('higurashi').parse(Buffer.from(script),'start').model;
 assert.deepEqual(model.choices[0].options.map(o=>o.target),['sea','mountain']);
 assert.equal(model.choices.length,1);
});

test('WebGAL keeps voice filenames with spaces and separates labels from resource commands',t=>{
 const dir=game(t),folder=path.join(dir,'game','scene');
 fs.mkdirSync(folder,{recursive:true});
 fs.writeFileSync(path.join(folder,'start.txt'),[
  'changeBg:朝の森.webp;','春:おはよう -v01 morning.mp3;','夜が明けた。 -v02.ogg;',
  ':静かな庭。;','choose:右\\:海へ:right|左へ:left.txt;','label:right;','end;',
 ].join('\n'));
 const engine=reader('webbundle').engines.webgal;
 const [m]=engine.semanticScenes?.(dir)||[];
 assert.deepEqual(m?.records.filter(r=>r.kind!=='speaker-name').map(r=>r.text),['おはよう','夜が明けた。','静かな庭。','右:海へ','左へ']);
 assert.deepEqual(m.records.filter(r=>r.voice).map(r=>r.voice),['v01 morning','v02']);
 assert.equal(m.records[3].speaker,'春');
 assert.equal(m.records[4].speaker,undefined);
 assert.deepEqual(m.choices[0].options.map(o=>o.target),['right','left.txt']);
});

test('Monogatari reads literal script arrays and Choice actions without evaluating functions or UI objects',t=>{
 const dir=game(t),folder=path.join(dir,'js');
 fs.mkdirSync(folder);
 fs.writeFileSync(path.join(folder,'monogatari.js'),'');
 fs.writeFileSync(path.join(folder,'script.js'),[
  'const menu="設定です。"; // monogatari.script({})',
  'monogatari.characters({y:{name:"春"}});',
  'monogatari.script({Start:["show scene 背景",{Input:{Text:"設定",Save:()=>{throw Error("呼ぶな")}}},',
  '"y おはよう",{Choice:{Dialog:"y どちら？",A:{Text:"海",Do:"jump Sea"},B:{Text:"山",Do:"jump Hill"}}}],',
  'Sea:["海だ。","end"],Hill:["山だ。","end"]});',
 ].join('\n'));
 const [m]=reader('webbundle').engines.monogatari.semanticScenes?.(dir)||[];
 assert.ok(!m?.records.some(r=>r.text.includes('設定')));
 assert.deepEqual(m?.records.map(r=>r.text),['春','おはよう','春','どちら？','海','山']);
 assert.deepEqual(m.choices[0].options.map(o=>o.target),['Sea','Hill']);
});

test('the opt-in script model dispatches readers by their profile names',()=>{
 const {backend}=require('../services/script-model.cjs');
 for(const [name,id] of [['willarcg','arcg'],['ddsystem','ddsystem'],['wolf','wolf'],['rgss','rgss'],
  ['rpgmaker','rpgmaker'],['webgal','webgal'],['monogatari','monogatari'],['yarnspinner','yarnspinner']])
  assert.equal(backend('game.exe',name),id);
});

test('DDP3 voice references resolve compressed Ogg members by wide name, excluding scripts',t=>{
 const dir=game(t),data=Buffer.concat([Buffer.from('OggS'),Buffer.alloc(16)]);
 for(const [name,raw] of [['v001',data],['text',Buffer.from('DDWuHXB')]]){
  const label=Buffer.from(name+'\0','utf16le'),head=Buffer.alloc(40),entry=Buffer.alloc(17+label.length);
  head.write('DDP3');head.writeUInt32LE(1,4);head.writeUInt32LE(entry.length,32);head.writeUInt32LE(40,36);
  entry[0]=entry.length;entry.writeUInt32LE(40+entry.length,1);entry.writeUInt32LE(raw.length,5);
  entry.writeUInt32LE(raw.length+1,9);label.copy(entry,17);
  fs.writeFileSync(path.join(dir,name+'.dat'),Buffer.concat([head,entry,Buffer.from([raw.length-1]),raw]));
 }
 const cat=require('../services/game-voice.cjs').catalog(dir);
 assert.deepEqual(cat.get('v001')?.(),data);
 assert.equal(cat.get('text'),null);
});

test('DDP3 wide names, quoted narration and runtime speaker references survive the archive',t=>{
 const dir=game(t),{buf}=wide({firstText:'『朝の\\n光』',who:'\\s[hero]'});
 const label=Buffer.from('物語の一章\0','utf16le'),head=Buffer.alloc(40),entry=Buffer.alloc(17+label.length);
 head.write('DDP3');head.writeUInt32LE(1,4);head.writeUInt32LE(entry.length,32);head.writeUInt32LE(40,36);
 entry[0]=entry.length;entry.writeUInt32LE(40+entry.length,1);entry.writeUInt32LE(buf.length,5);label.copy(entry,17);
 fs.writeFileSync(path.join(dir,'scenario.dat'),Buffer.concat([head,entry,buf]));
 const [m]=reader('ddsystem').semanticScenes?.(dir)||[];
 assert.equal(m?.name,'物語の一章');
 assert.equal(m.records[0].text,'『朝の光』');
 assert.deepEqual(m.records[0].controls,[{at:3,type:'break'}]);
 assert.equal(m.records[1].kind,'dialogue');
 assert.equal(m.records[1].speakerRef,'hero');
 assert.equal(m.records[1].speaker,undefined);
});

test('Visual Novel Maker reads only map events in the MZ-style NW package',t=>{
 const F=require('./helpers/engine-fixtures-bundled.cjs'),dir=game(t);
 const files=F.vnmaker('ja');
 files['data/Extra.json']=JSON.stringify({caption:'設定画面です。'});
 F.writeTree(dir,{'package.nw':F.zip(files),'Game.exe':'MZ','nw.dll':'x'});
 const [m]=reader('webbundle').engines.vnmaker.semanticScenes?.(dir)||[];
 const row=m?.records[0];
 assert.deepEqual([row?.speakerRef,row?.speakerDefault,row?.speaker],['N[1]','恵',undefined]);
 assert.deepEqual(m.choices[0].options.map(o=>o.text),F.T.ja.slice(2,4));
 assert.equal(m.records.length,3);
});

test('DDSystem substitutes repeated runtime names only between matching literal anchors',()=>{
 const {buf}=wide({firstText:'\\n朝、\\s[_sg040]さんと\\s[_sg040]さん。'});
 const dd=reader('ddsystem'),data=dd.decryptHxb(buf);
 const {model}=reader('ddsystem-wide').parseWide(data,'test');
 const row=model.records[0];
 assert.equal(row.text,'朝、さんとさん。');
 assert.deepEqual(row.refs,[{start:2,end:2,ref:'_sg040'},{start:5,end:5,ref:'_sg040'}]);
 const sync=new (require('../core/script-line-sync.cjs').ScriptLineSync)([model]);
 assert.equal(sync.observe('朝、葵さんと葵さん。').refs[0].end,3);
 assert.ok(!sync.find('朝、葵さんと春さん。'));
 assert.ok(!sync.find('朝、さんとさん。'));
 assert.ok(!dd.engine.parse(data).lines[0].includes('_sg040'));
});

test('Monogatari default index accepts v1, locale tables and variable arguments',()=>{
 const {monogatari}=reader('webbundle').KINDS;
 for(const script of ['let script={Start:["a 朝だよ"]}', 'monogatari.script({"日本語":{Start:["a 朝だよ"]}})',
  'const data={Start:["a 朝だよ"]}; monogatari.script(data)']){
  assert.ok(monogatari(script).lines.includes('朝だよ'));
 }
});

test('Monogatari commands cannot impersonate a speaker, and only declared ids are names',()=>{
 const tokens=[];
 reader('webbundle').jsStrings('monogatari.characters({a:{name:"？？？"}});monogatari.script({Start:['+
  '"scene 背景","gallery 画像","particles 雪","preload 音声","canvas 画布","message 通知","video 動画","a こんにちは","x 知らない"]});',tokens);
 const [m]=reader('monogatari-rows').models(tokens,'start');
 assert.deepEqual(m.records.map(r=>r.text),['？？？','こんにちは','x 知らない']);
 assert.equal(m.records[1].speakerId,'a');
 assert.equal(m.records[2].kind,'narration');
});

test('WebGAL keeps negative numbers, named vocals and the same Japanese rows in both paths',()=>{
 const {webgal}=reader('webbundle').KINDS;
 const source='春:気温は -5度だった。 -v1.ogg;\nsay:今朝は -5 -speaker=夏 -vocal=voice 2.ogg;\nASCII;\nchoose:yes:a|いいえ:b;';
 const index=webgal(source),model=webgal(source,'test');
 assert.deepEqual(index.lines,['気温は -5度だった。','今朝は -5','いいえ']);
 assert.deepEqual(index.lines,model.records.filter(r=>r.kind!=='speaker-name').map(r=>r.text));
 assert.deepEqual(index.speakers,['春','夏','']);
 assert.deepEqual(index.voices,['v1','voice 2',null]);
 assert.equal(model.choices[0].after,3);
 assert.equal(model.choices[0].options[0].targetKind,'label');
});

function webModel(t,id,files){
 const dir=game(t);
 for(const [file,content] of Object.entries(files)){
  fs.mkdirSync(path.dirname(path.join(dir,file)),{recursive:true});
  fs.writeFileSync(path.join(dir,file),content);
 }
 const engine=reader('webbundle').engines[id];
 const models=engine.semanticScenes?.(dir)||[];
 assert.ok(models.length,id+' should have semantic records');
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'game.exe');
 assert.equal(scripts.backend(exe,id),id);
 const root=game(t);
 assert.deepEqual(scripts.read(root,exe,id),models);
 assert.deepEqual(scripts.read(root,exe,id),JSON.parse(JSON.stringify(models)));
 return models;
}

test('Narrat think is a monologue, choice groups precede their branches and labels are literal',t=>{
 const [m]=webModel(t,'narrat',{'data/story.narrat':[
  'main:', '  talk hero idle "声が聞こえる。"','  think hero idle "誰だろう。"',
  '  set x "設定文字列"','  choice:', '    "どうする？"', '    "行く":','      jump next',
  '    "待つ":','      "風が吹いた。"','      if $test:', '        jump unseen',
  'next:', '  narrate "朝になった。"'].join('\n')});
 assert.deepEqual(m.records.map(r=>r.kind),['dialogue','monologue','narration','choice','choice','narration','narration']);
 const {isBody,scriptFields}=require('../core/script-line-sync.cjs');
 assert.ok(isBody(m.records[1]));
 const f=scriptFields(m.records[1]);
 assert.deepEqual([f.text,f.speakerId,f.speaker],['誰だろう。','hero','unknown']);
 assert.equal(m.choices[0].after,2);
 assert.deepEqual(m.choices[0].options.map(o=>[o.text,o.target,o.targetKind]),[['行く','next','label'],['待つ',undefined,undefined]]);
});

test('RenJS says uses setup displayName, text styles and scene targets, not setup voice effects',t=>{
 const [m]=webModel(t,'renjs',{
  'story/Setup.yaml':'characters:\n  aki:\n    displayName: "？？？"\n    voice: beep\n',
  'story/Story.yaml':['start:','  - play 朝の曲:', '  - aki says happy: "🌸(bold)春(end)(color:#aaccee)色(end)(pause: click)"',
   '  - choice:', '    - "前へ":', '      - scene: next', '    - "後ろへ":', '      - text: 夕暮れ。', 'next:', '  - text: "明日。"'].join('\n')});
 const {scriptFields}=require('../core/script-line-sync.cjs');
 assert.deepEqual(m.records.map(r=>r.text),['？？？','🌸春色','前へ','後ろへ','夕暮れ。','明日。']);
 const f=scriptFields(m.records[1]);
 assert.deepEqual([f.speakerId,f.hiddenName,f.voice,f.kind],['aki',true,'unknown','dialogue']);
 assert.deepEqual(f.effects,[{type:'bold',value:'true',start:2,end:3}]);
 assert.deepEqual(f.colors,[{color:'#aaccee',start:3,end:4}]);
 assert.deepEqual(f.controls,[{type:'wait',at:4}]);
 assert.deepEqual(m.choices[0].options.map(o=>o.target),['next',undefined]);
});

test('Twine SugarCube separates display title and menu from passages and preserves linked targets',t=>{
 const [title,m]=webModel(t,'twine',{'story.html':'<tw-storydata format="SugarCube">'+
  '<tw-passagedata name="StoryDisplayTitle">夏の日</tw-passagedata>'+
  '<tw-passagedata name="StoryMenu">[[設定]]</tw-passagedata>'+
  '<tw-passagedata name="Start">&lt;&lt;silently&gt;&gt;非表示&lt;&lt;/silently&gt;&gt;&lt;&lt;set $x to "設定"&gt;&gt;空は青い。\n[[海へ|Sea]] [[山へ-&gt;Hill]]\n[[Home&lt;-家へ]]</tw-passagedata>'+
  '<tw-passagedata name="Style" tags="stylesheet">背景</tw-passagedata></tw-storydata>'});
 const {isBody}=require('../core/script-line-sync.cjs');
 assert.equal(title.records[0].kind,'title');
 assert.ok(!isBody(title.records[0]));
 assert.deepEqual(m.records.map(r=>r.text),['空は青い。','海へ','山へ','家へ']);
 assert.equal(m.choices[0].after,0);
 assert.deepEqual(m.choices[0].options.map(o=>o.target),['Sea','Hill','Home']);
});

test('DDSystem keeps breaks on the authored side of a substituted name',t=>{
 const {buf}=wide({firstText:'\\n朝\\n\\s[_sg040]\\nです。'});
 const dir=game(t);
 fs.writeFileSync(path.join(dir,'story.dat'),ddp2([{data:buf,pack:true}]));
 const [model]=reader('ddsystem').semanticScenes?.(dir)||[];
 assert.ok(model,'missing message record');
 const sync=new (require('../core/script-line-sync.cjs').ScriptLineSync)([model]);
 const row=sync.observe('朝水城春です。');
 assert.deepEqual(row?.controls,[{at:1,type:'break'},{at:4,type:'break'}]);
 assert.equal(row.text,'朝水城春です。');
});
