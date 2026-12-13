// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {zip}=require('./helpers/engine-fixtures.cjs');
const reader=require('../services/original-engines/lightvn.cjs');
const {isBody,scriptFields,ScriptLineSync}=require('../core/script-line-sync.cjs');

function folder(t){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'lightvn-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return dir;
}
function game(t,lines,extra={},flagged=[]){
 const dir=folder(t);
 const file=path.join(dir,'game.vndat'),story='Scripts/chapter/day.txt';
 const bytes=zip({[story]:lines.join('\r\n'),...extra},{flagged});
 fs.writeFileSync(file,bytes);
 return {dir,file,story};
}
function read(t,lines,extra,flagged){
 const {dir,file,story}=game(t,lines,extra,flagged);
 const models=reader.semanticScenes?.(dir)||[];
 assert.deepEqual(models.map(m=>m.name),[story]);
 assert.deepEqual(reader.semanticSources(dir),[file]);
 const gateway=require('../services/script-model.cjs'),exe=path.join(dir,'Game.exe');
 assert.equal(gateway.backend(exe,'lightvn'),'lightvn');
 assert.deepEqual(gateway.read(dir,exe,'lightvn'),models);
 return models[0];
}
const macros={'Scripts/system/macros.txt':'マクロ "~【(.*)】" "~スクリプト system/textbox.txt name $1"'};

function simple(t){
 const dir=folder(t);
 function put(file,data){
  const target=path.join(dir,file);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.writeFileSync(target,data);
 }
 const start='Scripts/start0.txt',project='_export/app_html5/project.json';
 const metadata={engineDir:'./data_vn/_frameworks/cocos2d-html5',jsList:['./data_vn/_src/CmdHandlerText.js','./data_vn/_src/CmdHandlerScript.js']};
 put(project,JSON.stringify(metadata));
 return {dir,put,start,project,metadata};
}

test('Light.vn Simple discovers a loose story and its referenced table, preserving waits and append boundaries',t=>{
 const sc=require('../services/original-engines/scenes.cjs'),registry=require('../services/original-engines/registry.cjs');
 const {dir,put,start,project,metadata}=simple(t);
 put(start,['栞 first','文字窓 msg 30 300 80 500 150 face.ttf 22','使用文字窓 msg',
  '"夜だ。','.星が出た。\\w','~文字色 255 255 255','-"光る。\\w','~台詞情報種類 jap','台詞情報新文章 lines.csv next'].join('\n'));
 put('Scripts/lines.csv','unique_id,jap\nnext,行こう。\nother,選ばれない。');
 for(const n of ['system/menu','saves/old','backup/intro','logs/day','title'])put('Scripts/'+n+'.txt','"表示しない。');
 const read=()=>{const id=sc.detect(dir);return id?sc.read(id,dir):[];};
 const lines=['夜だ。\n星が出た。','光る。','行こう。'];
 assert.deepEqual(read().map(s=>[s.name,s.lines]),[[start,lines]]);
 assert.deepEqual(registry.readersFor(dir),['lightvn']);
 const overlay=new Map([[start.toLowerCase(),Buffer.from('"天黑了。\\w')]]);
 assert.deepEqual(sc.read('lightvn',dir,overlay)[0].lines,['天黑了。']);
 const model=reader.semanticScenes(dir)[0].records.filter(isBody);
 assert.deepEqual(model.map(r=>r.text),lines);
 assert.equal(model[0].window.id,'msg');assert.equal(model[1].mode,'append');
 const before=sc.fingerprint('lightvn',dir);
 put('Scripts/lines.csv','unique_id,jap\nnext,帰ろう。');
 assert.notEqual(sc.fingerprint('lightvn',dir),before);
 assert.equal(read()[0].lines.at(-1),'帰ろう。');
 put(project,JSON.stringify({...metadata,jsList:[]}));
 assert.equal(sc.readable('lightvn',dir),false);
 put(project,'{');assert.equal(sc.readable('lightvn',dir),false);
 put(project,JSON.stringify(metadata));
 put('book.vndat',zip({[start]:'"本編の台詞。'}));
 assert.deepEqual(read().flatMap(s=>s.lines),['本編の台詞。']);
 put('book.vndat',zip({[start]:'"読めない。'},{flagged:[start]}));
 assert.equal(sc.readable('lightvn',dir),false);
 assert.equal(reader.unsupported(dir),'LIGHTVN_ENCRYPTED_SCRIPT');
});

