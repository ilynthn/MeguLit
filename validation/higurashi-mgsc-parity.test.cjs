// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const engine=require('../services/original-engines/higurashi.cjs');
const {ScriptLineSync,scriptFields}=require('../core/script-line-sync.cjs');

const join=(...parts)=>Buffer.concat(parts),byte=n=>Buffer.from([n]);
const u16=n=>{const b=Buffer.alloc(2);b.writeUInt16LE(n);return b;};
const i32=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};
const str=s=>join(byte(Buffer.byteLength(s)),Buffer.from(s));
const int=v=>join(u16(2),i32(v)),lit=s=>s===null?u16(1):join(u16(3),str(s));
const bool=v=>join(u16(4),byte(+v));
const op=(code,...args)=>join(u16(2),u16(code),...args);
const variable=(name,i=-1)=>join(u16(5),str(name),int(i),byte(0));
const get=(op,name)=>join(u16(6),u16(op),variable(name));
const output=(code,who,text,mode)=>op(code,lit(who),lit(text),lit(null),lit('Translated'),typeof mode==='number'?int(mode):mode);
function compile(parts){
 let offset=0;
 const code=[],index=[];
 for(const [i,value] of parts.entries()){
  const bytes=typeof value==='function'?value(offset):value;
  index.push(i32(offset));code.push(bytes,u16(1),i32(i+1));
  offset+=bytes.length+6;
 }
 return join(Buffer.from('MGSC'),i32(1),i32(0),i32(parts.length),i32(offset),...index,...code);
}
function scene(data){return engine.parse(data,'chapter').model;}
function body(model){return model.records.filter(r=>r.kind==='dialogue'||r.kind==='narration');}

for(const outputCode of [16,17])test('MGSC '+outputCode+' distinguishes empty shared output, a line break and a page from bilingual dialogue',()=>{
 const data=compile([
  op(outputCode+5),output(outputCode,'<color=#ff0033>？？？</color>',null,3),
  output(outputCode,null,'「聞こえる？」',2),
  op(outputCode+1,lit(null),lit('\\n'),int(3)),
  output(outputCode,null,'風が吹いた。',0),
  output(outputCode,'春','別の人。',0),op(outputCode+2),
  output(outputCode,null,'朝になった。',get(5,'GLinemodeSp')),
 ]);
 const model=scene(data),rows=body(model);
 assert.deepEqual(rows.map(r=>[r.kind,r.speaker,!!r.page]),[
  ['dialogue','？？？',true],['narration',undefined,false],['dialogue','春',false],['narration',undefined,true],
 ]);
 assert.deepEqual(model.records.filter(r=>r.command).map(r=>r.command),['DisableWindow','OutputLineAll','ClearMessage']);
 assert.deepEqual(model.records.find(r=>r.kind==='speaker-name').colors,[{start:0,end:3,color:'#ff0033'}]);
 assert.deepEqual(model.records.find(r=>r.command==='OutputLineAll').controls,[{type:'break',at:0}]);
 assert.equal(rows.at(-1).mode,'GetGlobalFlag(GLinemodeSp)');
 assert.equal(rows.at(-1).pageControl,undefined);
 const sync=new ScriptLineSync([model]);
 assert.equal(scriptFields(sync.observe('「聞こえる？」')).hiddenName,true);
 assert.equal(sync.observe('朝になった。').speaker,undefined);
 assert.deepEqual(engine.parse(data).lines,['「聞こえる？」','風が吹いた。','別の人。','朝になった。']);
 assert.equal(body(engine.parse(data,'chapter',false).model)[0].mode,undefined);
});

test('MGSC continues an explicit typing fragment, maps its suffix, and cancels it at a clear',()=>{
 const data=compile([output(17,null,'<color=#20aa00>小さな</color>',3),output(17,null,'声がする。',0),
  output(17,null,'離れる、',3),op(19),output(17,null,'次の頁へ。',0)]);
 const compiled=scene(data),[start,last,,next]=body(compiled);
 assert.equal(last.text,'小さな声がする。');
 assert.equal(last.continuesFrom,start.id);
 assert.equal(new ScriptLineSync([compiled]).observe('声がする。').id,last.id);
 assert.deepEqual(last.colors,[{color:'#20aa00',start:0,end:3}]);
 assert.deepEqual([next.text,next.colors,next.continuesFrom],['次の頁へ。',undefined,undefined]);
 assert.equal(body(engine.parse(data,'chapter',false).model)[1].text,'声がする。');
});

