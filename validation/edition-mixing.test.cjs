// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-10 发行版混用 (a player who hooked CLANNAD text and audio: 「适配了民间版然后 steam 版适配有问题」): one work ships
   as several releases (Steam, retail / DL, a fan-translated repack) with their own programs, archives, engines and DRM.
   Nothing one release needs may be used on another:
     - a built-in seed of one release is not given to another release because the engine label of the library and the
       seed's engine folder are spelled differently (retail 沙耶の唄 got the verified Steam seed), and an exe hash or archive
       print a seed lists names its own release whatever the engine label says
     - two seeds of one work that tie on title / VNDB are told apart by the copy's own biggest archive
     - a library record from Steam whose program is a separately placed copy (a Japanese release imported next to it) starts
       that program, not Steam's install of the other release
     - the Chinese-build guide only gives Steam's language steps for a copy Steam installed, not for any copy of a work
       that has a Steam store page
     - importing a Japanese program into a Chinese-only Nitroplus package never brings in a program that needs a licence
       (Steam DRM, DMM, DLsite) the player's own program did not need
   Temporary folders only, never a real game or the real The Seed. */
process.env.MEGULIT_RELAY_BASE='off';// no network: a game start reads the relay's cached answer only
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const P=require('../core/profiles/index.cjs'),GP=require('../core/game-print.cjs');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-editions-'));
test.after(()=>{delete process.env.MEGULIT_SEED_DIR;P.reload();fs.rmSync(root,{recursive:true,force:true});});
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function put(file,data){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,data);return file;}
/* the smallest PE whose section table names SteamStub's .bind section (core/drm-wrap.cjs reads it as Steam DRM) */
function steamStub(size=0x80){const b=Buffer.alloc(Math.max(0x80,size));b.write('MZ',0,'latin1');b.writeUInt32LE(0x40,0x3c);b.write('PE',0x40,'latin1');b.writeUInt16LE(1,0x46);b.writeUInt16LE(0,0x54);b.write('.bind',0x58,'latin1');return b;}

test('the repository seeds: a retail 沙耶の唄 copy gets its own seed, not the verified Steam one',()=>{
 delete process.env.MEGULIT_SEED_DIR;P.reload();
 // What the library records for the 2003 retail release: the registry's engine name, its program, the VNDB work.
 const retail=P.profileFor({exe:'D:\\Games\\沙耶の唄\\saya.exe',title:'沙耶の唄',engine:'Nitroplus (NPA)',vndb:'v97'});
 assert.equal(retail.gameKey,'saya-no-uta-jp');assert.equal(retail.seedStatus,'skeleton');
 const steam=P.profileFor({exe:'D:\\Steam\\steamapps\\common\\The Song of Saya\\Saya_Steam.exe',title:'The Song of Saya',engine:'Nitroplus (NPA)',vndb:'v97',steamAppId:'702050'});
 assert.equal(steam.gameKey,'saya-no-uta','the Steam release keeps the Steam seed');
 // A Steam install has no steam_appid.txt and the engine is not detected yet: the Steam program name still names the release.
 assert.equal(P.profileFor({exe:'D:\\Steam\\steamapps\\common\\The Song of Saya\\Saya_Steam.exe',title:'沙耶の唄',vndb:'v97'}).gameKey,'saya-no-uta');
});

/* ---- seeds of the fixture, one folder per release ---- */
const seedRoot=path.join(root,'The Seed');
function seed(engine,slug,{builds=[],exe=[],titles=[],prints={},status='skeleton'}={}){
 put(path.join(seedRoot,engine,slug,'game.json'),JSON.stringify({schema:'megulit.game-diff',version:1,key:sha(slug),layer:'game',source:'official',mode:'hide',settings:{},
  exe:'',engine,app:'test',issuedAt:'',prints,seedFormat:1,status,slug,builds,match:{exe,titles}}));}