test('Light.vn packaged and loose scripts expose the same waits, append, speaker and selected CSV rows',t=>{
 const sc=require('../services/original-engines/scenes.cjs'),{dir,put,start}=simple(t);
 const files={...macros,[start]:['script system/macros.txt','~【春】','"夜だ。','.星が見える。\\w',
  '-"続き。\\w','~textTableColumn jap','textTableLine lines.csv hello','"またね。'].join('\n'),
  'Scripts/lines.csv':'unique_id,jap\nbye,違う。\nhello,おはよう。'};
 for(const [file,source] of Object.entries(files))put(file,source);
 const lines=['夜だ。\n星が見える。','続き。','おはよう。','またね。'];
 for(const packed of [false,true]){
  if(packed)put('book.vndat',zip(files));
  const [scene]=sc.read('lightvn',dir);
  assert.deepEqual(scene.lines,lines);
  assert.equal(scene.who[0],'春');
  assert.deepEqual(reader.semanticScenes(dir)[0].records.filter(isBody).map(r=>r.text),lines);
 }
 assert.deepEqual(reader.parse(Buffer.from(files[start])).lines,[lines[0],lines[1],lines[3]]);
});

test('Light.vn keeps known text around a variable without inventing its value',t=>{
 const sc=require('../services/original-engines/scenes.cjs'),{dir,put,start}=simple(t);
 put(start,'"今日は{{hero}}と歩こう。\\w\n"{{unknown}}\\w\n"また明日。');
 assert.deepEqual(sc.read('lightvn',dir)[0].lines,['今日はと歩こう。','また明日。']);
 const models=reader.semanticScenes(dir);
 assert.deepEqual(models[0].records[0].refs,[{ref:'hero',start:3,end:3}]);
 assert.equal(new ScriptLineSync(models).find('今日は春と歩こう。').row.text,'今日は春と歩こう。');
});

test('Light.vn replacement bytes alone never inherit a table from the running game',t=>{
 const sc=require('../services/original-engines/scenes.cjs'),{dir,put,start}=simple(t);
 const commands='\n~textTableColumn jap\ntextTableLine lines.csv 0';
 put(start,'"はじめ。'+commands);
 put('Scripts/lines.csv','jap\n古い台詞。');
 const overlay=new Map([[start.toLowerCase(),Buffer.from('"开场。'+commands)]]);
 assert.deepEqual(sc.read('lightvn',dir,overlay)[0].lines,['开场。']);
});

test('Light.vn imports a table-only patch by scenario command and unique_id, including a packed patch',t=>{
 const {buildPatch}=require('../services/original-text.cjs');
 const name='Scripts/story/lines.csv',commands=['"おはよう。','~textTableColumn jap','textTableLine story/lines.csv two','"またね。'];
 const {dir,story}=game(t,commands,{[name]:'unique_id,jap\none,ひとつ。\ntwo,ふたつ。'});
 const patch=folder(t),csv='unique_id,jap\ntwo,第二句。\none,第一句。';
 const apply=()=>buildPatch({runtime:{engine:'lightvn',file:dir}},patch);
 fs.mkdirSync(path.dirname(path.join(patch,name)),{recursive:true});
 fs.writeFileSync(path.join(patch,name),csv);
 const loose=apply();
 assert.deepEqual(loose.script.lines,['おはよう。','第二句。','またね。']);
 assert.equal(loose.sections[0].keyed,true);
 const file=path.join(patch,'update.vndat');
 const replacement=['"早安。',...commands.slice(1,3),'"再见。'].join('\n');
 fs.writeFileSync(file,zip({[story]:replacement,[name]:csv.replace('第二句','另一句')}));
 const packed=apply();
 assert.deepEqual(packed.script.lines,['早安。','另一句。','再见。']);
 assert.equal(packed.sections[0].keyed,false);
 fs.writeFileSync(file,zip({[story]:replacement,[name]:csv},{flagged:[name]}));
 assert.throws(apply,/PATCH_SCRIPT_NOT_FOUND/);
 fs.writeFileSync(file,zip({[story]:replacement.replace('two','one'),[name]:csv}));
 assert.throws(apply,/PATCH_SCRIPT_NOT_FOUND/);
});

