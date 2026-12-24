// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* BGI games of 2007 and 2019 kept their own text under MeguLit's: the engine layer knew one generation of the engine only.
   The pieces of code native/megulithook/BgiBodySig.h tells the two others by, on the real bytes of one program of each. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),header=fs.readFileSync(path.join(root,'native/megulithook/BgiBodySig.h'),'utf8');
const pattern=name=>new RegExp('\\b'+name+'\\[\\] = "([^"]+)"').exec(header)?.[1]?.split(' ');
const like=(bytes,parts)=>parts.length<=bytes.length&&parts.every((p,i)=>p==='??'||parseInt(p,16)===bytes[i]);
const builds={
 early:{
  EARLY_NODE:'6a48e8b50005008b5424388bf033c05789560489068946088b0d24b24a008d542440894e0c5289463889463c894644e8b26affff',
  EARLY_INK:'8b8c24500900008b9424000100008b44245051528d8c240c01000050',
  EARLY_LINK:'8b54244889742448897244a120b24a00',
  EARLY_FREE:'56578b7c240c8b774485f6742d538bde8b76448b433885c0',
  CLEAR_PUSH:'6a008d866c01000050e89f7efeff',
  SHOW:'508b11ff52188b0dd4e84b0050e8785e00008b07'},
 late:{
  LATE_CHAR:'89855ce3ffff898d3ce3ffff0fb70083f80e0f83',
  LATE_LINK:'8b8504e3ffff89bd04e3ffff89785c8b8500e3ffff030520',
  LATE_FREE:'538bd9578b7b5c85ff7432560f1f4000',
  CLEAR_EDX:'33d28d8e94010000e8b9a9fdff8b',
  SHOW:'508b01ff501c8b0de00e530050e804bb00008b07'}
};
for(const [build,pieces] of Object.entries(builds))test(`BGI, the ${build} generation: every piece the layer needs is recognised`,()=>{
 for(const [name,hex] of Object.entries(pieces)){
  const parts=pattern(name),bytes=Buffer.from(hex,'hex');assert.ok(parts,name);
  assert.ok(like(bytes,parts),name);
  const at=parts.findIndex(p=>p!=='??'),bad=Buffer.from(bytes);bad[at]^=1;assert.ok(!like(bad,parts),`${name}: other code is not taken for it`);
 }
});
test('BGI, the early generation: the character and the colour are read where the engine keeps them',()=>{
 const node=Buffer.from(builds.early.EARLY_NODE,'hex'),ink=Buffer.from(builds.early.EARLY_INK,'hex');
 assert.equal(node[33]-8,ink[17]-0x18,'the slot the character is read into is the one the glyph is made from');
 assert.match(header,/o\.ch = b\[node \+ 33\] - 8;/);assert.match(header,/b\[i \+ 17\] == o\.ch \+ 0x18/);
});
