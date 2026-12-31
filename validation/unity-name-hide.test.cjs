// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 Unity, every framework: while the game's text is hidden the reader draws its own speaker plate above its line
   (core HookNative.speakerPlate), and the game's name plate under it showed the original name as well. Only the uGUI renderer
   hide of one game (draw.unityUiHide) took the name plate with the line. With draw.unityNameHide the hook DLL reads
   "unityNameHide=1" from the draw control file and, while the bridge has the dialogue line written back, the name plate of the
   same message window draws nothing (native/megulithook/Il2cppUiHide.h Written; which component is the name plate:
   native/megulithook/UnityRoles.h). What the DLL does with the flag is run by native/megulithook/selftest/uihide.cpp
   (run-uihide.cmd, cases 9 on); here: the key reaches the control file, every game without it keeps its bytes, and the
   framework table is the native one and resolves on the layouts recorded from the local samples. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs'),domains=require('../core/profiles/domains.cjs');
const T=require('../tools/engine-sigs/unity-roles.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
function recorder(){const t={writes:[],stops:0,write(cfg,entries){this.writes.push(ED.krkrControlText(cfg,entries));},stop(){this.stops++;}};return t;}
const withKey=profile=>Profiles.apply(profile,{draw:{unityNameHide:true}},'test');

test('draw.unityNameHide 打开时控制文件带 unityNameHide=1，DLL 才隐藏游戏自带的名字框', () => {
 const profile=withKey(require('./helpers/kirikiri-seeded.cjs').seededFor('unity',{exe:'Neutral.exe'}));
 assert.equal(Profiles.get(profile,'draw.unityNameHide',false),true);
 assert.equal(ED.settings(profile).unityNameHide,true);
 const t=recorder(),draw=new ED.EngineDraw({profile,transport:t});
 assert.equal(draw.active,true,'the key alone starts the control file');
 assert.deepEqual(t.writes,['#cfg roles=0 embed=0 zh=1 unityNameHide=1\r\n']);
 assert.equal(t.stops,0);
 /* next to the renderer hide of the line: both tokens, each read on its own */
 assert.equal(ED.krkrControlText({roles:true,embed:false,zh:true,unityUiHide:true,unityNameHide:true},new Map()),'#cfg roles=1 embed=0 zh=1 unityUiHide=1 unityNameHide=1\r\n');
});

test('没有这个键的游戏：内核默认关，控制文件逐字节不变', () => {
 assert.equal(require('../core/profiles/defaults.cjs').draw.unityNameHide,false);
 /* draw.krkrNameEdge is KiriKiri's own (validation/krkr-name-edge.test.cjs) */
 for(const profile of [require('./helpers/kirikiri-seeded.cjs').seededFor('unity',{exe:'Neutral.exe'}),require('./helpers/kirikiri-seeded.cjs').seeded({exe:'Neutral.exe'})].map(p=>({...p,draw:{...p.draw,krkrNameEdge:false}}))){
  assert.equal(Profiles.get(profile,'draw.unityNameHide',false),false);
  assert.equal('unityNameHide' in ED.settings(profile),false);
  const t=recorder(),draw=new ED.EngineDraw({profile,transport:t});
  assert.equal(draw.active,false);assert.deepEqual(t.writes,[]);
 }
 assert.equal(ED.krkrControlText({roles:true,embed:false,zh:true},new Map()),'#cfg roles=1 embed=0 zh=1\r\n');
 assert.equal(ED.krkrControlText({roles:false,embed:false,zh:true,unityUiHide:true},new Map()),'#cfg roles=0 embed=0 zh=1 unityUiHide=1\r\n');
});

test('差分可以设这个键：值域登记为布尔，别的值整层不用', () => {
 assert.deepEqual(domains.clean({draw:{unityNameHide:true}}),{value:{draw:{unityNameHide:true}},rejected:[]});
 assert.equal(domains.clean({draw:{unityNameHide:'yes'}}).rejected.length,1);
});

test('框架读码表：JavaScript 表与 DLL 里的表逐项相同', () => {
 const h=read('native/megulithook/UnityRoles.h');
 const roleName={Line:'line',Name:'name',Choice:'choice'};
 const list=body=>[...body.matchAll(/"([^"]+)"/g)].map(m=>m[1]);
 const owners=[...h.matchAll(/\{"(\w+)", \{([^}]*)\}, "([\w.]+)", "(\w+)",\s*\{((?:\{"\w+", \w+\}(?:, )?)+)\},\s*\{((?:\{"\w+", \d+\}(?:, )?)+)\}\}/g)].map(m=>[
  m[1],list(m[2]),m[3],m[4],
  Object.fromEntries([...m[5].matchAll(/\{"(\w+)", (\w+)\}/g)].map(f=>[f[1],roleName[f[2]]])),
  [...m[6].matchAll(/\{"(\w+)", (\d+)\}/g)].map(s=>[s[1],Number(s[2])])]);
 assert.deepEqual(owners,T.OWNERS);
 const wrappers=[...h.matchAll(/^\s*\{"([\w.]+)", "(\w+)", "(\w+)"\},$/gm)].map(m=>[m[1],m[2],m[3]]);
 assert.deepEqual(wrappers,T.WRAPPERS);
 for(const b of ['build-x86.cmd','build-x64.cmd'])assert.match(read('native/megulithook/'+b),/Il2cppUiHide\.h UnityRoles\.h/,'the table is copied into the hook tree with the hide');
});