const eq=(code,name,n)=>join(u16(3),u16(8),u16(0),get(code,name),int(n));
function labels(offset){
 const test=eq(5,'GLanguage',1),set=(i,text)=>join(u16(5),variable('Item',i),lit(text));
 const eng=join(set(0,'Day'),set(1,'Night')),ja=join(set(0,'朝'),set(1,'夜'));
 const start=offset+test.length+4+eng.length+6;
 return join(test,i32(start),eng,u16(6),i32(start+ja.length),ja);
}
function branches(skip=0){
 const test=eq(1,'SelectResult',0),yes=op(8,lit('morning')),no=op(8,lit('night'));
 return [p=>join(test,i32(p+test.length+4+6+yes.length+6)),
  p=>join(yes,u16(6),i32(p+yes.length+6+6+no.length+skip)),no];
}
test('Rei follows a two-way section call past the verified display operations, without consuming arbitrary code',()=>{
 const fade=op(62,int(6),bool(false),int(0),int(0),int(0),int(0),int(200),bool(true));
 const intro=[labels,op(28,int(2),variable('Item')),fade,op(22)];
 const commands=[op(144),op(55,lit('black'),int(250))];
 const targets=data=>scene(data).choices[0]?.options.map(o=>[o.text,o.target,o.targetKind]);
 const expected=[['朝','morning','label'],['夜','night','label']];
 const source='Item[0]="朝";Item[1]="夜";Select(2,Item);FadeBustshot(6,FALSE,0,0,0,0,200,TRUE);DisableWindow();'+
  'ModDisableNVLModeInADVMode();DrawScene("black",250);if(LoadValueFromLocalWork(SelectResult)==0)'+
  '{CallSection("morning");}else{CallSection("night");}';
 assert.deepEqual(targets(compile([...intro,...commands,...branches()])),expected);
 assert.deepEqual(targets(compile([...intro,...branches()])),expected);
 assert.deepEqual(targets(Buffer.from(source)),expected);
 for(const bad of [compile([...intro,...branches(1)]),compile([...intro,op(6,lit('other')),...branches()]),
  compile([...intro,op(144),op(55,variable('image'),int(250)),...branches()]),Buffer.from(source.replace('DisableWindow()','Other()'))]){
  assert.ok(targets(bad).every(([,target,kind])=>target===undefined&&kind===undefined));
 }
});

test('MGSC distinguishes the chapter 5 selection from the later RGB operation and rejects dynamic colors',()=>{
 const menu=op(26,int(2),variable('Item'));
 const rgb=(r,g,b)=>op(26,bool(true),int(r),int(g),int(b));
 const data=compile([labels,menu,rgb(255,136,85),op(21,bool(true),int(96)),
  output(17,'<color=#008811>春</color>','薄明。',0),op(19),output(17,null,'空が赤い。',0),
  op(21,bool(false),int(0)),rgb(255,255,255),output(17,null,'もう夜だ。',0),
  op(26,bool(true),int(333),int(0),int(4)),output(17,null,'色は不明。',0)]);
 const raw='Item[0]="朝";Item[1]="夜";Select(2,Item);SetColorOfMessage(TRUE,0xff,0x88,0x55);'+
  'SetSpeedOfMessage(TRUE,96,);OutputLine("<color=#008811>春</color>","薄明。",NULL,"Translated",Line_Normal);'+
  'ClearMessage();OutputLine(NULL,"空が赤い。",NULL,"Translated",Line_Normal);SetSpeedOfMessage(FALSE,0);'+
  'SetColorOfMessage(TRUE,255,255,255);OutputLine(NULL,"もう夜だ。",NULL,"Translated",Line_Normal);'+
  'SetColorOfMessage(TRUE,333,0,4);OutputLine(NULL,"色は不明。",NULL,"Translated",Line_Normal);';
 for(const model of [scene(data),scene(Buffer.from(raw))]){
  assert.deepEqual(model.choices[0]?.options.map(o=>o.text),['朝','夜']);
  assert.deepEqual(body(model).map(r=>[r.color,r.effects?.[0]?.value]),
   [['#ff8855','96'],['#ff8855','96'],['#ffffff',undefined],[undefined,undefined]]);
  assert.deepEqual(model.records.find(r=>r.kind==='speaker-name').colors,[{start:0,end:1,color:'#008811'}]);
  assert.ok(model.records.filter(r=>r.command==='SetColorOfMessage').every(r=>r.kind==='system'));
 }
 assert.ok(body(engine.parse(data,'chapter',false).model).every(r=>!r.color&&!r.effects));
});

