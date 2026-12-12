// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const reader=require('../services/original-engines/ast.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}

const {astArc}=require('./helpers/engine-fixtures-a.cjs');
const {encodeSjis}=require('../services/original-engines/kit.cjs');

test('AST associates WINDOW with its paragraph in an extensionless ARC2 archive only',t=>{
 const text=encodeSjis(['; <WINDOW NAME="誤り">','読み捨て。','*start',
  '<WINDOW NAME="？？？" IMAGE="name01.png">','「窓の外は','雨だよ」','',
  '<WINDOW>','雨はまだ降っていた。','<IMAGE FILE="画像.png">','画像の説明。'].join('\r\n'));
 const archive=astArc({'story.adv':text,'other.scn':text,'strings.txt':text});
 const dir=game(t,{data:archive,'other.arc':archive,'story.adv':text});
 const scenes=reader.semanticScenes?.(dir);
 assert.deepEqual(scenes?.map(s=>s.name),['data/story.adv']);
 const rows=scenes[0].records;
 assert.deepEqual(rows.map(r=>[r.kind,r.text]),[['speaker-name','？？？'],['dialogue','「窓の外は雨だよ」'],['narration','雨はまだ降っていた。']]);
 const [a,b]=rows.filter(isBody).map(r=>scriptFields(r));
 assert.deepEqual([a.hiddenName,a.speaker,a.speakerId,a.voice],[true,'？？？','unknown','unknown']);
 assert.equal(b.speaker,'unknown');
 assert.equal(b.window,'unknown');
 assert.equal(b.command,'WINDOW');
 assert.equal(reader.engine.scenes(dir).length,3);
 assert.deepEqual(reader.semanticSources(dir),reader.engine.sources(dir));
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'game.exe');
 assert.equal(scripts.backend(exe,'ast'),'ast');
 assert.deepEqual(scripts.read(dir,exe,'ast'),scenes);
});

test('AST groups consecutive SELECT TEXT captions without guessing jump labels',t=>{
 const bytes=Buffer.from(['<WINDOW>','道が二つ。','<SELECT TEXT="右へ" IMAGE="route.png">',
  '<SELECT TEXT="左へ">','*route','<WINDOW NAME="夏">','「行くよ」',
  '<SELECT TEXT="戻る">','<SELECT IMAGE="未使用.png">'].join('\n'));
 const dir=game(t,{script:astArc({'intro.ADV':bytes},{version:1})});
 const scene=reader.semanticScenes?.(dir)?.[0];
 assert.deepEqual(scene?.choices.map(g=>[g.after,g.options.map(o=>o.text)]),[[0,['右へ','左へ']],[4,['戻る']]]);
 const choices=scene.records.filter(r=>r.kind==='choice');
 assert.ok(choices.every(o=>!isBody(o)&&scriptFields(o).target==='unknown'&&o.command==='SELECT'));
 assert.deepEqual(scene.records.filter(isBody).map(r=>r.speaker),[undefined,'夏']);
});

test('AST unknown commands, broken attributes, binary data and standalone text never acquire a stale WINDOW name',t=>{
 const script=['<WINDOW NAME="誤り">','<WAIT>','失敗。','<WINDOW NAME="誤り" NAME="別名">','失敗。','<WINDOW NAME="不完全>','失敗。',
  '<WINDOW>','朝だ。','*next','紛れた行。'].join('\r\n');
 const dir=game(t,{script:astArc({'x.adv':Buffer.from(script),'y.adv':Buffer.from('<WINDOW>\n壊れた。\0'),'z.adv':Buffer.from('孤立した行。')},{pack:false})});
 const scenes=reader.semanticScenes?.(dir);
 assert.deepEqual(scenes?.map(s=>s.records.map(r=>r.text)),[['朝だ。']]);
});
