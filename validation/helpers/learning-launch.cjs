// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');

// Exercise the actual bridge and glyph launcher selection, stopping at the process boundary.
module.exports=function learningLaunch(t,{library}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'learning-launch-')),dir=path.join(root,'game'),exe=path.join(dir,'Game.exe');
 const keys=['MEGULIT_ROOT','MEGULIT_WORK','MEGULIT_RELAY_BASE','MEGULIT_GLYPH_MODE'],previous=keys.map(k=>process.env[k]);
 t.after(()=>{
  keys.forEach((key,i)=>{if(previous[i]===undefined)delete process.env[key];else process.env[key]=previous[i];});
  fs.rmSync(root,{recursive:true,force:true,maxRetries:3});
 });
 process.env.MEGULIT_ROOT=process.env.MEGULIT_WORK=root;
 process.env.MEGULIT_RELAY_BASE='off';
 delete process.env.MEGULIT_GLYPH_MODE;
 for(const d of ['game','native','data/config'])fs.mkdirSync(path.join(root,d),{recursive:true});
 // Only a machine header to let the real locale and glyph selectors pick the x86 helper.
 const pe=Buffer.alloc(256);pe.write('MZ');pe.writeUInt32LE(128,60);pe.write('PE',128);pe.writeUInt16LE(0x14c,132);
 fs.writeFileSync(exe,pe);
 const launcher=path.join(root,'native','MeguLitLaunch32.exe'),dll=path.join(root,'native','MeguLitFont32.dll');
 for(const f of [launcher,dll])fs.writeFileSync(f,'fixture');
 const prefs=path.join(root,'data','config','gal-preferences.json');
 fs.writeFileSync(prefs,JSON.stringify({textRenderer:'placed'}));
 const {launch}=require('../../services/bridge.cjs');
 const game={id:'test',title:'Test',executable:exe,original:JSON.stringify(library?{library}:{})};
 const db={prepare:sql=>({get:()=>sql.startsWith('SELECT * FROM games')?{...game}:undefined,all:()=>[],run(){}})};
 const mock=(file,name,fn)=>t.mock.method(require('../../'+file+'.cjs'),name,fn);
 mock('services/background-games','foreground',async()=>{});
 mock('services/background-games','unmute',async()=>{});
 mock('services/game-process','gameProcess',async()=>'absent');
 mock('services/locale-launch','requiresAdministrator',()=>false);
 mock('services/game-language','originalExecutable',()=>({blocked:false}));
 mock('services/shared-adaptation','importFor',()=>{});
 mock('services/japanese-auto-run','beforeLaunch',()=>{});
 mock('core/drm-wrap','plan',()=>null);
 mock('core/directplay','prepare',()=>({missing:[],declined:[],copied:[]}));
 mock('core/windows-features','prepareDotnet',()=>[]);
 mock('core/windows-features','watch',()=>null);
 mock('core/text-paths-launch','fontDot',()=>null);
 const prepare=mock('core/text-paths-launch','prepare',async()=>null);
 const start=mock('services/game-readiness','startProcess',async()=>({pid:42}));
 const wait=mock('services/game-readiness','waitForVisibleGame',async()=>({pid:42}));
 mock('core/explorer','elevated',async()=>false);/* an administrator's start (CI) would really ask this PC's desktop */
 const appid=mock('core/steam-owned','launchAppid',()=>'');
 const glyphs=require('../../core/glyph-dots.cjs');
 const methods=['wanted','earlyStart','earlyLocale'];
 for(const name of methods)t.mock.method(glyphs,name);
 return {root,dir,exe,launcher,dll,prefs,mock,prepare,start,wait,appid,
  glyphCalls:()=>Object.fromEntries(methods.map(name=>[name,glyphs[name].mock.callCount()])),
  run:(playOnly,runtime=null)=>launch(db,game.id,runtime,false,{playOnly})};
};
