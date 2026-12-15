// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-15 Unity text component families after XUnity.AutoTranslator (docs/engine-unity-embed.md「组件族」), and the write-back
   audit of that page's entry table (the game never draws MeguLit's text: a write-back is blanks or the game's own line veiled).
   Here: the engine-layer key draw.unityComponents is off by default and a game without it keeps its control bytes; with it the
   Unity plugin and the hook's control file are told exactly the families named; the Seed accepts only known families; the Unity
   write-back no longer swaps LunaTranslator's Chinese TMP font onto the game's component and never writes an input field; the
   plugin's family code hides by colour / alpha / an empty IMGUI call and never sets a component's text. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs'),D=require('../core/profiles/domains.cjs');
const {UnityTextPath}=require('../core/text-paths-unity.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const unity=settings=>Profiles.apply(Profiles.profileFor({engine:'unity',exe:'Neutral.exe'}),settings,'test');
const drawLine=cfg=>{const sent=[],u=new UnityTextPath();u.sock={write:s=>sent.push(s)};u.drawConfig(cfg);return sent.find(s=>s.startsWith('DRAW '))||'';};

test('an adapted Unity game without the key keeps its plugin and control-file switches',()=>{
 const cfg=ED.settings(unity({}));
 assert.equal(cfg.unityComponents,undefined);
 assert.equal(drawLine(cfg),'DRAW roles=0 embed=0 zh=1\n');
 assert.doesNotMatch(ED.krkrControlText(cfg),/unityComponents/);
});

test('draw.unityComponents reaches the Unity plugin and the hook control file in one fixed order',()=>{
 const cfg=ED.settings(unity({draw:{unityComponents:['imgui','utage','ngui']}}));
 assert.deepEqual(cfg.unityComponents,['ngui','imgui','utage']);
 assert.equal(drawLine(cfg),'DRAW roles=0 embed=0 zh=1 components=ngui,imgui,utage\n');
 const fairy=ED.settings(unity({draw:{unityComponents:['fairygui']}}));
 assert.match(ED.krkrControlText(fairy).split(/\r?\n/)[0],/^#cfg .* unityComponents=fairygui(\s|$)/);
});

test('a Seed may name only the known component families, each once',()=>{
 const ok=v=>D.okValue(D.DOMAINS['draw.unityComponents'],v);
 assert.ok(ok([]));assert.ok(ok(['ngui','textmesh','fairygui','imgui','utage']));
 for(const bad of [['ugui'],['tmp'],['ngui','ngui'],'ngui',[1],null])assert.equal(ok(bad),false,JSON.stringify(bad));
 assert.deepEqual(Profiles.get(unity({}),'draw.unityComponents',null),[]);
});

test('the Unity write-back never puts another font on the game component and never writes an input field',()=>{
 const cpp=read('native/megulithook/UnityEngine.cpp');
 assert.doesNotMatch(cpp,/apply_font\s*\(/);
 assert.doesNotMatch(cpp,/ensure_tmp_font_loaded/);
 assert.match(cpp,/"UnityEngine\.UIElements", "TextField", "set_value", 1, 2, nullptr, false\}/);
 assert.match(cpp,/"FairyGUI", "TextField", "set_text", 1, 2, fairygui_text, false\}/);
 const bridge=read('native/HookBridge.cs');
 assert.doesNotMatch(bridge,/UseUnityFont|UnityFontDir|unity-font/);
 assert.match(bridge,/Luna_SettingsEx\(Pid,HideWaitMs,0,false,"",0,false,false,false,1,false,""\)/);
 assert.equal(fs.existsSync(path.join(__dirname,'..','core','unity-font.cjs')),false);
});

test('the plugin hides the component families without writing their text, and builds them in',()=>{
 const src=read('native/unitytext/MeguLitUnityText.Families.cs');
 for(const setter of ['nguiText.SetValue','fairyValue.SetValue','.text =','.text='])assert.ok(!src.includes(setter),setter);
 assert.match(src,/content = Empty;/);
 assert.match(src,/fairyAlpha\.SetValue\(target, value, null\)/);
 assert.match(read('native/unitytext/Build-UnityText.ps1'),/MeguLitUnityText\.Families\.cs/);
});
