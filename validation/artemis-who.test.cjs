// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Artemis .ast messages carry the speaker in each language table (name = {"name", name="…"}) and the voice beside them
   (vo = {{"vo", file="…", ch="…"}}). Both were skipped (#1420: voiced=0); now the reader gives who and voices, like NeXAS. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const sc=require('../services/original-engines/scenes.cjs'),ar=require('../core/artemis-language.cjs'),original=require('../services/original-text.cjs');
const tmp=(t,name)=>{const r=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),name));t.after(()=>fs.rmSync(r,{recursive:true,force:true}));return r;};
const AST='astver = 2.0\nast = {\n'
 +'\t["0001_0"] = {\n\t\t{"text"},\n\t\ttext = {\n\t\t\tvo = {{"vo", file="hy_0001", ch="hy"}},\n\t\t\tja = {name = {"name", name="隼人"}, {"「もう、大丈夫なのか？」"}},\n\t\t\tcn = {name = {"name", name="隼人"}, {"「已经没事了吗？」"}},\n\t\t},\n\t},\n'
 +'\t["0001_1"] = {\n\t\ttext = {\n\t\t\tja = {{"窓の外は雨だ。"}},\n\t\t\tcn = {{"窗外下着雨。"}},\n\t\t},\n\t},\n'
 +'\t["0001_2"] = {\n\t\ttext = {\n\t\t\tvo = {{"vo", file="ao_0001", ch="ao"}},\n\t\t\tja = {name = {"葵"}, {"「行くぞ」"}},\n\t\t\tcn = {name = {"葵"}, {"「走吧」"}},\n\t\t},\n\t},\n}\n';

test('Artemis .ast: who and voices beside lines; narration has neither',()=>{
 const r=sc.ENGINES.artemis.parse(Buffer.from(AST,'utf8'));
 assert.deepEqual(r.lines,['「もう、大丈夫なのか？」','窓の外は雨だ。','「行くぞ」']);
 assert.deepEqual(r.zh,['「已经没事了吗？」','窗外下着雨。','「走吧」']);
 assert.deepEqual(r.who,['隼人','','葵']);
 assert.deepEqual(r.voices,['hy/hy_0001',null,'ao/ao_0001']);
 const one='astver=2.0\nast={{{"text"},},text={[1]={ja={name={"name",name="滋比古"},{"「はっ……」",},},},[2]={ja={{"鳥の声で目覚めた。",},},},},}\n';
 assert.deepEqual(sc.ENGINES.artemis.parse(Buffer.from(one,'utf8')).who,['滋比古',''],'one text table for the whole file');
 const styled=sc.ENGINES.artemis.parse(Buffer.from('astver=2.0\nast={a={text={ja={name={"name",color="#f00"},{"「はい」"}}}}}\n','utf8'));
 assert.equal(styled.who,undefined,'a named attribute (color) is never the speaker');
 const plain=sc.ENGINES.artemis.parse(Buffer.from('astver=2.0\nast={a={text={ja={{"雨。"}}}}}\n','utf8'));
 assert.equal(plain.who,undefined,'a script without speakers stores nothing');assert.equal(plain.voices,undefined);
});

test('Artemis .ast: the script index keeps the speakers and the provider gives them with a resolved line',t=>{
 const root=tmp(t,'artemis-who-'),dir=path.join(root,'game');fs.mkdirSync(dir,{recursive:true});
 const executable=path.join(dir,'Game.exe');fs.writeFileSync(executable,Buffer.alloc(1024));
 fs.writeFileSync(path.join(dir,'Game.pfs'),ar._internal.pf8([{name:'script\\d01.ast',data:Buffer.from(AST,'utf8')}]));
 const state=original.scanRunning(root,'1',executable);assert.equal(state.runtime?.engine,'artemis');
 assert.deepEqual(JSON.parse(fs.readFileSync(state.runtime.index,'utf8')).who,['隼人','','葵']);
 const p=original.provider(root,executable,{id:'1'});assert.ok(p);
 assert.equal(p.resolve('「行くぞ」')?.speaker,'葵');
 assert.equal(p.resolve('窓の外は雨だ。')?.speaker,undefined,'narration has no speaker');
});
