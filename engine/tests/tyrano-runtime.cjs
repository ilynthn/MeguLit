// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {bind}=require('../../services/script-model.cjs');
const {profileFor}=require('../../core/profiles/index.cjs');
function offlineFields(root){
  const game=path.join(root,'detail');
  const sampleConfig=';scWidth=960\n;scHeight=540\n;defaultFontSize=24\n;defaultChColor=0x334455\n;maxBackLogNum=30\n';
  const example=[
    '[title name="冬の散歩道"]',
    '[position layer=message1 page=fore left=18 top=312 width=910 height=186 vertical=false]',
    '[current layer=message1]',
    '[ptext name=nameplate layer=message1 x=4 y=2][chara_config ptext=nameplate]',
    '[chara_new name=student storage=s.png jname="？？？" color=0xabcdef]',
    '[voconfig name=student sebuf=2 vostorage=v{number}.ogg][vostart]',
    '[deffont size=26 color=0xff8855 shadow=0x060606]',
    '[nolog]',
    '#student',
    '星空に[wait time=320][r][mark color=0x6699dd font_color=0xaa1155 size=60]光[endmark]る。[l][er]',
    '[pushlog text="書かれない記録"]',
    '[endnolog]',
    '[voconfig name=student number=17]',
    '#？？？',
    'また[font size=32 edge=0x224466 bold=true italic=true effect=shake]会えた[resetfont]ね。[p][cm]',
    '#student',
    '[stopse buf=2]声が止まる。[l]',
    '[voconfig name=student number=&f.sequence][voconfig name=student vostorage=new{number}.ogg]',
    '#student',
    '番号は不明。[er]',
    '[pushlog text="昨日の記録"]',
    '[ptext layer=2 x=70 y=31 width=800 align=center color=0x77aa88 size=22 text="場面の文字"]',
    '[mtext x=20 y=50 text="動く文字" align=right]',
    '[ptext layer=2 x=70 y=31 text="&f.message"]',
    '[dialog type=alert text="設定を<br>開きます"]',
    '[chara_new name=player storage=p.png jname="&f.player_name"]',
    '#player',
    '[playse buf=4 storage=footstep.wav]近づいた。[l]',
    '[playse buf=2 storage=line.ogg]聞こえた。[l]',
    '[playse buf=2 storage=cancel.ogg][stopse buf=2]消えた。[l]',
    '#',
    '[position layer=message1 page=back left=10 top=20 width=450 height=300 vertical=true]',
    '[current layer=message1 page=back]縦の窓。[ct]',
    '[position layer=message0 top=18 left=&f.x width=470 height=100 vertical=false]次の窓。[er]',
    '[fuki_start layer=message0]吹き出しだ。[er][fuki_stop]',
    '[link target=*left][ruby text=ひだり]左へ[endlink]',
    '[glink text=右へ target="&f.destination" cond="f.right"][s]',
    '*left',
    '左に進む。[l]',
    '*another',
    '[er]',
    'その先。[wait time=&f.pause][l]',
    '[current layer=message0][position layer=message0 left=8 top=8 width=700 height=300 margin=4]',
    '[layopt layer=message left=25]移動した窓。[l]',
    '[fuki_start layer=&f.layer]動的な吹き出し。[l]',
    '[if exp="f.branch"][current layer=message1][endif]',
    '不確かな窓。[p]',
  ].join('\n');
  const {read}=require('../../services/script-model.cjs');
  const {isBody,scriptFields}=require('../../core/script-line-sync.cjs');
  const source=path.join(game,'data/scenario'),config=path.join(game,'data/system/Config.tjs');
  fs.mkdirSync(source,{recursive:true});
  fs.mkdirSync(path.dirname(config),{recursive:true});
  fs.mkdirSync(path.join(game,'tyrano/libs'),{recursive:true});
  fs.writeFileSync(config,sampleConfig);
  fs.writeFileSync(path.join(source,'sample.ks'),example);
  const exe=path.join(game,'game.exe');
  const scenes=read(root,exe,'tyrano');
  const rows=scenes.flatMap(s=>s.records);
  const by=text=>rows.find(r=>r.text===text);
  const first=by('星空に\n光る。');
  // The outer rectangle is known. Without the insets it is unsafe to draw.
  assert.deepEqual(first.window,{id:'message1',page:'fore',vertical:false,x:18,y:312,w:910,h:186});
  assert.equal(first.layout,undefined);
  const view=scriptFields(first);
  assert.equal(view.speakerColor,'#abcdef');
  assert.equal(by('？？？').color,'#abcdef');
  assert.equal(first.colors.some(run=>run.color===view.speakerColor),false);
  assert.deepEqual([view.speaker,view.hiddenName,view.speakerId,view.voice,view.voiceOwner,view.size,view.backlog],
    ['？？？',true,'student','v0.ogg','student',24,false]);
  assert.deepEqual(view.controls,[{at:3,type:'pause',value:'320ms'},{at:3,type:'break'},{at:7,type:'wait'},{at:7,type:'clear'}]);
  assert.deepEqual(first.colors,[{start:0,end:4,color:'#334455'},{start:4,end:5,color:'#aa1155'},{start:5,end:7,color:'#334455'}]);
  assert.deepEqual(first.effects.map(e=>[first.text.slice(e.start,e.end),e.type,e.value]),
    [['光','highlight','#6699dd'],['光','highlight-size','60%']]);
  const next=by('また会えたね。');
  assert.deepEqual([next.speakerId,next.voice,next.backlog,next.size],['student','v17.ogg',true,undefined]);
  assert.deepEqual(next.colors,[{start:0,end:7,color:'#ff8855'}]);
  assert.deepEqual(next.effects.filter(e=>e.start===2&&e.end===5).map(e=>[e.type,e.value]),
    [['size','32'],['bold','true'],['italic','true'],['outline','#224466'],['animation','shake']]);
  assert.ok(next.effects.some(e=>e.start===5&&e.type==='shadow'&&e.value==='#060606'));
  assert.deepEqual(next.controls.map(c=>c.type),['wait','page','clear']);
  for(const text of ['声が止まる。','番号は不明。']){
    assert.equal(by(text).voice,undefined);
    assert.equal(by(text).voiceOwner,undefined);
  }
  assert.equal(by('書かれない記録'),undefined);
  assert.equal(by('昨日の記録').role,'history');
  assert.equal(by('冬の散歩道').kind,'title');
  assert.equal(by('設定を\n開きます').kind,'system');
  const draw=by('場面の文字');
  assert.deepEqual([draw.role,draw.align,draw.size,draw.window],['draw','center',22,{id:'2',page:'fore',x:70,y:31,w:800}]);
  assert.equal(by('動く文字').align,'right');
  assert.equal(by('&f.message'),undefined);
  assert.ok([draw,by('昨日の記録'),by('設定を\n開きます'),by('冬の散歩道')].every(r=>!isBody(r)));
  const dynamic=scriptFields(by('近づいた。'));
  assert.equal(dynamic.speakerColor,'unknown');
  assert.deepEqual([dynamic.speaker,dynamic.speakerRef,dynamic.speakerId,dynamic.voice,dynamic.align],
    ['unknown','f.player_name','player','unknown','unknown']);
  assert.equal(by('聞こえた。').voice,'line.ogg');
  assert.equal(by('聞こえた。').voiceOwner,undefined);
  assert.equal(by('消えた。').voice,undefined);
  assert.deepEqual(by('縦の窓。').window,{id:'message1',page:'back',vertical:true,x:10,y:20,w:450,h:300});
  assert.equal(by('縦の窓。').layout,undefined);
  assert.deepEqual(by('次の窓。').window,{id:'message0',page:'fore',vertical:false,y:18,w:470,h:100});
  assert.deepEqual(by('吹き出しだ。').window,{id:'message0',page:'fore',vertical:false,type:'bubble'});
  assert.equal(by('移動した窓。').window.x,undefined);
  assert.equal(by('移動した窓。').layout,undefined);
  assert.equal(by('動的な吹き出し。').window,undefined);
  assert.equal(by('不確かな窓。').window,undefined);
  assert.deepEqual(by('左へ').readings,[{start:0,end:1,reading:'ひだり'}]);
  assert.equal(by('左へ').target,'*left');
  assert.equal(by('左へ').targetKind,'label');
  assert.equal(by('右へ').conditional,true);
  assert.equal(by('右へ').target,undefined);
  for(const text of ['左に進む。','その先。'])assert.deepEqual(by(text).controls.map(c=>c.type),['wait']);
  const live=require('../../services/original-engines/tyrano.cjs').semanticScenes(game,root);
  const before=live[0].records.find(r=>r.text===first.text);
  assert.equal(before.speakerColor,undefined);
  assert.equal(before.window,undefined);
  assert.deepEqual(before.controls,[{at:7,type:'wait'}]);
  assert.equal(live[0].records.some(r=>r.role==='history'||r.kind==='title'),false);
  assert.deepEqual(read(root,exe,'tyrano'),scenes);
  fs.writeFileSync(config,sampleConfig+';maxBackLogNum=0\n');
  const muted=read(root,exe,'tyrano')[0].records;
  assert.equal(muted.some(r=>r.role==='history'),false);
  assert.equal(muted.find(r=>r.text===next.text).backlog,false);
}

