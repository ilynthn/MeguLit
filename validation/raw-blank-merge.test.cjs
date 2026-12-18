// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-15 engine embed (hide.rawBlank): a LunaHook write-back hook that writes its line straight into the engine's string
   (EMBED_AFTER_NEW / EMBED_AFTER_OVERWRITE) got back the line after its own filter, blank. Whatever the filter took out (Liar-soft
   codeX ^d waits and ^n line breaks, FVP [x|y] ruby) was gone from the engine's string, so the hidden line lost its waits, line
   breaks and layout. With hide.rawBlank the bridge marks its hidden answer and the hook merges it into the string it read before
   the filter. The merge itself is replayed by native/megulithook/selftest/blankmerge.cpp (run-blankmerge.cmd, CI native
   self-tests; it fails with --old, the write-back as before); this checks the key, the bridge and the hook keep using it. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const P=require('../core/profiles/index.cjs'),{HookNative}=require('../core/hook-native.cjs');
const bp=p=>HookNative.prototype.bridgeProfile.call({profile:p});
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');

test('hide.rawBlank is off in the kernel and reaches HookBridge only when a layer turns it on',()=>{
 for(const p of [P.profileFor({}),P.profileFor({engine:'kirikiri',exe:'D:/x/other.exe',title:'other'}),P.profileFor({engine:'bgi',exe:'D:/x/BGI.exe',title:'b'})]){
  assert.equal(p.hide.rawBlank,false);assert.equal('rawBlank' in bp(p),false);}
 assert.equal(bp({hide:{rawBlank:true}}).rawBlank,true);
 assert.equal('rawBlank' in bp({hide:{rawBlank:'yes'}}),false,'only a real true');
 const D=require('../core/profiles/domains.cjs');
 assert.deepEqual(D.clean({hide:{rawBlank:true}}).value,{hide:{rawBlank:true}});
 assert.equal(D.clean({hide:{rawBlank:1}}).value.hide?.rawBlank,undefined,'a non-boolean value is dropped');});

test('the bridge marks only the hidden answer of a plain write-back stream, and only with the key on',()=>{
 const cs=read('native/HookBridge.cs');
 assert.match(cs,/ProfileRawBlank=d!=null&&d\.TryGetValue\("rawBlank",out av\)&&av is bool&&\(bool\)av;/);
 assert.ok(cs.includes("const char RawBlankMarker='\\uE0FF';"));
 assert.ok(cs.includes('replacement=RawBlankReply(replacement,printer,veil,MarksMode&&MarksLive());\n   replacement=SafeReply(candidate.code,text,replacement,candidate.name);\n   Luna_EmbedCallback(tp,text,replacement==text?"":replacement);'.replace(/\n/g,cs.includes('\r\n')?'\r\n':'\n')),
  'the selected stream\'s answer is marked before the code-page guard and written as the guard returns it');
 assert.ok(cs.includes('bool raw=!String.IsNullOrEmpty(reply)&&reply[0]==RawBlankMarker;string body=raw?reply.Substring(1):reply;string safe=EmbedTextPolicy.GuardWrite(code,Codepage,text,body,out why);'),'the guard checks the answer under the marker');
 assert.ok(cs.includes('return raw&&safe.Length>0&&safe==body&&safe!=text?RawBlankMarker+safe:safe;'),'a refused answer loses the marker with it');
 assert.ok(cs.includes('SafeReply(sjis,"あいう",RawBlankReply("这这这",false,false,false),"self-test")!=""'),'--self-test: an unwritable marked answer is refused');
 assert.ok(cs.includes('if(!RawBlankSelfTest())'),'checked by --self-test');});

test('the hook takes the marker off every answer and merges only into the string it read before the filter',()=>{
 const h=read('native/megulithook/MeguLitBlankMerge.h'),e=read('native/megulithook/embed_util.cc'),t=read('native/megulithook/texthook.cc');
 assert.ok(h.includes('const wchar_t Marker = 0xE0FF;'),'the same marker as the bridge');
 assert.match(e,/if \(!translate\.empty\(\) && translate\[0\] == MeguLitBlankMerge::Marker\)\s*\{\s*translate\.erase\(0, 1\);/,'taken off before any write path');
 assert.ok(e.indexOf('translate[0] == MeguLitBlankMerge::Marker')<e.indexOf('strReplace(translate, L"\\n", hp.lineSeparator);'),'before the line separator goes back in');
 assert.match(e,/if \(buff->size == raw\.bytes\.size\(\)\)\s*raw\.exact = true;/,'the merged line keeps the engine string\'s byte length, else the answer as before');
 assert.ok(t.indexOf('raw.bytes.assign((const char *)buff.data, buff.size);')<t.indexOf('commonfilter(&buff, &hp);'),'the snapshot is taken before any filter');
 assert.match(t,/if \(MeguLitBlankMerge::Snapshot\(\)\.exact\)\s*memcpy\(\(void \*\)lpDataIn, buff\.data, buff\.size\);/,'overwrite in place without upstream\'s cut');
 assert.match(h,/inline bool Wanted\(bool embedAble, bool direct, bool hasFilter, bool hasTextFun, bool hasEmbedFun, bool usingString\)\s*\{\s*return embedAble && direct && hasFilter && !hasTextFun && !hasEmbedFun && usingString;/,'only hooks whose own string the engine draws from');
 for(const f of ['build-x86.cmd','build-x64.cmd']){const b=read('native/megulithook/'+f);
  assert.match(b,/copy \/y "%~dp0MeguLitBlankMerge\.h" "%MEGULIT_HOOK_TREE%\\src\\src\\NativeImpl\\LunaHook\\LunaHook\\MeguLitBlankMerge\.h" >nul \|\| exit \/b 1/,f+': next to texthook.cc and embed_util.cc');
  const build=b.search(/^cmake -S /m);assert.ok(build>0&&b.indexOf('MeguLitBlankMerge.h" >nul')<build,f+': before the build');}});

test('the merge replay runs in CI and must fail with the old write-back',()=>{
 const nb=JSON.parse(read('native/native-builds.json')).find(b=>b.name==='fontprobe');
 assert.ok(nb.ci&&nb.selftests.includes('native/megulithook/selftest/run-blankmerge.cmd'));
 const r=read('native/megulithook/selftest/run-blankmerge.cmd');
 assert.match(r,/host\.exe" --old >nul\r?\nif not errorlevel 1 \(echo FAIL/,'the replay fails on the write-back as before');
 const c=read('native/megulithook/selftest/blankmerge.cpp');
 for(const name of ['CodeX: the wait code stays in the engine\'s string','CodeX: the line break and page codes stay','FVP: the ruby markup stays','a filter that rewrites a code is not merged','an answer that is not a blank copy is never merged'])assert.ok(c.includes(name),name);});