const retailExe=put(path.join(root,'retail','saya.exe'),'MZ retail program'),retailHash=sha(fs.readFileSync(retailExe));
seed('nitropak','saya-retail',{builds:[retailHash],exe:['saya.exe'],titles:['沙耶の唄'],prints:{vndb:'v97'}});
seed('nitroplus','saya-steam',{exe:['Saya_Steam.exe'],titles:['沙耶の唄','The Song of Saya'],prints:{vndb:'v97',steam:'702050'},status:'verified'});
seed('siglus','clannad-steam',{exe:['SiglusEngine_Steam.exe'],titles:['CLANNAD'],prints:{vndb:'v4'}});
const aokanaExe=put(path.join(root,'aokana','Aokana.exe'),'MZ aokana'),aokanaHash=sha(fs.readFileSync(aokanaExe));
seed('aokana','aokana',{builds:[aokanaHash],exe:['Aokana.exe'],titles:['蒼の彼方のフォーリズム'],prints:{steam:'1044620'}});
const fallbackExe=put(path.join(root,'fallback','Fallback.exe'),'MZ fallback'),fallbackHash=sha(fs.readFileSync(fallbackExe));
seed('garbro','fallback-work',{builds:[fallbackHash],titles:['Fallback']});
// 虚ノ少女: the original release (Innocent Grey) and the Steam remaster (Artemis) carry the same title and VNDB id.
seed('artemis','shell-remaster-steam',{exe:['TheShell2.exe'],titles:['虚ノ少女'],prints:{vndb:'v5922',steam:'2712550'}});
seed('innocentgrey','utsuro-original',{exe:['Innocentsetup.exe'],titles:['虚ノ少女'],prints:{vndb:'v5922'}});
// Two releases of one work with the same title, VNDB id and engine; only their archives differ.
const dlPack=put(path.join(root,'dl','data.xp3'),Buffer.alloc(3<<20,1)),steamPack=put(path.join(root,'steam-copy','data.xp3'),Buffer.alloc(3<<20,2));
put(path.join(root,'dl','game_crack.exe'),'MZ cracked');
seed('kirikiri','work-a-steam',{exe:['work.exe'],titles:['Work'],prints:{vndb:'v500',pack:GP.headTail(steamPack,1<<20)}});
seed('kirikiri','work-b-dl',{exe:['work.exe'],titles:['Work'],prints:{vndb:'v500',pack:GP.headTail(dlPack,1<<20)}});
const fixtureSeeds=()=>{process.env.MEGULIT_SEED_DIR=seedRoot;P.reload();const errors=require('../core/profiles/seed.cjs').seeds().errors;assert.deepEqual(errors,[],'the fixture seeds are valid');};

test('a seed\'s engine folder spelled differently from the library\'s engine name never hands the work to another release',()=>{
 fixtureSeeds();
 const named=P.profileFor({exe:retailExe,title:'沙耶の唄',engine:'Nitroplus (NPA)',vndb:'v97'});
 assert.equal(named.gameKey,'saya-retail','the retail program name and title name the retail seed');
 const hashed=P.profileFor({exe:retailExe,title:'沙耶の唄',engine:'Nitroplus (NPA)',vndb:'v97',exeSha256:retailHash});
 assert.equal(hashed.gameKey,'saya-retail');assert.equal(hashed.match,'exe','the exe hash the seed lists names the build');
 // The library labels a Unity scenario framework as "Unity (<framework>)"; the seed is filed under the framework.
 const aokana=P.profileFor({exe:aokanaExe,title:'蒼の彼方のフォーリズム',engine:'Unity (Aokana)',exeSha256:aokanaHash});
 assert.equal(aokana.gameKey,'aokana');assert.equal(aokana.match,'exe');
 assert.equal(P.profileFor({exe:path.join(root,'patched','Aokana.exe'),title:'蒼の彼方のフォーリズム',engine:'Unity (Aokana)',steamAppId:'1044620'}).gameKey,'aokana','an updated build of the same release');
 // A seed made through the GARbro fallback is filed under 'garbro', which no library engine name says; its exe hash still names it.
 const fallback=P.profileFor({exe:fallbackExe,title:'Fallback',engine:'KaGuYa',exeSha256:fallbackHash});
 assert.equal(fallback.gameKey,'fallback-work');assert.equal(fallback.match,'exe');
 assert.match(P.profileFor({exe:fallbackExe,title:'Fallback',engine:'KaGuYa'}).gameKey,/^auto-/,'without its build the engine still rules it out');
});

test('what already told releases apart still does: the Steam release, and an engine that differs',()=>{
 fixtureSeeds();
 assert.equal(P.profileFor({exe:'D:\\Steam\\steamapps\\common\\Saya\\Saya_Steam.exe',title:'沙耶の唄',engine:'Nitroplus (NPA)',vndb:'v97',steamAppId:'702050'}).gameKey,'saya-steam');
 // CLANNAD: the 2004 release is RealLive, the Steam release is SiglusEngine; the Steam seed is not the RealLive one's.
 const realLive=P.profileFor({exe:'D:\\Games\\CLANNAD\\RealLive.exe',title:'CLANNAD',engine:'RealLive',vndb:'v4'});
 assert.match(realLive.gameKey,/^auto-/);assert.equal(realLive.seedStatus,'');
 assert.equal(P.profileFor({exe:'D:\\Games\\CLANNAD\\SiglusEngine_Steam.exe',title:'CLANNAD',engine:'SiglusEngine',vndb:'v4'}).gameKey,'clannad-steam');
});

