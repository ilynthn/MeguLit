// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const scripts=require('../services/script-model.cjs');
const {profileFor}=require('../core/profiles/index.cjs');
const {scriptFields,ScriptLineSync,isBody}=require('../core/script-line-sync.cjs');
const {ENGINES,parseIet}=require('../services/original-engines/scenes.cjs');
const reader=require('../services/original-engines/artemis.cjs');
const windowFixture=require('./helpers/artemis-window-fixture.cjs');
function game(t,lines,system={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'iet-fields-'));
 t.after(()=>fs.rmSync(root,{force:true,recursive:true}));
 const dir=path.join(root,'data'),exe=path.join(dir,'game.exe');
 fs.mkdirSync(path.join(dir,'scenario'),{recursive:true});
 fs.mkdirSync(path.join(dir,'system'));
 fs.writeFileSync(path.join(dir,'main.iet'),'*start');
 const source=lines.join('\n');
 fs.writeFileSync(path.join(dir,'scenario','100.iet'),source);
 for(const [name,value] of Object.entries(system))fs.writeFileSync(path.join(dir,name),value);
 return {root,dir,exe,source,model:()=>scripts.read(root,exe,'artemis')?.[0]};
}

test('IET batches retain script order, voice tracks, window placement, conditional choices and label space',async t=>{
 const {root,dir,exe,source,model}=game(t,[
  '*intro','[save_name name="第一章" icon="slot"]',
  '[chara_app_pf place="RIGHT" chrdef="CH"]',
  '[voice_play no="000124" count="0"]',
  '[speaker_change_pf name="？？？" chrdef="CH"]',
  '[maintxt_print2 text="まだ"]','[maintxt_print text="起きている？"]','[batch_pf]',
  '[maintxt_print2 text="風が吹いた。"]','[batch_pf]',
  '[menutxt_set id="0" text="外に出る" file="100" sure="sure1"]',
  '[if estimate="$go==1"][menutxt_set id="1" text="ここで待つ" file="100" sure="sure2"]','[/if]','[batch]',
  '*sure1','[voice_play no="21"]','[voice_play no="32"]','[speaker_change name="二人"]',
  '[maintxt_print2 text="行こう。"]','[batch]','*sure2','[txtwaitset count="60"]',
  '[maintxt_print2 text="夜が明けた。"]','[batch_pf]',
 ],{'system.ini':windowFixture.ini,'system/adv_macro_pf.iet':windowFixture.macros,'system/adv_talk_msg.lua':windowFixture.talkLua});
 const original=()=>ENGINES.artemis.scenes(dir)[0].parse();
 const before=original(), scene=model();
 assert.deepEqual(scene?.records.filter(isBody).map(r=>r.text),['まだ\n起きている？','風が吹いた。','行こう。','夜が明けた。']);
 const rows=scene.records.filter(isBody), first=scriptFields(rows[0]);
 assert.deepEqual([first.kind,first.speaker,first.speakerId,first.hiddenName,first.voice,first.voiceOwner],
  ['dialogue','？？？','CH',true,'000124','unknown']);
 assert.deepEqual(first.controls,[{type:'break',at:2}]);
 assert.deepEqual(first.layout,{client:[1280,720],x:115,y:541,w:815,h:179});
 assert.deepEqual([first.window.type,first.window.x,first.window.y],['adv',115,541]);
 assert.equal(rows[1].kind,'narration');
 assert.equal(rows[1].voice,undefined);
 assert.equal(rows[1].layout,undefined);
 assert.equal(scene.choices[0].after,rows[1].index);
 assert.deepEqual(scene.choices[0].options.map(o=>[o.text,o.target,o.targetKind,o.conditional]),
  [['外に出る','100#sure1','label',undefined],['ここで待つ','100#sure2','label',true]]);
 assert.equal(scene.choices[0].options[1].condition.expression,'$go==1');
 for(const o of scene.choices[0].options)assert.ok(scene.records.some(r=>r.label===o.target));
 assert.deepEqual(rows[2].voiceTracks.map(c=>c.voice),['21','32']);
 assert.equal(scriptFields(rows[2]).voice,'unknown');
 assert.equal(scriptFields(rows[3]).voice,'unknown');
 assert.equal(scene.records.find(r=>r.command==='save_name').kind,'title');
 assert.equal(scene.records.find(r=>r.command==='txtwaitset').controls[0].value,'60');
 assert.equal(new Set(scene.records.map(r=>r.id)).size,scene.records.length);
 assert.equal(JSON.stringify(scene),JSON.stringify(model()));
 assert.deepEqual(original(),before);
 assert.equal(parseIet(source).roles,'bbcbb'); // default reads only the first command of a line
 assert.deepEqual(reader.semanticScenes(dir,root,{live:true}),[]);
 const hooks={setScriptModel(s){this.model=s;}};
 await scripts.bind(hooks,root,exe,profileFor({engine:'Artemis'}));
 assert.equal(hooks.model,null);
 assert.deepEqual(model().records.filter(isBody).map(r=>r.id),rows.map(r=>r.id));
});

