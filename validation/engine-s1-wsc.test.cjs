// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {sjis,u16,wsc,willArc}=require('./helpers/engine-fixtures-f4a.cjs');
const {decode,list,parse}=require('../services/original-engines/advhd.cjs');
function wscScene(bytes,name){
 const modulePath='../services/original-engines/wsc-rows.cjs';
 // On the base revision the only available Will reader is the legacy
 // text index. Check its actual output against each scenario as well.
 if(!require('node:fs').existsSync(require('node:path').join(__dirname,modulePath))){
  const {lines}=parse(bytes);
  return lines.length?{records:lines.map(text=>({text}))}:null;
 }
 return require(modulePath).wscScene(bytes,name);
}
const fields=row=>require('../core/script-line-sync.cjs').scriptFields(row);
const b=(...xs)=>Buffer.from(xs),str=s=>Buffer.concat([sjis(s),b(0)]);
const media=(op,n,file)=>Buffer.concat([b(op),Buffer.alloc(n),str(file)]);
const option=(id,text,flag,target)=>Buffer.concat([u16(id),str(text),b(1),u16(flag),b(7),str(target)]);

test('Will WSC consumes early command operands in order, including continuation, ruby, names and branch labels',()=>{
 const bytes=Buffer.concat([
  b(0xe0),str('第一章'),media(0x21,4,'fake_1000'),media(0x25,9,'se_3000'),
  b(0x41,1,0,0),str('雪の日。'),
  b(0x08,1,0),media(0x23,7,'Vc_0111'),b(0x42,2,0,0,0),str('？？？'),str('「{雪:ゆき}%K'),
  b(0xb6,3,0),str('%N{月:つき}」%P'),b(0x08,0,0),
  b(0x02),u16(2),option(4,'{駅:えき}へ',88,'train'),option(5,'帰宅',0,'home'),
  b(0x41,6,0,0),str('別の道。'),b(0xff)]);
 const m=wscScene(bytes,'story.WSC');
 assert.deepEqual(m.records.map(r=>r.text),['第一章','雪の日。','？？？','「雪\n月」','駅へ','帰宅','別の道。']);
 const [meta,narr,plate,row,first,,last]=m.records.map(fields);
 assert.equal(meta.kind,'system');
 assert.equal(narr.kind,'narration');assert.equal(narr.voice,'unknown');
 assert.equal(plate.kind,'speaker-name');assert.equal(row.speaker,'？？？');assert.equal(row.hiddenName,true);
 assert.equal(row.kind,'dialogue');assert.equal(row.voice,'Vc_0111');assert.equal(row.voiceOwner,'unknown');
 assert.deepEqual(row.ruby,[['雪','ゆき'],['月','つき']]);
 assert.deepEqual(row.readings,[{start:1,end:2,reading:'ゆき'},{start:3,end:4,reading:'つき'}]);
 assert.deepEqual(row.effects,[{type:'size',value:'large',start:0,end:5}]);
 assert.deepEqual(row.controls.map(c=>[c.type,c.at]),[['wait',2],['break',2],['page',5]]);
 assert.equal(first.condition,'flag[88] != 0');assert.equal(first.readings[0].start,0);
 assert.equal(m.choices[0].after,3);
 assert.deepEqual(m.choices[0].options.map(o=>[o.target,o.targetKind]),[['train','label'],['home','label']]);
 assert.equal(last.voice,'unknown');assert.equal(last.effects,'unknown');
});

test('Will later WSC keeps a single dialect for its voice and message records',()=>{
 const body=wsc('ひなた','「雪だよ」','夜が明けた。');
 const arc=willArc({WSC:{s01:body}}),[entry]=list(arc);
 const decoded=decode(arc.subarray(entry.offset,entry.offset+entry.size));
 const m=wscScene(decoded,entry.name);
 assert.deepEqual(m.records.map(r=>r.text),['ひなた','「雪だよ」','夜が明けた。']);
 assert.deepEqual(parse(decoded).lines,m.records.map(r=>r.text));
 const voiced=Buffer.concat([media(0x23,9,'Hin_0023'),body]);
 const [line,next]=wscScene(voiced,'s01.scr').records.slice(1);
 assert.equal(line.voice,'Hin_0023');assert.equal(line.speaker,'ひなた');
 assert.equal(fields(line).color,'unknown');assert.equal(next.voice,undefined);
 assert.equal(wscScene(voiced,'s01.ws2'),null);
});

