// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-05 (ピオフィオーレの晩鐘 -Ricordo-（晚钟物语 -Ricordo-）, Artemis IET, live): on the name check the dialog's 「是」「否」
   buttons lost their captions, and the reader showed the names, the question and 「是否是否」 as one 41-character line laid over
   the buttons, so a click on 「是」 reached the reader instead of the game. The printer hid any draw that merely began some page
   (573 pages begin with 是). The same rule kept 2,408 「…………」 pages on screen under the reader because 「…………」 is also an option.
   Full chain: the game's IET scripts -> original-text index -> profile -> HookBridge draw answers and packets -> reader source. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const {compileRoslyn,findRoslynCompiler}=require('./helpers/roslyn-compile.cjs');
const {HookNative}=require('../core/hook-native.cjs'),P=require('../core/profiles/index.cjs'),ot=require('../services/original-text.cjs');
const sha='7a33f61c0c102d4c1b934dd0867e5a61199032f29aa32cf8646e89d19c28fd51';

const u32=v=>{const b=Buffer.alloc(4);b.writeUInt32LE(v);return b;};
function pf8(files){const names=Object.keys(files);let size=4;for(const n of names)size+=4+Buffer.byteLength(n)+4+8;size+=4+8*names.length+8;
 let off=7+size;const data=[],ents=[];for(const n of names){const nb=Buffer.from(n);ents.push(Buffer.concat([u32(nb.length),nb,u32(0),u32(off),u32(files[n].length)]));data.push(files[n]);off+=files[n].length;}
 const index=Buffer.concat([u32(names.length),...ents,u32(0),Buffer.alloc(8*names.length+8)]),key=crypto.createHash('sha1').update(index).digest();
 const enc=data.map(b=>{const c=Buffer.from(b);for(let i=0;i<c.length;i++)c[i]^=key[i%20];return c;});
 const head=Buffer.alloc(7);head.write('pf8');head.writeUInt32LE(index.length,3);return Buffer.concat([head,index,...enc]);}

// One scene, in the game's order and commands; [speaker, rows] pages, then the question and its options. A glossary word splits
// only the page it is introduced on: 「是教国的大人。」 must not make 「是」 a piece of a page.
const ZH={pages:[['罗伯特',['我不叫这个名字。我叫罗伯特。']],['罗伯特',['虽然距离定好的日子还有时间……','但我还是想把递交给罗马警察局（Questura）','的定期报告书写完。']],
 ['马可',['是啊……','再过几年，你就会被叫回罗马了吧。']],['马可',['是否幸福，我觉得都是由每个人自己来决定的。']],['马可',['否则，你羞红的脸颊就要被其他男人看到了哦？']],
 ['马可',['虽然布鲁罗纳现在处于这个国家的统治之下，','但这个城市过去却是【教国】的领地。']],['马可',['是教国的大人。']],['罗伯特',['…………']],['',['（……我应该和他打招呼吗？）']]],options:['早上好','…………']};
const JA={pages:[['ロベルト',['違います。俺はロベルトです。']],['ロベルト',['期日まで、まだ間がありますが……。','ローマのクエストゥーラに出す定期報告書を','仕上げてしまおうかと。']],
 ['マルコ',['そうだな……。','数年もすりゃ、ローマに呼び戻されるだろうさ。']],['マルコ',['幸せかどうかは、自分で決めるものだと思うよ。']],['マルコ',['でないと、赤くなった顔を他の男に見られちまうぞ？']],
 ['マルコ',['今でこそブルローネは、この国の支配下にあるが、','古くは【教国】の領地でもあった。']],['マルコ',['教国のお偉いさんだ。']],['ロベルト',['…………。']],['',['（……挨拶した方がいいのかな？）']]],options:['おはようございます','…………']};
function iet(s){
 const rows=['*intro'];
 for(const [speaker,lines] of s.pages){
  if(lines.some(l=>l.includes('【教国】')))rows.push('[dictionary_on_pf num="DC_20" txt="教国"]');
  if(speaker)rows.push('[speaker_change_pf name="'+speaker+'" chrdef="ID"]');
  rows.push(...lines.map(l=>'[maintxt_print2 text="'+l+'"]'),'[batch_pf]');
 }
 rows.push('[menutxt_set text="'+s.options[0]+'" file="200"]','[menutxt_set_flag nId="1" text="'+s.options[1]+'"]');
 return Buffer.from(rows.join('\r\n'));
}

