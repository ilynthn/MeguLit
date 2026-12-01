// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 魔法少女ノ魔女裁判 (Unity 6 IL2CPP, Naninovel) stopped responding at start: the encyclopedia geometry looked classes up with
   LunaHook's get_class_pointer inside NaninovelChoices::Install's il2cpp thread attachment. That lookup attaches and detaches
   the calling thread (AutoThread), so the attachment's own detach was the second one: an access violation in
   il2cpp_thread_detach, the Unity engine counted as not matched, generic kernel32 / GDI hooks on every string call of the game.
   The behaviour is checked natively (native/megulithook/selftest/naninovelchoices.cpp, run by run-naninovel.cmd in CI); this
   keeps CI running it and keeps the class lookups out of the attached scope and off Unity's main thread. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');

test('CI runs the Naninovel choice and catalog self-test',()=>{
 const builds=JSON.parse(read('native/native-builds.json'));
 assert.ok(builds.find(n=>n.ci===true&&n.selftests.includes('native/megulithook/selftest/run-naninovel.cmd')),'a CI build entry runs run-naninovel.cmd');
 assert.match(read('native/megulithook/selftest/naninovelchoices.cpp'),/FAIL Naninovel catalog install detached the attached il2cpp thread/);
 assert.match(read('native/megulithook/selftest/naninovelchoices.cpp'),/FAIL catalog canvas callback detached Unity's main thread from il2cpp/);
});

test('the catalog never uses the attaching class lookup',()=>{
 const catalog=read('native/megulithook/NaninovelCatalogGeometry.h');
 assert.doesNotMatch(catalog,/\bClass\(/,'Catalog runs inside the attachment (Install) and on Unity\'s main thread (Tick): Lookup only');
 assert.match(read('native/megulithook/NaninovelChoiceGeometry.h'),/\*scroll=Class\("UnityEngine\.UI","UnityEngine\.UI","ScrollRect"\)/,'resolved in Classes, before the attachment');
});