test('读码表在本机三部样本的类布局上都能定位正文与名字', () => {
 const fx=JSON.parse(read('validation/fixtures/engine-sigs/unity-roles.json'));
 /* the rows that say body and name (the option rows have their own test, validation/unity-choice-place.test.cjs) */
 const got=Object.fromEntries(Object.entries(fx.games).map(([slug,g])=>{const r=T.resolve(g.classes);return [slug,{rows:r.rows.filter(row=>row.roles.line||row.roles.name),wrappers:r.wrappers}];}));
 /* Utage 3 (uGUI only, IL2CPP x86): the window's two uGUI fields */
 assert.deepEqual(got['hoshizora-tetsudou-to-shiro-no-tabi'],{rows:[{framework:'utage',owner:'Utage.AdvUguiMessageWindow',roles:{line:['text'],name:['nameText']},sites:['OnTextChanged/1']}],wrappers:[]});
 /* Utage 4 (Mono): the TextMeshPro fields too, behind TextMeshProNovelText.textMeshPro */
 assert.deepEqual(got['seifuku-kanojo-3'],{rows:[{framework:'utage',owner:'Utage.AdvUguiMessageWindow',roles:{line:['text','textPro'],name:['nameText','nameTextPro']},sites:['OnTextChanged/1']}],wrappers:['Utage.TextMeshProNovelText.textMeshPro']});
 /* Naninovel (IL2CPP x64): the printer panel's body and author panel; this version has no PrintedText / AuthorNameText setters */
 assert.deepEqual(got['magical-girl-witch-trials'],{rows:[{framework:'naninovel',owner:'Naninovel.UI.RevealableTextPrinterPanel',roles:{line:['revealableText'],name:['authorNamePanel']},sites:['SetMessages/1','AddMessage/1','AppendText/1','SetAuthorNameText/1']}],wrappers:['Naninovel.UI.AuthorNameTMProPanel.textCompCache']});
 /* a game's own subclass keeps the framework's fields: the row is found through the base class */
 const sub=fx.games['magical-girl-witch-trials'].classes;
 assert.equal(sub['WitchTrials.Views.WitchTrialsTextPrinterPanel'].base,'GigaCreation.NaninovelExtender.Ui.RevealableTextPrinterPanelModified');
 assert.equal(sub['GigaCreation.NaninovelExtender.Ui.RevealableTextPrinterPanelModified'].base,'Naninovel.UI.RevealableTextPrinterPanel');
 /* a framework the game does not have gives no row */
 assert.deepEqual(T.resolve({'Game.Window':{base:'',fields:['text','nameText'],methods:['OnTextChanged/1']}}),{rows:[],wrappers:[]});
});

test('DLL 只在写回路径上处理名字框，并且不改文字', () => {
 const unity=read('native/megulithook/UnityEngine.cpp'),hide=read('native/megulithook/Il2cppUiHide.h');
 /* every write-back of a Unity text tells the name hide after the write; the renderer hide of the line returns before it */
 assert.equal((unity.match(/unity_ui_string_embed_fun\(context->argof\(hp->offset, hp\), buffer\);\s*Il2cppUiHide::Written\(SelfOf\(context, hp\), MeguLitEmbedTp\);\s*\}/g)||[]).length,3,'the uGUI, TextMeshPro and framework-setter write-backs');
 /* 2026-12-15 the TextMeshPro write-back no longer puts LunaTranslator's Chinese font on the component (validation/unity-components.test.cjs) */
 assert.doesNotMatch(unity,/apply_font\s*\(/);
 assert.match(unity,/if \(Embed && !hp\.embed_fun && \(hp\.type & CSHARP_STRING\)\)\s*hp\.embed_fun = csharpembed;/);
 assert.match(hide,/if \(On \|\| !NameOn \|\| Lines\(\) \|\| !A\.invoke \|\| !component \|\| Detaching\) return;/,'off, or with the renderer hide or the line reader on: Written does nothing');
 assert.match(hide,/find\(" unityNameHide=1 "\)/);
 assert.match(hide,/InterlockedExchange\(&NameOn, \(asked & 2\) && frame \? 1 : 0\)/,'nothing is watched until the control file asks');
 assert.doesNotMatch(hide,/"set_text"|unity_ui_string_embed_fun|_string_new/,'the name plate is hidden, its text is never written');
 assert.match(hide,/Find\(component, "set_alpha", 1\)/);
});