test('Light.vn reports over-budget entries and still reads other scripts in either layout',t=>{
 const sc=require('../services/original-engines/scenes.cjs'),{dir,put,start}=simple(t);
 const large=Buffer.alloc((4<<20)+1),files={[start]:'"まだ読める。','Scripts/aaa.csv':large,'Scripts/bbb.txt':large};
 for(const [file,source] of Object.entries(files))put(file,source);
 for(const packed of [false,true]){
  if(packed)put('book.vndat',zip(files));
  assert.deepEqual(sc.read('lightvn',dir).flatMap(s=>s.lines),['まだ読める。']);
  assert.deepEqual(reader.semanticScenes(dir).map(s=>s.records[0].text),['まだ読める。']);
  assert.equal(reader.unsupported(dir),'LIGHTVN_SCRIPT_BUDGET');
 }
 put('book.vndat',zip({[start]:large}));
 assert.equal(sc.readable('lightvn',dir),false);
 assert.equal(sc.unsupportedReason(dir)?.code,'LIGHTVN_SCRIPT_BUDGET');
 put('book.vndat',zip({[start]:'textTableColumn jap\ntextTableLine huge.csv 0','Scripts/huge.csv':'jap\n'+','.repeat(500001)}));
 assert.equal(sc.unsupportedReason(dir)?.code,'LIGHTVN_SCRIPT_BUDGET');
});

test('Light.vn uses an activated textbox, bound name macro, UTF-16 ruby, inline effects and statement order',t=>{
 const lines=[
  'スクリプト system/macros.txt',
  '文字窓 msg 32 398 81 760 184 body.ttf 26 | 使用文字窓 msg',
  '文字窓 other 0 0 90 1280 720 book.ttf 30',
  '文字整列 中央 | 文字色 17 34 51 | バックログ台詞登録 true',
  '~【？？？】','"🌸<文字色 255 51 0 | 文字サイズ 38 | ruby あさ>朝</>が来た。',
  '~ボイス track speech/001.ogg','待機','~【】','"雲が流れる。','..空。\\w',
  '~使用文字窓 other','文字太字 true | 文字斜体 true | バックログ台詞登録 false',
  '~【春】','"おはよう。','~ボイス example preview.ogg バックログ登録禁止'
 ];
 const scene=read(t,lines,{...macros,'Scripts/system/title.txt':'"画面設定。'});
 const [line,aside,next]=scene.records.filter(isBody).map(r=>scriptFields(r));
 assert.deepEqual(scene.records.filter(r=>r.kind==='speaker-name').map(r=>r.text),['？？？','春']);
 assert.deepEqual([line.kind,line.text,line.speaker,line.hiddenName,line.speakerId],
  ['dialogue','🌸朝が来た。','？？？',true,'unknown']);
 assert.deepEqual(line.window,{id:'msg',x:32,y:398,w:760,h:184});
 assert.deepEqual([line.align,line.size,line.backlog,line.read],['center',26,true,'unknown']);
 assert.deepEqual(line.ruby,[['朝','あさ']]);
 assert.deepEqual(line.readings,[{start:2,end:3,reading:'あさ'}]);
 assert.deepEqual(line.colors.map(v=>[v.start,v.end,v.color]),[[0,2,'#112233'],[2,3,'#ff3300'],[3,7,'#112233']]);
 assert.deepEqual(line.effects,[{type:'size',value:'38',start:2,end:3}]);
 assert.deepEqual(line.controls.map(c=>[c.type,c.at]),[['page',0],['clear',0],['wait',7]]);
 assert.deepEqual([line.voice,line.voiceOwner],['speech/001.ogg','unknown']);
 assert.deepEqual([aside.kind,aside.text,aside.speaker,aside.voice],['narration','雲が流れる。\n\n空。','unknown','unknown']);
 assert.deepEqual(aside.controls.filter(c=>c.type==='break').map(c=>c.at),[6,7]);
 assert.deepEqual([next.window.id,next.size,next.speaker,next.backlog,next.voice],['other',30,'春',false,'unknown']);
 assert.deepEqual(next.effects.map(x=>x.type),['bold','italic']);
 assert.equal(scene.records.at(-1).role,'voice');
});

