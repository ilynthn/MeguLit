// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const {lzLit,dxa,tac,glib2}=require('./helpers/engine-fixtures-f4a.cjs');
const scan=require('../services/original-engines/archive-scan.cjs');
function scene(id,dir){
 const file=path.join(__dirname,'../services/original-engines',id+'.cjs');
 const reader=fs.existsSync(file)?require(file):scan.ENGINES[id];
 return reader?.semanticScenes?.(dir)?.[0];
}
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}
const bytes=(...xs)=>Buffer.concat(xs.map(x=>typeof x==='number'?Buffer.from([x]):x));
const le=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};


const label='<i>夏</i>';
const literal='<size=40>風</size><ruby=そら>空</ruby><color=red>海</color><page>';
function exact(row,text){
 const f=scriptFields(row);
 assert.equal(f.text,text);
 assert.deepEqual([f.effects,f.ruby,f.readings,f.colors],Array(4).fill('unknown'));
 const at=text.indexOf('\n');
 assert.deepEqual(f.controls,at<0?'unknown':[{type:'break',at}]);
}

// Both BCS readers share the same typed column payload. In the GMS
// dialect the compressed string pool has its bits inverted.
function table(body){
 const values=['%name%','%text%',label,body],cells=[],strings=[];
 let n=0;
 for(const value of values){
  const s=bytes(sjis(value),0);
  cells.push(le(3),le(n));
  strings.push(s);
  n+=s.length;
 }
 const head=bytes(le(2),le(0),le(2),le(2),...cells);
 const pool=bytes(Buffer.from('GMS'),Buffer.alloc(7),le(n),0,0,lzLit(bytes(...strings).map(v=>v^255)));
 const data=bytes(head,pool);
 return bytes(Buffer.from('BCS\0'),le(data.length),le(2),le(0),le(4),le(pool.length),lzLit(data));
}
for(const id of ['tanuki','glib2'])test(id+' preserves literal angle brackets and interprets BCS backslash-n only in the text column',t=>{
 const script=table(literal+'\\n朝。');
 const dir=game(t,id==='tanuki'?{'story.tac':tac({'01':script})}:{'story.g2':glib2({'story.bcs':script})});
 const model=scene(id,dir);
 assert.equal(model?.records[1]?.text,literal+'\n朝。');
 exact(model.records[0],label);
 exact(model.records[1],literal+'\n朝。');
 assert.equal(model.records[1].speaker,label);
});

test('DXA type-0 preserves literal speaker, backslash-n and markup, with one break for a physical line ending',t=>{
 const text='＠'+label+',v01\r\n'+literal+'\\n\r\n星。\r\n';
 const dir=game(t,{'main.dxa':dxa({'scenario.txt':Buffer.from(text)})});
 const m=scene('dxlib',dir);
 assert.equal(m?.records[1]?.text,literal+'\\n\n星。');
 exact(m.records[0],label);
 exact(m.records[1],literal+'\\n\n星。');
 assert.equal(m.records[1].voice,'v01');
 assert.equal(m.records[1].speaker,label);
});

test('Yaneurao removes only the required 02 terminal LF and preserves literal 1E option labels',t=>{
 function op(id,text){
  const payload=bytes(sjis(text),0);
  return bytes(id,0,payload.length&255,payload.length>>8,payload);
 }
 const entry=bytes(Buffer.from('start'),Buffer.alloc(11),op(2,literal+'\\n\r\n星。\n'),op(0x1e,label),op(0x1e,'空\\n海'));
 const data=bytes(Buffer.from('SCR\0'),le(1),le(32),le(0),entry.map(v=>v^0xa5));
 const m=scene('yaneurao',game(t,{'story.scd':data}));
 assert.equal(m?.records[0]?.text,literal+'\\n\n星。');
 exact(m.records[0],literal+'\\n\n星。');
 exact(m.records[1],label);
 exact(m.records[2],'空\\n海');
 assert.deepEqual(m.choices[0].options.map(o=>o.text),[label,'空\\n海']);
 assert.equal(m.choices[0].after,0);
 assert.equal(m.records.filter(isBody).length,1);
});