require('./semantic-replay.cjs')('tyrano',async({game,hook,refresh})=>{
  offlineFields(path.dirname(game));
  const root=path.join(game,'data/scenario');
  fs.mkdirSync(root,{recursive:true});fs.mkdirSync(path.join(game,'tyrano/libs'),{recursive:true});
  for(const [name,{rows}] of Object.entries(require('./tyrano-iroha.json'))){
    const lines=[];for(const [n,text] of rows)lines[n-1]=text;
    fs.writeFileSync(path.join(root,name),lines.join('\n'));
  }
  const seed=require('../../The Seed/tyrano/irohanihoheto/game.json');
  await refresh(seed);
  const prose='「……中原さんが気になるけれど」';
  hook.emitSource(prose,'live','TyranoScript',1);
  assert.equal(hook.state.hookScriptFields?.speaker,'泉');
  assert.equal(hook.state.hookScriptFields.read,'unknown');
  assert.deepEqual([hook.state.hookSource,hook.state.hookSourceKind,hook.state.hookSpeaker],[prose,'dialogue','泉']);
  assert.match(hook.state.hookScriptId,/^naka_main\.ks#53:/);
  assert.equal(hook.scriptSync.observe('倉田').kind,'speaker-name');
  assert.equal(hook.scriptSync.observe('「泉君、候補者探しに進展はあったかな？」').voice,'ten/ten_n_1.ogg');
  assert.equal(hook.scriptSync.observe('ぱっと頭に思い浮かんだ人物はまさかの中原さん……。').kind,'narration');
  const colored=hook.scriptSync.observe('「ふぅ……」');
  assert.equal(colored.speaker,'芥川');
  assert.deepEqual(colored.colors,[{start:0,end:colored.text.length,color:'#6a82e6'}]);
  const ruby=hook.scriptSync.observe('「見事に餌に食いついた。\n中に入れば容易いものだ」');
  assert.deepEqual(ruby.readings.map(s=>[ruby.text.slice(s.start,s.end),s.reading]),[['容易','たやす']]);
  assert.deepEqual(hook.scriptSync.choiceGroup(['断る']).options.map(o=>[o.text,o.target]),[['断る','kotowaru'],['悩む','nayamu']]);
  assert.equal(hook.scriptSync.observe('本編開始').kind,'comment');
  const unknown='「改名したあとの新しい台詞です！」';
  hook.deliverSource(unknown,'live','TyranoScript',2,{type:'hookSource',sourceName:'TyranoScript'});
  assert.deepEqual([hook.state.hookSource,hook.state.hookSourceKind],[unknown,'unknown']);
  // A format case for V5 lang_set dictionaries, independent of the Japanese-only release.
  const langDir=path.join(game,'data/others/lang');fs.mkdirSync(langDir,{recursive:true});
  fs.writeFileSync(path.join(langDir,'ch.json'),JSON.stringify({scenes:{'naka_main.ks':{scenario:{[prose]:'剧本译文'}}}}));
  await refresh(seed);assert.equal(hook.scriptSync.observe(prose).langs['zh-Hans'],'剧本译文');
  const engineRoot=path.dirname(game),exe=path.join(game,'game.exe');
  const selected=profileFor({engine:'tyrano',exe,exeSha256:seed.builds[0],prints:seed.prints});
  // Compose two original window macros and two body lines from the release
  // into one transition. The canvas and default typography are fixture inputs.
  const config=path.join(game,'data/system/Config.tjs');
  fs.mkdirSync(path.dirname(config),{recursive:true});
  fs.writeFileSync(config,';scWidth=1280\n;scHeight=720\n;defaultFontSize=28\n;defaultLineSpacing=8\n');
  const probe=['「でも、出てくれれば絶対に盛り上がると思うんだよね……」','「声、掛けられたらいいな……」','動的な位置です。'];
  fs.writeFileSync(path.join(root,'window.ks'),['@会話on',probe[0],'@会話2on',probe[1],
    '[position layer=message1 left="&f.x"]',probe[2]].join('\n'));
  await refresh(seed);
  const offline=require('../../services/script-model.cjs').read(engineRoot,exe,'tyrano');
  const detail=offline.find(s=>s.name==='naka_main.ks').records.find(r=>r.text===prose);
  assert.deepEqual([detail.speaker,detail.speakerId,detail.size],['泉','syuzinkou',28]);
  assert.deepEqual(detail.controls.map(c=>c.type),['wait','page','clear']);
  assert.deepEqual(offline.find(s=>s.name==='window.ks').records.map(r=>r.window),[
    {id:'message0',page:'fore',x:0,y:460,w:1280,h:248},
    {id:'message1',page:'fore',x:10,y:10,w:1260,h:650},
    {id:'message1',page:'fore',y:10,w:1260,h:650}]);
  hook.setProfile(selected);
  assert.equal(hook.scriptSync.observe(prose).layout?.y,528,'original scene after its opening window macro');
  const events=probe.map((s,i)=>{
    hook.emitSource(s,'live','TyranoScript',20+i);
    return {hookSource:s,hookSourceLayout:hook.state.hookSourceLayout,hookSequence:20+i,hookActive:true,hookSourceOrigin:'live'};
  });
  assert.deepEqual(events.map(e=>e.hookSourceLayout),[
    {client:[1280,720],x:120,y:528,w:1090,h:120,size:28,step:36},
    {client:[1280,720],x:70,y:30,w:1150,h:620,size:28,step:36},null]);
  if(require('../../services/cardinal/cdp.cjs').findBrowser()){
    const [normal,upper]=await require('../../validation/helpers/script-layout-reader.cjs')(events);
    assert.deepEqual([normal.x,normal.y,normal.w,upper.x,upper.y,upper.w],[120,528,1090,70,30,1150]);
  }
  fs.rmdirSync(path.join(game,'tyrano/libs'));
  await bind(hook,engineRoot,exe,selected,false);
  assert.equal(hook.scriptSync,null);
  const marker=path.join(game,'tyrano/tyrano.base.js');
  fs.writeFileSync(marker,'');
  await bind(hook,engineRoot,exe,selected,false);
  assert.equal(hook.scriptSync.observe(prose).kind,'dialogue');
  fs.unlinkSync(marker);
  await bind(hook,engineRoot,exe,selected,false);
  assert.equal(hook.scriptSync,null);
  fs.renameSync(root,path.join(game,'unavailable'));
  await refresh(seed);assert.equal(hook.scriptSync,null);
  hook.emitSource(prose,'live','TyranoScript',3);assert.equal(hook.state.hookSource,prose);
}).catch(e=>{console.error(e);process.exitCode=1;});