test('two seeds of one work that tie on title and VNDB: the copy\'s own biggest archive picks its release',()=>{
 fixtureSeeds();
 // No archive print, engine not known yet: a copy that shows no Steam app id is not given the seed of the Steam release.
 const original=P.profileFor({exe:'D:\\Games\\虚ノ少女\\renamed.exe',title:'虚ノ少女',vndb:'v5922'});assert.equal(original.gameKey,'utsuro-original');
 assert.equal(P.profileFor({exe:'D:\\Games\\虚ノ少女\\renamed.exe',title:'虚ノ少女',vndb:'v5922',steamAppId:'2712550'}).gameKey,'shell-remaster-steam');
 const dl=P.profileFor({exe:path.join(root,'dl','game_crack.exe'),title:'Work',engine:'KiriKiri',vndb:'v500'});
 assert.equal(dl.gameKey,'work-b-dl');assert.match(dl.matched,/pack/);
 put(path.join(root,'steam-copy','game_crack.exe'),'MZ cracked steam');
 assert.equal(P.profileFor({exe:path.join(root,'steam-copy','game_crack.exe'),title:'Work',engine:'KiriKiri',vndb:'v500'}).gameKey,'work-a-steam');
});

test('a game diff the relay found by the work alone and made on another engine is another release\'s and is not applied',()=>{
 delete process.env.MEGULIT_SEED_DIR;P.reload();
 const feed=require('../services/auto-profile-feed.cjs'),live=require('../services/self-check-live.cjs'),gameDiff=require('../core/game-diff.cjs'),sign=require('../tools/sign-profile.cjs');
 const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');feed._trust([{id:'t1',alg:'ed25519',publicKey:publicKey.export({format:'der',type:'spki'}).toString('base64')}]);
 try{
  // The official game layer made on the Steam release of CLANNAD (SiglusEngine), filed under the work's VNDB id.
  const doc=sign.signDoc(gameDiff.build({key:sha('clannad-game'),layer:'game',prints:{vndb:'v4'},rev:3,source:'official',mode:'hide',settings:{placement:{firstLineAnchor:'box'}},engine:'siglus',exe:''}),privateKey,'t1');
  const appRoot=path.join(root,'relay-app'),exe=put(path.join(root,'clannad','RealLive.exe'),'MZ retail'),key=sha(fs.readFileSync(exe));
  const answer=match=>({schema:'megulit.game-diff-feed',version:2,key,match,versionLayer:null,gameLayer:{match,key:doc.key,diff:doc},diff:doc,fetchedAt:Date.now()});
  // A start of the game: the relay's cached answer (data/The Seed/<exe>.json) is read when the exe key is bound (self-check-live bindKey).
  const profileOf=(engine,match)=>{put(path.join(feed.dir(appRoot),key+'.json'),JSON.stringify(answer(match)));const input={exe,title:'CLANNAD',engine,vndb:'v4'};
   const reader={root:appRoot,gameExe:exe,gal:{setGameProfile(){},textEffects(){},hooks:{trace(){}}},logVisibility(){}};
   live.start(reader,exe,P.profileFor(input),input,{key});try{return P.profileFor(live.inputOf(live.current()));}finally{live.stop();}};
  // What bindKey hands the kernel for the 2004 release (RealLive): no official game layer from the Siglus release.
  const retail=profileOf('RealLive','vndb');assert.doesNotMatch(retail.layers,/official-game/);assert.equal(retail.placement.firstLineAnchor,P.DEFAULTS.placement.firstLineAnchor);
  assert.doesNotMatch(profileOf('RealLive','title').layers,/official-game/);
  // The Steam release itself, and any copy the relay found by the release's own archive, still take it.
  const steam=profileOf('SiglusEngine','vndb');assert.match(steam.layers,/official-game/);assert.equal(steam.placement.firstLineAnchor,'box');
  assert.match(profileOf('RealLive','pack').layers,/official-game/,'an archive print names the release whatever the engine label says');
 }finally{feed._trust(null);}
});

