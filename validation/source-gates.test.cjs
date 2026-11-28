// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const G=require('../core/source-gates.cjs'),{HookNative}=require('../core/hook-native.cjs');
const D=require('../core/danganronpa-pc-source.cjs'),I=require('../core/unity-il2cpp-source.cjs'),K=require('../core/unity-kemco-source.cjs'),A=require('../core/artemis-session.cjs');
// The inline chains the three HookNative boundaries carried before the registry.
const oldSource=(h,m)=>D.shouldBlock(h,m)||I.shouldBlock(h.textPath,m,h.target)||K.shouldBlock(h.textPath,m,h.target)||A.shouldBlock(h.textPath,m,h.target,undefined,h.wanted!==false);
const oldEmit=(h,authority,origin)=>D.shouldBlock(h,authority,origin)||I.shouldBlock(h.textPath,authority||{origin},h.target)||K.shouldBlock(h.textPath,authority,h.target)||A.shouldBlock(h.textPath,authority,h.target,origin,h.wanted!==false);
const origins=[undefined,'live','history',D.ORIGIN,'unity-il2cpp','artemis-lua-input'];
const paths=[undefined,{},{blockSource:()=>true,blockIl2CppSource:()=>false},{blockSource:()=>false,blockIl2CppSource:()=>true},{blockSource(){throw Error('x');},blockIl2CppSource(){throw Error('x');}}];
function* cases(){for(const textPath of paths)for(const wanted of [true,false])for(const o of origins)for(const m of [undefined,null,{origin:o,sourceName:'x'}])yield {h:{textPath,wanted,target:{pid:1,started:'1'},serial:1},m,o};}
test('the registry blocks exactly what the old inline chains blocked',()=>{
 let n=0,blocked=0;
 for(const {h,m,o} of cases()){
  assert.equal(G.blocks(h,m),oldSource(h,m),`source ${JSON.stringify({m,o,wanted:h.wanted})}`);
  assert.equal(G.blocks(h,m,o),oldEmit(h,m,o),`emit ${JSON.stringify({m,o,wanted:h.wanted})}`);
  n++;if(G.blocks(h,m,o))blocked++;
 }
 assert.ok(n>100&&blocked>0&&blocked<n,'the matrix covers both outcomes');
});
test('every source boundary asks the registry instead of naming engines',()=>{
 for(const method of ['source','deliverSource','emitSource']){
  const body=HookNative.prototype[method].toString();
  const args=method==='source'?'this,m,undefined,require':'this,authority,origin,require';
  assert.equal(body.split(`if(require('./source-gates.cjs').blocks(${args}))return;`).length,2,method);
  assert.doesNotMatch(body,/shouldBlock/,method);
 }
 assert.equal(G.GATES.length,4);
});
test('gates load engine modules through the caller, so a module swapped inside hook-native reaches its gate',()=>{
 const seen=[],load=name=>{seen.push(name);return name==='./artemis-session.cjs'?{shouldBlock:()=>true}:{shouldBlock:()=>false};};
 assert.equal(G.blocks({},{origin:'live'},'live',load),true);
 assert.deepEqual(seen,G.GATES.map(([name])=>name));
});
test('each gate receives the arguments its engine expects',()=>{
 for(const wanted of [true,false])for(const m of [undefined,{origin:'o'}])for(const origin of [undefined,'artemis-lua-input']){
  const h={textPath:{},target:{},wanted},got=[],load=name=>({shouldBlock:(...a)=>{got.push([name,...a]);return false;}});
  assert.equal(G.blocks(h,m,origin,load),false);
  assert.deepEqual(got,[['./danganronpa-pc-source.cjs',h,m,origin],['./unity-il2cpp-source.cjs',h.textPath,m||{origin},h.target],
   ['./unity-kemco-source.cjs',h.textPath,m,h.target],['./artemis-session.cjs',h.textPath,m,h.target,origin,wanted]]);
 }
});
