// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-01 星空鉄道とシロの旅（星空列车与白的旅行）, Unity IL2CPP 32-bit: the dialogue was hidden by writing replacement text
   into UnityEngine.UI.Text, or not at all. With draw.unityUiHide (only this game's Seed) the hook DLL reads "unityUiHide=1"
   from the draw control file and draws the switched-on stream at CanvasRenderer alpha 0 instead (native/megulithook/Il2cppUiHide.h).
   Every other game's control file and native path stay exactly as they were. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs');
const SHA='515f47e498f7094c1345612b7d0d8e152a1b6d6e5cef59ba8589a8a2cdc3c1c9';
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const hoshizora=()=>Profiles.profileFor({engine:'unity',exe:'星空列车与白的旅行.exe',exeSha256:SHA});
function recorder(){const t={writes:[],stops:0,write(cfg,entries){this.writes.push(ED.krkrControlText(cfg,entries));},stop(){this.stops++;}};return t;}

test('星空列车的控制文件要求 DLL 以 CanvasRenderer 透明度隐藏正文', () => {
 const profile=hoshizora();
 assert.equal(Profiles.get(profile,'draw.unityUiHide',false),true);
 const t=recorder(),draw=new ED.EngineDraw({profile,transport:t});
 assert.equal(draw.active,true);
 /* draw.roles comes from the Utage engine layer; unityUiHide is the only draw key this game's Seed sets */
 assert.equal(profile.application.layers.some(layer=>layer.layer.startsWith('seed')&&layer.keys.includes('draw.roles')),false);
 assert.deepEqual(t.writes,['#cfg roles='+(profile.draw.roles?1:0)+' embed=0 zh=1 unityUiHide=1\r\n']);
 assert.equal(t.stops,0);
});

test('没有这个键的游戏：控制文件与原来逐字节相同，Unity 正文照旧写回', () => {
 /* draw.krkrNameEdge is KiriKiri's own (validation/krkr-name-edge.test.cjs) */
 for(const profile of [require('./helpers/kirikiri-seeded.cjs').seededFor('unity',{exe:'Neutral.exe'}),require('./helpers/kirikiri-seeded.cjs').seeded({exe:'Neutral.exe'})].map(p=>({...p,draw:{...p.draw,krkrNameEdge:false}}))){
  assert.equal(Profiles.get(profile,'draw.unityUiHide',false),false);
  assert.deepEqual(ED.settings(profile),{clear:false,choiceFrames:[],roles:false});
  const t=recorder(),draw=new ED.EngineDraw({profile,transport:t});
  assert.equal(draw.active,false);assert.deepEqual(t.writes,[]);assert.equal(t.stops,1);
 }
 assert.equal(ED.krkrControlText({roles:true,embed:false,zh:true},new Map()),'#cfg roles=1 embed=0 zh=1\r\n');
 const unity=read('native/megulithook/UnityEngine.cpp');
 assert.match(unity,/if \(Il2cppUiHide::Enabled\(\)\)\s*\{\s*Il2cppUiHide::Hide\([^;]*;\s*return;\s*\}\s*unity_ui_string_embed_fun\(context->argof\(hp->offset, hp\), buffer\);/,'off: the same write-back as the CSHARP_STRING path');
 assert.match(read('native/megulithook/texthook.cc'),/unity_ui_string_embed_fun\(context->argof\(hp\.offset, hp\), buff\);/);
 const hide=read('native/megulithook/Il2cppUiHide.h');
 assert.match(hide,/find\(" unityUiHide=1 "\)/);assert.match(hide,/InterlockedExchange\(&On, \(asked & 1\) && frame \? 1 : 0\)/,'nothing hides or hooks a frame until the control file asks');
});

test('隐藏只改 CanvasRenderer 透明度、记住原值并在关掉、断开、卸下时还原；两个架构都编进去', () => {
 const hide=read('native/megulithook/Il2cppUiHide.h');
 assert.doesNotMatch(hide,/"set_text"|unity_ui_string_embed_fun|_string_new/,'never writes the text');
 assert.match(hide,/"get_canvasRenderer"/);assert.match(hide,/"UnityEngine\.CanvasRenderer::GetAlpha\(\)"/);assert.match(hide,/"UnityEngine\.CanvasRenderer::SetAlpha\(System\.Single\)"/);assert.match(hide,/Find\(renderer, "get_cull", 0\)\) && \(SetMethod = Find\(renderer, "set_cull", 1\)/,'a build that stripped the alpha calls is culled instead');
 assert.match(hide,/Hidden h\{component, renderer, Keep\(component\), saved, name, line, 0\}/);
 assert.match(hide,/SetAlpha\(h\.renderer, h\.saved\)/);
 assert.match(hide,/if \(Detaching \|\| !Names\(\) \|\| !HaveStream \|\| !check_embed_able\(Stream\)\) \{ RestoreAll\(\);/);
 assert.match(read('native/megulithook/main.cc'),/ParseCommand\(hostPipe, running\);\s*(?:MeguLitArtemisBeforeDetach\(\);[^\n]*\n\s*)?MeguLitUiHideBeforeDetach\(\);/);
 assert.match(read('native/megulithook/texthook.cc'),/MeguLitEmbedTp = tp;[^\n]*\n\s*hp\.embed_fun\(context, buff, &hp\);/);
 for(const b of ['build-x86.cmd','build-x64.cmd'])assert.match(read('native/megulithook/'+b),/Il2cppDraw\.h Il2cppDrawRoles\.h Il2cppUiHide\.h/);
});
