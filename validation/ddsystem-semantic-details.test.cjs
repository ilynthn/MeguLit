// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {hxb,ddp2}=require('./helpers/engine-fixtures-f4b.cjs');
const dd=require('../services/original-engines/ddsystem.cjs');
const {isBody,ScriptLineSync,scriptFields}=require('../core/script-line-sync.cjs');
const script=require('../services/script-model.cjs');

const hex=s=>Buffer.from(s,'hex');
const ptr=n=>{const b=Buffer.alloc(3);b.writeUIntBE(n,0,3);return b;};
const wide=s=>Buffer.from(s+'\0','utf16le');
function fixtures(t,lines,branch=false){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'ddwu-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const messages=lines.map(([raw,voice],i)=>Buffer.concat([
  hex('030d36ff0180'),wide(raw),hex('ff0180'),wide(voice),hex('ff02'),Buffer.from([i]),
  hex('ff020e01'),Buffer.from([i]),hex('ff0201ff00'),
 ]));
 const code=[],targets=[];
 let p=25;
 function emit(b){code.push(b);p+=b.length;}
 for(const [i,msg] of messages.entries()){
  if(branch&&i===0)emit(Buffer.concat([hex('273f03e80151ff'),ptr(p+10+msg.length+4)]));
  if(branch&&i===1)emit(Buffer.concat([hex('29'),ptr(p+4+msg.length)]));
  targets.push(ptr(p));emit(msg);
 }
 const b=hxb(Buffer.concat([hex('261eff0054ff'),ptr(p),...code,hex('2a10ff00'),Buffer.from([messages.length]),
  ...targets,hex('29000019ff')]));
 b.write('DDWu');b.writeUInt16BE(0x0515,12);
 fs.writeFileSync(path.join(dir,'route.dat'),ddp2([{data:b,pack:true}]));
 return dir;
}
function read(dir){
 const scenes=dd.semanticScenes?.(dir,dir,{fields:true})||[];
 if(scenes.length)assert.deepEqual(script.read(dir,path.join(dir,'game.exe'),'ddsystem'),scenes);
 return scenes;
}

test('DDWu projects literal ruby and breaks in UTF-16 around unresolved and observed slots only on explicit read',t=>{
 const dir=fixtures(t,[['\\s[_sg041]\\n朝🌸\\n\\s[_sg041]|雪<ゆき>\\s[_sg040]と|風<かぜ>\\nです。','v1']]);
 const [model]=read(dir);
 const row=model?.records.find(isBody);
 assert.equal(row?.text,'朝🌸雪と風です。');
 assert.deepEqual(row.ruby,[['雪','ゆき'],['風','かぜ']]);
 assert.deepEqual(row.readings,[{start:3,end:4,reading:'ゆき'},{start:5,end:6,reading:'かぜ'}]);
 assert.deepEqual(row.refs,[{start:3,end:3,ref:'_sg041'},{start:4,end:4,ref:'_sg040'}]);
 assert.deepEqual(row.controls,[{type:'break',at:3,beforeRef:true},{type:'break',at:6}]);
 assert.equal(row.speaker,undefined);
 assert.equal(row.speakerRef,'_sg041');
 const pending=scriptFields(row);
 for(const field of ['speaker','speakerDefault','voiceOwner','read','backlog','color','window','size'])
  assert.equal(pending[field],'unknown');
 const sync=new ScriptLineSync([model]);
 const hit=sync.observe('朝🌸夏子雪山と風です。',true);
 const shown=scriptFields(hit,undefined,sync);
 assert.equal(shown.speaker,'夏子');
 assert.deepEqual(shown.readings,[{start:5,end:6,reading:'ゆき'},{start:8,end:9,reading:'かぜ'}]);
 assert.deepEqual(shown.controls,[{type:'break',at:3},{type:'break',at:9}]);
 assert.deepEqual(shown.refs.map(r=>r.value),['夏子','山']);
 assert.equal(row.refs[0].value,undefined);
 const original='朝🌸|雪<ゆき>と|風<かぜ>です。';
 assert.equal(dd.semanticScenes(dir)[0].records.find(isBody).text,original);
 assert.deepEqual(dd.semanticScenes(dir,dir,{live:true,fields:true}),dd.semanticScenes(dir));
 assert.equal(dd.engine.parse(dd.engine.scenes(dir)[0].read()).lines[0],original);
});

test('DDWu keeps different readings in matching branch arms unknown until a changed name identifies a single arm',t=>{
 const dir=fixtures(t,[['春\\n\\s[_sg041]、|明日<あす>。','a'],
  ['春\\n夏子、|明日<あした>。','b'],['\\n夜。','']],true);
 const [model]=read(dir);
 const rows=model?.records.filter(isBody);
 assert.deepEqual(rows?.map(r=>r.readings?.[0].reading),['あす','あした',undefined]);
 assert.deepEqual(rows.map(r=>r.condition?.arm),['fallthrough','jump',undefined]);
 const sync=new ScriptLineSync([model]);
 const same=scriptFields(sync.observe('夏子、明日。',true),undefined,sync);
 for(const field of ['ruby','readings','messageSerial','voice','refs','condition'])assert.equal(same[field],'unknown');
 const unique=scriptFields(sync.observe('葵、明日。',true),undefined,sync);
 assert.deepEqual(unique.ruby,[['明日','あす']]);
 assert.deepEqual(unique.readings,[{start:2,end:4,reading:'あす'}]);
 assert.deepEqual([unique.voice,unique.messageSerial],['a',256]);
});

test('DDWu does not collapse a slot into ruby, reinterpret unmatched marks, or infer speaker from a file',t=>{
 const dir=fixtures(t,[['\\n|海<うみ>。',''],
  ['\\n|山\\s[_sg040]川<やまかわ>','vname'],['\\n|花<はな','vname'],['\\n縦|横と<文字>。','vname']]);
 const rows=read(dir)[0]?.records.filter(isBody);
 assert.deepEqual(rows?.map(r=>r.text),['海。','|山川<やまかわ>','|花<はな','縦|横と<文字>。']);
 assert.deepEqual(rows[1].refs,[{start:2,end:2,ref:'_sg040'}]);
 for(const row of rows.slice(1)){
  assert.equal(row.ruby,undefined);
  assert.equal(row.speaker,undefined);
  assert.equal(row.voiceOwner,undefined);
 }
});