// What the printer drew and LunaHost passed on, as logged live: the dialog first, then the story up to the first choice.
const UI=['莉莉安娜','亚多尔纳特','莉莉','「莉莉安娜　亚多尔纳特」','「莉莉」','确定完成姓名设置吗？','是','否'];
const PAGES=[['罗伯特','我不叫这个名字。我叫罗伯特。'],['罗伯特','虽然距离定好的日子还有时间……','但我还是想把递交给罗马警察局（','Questura','）','的定期报告书写完。'],
 ['马可','虽然布鲁罗纳现在处于这个国家的统治之下，','但这个城市过去却是【','教国','】的领地。'],['罗伯特','…………'],['（……我应该和他打招呼吗？）']];
const MENU=['早上好','…………','早上好','早上好','…………','…………','『可选项』','早上好　…………'];
// The load screen's summary of a save made at that choice (live, after a restart: 「…………」 was hidden and the summary became a line).
const SLOT=['Prologue01','Day 1','2026/12/05 12:19:46','『选择项』','早上好','…………'];
// The box asked before a save is loaded prints the saved page itself after the date (mode_saveload.lua Mode_SaveloadDetailMainTextChange;
// live, 2026-12-26: the page was hidden there and its line lay over 「是」). Then the game goes on with that page.
const LOAD=['Prologue01','Day 1','2026/12/26 14:58:02','テキスト','马可','是啊……','再过几年，你就会被叫回罗马了吧。','您要读取此存档吗？','是','否'];
const LOADED=['是啊……','再过几年，你就会被叫回罗马了吧。'];
const steps=()=>[
 ...UI.map(draw=>({draw})),{packet:UI.join('')+'是否'},
 ...PAGES.flatMap(([first,...rest])=>first==='（……我应该和他打招呼吗？）'?[{draw:first},{packet:first}]:
  [{draw:first},{packet:first},...rest.map(draw=>({draw})),{packet:rest.join('')}]),
 ...MENU.map(draw=>({draw})),{packet:MENU.join('')},
 ...SLOT.map(draw=>({draw})),{packet:SLOT.join('')},{wait:500},
 ...LOAD.map(draw=>({draw})),{packet:LOAD.join('')},{wait:500},
 {draw:'马可'},{packet:'马可'},...LOADED.map(draw=>({draw})),{packet:LOADED.join('')}];
const TAIL=LOAD.length+1+LOADED.length;

let built;
test.after(()=>{if(built)fs.rmSync(built.root,{recursive:true,force:true});});
function replay(){
 if(built)return built.result;
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-iet-ui-')),dir=path.join(root,'game');
 fs.mkdirSync(dir);const exe=path.join(dir,'Ricordo.exe');fs.writeFileSync(exe,'MZ');
 fs.writeFileSync(path.join(dir,'root.pfs'),pf8({'scenario\\100.iet':iet(JA)}));
 fs.writeFileSync(path.join(dir,'root.pfs.112'),pf8({'scenario\\100.iet':iet(ZH)}));
 built={root,result:null};
 const state=ot.scanRunning(root,'piofiore',exe);assert.equal(state.status,'ready',JSON.stringify(state));
 const provider=ot.provider(root,exe,{id:'piofiore'});assert.ok(provider?.artemisIndex,'the IET index reaches the bridge');
 const shown=[],traces=[];let now=100000;
 const host=new HookNative({},event=>{if(event.hookSource)shown.push(event.hookSource);},()=>{},()=>now);
 clearInterval(host.timer);host.trace=line=>traces.push(line);const located=[];host.locateChoices=items=>located.push(items);
 host.profile=P.profileFor({engine:'artemis',exe:'Ricordo.exe',exeSha256:sha});host.originalText=provider;
 const fixture=path.join(root,'IetReplay.exe');
 const sources=['HookBridge','CaptureSchedule','EmbedTextPolicy','HookSourceFrames','WaitRenderHook','HookTarget','HookSignature','TextPathCanary','GpuHideLayer'];
 compileRoslyn(['/nologo','/codepage:65001','/langversion:5','/main:IetReplay','/out:'+fixture,
  ...['System','System.Core','System.Drawing','System.Web.Extensions','System.Windows.Forms'].map(name=>'/reference:'+name+'.dll'),
  path.join(__dirname,'helpers','artemis-iet-replay.cs'),...sources.map(name=>path.join(__dirname,'../native',name+'.cs'))]);
 const stepFile=path.join(root,'steps.json');fs.writeFileSync(stepFile,JSON.stringify(steps()));
 const r=spawnSync(fixture,[JSON.stringify(host.bridgeProfile()),stepFile],{cwd:root,env:{...process.env,MEGULIT_ROOT:root,MEGULIT_WORK:root},encoding:'utf8',windowsHide:true,timeout:30000});
 assert.ifError(r.error);assert.equal(r.status,0,r.stderr);
 const out=r.stdout.trim().split(/\r?\n/).map(line=>JSON.parse(line));
 const draws=out.filter(m=>m.type==='draw'),packets=out.filter(m=>m.type==='hookSource');
 let choices;/* as they stand before the save is loaded: the next page ends the choice */
 for(const m of packets){now+=2000;host.sourcePage(m,m.sourceName);if(m.text===SLOT.join(''))choices={options:host.choiceOptions,display:host.choiceDisplayOptions,located};}
 return built.result={draws,packets,shown,choices,traces};
}
const hidden=(draws,list)=>draws.filter(d=>list.includes(d.text)).map(d=>[d.text,d.hidden]);

