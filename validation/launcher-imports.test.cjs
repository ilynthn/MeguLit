// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 owner report, サノバウィッチ（魔女的夜宴）: after 换成日文 the game would not start (「游戏在窗口准备好前就退出了」).
   SabbatOfTheWitch_crack.exe names patch4.xp3 in its import table, the restore moved patch4.xp3 aside as the Chinese patch,
   and Windows stopped the program at once (0xC0000135). The fixture is a KiriKiri overlay-patch folder whose program imports
   its patch the same way. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');

/* a 32-bit PE whose import table names the given DLLs */
function program(imports){
 const buf=Buffer.alloc(0x400),pe=0x40,opt=pe+24,sect=opt+224;
 buf.write('MZ',0,'latin1');buf.writeUInt32LE(pe,0x3c);buf.write('PE\0\0',pe,'latin1');
 buf.writeUInt16LE(0x14c,pe+4);buf.writeUInt16LE(1,pe+6);buf.writeUInt16LE(224,pe+20);buf.writeUInt16LE(0x102,pe+22);
 buf.writeUInt16LE(0x10b,opt);buf.writeUInt32LE(16,opt+92);buf.writeUInt32LE(0x1000,opt+96+8);buf.writeUInt32LE(20*(imports.length+1),opt+96+12);
 buf.write('.idata',sect,'latin1');buf.writeUInt32LE(0x200,sect+8);buf.writeUInt32LE(0x1000,sect+12);buf.writeUInt32LE(0x200,sect+16);buf.writeUInt32LE(0x200,sect+20);
 let name=0x200+20*(imports.length+1)+8;
 imports.forEach((n,i)=>{buf.writeUInt32LE(0x1000+(name-0x200),0x200+i*20+12);buf.write(n+'\0',name,'latin1');name+=n.length+1;});
 return buf;
}
function folder(t,files){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-imports-')),game=path.join(root,'作品 [汉化硬盘版]');
 fs.mkdirSync(game);for(const [f,c] of Object.entries(files)){fs.mkdirSync(path.dirname(path.join(game,f)),{recursive:true});fs.writeFileSync(path.join(game,f),c);}
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return {root,game};
}
const RELEASE={'data.xp3':'DATA','data.xp3.sig':'s','voice.xp3':'VOICE','voice.xp3.sig':'s','game.sig':'s'};

test('换成日文 does not move aside a patch the launcher loads at start, and says why',async t=>{
 const {game}=folder(t,{...RELEASE,'game.exe':program(['KERNEL32.dll','patch.xp3']),'patch.xp3':'PATCH'});
 const jr=require('../core/japanese-restore.cjs'),jio=require('../core/japanese-import-original.cjs'),exe=path.join(game,'game.exe');
 const d=jr.detect(game,{executable:exe});
 assert.equal(d.state,'launcher-needs-patch',`not offered as restorable: ${JSON.stringify(d)}`);assert.deepEqual(d.files,['patch.xp3']);
 await assert.rejects(jio.apply(game,game,exe),/RESTORE_LAUNCHER_NEEDS_FILE/);
 assert.equal(fs.readFileSync(path.join(game,'patch.xp3'),'utf8'),'PATCH','the patch stays where the launcher loads it');
 assert.equal(fs.existsSync(path.join(game,'.megulit-japanese-import')),false);
});

test('a launcher that does not load the patch is still restored as before',async t=>{
 const {game}=folder(t,{...RELEASE,'game.exe':program(['KERNEL32.dll','USER32.dll']),'patch.xp3':'PATCH'});
 const jr=require('../core/japanese-restore.cjs'),jio=require('../core/japanese-import-original.cjs'),exe=path.join(game,'game.exe');
 assert.equal(jr.detect(game,{executable:exe}).state,'restorable');
 assert.equal((await jio.apply(game,game,exe)).removed,1);
});