test('Light.vn switches between text and command mode, preserving comments in dialogue, append and click boundaries',t=>{
 const scene=read(t,[
  '/* ignored','"非表示','*/','//"設定','~setTitleSuffix "第一話" | SystemMessage "設定 | 確認"',
  'textAutoWait 1','"//見える。\\c','..また\\n次へ。','~textAutoWait 0',
  '-"続き\\w','~textExplicitClear true','"【春】は本文。','~textClear',
  'textExplicitClear false','textAutoWait 2','"空。','','','~wait 140',
  'backlogCurSpeaker "ログ専用"','~【未定義】','"{{hero}}と歩く。','~// hidden'
 ]);
 const rows=scene.records.filter(isBody),fields=rows.map(x=>scriptFields(x));
 assert.deepEqual(scene.records.slice(0,2).map(x=>[x.kind,x.text]),[['title','第一話'],['system','設定 | 確認']]);
 assert.deepEqual(rows.map(r=>r.text),['//見える。\n\nまた\n次へ。','続き','【春】は本文。','空。','と歩く。']);
 assert.deepEqual(fields[0].controls.filter(x=>x.type==='wait'),[{type:'wait',at:rows[0].text.length}]);
 assert.deepEqual([fields[1].mode,fields[2].mode],['append','append']);
 assert.deepEqual(fields[2].controls,[{type:'clear',at:rows[2].text.length}]);
 assert.deepEqual(fields[3].controls.slice(-2),[{type:'wait',at:2},{type:'pause',at:2,ms:140}]);
 assert.deepEqual([fields[4].speaker,fields[4].kind,fields[4].role],['unknown','unknown','body']);
 assert.deepEqual(fields[4].refs,[{ref:'hero',start:0,end:0}]);
 assert.equal(new ScriptLineSync([scene]).find('陽と歩く。').row.text,'陽と歩く。');
});

test('Light.vn only emits labeled options for the awaited group and preserves direct jump addresses',t=>{
 const m=read(t,[
  '"進みますか？','~ボタン keep 3 4 8 ジャンプ hidden','ボタン文字 keep f.ttf 22 "別のボタン"',
  'ボタン pick0 95 220 90 ジャンプ hill','ボタン文字 pick0 f.ttf 24 "丘へ"',
  'button pick1 a.png b.png c.png 100 330 90 on_camera finaljump sea.txt beach',
  'btnText pick1 f.ttf 20 -2 1 "海 | 浜へ"',
  'button pick2 100 440 90 jump {{destination}}','btnText pick2 f.ttf 16 "後で"',
  'button pick3 80 160 90 save 0','btnText pick3 f.ttf 20 "保存"',
  'btnText pick4 f.ttf 16 "未作成"','ボタングループ化 pick','待機 ボタン選択 pick',
  'bookmark hill','"丘。','~button pick0 10 10 1 jump hill','btnText pick0 f.ttf 18 "選択待機なし"'
 ]);
 assert.deepEqual(m.records.map(r=>r.text),['進みますか？','丘へ','海 | 浜へ','後で','丘。']);
 assert.equal(m.choices.length,1);
 assert.equal(m.choices[0].after,0);
 assert.deepEqual(m.choices[0].options.map(o=>[o.target,o.targetKind]),[['hill','label'],['sea.txt beach','label'],[undefined,undefined]]);
 assert.deepEqual(m.choices[0].options[2].targetTemplate,{text:'',refs:[{ref:'destination',start:0,end:0}]});
 assert.deepEqual(m.records[1].window,{id:'pick0',x:95,y:220});
 assert.equal(m.records[2].size,20);
});

test('Light.vn table reads use explicit column, cursor and unique_id, never the physical order of unused CSV rows',t=>{
 const csv='unique_id,jap,eng\r\nfirst,初め。,One\r\nsecond,"海,そして""空""。",Sky\r\n'+
  'unused,不要。,Unused\r\nlast,"<ruby もり>森</>\nだ。",Forest\r\ndup,甲,Other\r\ndup,乙,Again';
 const m=read(t,[
  'textTableLine lines.csv 0','台詞情報種類 jap','textTableLine lines.csv',
  '台詞情報登録 lines.csv first','台詞情報新文章 lines.csv | 待機',
  '台詞情報追加文章 lines.csv','textTableLine lines.csv last','textTableLine lines.csv dup',
  'textTableLine lines.csv 999','textTableLine private.csv 0','textTableLine missing.csv 1',
  'textTableColumn fr','textTableLine lines.csv first'
 ],{'Scripts/lines.csv':csv,'Scripts/private.csv':csv,'Scripts/unread.csv':csv},['Scripts/private.csv']);
 assert.deepEqual(m.records.map(r=>r.text),['初め。','海,そして"空"。','森\nだ。']);
 assert.equal(m.records[0].controls.at(-1).type,'wait');
 assert.equal(m.records[1].mode,'append');
 assert.deepEqual(m.records[2].readings,[{start:0,end:1,reading:'もり'}]);
});

