// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-15 Unity text component families after XUnity.AutoTranslator (docs/engine-unity-embed.md「组件族」), and the write-back
   audit of that page's entry table (the game never draws MeguLit's text: a write-back is blanks or the game's own line veiled).
   Here: the engine-layer key draw.unityComponents is off by default and a game without it keeps its control bytes; with it the
   Unity plugin, the hook's control file and the bridge are told the families named; the Seed accepts only known families; the
   plugin's actual family code, compiled with stand-ins for the Unity scene (validation/helpers/UnityFamiliesReplay.cs), hides the
   line the hook read (shortest match, NGUI BBCode left out), keeps hiding over the game's own fades, gives back the game's last
   value (a fade-out to 0 included), lets go of a destroyed object without touching it, blanks one IMGUI call only and reports
   glyph boxes; the bridge only reads an NGUI setter the plugin hides; the Unity write-back no longer swaps LunaTranslator's
   Chinese TMP font onto the game's component and never writes an input field. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs'),D=require('../core/profiles/domains.cjs');
const {UnityTextPath}=require('../core/text-paths-unity.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const unity=settings=>Profiles.apply(require('./helpers/kirikiri-seeded.cjs').seededFor('unity',{exe:'Neutral.exe'}),settings,'test');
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
 assert.ok(ok([]));assert.ok(ok(['ngui','fairygui','imgui','utage']));
 /* TextMesh keeps its mesh inside the engine (no MeshFilter): it could be hidden but never drawn in place, so it is not a family */
 for(const bad of [['textmesh'],['ugui'],['tmp'],['ngui','ngui'],'ngui',[1],null])assert.equal(ok(bad),false,JSON.stringify(bad));
 assert.deepEqual(Profiles.get(unity({}),'draw.unityComponents',null),[]);
});

/* .NET Framework csc, as on the Windows CI runner: the plugin's family file and the bridge's write-back policy are plain C# */
const csc=process.platform==='win32'?path.join(process.env.SystemRoot||'C:\\Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe'):'';
const windows={skip:!(csc&&fs.existsSync(csc))&&'needs the .NET Framework C# compiler (Windows)'};
let built;
test.after(()=>{if(built)fs.rmSync(built.root,{recursive:true,force:true});});
function build(){
 if(built)return built;
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-unity-families-'));
 /* the plugin's own Norm, Keep and Shown (MeguLitUnityText.cs), so the replay matches text exactly as the plugin does */
 const main=read('native/unitytext/MeguLitUnityText.cs').split(/\r?\n/);
 const own=['static string Norm(','static string Keep(','static bool Shown('].map(head=>{const line=main.find(l=>l.trim().startsWith(head));assert.ok(line,head);return line;});
 const host=path.join(root,'UnityFamiliesReplay.cs');
 fs.writeFileSync(host,read('validation/helpers/UnityFamiliesReplay.cs').replace('//KEEP_NORM_SHOWN//',own.join('\n')));
 const policy=path.join(root,'PolicyCheck.cs');
 fs.writeFileSync(policy,'static class PolicyCheck{static void Main(string[] a){foreach(var code in a[1].Split(\'|\'))System.Console.WriteLine(EmbedTextPolicy.UnityPluginHides(code,a[0]==""?new string[0]:a[0].Split(\',\'))?1:0);}}');
 const exe=path.join(root,'UnityFamiliesReplay.exe'),check=path.join(root,'PolicyCheck.exe');
 for(const [out,files] of [[exe,[host,path.join(__dirname,'..','native','unitytext','MeguLitUnityText.Families.cs')]],[check,[policy,path.join(__dirname,'..','native','EmbedTextPolicy.cs')]]]){
  const r=spawnSync(csc,['/nologo','/codepage:65001','/out:'+out,'/reference:System.Core.dll',...files],{encoding:'utf8',windowsHide:true,timeout:120000});
  assert.ifError(r.error);assert.equal(r.status,0,r.stdout+r.stderr);
 }
 return built={root,exe,check};
}
function replay(scene){
 const r=spawnSync(build().exe,[scene],{encoding:'utf8',windowsHide:true,timeout:30000});
 assert.ifError(r.error);assert.equal(r.status,0,r.stdout+r.stderr);
 return Object.fromEntries(r.stdout.trim().split(/\r?\n/).map(l=>{const i=l.indexOf('=');return [l.slice(0,i),l.slice(i+1)];}));
}
const glyphs=v=>v==='none'?[]:v.replace(/ (hidden|shown)$/,'').split(' ').map(g=>g.split(':')[0]).join('');

