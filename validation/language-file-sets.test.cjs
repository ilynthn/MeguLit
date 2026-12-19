// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 owner report, ファタモルガーナの館（海市蜃楼之馆）: 换成日文 said 「这个游戏按语言分文件存放，暂不支持」 although the
   library already started fata_jp.exe. The folder below mirrors the real install's file names: one launcher and one archive
   set per language. Switching only changes the library's program; no file in the game folder is written. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');

const FILES=['data.xp3','data_en.xp3','data_jp.xp3','data_zh.xp3','dtcn.xp3','dten.xp3','dtjp.xp3','fata.OLD','fata.cf',
 'fata_cn.exe','fata_en.exe','fata_jp.exe','请读我.txt'];
function folder(t,files=FILES){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-krkr-set-')),game=path.join(root,'game');
 fs.mkdirSync(game);for(const n of files)fs.writeFileSync(path.join(game,n),'MZ '+n);
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 return {root,game};
}
const snapshot=dir=>Object.fromEntries(fs.readdirSync(dir).sort().map(n=>[n,fs.readFileSync(path.join(dir,n),'utf8')]));

test('a KiriKiri folder with one launcher per language is read from the launcher the library starts',t=>{
 const {game}=folder(t),jr=require('../core/japanese-restore.cjs');
 assert.deepEqual(require('../core/profiles/index.cjs').loadEngine('kirikiri').languageFiles,['xp3'],'the KiriKiri engine file declares its per-language archives');
 const ja=jr.detect(game,{executable:path.join(game,'fata_jp.exe')});
 assert.equal(ja.state,'applied',JSON.stringify(ja));
 assert.equal(ja.adapter,'language-file-set');
 assert.deepEqual(ja.files,{ja:['data_jp.xp3','dtjp.xp3'],zh:['data_zh.xp3','dtcn.xp3'],en:['data_en.xp3','dten.xp3']});
 assert.equal(path.basename(ja.translated),'fata_cn.exe');
 const zh=jr.detect(game,{executable:path.join(game,'fata_cn.exe')});
 assert.equal(zh.state,'restorable');assert.equal(path.basename(zh.japanese),'fata_jp.exe');
 assert.equal(jr.detect(game,{executable:path.join(game,'fata_en.exe')}).state,'restorable');
});

test('the file kinds come from the engine files: an undeclared kind is not read as a language set, a declared one is',t=>{
 /* the same layout with another engine's archives: nothing until that engine's file declares them, then the same answer */
 const {game}=folder(t,['data.pck','data_jp.pck','data_cn.pck','game_jp.exe','game_cn.exe']),sets=require('../core/language-file-sets.cjs');
 assert.equal(sets.detect(game,path.join(game,'game_jp.exe')),null);
 const siglus=require('../core/profiles/index.cjs').loadEngine('siglus'),before=siglus.languageFiles;
 siglus.languageFiles=['pck'];t.after(()=>{if(before===undefined)delete siglus.languageFiles;else siglus.languageFiles=before;});
 const d=sets.detect(game,path.join(game,'game_cn.exe'));
 assert.equal(d.state,'restorable');assert.equal(path.basename(d.japanese),'game_jp.exe');
 assert.deepEqual(d.files,{ja:['data_jp.pck'],zh:['data_cn.pck']});
});

test('without per-language launchers the old answer stays',t=>{
 const {game}=folder(t,['data.xp3','data_jp.xp3','data_zh.xp3','game.exe']),jr=require('../core/japanese-restore.cjs');
 assert.equal(jr.detect(game,{executable:path.join(game,'game.exe')}).state,'unsupported');
 assert.equal(jr.detect(game,{}).state,'unsupported');
});

test('换成日文 and 还原 switch the library program between fata_jp.exe and fata_cn.exe without touching the game folder',async t=>{
 const {root,game}=folder(t),before=snapshot(game);
 process.env.MEGULIT_ROOT=root;process.env.MEGULIT_NO_PREWARM='1';
 const restore=require('../core/japanese-restore.cjs')._internal,gameRunning=restore.gameRunning;
 restore.gameRunning=()=>false;t.after(()=>{restore.gameRunning=gameRunning;});
 const store=require('../services/store.cjs'),id='fata-fixture';
 {const db=store.openStore(root);try{db.prepare('INSERT INTO games(id,title,executable) VALUES(?,?,?)').run(id,'ファタモルガーナの館',path.join(game,'fata_jp.exe'));}finally{db.close();}}
 const executable=()=>{const db=store.openStore(root);try{return path.basename(db.prepare('SELECT executable FROM games WHERE id=?').get(id).executable);}finally{db.close();}};
 const dispatch=require('../services/bridge.cjs').dispatch,call=(action,params={})=>dispatch({action,id,...params,requestId:'fata-'+action});
 const first=await call('jp_restore_detect');
 assert.equal(first.state,'applied',`the Japanese launcher is already Japanese, not unsupported: ${JSON.stringify(first)}`);
 const undone=await call('jp_restore_undo');
 assert.equal(undone.launcher,'fata_cn.exe');assert.equal(executable(),'fata_cn.exe');
 assert.equal((await call('jp_restore_detect')).state,'restorable');
 const applied=await call('jp_restore_apply');
 assert.equal(applied.launcher,'fata_jp.exe');assert.equal(executable(),'fata_jp.exe');
 assert.equal((await call('jp_restore_detect')).state,'applied');
 assert.deepEqual(snapshot(game),before,'no game file was written, moved or backed up');
});