test('Light.vn associates explicit playback with latest text, leaving object identity, previews and joins unbound',t=>{
 const scene=read(t,[
  'setAutoVoice key say_%03d.ogg 8','voice first before.ogg','"先頭。','~autoVoice chan key',
  '"次。','~自動ボイス chan key','ボイス second extra.ogg',
  '"終わり。\\w','~voice sample preview.ogg noBacklogAddition',
  'bookmark other','"別ルート。','~autoVoice chan key','bgvoice fake background.ogg'
 ]);
 const fields=scene.records.filter(isBody).map(r=>scriptFields(r));
 assert.deepEqual(fields.map(f=>f.voice),['say_008.ogg','unknown','unknown','unknown']);
 assert.deepEqual(fields[1].voiceTracks,[{voice:'say_009.ogg'},{voice:'extra.ogg'}]);
 assert.ok(fields.every(f=>f.voiceOwner==='unknown'));
 assert.deepEqual(scene.records.filter(r=>r.role==='voice').map(r=>r.voice),['before.ogg','preview.ogg']);
});

test('Light.vn keeps the original index independent of extra scripts and rejects encrypted text entries',t=>{
 const lines=['~背景 sky.png','"今日は晴れです。','.よかった！','~待機 100','"また明日。'];
 const {dir,file,story}=game(t,lines,{...macros,'Scripts/aux.csv':'jap\n選択対象外。','Scripts/system/menu.txt':'"別画面。'});
 const ordinary=()=>reader.scenes(dir).map(s=>[s.name,reader.parse(s.read())]);
 const expected=[[story,{lines:['今日は晴れです。\nよかった！','また明日。'],anchors:[]}]];
 assert.deepEqual(ordinary(),expected);
 const models=reader.semanticScenes?.(dir)||[];
 assert.deepEqual(models.flatMap(s=>s.records).filter(isBody).map(r=>r.text),expected[0][1].lines);
 assert.deepEqual(ordinary(),expected);
 fs.writeFileSync(file,zip({[story]:lines.join('\n')},{flagged:[story]}));
 assert.equal(reader.unsupported(dir),'LIGHTVN_ENCRYPTED_SCRIPT');
 assert.throws(()=>reader.semanticScenes(dir),/LIGHTVN_ENCRYPTED_SCRIPT/);
});

test('Light.vn does not execute macro examples or infer the name from a bracketed line',t=>{
 const declaration='macro "~【(.*)】" "~script resources.txt name $1"';
 const scene=read(t,[
  'script system/macros.txt','~【偽名】','"【春】という文字。',
  '~'+declaration,'~【{{hero}}さん】','"{{hero}}、出発だ。',
  '~macro "~【(.*)】" "~script other.txt setting $1"','~【別名】','"次です。'
 ],{'Scripts/system/macros.txt':['/*',declaration,'*/','"説明例。',declaration].join('\n')});
 const rows=scene.records.filter(isBody);
 assert.deepEqual(rows.map(r=>r.text),['【春】という文字。','、出発だ。','次です。']);
 assert.ok(rows.every(r=>!r.speaker));
 assert.deepEqual(rows[1].speakerTemplate,{text:'さん',refs:[{start:0,end:0,ref:'hero'}]});
 const hit=new ScriptLineSync([scene]).find('茜、出発だ。');
 assert.equal(scriptFields(hit.row).speaker,'茜さん');
});

test('Light.vn never joins incomplete button commands or duplicate table ids into live options',t=>{
 const scene=read(t,[
  '"...待つ。','~textTableColumn jap','textTableCont chapter.csv 0',
  'button menu0 0 0 50 jump','btnText menu0 font.ttf 20 "行先欠落"',
  'button menu1 0 0 50 jump end','btnText menu1 font.ttf 20 "未閉鎖',
  'button menu2 bogus ARG word 0 0 50 jump end','btnText menu2 font.ttf 20 "不完全"',
  'button menu3 0 0 50 jump end','btnText menu3 font.ttf 20 "本物"',
  'setButtonGroup menu','wait buttonSelect menu','wait buttonSelect menu',
  'textTableLine extra.csv dup','textTableLine invalid.csv 0'
 ],{'Scripts/chapter.csv':'jap\n続く。','Scripts/extra.csv':'unique_id,jap\ndup,別名\ndup,別名二',
  'Scripts/invalid.csv':'jap\n"未閉鎖'});
 assert.deepEqual(scene.records.map(r=>r.text),['...待つ。','続く。','本物']);
 assert.equal(scene.records[1].mode,'append');
 assert.deepEqual(scene.choices.map(g=>g.options.map(o=>o.target)),[['end']]);
});