test('a file the program loads that the restore moved aside is named before launch, a missing system DLL is not',t=>{
 const {game}=folder(t,{...RELEASE,'game.exe':program(['KERNEL32.dll','msvcr90.dll','patch.xp3']),'.megulit-japanese-import/files/patch.xp3':'PATCH'});
 const li=require('../core/launcher-imports.cjs');
 assert.deepEqual(li.missing(path.join(game,'game.exe')),[{file:'patch.xp3',backup:path.join('.megulit-japanese-import','files','patch.xp3')}]);
});

/* 2026-12-22 every NW.js and Electron game (TyranoScript, RPG Maker MV/MZ) names WINSPOOL.DRV in its import table. It is not a
   .dll and is not in the game folder, so each of them was refused with LAUNCHER_FILE_MISSING though Windows supplies it. */
test('a file Windows supplies under another extension does not stop the launch, one nobody supplies still does',t=>{
 const {root,game}=folder(t,{'game.exe':program(['KERNEL32.dll','WINSPOOL.DRV','patch.xp3'])});
 const system=path.join(root,'System32');fs.mkdirSync(system);fs.writeFileSync(path.join(system,'winspool.drv'),'');
 const li=require('../core/launcher-imports.cjs');
 assert.deepEqual(li.missing(path.join(game,'game.exe'),[system]),[{file:'patch.xp3',backup:''}]);
});

test('the launch stops before starting the program and the page names the file and the way back',async t=>{
 const {root,game}=folder(t,{...RELEASE,'SabbatOfTheWitch_crack.exe':program(['KERNEL32.dll','patch4.xp3']),'.megulit-japanese-import/files/patch4.xp3':'PATCH'});
 process.env.MEGULIT_ROOT=root;process.env.MEGULIT_NO_PREWARM='1';
 const store=require('../services/store.cjs'),id='sanoba-fixture';
 {const db=store.openStore(root);try{db.prepare('INSERT INTO games(id,title,executable) VALUES(?,?,?)').run(id,'サノバウィッチ',path.join(game,'SabbatOfTheWitch_crack.exe'));}finally{db.close();}}
 const dispatch=require('../services/bridge.cjs').dispatch;
 await assert.rejects(dispatch({action:'launch',id,playOnly:true}),e=>e.message==='LAUNCHER_FILE_IN_BACKUP');
 const hint=await dispatch({action:'launch_hint',id,locale:'zh'});
 assert.match(hint.text,/^SabbatOfTheWitch_crack\.exe 启动时要加载 patch4\.xp3，但它已被「换成日文」移进备份文件夹/);
 assert.match(hint.text,/点「还原」放回它/);
});

test('a program that cannot start is never recorded as the Japanese one, and the page says why before 启动',async t=>{
 const {root,game}=folder(t,{...RELEASE,'game_crack.exe':program(['KERNEL32.dll','patch.xp3']),'.megulit-japanese-import/files/patch.xp3':'PATCH'});
 process.env.MEGULIT_ROOT=root;process.env.MEGULIT_NO_PREWARM='1';
 const store=require('../services/store.cjs'),id='crack-fixture',exe=path.join(game,'game_crack.exe');
 const db=store.openStore(root);try{
 db.prepare('INSERT INTO games(id,title,executable) VALUES(?,?,?)').run(id,'サノバウィッチ',exe);
 const gl=require('../services/game-language.cjs');
 assert.throws(()=>gl.originalExecutable(db,id,root,'select',exe),e=>e.message==='LAUNCHER_FILE_IN_BACKUP'&&e.detail==='patch.xp3');
 assert.throws(()=>gl.originalExecutable(db,id,root,'find'),e=>e.message==='LAUNCHER_FILE_IN_BACKUP','自动查找原版 EXE does not pick the program that cannot start');
 assert.equal(require('../services/game-detail.cjs').detail(db,root,id,'zh').launchIssue,'LAUNCHER_FILE_IN_BACKUP');
 }finally{db.close();}
});
