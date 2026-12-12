// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
function verifyCommands(root) {
  const {mjoCode}=require('../../validation/helpers/engine-fixtures.cjs');
  const reader=require('../../services/original-engines/majiro.cjs');
  const dir=path.join(root,'majiro-commands');
  fs.mkdirSync(dir);
  const emit=(name,code)=>{
    const header=Buffer.alloc(32);header.write('MajiroObjV1.000');header.writeUInt32LE(code.length,28);
    fs.writeFileSync(path.join(dir,name+'.mjo'),Buffer.concat([header,code]));
  };
  // CTRL pushes width, height, line skip, proportional mode and font name.
  const font=n=>[['ldc',22],['ldc',n],['ldc',-1],['ldc',-1],['ldstr','font'],['ctrl','f']];
  const syscall=mjoCode([['syscallp',0x924ee3eb,3]]);
  syscall.writeUInt16LE(0x834); // $rgb(r,g,b) leaves its return value on the stack.
  emit('print',Buffer.concat([
    mjoCode([['syscallp',0xd4066e31,0],['ctrl','v1VOICE_001'],['ldc',-3],['ldc',45],['ctrl','l'],
      ...font(26),['text','？？？　「先'],['ldc',50],['ldc',80],['ctrl','o'],...font(38),
      ['ldc',16],['ldc',34],['ldc',250]]),
    syscall,
    mjoCode([['ldc',0],['ctrl','c'],['text','赤'],['ctrl','r'],['ldc',250],['ctrl','t'],
      ['text','後'],['ctrl','N'],['ldc',-9],['ctrl','d'],['text','」'],['proc'],['ctrl','p'],['line',7],['ctrl','w'],
      ['syscallp',0x4133d7a9,0],...font(29),['ctrl','v_bad'],['text','次です'],['proc'],['ctrl','w'],
      ['br',0],['text','雨の夜に「傘」と書く'],['proc'],['ctrl','p'],['ret']])
  ]));
  const jump=(opcode,distance)=>{
    const b=mjoCode([['br',distance]]);b.writeUInt16LE(opcode);return b;
  };
  const run=label=>mjoCode([['ldstr',label],['syscallp',0x718ef651,1]]);
  const arm=(number,target)=>Buffer.concat([mjoCode([['ldc',number]]),jump(0x831,target.length),target]);
  const menu=mjoCode([['ldstr','帰る'],['ldstr','進む'],['callp',0x0a7a489c,2]]);
  menu.writeUInt16LE(0x80f,menu.length-12);
  const skipped=arm(1,run('decoy')), second=arm(2,run('home')), first=arm(1,run('road'));
  const end=mjoCode([['ret']]);
  emit('menu',Buffer.concat([menu,jump(0x830,skipped.length),skipped,second,first,end]));
  const local=arm(1,jump(0x82c,2));
  const byteTarget=menu.length+6+local.length+end.length;
  emit('local',Buffer.concat([menu,jump(0x830,0),local,end,mjoCode([['text','着いた'],['proc'],['ret']])]));
  const toggles=mjoCode([['syscallp',0xd4066e31,0],...font(36)]);
  emit('join',Buffer.concat([mjoCode([['ldc',1]]),jump(0x82d,toggles.length),toggles,
    mjoCode([['text','境界'],['proc'],['ctrl','w'],['ret']])]));
  emit('switch',Buffer.concat([mjoCode([['ldc',0],['switch',[toggles.length]]]),toggles,
    mjoCode([['text','分岐'],['proc'],['ctrl','w'],['ret']])]));
  emit('voice',mjoCode([['ldc',7],['ldc',11],['ctrl','l'],['ldstr','V001'],
    ['callp',0x812afdf0,1],['text','声です'],['proc'],['ctrl','p']]));
  emit('raw',mjoCode([['ldc',0x424242],['ldc',0],['ctrl','c'],...font(21),['text','一'],
    ['ldc',0x1166ee],['ldc',0],['ctrl','c'],...font(-1),['text','二'],['proc'],['ctrl','w'],
    ['ldstr','sound.ogg'],['syscallp',0x12345678,1],['text','三'],['proc'],['ret']]));
  emit('bad',Buffer.concat([menu,jump(0x830,1),skipped,end]));
  const scenes=reader.semanticScenes(dir,root),scene=name=>scenes.find(s=>s.name===name+'.mjo');
  const rows=scene('print').records.filter(r=>r.kind!=='speaker-name');
  assert.deepEqual(rows.map(r=>r.text),['「先赤後\n-9」','次です','雨の夜に「傘」と書く']);
  const [a,b,c]=rows;
  assert.deepEqual([a.speaker,a.kind,a.voice,a.backlog],['？？？','dialogue','VOICE_001',false]);
  assert.deepEqual(a.aliases,['？？？　'+a.text]);
  assert.deepEqual(a.colors,[{start:2,end:3,color:'#1022fa'}]);
  assert.deepEqual(a.effects,[{type:'size',start:0,end:2,value:'26'},{type:'size',start:2,end:3,value:'38'},
    {type:'size',start:3,end:8,value:'26'}]);
  assert.deepEqual(a.controls,[{at:0,type:'cursor',x:-3,y:45},{at:2,type:'offset',x:50,y:80},
    {at:3,type:'offset-reset'},{at:3,type:'pause',value:'250ms'},{at:5,type:'indent'},
    {at:8,type:'wait'},{at:8,type:'clear'}]);
  assert.deepEqual([a.window,a.layout,a.size],[undefined,undefined,undefined]);
  assert.deepEqual([b.backlog,b.voice,b.size,b.colors],[true,undefined,29,undefined]);
  assert.deepEqual([c.backlog,c.read,c.speaker,c.size],[undefined,undefined,undefined,undefined]);
  assert.deepEqual(scene('menu').choices[0].options.map(o=>[o.text,o.target,o.targetKind]),
    [['進む','road','label'],['帰る','home','label']]);
  const target=scene('local').choices[0].options[0];
  assert.deepEqual([target.targetKind,target.target],['byte',String(byteTarget)]);
  assert.deepEqual([scene('join').records[0].backlog,scene('join').records[0].size],[undefined,undefined]);
  assert.deepEqual([scene('switch').records[0].backlog,scene('switch').records[0].size],[undefined,undefined]);
  const voice=scene('voice').records[0];
  assert.equal(voice.voice,'V001');
  assert.deepEqual(voice.controls,[{at:0,type:'cursor',x:7,y:11},{at:3,type:'wait'}]);
  const [styled,plain]=scene('raw').records;
  assert.deepEqual(styled.colors,[{start:0,end:1,color:'#424242'}]);
  assert.equal(styled.size,21);
  assert.deepEqual([plain.size,plain.colors,plain.voice],[undefined,undefined,undefined]);
  assert.ok(scene('bad').choices[0].options.every(o=>!o.target&&!o.targetKind));
}