test('a Steam record whose program is a separately placed release starts that program, not Steam\'s install',()=>{
 const owned=require('../core/steam-owned.cjs');owned._internal.cache.clear();
 const apps=path.join(root,'SteamLibrary','steamapps'),install=path.join(apps,'common','Some VN');
 put(path.join(install,'game.exe'),'MZ steam build');put(path.join(apps,'appmanifest_123450.acf'),'"AppState"\n{\n\t"appid"\t\t"123450"\n\t"installdir"\t\t"Some VN"\n}\n');
 const record={source:'steam',appid:'123450'};
 assert.equal(owned.launchAppid(path.join(install,'game.exe'),record),'123450','Steam\'s own program still starts through Steam');
 // 「导入日文原版」 placed a DL release in its own folder (E338) and the record now starts it (bridge importedExecutable).
 const placed=put(path.join(root,'Some VN (Japanese)','game.exe'),'MZ dl build');
 assert.equal(owned.launchAppid(placed,record),'','the placed release is started directly');
});

test('the Chinese-build guide gives Steam\'s language steps only for a copy Steam installed',()=>{
 const {DatabaseSync}=require('node:sqlite'),cg=require('../services/cn-version-guide.cjs');
 const db=new DatabaseSync(':memory:');db.exec("CREATE TABLE games(id TEXT PRIMARY KEY,title TEXT,executable TEXT,original TEXT NOT NULL DEFAULT '{}',removed_at INTEGER,hidden_at INTEGER,source TEXT,status TEXT)");
 // A fan-translated copy of a work VNDB links to a Steam page: game enrichment stored that page's app id on the record.
 const fan=put(path.join(root,'guide','千恋万花 汉化版','SenrenBanka_chs.exe'),'x');
 const apps=path.join(root,'guide','lib','steamapps'),install=path.join(apps,'common','SenrenBanka');
 const steamExe=put(path.join(install,'SenrenBanka_chs.exe'),'x');put(path.join(apps,'appmanifest_1144400.acf'),'"AppState"\n{\n "appid" "1144400"\n "installdir" "SenrenBanka"\n "UserConfig"\n {\n  "language" "schinese"\n }\n}\n');
 const add=(id,exe)=>db.prepare('INSERT INTO games(id,title,executable,original) VALUES(?,?,?,?)').run(id,id,exe,JSON.stringify({library:{appid:'1144400',vndbId:'v19073'}}));
 add('fan',fan);add('steam',steamExe);
 const opts={online:false,brief:'unknown',restore:{state:'none'},shipped:path.join(root,'none.txt')};
 const g=cg.guide(db,path.join(root,'guide-root'),'fan',opts);assert.equal(g.chinese,true);
 assert.ok(!g.switch.some(x=>x.kind==='steam'),'no 「在 Steam 库里右键 → 属性 → 语言」 for a copy Steam did not install');
 const s=cg.guide(db,path.join(root,'guide-root'),'steam',opts);
 assert.deepEqual(s.switch.find(x=>x.kind==='steam'),{kind:'steam',appid:'1144400',current:'schinese'});
});

test('importing a Japanese program into a Chinese-only Nitroplus package never brings in a licence the copy did not need',()=>{
 const ji=require('../core/japanese-import.cjs');
 const big=tag=>Buffer.concat([Buffer.from('MZ'+tag),Buffer.alloc(210000,tag.length)]);
 const zh=path.join(root,'npa','装甲恶鬼村正 汉化版'),ja=path.join(root,'npa','装甲悪鬼村正 Steam'),dl=path.join(root,'npa','装甲悪鬼村正');
 const chs=put(path.join(zh,'Muramasa_chs.exe'),big('chs'));put(path.join(zh,'nss.npa'),'chinese script');put(path.join(zh,'system.npa'),'chinese system');
 const steamSource=put(path.join(ja,'Muramasa.exe'),steamStub(210000));put(path.join(ja,'nss.npa'),'japanese script');
 const dlSource=put(path.join(dl,'Muramasa.exe'),big('ja'));put(path.join(dl,'nss.npa'),'japanese script');
 const snapshot=()=>Object.fromEntries(fs.readdirSync(zh).map(n=>[n,fs.statSync(path.join(zh,n)).isFile()?sha(fs.readFileSync(path.join(zh,n))):'dir']));
 const before=snapshot();
 assert.throws(()=>ji.preview(zh,chs,steamSource),/IMPORT_SOURCE_NEEDS_LICENCE/);
 assert.throws(()=>ji.apply(zh,chs,steamSource),/IMPORT_SOURCE_NEEDS_LICENCE/);
 assert.deepEqual(snapshot(),before,'nothing in the game folder changed');
 const r=ji.apply(zh,chs,dlSource);assert.equal(r.imported,1);assert.equal(fs.readFileSync(path.join(zh,'Muramasa.exe')).equals(fs.readFileSync(dlSource)),true,'a program that runs on its own is still imported');
});