test('MGSC retains NVL cell coordinates only at the guarded drawing command, not as global pixel geometry',()=>{
 const test=eq(5,'GADVMode',0);
 for(const [code,point] of [[16,81],[17,84],[17,87],[17,88]]){
  const position=op(point,int(4),int(7));
  const data=compile([p=>join(test,i32(p+test.length+4+6+position.length)),position,output(code,null,'ひとこと。',0),position]);
  const source='if(GetGlobalFlag(GADVMode)==0){SetDrawingPointOfMessage(4,7);}'+
   'OutputLine(NULL,"ひとこと。",NULL,"Translated",Line_Normal);SetDrawingPointOfMessage(4,7);';
  for(const model of [scene(data),scene(Buffer.from(source))]){
   const points=model.records.filter(r=>r.window);
   assert.deepEqual(points.map(r=>[r.command,r.condition,r.window]),[
    ['SetDrawingPointOfMessage','GetGlobalFlag(GADVMode)==0',{type:'nvl',x:4,y:7,unit:'cell'}],
   ]);
   assert.equal(body(model)[0].window,undefined);
  }
 }
});

test('MGSC matches every verified voice table by complete typed operands and ignores lookalikes across layouts',()=>{
 const voice=(code,key)=>op(code,int(4),int(2),lit(key),int(128),bool(true));
 for(const [code,audio] of [[16,130],[17,135],[17,139],[17,144],[17,151],[17,171]]){
  const data=compile([voice(audio,'voice_2'),output(code,null,'声。',2),
   voice(code===16?135:130,'wrong'),output(code,null,'別の音。',2),
   op(audio,int(5),int(3),lit('sprite'),lit('left')),output(code,null,'画像。',2),
   voice(audio,''),output(code,null,'無音。',2)]);
  const rows=body(scene(data));
  assert.deepEqual(rows.map(r=>r.voice),['voice_2',undefined,undefined,undefined]);
  assert.deepEqual(rows[0].voiceTracks,[{voice:'voice_2',channel:4,voiceOwner:'2',volume:128,lipSync:true}]);
  assert.ok(body(engine.parse(data,'chapter',false).model).every(r=>!r.voice&&!r.voiceTracks));
 }
});

test('Hou+ alignment and page controls stay in the opt-in model, without mutating repeated legacy loads',()=>{
 const raw='<align=center>休憩時間</align><page>';
 const compiled=compile([output(17,null,raw,0)]);
 const source=Buffer.from('OutputLine(NULL,"'+raw+'",NULL,"Translated",Line_Normal);');
 for(const data of [compiled,source]){
  const before=engine.parse(data,'chapter',false),model=scene(data),[row]=body(model);
  assert.deepEqual(row.effects,[{type:'align',start:0,end:4,value:'center'}]);
  assert.deepEqual(row.controls,[{type:'page',at:4}]);
  const old=body(before.model)[0];
  assert.deepEqual([old.effects,old.controls,old.text],[undefined,undefined,'休憩時間']);
  const sync=new ScriptLineSync([before.model]);
  assert.equal(sync.observe('休憩時間').kind,'narration');
  const first=scriptFields(new ScriptLineSync([model]).observe('休憩時間'));
  assert.deepEqual(first.effects,row.effects);
  assert.deepEqual(engine.parse(data,'chapter',false),before);
  assert.deepEqual(scene(data),model);
 }
});