const macros=[
 '*default_txt_print1','[flag_number name="useDefault" i="slot"]','[if estimate="$slot==1"]',
 '[if estimate="$no1!=0"]','[voice_play no="$no1"]','[/if]','[maintxt_print2 text="$text1"]','[else]',
 '[if estimate="$no2!=0"]','[voice_play no="$no2"]','[/if]','[maintxt_print2 text="$text4"]','[/if]','[return]',
 '*novel_st1','[novel_st]','[return]','*novel_ed2','[novel_end]','[return]',
].join('\n');
const definitions=[
 '*novel_st','[txtwin_type type="WINTYPE_NOVEL"]','[set_restrict bit="ADV_RESTRICT_MEMORY_BACKLOG" num="1"]','[return]',
 '*novel_next_page','[rp]','[var name="S_Mode.txtwin.novel_text" data=""]','[return]',
 '*novel_end','[txtwin_type type="WINTYPE_NORMAL"]','[set_restrict bit="ADV_RESTRICT_MEMORY_BACKLOG" num="0"]','[return]',
].join('\n');

test('IET interprets verified macro arms without running a condition or guessing which voice played',t=>{
 const source=['[speaker_change_pf name="#Name[1]" chrdef="USER"]',
  '[default_txt_print1 no1="010007" text1="夏さん、待って。" no2="010008" text4="#Name[1]さん、待って。"]',
  '[batch_pf]','[novel_st1]','[maintxt_print2 text="海の記憶。"]','[batch_pf]','[novel_next_page]',
  '[maintxt_print2 text="その向こう。"]','[batch_pf]','[novel_ed2]','[maintxt_print2 text="次の日。"]','[batch_pf]'];
 const {model,dir,root}=game(t,source,{'system/adv_macro_pf.iet':macros,'system/DF_macro.iet':definitions});
 const scene=model(),rows=scene?.records.filter(isBody);
 assert.deepEqual(rows?.map(r=>r.text),['夏さん、待って。','さん、待って。','海の記憶。','その向こう。','次の日。']);
 assert.deepEqual(rows.slice(0,2).map(r=>[r.speakerId,r.speaker,r.speakerRef,r.voice,r.condition.arm]),[
  ['USER',undefined,'Name[1]','010007','then'],['USER',undefined,'Name[1]','010008','else']]);
 assert.equal(rows[0].condition.at,rows[1].condition.at);
 const sync=new ScriptLineSync([scene]);
 const ambiguous=scriptFields(sync.observe('夏さん、待って。'),undefined,sync);
 assert.equal(ambiguous.voice,'unknown');
 const custom=scriptFields(sync.observe('海さん、待って。'),undefined,sync);
 assert.deepEqual([custom.speaker,custom.voice],['海','010008']);
 assert.deepEqual(rows.slice(2).map(r=>[r.window?.type,r.backlog]),[['nvl',false],['nvl',false],['adv',undefined]]);
 assert.deepEqual(rows[3].controls,[{type:'page',at:0},{type:'clear',at:0}]);
 assert.equal(scriptFields(rows[4]).read,'unknown');
 assert.ok(reader.semanticSources(dir,root).includes(path.join(dir,'system','DF_macro.iet')));
 // An unrelated macro sharing the name does not imply a working selector.
 fs.writeFileSync(path.join(dir,'system','adv_macro_pf.iet'),macros.replace('$text4','$other').replace('$slot==1','$other==1'));
 assert.ok(!model().records.some(r=>r.voice));
});

