// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-16 (どすこい！女雪相撲 体験版, Liar-soft CodeX): the engine keeps every glyph it has rasterised. The per-line glyph hide only
   blanks glyphs the engine asks for while their line is pushed, so a glyph first drawn before that (the first lines, a name, a menu)
   stayed visible in every later line: on the hidden desktop the 3rd, 15th and 30th lines still showed 「や、」「だ」「あたしさ」.
   With hide.glyphFontBlank (the dialogue font's pixel size) the bridge has the font DLL serve every glyph of that size blank while
   replacement is on, so the engine only ever caches blank dialogue glyphs. The DLL side is replayed by
   native/fontprobe/selftest/hidehost.cpp (run-hide.cmd, CI native self-tests); this checks the key, the bridge and the DLL keep using it. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const P=require('../core/profiles/index.cjs'),{HookNative}=require('../core/hook-native.cjs');
const bp=p=>HookNative.prototype.bridgeProfile.call({profile:p});
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');

test('hide.glyphFontBlank is off in the kernel and reaches HookBridge only as a whole pixel size',()=>{
 for(const p of [P.profileFor({}),P.profileFor({engine:'codexrscript',exe:'D:/x/F1722_.exe',title:'t'}),P.profileFor({engine:'bgi',exe:'D:/x/BGI.exe',title:'b'})]){
  assert.equal(p.hide.glyphFontBlank,null);assert.equal('glyphFontBlank' in bp(p),false);}
 assert.equal(bp({hide:{glyphFontBlank:24}}).glyphFontBlank,24);
 for(const v of ['24',24.5,0,500,true])assert.equal('glyphFontBlank' in bp({hide:{glyphFontBlank:v}}),false,String(v));
 const D=require('../core/profiles/domains.cjs');
 assert.deepEqual(D.clean({hide:{glyphFontBlank:24}},{layer:'game'}).value,{hide:{glyphFontBlank:24}});
 assert.equal(D.clean({hide:{glyphFontBlank:'24'}},{layer:'game'}).value.hide?.glyphFontBlank,undefined,'a string is dropped');});

test('the bridge sends FONTBLANK while replacement is on and FONTBLANK off otherwise',()=>{
 const cs=read('native/HookBridge.cs');
 assert.ok(cs.includes('ProfileGlyphFontBlank=d!=null&&d.TryGetValue("glyphFontBlank",out fv)?GlyphFontBlankFont(fv):"";'),'read from the bridge profile');
 assert.ok(cs.includes('string want=GlyphFontBlankLine(ProfileGlyphFontBlank,ReplacementEnabled&&!SafeMode);if(want!=fontBlank){fontBlank=want;try{w.WriteLine(want);}catch{}'),'kept in step on the font DLL control pipe');
 assert.ok(cs.includes('static string GlyphFontBlankLine(string font,bool replacement){return font!=""&&replacement?"FONTBLANK "+font:"FONTBLANK off";}'));
 assert.ok(cs.includes('if(!GlyphFontBlankSelfTest())'),'checked by --self-test');});

test('the font DLL blanks every glyph of that size, keeps the metrics, and its replay runs in CI',()=>{
 const c=read('native/fontprobe/FontProbe.cpp');
 /* decided before the original call and served like a line's glyph: original call first, metrics and size unchanged, only its pixels */
 assert.equal(c.split('\n if (!hide) hide = FontBlanked(dc, f, b, n, &sv);\n DWORD r = OGetGlyphOutline').length-1+c.split('\r\n if (!hide) hide = FontBlanked(dc, f, b, n, &sv);\r\n DWORD r = OGetGlyphOutline').length-1,2,'GetGlyphOutlineA and GetGlyphOutlineW');
 assert.match(c,/if \(sv\.kind == 'f'\) \{ if \(b && n\) BlankGlyph\(f, b, r < n \? r : n\); return r; \}/,'only the bytes the original call wrote, its size returned');
 assert.doesNotMatch(c,/BlankGlyph\(f, b, n\)/,'never the whole buffer');
 assert.match(c,/bool hit = k\.size == FontBlankKey\.size && \(FontBlankKey\.face\.empty\(\) \|\| FontBlankKey\.Same\(k\)\);/,'only that size');
 const h=read('native/fontprobe/selftest/hidehost.cpp');
 for(const name of ['FONTBLANK: a character in no line, that font: blank','FONTBLANK: blank glyph keeps its metrics','FONTBLANK: the same character in another size keeps its pixels','FONTBLANK off: that font is drawn again','FONTBLANK <px> without a face: that size is blank in any font','FONTBLANK: the original call\'s size is returned'])assert.ok(h.includes(name),name);
 const nb=JSON.parse(read('native/native-builds.json')).find(b=>b.name==='fontprobe');
 assert.ok(nb.ci&&nb.selftests.includes('native/fontprobe/selftest/run-hide.cmd'));});
