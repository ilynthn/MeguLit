// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const fixture=require('./advhd-yozora.json'),F=require('../../validation/helpers/engine-fixtures-f4a.cjs');
const reader=require('../../services/original-engines/advhd.cjs');
const seed=require('../../The Seed/advhd/discord-under-the-moon/game.json');
function arc(samples=fixture){
  const index=[],chunks=[];let offset=0;
  for(const [name,{slices}] of Object.entries(samples)){
    const data=Buffer.alloc(Math.max(...slices.map(([at,v])=>at+Buffer.from(v,'base64').length)));
    for(const [at,v] of slices)Buffer.from(v,'base64').copy(data,at);
    index.push(F.u32(data.length),F.u32(offset),Buffer.from(name+'\0','utf16le'));
    chunks.push(/\.ws2$/i.test(name)?data.map(b=>(b<<2)|(b>>6)):data);offset+=data.length;
  }
  const directory=Buffer.concat(index);
  return Buffer.concat([F.u32(chunks.length),F.u32(directory.length),directory,...chunks]);
}
function checkDetails(game,text){
  const root=path.dirname(game),exe=path.join(game,'game.exe');
  const {legacy}=require('../../validation/helpers/message-window-fixtures.cjs');
  const read=(id='advhd')=>require('../../services/script-model.cjs').read(root,exe,id);
  const rows=()=>read().flatMap(s=>s.records),line=()=>rows().find(r=>r.text===text);
  const script=path.join(game,'Script.arc');
  const prior=reader.semanticSources(game,root);
  assert.equal(line()?.layout,undefined);
  legacy(game);
  const details=rows(),row=details.find(r=>r.text===text),name=details.find(r=>r.id===row.id+'/speaker');
  assert.deepEqual(row.window,{type:'adv',id:'Txt01',x:140,y:590,w:860,h:130});
  assert.deepEqual(row.layout,{client:[1280,720],x:140,y:590,w:860,h:130});
  assert.deepEqual(name.window,{type:'adv',id:'Name01',x:280,y:550,w:440,h:34});
  assert.equal(details.find(r=>r.kind==='choice').layout,undefined);
  assert.deepEqual(reader.semanticSources(game,root),prior);
  assert.deepEqual(reader.semanticSources(game,root,{fields:true}),[...prior,script]);
  legacy(game,200);
  fs.utimesSync(script,1,1);
  assert.equal(line().layout.x,200);
  legacy(game,800); // right edge beyond the canvas
  fs.utimesSync(script,2,2);
  assert.equal(line().window,undefined);
  legacy(game);
  fs.utimesSync(script,3,3);
}

