// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ptr,ref,serialized}=require('./helpers/unity-semantic-assets.cjs');
const yarn=require('../services/original-engines/yarnspinner.cjs');

// Minimal protobuf wire data from the 2.x and 3.x public Program schemas.
function uint(n){
 const bytes=[];
 while(n>=128){bytes.push(128|(n&127));n>>>=7;}
 return Buffer.from([...bytes,n]);
}
const number=(id,n)=>Buffer.concat([uint(id<<3),uint(n)]);
function field(id,...parts){
 const body=Buffer.concat(parts.map(x=>Buffer.from(x)));
 return Buffer.concat([uint((id<<3)|2),uint(body.length),body]);
}
const instruction=(opcode,...args)=>field(2,number(1,opcode),...args.map(x=>field(2,field(1,x))));
const label=(key,pos)=>field(3,field(1,key),number(2,pos));
const program=(...code)=>field(2,field(1,'Start'),field(2,field(1,'Start'),...code));
const v2=program(instruction(3,'背景.png'),instruction(2,'line:start'),instruction(2,'line:a'),
 instruction(4,'line:yes','Left'),instruction(4,'line:no','Right'),instruction(5),instruction(1),
 instruction(2,'line:a'),instruction(15),instruction(2,'line:last'),instruction(15),label('Left',7),label('Right',9));
const ins=(kind,...args)=>field(7,field(kind,...args));
const v3=program(ins(3,field(1,'line:start')),ins(3,field(1,'line:a')),ins(5,field(1,'line:yes'),number(2,5)),
 ins(5,field(1,'line:no'),number(2,7),number(4,1)),ins(6),ins(3,field(1,'line:last')),ins(15),ins(3,field(1,'line:a')));
