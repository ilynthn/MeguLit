// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const reader=require('../services/original-engines/marble.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}

const {marbleScript,mbl}=require('./helpers/engine-fixtures-c.cjs');
const {encodeSjis,xor}=require('../services/original-engines/kit.cjs');

test('Marble pairs each name with exactly its next display record in the packed script',t=>{
 const bytes=marbleScript(['@bg00','*start','>？？？','朝だ。\r\n早く。','\\w','窓の外に雨。','>星','青い空。']);
 const dir=game(t,{'mg_data.mbl':mbl({'one.s':reader.negate(bytes)}),'extra.s':marbleScript(['>外','余分な行。'])});
 const scene=reader.semanticScenes?.(dir)?.[0];
 assert.deepEqual(scene?.records.map(r=>r.text),['？？？','朝だ。\n早く。','星','青い空。']);
 assert.deepEqual(reader.semanticSources(dir).map(f=>path.basename(f)),['mg_data.mbl']);
 const model=require('../services/script-model.cjs'),exe=path.join(dir,'Demo.exe');
 assert.equal(model.backend(exe,'marble'),'marble');
 assert.deepEqual(model.read(dir,exe,'marble')[0].records,scene.records);
 const [a,b]=scene.records.filter(isBody).map(r=>scriptFields(r));
 assert.deepEqual([a.speaker,a.hiddenName,a.voice,a.command],['？？？',true,'unknown','>']);
 assert.deepEqual(a.controls,[{at:3,type:'break'}]);
 assert.deepEqual([b.speaker,b.hiddenName],['星',false]);
 assert.deepEqual(reader.parse(bytes).lines,['朝だ。\n早く。','窓の外に雨。','青い空。']);
});

test('Marble never leaks a speaker through commands, labels, empty records or an unterminated script',t=>{
 const controls=['@背景','*行先','=式','!条件','{表示',':分岐','}末尾','\\選択','BGM.ogg','123',''];
 const source=marbleScript([...controls.flatMap(tag=>['>前の人',tag,'残った行。']),'>古い名','>新しい名','「帰ろう」']);
 const key=encodeSjis('MAYURI'),encrypted=xor(source,key);
 const dir=game(t,{'mg_data.mbl':mbl({'a.s':encrypted,'b.s':encrypted.subarray(0,-1)},{layout:'fixed16'})});
 const scenes=reader.semanticScenes?.(dir);
 assert.deepEqual(scenes?.map(s=>s.name),['a.s']);
 assert.deepEqual(scenes[0].records.map(r=>r.text),['新しい名','「帰ろう」']);
 assert.deepEqual(scenes[0].choices,[]);
 assert.equal(scriptFields(scenes[0].records[1]).target,'unknown');
});
