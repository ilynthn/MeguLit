// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const {tac,glib2,lzLit}=require('./helpers/engine-fixtures-f4a.cjs');
const {ENGINES}=require('../services/original-engines/archive-scan.cjs');
function scenes(id,dir){
 const file=path.join(__dirname,'../services/original-engines',id+'.cjs');
 return (fs.existsSync(file)?require(file):ENGINES[id]).semanticScenes?.(dir)||[];
}
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}
const bytes=(...xs)=>Buffer.concat(xs.map(x=>typeof x==='number'?Buffer.from([x]):x));
const le=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};

// Literal-only BCS table with typed cells. The string index is independent
// of the column order, so labels and unused resources are deliberately mixed.
function table(rows,tnk=false){
 const desc=[],cells=[],strings=[];
 let offset=0;
 for(const row of rows){
  desc.push(le(row.length),le(cells.length));
  for(const value of row){
   if(typeof value==='string'){
    const raw=bytes(sjis(value),0);
    cells.push(bytes(le(3),le(offset)));strings.push(raw);offset+=raw.length;
   }else cells.push(bytes(le(value==null?0:1),le(value||0)));
  }
 }
 const pool=Buffer.concat(strings);
 let group;
 if(tnk){
  const {Blowfish}=require('../services/original-engines/blowfish.cjs');
  const bf=new Blowfish('TLibDefKey');
  for(let p=0;p+8<=pool.length;p+=8){
   const [a,b]=bf.encrypt(pool.readUInt32LE(p),pool.readUInt32LE(p+4));
   pool.writeUInt32LE(a,p);pool.writeUInt32LE(b,p+4);
  }
  group=bytes(Buffer.from('TNK'),Buffer.alloc(9),pool);
 }else group=bytes(Buffer.from('GMS'),Buffer.alloc(7),le(offset),0,0,lzLit(pool.map(b=>b^255)));
 const data=bytes(...desc,...cells,group);
 return bytes(Buffer.from(tnk?'TSV\0':'BCS\0'),le(data.length),le(rows.length),le(0),le(cells.length),le(group.length),lzLit(data));
}

test('Tanuki reads the explicit name column and suppresses BCS chapter comments, never inheriting an uncertain actor',t=>{
 const rows=[
  ['%seq%','%text%','%name%','%voice%'],
  [1,'　■第壱章','作者','intro.ogg'],
  [2,'「気付いた？」','？？？','ambiguous.ogg'],
  [3,'空を見上げた。',''],
  [4,'「そうだね」','春'],
  [5,'「分からない」',17],
  [6,'次の行。'],
  [7,'','話者だけ'],
 ];
 const dir=game(t,{'datascn.tac':tac({'1':table(rows),'2':table(rows,true)})});
 const [model,other]=scenes('tanuki',dir);
 assert.deepEqual(model?.records.map(r=>[r.kind,r.text]),[
  ['speaker-name','？？？'],['dialogue','「気付いた？」'],['unknown','空を見上げた。'],
  ['speaker-name','春'],['dialogue','「そうだね」'],['unknown','「分からない」'],['unknown','次の行。'],
 ]);
 assert.deepEqual(other.records.map(r=>[r.kind,r.text,r.speaker]),model.records.map(r=>[r.kind,r.text,r.speaker]));
 const fields=model.records.filter(isBody).map(r=>scriptFields(r));
 assert.deepEqual(fields.map(r=>r.speaker),['？？？','unknown','春','unknown','unknown']);
 assert.equal(fields[0].hiddenName,true);assert.equal(fields[0].voice,'unknown');
 assert.equal(fields[2].speakerId,'unknown');
});

test('GLib2 BCS supports missing trailing percent and keeps body text if multiple name columns compete',t=>{
 const names=table([['%name','%text'],['夏','同じ言葉。'],['春','同じ言葉。']]);
 const ambiguous=table([['%name%','%name','%text%'],['春','夏','誰の声？']]);
 const dir=game(t,{'scenario.g2':glib2({'a.bcs':names,'b.bcs':ambiguous})});
 const rows=scenes('glib2',dir).flatMap(m=>m.records.filter(isBody)).map(r=>scriptFields(r));
 assert.deepEqual(rows.map(r=>[r.speaker,r.text]),[['夏','同じ言葉。'],['春','同じ言葉。'],['unknown','誰の声？']]);
});
