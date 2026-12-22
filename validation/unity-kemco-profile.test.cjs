// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const P=require('../core/profiles/index.cjs');

/* a Unity Mono game folder whose Assembly-CSharp carries the given names in its metadata string heap (the way the compiler stores
   them: NUL-ended, a name that ends another one stored as that one's tail) */
function game(names){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-kemco-profile-'));
 const managed=path.join(dir,'game_Data','Managed');fs.mkdirSync(managed,{recursive:true});
 fs.writeFileSync(path.join(dir,'game.exe'),'MZ');
 fs.writeFileSync(path.join(managed,'Assembly-CSharp.dll'),Buffer.concat([Buffer.from('MZ\0#Strings\0'),...names.map(n=>Buffer.from(n+'\0'))]));
 return {dir,exe:path.join(dir,'game.exe')};
}
const KEMCO=['MainScene','nameMessage','messageSprite','parentObject','LastMes','dialogList','waitArray','CurrentFrame','rubyArray','fontSprite','Button','Mes'];

test('an uncalibrated game built on the KEMCO message component gets the component path',()=>{
 const g=game(KEMCO);
 try{
  const p=P.profileFor({engine:'Unity',exe:g.exe,title:'',folder:g.dir});
  assert.ok(p.layers.includes('engine-kemco-uncalibrated'),p.layers);assert.equal(P.get(p,'draw.kemcoSprites'),true);
  assert.equal(P.unityFramework(g.exe),'','not a scenario framework: its scripts stay with the Unity readers');
 }finally{fs.rmSync(g.dir,{recursive:true,force:true});}
});

test('other Unity games, and a KEMCO game somebody calibrated, keep the switch off',()=>{
 const other=game(KEMCO.filter(n=>n!=='waitArray')),g=game(KEMCO);
 try{
  for(const engine of ['Unity','']){const p=P.profileFor({engine,exe:other.exe});assert.equal(P.get(p,'draw.kemcoSprites'),false);assert.ok(!p.layers.includes('engine-kemco-uncalibrated'));}
  /* a diff made for this game (here verified on this PC) ends the advice, as for every engine's uncalibrated layer */
  const calibrated=P.profileFor({engine:'Unity',exe:g.exe,verifiedLocal:{draw:{roles:false}}});
  assert.equal(P.get(calibrated,'draw.kemcoSprites'),false);assert.ok(!calibrated.layers.includes('engine-kemco-uncalibrated'));
  /* another engine's program never gets it */
  assert.equal(P.get(P.profileFor({engine:'KiriKiri',exe:g.exe}),'draw.kemcoSprites'),false);
 }finally{for(const x of [other,g])fs.rmSync(x.dir,{recursive:true,force:true});}
});
