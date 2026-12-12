// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {zip}=require('./helpers/engine-fixtures.cjs');
const sc=require('../services/original-engines/scenes.cjs');
function folder(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inner-story-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;
}
test('Light.vn reads explicit text in Scripts and refuses encrypted scenario entries',t=>{
 const dir=folder(t),file=path.join(dir,'game.vndat'),story='Scripts/chapter/01.txt';
 const files={[story]:'~背景 空.png\n"今日は晴れです。\n.よかった！\n~待機 100\n"また明日。"\n','Scripts/system/menu.txt':'"設定を変更します。','data.txt':'"消去する'};
 fs.writeFileSync(file,zip(files));assert.equal(sc.detect(dir),'lightvn');
 assert.equal(sc.ENGINES.lightvn.scenes(dir)[0].read().toString(),files[story]);
 assert.deepEqual(sc.read('lightvn',dir).flatMap(s=>s.lines),['今日は晴れです。\nよかった！','また明日。']);
 fs.writeFileSync(file,zip(files,{flagged:[story]}));assert.equal(sc.readable('lightvn',dir),false);
 assert.equal(sc.unsupportedReason(dir)?.code,'LIGHTVN_ENCRYPTED_SCRIPT');
});
for(const id of ['evbox','cpk'])test(id+' routes inner scenarios and discards UI, sound and movie resources',t=>{
 const dir=folder(t),file=path.join(dir,'story.cpk');
 const data=new Map([['ui/menu.txt','設定を初期化する。'],['dialog/01.ks','; コメントです\n【花】\n「朝ですよ」[p]'],['dialog/02.dtl','花: おはよう！'],['voice.awb','ボイス素材です。'],['opening.usm','動画素材です。'],['config.json','続きから始めます。']]);
 fs.writeFileSync(file,id==='cpk'?'CPK ':'EVB\0');
 const reader=require('../services/original-engines/'+(id==='cpk'?'cri-cpk':'evb')+'.cjs');
 const entries=Array.from(data,([name,text])=>({name,path:name.split('/'),size:Buffer.byteLength(text),original:Buffer.byteLength(text)}));
 t.mock.method(reader,'list',()=>id==='cpk'?entries:{files:entries});
 const reads=[];t.mock.method(reader,'read',(_,entry)=>{reads.push(entry.name);return Buffer.from(data.get(entry.name));});
 const result=sc.read(id,dir);
 assert.deepEqual(result.flatMap(s=>s.lines),['「朝ですよ」','おはよう！']);
 assert.deepEqual(result.map(s=>s.who),[['花'],['花']]);
 assert.deepEqual(reads,['dialog/01.ks','dialog/02.dtl']);
 for(const s of sc.ENGINES[id].scenes(dir))assert.equal(s.read().toString(),data.get(s.name));
});
