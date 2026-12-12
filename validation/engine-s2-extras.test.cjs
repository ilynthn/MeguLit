// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ScriptLineSync,scriptFields}=require('../core/script-line-sync.cjs');
const {hxb,ddp2}=require('./helpers/engine-fixtures-f4b.cjs');
const dd=require('../services/original-engines/ddsystem.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}
const bytes=(...xs)=>Buffer.concat(xs.map(x=>typeof x==='number'?Buffer.from([x]):x));

const hex=s=>Buffer.from(s,'hex');
const ptr=n=>{const b=Buffer.alloc(3);b.writeUIntBE(n,0,3);return b;};
const wide=s=>Buffer.from(s+'\0','utf16le');
function script(data){
 const buf=hxb(data);
 buf.write('DDWu');buf.writeUInt16BE(0x0515,12);
 return buf;
}
function story(){
 const raw='\\s[_sg041]\\n\\s[_sg040]さんと\\s[_sg041]さん。';
 const msg=bytes(hex('030d36ff0180'),wide(raw),hex('ff0180'),wide('v1'),hex('ff0200ff0201ff0201ff00'));
 return script(bytes(hex('261eff0054ff'),ptr(25+msg.length),msg,hex('2a10ff0001'),ptr(25),hex('29000019ff')));
}
function initial({reset=false,last='冬',valid=true,slots=true,extra=Buffer.alloc(0)}={}){
 const pre=slots?hex('1e540d28ff90ff1e540d29ff90ff'):Buffer.alloc(0);
 const cond=hex(reset?'273f13890d3250ff':'272971ff');
 const pair=bytes(hex('540d28ff80'),wide('森'),hex('ff540d29ff80'),wide(last),0xff);
 const post=reset?bytes(0x29,ptr(16),0x29,ptr(16)):hex('003eb40540ff');
 const target=valid?16+pre.length+cond.length+3+pair.length+post.length:0xffffff;
 return script(bytes(pre,cond,ptr(target),pair,post,hex('29000010'),extra));
}
function gameData(t,boot){
 return game(t,{'a_story.dat':ddp2([{data:story()}]),'bootup.dat':ddp2(boot.map(data=>({data,pack:true})))});
}
test('DDWu corroborated slot assignments retain both default and runtime names without changing the index',t=>{
 const dir=gameData(t,[initial(),initial({reset:true})]);
 const [model]=dd.semanticScenes?.(dir)||[];
 const row=model?.records[0];
 assert.equal(row?.speakerDefault,'冬');
 assert.equal(row.speakerRef,'_sg041');
 assert.equal(row.speaker,undefined);
 assert.equal(row.text,'さんとさん。');
 assert.deepEqual(row.refs,[{start:0,end:0,ref:'_sg040',defaultValue:'森'},{start:3,end:3,ref:'_sg041',defaultValue:'冬'}]);
 const unresolved=scriptFields(row);
 assert.equal(unresolved.speakerDefault,'冬');
 assert.equal(unresolved.speaker,'unknown');
 assert.equal(unresolved.refs[0].value,undefined);
 const sync=new ScriptLineSync([model]);
 for(const text of ['森さんと冬さん。','白川さんと春子さん。']){
  const hit=sync.find(text,true);
  assert.equal(hit?.row.text,text);
  assert.equal(hit.row.speakerRef,'_sg041');
  const fields=scriptFields(hit.row);
  assert.equal(fields.speakerDefault,'冬');
  assert.equal(fields.speaker,text.startsWith('森')?'冬':'春子');
  assert.deepEqual(fields.refs.map(r=>r.defaultValue),['森','冬']);
  assert.deepEqual(fields.refs.map(r=>r.value),text.startsWith('森')?['森','冬']:['白川','春子']);
  assert.equal(row.speaker,undefined);
 }
 assert.equal(row.refs[0].end,0);
 const defaults=dd.engine.parse(dd.decryptHxb(story()));
 assert.deepEqual(defaults.lines,['さんとさん。']);
 assert.equal(defaults.who,undefined);
});

test('DDWu conflicting, unguarded, malformed or non-variable writes never pick an arbitrary name',t=>{
 for(const boot of [
  [initial()],[initial({reset:true})],[initial(),initial({reset:true,last:'夏'})],
  [initial(),initial({reset:true,valid:false})],
  [initial({slots:false}),initial({reset:true,slots:false})],
  [initial(),initial({reset:true,extra:bytes(hex('540d28ff80'),wide('星'),0xff)})]
 ]){
  const [model]=dd.semanticScenes?.(gameData(t,boot))||[];
  const row=model?.records[0];
  assert.equal(row?.speakerRef,'_sg041');
  assert.equal(row.speakerDefault,undefined);
  assert.deepEqual(row.refs.map(r=>r.defaultValue),[undefined,undefined]);
 }
});

test('DDWu only derives a default from a STRSET instruction, never from bytes inside a resource string',t=>{
 // The last UTF-16 terminator also looks like the end of a write to _sg040.
 const decoy=bytes(hex('030d35ff018001540d28ff80'),wide('星'),hex('ff00'));
 const [model]=dd.semanticScenes?.(gameData(t,[initial(),initial({reset:true,extra:decoy})]))||[];
 assert.equal(model?.records[0]?.speakerDefault,'冬');
 assert.equal(model.records[0].refs[0].defaultValue,'森');
});
test('DDWu reset evidence cannot start inside an unknown instruction',t=>{
 const fake=dd.decryptHxb(initial({reset:true}));
 fake[16]=0x7f;
 const [model]=dd.semanticScenes?.(gameData(t,[initial(),script(fake.subarray(16))]))||[];
 assert.equal(model?.records[0]?.speakerRef,'_sg041');
 assert.equal(model.records[0].speakerDefault,undefined);
});