test('07th color overrides do not survive a dynamic replacement, an ambiguous branch, or a section boundary',()=>{
 const style=(red,green,blue)=>op(26,bool(true),int(red),int(green),int(blue));
 const red=style(255,0,0),blue=style(0,0,255),flag=eq(5,'Choice',1);
 const conditional=p=>join(flag,i32(p+flag.length+4+6+blue.length+6));
 const yes=p=>join(blue,u16(6),i32(p+blue.length+6+6+red.length));
 const data=compile([red,output(17,null,'最初。',0),
  op(26,bool(true),variable('r'),int(80),int(20)),output(17,null,'変数。',0),
  conditional,yes,red,output(17,null,'分岐後。',0),
  blue,output(17,null,'次の色。',0),op(8,lit('away')),output(17,null,'呼び出し後。',0)]);
 const source='SetColorOfMessage(TRUE,255,0,0);OutputLine(NULL,"最初。",NULL,NULL,Line_Normal);'+
  'SetColorOfMessage(TRUE,r,80,20);OutputLine(NULL,"変数。",NULL,NULL,Line_Normal);'+
  'if(GetGlobalFlag(Choice)==1){SetColorOfMessage(TRUE,0,0,255);}else{SetColorOfMessage(TRUE,255,0,0);}'+
  'OutputLine(NULL,"分岐後。",NULL,NULL,Line_Normal);SetColorOfMessage(TRUE,0,0,255);'+
  'OutputLine(NULL,"次の色。",NULL,NULL,Line_Normal);CallSection("away");OutputLine(NULL,"呼び出し後。",NULL,NULL,Line_Normal);';
 for(const model of [scene(data),scene(Buffer.from(source))]){
  assert.deepEqual(body(model).map(r=>r.color),['#ff0000',undefined,undefined,'#0000ff',undefined]);
  assert.deepEqual(model.records.filter(r=>r.conditional).map(r=>r.color),['#0000ff','#ff0000']);
 }
});

test('07th Line_Continue agrees with the live source, but Line_Normal ends a comma fragment',()=>{
 const {HigurashiSource}=require('../core/higurashi-source.cjs');
 const text=['青い','空だ。','最後、','別の話。'],modes=[1,0,0,0];
 const data=compile(text.map((s,i)=>output(16,null,s,modes[i])));
 const source=text.map((s,i)=>'OutputLine(NULL,"'+s+'",NULL,NULL,'+(modes[i]?'Line_Continue':'Line_Normal')+');').join('\n');
 for(const model of [scene(data),scene(Buffer.from(source))]){
  const reader=new HigurashiSource(),sync=new ScriptLineSync([model]);
  const projection=text.map((s,i)=>reader.take({text:s,higurashiGeneration:1,higurashiMode:modes[i],higurashiLanguage:0},sync).text);
  assert.deepEqual(body(model).map(r=>r.text),projection);
  assert.deepEqual(projection.map(s=>sync.observe(s)?.text),projection);
 }
});

test('07th ends a continuous line at a conditional exit even when no operation separates the outputs',()=>{
 const branch=eq(5,'Flag',1),inside=output(16,null,'八月',1);
 const compiled=compile([off=>join(branch,i32(off+branch.length+4+6+inside.length)),inside,output(16,null,'九月。',0)]);
 const source=Buffer.from('if(GetGlobalFlag(Flag)==1){OutputLine(NULL,"八月",NULL,NULL,Line_Continue);}'+
  'OutputLine(NULL,"九月。",NULL,NULL,Line_Normal);');
 for(const model of [scene(compiled),scene(source)]){
  const rows=body(model);
  assert.equal(rows[0].mode,'Line_Continue');
  assert.deepEqual(rows.map(r=>r.text),['八月','九月。']);
 }
});

