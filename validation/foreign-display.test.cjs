'use strict';
// 2026-11-13: games shown in another language (DDLC Plus, 9-nine in English), the translation flash and the Chinese font stack.
const test=require('node:test');const assert=require('node:assert');const fs=require('node:fs');const path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');

test('Unity text plugins (TextTypewriterEffect) are hooked once the Unity JIT hooks are in',()=>{
 const s=read('native/HookBridge.cs');
 assert.match(s,/"Luna_InsertHookCode"/);
 assert.match(s,/EHMF2@TextTypewriterEffect:TextTypewriterEffect:TextTypewriterEffect:StartText:7:JIT:UNITY/);
 assert.match(s,/Contains\(":JIT:UNITY"\)&&!UnityPluginHooks&&_Luna_InsertHookCode!=null/);
});

test('the foreign line the game draws on another writable stream is hidden next to the selected line',()=>{
 const s=read('native/HookBridge.cs');
 assert.match(s,/static bool ForeignTwin\(string text\)/);
 assert.match(s,/TwinEmbed\.Add\(tp\.Key\(\)\)/,'embedding is switched on for the twin stream');
 assert.match(s,/Math\.Abs\(\(twinNow-LastSourceAt\)\.TotalMilliseconds\)<1500/);
 assert.match(read('native/EmbedTextPolicy.cs'),/\(Resource\.IsMatch\(visible\) && !Prose\.IsMatch\(visible\)\)/,'English prose with a comma is dialogue, not a resource');
});

test('hook-control keeps the stream the foreign picker mapped to dialogue; a manual pick is marked',()=>{
 const {HookControl}=require('../core/hook-control.cjs');
 const current={id:'current',name:'EmbedCurrent',code:'current',selected:true,embeddable:true};
 const picked={id:'foreign',name:'Other',code:'foreign',embeddable:true};
 const target={id:'box',name:'TextMeshPro',code:'box',embeddable:true,textTarget:true};
 const selected=[];
 const hooks={state:{hookThreads:[current,picked,target]},foreignPicked:picked.id,leftCodes:new Set(),select:id=>selected.push(id)};
 const control=new HookControl({hooks,state:{bound:true},preferences:{hookHide:true}});
 control.plan='embed';
 control.apply();
 assert.deepStrictEqual(selected,[picked.id],'the foreign picker wins over a higher-ranked writable stream');
 hooks.leftCodes.add(picked.code);
 control.apply();
 assert.deepStrictEqual(selected,[picked.id],'a discarded stream is not selected again');
 hooks.leftCodes.clear();
 hooks.separateTextTarget=true;
 control.apply();
 assert.deepStrictEqual(selected,[picked.id,target.id],'an independent hide target must be a writable target');
 assert.match(read('services/reader.cjs'),/case 'hookSelect':g\?\.hooks\.select\(r\.id,true\)/);
});

test('the previous translation goes as soon as the source line changes (a line that only grew keeps it, typewriter-growing.test.cjs)',()=>{
 assert.match(read('web/reader/modules/inject.js'),/if\(output&&text&&text!==bridge\.current&&enabled&&translationVisible&&output\.dataset\.state!=='pending'(?:&&!\(output\.dataset\.state==='ready'&&grown\(bridge\.current,text\)\))?\)\{(?:reserve\(text\);)?window\.MeguLitTypewriter\?\.stop\(output\);output\.replaceChildren\(\)/);
});

test('Chinese never falls back to the partial borrowed-code SubahibiFont, and YaHei comes before SimHei',()=>{
 for(const f of ['web/reader/modules/game-style.js','core/game-style.js']){const s=read(f);
  assert.doesNotMatch(s,/zh:'[^']*SubahibiFont/);assert.doesNotMatch(s,/zh:'[^']*素晴字体/);
  assert.match(s,/zh:'"MeguLitSubahibiCN","Microsoft YaHei","SimHei",sans-serif'/);}
});
