// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis,sayLump,rpgFile}=require('./helpers/engine-fixtures-f3.cjs');
const legacy=require('../services/original-engines/makers.cjs').ENGINES.ohrrpgce;
const file=path.join(__dirname,'../services/original-engines/ohrrpgce.cjs');
const reader=fs.existsSync(file)?require(file):legacy;
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}

const sizes=width=>{const b=Buffer.alloc(18);b.writeUInt16LE(width,16);return b;};
test('OHRRPGCE SAY follows BINSIZE, embedded names and tag choices without treating their values as jump targets',t=>{
 const one=sayLump([['${H3}の話','','始まり。']],sjis),two=sayLump([['次の話。']],sjis);
 one[348]=1;
 sjis('行く').copy(one,349);one.writeInt16LE(7,364);
 sjis('待つ').copy(one,367);one.writeInt16LE(-7,382);
 one.writeInt16LE(7,327);one.writeInt16LE(1,329);
 one.writeInt16LE(-2,305);one.writeInt16LE(-31,307);
 one.writeInt16LE(4,386);one.writeInt16LE(2,388);one.writeInt16LE(13,390);
 two.writeInt16LE(-1,388);
 sjis('表示しない').copy(two,349);
 const say=Buffer.concat([one,Buffer.alloc(20,65),two,Buffer.alloc(20,66)]);
 const dir=game(t,{'story.rpg':rpgFile({'DATA.SAY':say,'BINSIZE.BIN':sizes(420),'SYS.BIN':sjis('混入させない。')})});
 const [model]=reader.semanticScenes?.(dir)||[];
 assert.deepEqual(model?.records.map(r=>r.text),['の話\n\n始まり。','行く','待つ','次の話。']);
 const [a,b]=model.records.filter(isBody).map(r=>scriptFields(r));
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'Game.exe');
 assert.equal(scripts.backend(exe,'ohrrpgce'),'ohrrpgce');
 assert.deepEqual(scripts.read(dir,exe,'ohrrpgce'),[model]);
 assert.equal(a.kind,'unknown');assert.equal(a.speaker,'unknown');
 assert.deepEqual(a.refs,[{start:0,end:0,ref:'H3'}]);
 assert.deepEqual(a.controls,[{type:'break',at:2},{type:'break',at:3},{type:'wait',at:8}]);
 assert.deepEqual(a.window,{y:20,h:80});assert.deepEqual(b.window,{y:4});
 assert.deepEqual(a.effects,[{start:0,end:8,type:'palette',value:'13'}]);
 assert.deepEqual(a.condition,{instead:{tag:-2,trigger:31},after:{tag:7,target:1,targetKind:'index'}});
 assert.equal(model.choices[0].after,0);
 assert.deepEqual(model.choices[0].options.map(o=>[o.selection,o.target]),[[7,undefined],[-7,undefined]]);
 assert.equal(b.voice,'unknown');
});

test('OHRRPGCE loose BINSIZE belongs to the source list, malformed widths and partial records fail closed',t=>{
 const yes=sayLump([['古い箱。'],['二つ目の箱。']],sjis);
 const dir=game(t,{'game.say':yes,'binsize.bin':sizes(400)});
 assert.deepEqual(reader.semanticSources?.(dir).map(f=>path.basename(f)).sort(),['binsize.bin','game.say']);
 assert.deepEqual(reader.semanticScenes(dir)[0].records.map(r=>r.text),['古い箱。','二つ目の箱。']);
 for(const width of [0,399,402]){
  fs.writeFileSync(path.join(dir,'binsize.bin'),sizes(width));
  assert.deepEqual(reader.semanticScenes(dir),[]);
 }
});

test('OHRRPGCE legacy records keep internal blank lines without interpreting literal tags, repeated text or disabled choices',t=>{
 const rows=['<b>設定</b>','','同じ台詞。'],data=sayLump([rows,rows],sjis);
 sjis('隠れた選択肢').copy(data,349);
 const dir=game(t,{'game.rpg':rpgFile({'story.say':data})});
 const [model]=reader.semanticScenes?.(dir)||[];
 assert.deepEqual(model?.records.map(r=>r.text),[rows.join('\n'),rows.join('\n')]);
 assert.equal(scriptFields(model.records[0]).effects,'unknown');
 assert.deepEqual(model.choices,[]);
});

test('OHRRPGCE a choice-only box never attaches to an unrelated preceding record',t=>{
 const first=sayLump([['隣の箱。']],sjis),next=sayLump([['']],sjis);
 next[348]=1;
 sjis('次へ').copy(next,349);sjis('戻る').copy(next,367);
 const dir=game(t,{'data.say':Buffer.concat([first,next])});
 const [model]=reader.semanticScenes?.(dir)||[];
 assert.deepEqual(model?.choices.map(g=>[g.after,g.options.map(o=>o.text)]),[[-1,['次へ','戻る']]]);
});