test('without components= the plugin leaves every component as the game drew it',windows,()=>{
 const r=replay('default');
 assert.equal(r['default.fairyAlpha'],'0.8');assert.equal(r['default.nguiAlpha'],'1');
 assert.equal(r['default.glyphs'],'none');assert.equal(r['default.sent'],'0');
});

test('FairyGUI: the line is hidden while asked, its glyph boxes go to the reader, and the game gets its own last value back',windows,()=>{
 const r=replay('fairygui');
 assert.equal(r['fairy.hidden'],'True','hidden while MeguLit asks');
 assert.equal(r['fairy.logAlpha'],'1','a log page that also holds the line is left alone');
 assert.equal(glyphs(r['fairy.glyphs']),'これは赤い文字です');assert.match(r['fairy.glyphs'],/ hidden$/);
 assert.match(r['fairy.glyphs'],/^こ:100,\d+,24,32 れ:124,/,'each glyph box where the mesh drew it');
 assert.equal(r['fairy.rehidden'],'True','a fade the game starts while held is hidden too');
 assert.equal(r['fairy.released'],'0.5','turning the hide off gives back the value the game set last');
 assert.match(r['fairy.releasedGlyphs'],/ shown$/);
 assert.equal(r['fairy.fadedOut'],'0','a line the game faded out while held stays faded out');
 assert.equal(r['fairy.destroyedAlpha'],'True','a destroyed object is let go without touching it');
 assert.equal(r['fairy.destroyedGlyphs'],'none');
});

test('NGUI: a label with BBCode in it is found by its visible text, drawn transparent in its own fill and filled again on release',windows,()=>{
 const r=replay('ngui');
 assert.equal(r['ngui.alpha'],'0','every colour the label filled is transparent');
 assert.equal(glyphs(r['ngui.glyphs']),'これは赤い文字です','the characters themselves, after the shadow copies');
 assert.match(r['ngui.glyphs'],/^こ:101,/);assert.match(r['ngui.glyphs'],/ hidden$/);
 assert.equal(r['ngui.released'],'1','the game\'s colours are back after the hide is off');
});

test('IMGUI: only the call that draws the line itself is blank, not a log that holds it, and layout keeps the content',windows,()=>{
 const r=replay('imgui'),line='これは赤い文字です';
 for(const f of [0,1,2]){assert.equal(r['imgui.'+f+'.layout'],line);assert.equal(r['imgui.'+f+'.log'],String(('前の行。\n'+line).length),'log, frame '+f);}
 assert.equal(r['imgui.0.line'],line,'the first frame only picks');assert.equal(r['imgui.0.glyphs'],'none');
 for(const f of [1,2]){assert.equal(r['imgui.'+f+'.line'],'','frame '+f);assert.equal(glyphs(r['imgui.'+f+'.glyphs']),line);assert.match(r['imgui.'+f+'.glyphs'],/^こ:100,600,10,20 .* hidden$/);}
});

test('Utage: UguiNovelText glyphs come from its own generator, shown characters only, and only when the family is on',windows,()=>{
 const r=replay('utage');
 assert.equal(r['utage.handled'],'True');assert.equal(r['utage.glyphs'],'こ@0,0-20,30 れ@20,0-40,30 は@0,0-20,30');
 assert.equal(r['utage.default'],'False');
});

test('the bridge only reads an NGUI setter the plugin hides, and keeps writing every other Unity stream back',windows,()=>{
 const HookNative=require('../core/hook-native.cjs').HookNative;
 const send=profile=>HookNative.prototype.bridgeProfile.call({profile});
 assert.deepEqual(send({engine:'unity',draw:{unityComponents:['ngui','imgui']}}).unityPluginHides,['ngui']);
 assert.equal(send({engine:'unity',draw:{unityComponents:['fairygui','imgui','utage']}}).unityPluginHides,undefined);
 assert.equal(send({engine:'unity',draw:{unityComponents:[]}}).unityPluginHides,undefined);
 const codes=['HMF1@UGUI::UILabel:set_text:1:JIT:UNITY','HMF1@UnityEngine.UI:UnityEngine.UI:Text:set_text:1:JIT:UNITY','HMF1@UnityEngine.TextRenderingModule:UnityEngine:TextMesh:set_text:1:JIT:UNITY','HMF1@UGUI::UILabel:set_text:1'];
 const hides=families=>{const r=spawnSync(build().check,[families,codes.join('|')],{encoding:'utf8',windowsHide:true});assert.equal(r.status,0,r.stderr);return r.stdout.trim().split(/\r?\n/).join('');};
 assert.equal(hides('ngui'),'1000');assert.equal(hides('imgui,utage'),'0000');assert.equal(hides(''),'0000');
 assert.match(read('native/HookBridge.cs'),/if\(EmbedTextPolicy\.UnityPluginHides\(candidate\.code,ProfileUnityPluginHides\)\)\{Luna_EmbedCallback\(tp,text,""\);return;\}/,'the bridge asks before any write-back');
});

