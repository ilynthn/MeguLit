// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const legacy=require('../services/original-engines/legacy-script-packs.cjs').gsd;
const file=path.join(__dirname,'../services/original-engines/gss.cjs');
const reader=fs.existsSync(file)?require(file):legacy;
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}

const {u16,u32,z}=require('./helpers/engine-fixtures-f4a.cjs');
const join=parts=>Buffer.concat(parts.map(p=>Buffer.isBuffer(p)?p:Buffer.from(p)));
const literal=s=>join([[3],z(sjis(s))]);
function cmd(code,...args){
 const bytes=join(args);
 return join([u16(code),u16(bytes.length+6),u16(95),bytes]);
}
const scr=(...ops)=>join(['SCR 3.00',u32(0),u32(0),...ops,[0]]);
function bank(files){
 let offset=0;
 const entries=[],buffers=[];
 for(const [name,b] of Object.entries(files)){
  const packed=b.toString('latin1',0,4)==='LSD\x1a';
  entries.push(join([u32(+packed),u32(offset),u32(packed?b.readUInt32LE(6):b.length),u32(b.length),z(sjis(name))]));
  offset+=b.length;
  buffers.push(b);
 }
 return {'game.bin':join(['LSDARC V.100',u32(entries.length),...entries]),'game.arc':join(buffers)};
}
function pack(b,mode){
 const data=Buffer.alloc(b.length),width='SW'.includes(mode[0])?2:1;
 let prev=0;
 if(mode[0]==='N')b.copy(data);
 else for(let i=0;i<b.length;i+=width){
  const be=mode[0]==='S',word=be?b.readUInt16BE(i):b.readUIntLE(i,width);
  prev=(prev-word)&(width===2?65535:255);
  if(be)data.writeUInt16BE(prev,i);else data.writeUIntLE(prev,i,width);
 }
 const header=join(['LSD\x1a',mode,u32(b.length),u16(0)]);
 if(mode[1]==='H'){
  // Eight-bit codewords: high padding byte in the table, none in the body.
  const table=Array.from({length:256},(_,i)=>[8,i,0]);
  return join([header,u16(0),...table,data]);
 }
 return join([header,[0xd0,data.length],data,[0xf0]]);
}
test('GSS SCR 3.00 consumes typed 5A records in address order and isolates FC display, FD slots and non-script assets',t=>{
 const b=scr(cmd(0xfd,[6],u16(0x2402),literal('登場人物と断定できない。')),
  cmd(0x5a,literal('一行\r二行')),cmd(0xfc,literal('画面への表示。')),
  cmd(0x5a,literal('同じ出典行番号。')),cmd(0x5a,literal('数値を伴う。'),[1],u32(4)),cmd(0x5a,literal('%sの名前。')));
 const dir=game(t,bank({'story/first.obj':join(['BIN\x1a',b]),'assets.bmp':b,'menu.obj':b,'story.txt':Buffer.from('今までの汎用索引です。')}));
 const rows=reader.semanticScenes?.(dir)?.flatMap(s=>s.records)??[];
 assert.deepEqual(rows.map(r=>r.text),['一行\n二行','画面への表示。','同じ出典行番号。']);
 assert.deepEqual(rows.map(r=>isBody(r)),[true,false,true]);
 assert.deepEqual(rows.map(r=>r.role),['body','draw','body']);
 assert.notEqual(rows[0].lineId,rows[2].lineId);
 assert.equal(scriptFields(rows[0]).speaker,'unknown');
 assert.deepEqual(scriptFields(rows[0]).controls,[{at:2,type:'break'}]);
 assert.deepEqual(reader.semanticSources(dir).map(f=>path.basename(f)),['game.bin','game.arc']);
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'game.exe');
 assert.equal(scripts.backend(exe,'gss'),'gss');
 assert.deepEqual(scripts.read(dir,exe,'gss')[0].records,rows);
 assert.deepEqual(scripts.read(dir,exe,'gss')[0].records,JSON.parse(JSON.stringify(rows)));
 assert.deepEqual(legacy.scenes(dir).map(s=>s.name),['story.txt']);
 assert.deepEqual(legacy.scenes(dir)[0].parse().lines,['今までの汎用索引です。']);
});
test('GSS decodes explicit LSD H codes, R literals and byte or word transforms before parsing the script',t=>{
 const msg='読める台詞。',b=scr(cmd(0x5a,literal(msg))).subarray(0,-1);
 const modes=['NH','BR','WR','SR'];
 const dir=game(t,bank(Object.fromEntries(modes.map(k=>[k+'.obj',pack(b,k)]))));
 assert.deepEqual(reader.semanticScenes?.(dir)?.map(s=>s.records[0].text),modes.map(()=>msg));
 assert.deepEqual(legacy.scenes(dir),[]);
});
test('GSS RLE reconstructs mixed zero, repeat and literal runs with a required exact output size',t=>{
 const b=scr(cmd(0x5a,literal('AAAAおはよう。'))),payload=join([
  'LSD\x1aNR',u32(b.length),u16(0),[0x48],b.subarray(0,8),[8,0x47],b.subarray(16,23),
  [0x84,65,0x40+b.length-27],b.subarray(27),[0xf0]
 ]);
 const bad=Buffer.from(payload);
 bad.writeUInt32LE(b.length+1,6);
 const dir=game(t,bank({'mixed.obj':payload,'short.obj':bad}));
 assert.deepEqual(reader.semanticScenes?.(dir)?.map(s=>s.records[0].text),['AAAAおはよう。']);
});
test('GSS rejects malformed commands, unknown transforms, broken prefix tables and unrelated versions',t=>{
 const b=scr(cmd(0x5a,literal('本当に読む一文。')));
 const tree=pack(b,'NH');tree[18]=0;
 const over=pack(b,'NR');over[13]++;
 const wrong=Buffer.from(b);wrong.write('2.00',4);
 const bad=scr(cmd(0x5a,literal('不正な末尾。')),cmd(0x5a,[3,9,9]));
 const dir=game(t,{...bank({'old.obj':wrong,'bad.obj':bad,'tree.obj':tree,'over.obj':over,
  'coder.obj':pack(b,'NW'),'unknown.obj':pack(b,'QR'),'raw.obj':scr(cmd(0x5a,[6],u16(2))),
  'extra.obj':join([b,[1]])}),'standalone.obj':b});
 assert.deepEqual(reader.semanticScenes?.(dir)?.map(s=>[s.name,s.records[0].text]),[['standalone.obj','本当に読む一文。']]);
});
