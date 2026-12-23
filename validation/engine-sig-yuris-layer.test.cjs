// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* YU-RIS: the two fields of a layer object that hold the X / Y its script gave it (tools/engine-sigs/yuris-layer.cjs, the
   reference of native/megulithook/YurisBody.h Fields). The bytes are each build's CG handler from its read of X to its read
   of Y (euphoria, euphoria HD 1.474, 女装山脈, OZMAFIA!!): the fields sit at another offset in every build and are found by
   structure in all of them. In the fifth the read stands behind a "jne" and goes into another register. native/megulithook/selftest/yurisbody.cpp runs the C++ matcher on the same bytes. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const L=require('../tools/engine-sigs/yuris-layer.cjs');
const fx=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures','engine-sigs','yuris-layer.json'),'utf8'));

test('every build: the layer keeps X and Y in two neighbouring fields, wherever the build put them',()=>{
 const seen=new Set();
 assert.equal(Object.keys(fx.snippets).length,5);
 for(const [name,s] of Object.entries(fx.snippets)){
  const got=L.fields(Buffer.from(s.hex,'hex'),parseInt(s.types,16),s.x,s.y);
  assert.deepEqual(got,s.expect,name);
  assert.equal(got.y,got.x+8,name);
  seen.add(got.x);
 }
 assert.equal(seen.size,4,'four offsets in five builds: a fixed one would be wrong in most of them');
});

test('near misses give nothing: an argument never read this way, the read doubled, Y before X',()=>{
 for(const [name,s] of Object.entries(fx.snippets)){
  const code=Buffer.from(s.hex,'hex'),types=parseInt(s.types,16);
  assert.equal(L.fieldOf(code,types,9),-1,name);
  assert.equal(L.fields(Buffer.concat([code,code]),types,s.x,s.y),null,name);
  assert.equal(L.fields(code,types,s.y,s.x),null,name);
  assert.equal(L.fields(code,types+0x100,s.x,s.y),null,name+': another type table');
 }
});

test('the C++ selftest runs the same bytes',()=>{
 const header=fs.readFileSync(path.join(__dirname,'..','native','megulithook','selftest','yurisbody-snippets.h'),'utf8');
 for(const [name,s] of Object.entries(fx.snippets))
  assert.ok(header.includes('{"'+name+'", '+s.types+', '+s.x+', '+s.y+', '+s.expect.x+', '+s.expect.y+', "'+s.hex+'"}'),name);
});
