// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const legacy=require('../services/original-engines/legacy-script-packs.cjs').azsys;
const file=path.join(__dirname,'../services/original-engines/azsys.cjs');
const reader=fs.existsSync(file)?require(file):legacy;
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}

const {u16,u32,z}=require('./helpers/engine-fixtures-f4a.cjs');
const zlib=require('node:zlib');
const join=parts=>Buffer.concat(parts.map(p=>Buffer.isBuffer(p)?p:Buffer.from(p)));
function string(value){
 const b=z(sjis(value));
 return join([[b.length+2,7],b]);
}
function cmd(op,...params){
 const operands=join(params);
 return join([u16(12+operands.length),[op],Buffer.alloc(5),u32(213),operands]);
}
const say=(op,name,text)=>cmd(op,string(name),string(text));
function asb(commands,version=0,bad=false){
 const raw=join(commands),compressed=zlib.deflateSync(raw);
 if(!version)return join(['ASB\x1a',u32(0),u32(raw.length),u32(0),raw]);
 let key=raw.length^0x9e370001,data=compressed;
 if(version===3){
  key=raw.length^0xaf20179f;
  key^=(key|key<<12)<<11;
  data=join([u32(zlib.crc32(compressed)^Number(bad)),compressed]);
 }
 for(let i=0;i+4<=data.length;i+=4)data.writeUInt32LE((data.readUInt32LE(i)+key)>>>0,i);
 return join(['ASB\x1a',u32(data.length),u32(raw.length),version===1?u32(0):[],data]);
}
function archive(members){
 const files=Object.entries(members),h=Buffer.alloc(48),index=Buffer.alloc(64*files.length);
 let offset=0;
 for(const [i,[name,b]] of files.entries()){
  const p=i*64;
  index.writeUInt32LE(offset,p);index.writeUInt32LE(b.length,p+4);index.write(name,p+16);
  offset+=b.length;
 }
 const packed=join([u32(0),u32(1),u32(0),u32(index.length+1),u32(index.length),[0,index.length-1],index]);
 packed.writeUInt32LE(zlib.crc32(packed.subarray(20)));
 h.write('ARC\x1a');h.writeUInt32LE(1,4);h.writeUInt32LE(files.length,8);h.writeUInt32LE(packed.length,12);
 return join([h,packed,...files.map(x=>x[1])]);
}
test('AZ System ARC script entries use exact ASB signatures and typed operands for messages and choices',t=>{
 const bad=say(0x1f,'誤','フラグが異なる。');bad[7]=1;
 const packed=asb([bad,cmd(4,string('ジャンプは台詞ではない。')),
  say(0x1f,'？？？','始まり\r\n次の行。'),cmd(0x1d,string('森へ'),[4,6,1,2],string('町へ')),
  cmd(0x11,[2,4],string('残る'),[2,0x1c]),cmd(0x1c,string('去る'),[2,5]),say(0x1f,'','そよ風。')],1);
 const dir=game(t,{'pack.arc':archive({'story/a.asb':packed,'menu.asb':packed,'audio.ogg':packed,
  'story.txt':Buffer.from('元の索引を保ちます。')})});
 const model=reader.semanticScenes?.(dir)?.[0],rows=model?.records??[];
 assert.deepEqual(rows.map(r=>r.text),['？？？','始まり\n次の行。','森へ','町へ','残る','去る','そよ風。']);
 assert.equal(rows[1].speaker,'？？？');assert.equal(scriptFields(rows[1]).hiddenName,true);
 assert.equal(rows[1].kind,'dialogue');assert.equal(rows[1].command,0x1f);
 assert.equal(rows[1].lineId,16+bad.length+cmd(4,string('ジャンプは台詞ではない。')).length);
 assert.deepEqual(scriptFields(rows[1]).controls,[{at:3,type:'break'}]);
 assert.deepEqual(model.choices.map(g=>[g.after,g.options.map(x=>x.text)]),[[1,['森へ','町へ']],[1,['残る']],[1,['去る']]]);
 assert.equal(scriptFields(rows[3]).targetKind,'unknown');
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'game.exe');
 assert.equal(scripts.backend(exe,'azsys'),'azsys');
 assert.deepEqual(scripts.read(dir,exe,'azsys')[0].records,rows);
 assert.deepEqual(scripts.read(dir,exe,'azsys')[0].records,JSON.parse(JSON.stringify(rows)));
 assert.equal(scriptFields(rows.at(-1)).speaker,'unknown');assert.ok(isBody(rows.at(-1)));
 assert.deepEqual(legacy.scenes(dir).map(s=>s.name),['story.txt']);
 assert.deepEqual(legacy.scenes(dir)[0].parse().lines,['元の索引を保ちます。']);
});
test('AZ System selects the message profile independently from the wrapper and refuses uncorroborated 1B records',t=>{
 const item=say(0x1b,'春','朝だよ。');
 const dir=game(t,{
  'a.asb':asb([item,cmd(0x16,string('出かける'),string('寝る'))],3),
  'b.asb':asb([say(0x1e,'夏','起きたよ。'),cmd(0x1b,string('急ぐ'),string('休む'))],1),
  'c.asb':asb([item],1),'d.asb':asb([say(0x1f,'秋','まだ眠い。')]),
  'conflict.asb':asb([say(0x1e,'冬','違う。'),item,cmd(0x16,string('無効'))],3)
 });
 const scenes=reader.semanticScenes?.(dir)??[];
 assert.deepEqual(scenes.map(s=>s.name),['a.asb','b.asb','d.asb']);
 assert.deepEqual(scenes.map(s=>s.records.find(isBody)?.speaker),['春','夏','秋']);
 assert.deepEqual(scenes.map(s=>s.choices.flatMap(g=>g.options.map(o=>o.text))),[['出かける','寝る'],['急ぐ','休む'],[]]);
});
test('AZ System rejects CRC and size errors, short operands, raw constants and text after damaged bytecode',t=>{
 const one=say(0x1f,'名前','有効な本文です。'),wrong=asb([one],1);
 wrong.writeUInt32LE(one.length-1,8);
 const malformed=Buffer.from(one);malformed[malformed.length-1]=1;
 const dir=game(t,{
  'ok.asb':asb([one],3),'bad.asb':asb([one],3,true),'wrong.asb':wrong,'truncated.asb':asb([one,[0,0]]),
  'corrupt.asb':asb([one,cmd(0x1d,[4,0xff,1,2])]),'literal.asb':asb([cmd(3,string('不要な文字。'))]),
  'zero.asb':asb([one,cmd(0x1c,[0,7])]),'nul.asb':asb([malformed]),'other.bin':asb([one],3)
 });
 assert.deepEqual(reader.semanticScenes?.(dir)?.map(s=>s.name),['ok.asb']);
});