function checkCommands(game){
  const b=(...values)=>Buffer.from(values),str=s=>Buffer.concat([F.sjis(s),b(0)]);
  const audio=(ch,file)=>Buffer.concat([b(0x28),str(ch),str(file),Buffer.alloc(22)]);
  const speech=(name,text)=>Buffer.concat([b(0x15),str(name),b(0,0x14),F.u32(1),str('char'),str(text),b(0)]);
  const option=(id,text,jump,dest)=>Buffer.concat([F.u16(id),str(text),b(0),F.u16(11),b(jump),dest]);
  const data=Buffer.concat([
    b(0x2e),audio('charSPRING','h1.ogg'),audio('charSNOW','y1.ogg'),speech('%LF？？？','「{雪:ゆき}だ」%K%P'),
    b(0x0f,3),option(1,'戻る',2,F.u32(0)),option(2,'{移動:いどう}%K',7,str('route_A')),option(3,'不明',6,F.u32(2)),
    audio('charMOB','m1.ogg'),speech('%LF　','「誰だ？」%K'),
    audio('se01','fake.ogg'),speech('','朝だ。%K'),b(0xff),Buffer.alloc(8)]);
  fs.writeFileSync(path.join(game,'Rio.arc'),arc({'multi.ws2':{slices:[[0,data.toString('base64')]]}}));
  const root=path.dirname(game),exe=path.join(game,'game.exe'),{read}=require('../../services/script-model.cjs');
  const scene=read(root,exe,'advhd')[0];
  assert.deepEqual(read(root,exe,'willadv')[0],scene);
  const [name,row]=scene.records,last=scene.records.at(-1);
  assert.equal(name.text,'？？？');
  assert.equal(row.text,'「雪だ」');
  assert.deepEqual(row.readings,[{start:1,end:2,reading:'ゆき'}]);
  assert.deepEqual(row.voiceTracks,[{voice:'h1.ogg',channel:'charSPRING'},{voice:'y1.ogg',channel:'charSNOW'}]);
  assert.equal(row.voice,undefined);assert.equal(row.voiceOwner,undefined);
  const blank=scene.records.at(-2);
  assert.deepEqual([blank.kind,blank.role,blank.speaker,blank.text,blank.voice],['unknown','body',undefined,'「誰だ？」','m1.ogg']);
  assert.deepEqual(blank.voiceTracks,[{voice:'m1.ogg',channel:'charMOB'}]);
  assert.equal(last.kind,'narration');assert.equal(last.voice,undefined);
  const caption=scene.choices[0].options[1];
  assert.equal(caption.text,'移動');
  assert.deepEqual(caption.ruby,[['移動','いどう']]);
  assert.deepEqual(caption.readings,[{start:0,end:2,reading:'いどう'}]);
  assert.deepEqual(caption.controls,[{at:2,type:'wait'}]);
  assert.deepEqual(scene.records.find(r=>r.kind==='choice'&&r.text==='移動').readings,caption.readings);
  assert.equal(scene.choices[0].after,row.index);
  assert.deepEqual(scene.choices[0].options.map(o=>[o.targetKind,o.target]),
    [['byte','0'],['label','route_A'],[undefined,undefined]]);
  const before=reader.semanticScenes(game,root)[0].records,live=before[1];
  assert.equal(live.text,'「{雪:ゆき}だ」');
  assert.ok(!before.some(r=>r.text===blank.text));
  assert.equal(live.voice,'y1.ogg');assert.equal(live.voiceTracks,undefined);
  assert.equal(live.window,undefined);
  // The saved-line index has only text. It cannot choose a track or
  // distinguish two takes of the same normalised words.
  const voice=require('../../services/game-voice.cjs');
  const clip=Buffer.concat([Buffer.from('OggS'),Buffer.alloc(16,1)]);
  const samples=bytes=>({slices:[[0,bytes.toString('base64')]]});
  const spoken=Buffer.concat([
    // A literal in the preceding sentence is not a second playback command.
    speech('','文字列 (char は本文だ。%K'),
    audio('charY','y1.OGG'),speech('%LF雪','「そうだね！一緒に行こう」%K'),
    audio('charA','a1.ogg'),speech('%LF葵','「そうだね」%K'),
    audio('charY','y2.ogg'),speech('%LF雪','「そうだね！」%K'),
    speech('','朝だ。%K'),b(0xff),Buffer.alloc(8)]);
  // A jump can reach the name plate without executing the preceding cue.
  const take=audio('charA','a1.ogg');
  const back=Buffer.concat([take,speech('%LF葵','「駅へ行こう」'),b(0x06),F.u32(take.length),b(0xff),Buffer.alloc(8)]);
  const ruby=Buffer.concat([
    audio('charY','y2.ogg'),speech('%LF雪','「{雪:ゆき}が降る」'),
    audio('charA','a1.ogg'),speech('%LF葵','「{霧:きり}だ」'),
    audio('charY','y1.ogg'),speech('%LF雪','「霧だ」'),b(0xff),Buffer.alloc(8)]);
  const partial=Buffer.concat([take,speech('%LF葵','「まだ途中だ」')]);
  fs.writeFileSync(path.join(game,'Rio.arc'),arc({'multi.ws2':samples(data),'scene.ws2':samples(spoken),
    'back.ws2':samples(back),'ruby.ws2':samples(ruby),'partial.ws2':samples(partial)}));
  fs.writeFileSync(path.join(game,'Voice.arc'),arc({'y1.ogg':samples(clip),'a1.ogg':samples(clip),'y2.ogg':samples(clip)}));
  const recorded=require('../../validation/helpers/recordings.cjs').ogg({fill:2});
  for(const s of ['そうだね！一緒に行こう','そうだね'])assert.ok(voice.remember(root,s,recorded));
  // Older readers return only the last clip. It cannot certify one track.
  const bridge=require('../../services/original-engines/rust-reader.cjs'),framed=bridge.framed;
  const legacy=reader.semanticScenes(game,root);
  try {
    bridge.framed=()=>legacy;
    assert.equal(voice.scan(root,game).found,0);
    assert.deepEqual(voice.find(root,'そうだね！一緒に行こう')?.data,recorded);
  } finally {bridge.framed=framed;}
  const scan=voice.scan(root,game);
  assert.deepEqual(['駅へ行こう','雪が降る','霧だ','まだ途中だ'].map(s=>!!voice.find(root,s)),[false,true,false,false]);
  assert.deepEqual([scan.engine,scan.found],['advhd',2]);
  assert.deepEqual(voice.find(root,'「そうだね！一緒に行こう」')?.data,clip);
  assert.deepEqual(voice.find(root,'そうだね')?.data,recorded);
  for(const s of ['朝だ。',live.text])assert.equal(voice.find(root,s),null);
  const saved=voice.gameFor(root,exe);
  assert.equal(voice.stale({...saved,rev:0}),true);
  assert.equal(voice.stale(saved),false);
  fs.writeFileSync(path.join(game,'Rio.arc'),arc({'multi.ws2':samples(data)}));
  const archive=path.join(game,'Old.arc');
  fs.writeFileSync(archive,F.willArc({WSC:{older:F.wsc('葵','「またね」','日が暮れた。')}}));
  assert.equal(read(root,exe,'advhd'),null);
  const mixed=read(root,exe,'willadv');
  assert.deepEqual(mixed.find(s=>s.name==='multi.ws2'),scene);
  const older=mixed.find(s=>s.name==='older.wsc');
  assert.ok(older);assert.ok(older.records.every(r=>!r.window&&!r.layout));
  fs.unlinkSync(archive);
}
require('./semantic-replay.cjs')('advhd',async({game,hook,refresh})=>{
  const file=path.join(game,'Rio.arc');
  fs.writeFileSync(file,arc());await refresh(seed);
  const text='『暁斗！　外見て、外！』';
  checkDetails(game,text);
  hook.emitSource(text,'live','AdvHD',1);
  assert.equal(hook.scriptSync.observe(text).window,undefined);
  assert.equal(hook.state.hookScriptFields?.voice,'C_HIKA_0001.OGG');
  assert.equal(hook.state.hookScriptFields.read,'unknown');
  assert.deepEqual([hook.state.hookSource,hook.state.hookSpeaker,hook.state.hookScriptId],[text,'ひかり','yozora_com_000.ws2#966']);
  assert.equal(hook.scriptSync.observe(text).voice,'C_HIKA_0001.OGG');
  assert.equal(hook.scriptSync.observe('暁斗').kind,'speaker-name');
  assert.equal(hook.scriptSync.observe('けど、その向こうに星が瞬くのを見て、一気に目が冴えた。').kind,'narration');
  assert.deepEqual(hook.scriptSync.choiceGroup(['ひかり','沙夜']).options.map(o=>[o.text,o.target]),[['ひかり','YOZORA_COM_A_101A_A'],['沙夜','YOZORA_COM_A_101A_B']]);
  checkCommands(game);
  // The older WSC edition still goes through the existing archive and hook path.
  fs.writeFileSync(file,F.willArc({WSC:{s01:F.wsc('ひなた','「おはよう」','風が吹いた。')}}));
  await refresh(seed);assert.equal(hook.scriptSync,null);
  const original=reader.engine.scenes(game)[0];
  const rows=reader.engine.parse(original.read()).lines;
  assert.ok(rows.includes('「おはよう」'));hook.emitSource(rows[1],'live','AdvHD',2);assert.equal(hook.state.hookSource,rows[1]);
}).catch(e=>{console.error(e);process.exitCode=1;});
