// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-15 沙耶の唄（沙耶之歌）, Nitroplus system.dll: with 隐藏游戏原文 on, the game still drew its own dialogue under the reader's
   line, with the Chinese patch and with the Japanese script restored alike. The engine layer now leaves the dialogue undrawn at the
   runtime's glyph routine (native/megulithook/NitroDraw.h, docs/engine-nitroplus-draw.md). This test pins:
   - only the calibrated PAK release requests hiding. Other Nitroplus builds leave the game in charge.
   - the hide follows the user's switch: while MeguLit does not hide the game's text (read mode, Alt+H, calibration) the mask is 0;
   - the native side: checkengine arms NitroDraw, both hook builds copy it, CI runs its self-test (synthetic signature and
     call sites, the hide gate, the control line). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const Profiles=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs'),{HookNative}=require('../core/hook-native.cjs');
const SAYA='d3c47ed8b085fbfb51390d37a0a3f5a476364d13de7a852c20aee0ec4b81c8a1';/* The Seed/nitropak/saya-no-uta-jp/versions */

test('沙耶の唄 asks its engine layer to leave the dialogue undrawn; the kernel default stays off',()=>{
 assert.equal(require('../core/profiles/defaults.cjs').draw.sourceHide,0);
 const saya=Profiles.profileFor({exeSha256:SAYA,exe:'saya.exe'});
 assert.equal(saya.engine,'nitroplus');
 assert.equal(saya.draw.sourceHide,1);
 assert.match(ED.krkrControlText(ED.settings(saya)).split(/\r?\n/)[0],/ srcHide=1(\s|$)/);
 for(const input of [{exe:'saya.exe',exeSha256:'a'.repeat(64)},{engine:'nitroplus'},{engine:'nitropak'}]){
  const p=Profiles.profileFor(input);
  assert.equal(p.draw.sourceHide,0);
  assert.doesNotMatch(ED.krkrControlText(ED.settings(p)),/ srcHide=1\b/);
 }
 for(const engine of ['siglus','reallive','kirikiri','nscripter'])assert.equal(Profiles.profileFor({engine}).draw.sourceHide,0,engine);
});

test('the mask reaches the game only while MeguLit hides the game text',()=>{
 const saya=Profiles.profileFor({exeSha256:SAYA,exe:'saya.exe'}),want=s=>HookNative.prototype.sourceHideWanted.call(s,saya);
 const active={enabled:true,hidingWanted:true,scriptCodepage:936,originalText:{kind:'original',drawComplete:true,drawLine(){}}};
 assert.equal(want(active),1);
 assert.equal(want({...active,originalText:null}),0);
 assert.equal(want({...active,hidingWanted:false}),0);
 assert.equal(want({...active,scriptCodepage:undefined}),0);
 assert.equal(want({...active,preflight:true}),0);
 assert.equal(want({...active,scriptCodepage:932}),0);
 assert.equal(want({...active,scriptCodepage:932,originalText:{kind:'patch',drawComplete:true,drawLine(){}}}),1);
 assert.equal(want({enabled:false}),0);
 assert.equal(want({enabled:false,preflight:true}),0);
});

test('the hook arms the Nitroplus glyph routine and CI runs its self-test',()=>{
 assert.match(read('native/megulithook/enginecontrol.cpp'),/#include "NitroDraw\.h"[\s\S]*NitroDraw::Arm\(\);/);
 for(const f of ['build-x86.cmd','build-x64.cmd'])assert.match(read('native/megulithook/'+f),/NitroDraw\.h NitroDrawSig\.h|NitroDraw\.h.*NitroDrawSig\.h/,f);
 const font=JSON.parse(read('native/native-builds.json')).find(b=>b.name==='fontprobe');
 assert.ok(font.ci&&font.selftests.includes('native/megulithook/selftest/run-nitrodraw.cmd'));
 const sig=read('native/megulithook/NitroDrawSig.h');
 assert.match(sig,/srcHide/);assert.match(read('native/megulithook/NitroDraw.h'),/a\[NitroDrawSig::ArgChar\] = \(DWORD\)\(uintptr_t\)Space/);
});

test('the Nitroplus self-test can be built without a machine-specific toolchain path',()=>{
 const script=read('native/megulithook/selftest/run-nitrodraw.cmd');
 assert.equal(/[a-z]:[\\/]/i.test(script),false,'use MEGULIT_VS instead of an absolute path');
 assert.match(script,/%MEGULIT_VS%/);
});

test('the Nitroplus fixture is valid UTF-8',()=>{
 const fixture=fs.readFileSync(path.join(root,'native/megulithook/selftest/nitrodraw-snippets.h'));
 new TextDecoder('utf-8',{fatal:true}).decode(fixture);
});
