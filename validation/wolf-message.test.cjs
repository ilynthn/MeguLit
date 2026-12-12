// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const wolf=require('../services/original-engines/wolf.cjs');
const {ScriptLineSync}=require('../core/script-line-sync.cjs');
const i32=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};
function command(code,...values){
 const strings=values.map(value=>{
  const bytes=Buffer.from(value+'\0');return Buffer.concat([i32(bytes.length),bytes]);
 });
 return Buffer.concat([Buffer.from([1]),i32(code),Buffer.from([0,strings.length]),...strings,Buffer.from([0,0])]);
}
const parse=(name,...commands)=>wolf.parse(Buffer.concat(commands),{name}).models?.[0];

test('WOLF separates timing and position directives from align, palette, ruby and font controls',()=>{
 const raw='@2\n？？？\n「\\>\\E\\c[2]\\f[28]星🌟\\r[花,はな]\\N\\!\\mx[-4]\\my[1]を\\<\\sp[30]見た。\\.\\^」';
 const scene=parse('a.mps',command(101,raw)),row=scene?.records[1];
 assert.deepEqual(row?.controls?.map(c=>[c.type,c.at]),[
  ['instant',1],['wait',5],['offsetX',5],['offsetY',5],['normal',6],['speed',6],['shortPause',9],['noWait',9]]);
 assert.equal(row.text,'「星🌟花を見た。」');
 assert.equal(row.speaker,'？？？');
 assert.equal(row.face,2);
 assert.deepEqual(row.readings,[{start:4,end:5,reading:'はな'}]);
 assert.deepEqual(row.effects.map(e=>[e.type,e.value,e.start,e.end]),[
  ['outline','true',1,5],['palette','2',1,10],['size','28',1,10],['outline','false',5,10]]);
 assert.equal(row.controls[2].value,'-4');
});

test('WOLF database, self and system variables occupy single slots, including nested operands and variable-only common events',()=>{
 const raw='\\c[1]花\\!\\udb[3:\\v[4]:\\self[1]]と\\r[花,はな]。';
 const scene=parse('a.mps',command(101,raw));
 const row=scene?.records[0];
 assert.deepEqual(row?.refs,[{ref:'udb[3:\\v[4]:\\self[1]]',start:1,end:1,effects:[{type:'palette',value:'1'}]}]);
 assert.equal(row.text,'花と花。');
 assert.equal(row.controls[0].beforeRef,true);
 const hit=new ScriptLineSync([scene]).observe('花子と花。');
 assert.equal(hit.readings[0].start,3);
 const common=parse('CommonEvent.dat',command(101,'@1\n\\>\\cself[9]'),command(101,'\\cdb[21:78:0]、\\sysS[4]、\\v1[0]。'));
 assert.deepEqual(common.records.map(r=>r.kind),['template','template']);
 assert.deepEqual(common.records[0].refs,[{ref:'cself[9]',start:0,end:0}]);
 assert.equal(common.records[0].face,1);
 assert.deepEqual(common.records[1].refs.map(r=>r.ref),['cdb[21:78:0]','sysS[4]','v1[0]']);
});

test('WOLF keeps escaped backslashes visible and never promotes inline SE or icon commands to character voices',()=>{
 const scene=parse('a.mps',command(101,'<C>星\\\\!\\i[5]の\\se[SE/rain.ogg]夜だ。'),
  command(102,'\\s[0]','<R>右\\cdb[5:0]へ','<L>左へ'));
 const row=scene?.records[0];
 assert.equal(row?.text,'星\\!の夜だ。');
 assert.equal(row.align,'center');
 assert.deepEqual(row.controls,[{at:3,type:'icon',value:'5'},{at:4,type:'sound',value:'SE/rain.ogg'}]);
 assert.equal(row.voice,undefined);
 assert.deepEqual(scene.records.slice(1).map(r=>[r.text,r.align]),[['右へ','right'],['左へ','left']]);
 assert.deepEqual(scene.choices[0].options[0].refs,[{ref:'cdb[5:0]',start:1,end:1,effects:[{type:'align',value:'right'}]}]);
});

test('WOLF preserves the legacy default index while parsing ruby style and line layout separately',()=>{
 const bytes=command(101,'\\fR[16]\\cR[5]\\font[1]\\m[22]\\r[冬,ふゆ]の朝。\\bx[3]\\space[18]');
 const scene=wolf.parse(bytes,{name:'story.mps'}).models?.[0];
 assert.deepEqual(scene?.records[0].effects?.map(e=>[e.type,e.value]),[['rubySize','16'],['rubyPalette','5'],['fontIndex','1']]);
 assert.deepEqual(scene.records[0].controls.map(c=>[c.type,c.value]),[['lineSize','22'],['nextLineOffsetX','3'],['lineSpacing','18']]);
 const index=wolf.parse(bytes);
 assert.deepEqual(index.lines,['冬の朝。']);
 assert.deepEqual(index.ruby,[[['冬','ふゆ']]]);
 assert.equal(index.models,undefined);
});

test('WOLF inline images preserve scale and pixel sampling without adding a filename to dialogue',()=>{
 const m=parse('a.mps',command(101,'絵\\isize[125]\\img[Pic/sky.png]\\imgS[<DIV/X3/Y4/5>Pic/rain.png]の後。'));
 const row=m?.records[0];
 assert.deepEqual(row?.controls,[
  {at:1,type:'imageScale',value:'125',unit:'%'},
  {at:1,type:'image',value:'Pic/sky.png'},
  {at:1,type:'image',value:'<DIV/X3/Y4/5>Pic/rain.png',pixelated:true}
 ]);
 assert.equal(row.text,'絵の後。');
 assert.equal(row.voice,undefined);
});
