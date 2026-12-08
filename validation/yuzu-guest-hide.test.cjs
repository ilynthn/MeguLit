// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 yuzu, ときめきメモリアル Girl's Side 4th Heart（心跳回忆 女生版4）: in hide mode the game's own text stayed on screen. The user's log had
   "thread 0100B0100E26C000 BQXN2@817E7DA8:JIT:YUZU embed=False": the LunaHook yuzu hook was read-only, and the GDI / glyph / GPU
   hide layers on the emulator never see text the game draws inside the emulated machine. The dialogue setters listed in
   native/megulithook/YuzuGuestText.h are now write-back streams whose blanked answer is laid over the guest string in place
   (selftest/yuzuguest.cpp replays the user's line on that code). This test checks the wiring the self-test cannot see: the build
   ships the changed engine file, only listed hooks are armed, and the bridge never asks a translation for such a stream. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');

test('64 位钩子构建用改过的 yuzu 引擎文件，自测进 CI', () => {
 const build=read('native/megulithook/build-x64.cmd');
 assert.match(build,/copy \/y "%~dp0YuzuEngine\.cpp" "[^"]*\\emulators\\yuzu\.cpp"/);
 assert.match(build,/for %%F in \(YuzuGuestText\.h GuestText\.h GuestTextHook\.h[^)]*\) do copy \/y "%~dp0%%F" "[^"]*\\emulators\\%%F"/);
 const ci=JSON.parse(read('native/native-builds.json')).filter(b=>b.ci).flatMap(b=>b.selftests);
 assert.ok(ci.includes('native/megulithook/selftest/run-yuzuguest.cmd'),'the guest-string replay runs on CI');
 assert.ok(ci.includes('native/megulithook/selftest/run-guesttext.cmd'),'the write-back state (GuestText.h Session) self-test runs on CI');
 assert.match(read('native/megulithook/GuestText.h'),/#include "YuzuGuestText\.h"/);
 assert.doesNotMatch(read('native/megulithook/YuzuGuestText.h'),/class Ledger/,'one owner of the address -> original map: GuestText.h');
});

test('表里的台词 setter 是可写回的 IL2CPP 字符串对象；重读还原、关隐藏和断开全还原', () => {
 const engine=read('native/megulithook/YuzuEngine.cpp'),glue=read('native/megulithook/GuestTextHook.h');
 assert.match(engine,/#include "YuzuGuestText\.h"/);
 /* the reader of a listed setter is taken from the table and proven before use; its rows are System.String object rows */
 assert.match(engine,/if \(!title \|\| !row\.second\.hookfunc \|\| !\(row\.second\.type & CODEC_UTF16\) \|\| !MeguLitYuzu::Writable\(\*title, row\.first\)\)\s*continue;\s*if \(ProvesObject\(row\.second\.hookfunc\)\)\s*listedReader = row\.second\.hookfunc;/);
 assert.match(engine,/return row->second\.hookfunc == unityReader \|\| row->second\.hookfunc == listedReader;/);
 /* a hook that came in after the boot: the title from the emulator's own log, the boot log call still wins */
 assert.match(engine,/if \(game_info\.id\)\s*return game_info\.id;[\s\S]*?MeguLitYuzu::TitleFromEmulatorLog\(exe, appData, created\)/);
 assert.match(engine,/if \(ObjectRow\(em_address\) \|\| GuestDirect\(op\.type, op\.hookfunc != nullptr\)\)\s*GuestArm\(hpinternal\);/);
 assert.match(engine,/if \(row == emfunctionhooks\.end\(\) \|\| !RowOfRunningTitle\(row->second\)\)\s*return false;/,'write-back only while the running title is one of the row\'s, asked per call');
 /* the shared glue (GuestTextHook.h): a blanked line read again gets its text back first; hide off and MeguLit going away give everything back */
 assert.match(glue,/if \(GuestLocate\(context, hp, s\) && guestText\.Read\(thread, hp->emu_addr, GuestStream\(hp, \*split\), s, text\)\)/);
 assert.match(glue,/if \(!check_embed_able\(stream\.second\)\)\s*off\.push_back\(stream\.first\);/,'hide off: the bridge switches the stream off and its text comes back');
 assert.match(engine,/void MeguLitYuzuBeforeDetach\(\)\s*\{\s*GuestBeforeDetach\(\);\s*\}/);
 assert.match(read('native/megulithook/main.cc'),/MeguLitUiHideBeforeDetach\(\);[^\n]*\r?\n#ifdef _WIN64\r?\n\s*MeguLitYuzuBeforeDetach\(\);/,'MeguLit going away gives every line back before the hooks come off');
 assert.equal((engine.match(/\|= EMBED_ABLE|embed_fun =/g)||[]).length,0,'the engine file itself never sets the flag');
 assert.equal((glue.match(/\|= EMBED_ABLE/g)||[]).length,1,'GuestArm is the one place that makes an emulator hook writable');
 const table=read('native/megulithook/YuzuGuestText.h').match(/static const GuestString table\[\] = \{([\s\S]*?)\};/)[1];
 const rows=[...table.matchAll(/\{(0x[0-9A-Fa-f]+)ull, (0x[0-9A-Fa-f]+), (\d), (\d)\}/g)].map(m=>[m[1],m[2].toLowerCase(),+m[3],+m[4]]);
 assert.deepEqual(rows,[['0x0100B0100E26C000','0x817e7da8',2,0],['0x0100B0100E26C000','0x8154c5e0',2,0]],'GS4 dialogue setters only');
});

test('嵌入翻译模式下 yuzu 流直接回空白版，不等译文', () => {
 const bridge=read('native/HookBridge.cs');
 assert.match(bridge,/static bool GuestText\(string code\)\{string c=code\?\?"";return c\.EndsWith\(":JIT:YUZU",StringComparison\.Ordinal\)/);
 assert.match(bridge,/static bool AnswersLater\(string code\)\{return TranslateMode&&!Printer\(code\)&&!UnitySetter\(code\)&&!GuestText\(code\);\}/);
 assert.match(bridge,/if\(!GuestTextSelfTest\(\)\)\{Console\.Error\.WriteLine\(/,'part of HookBridge --self-test');
});
