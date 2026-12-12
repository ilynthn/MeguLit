// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {qliePack,sjis}=require('../../validation/helpers/engine-fixtures-c.cjs');
// The AVG library passes a display alias separately from the actor key.
// Its selectlabel command assigns a variable; the following local jump
// is what makes the declared label a verifiable target.
async function verifyAvgScript(game,hook,refresh){
  const loose=path.join(game,'GameData','scenario'),file=path.join(loose,'branch.s');
  fs.mkdirSync(loose,{recursive:true});
  const lines=[
    '@@@!AVG\\Header.s','【星音＠？？？】','％talk_01','「誰でしょう」','',
    '％none','【星音＠ほしね】','「無音」','',
    '@@@!AVG\\PreSelect.s','^select,空へ,戻る^selectlabel,"@@sky",@@Home',
    '\\jmp,AVG_SelectCurLabel,self','@@Sky','【星音】','％talk_02','「青い空」','',
    '^select,北,,南','^selectlabel,@@Home,@@Unused,@@South','\\go,avg_selectcurlabel',
    '@@Home','家の中','@@South','南の海',
    '\\sub,@@TOP,"scenario\\name\\name.s"','【主人公＠＄ユーザー＄】',
    '「前＄ユーザー＄[rb,星,ほし]と＄ユーザー＄」','\\clk,2000','@@@!AVG\\Footer.s',
    '@@@!library/avg/header.s','^select,夜,朝','\\case,ResultBtnInt[0]',
    '\\ans,1','\\go,@@Sun,self','\\ans,0','\\jmp,@@Moon','\\end',
    '@@Moon','月','@@Sun','太陽','@@@!library/avg/footer.s','^select,[rb,雲,くも],降りる',
  ];
  fs.writeFileSync(file,sjis(lines.join('\r\n')));
  const root=path.dirname(game),exe=path.join(game,'game.exe');
  const {read}=require('../../services/script-model.cjs');
  const {ScriptLineSync,scriptFields}=require('../../core/script-line-sync.cjs');
  const first=read(root,exe,'qlie').find(s=>s.name.endsWith('/branch.s'));
  const [sky,direction,legacy,annotated]=first.choices;
  assert.deepEqual(sky.options.map(o=>[o.text,o.target,o.targetKind]),
    [['空へ','@@Sky','label'],['戻る','@@Home','label']]);
  assert.deepEqual(annotated.options[0].readings,[{start:0,end:1,reading:'くも'}]);
  assert.equal(annotated.options[0].target,undefined);
  assert.equal(direction.partial,true);
  assert.deepEqual(direction.options.map(o=>o.target),['@@Home','@@South']);
  const [hidden,silent,spoken,player]=first.records.filter(r=>r.kind==='dialogue');
  assert.deepEqual([hidden.speakerId,hidden.speaker,scriptFields(hidden).hiddenName,hidden.voice,hidden.voiceOwner],
    ['星音','？？？',true,'talk_01','星音']);
  assert.deepEqual([silent.speakerId,silent.speaker,silent.voice,silent.voiceOwner],
    ['星音','ほしね',undefined,undefined]);
  assert.equal(sky.after,silent.index);
  assert.deepEqual([spoken.speaker,spoken.voice,spoken.voiceOwner],['星音','talk_02','星音']);
  assert.equal(direction.after,spoken.index);
  assert.deepEqual(legacy.options.map(o=>[o.text,o.target,o.targetKind]),
    [['夜','@@Moon','label'],['朝','@@Sun','label']]);
  assert.equal(legacy.after,player.index);
  const ref='_avg_username';
  assert.deepEqual([player.speakerRef,player.speakerId,scriptFields(player).speaker,player.text,player.refs],
    [ref,'主人公','unknown','「前星と」',[{start:2,end:2,ref},{start:4,end:4,ref}]]);
  assert.deepEqual(player.controls,[{at:5,type:'wait',value:'2000ms'}]);
  const sync=new ScriptLineSync([first]);
  assert.equal(sync.observe('「前海星と山」',true),undefined);
  const filled=sync.observe('「前海星と海」',true);
  assert.equal(scriptFields(filled).speaker,'海');
  assert.deepEqual(filled.readings,[{start:3,end:4,reading:'ほし'}]);
  assert.deepEqual(first.records.filter(r=>r.kind==='speaker-name').map(r=>r.text),['？？？','ほしね','星音']);
  assert.equal(first.records.some(r=>r.text.includes('^selectlabel')),false);
  await refresh();
  const live=hook.scriptSync.observe('「誰でしょう」');
  assert.deepEqual([live.speaker,live.voice,live.speakerId],['星音＠？？？',undefined,undefined]);
  assert.deepEqual(read(root,exe,'qlie').find(s=>s.name===first.name),first);
  fs.unlinkSync(file);
}
async function verifyFields(game,hook,refresh){
  const loose=path.join(game,'GameData','scenario');
  fs.mkdirSync(loose,{recursive:true});
  // Synthetic layout with the declaration, scope and output sequence used
  // in the trial's customdialog/layout_yesno.s. Non-message scopes use the
  // same opcodes, but their metadata does not identify a message window.
  const layout=[
    '//BackGroundWidth=800','//BackGroundHeight=600',
    '\\gvar,msg,Question','\\gvar,btn,Button',
    '\\scp,Button','\\o,"[pc,画像]"','\\p,2,3,4','\\e',
    '\\scp,Question','\\l,"Card.b"','\\ts,0,0,700,28',
    '\\o,"[f,7][s,24,24][c,$FFFFFFFF][pc,続けますか？]"','\\p,0,200,1100','\\e',
    '\\scp,Question','\\if,flag\\then','\\o,"[pc,条件]"','\\e',
    '\\del,Question','\\scp,Question','\\o,"[pc,削除済]"','\\e',
    '\\gvar,msg,Question','\\gvar,img,Question','\\scp,Question','\\o,"[pc,背景]"','\\e',
  ];
  const records=[
    '^voicedir,"Voice\\"','^savetext,"記録名"','v_1,葵,「[s,28,28][c,$FFFFFFFF][rb,星,ほし][n]空[c,$FF123456][s,20,24]！」',
    'none,葵,「声なし」','％voice,x_2','【？？？】','「声だけ」','％voice,stale','@@Start','地の文',
    '^select,進む,戻る','v_3,？？？,「秘密」'
  ];
  for(const [name,lines] of [['layout.s',layout],['voices.s',records]]){
    fs.writeFileSync(path.join(loose,name),sjis(lines.join('\r\n')));
  }
  const {read}=require('../../services/script-model.cjs');
  const rich=read(path.dirname(game),path.join(game,'game.exe'),'qlie');
  const byFile=key=>rich.find(s=>s.name.endsWith('/'+key+'.s'));
  const ui=byFile('layout')?.records.filter(r=>r.kind==='ui')||[];
  assert.deepEqual(ui.map(r=>r.text),['続けますか？']);
  assert.deepEqual([ui[0].id,ui[0].size,ui[0].color,ui[0].window,ui[0].layout],[
    'scenario/layout.s#12',24,'#ffffff',{id:'Question',type:'custom',x:0,y:200},
    {client:[800,600],x:0,y:200,w:700,h:28,size:24}
  ]);
  const source=byFile('voices');
  const [caption,spoken,silent,hidden,plain]=source.records.filter(r=>['dialogue','narration','ui'].includes(r.kind));
  assert.deepEqual([caption.kind,caption.text],['ui','記録名']);
  assert.deepEqual([spoken.text,spoken.speaker,spoken.voice,spoken.voiceOwner,spoken.readings],
    ['「星\n空！」','葵','v_1','葵',[{start:1,end:2,reading:'ほし'}]]);
  assert.deepEqual(spoken.colors,[{start:1,end:4,color:'#ffffff'}]);
  assert.deepEqual(spoken.effects,[{start:1,end:4,type:'size',value:'28'}]);
  assert.deepEqual([silent.voice,silent.voiceOwner,hidden.speaker,hidden.voice,hidden.voiceOwner,plain.voice],
    [undefined,undefined,'？？？','x_2',undefined,undefined]);
  assert.deepEqual([source.records.at(-1).voice,source.records.at(-1).voiceOwner],['v_3',undefined]);
  assert.equal(source.choices[0].after,plain.index);
  assert.equal(source.choices[0].options[0].target,undefined);
  await refresh();
  assert.equal(hook.scriptSync.observe('続けますか？'),undefined);
  assert.equal(hook.scriptSync.observe('記録名'),undefined);
  assert.equal(hook.scriptSync.observe('「声だけ」').voice,undefined);
  for(const file of ['layout.s','voices.s']) fs.unlinkSync(path.join(loose,file));
}
require('./semantic-replay.cjs')('qlie',async({game,hook,refresh})=>{
  await verifyAvgScript(game,hook,refresh);
  await verifyFields(game,hook,refresh);
  const fixture=require('./qlie-signal-heart.json');
  for(const scene of fixture){
    const file=path.join(game,scene.name), rows=Array(scene.lines.at(-1)[0]).fill('');
    for(const [line,bytes] of scene.lines)rows[line-1]=Buffer.from(bytes,'base64').toString('latin1');
    fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,rows.join('\r\n'),'latin1');
  }
  await refresh();
  const text='「あろはーおえー」';
  hook.emitSource(text,'live','QLIE',1);
  assert.equal(hook.state.hookScriptFields?.voice,'fat_0001');
  assert.equal(hook.state.hookScriptFields.read,'unknown');
  assert.deepEqual([hook.state.hookSource,hook.state.hookSourceKind,hook.state.hookSpeaker],[text,'dialogue','父']);
  const line=hook.scriptSync.observe(text);
  assert.equal(line.voice,'fat_0001');
  assert.equal(line.id,fixture[0].name+'#112');
  assert.equal(hook.scriptSync.observe('なあ……この世に神様っていると思うか？').kind,'narration');
  assert.equal(hook.scriptSync.observe('父').kind,'speaker-name');
  assert.equal(hook.scriptSync.observe('変数宣言').kind,'comment');
  for(const prompt of ['タイトルに戻りますか？','ゲームを終了しますか？']){
    assert.equal(hook.scriptSync.observe(prompt).kind,'ui');
    assert.equal(hook.semanticTranslation(prompt,true,true),false);
  }
  const rubyLine=hook.scriptSync.observe('瑛が氷上を必死に宥める。');
  assert.deepEqual(rubyLine.readings,[{start:8,end:9,reading:'なだ'}]);
  assert.equal(rubyLine.kind,'narration');
  assert.equal(rubyLine.id,fixture.at(-1).name+'#335');
  assert.equal(hook.scriptSync.groups.length,0);
  // An unreadable higher-priority pack can replace these scenes.
  fs.writeFileSync(path.join(game,'data9.pack'),Buffer.alloc(32));
  for(const slug of ['tenshi-no-tamago','signal-heart-plus']){
    await refresh(require('../../The Seed/qlie/'+slug+'/game.json'));
    assert.equal(hook.scriptSync,null);hook.emitSource('差し替えた場面','live','QLIE',2);
    assert.equal(hook.state.hookSource,'差し替えた場面');
  }
  fs.unlinkSync(path.join(game,'data9.pack'));
  const data=path.join(game,'GameData'),loose=path.join(data,'scenario');
  fs.mkdirSync(loose,{recursive:true});
  const body='これからどうしますか。',shared='相談する';
  const menu=second=>sjis(body+'\r\n^select,'+shared+','+second+'\r\n');
  fs.writeFileSync(path.join(data,'data0.pack'),qliePack({'s01.s':menu('すぐ帰る')},{version:'3.1'}));
  fs.writeFileSync(path.join(loose,'s01.s'),menu('待ってみる'));
  await refresh();
  hook.emitSource(body,'live','QLIE',3);
  assert.deepEqual(hook.scriptSync.choiceGroup([shared]).options.map(o=>o.text),[shared,'待ってみる']);
  assert.equal(hook.scriptSync.choiceGroup(['すぐ帰る']),null);
}).catch(e=>{console.error(e);process.exitCode=1;});
