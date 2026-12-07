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
 assert.match(build,/copy \/y "%~dp0YuzuGuestText\.h" "[^"]*\\emulators\\YuzuGuestText\.h"/);
 assert.match(build,/copy \/y "%~dp0GuestText\.h" "[^"]*\\emulators\\GuestText\.h"/);
 const ci=JSON.parse(read('native/native-builds.json')).filter(b=>b.ci).flatMap(b=>b.selftests);
 assert.ok(ci.includes('native/megulithook/selftest/run-yuzuguest.cmd'),'the guest-string replay runs on CI');
 assert.ok(ci.includes('native/megulithook/selftest/run-guesttext.cmd'),'the write-back state (GuestText.h Session) self-test runs on CI');
});

test('只有表里的台词钩子可写回，别的 yuzu 钩子照旧只读', () => {
 const engine=read('native/megulithook/YuzuEngine.cpp');
 assert.match(engine,/#include "GuestText\.h"/);
 assert.match(read('native/megulithook/GuestText.h'),/#include "YuzuGuestText\.h"/);
 const arm=engine.match(/if \(\(op\.type & CODEC_UTF16\) && op\.hookfunc && ListedRowTitle\(op, em_address\)\)\s*\{\s*hpinternal\.type \|= EMBED_ABLE;\s*hpinternal\.embed_fun = ListedEmbed;\s*KeepListed\(em_address, op\.hookfunc, op\.filterfun\);\s*hpinternal\.text_fun = ListedRead;\s*hpinternal\.filter_fun = ListedFilter;\s*\}/);
 assert.ok(arm,'EMBED_ABLE, the embed function and the reader that gives a blanked line back only behind the table');
 /* a hook that came in after the boot: the title from the emulator's own log, the boot log call still wins; the log is written late,
    so an unknown title is asked again (at most every 2 s) and a listed hook writes from the first call that knows it */
 assert.match(engine,/bool ListedRowTitle\(const emfuncinfo &op, uint32_t em\)[\s\S]*?MeguLitYuzu::Writable\(\*one, em\)/);
 assert.match(engine,/if \(askedAt && now - askedAt < 2000\)\s*return 0;/);
 assert.match(engine,/bool ListedSpan\([^)]*\)\s*\{\s*auto guest = MeguLitYuzu::Writable\(CurrentTitle\(\), hp->emu_addr\);\s*if \(!guest\)\s*return false;/,'no write until the running title is known');
 assert.match(engine,/if \(game_info\.id\)\s*return game_info\.id;[\s\S]*?MeguLitYuzu::TitleFromEmulatorLog\(exe, appData, created\)/);
 assert.match(engine,/void ListedRead\([^)]*\)\s*\{[\s\S]*?if \(ListedSpan\(context, hp, s\) && Guest\.Read\(thread, hp->emu_addr, hp->emu_addr, s, text\)\)/,'a blanked line read again gets its text back before the hook reads it (GuestText.h Session, one owner)');
 assert.match(engine,/Guest\.Dropped\(GetCurrentThreadId\(\), hp->emu_addr\);[\s\S]*?if \(!Guest\.Sent\(/,'a line the filter drops is blanked again, the line that went out is kept for the answer');
 assert.match(engine,/if \(!check_embed_able\(s\.second\)\)\s*off\.push_back\(s\.first\);[\s\S]*?n \+= Guest\.Restore\(key\);/,'hide off gives the stream its lines back');
 assert.match(engine,/if \(Detaching\)[\s\S]*?Guest\.RestoreAll\(\)/,'MeguLit going away gives every line back');
 assert.doesNotMatch(read('native/megulithook/YuzuGuestText.h'),/class Ledger/,'one owner of the address -> original map: GuestText.h');
 assert.match(read('native/megulithook/main.cc'),/MeguLitUiHideBeforeDetach\(\);[^\n]*\r?\n#ifdef _WIN64\r?\n\s*MeguLitYuzuBeforeDetach\(\);/,'MeguLit going away gives every line back before the hooks come off');
 assert.equal((engine.match(/\|= EMBED_ABLE|embed_fun =/g)||[]).length,2,'no other place makes a yuzu hook writable');
 const table=read('native/megulithook/YuzuGuestText.h').match(/static const GuestString table\[\] = \{([\s\S]*?)\};/)[1];
 const rows=[...table.matchAll(/\{(0x[0-9A-Fa-f]+)ull, (0x[0-9A-Fa-f]+), (\d), (\d)\}/g)].map(m=>[m[1],m[2].toLowerCase(),+m[3],+m[4]]);
 assert.deepEqual(rows,[['0x0100B0100E26C000','0x817e7da8',2,0],['0x0100B0100E26C000','0x8154c5e0',2,0]],'GS4 dialogue setters only');
});

test('嵌入翻译模式下 yuzu 流直接回空白版，不等译文', () => {
 const bridge=read('native/HookBridge.cs');
 assert.match(bridge,/static bool GuestText\(string code\)\{return \(code\?\?""\)\.EndsWith\(":JIT:YUZU",StringComparison\.Ordinal\);\}/);
 assert.match(bridge,/static bool AnswersLater\(string code\)\{return TranslateMode&&!Printer\(code\)&&!UnitySetter\(code\)&&!GuestText\(code\);\}/);
 assert.match(bridge,/if\(!GuestTextSelfTest\(\)\)\{Console\.Error\.WriteLine\(/,'part of HookBridge --self-test');
});