test('Will WSC never restarts at an apparent message in an unknown or truncated instruction',()=>{
 const fake=wsc('ひなた','「雪だよ」','夜が明けた。');
 assert.equal(wscScene(Buffer.concat([b(0xf9),fake]),'bad.wsc'),null);
 assert.equal(wscScene(Buffer.concat([fake,b(0x02,1,0,1,0),str('未完')]),'bad.wsc'),null);
 assert.equal(wscScene(Buffer.concat([b(0xb6,1,0),str('先頭で継続')]),'bad.wsc'),null);
});

test('Willadv explicitly selects WSC in a mixed ARC folder and keeps the existing AdvHD path inactive',async t=>{
 const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
 const scripts=require('../services/script-model.cjs'),reader=require('../services/original-engines/advhd.cjs');
 const bridge=require('../services/original-engines/rust-reader.cjs');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'willadv-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,'game'),exe=path.join(dir,'Rio.exe');
 fs.mkdirSync(dir);
 const story=wsc('ひなた','「{雪:ゆき}だね」','夜が明けた。');
 fs.writeFileSync(path.join(dir,'Rio.arc'),willArc({WSC:{a01:story,bad:b(0xff,1,2,3)},SCR:{z99:story.map(c=>(c<<2)|(c>>>6))}}));
 const defaults=()=>reader.engine.scenes(dir).map(file=>reader.engine.parse(file.read()));
 const raw=defaults();
 assert.equal(scripts.read(root,exe,'advhd'),null);
 assert.equal(scripts.backend(exe,'willadv'),'willadv');
 const first=scripts.read(root,exe,'willadv');
 assert.deepEqual(first.map(m=>m.name),['a01.wsc','z99.scr']);
 assert.deepEqual(first[0].records[1].readings,[{start:1,end:2,reading:'ゆき'}]);
 let active;
 const hooks={setScriptModel(model){active=model;}};
 await scripts.bind(hooks,root,exe,{engine:'willadv',source:{scriptSemantics:false}});
 assert.ok(!active);
 await scripts.bind(hooks,root,exe,{engine:'willadv',source:{scriptSemantics:true}});
 assert.deepEqual(active,first);
 await scripts.bind(hooks,root,exe,{engine:'advhd',source:{scriptSemantics:true}});
 assert.equal(active,null);
 assert.deepEqual(defaults(),raw);
 const word=n=>{const v=Buffer.alloc(4);v.writeUInt32LE(n);return v;};
 const index=Buffer.concat([word(2),word(0),Buffer.from('m02.ws2\0','utf16le')]);
 fs.writeFileSync(path.join(dir,'script.arc'),Buffer.concat([word(1),word(index.length),index,b(0,0)]));
 assert.equal(scripts.read(root,exe,'advhd'),null);
 // The WS2 executable isn't installed in this synthetic root.
 assert.deepEqual(scripts.read(root,exe,'willadv'),first);
 const framed=t.mock.method(bridge,'framed',(_root,id,scenes)=>{
  assert.equal(id,'advhd');
  assert.deepEqual(scenes.map(s=>s.name),['m02.ws2']);
  return [{name:'m02.ws2',records:[{text:'声。',kind:'narration'}],choices:[]}];
 });
 const mixed=reader.semanticScenes(dir,root,{wsc:true});
 assert.equal(framed.mock.callCount(),1);
 assert.deepEqual(mixed.map(m=>m.name),['a01.wsc','m02.ws2','z99.scr']);
 assert.deepEqual(reader.semanticScenes(dir,root),[]);
});
