// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const test=require('node:test'),assert=require('node:assert/strict');
const scripts=require('../services/script-model.cjs');
const ser=require('../services/original-engines/unity-serialized.cjs');
const {ptr,ref,serialized,encode}=require('./helpers/unity-semantic-assets.cjs');
const dialogue='GameCreator.Runtime.Dialogue';
const rid={rid:'SInt64'};
const record={rid:'SInt64',type:{class:'string',ns:'string',asm:'string'},data:'ReferencedObjectData'};
const host={m_Enabled:'int',m_Story:{m_Content:rid},references:{version:'int',RefIds:[record]}};
const dictionary=fields=>({m_Keys:['int'],m_Values:[{m_Id:'int',...fields}]});
const schema={
 Content:{m_Data:dictionary({m_Value:rid}),m_Nodes:dictionary({m_Parent:'int',m_Children:['int']}),m_Roots:['int']},
 Node:{m_NodeType:rid,m_Conditions:{m_Conditions:{m_Conditions:[rid]}},m_Text:{m_Text:{m_Property:rid}},
  m_Audio:{m_Property:rid},m_Acting:{m_Actor:ptr},m_Jump:{m_Jump:'int'}},
 NodeTypeText:{m_IsEnabled:'int'},NodeTypeChoice:{m_IsEnabled:'int',m_HideVisited:'int'},
 GetStringTextArea:{m_Text:{m_Text:'string'}},GetAudioNone:{},
};
const type=cls=>({class:cls,ns:cls.startsWith('Get')?'GameCreator.Runtime.Common':dialogue,
 asm:cls.startsWith('Get')?'GameCreator.Runtime.Core':dialogue});
function sample(options={}){
 // As in the network Dialogue package, consecutive host IDs cannot be
 // represented by Number even though tree node IDs fit signed Int32.
 let next=4900000000000000001n;
 const entries=[];
 function link(cls,value){
  const row={rid:next++,type:type(cls),data:encode(schema[cls],value)};
  if(options.foreign===cls)row.type.ns='Other.Plugin';
  entries.push(row);
  return {rid:row.rid};
 }
 const edges=[],data=[];
 function node(id,parent,children,text,opt={}){
  const m_NodeType=link(opt.choice?'NodeTypeChoice':'NodeTypeText',{m_IsEnabled:opt.disabled?0:1,m_HideVisited:0});
  const string=link('GetStringTextArea',{m_Text:{m_Text:text}});
  if(options.duplicate===id)entries.push({...entries.at(-1)});
  const m_Value=link('Node',{m_NodeType,m_Text:{m_Text:{m_Property:string}},m_Audio:{m_Property:link('GetAudioNone',{})},
   m_Conditions:{m_Conditions:{m_Conditions:opt.conditional?[{rid:-2n}]:[]}},m_Acting:{m_Actor:opt.actor||ref(0)},
   m_Jump:{m_Jump:0}});
  data.push({m_Id:id,m_Value});
  edges.push({m_Id:id,m_Parent:parent,m_Children:children});
 }
 node(20,-30,[],'海へ',{conditional:true});
 node(30,-30,[33],'山へ');
 node(33,30,[],'山の上だ。',{actor:ref(31,2)});
 node(-30,10,[30,20,61],'どっち？',{choice:true});
 node(61,-30,[],'無効。',{disabled:true});
 node(60,-1,[],'最後。');
 node(10,-1,[-30],'<color=#18a88a><b>春</b></color>{player-name}さん、{0}。');
 node(22,-1,[],'孤立。');
 const table=values=>({m_Keys:values.map(v=>v.m_Id),m_Values:values});
 const content={m_Data:table(data),m_Nodes:table(edges.reverse()),m_Roots:[10,60]};
 if(options.corrupt)content.m_Data.m_Keys[0]=92;
 const m_Content=link('Content',content);
 const asset={m_Enabled:1,m_Story:{m_Content},references:{version:2,RefIds:entries.reverse()}};
 const references=Object.entries(schema).map(([cls,s])=>[type(cls),s]);
 return serialized([[114,host]],[[1,0,asset]],{references,stripped:options.stripped});
}
function game(t,options){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'gc2-story-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const exe=path.join(root,'Demo.exe'),dir=path.join(root,'Demo_Data');
 fs.mkdirSync(dir);
 fs.writeFileSync(path.join(dir,'level0'),sample(options));
 const id=scripts.backend(exe,'gamecreator');
 return id?scripts.read(root,exe,id):null;
}
test('Game Creator 2 follows root and child order, removes dynamic values at display offsets and keeps choice IDs',t=>{
 const [scene]=game(t)||[];
 assert.deepEqual(scene?.records.map(r=>r.text),['春さん、。','どっち？','山へ','海へ','山の上だ。','最後。']);
 const [intro,prompt,,,branch]=scene.records;
 assert.deepEqual(intro.refs,[{ref:'player-name',start:1,end:1},{ref:'0',start:4,end:4}]);
 assert.deepEqual(intro.colors,[{start:0,end:1,color:'#18a88a'}]);
 assert.deepEqual(intro.effects,[{start:0,end:1,type:'bold',value:'true'}]);
 assert.equal(prompt.kind,'unknown');
 assert.equal(prompt.role,'body');
 assert.equal(prompt.command,'NodeTypeChoice');
 assert.equal(scene.choices[0].after,1);
 assert.deepEqual(scene.choices[0].options,[{text:'山へ',target:'30',targetKind:'label'},
  {text:'海へ',target:'20',targetKind:'label',conditional:true}]);
 assert.equal(branch.kind,'dialogue');
 assert.equal(branch.speakerRef,'Actor:2:31');
 assert.equal(branch.conditional,true);
 assert.ok(scene.records.every(r=>!r.voice&&!r.speaker));
 assert.doesNotThrow(()=>JSON.stringify(scene));
});

test('Game Creator 2 requires the registered type and dictionary key, with no string fallback for invalid or stripped objects',t=>{
 assert.equal(game(t)?.[0]?.records[1]?.text,'どっち？');
 for(const options of [{stripped:true},{foreign:'Content'},{foreign:'Node'},{foreign:'GetStringTextArea'},{corrupt:true}]){
  assert.equal(game(t,options),null);
 }
 const [scene]=game(t,{duplicate:30});
 assert.deepEqual(scene.choices[0].options.map(r=>r.text),['海へ']);
 assert.ok(scene.records.every(r=>r.text!=='山へ'));
});

test('Game Creator 2 distinguishes adjacent 64-bit references without changing the default serializer',t=>{
 assert.deepEqual(game(t)?.[0]?.records.slice(-2).map(r=>r.text),['山の上だ。','最後。']);
 const buf=sample(),parsed=ser.parse(buf,{references:true}),obj=parsed.objects[0];
 const args=[buf,obj,obj.offset,parsed.little,parsed.references];
 const previous=ser.readValue(...args),exact=ser.readValue(...args,{exactRid:true});
 const ids=exact.references.RefIds.map(r=>r.rid);
 assert.equal(new Set(ids).size,ids.length);
 assert.equal(typeof previous.m_Story.m_Content.rid,'number');
 assert.equal(typeof exact.m_Story.m_Content.rid,'string');
 assert.equal(new Set(previous.references.RefIds.map(r=>r.rid)).size,1);
 assert.deepEqual(ser.readValue(...args),previous);
});