test('IET scoped font directives use the installed colour table and font size, with UTF-16 offsets after a name',t=>{
 const settings=[
  'function AD_AdvMainWinFontInit(e)','e:tag{ "font", size = ADV_TALK_MSG_FONT_SIZE, color = "010203" }','end',
  'function AD_AdvTextColorReplace(e)','local color_table = { [4]={12, 100, 0}, [5]={0,0,255} }','end',
 ].join('\n');
 const {model}=game(t,['[txtwin_type type="WINTYPE_NORMAL"]','[speaker_change name="#Name[3]"]',
  '[maintxt_print text="#Name[3]、#Color[4]#Scale[1.5]#Ruby[海/うみ]へ#Color[5]！"]','[batch]',
  '[speaker_change name="夏"]','[maintxt_print2 text="空。"]','[batch]',
 ],{'system/adv_talk_msg.lua':settings,'system/setting.lua':'ADV_TALK_MSG_FONT_SIZE = 26\n'});
 const scene=model();
 assert.equal(scene?.records.find(isBody).text,'、海へ！');
 const sync=new ScriptLineSync([scene]);
 const first=scriptFields(sync.observe('みお、海へ！'));
 assert.deepEqual([first.speaker,first.size,first.color],['みお',26,'#010203']);
 assert.deepEqual(first.colors,[{start:3,end:5,color:'#0c6400'},{start:5,end:6,color:'#0000ff'}]);
 assert.deepEqual(first.readings,[{start:3,end:4,reading:'うみ'}]);
 assert.deepEqual(first.effects,[{type:'size',start:3,end:6,value:'39'}]);
 assert.equal(scriptFields(sync.observe('空。')).effects,'unknown');
});

test('IET distinguishes conditional insertion from button enablement, and keeps the suffix of a name slot',t=>{
 const menu=[
  '*menutxt_set_flag','[flag_number name="$flag" i="buf"]',
  '[if estimate="$buf!=0"][menutxt_set id="$nId" text="$text" file="$file" sure="$sure"]','[/if]','[return]',
 ].join('\n');
 const {model,dir}=game(t,[
  '[speaker_change_pf name="#Name[2]さん" chrdef="LEAD"]',
  '[maintxt_print text="#Name[2]です。"]','[batch]',
  '[speaker_change_pf name="兄と#Name[3]"]','[maintxt_print text="雨です。"]','[batch]',
  '[if estimate="$here==1"]',
  '[menutxt_set_flag nId="0" text="ここで待つ" flag="visited" file="100" sure="stay"]',
  '[else][menutxt_set id="1" text="読みに行く" file="100" sure="go"]','[/if]',
  '*stay','[thread_change label="go"]','*go',
 ],{'system/adv_macro_pf.iet':menu});
 const scene=model(),rows=scene?.records.filter(isBody);
 assert.deepEqual(rows?.[0].speakerTemplate,{text:'さん',refs:[{start:0,end:0,ref:'Name[2]'}]});
 assert.equal(scriptFields(rows[0]).speaker,'unknown');
 const sync=new ScriptLineSync([scene]);
 assert.equal(scriptFields(sync.observe('みおです。')).speaker,'みおさん');
 assert.equal(scriptFields(sync.observe('雨です。')).speaker,'unknown');
 const [one,two]=scene.choices[0].options;
 assert.equal(one.target,'100#stay');
 assert.equal(one.selection,'0');
 assert.equal(one.condition.expression,'visited!=0');
 assert.equal(one.enabledWhen,undefined);
 assert.deepEqual([one.condition.outer.at,one.condition.outer.expression],[two.condition.at,two.condition.expression]);
 assert.deepEqual([one.condition.outer.arm,two.condition.arm],['then','else']);
 assert.equal(scene.records.find(r=>r.command==='thread_change').target,'100#go');
 fs.writeFileSync(path.join(dir,'system','adv_macro_pf.iet'),menu.replace('!=0','==0'));
 const other=model().choices[0].options[0];
 assert.equal(other.target,undefined);
 assert.equal(other.condition.expression,'$here==1');
 assert.equal(other.conditional,true);
});