test('the dialog\'s names, question and 「是」「否」 stay drawn by the game, and the reader shows no line over them',{skip:!findRoslynCompiler()&&'Roslyn csc not found'},()=>{
 const {draws,packets,shown}=replay();
 assert.deepEqual(hidden(draws.slice(0,UI.length),UI),UI.map(text=>[text,false]));
 assert.equal(packets[0].ietPages,0);
 assert.ok(!shown.some(line=>/确定完成姓名设置|是否/.test(line)),JSON.stringify(shown));
});

test('every row, Latin word and glossary word of a page is hidden, and 「…………」 after a speaker is a page, not the option',{skip:!findRoslynCompiler()&&'Roslyn csc not found'},()=>{
 const {draws,shown}=replay();
 const story=draws.slice(UI.length,draws.length-MENU.length-SLOT.length-TAIL);
 assert.deepEqual(story.filter(d=>!d.hidden).map(d=>d.text),['罗伯特','罗伯特','马可','罗伯特'],'only the speakers stay drawn by the game');
 assert.equal(shown.length,6,JSON.stringify(shown));
 assert.ok(shown.includes('…………。'),JSON.stringify(shown));
});

test('the option buttons, 「…………」 included, keep their captions and become the choice',{skip:!findRoslynCompiler()&&'Roslyn csc not found'},()=>{
 const {draws,choices}=replay();
 assert.deepEqual(draws.slice(-MENU.length-SLOT.length-TAIL,-SLOT.length-TAIL).filter(d=>d.hidden).map(d=>d.text),[]);
 assert.deepEqual(choices.options,['おはようございます','…………']);
 assert.deepEqual(choices.located,[['早上好','…………']],'the buttons are located by the captions the game draws');
});

test('a save slot summary of that choice stays drawn by the game, with no line in the reader',{skip:!findRoslynCompiler()&&'Roslyn csc not found'},()=>{
 const {draws,packets,shown}=replay();
 assert.deepEqual(draws.slice(-SLOT.length-TAIL,-TAIL).filter(d=>d.hidden).map(d=>d.text),[]);
 assert.equal(packets.find(p=>p.text===SLOT.join('')).ietPages,0);
 assert.ok(!shown.some(line=>line.includes('Prologue01')),JSON.stringify(shown));
});

test('the saved page in the question before loading stays drawn by the game, no line covers 「是」, and the page is hidden again once the game shows it',{skip:!findRoslynCompiler()&&'Roslyn csc not found'},()=>{
 const {draws,packets,shown}=replay(),box=draws.slice(-TAIL,-TAIL+LOAD.length);
 assert.deepEqual(box.map(d=>d.text),LOAD);
 assert.deepEqual(box.filter(d=>d.hidden).map(d=>d.text),[]);
 assert.ok(!shown.some(line=>/Prologue01|2026\/12\/26|您要读取/.test(line)),JSON.stringify(shown));
 assert.deepEqual(hidden(draws.slice(-LOADED.length),LOADED),LOADED.map(text=>[text,true]));
 assert.equal(shown.at(-1),JA.pages[2][1].join('\n'));
});
