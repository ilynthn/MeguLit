// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ptr,ref,serialized}=require('./helpers/unity-semantic-assets.cjs');
const yarn=require('../services/original-engines/yarnspinner.cjs');
const types=[
 [114,{_LocaleCode:'string',_stringTable:{keys:['string'],values:['string']},_assetTable:{keys:['string'],values:[ptr]},_usesAddressableAssets:'int'}],
 [83,{m_Name:'string'}],[28,{m_Name:'string'}],
];
function localization(id,locale,assets,keys=['line:title','line:first','line:image','line:other','line:second']){
 const text=['設定画面','春:<b>おはよう。</b>','朝が来た。','風の音。','春:次の話だ。'];
 return [id,0,{_LocaleCode:locale,_stringTable:{keys,values:text.slice(0,keys.length)},
  _assetTable:{keys:assets.map(([key])=>key),values:assets.map(([,p])=>p)},_usesAddressableAssets:0}];
}
function setup(t,objects){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'yarn-voices-')),data=path.join(dir,'Demo_Data');
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.mkdirSync(path.join(data,'StreamingAssets'),{recursive:true});
 fs.writeFileSync(path.join(data,'StreamingAssets','script.yarn'),[
  'title: Start','---','<<playMusic "BGM">>','A: Hello #line:first','Again #line:second','A: Hello #line:first',
  'Image #line:image','Other #line:other','===',
 ].join('\n'));
 const file=path.join(data,'resources.assets');
 fs.writeFileSync(file,serialized(types,objects));
 return {dir,file};
}

test('Yarn line IDs bind Japan-specific AudioClips, not nearby images, duplicate text or foreign clips',t=>{
 const ja=localization(71,'ja',[['line:image',ref(8)],['line:other',ref(1,1)],['line:second',ref(2)],['line:first',ref(1)]]);
 const zh=localization(72,'zh-Hans',[['line:first',ref(3)]]);
 const objects=[zh,[1,1,{m_Name:'haru_01'}],[2,1,{m_Name:'haru_02'}],[3,1,{m_Name:'zh_01'}],[8,2,{m_Name:'title_bg'}],ja];
 const {dir,file}=setup(t,objects);
 const body=()=>yarn.semanticScenes?.(dir)?.[0]?.records.filter(r=>r.kind!=='speaker-name');
 assert.deepEqual(body()?.map(r=>[r.text,r.voice]),[
  ['おはよう。','haru_01'],['次の話だ。','haru_02'],['おはよう。','haru_01'],['朝が来た。',undefined],['風の音。',undefined],
 ]);
 assert.equal(body()[0].voiceOwner,undefined);
 assert.deepEqual(body()[0].effects,[{type:'bold',start:0,end:5,value:'true'}]);
 assert.equal(yarn.parse(yarn.scenes(dir)[0].read()).voices,undefined);
 objects[1][2].m_Name='updated_clip';
 fs.writeFileSync(file,serialized(types,objects));
 assert.equal(body()[0].voice,'updated_clip');
});

test('Yarn ambiguous, addressable and invalid asset tables do not cross-bind a line',t=>{
 const a=localization(71,'ja',[['line:first',ref(1)],['line:other',ref(2)]]);
 const b=localization(72,'ja',[['line:first',ref(2)]]);
 const c=localization(73,'ja',[['line:image',ref(1)]]);
 c[2]._usesAddressableAssets=1;
 const d=localization(74,'ja',[['line:second',ref(1)]]);
 d[2]._assetTable.values.push(ref(2));
 const {dir}=setup(t,[a,b,c,d,[1,1,{m_Name:'voice_a'}],[2,1,{m_Name:'voice_b'}]]);
 const rows=yarn.semanticScenes?.(dir)?.[0]?.records||[];
 assert.deepEqual(rows.filter(r=>r.voice).map(r=>r.key),['line:other']);
});
test('Yarn source reads explicit character tags, escaped colons, pause and conditional options only in semantic mode',t=>{
 const {dir}=setup(t,[]);
 const message='[character name="haru"]？？？: [/character][b]春[/b][pause=300/]だよ、{$player}。';
 fs.writeFileSync(path.join(dir,'Demo_Data','StreamingAssets','script.yarn'),[
  'title: Start','---',message,'時刻\\: 朝だ。','{$actor}: 誰だ？','-> 帰る <<if $home>>','    <<jump Home>>',
  '-> 進む','    <<jump Park>>','[nomarkup][pause=300/][/nomarkup]','===',
 ].join('\n'));
 const [m]=yarn.semanticScenes?.(dir)||[];
 assert.deepEqual(m?.records.map(r=>r.text),['？？？','春だよ、。','時刻: 朝だ。','誰だ？','帰る','進む','[pause=300/]']);
 const row=m.records[1];
 assert.equal(row.speakerId,'haru');
 assert.equal(row.speaker,'？？？');
 assert.deepEqual(row.refs,[{start:4,end:4,ref:'player'}]);
 assert.deepEqual(row.controls,[{at:1,type:'pause',value:'300'}]);
 assert.deepEqual(row.effects,[{start:0,end:1,type:'bold',value:'true'}]);
 assert.equal(m.records[2].kind,'narration');
 assert.equal(m.records[3].speakerRef,'actor');
 assert.equal(m.records[3].kind,'dialogue');
 assert.deepEqual(m.choices[0].options.map(o=>[o.target,o.conditional]),[['Home',true],['Park',undefined]]);
 assert.equal(yarn.parse(yarn.scenes(dir)[0].read()).lines[0],message);
});
