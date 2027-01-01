// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
process.env.MEGULIT_RELAY_BASE??='off';
/* うたわれるもの 散りゆくものへの子守唄（受赞颂者 致逝者的摇篮曲）: 「グアッ!!?」 was read as 「グアッЩ」 (three marks in one cell of the font) and taken for a label:
   no reading, no translation, the game's own line on the screen */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..'),Profiles=require('../core/profiles/index.cjs'),{HookNative}=require('../core/hook-native.cjs');
const tmp=t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-letters-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;};
const chars=text=>'ToMe_CHARS engine=gpu line=3 hidden=1 sw=1280 sh=720 vx=0 vy=0 vw=1280 vh=720 n='+text.length+' rects='+[...text].map((c,i)=>[370+30*i,550,30,32].join()).join(';')+' text='+text;

test('a sentence that ends in marks the font keeps in one cell reaches the reader as it looks, each mark on its share of the cell',t=>{
 const dir=tmp(t);fs.mkdirSync(path.join(dir,'Data','JPN'),{recursive:true});fs.writeFileSync(path.join(dir,'Data','JPN','ScriptEvent.sdat'),'Filename    W/\0\0');fs.writeFileSync(path.join(dir,'Game.exe'),'MZ');
 const engine=require('../services/original-engines/registry.cjs').engineOf(dir)?.name||'unknown',run=engine=>{
  const input={engine,exe:path.join(dir,'Game.exe')},out=[],hook=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>out.push(m),()=>{},()=>1000);t.after(()=>hook.stop());
  hook.trace=()=>{};hook.send=()=>{};hook.drawLog=()=>{};hook.setProfile(Profiles.profileFor(input),input,'7:1');
  hook.charRects(chars('グアッЩ'));hook.source({text:'グアッЩ',sourceName:'utawarerumono',origin:'live'},'');
  return {row:out.find(m=>m.type==='hookCharRects'),line:out.map(m=>m.hookSource).filter(Boolean).at(-1)};};
 const {row,line}=run(engine);
 assert.equal(line,'グアッ!!?');assert.equal(row.text,'グアッ!!?');
 assert.deepEqual(row.rects.map(r=>r.map(Math.round)),[[370,550,30,32],[400,550,30,32],[430,550,30,32],[460,550,10,32],[470,550,10,32],[480,550,10,32]]);
 assert.equal(run('unknown').row.text,'グアッЩ','a game whose font nobody read keeps its letters');
});

const csc=['Framework64','Framework'].map(d=>path.join(process.env.WINDIR||'C:\\Windows','Microsoft.NET',d,'v4.0.30319','csc.exe')).find(f=>fs.existsSync(f));
test('such a sentence is no label in any game: a strange letter behind kana or kanji closes it; buttons and names stay labels',{skip:!csc},t=>{
 const dir=tmp(t),policy=path.join(process.env.MEGULIT_BRIDGE_SOURCES||path.join(root,'native'),'EmbedTextPolicy.cs'),words=['グアッ\u0429','やめろ\u0427','セーブ','ハクオロ','Меню','グアッ！'];
 const type=/class (\w+)/.exec(fs.readFileSync(policy,'utf8'))[1],space=/^namespace ([\w.]+)/m.exec(fs.readFileSync(policy,'utf8'))?.[1];
 fs.writeFileSync(path.join(dir,'p.cs'),'static class P{static void Main(){foreach(var s in new[]{'+words.map(w=>'"'+[...w].map(c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0')).join('')+'"').join(',')+'})System.Console.Write('+(space?space+'.':'')+type+'.Label(s)?"1":"0");}}');
 const made=spawnSync(csc,['/nologo','/codepage:65001','/out:'+path.join(dir,'p.exe'),policy,path.join(dir,'p.cs')],{encoding:'utf8',windowsHide:true});assert.equal(made.status,0,made.stdout);
 assert.equal(spawnSync(path.join(dir,'p.exe'),{encoding:'utf8',windowsHide:true}).stdout,'001110');
});
