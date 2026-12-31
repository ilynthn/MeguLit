// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* User report 2026-12-31: on Japanese the game has no Chinese script, on the Chinese build it has no Japanese one.
   Switching the language changes the running script of the same game; the pair must survive in both directions. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const ot=require('../services/original-text.cjs');
const JA=['おはよう、今日はいい天気だね。','そうだね、散歩に行こうか。','公園まで歩いてみよう。','帰りにパンを買おうよ。','うん、楽しみにしているね。','それじゃあ、出かけよう。',
 '駅前の本屋に寄ってもいい？','もちろん、時間は十分あるよ。','傘を忘れないでね！','空が少し暗くなってきた。','友達から手紙が届いた。','明日は学校が休みだ。'];
const ZH=['早上好，今天天气真好。','是啊，我们去散步吧。','走到公园去看看吧。','回来的时候买面包吧。','嗯，我很期待。','那么，我们出门吧。',
 '可以顺便去车站前的书店吗？','当然，时间很充足。','别忘了带伞！','天空稍微暗下来了。','朋友寄来了信。','明天学校放假。'];
const script=lines=>Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from('*start\r\n@bg storage="room"\r\n'+lines.map(t=>t+'[p]\r\n').join('@wait time=200\r\n')+'*end\r\n','utf16le')]);
function game(t){
 const top=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-switch-pair-'));t.after(()=>fs.rmSync(top,{recursive:true,force:true}));
 const dir=path.join(top,'game'),exe=path.join(dir,'game.exe'),data=path.join(top,'data');
 fs.mkdirSync(path.join(dir,'scenario'),{recursive:true});fs.writeFileSync(exe,'MZ');
 return {top,exe,data,run(lines){fs.writeFileSync(path.join(dir,'scenario','first.ks'),script(lines));return ot.scanRunning(data,'1',exe);}};
}
/* what the page and the switch itself run after the files changed */
function search(g){const {DatabaseSync}=require('node:sqlite'),db=new DatabaseSync(':memory:');db.exec('CREATE TABLE games(id TEXT,executable TEXT,removed_at TEXT)');db.prepare('INSERT INTO games VALUES(?,?,NULL)').run('1',g.exe);return ot.autoPatch(g.data,db,'1',{drives:false,force:true});}
const lookup=(g,text)=>ot.provider(g.data,g.exe,{id:'1'})?.resolve(text);

test('Japanese first, then the Chinese build: the Japanese lines read before the switch are its original',async t=>{
 const g=game(t);assert.equal(g.run(JA).status,'native-japanese');
 assert.equal(g.run(ZH).status,'ready');
 const line=lookup(g,ZH[1]);assert.equal(line.japanese,JA[1]);
 g.run(JA);await search(g);assert.equal(lookup(g,JA[1])?.translation,ZH[1],'and back on Japanese the Chinese lines are the translation');
 g.run(ZH);assert.equal(lookup(g,ZH[2]).japanese,JA[2],'a second round keeps it');
});

test('Chinese build first, then Japanese: the Chinese lines read before the switch are its translation',t=>{
 const g=game(t);assert.notEqual(g.run(ZH).status,'ready');
 g.run(JA);assert.equal(lookup(g,JA[3])?.translation,ZH[3]);
});

test('another script, or a translation the player removed, is never taken as the other half',t=>{
 const g=game(t);g.run(ZH);
 g.run(['まったく別の物語が始まる。','知らない町の夜だった。']);
 assert.equal(ot.brief(g.data,'1'),'machine');
 const h=game(t);h.run(ZH);h.run(JA);ot.clearPatch(h.data,'1');h.run(ZH);h.run(JA);
 assert.equal(ot.brief(h.data,'1'),'patch-removed');
});

test('a script in another order never gets the wrong sentence: verified pairs win, too few lines to judge by pair nothing',async t=>{
 const moved=[JA[1],JA[0],...JA.slice(2)],g=game(t);g.run(JA);g.run(ZH);
 g.run(moved);await search(g);
 for(const i of [0,1,5])assert.equal(lookup(g,JA[i])?.translation,ZH[i]);
 assert.notEqual(g.run([ZH[2],ZH[1],ZH[0],...ZH.slice(3)]).status,'ready','a Chinese script that disagrees with the verified sentences is not paired by position');
 const h=game(t);h.run(ZH.slice(0,3));h.run([JA[1],JA[0],JA[2]]);await search(h);
 assert.equal(lookup(h,JA[0])?.translation||'','');
});