const keys=['line:last','line:no','line:start','line:a','line:yes','line:extra'];
const values=['夕暮れだった。','待つ','風が吹いた。','春:雪と<ruby=ゆき>雪</ruby>。','行く','設定画面'];
const types=[
 [114,{compiledYarnProgram:['UInt8'],localizations:[ptr]}],
 [114,{_LocaleCode:'string',_stringTable:{keys:['string'],values:['string']},_assetTable:{keys:['string'],values:[ptr]}}],
 [83,{m_Name:'string'}],
 [114,{compiledYarnProgram:['UInt8'],localizations:{m_keys:['string'],m_values:[ptr]}}],
 [114,{entries:{m_keys:['string'],m_values:[{localizedString:'string',localizedAsset:ptr}]}}],
];
const ja=[20,1,{_LocaleCode:'ja',_stringTable:{keys,values},_assetTable:{keys:['line:a'],values:[ref(3)]}}];
const clip=[3,2,{m_Name:'spring_1'}];
function game(t,objects,loose,assets){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'yarn-project-')),data=path.join(dir,'Demo_Data');
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.mkdirSync(path.join(data,'Managed'),{recursive:true});
 fs.mkdirSync(path.join(data,'StreamingAssets'));
 fs.writeFileSync(path.join(data,'Managed','YarnSpinner.Unity.dll'),'');
 fs.writeFileSync(path.join(data,'resources.assets'),assets??serialized(types,objects));
 if(loose)fs.writeFileSync(path.join(data,'StreamingAssets','program.yarnc'),loose);
 return dir;
}
test('Yarn Program v2 reads keyed instructions in execution order and validates local label destinations',t=>{
 const dir=game(t,[[10,0,{compiledYarnProgram:v2,localizations:[ref(20)]}],ja,clip]);
 const [m]=yarn.semanticScenes?.(dir)||[];
 assert.deepEqual(m?.records.map(r=>r.text),['風が吹いた。','春','雪と雪。','行く','待つ','春','雪と雪。','夕暮れだった。']);
 assert.deepEqual(m.records.map(r=>r.voice).filter(Boolean),['spring_1','spring_1']);
 assert.deepEqual(m.records[2].readings,[{start:2,end:3,reading:'ゆき'}]);
 assert.equal(m.choices[0].after,2);
 assert.deepEqual(m.choices[0].options.map(o=>[o.targetKind,o.target]),[['index',7],['index',9]]);
 assert.equal(yarn.parse(yarn.scenes(dir)[0].read()).lines[0],values[0]);
 assert.ok(yarn.hasScenario?.(dir));
});
test('Yarn Program v3 uses project language references, direct destinations and condition flags',t=>{
 const project=[10,3,{compiledYarnProgram:v3,localizations:{m_keys:['en','ja'],m_values:[ref(11),ref(12)]}}];
 const en=[11,4,{entries:{m_keys:keys,m_values:keys.map(k=>({localizedString:k,localizedAsset:ref(0)}))}}];
 const loc=[12,4,{entries:{m_keys:keys,m_values:values.map((s,i)=>({localizedString:s,localizedAsset:ref(i===3?3:0)}))}}];
 const dir=game(t,[clip,ja,en,loc,project]);
 const [m]=yarn.semanticScenes?.(dir)||[];
 assert.deepEqual(m?.choices[0].options.map(o=>[o.text,o.target,o.conditional]),[['行く',5,undefined],['待つ',7,true]]);
 assert.equal(m.records[2].voice,'spring_1');
 assert.equal(m.records[0].text,'風が吹いた。');
 assert.equal(m.records.at(-1).text,'雪と雪。');
 assert.equal(m.records[2].lineId,1);
});
test('loose Yarn programs drop unused labels and dangling menus and do not replace the pairing index',t=>{
 const compiled=program(instruction(2,'line:a'),instruction(4,'line:yes','Away'),instruction(4,'line:no','Bad'),
  instruction(5),instruction(4,'line:extra','Bad'),label('Bad',400));
 const dir=game(t,[ja,clip],compiled);
 const [m]=yarn.semanticScenes?.(dir)||[];
 assert.deepEqual(m?.records.map(r=>r.text),['春','雪と雪。','行く','待つ']);
 assert.deepEqual(m.choices[0].options.map(o=>o.target),[undefined,undefined]);
 assert.equal(yarn.semanticSources(dir).filter(f=>f.endsWith('.yarnc')).length,1);
 assert.equal(yarn.sources(dir).filter(f=>f.endsWith('.yarnc')).length,0);
});
test('explicit source nodes win when their keys match, otherwise compiled events can still use Japanese localization',t=>{
 const dir=game(t,[[10,0,{compiledYarnProgram:v2,localizations:[ref(20)]}],ja,clip]);
 const source=path.join(dir,'Demo_Data','StreamingAssets','start.yarn');
 fs.writeFileSync(source,'title: Edited\n---\nTranslated #line:a\n===');
 const [edited]=yarn.semanticScenes?.(dir)||[];
 assert.equal(edited?.name,'Edited');
 assert.deepEqual(edited.records.map(r=>r.text),['春','雪と雪。']);
 assert.equal(edited.records[1].voice,'spring_1');
 fs.writeFileSync(source,'title: Other\n---\nMissing #line:unrelated\n===');
 const [compiled]=yarn.semanticScenes(dir);
 assert.equal(compiled.name,'Start');
 assert.equal(compiled.records[0].text,'風が吹いた。');
 assert.equal(yarn.parse(yarn.scenes(dir)[0].read()).lines[0],values[0]);
});
test('Yarn programs reject truncated wire data, wrong projects and insufficient line-key overlap',t=>{
 for(const buf of [v2.subarray(0,v2.length-1),Buffer.from('128080808080','hex'),program(instruction(2,'line:a'),instruction(2,'line:absent'))]){
  const dir=game(t,[ja,clip],buf);
  assert.deepEqual(yarn.semanticScenes?.(dir),[]);
  assert.deepEqual(yarn.parse(yarn.scenes(dir)[0].read()).lines.slice(0,2),values.slice(0,2));
 }
 const foreign=game(t,[ja,clip,[10,0,{compiledYarnProgram:v2,localizations:[ref(20,1)]}]]);
 assert.deepEqual(yarn.semanticScenes?.(foreign),[]);
});
test('Yarn projects do not borrow lines or audio from another project reusing the same keys',t=>{
 const short=program(instruction(2,'line:a'));
 const projects=[10,11].map((id,i)=>[id,0,{compiledYarnProgram:short,localizations:[ref(20+i)]}]);
 const other=[21,1,{_LocaleCode:'ja',_stringTable:{keys:['line:a'],values:['夏:遠くへ。']},_assetTable:{keys:['line:a'],values:[ref(4)]}}];
 const dir=game(t,[ja,other,clip,[4,2,{m_Name:'summer_2'}],...projects]);
 const models=yarn.semanticScenes?.(dir)||[];
 assert.deepEqual(models.map(m=>m.records.map(r=>r.text)),[['春','雪と雪。'],['夏','遠くへ。']]);
 assert.deepEqual(models.map(m=>m.records.at(-1).voice),['spring_1','summer_2']);
 assert.notEqual(models[0].records[0].id,models[1].records[0].id);
});
test('Yarn compiled substitutions are bounded by the instruction and measured after markup',t=>{
 const code=program(ins(3,field(1,'line:sub'),number(2,2)),ins(3,field(1,'line:sub')));
 const text='夏:<b>朝</b>に{1}、<ruby=ゆき>雪</ruby>{0}。';
 const loc=[20,1,{_LocaleCode:'ja',_stringTable:{keys:['line:sub'],values:[text]},_assetTable:{keys:[],values:[]}}];
 const dir=game(t,[loc],code);
 const m=yarn.semanticScenes?.(dir)?.[0];
 assert.deepEqual(m?.records[1].refs,[{start:2,end:2,ref:'1'},{start:4,end:4,ref:'0'}]);
 assert.deepEqual(m.records[1].readings,[{start:3,end:4,reading:'ゆき'}]);
 assert.equal(m.records[1].text,'朝に、雪。');
 assert.equal(m.records[3].text,'朝に{1}、雪{0}。');
});