test('07th Japanese-only typing stays continuous across a no-else language guard',()=>{
 const gate=eq(5,'GLanguage',0),middle=output(16,null,'き',1);
 const compiled=compile([output(16,null,'す',1),p=>join(gate,i32(p+gate.length+4+6+middle.length+6)),
  p=>join(middle,u16(6),i32(p+middle.length+6)),output(16,null,'だ。',0)]);
 const source=Buffer.from('OutputLine(NULL,"す",NULL,NULL,Line_Continue);if(GetGlobalFlag(GLanguage)==0){'+
  'OutputLine(NULL,"き",NULL,NULL,Line_Continue);}OutputLine(NULL,"だ。",NULL,NULL,Line_Normal);');
 for(const model of [scene(compiled),scene(source)])assert.deepEqual(body(model).map(r=>r.text),['す','すき','すきだ。']);
});

test('07th bind keeps the installed projection separate from explicit reads and the direct semantic model',async t=>{
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),scripts=require('../services/script-model.cjs');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'higu-projections-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,'game'),exe=path.join(dir,'HigurashiEp04.exe');
 const folder=path.join(dir,'HigurashiEp04_Data','StreamingAssets','CompiledChineseScripts');
 fs.mkdirSync(folder,{recursive:true});
 const data=compile([op(133,int(4),int(2),lit('spring_01'),int(128),bool(true)),
  output(17,'春','<align=center>青い</align>',1),output(17,null,'空。',0)]);
 fs.writeFileSync(path.join(folder,'intro.mg'),data);
 const before=engine.scenes(dir).map(s=>s.parse().model);
 const offline=engine.semanticScenes(dir);
 assert.equal(body(offline[0])[0].voice,'spring_01');
 assert.deepEqual(body(offline[0]).map(r=>r.text),['青い','青い空。']);
 assert.deepEqual(body(before[0]).map(r=>r.text),['青い','空。']);
 assert.deepEqual(engine.semanticScenes(dir,root,{live:true}),before);
 const profile={engine:'higurashi',source:{scriptSemantics:true}};
 const normalized=value=>JSON.parse(JSON.stringify(value));
 const read=()=>scripts.read(root,exe,'higurashi',profile);
 const hooks={setScriptModel(model){this.model=model;}};
 assert.deepEqual(normalized(read()),normalized(offline));
 for(const force of [false,true,false]){
  await scripts.bind(hooks,root,exe,profile,force);
  assert.deepEqual(normalized(hooks.model),normalized(before));
  const sync=new ScriptLineSync(hooks.model);
  assert.equal(sync.observe('空。').text,'空。');
  assert.deepEqual(normalized(read()),normalized(offline));
 }
 assert.equal(fs.readdirSync(path.join(root,'cache','script-model')).filter(f=>f.endsWith('.json')).length,2);
 assert.deepEqual(engine.scenes(dir).map(s=>s.parse().model),before);
});

/* 2026-12-26 ファタモルガーナの館（海市蜃楼之馆）: a launch read the same 83495 lines two or three times, 10–40 s each, and held every line meanwhile */
test('a game started, bound and bound again reads its script once; a changed file is read again',async t=>{
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),scripts=require('../services/script-model.cjs');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'higu-once-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,'game'),exe=path.join(dir,'HigurashiEp04.exe'),folder=path.join(dir,'HigurashiEp04_Data','StreamingAssets','CompiledChineseScripts');
 fs.mkdirSync(folder,{recursive:true});
 const write=text=>fs.writeFileSync(path.join(folder,'intro.mg'),compile([output(17,null,text,0)]));
 write('空。');
 const profile={engine:'higurashi',source:{scriptSemantics:true}},notes=[],models=[];
 const hooks={setScriptModel(model){if(model)models.push(model);},trace:m=>notes.push(m)};
 const bind=()=>scripts.bind(hooks,root,exe,profile,true);
 const launch=bind(),bound=bind();
 await launch;await bound;
 const again=bind();await Promise.resolve();await Promise.resolve();
 assert.equal(hooks.semanticPending,false,'a line shown now is not held');
 await again;
 assert.equal(notes.filter(m=>/loading/.test(m)).length,1);
 assert.equal(models.length,1);
 write('大きな海。');
 await bind();
 assert.equal(models.length,2);
 assert.deepEqual(body(models[1][0]).map(r=>r.text),['大きな海。']);
});
