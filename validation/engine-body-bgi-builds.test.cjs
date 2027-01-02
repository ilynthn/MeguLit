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
  ROWS_NODE:'6a48e8dd1d05008b4c24408be833f68d442430897500894d04897508',
  ROWS_INK:'8bbc24640d00008b4c2440578b42308d9424bc01000050518d8424f40000',
  ROWS_LINK:'89ac24c8000000896a44a120b24a00',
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
test('BGI, the early generation: a message window laid out by a function of its own is followed too',()=>{
 const node=Buffer.from(builds.early.ROWS_NODE,'hex'),ink=Buffer.from(builds.early.ROWS_INK,'hex');
 assert.equal(node[18]+0x10,ink[10],'the slot the character is read into is the one the glyph is made from');
 assert.match(header,/o\.link2 = last \+ 7; o\.ch2 = b\[rows \+ 18\] - 4; o\.color2 = \(int\)U32\(b \+ i \+ 3\) - 0x14;/);
 const body=fs.readFileSync(path.join(root,'native/megulithook/BgiBody.h'),'utf8');
 assert.match(body,/MH_CreateHook\(rows, \(void \*\)RowsGate, &RowsOriginal\)/);
});
/* 2026-12-25 (穢翼のユースティア, the build of 2011, live): the layer knew the build and hid nothing, because the screen's size stands elsewhere in it */
const y2011={shown:'8b410885c074198b410485c0741281b998000000000100007306b801000000c333c0c3',update:'8b4914e99841ffff',list:'83ec2c535556578bf9897c24108b47308b4f343bc10f8d920300008b4f448b74244483c1185156e8b437feff83c40885'};
test('BGI, the build of 2011: the screen is read where this build keeps it, elsewhere where it always was',()=>{
 const B=require('../tools/engine-sigs/bgi-body.cjs'),code=Buffer.alloc(0x1200,0xcc),update=0x1000,list=0x100;
 Buffer.from(y2011.update,'hex').copy(code,update);code.writeInt32LE(list-(update+8),update+4);Buffer.from(y2011.list,'hex').copy(code,list);
 assert.equal(B.screen(code,update),0x44);
 code[list+Buffer.from(y2011.list,'hex').indexOf(Buffer.from('83c118','hex'))]=0x90;assert.equal(B.screen(code,update),0x54);
});
test('BGI, the early generation: the window is asked for its visibility in fewer words',()=>{
 const B=require('../tools/engine-sigs/bgi-body.cjs'),code=Buffer.alloc(0x200,0xcc);Buffer.from(y2011.shown,'hex').copy(code,0x40);
 assert.deepEqual(B.shown(code),{at:0x40,seen:[8,4,-1,0x98,-1]});
 Buffer.from(y2011.shown,'hex').copy(code,0x100);assert.equal(B.shown(code),null,'two places: neither');
});
test('BGI, the other generations: nothing is written back into the text while the layer hides the picture of it',()=>{
 assert.match(fs.readFileSync(path.join(root,'native/megulithook/BgiDraw.h'),'utf8'),/if\(BgiBody::Own\)EngineBody::KeepText=BgiBody::Hide\?"BGI":nullptr;/,'blanks written into the text would be laid out as the line: one glyph, and blanks when the text is given back');
});
test('BGI, the other generations: the GDI hide stands down too, the backlog is made of the same glyphs',()=>{
 assert.match(fs.readFileSync(path.join(root,'native/megulithook/BgiDraw.h'),'utf8'),/if\(BgiBody::Own&&BgiBody::Hide\)MeguLitGdiHide::EngineHides=true;/,'characters of the lines are missing in the backlog otherwise');
});

/* 2026-12-31, サクラノ詩（樱之诗）: 薄紅 with the game's うすくれない over it was read うすべに. A node has the word only; the reading is in the engine's list,
   and the layer said the word itself as its reading. The walk over that list and the call that names it, on the real bytes of four programs */
const lists={
 '1.647':{walk:'558bec53568b702433db85f6741e8bff8b065057e84ea3070083c4083bc77505395e20740d8b762485f675e4',call:'8d44244850b804235700',list:0x572304},
 2015:{walk:'558bec53568b702433db85f6741e8bff8b065057e837f9060083c4083bc77505395e20740d8b762485f675e4',call:'8d44244850b8e4145500',list:0x5514e4},
 2019:{walk:'558bec83ec085356578b7d08578955f8894dfce8d84906008b750c83c4048bd88b762485f6741e8b168bcf53e8bf52060083c4043bc77506837e20007410',call:'68903053005633d28d4c2448',list:0x533090},
 2007:{walk:'8b44240c535633db8b70245785f674228b7c24148b0e5157e8c341050083c4083bc775078b462085c0740d',call:'683cf14b008d4c24485551',list:0x4bf13c}};
test('BGI, every generation: the list of the readings the script gives is found, and what names two lists is not taken',()=>{
 const B=require('../tools/engine-sigs/bgi-body.cjs');
 for(const [build,x] of Object.entries(lists)){
  const code=Buffer.alloc(0x1000,0xcc),put=(hex,at)=>Buffer.from(hex,'hex').copy(code,at),call=(hex,at)=>{put(hex,at);const e=at+hex.length/2;code[e]=0xe8;code.writeInt32LE(0x100-(e+5),e+1);};
  put(x.walk,0x100);call('8d8424740a0000508b8424d0000000',0x400);assert.equal(B.words(code,0x400000,0x700000),0,build+': nobody names it');
  call(x.call,0x500);assert.equal(B.words(code,0x400000,0x700000),x.list,build);assert.equal(B.words(code,0x600000,0x700000),0,build+': an address outside the program');
  call('b800205600',0x600);assert.equal(B.words(code,0x400000,0x700000),0,build+': two lists, neither is taken');
 }
 for(const walk of B.WORDS_WALK)assert.ok(header.includes('"'+walk+'"'),'the native matcher looks for the same walk');
});