/* Substitute verification (docs/dev-rules.md): the LunaHook side is C++ that runs inside the game, not in node. These lines are
   what keeps another font off the game's component and the input field unwritten; CI compiles megulithook and HookBridge. */
test('the Unity write-back never puts another font on the game component and never writes an input field',()=>{
 const cpp=read('native/megulithook/UnityEngine.cpp');
 assert.doesNotMatch(cpp,/apply_font\s*\(/);
 assert.doesNotMatch(cpp,/ensure_tmp_font_loaded/);
 /* the setter rows live in UnityTextSetters.h (shared with the Switch guest scan); an Input row is hooked read-only */
 assert.match(read('native/megulithook/UnityTextSetters.h'),/"UnityEngine\.UIElements", "TextField", "set_value", 1, Input, nullptr\}/);
 assert.match(cpp,/case UnityTextSetters::Input:[^\n]*\n\s*return \{r\.assembly, r\.ns, r\.klass, r\.name, r\.argc, 2, nullptr, false\};/);
 assert.match(cpp,/"FairyGUI", "TextField", "set_text", 1, 2, fairygui_text, false\}/);
 const bridge=read('native/HookBridge.cs');
 assert.doesNotMatch(bridge,/UseUnityFont|UnityFontDir|unity-font/);
 assert.match(bridge,/Luna_SettingsEx\(Pid,HideWaitMs,0,false,"",0,false,false,false,1,false,""\)/);
 assert.equal(fs.existsSync(path.join(__dirname,'..','core','unity-font.cjs')),false);
 assert.match(read('native/unitytext/Build-UnityText.ps1'),/MeguLitUnityText\.Families\.cs/);
});

/* An older MeguLit downloaded LunaTranslator's TMP fonts and had the reader actions unityFontStatus / unityFontDownload. What can be
   left of that on a player's machine loads without error and changes nothing: stray keys in the settings file, in a profile layer
   read from disk and in shared / Seed settings are dropped; the font folder cache\unity-font stays where it is (the cleaner keeps
   it as before) and nothing reads it; no page still sends the two actions, and one that did gets the reader's ordinary
   unknown-action answer, not a crash. */
test('leftovers of the removed Unity font download are ignored on load',async()=>{
 const legacy={unityFont:true,unityFontDir:'C:/old/cache/unity-font/x64',skipUnityFont:true,needUnityFont:true};
 const v4=require('../core/v4-config.cjs').cleanV4(legacy);
 assert.deepEqual(v4,require('../core/v4-config.cjs').cleanV4({}),'the settings file keeps its defaults');
 assert.deepEqual(Profiles.known({...legacy,draw:{unityFont:true,unityComponents:['ngui']}}),{draw:{unityComponents:['ngui']}});
 const shared=D.clean({...legacy,draw:{unityFont:true,unityFontDir:'x'}});
 assert.deepEqual(shared.value,{});
 assert.deepEqual(shared.rejected.sort(),['draw.unityFont','draw.unityFontDir','needUnityFont','skipUnityFont','unityFont','unityFontDir']);
 assert.match(read('services/tools-cache.cjs'),/'cache\/unity-font'/);
 const pages=fs.readdirSync(path.join(__dirname,'..','web')).filter(f=>/\.(js|html)$/.test(f));
 for(const f of pages)assert.doesNotMatch(read('web/'+f),/unityFont(Status|Download)/,f);
 const {Reader}=require('../services/reader.cjs');
 await assert.rejects(Reader.prototype.v4.call({runtime:{config:()=>require('../core/v4-config.cjs').defaults}},'unityFontStatus',{}),/UNKNOWN_LEARNING_ACTION/);
 assert.match(read('services/reader.cjs'),/case 'v4':try\{reply\('v4Deliver',r\.id,await this\.v4\([^]*?catch\(e\)\{reply\('v4Deliver',r\.id,null,e\.message\);\}/);
});