// Stripped players preserve the same ordered fields but omit names and types.
function stripped(version,{addressable=0,invalid=false,clipFile=0}={}){
 const header={m_GameObject:ptr,m_Enabled:'int',m_Script:ptr,m_Name:'string'};
 const flags={_containsLocalizedAssets:'int',_usesAddressableAssets:'int'};
 const script={m_GameObject:ref(0),m_Enabled:1,m_Script:ref(123,1)};
 const modern=version===3;
 const schema=[
  [114,{...header,compiledYarnProgram:['UInt8'],baseLocalization:ptr,localizations:types[modern?3:0][1].localizations}],
  [114,{...header,...types[modern?4:1][1],...flags}],types[2],
 ];
 const localizations=modern?{m_keys:['ja'],m_values:[ref(20)]}:[ref(20)];
 const project=[10,0,{...script,m_Name:'Story',compiledYarnProgram:modern?v3:v2,baseLocalization:ref(20),localizations}];
 const table=modern?{entries:{m_keys:keys,m_values:values.map((s,i)=>({localizedString:s,localizedAsset:ref(i===3?3:0,clipFile)}))}}:
  {...ja[2],_assetTable:{keys:['line:a'],values:[ref(3,clipFile)]}};
 const locale=[20,1,{...script,m_Name:'ja',...table,_containsLocalizedAssets:1,_usesAddressableAssets:addressable}];
 if(invalid)project[2].m_Script=ref(0);
 return serialized(schema,[project,locale,clip],{stripped:true});
}
for(const version of [2,3])test('stripped Yarn '+version+'.x reads the project and local voice only with a valid layout',t=>{
 function read(options){
  const dir=game(t,[],null,stripped(version,options));
  return yarn.semanticScenes?.(dir)||[];
 }
 const rows=read()[0]?.records;
 assert.equal(rows?.[0].text,'風が吹いた。');
 assert.equal(rows[2].voice,'spring_1');
 assert.equal(read({addressable:1})[0].records[2].voice,undefined);
 assert.equal(read({clipFile:1})[0].records[2].voice,undefined);
 assert.deepEqual(read({invalid:true}),[]);
});
