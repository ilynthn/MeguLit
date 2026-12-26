// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-26: a Direct3D 9 game flashed black about once a second while nobody touched it. MeguLitDump, inside the game, had it paint itself
   (PrintWindow) to see which picture is up. Nothing in that DLL may ask the game for a picture: it copies what is on the screen or skips the round.
   The native self-test (native/runtimedump/selftest, case Cg) counts such requests in a window of its own; this keeps them out of the source. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..','native','runtimedump');
const ASKS=/\b(PrintWindow|WM_PRINT(?:CLIENT)?|WM_PAINT|RedrawWindow|InvalidateRect|InvalidateRgn|UpdateWindow|PW_RENDERFULLCONTENT|PRF_CLIENT)\b/g;
test('the dump DLL never asks the game to paint',()=>{
 const files=fs.readdirSync(root,{recursive:true}).map(String).filter(f=>/\.(?:cpp|c|h)$/.test(f)&&!/^selftest[\\/]/.test(f));
 assert.ok(files.some(f=>/Cg\.cpp$/.test(f))&&files.includes('RuntimeDump.cpp'));
 const found=files.flatMap(f=>[...fs.readFileSync(path.join(root,f),'utf8').matchAll(ASKS)].map(m=>f+': '+m[0]));
 assert.deepEqual(found,[]);});
