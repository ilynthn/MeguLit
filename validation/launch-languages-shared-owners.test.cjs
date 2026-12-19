// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-19 店主实测 沙耶の唄（沙耶之歌）：启动窗口说「游戏文件夹里没有日语 · 中文剧本」，同一部作品的详情页却是
   「内嵌已适配」「零延迟翻译 已开启」。启动窗口的剧本语言只问 launch-language（只认 RPG Maker、Siglus、Unity、Ren'Py
   这几种能切换剧本的引擎），别的引擎一律答「没有」。没有引擎剧本轨时，要用详情页那两个归属方的结论：
   japanese-presence 说日文剧本在不在，零延迟翻译的本地配对（text-source-worker localPairs）说学习者语言的译文在不在。
   这里的游戏目录是 Nitroplus 那种 launch-language 不认的布局；配对结果由 text-source-worker 的出口给出（真实配对要解包剧本，
   店主真实安装上的结果记在 PR 里）。 */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'launch-shared-'));
process.env.MEGULIT_ROOT=process.env.MEGULIT_WORK=root;
const pairs=new Map();
const workerPath=require.resolve('../services/text-source-worker.cjs');
require.cache[workerPath]={id:workerPath,filename:workerPath,loaded:true,exports:{run:async(_,task,[id])=>{
 if(task!=='localPairs')throw Error('unexpected '+task);return {hasPairs:pairs.get(id)===true};}}};
const store=require('../services/store.cjs'),options=require('../services/launch-options.cjs');
const db=store.openStore(root);
test.after(()=>{try{db.close();}catch{}fs.rmSync(root,{recursive:true,force:true,maxRetries:4});});
const states={};
function game(name,status,paired){
 const dir=path.join(root,'GAL',name);fs.mkdirSync(dir,{recursive:true});
 for(const file of ['saya.exe','script.pak','system.pak','system.dll'])fs.writeFileSync(path.join(dir,file),'x');
 const id='game-'+name;
 db.prepare('INSERT INTO games(id,title,executable) VALUES (?,?,?)').run(id,'沙耶の唄',path.join(dir,'saya.exe'));
 if(status)states[id]={status};
 fs.mkdirSync(path.join(root,'data','config'),{recursive:true});
 fs.writeFileSync(path.join(root,'data','config','original-text.json'),JSON.stringify(states));
 pairs.set(id,paired);
 return id;
}
/* the launch window's rule (web/learning-languages.js): a chosen language the inventory lacks is called missing */
const missing=(inventory,chosen)=>chosen.filter(tag=>!inventory.scriptLanguages.includes(tag));

test('沙耶の唄 restored to Japanese with the Chinese patch paired: the launch window has both scripts',async()=>{
 const id=game('restored','native-japanese',true);
 const {inventory}=await options.details(db,root,null,id);
 assert.deepEqual(missing(inventory,['ja','zh']),[],'启动窗口不再说缺日语 · 中文剧本：'+JSON.stringify(inventory));
 assert.equal(inventory.current,'ja');
 assert.equal(inventory.edition,'','no switchable edition is made up');
 assert.deepEqual(inventory.languages,[],'no playable track is made up');
});

test('Japanese script without a paired translation: only the learner language is missing',async()=>{
 const id=game('unpaired','ready',false);
 const {inventory}=await options.details(db,root,null,id);
 assert.deepEqual(missing(inventory,['ja','zh']),['zh']);
});

test('a Chinese-only script is Chinese, Japanese is still missing; no evidence stays silent',async()=>{
 const zh=game('chinese','chinese-only',false);
 assert.deepEqual(missing((await options.details(db,root,null,zh)).inventory,['ja','zh']),['ja']);
 const unknown=game('unknown','',true);
 assert.deepEqual((await options.details(db,root,null,unknown)).inventory.scriptLanguages,[],'nothing known yet: the first lines decide');
});
