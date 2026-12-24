// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* NeXAS: where the message window's text is drawn (tools/engine-sigs/nexas-body.cjs, the reference of the native matcher). The bytes are the
   parts of a program each that the matcher reads, at their own addresses; native/megulithook/selftest/enginebody.cpp runs the
   C++ matcher on the same ones. A build that does not match is left alone: no hook, the game draws its own text. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const B=require('../tools/engine-sigs/nexas-body.cjs'),fx=require('./fixtures/engine-sigs/nexas-body.json');
function image(s,skip=-1){
 const b=Buffer.alloc(Number(s.size)),base=Number(s.base);
 s.pieces.forEach((p,i)=>{if(i!==skip)Buffer.from(p.hex,'hex').copy(b,Number(p.va)-base);});
 return {b,base,lo:Number(s.code[0]),hi:Number(s.code[1])};
}
/* utf8-2025b (2026-12-25): its draw loads the offset +1b0 into a register before it adds it; it was not known, and the game showed its text twice */
test('every program: every place the hooks need',()=>{
 assert.equal(Object.keys(fx.snippets).length,3);
 for(const [name,s] of Object.entries(fx.snippets))assert.deepEqual(B.find(image(s)),Object.fromEntries(Object.entries(s.expect).map(([k,v])=>[k,Number(v)])),name);
});
test('one part missing: nothing is taken',()=>{
 for(const [name,s] of Object.entries(fx.snippets))s.pieces.forEach((p,i)=>assert.equal(B.find(image(s,i)),null,name+' without part '+i));
});
test('the C++ selftest runs the same bytes',()=>{
 const header=fs.readFileSync(path.join(__dirname,'..','native','megulithook','selftest','enginebody-snippets.h'),'utf8');
 for(const s of Object.values(fx.snippets))for(const p of s.pieces)assert.ok(header.includes('{'+p.va+', "'+p.hex+'"}'),p.va);
});