require('./semantic-replay.cjs')('majiro',async({game,hook,refresh})=>{
  const fixture=require('./majiro-orange.json');
  // Contiguous code excerpts from the trial. The tiny MJO envelopes only carry those bytes.
  for(const scene of fixture){
    const code=Buffer.concat(scene.ranges.map(([,bytes])=>Buffer.from(bytes,'base64')));
    const header=Buffer.alloc(32);header.write('MajiroObjV1.000');header.writeUInt32LE(code.length,28);
    fs.writeFileSync(path.join(game,scene.name),Buffer.concat([header,code]));
  }
  await refresh();
  const text='「今日も、バタバタしてたな……」';
  hook.emitSource(text,'live','Majiro',1);
  assert.equal(hook.state.hookScriptFields?.speaker,'浩紀');
  assert.equal(hook.state.hookScriptFields.read,'unknown');
  assert.deepEqual([hook.state.hookSource,hook.state.hookSpeaker,hook.state.hookSourceKind],[text,'浩紀','dialogue']);
  assert.equal(hook.scriptSync.observe('浩紀').kind,'speaker-name');
  assert.equal(hook.scriptSync.observe('家に戻ってきて、俺は少し疲れがどっときていた。').kind,'narration');
  const voiced=hook.scriptSync.observe('「ぶー……\nそこまで言わなくてもいいじゃない……」');
  assert.deepEqual([voiced.speaker,voiced.voice],['真澄','VMA0228']);
  assert.deepEqual(voiced.controls,[{at:voiced.text.length,type:'wait'},{at:voiced.text.length,type:'clear'}]);
  const group=hook.scriptSync.choiceGroup(['自分で介抱する']);
  assert.deepEqual(group.options.map(o=>[o.text,o.target]),[['自分で介抱する','op_006a'],['師匠達に任せる','op_006b']]);
  const line=hook.scriptSync.observe('俺――更級　浩紀は、教職を目指して大学生活を送っているハズです。');
  assert.deepEqual(line.readings.map(s=>[line.text.slice(s.start,s.end),s.reading]),[['更級','さらしな'],['浩紀','ひろき']]);
  assert.equal(hook.semanticTranslation('VMA0228'),false);
  verifyCommands(path.dirname(game));
  for(const scene of fixture)fs.writeFileSync(path.join(game,scene.name),Buffer.from('unsupported'));
  for(const slug of ['orange-memories','primary-step']){
    await refresh(require('../../The Seed/majiro/'+slug+'/game.json'));
    assert.equal(hook.scriptSync,null);hook.emitSource('差し替えた場面','live','Majiro',2);
    assert.equal(hook.state.hookSource,'差し替えた場面');
  }
}).catch(e=>{console.error(e);process.exitCode=1;});
