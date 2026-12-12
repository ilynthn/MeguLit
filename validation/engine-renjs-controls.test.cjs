// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {engines}=require('../services/original-engines/webbundle.cjs');
const {scriptFields=row=>row||{},isBody}=require('../core/script-line-sync.cjs');

function project(t,files){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'renjs-story-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,text] of Object.entries({'Setup.yaml':'characters:',...files})){
  const file=path.join(dir,'story',name);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,text);
 }
 const models=engines.renjs.semanticScenes?.(dir);
 if(models)return models;
 return engines.renjs.scenes(dir).filter(s=>s.name.endsWith('Story.yaml')).map(s=>({
  name:s.name,records:engines.renjs.parse(s.read()).lines.map(text=>({kind:'narration',text})),choices:[]}));
}

test('RenJS interrupt is non-blocking and only a first scene action establishes the destination',t=>{
 const [m]=project(t,{'Story.yaml':[
  'start:','  - text: 波が見える。','  - interrupt IN side:',
  '    - 降りる !if ({ticket}):','      - scene: away',
  '    - 次の駅まで:','      - if ({day}):','        - scene: other',
  '  - text: 水面が揺れる。','  - interrupt: hide','  - text: また明日。',
 ].join('\n')});
 assert.equal(m.choices.length,1);
 assert.equal(m.choices[0].after,0);
 const [first,next]=m.choices[0].options;
 assert.deepEqual(first,{text:'降りる',conditional:true,condition:'({ticket})',target:'away',targetKind:'label'});
 assert.deepEqual(next,{text:'次の駅まで',target:undefined});
 assert.deepEqual(m.records.filter(r=>r.kind==='choice').map(r=>[r.mode,r.window.id]),[['interrupt','side'],['interrupt','side']]);
 assert.ok(m.records.some(r=>r.kind==='system'&&r.command==='interrupt'&&r.mode==='hide'));
 assert.deepEqual(m.records.filter(isBody).map(r=>r.text),['波が見える。','水面が揺れる。','また明日。']);
});

test('RenJS chooses the actor box or explicit IN override, retaining HUD style and separate name tint',t=>{
 const [m]=project(t,{
  'Config.yaml':'keepStoryLog: true\n',
  'Setup.yaml':'characters:\n  aki:\n    displayName: "？？？"\n    nameBox: blue\n    messageBox: talk\n    color: "#aabbcc"\n    voice: tick',
  'GUI.yaml':[
   'config:','  hud:',"    - type: 'messageBox'","      id: 'talk'","      x: 14","      y: 230",
   "      text:","        x: 12","        y: 6","        style:","          fontSize: 24px",
   "          align: center","          fill: '#334455'","          wordWrap: true","          wordWrapWidth: 650",
   '    - type: nameBox','      id: blue','      tintStyle: text','      x: 7','      y: 8',
   '  menus:','    title:','      - text: 表紙ボタン',
  ].join('\n'),
  'Story.yaml':'start:\n  - aki says: こんにちは。\n  - aki says happy IN bubble: 見てよ。\n  - text IN full: 晴れた。',
 });
 assert.equal(m.name,'story/Story.yaml');
 const [plate,row,,second,third]=m.records;
 assert.deepEqual([plate.color,plate.window],['#aabbcc',{id:'blue',x:7,y:8}]);
 const f=scriptFields(row);
 assert.deepEqual([f.speaker,f.speakerId,f.hiddenName,f.voice],['？？？','aki',true,'unknown']);
 assert.deepEqual([f.size,f.align,f.color,f.pageControl,f.backlog,f.read],[24,'center','#334455','wait',true,'unknown']);
 assert.deepEqual(f.window,{id:'talk',x:14,y:230,maxLineWidth:650,textOffset:{x:12,y:6}});
 assert.deepEqual([second.window,third.window],[{id:'bubble'},{id:'full'}]);
 assert.ok(!m.records.some(r=>r.text==='表紙ボタン'));
});

test('RenJS keeps a choice prompt in sequence, parses interpolation and unstyled literal markup, and resets after across scenes',t=>{
 const [m]=project(t,{'Config.yaml':'keepStoryLog: false','Story.yaml':[
  'start:','  - choice:','    - text: "どちら？"',
  '    - "{actor}と行く":',"      - scene: 'left'","    - 選ばない !if({flag}):","      - text: 待つ。",
  '  - text: "(bold)春(end)(pause: click){player}に(color:#aa4455)会う(end)(pause: 50)<ruby>"',
  'next:','  - choice:','    - 家へ:','      - scene: home',
 ].join('\n')});
 assert.equal(m.choices.length,2);
 assert.deepEqual(m.choices.map(g=>g.after),[0,-1]);
 assert.deepEqual(m.choices[0].options[0],{text:'と行く',target:'left',targetKind:'label',refs:[{ref:'actor',start:0,end:0}]});
 assert.equal(m.choices[0].options[1].condition,'({flag})');
 const r=m.records.find(row=>row.text.includes('会う'));
 assert.equal(r.text,'春に会う<ruby>');
 assert.equal(r.backlog,false);
 assert.deepEqual(r.controls,[{type:'wait',at:1,beforeRef:true},{type:'pause',at:4,ms:50}]);
 assert.deepEqual(r.refs,[{start:1,end:1,ref:'player'}]);
 assert.deepEqual(r.colors,[{start:2,end:4,color:'#aa4455'}]);
});

test('RenJS refuses ambiguous definitions, scopes locale overrides and excludes visual buttons from text choices',t=>{
 const models=project(t,{'Setup.yaml':'characters:\n  a:\n    displayName: 朝',
  'ja/Setup.yaml':'characters:\n  a:\n    displayName: 春\n  a:\n    displayName: 夏',
  'en/Setup.yaml':'characters:\n  a:\n    displayName: Winter',
  'GUI.yaml':'config:\n  hud:\n    - type: messageBox\n      id: default\n      x: 3\n    - type: messageBox\n      id: default\n      x: 4',
  'ja/Story.yaml':'start:\n  - a says: 誰か？\n  - visualchoice:\n    - pictureA:\n      - scene: result',
  'Story.yaml':'start:\n  - a says: どこ？'});
 const ja=models.find(s=>s.name.endsWith('/ja/Story.yaml')),main=models.find(s=>s.name==='story/Story.yaml');
 assert.ok(ja&&main);
 const f=scriptFields(ja.records.find(isBody));
 assert.deepEqual([f.speaker,f.speakerId,f.backlog,f.window],['unknown','a','unknown',{id:'default'}]);
 assert.equal(ja.choices.length,0);
 assert.equal(main.records.find(isBody).speaker,'朝');
});

test('RenJS refreshes localized setup files added under an existing story directory',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'renjs-refresh-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const story=path.join(dir,'story');
 fs.mkdirSync(path.join(story,'ja'),{recursive:true});
 fs.writeFileSync(path.join(story,'Setup.yaml'),'characters:\n  a:\n    displayName: 秋');
 fs.writeFileSync(path.join(story,'ja','Story.yaml'),'start:\n  - a says: こんばんは。');
 const reader=engines.renjs;
 const localized=path.join(story,'ja','Setup.yaml');
 const files=()=>reader.semanticSources?.(dir)??reader.sources(dir);
 assert.ok(!files().includes(localized));
 reader.semanticScenes?.(dir);
 fs.writeFileSync(localized,'characters:\n  a:\n    displayName: 冬');
 assert.ok(files().includes(localized));
 assert.equal(reader.semanticScenes(dir)[0].records.find(isBody).speaker,'冬');
});