test('packed IET follows the Japanese overlay layer, resolves case-insensitive library entries and preserves the original index',t=>{
 const {pf8}=require('../core/artemis-language.cjs')._internal;
 const {dir,model}=game(t,['*noop']);
 fs.unlinkSync(path.join(dir,'scenario','100.iet'));
 const scenario=(name,body)=>({name,data:Buffer.from(['[novel_st]',...Array.from({length:6},(_,i)=>
  '[maintxt_print2 text="'+body+i+'"]\n[batch]')].join('\n'))});
 fs.writeFileSync(path.join(dir,'root.pfs'),pf8([scenario('scenario\\100.IET','日が沈む。'),
  {name:'SYSTEM\\DF_MACRO.IET',data:Buffer.from(definitions)}]));
 fs.writeFileSync(path.join(dir,'root.pfs.010'),pf8([scenario('scenario\\100.iet','太阳落山了。')]));
 const rows=model()?.records.filter(isBody);
 assert.equal(rows?.length,6);
 assert.ok(rows.every((r,i)=>r.text==='日が沈む。'+i&&r.window.type==='nvl'&&r.backlog===false));
 assert.equal(ENGINES.artemis.scenes(dir)[0].parse().lines[0],'太阳落山了。0');
 fs.unlinkSync(path.join(dir,'root.pfs'));
 assert.equal(model(),undefined);
});

test('IET never borrows placement from an unknown character and bounds deeply nested guards',t=>{
 const {model}=game(t,[
  '[chara_app_pf place="RIGHT" chrdef="A"]','[speaker_change_pf name="花" chrdef="A"]',
  '[maintxt_print text="話そう。"]','[batch]',
  '[speaker_change_pf name="月" chrdef="OTHER"]','[maintxt_print text="聞きましょう。"]','[batch]',
  '[if estimate="$a"]'.repeat(1024),'[maintxt_print text="秘密の話。"]','[batch]','[/if]'.repeat(1024),
  '[maintxt_print text="眠い。"]','[batch]',
 ],{'system.ini':windowFixture.ini,'system/adv_macro_pf.iet':windowFixture.macros,'system/adv_talk_msg.lua':windowFixture.talkLua});
 const rows=model()?.records.filter(isBody);
 assert.equal(rows?.[0].layout.x,115);
 assert.equal(rows[1].layout,undefined);
 assert.equal(rows[2].conditional,true);
 assert.equal(rows[2].condition,undefined);
 assert.equal(rows[3].conditional,undefined);
});

test('IET sibling arms and the continuation do not acquire a voice or a face from an untaken arm',t=>{
 const {model}=game(t,[
  '[if estimate="$flag"]','[speaker_change name="夏"]','[voice_play no="53"]',
  '[txtwin_type type="WINTYPE_NOVEL"]','[maintxt_print text="聞こえる？"]',
  '[else]','[maintxt_print text="日が暮れた。"]','[/if]',
  '[txtwin_type type="WINTYPE_MEMORY"]','[txtwin_pos x="0" y="92"]',
  '[maintxt_print text="雨が上がった。"]','[batch]',
 ]);
 const rows=model()?.records.filter(isBody);
 assert.deepEqual(rows?.map(r=>[r.kind,r.speaker,r.voice,r.window]),[
  ['dialogue','夏','53',{type:'nvl'}],['narration',undefined,undefined,undefined],
  ['narration',undefined,undefined,{id:'WINTYPE_MEMORY',x:0,y:92}],
 ]);
 assert.equal(rows[0].condition.at,rows[1].condition.at);
 assert.equal(rows[2].condition,undefined);
});
