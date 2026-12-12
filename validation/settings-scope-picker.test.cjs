// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-12 按游戏设置 picker (owner: 「白占一整行而且用起来非常难受 那么多游戏要这样找啊」): a game's own settings never show the first
   12 hex digits of their key as the name (「90d4614fa0c2」), the picker finds a game by its Japanese, Chinese or romaji name, and a setting
   counts as the game's own only while it differs from the global one. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {Settings}=require('../services/settings.cjs'),autoProfile=require('../core/auto-profile.cjs');
const web=file=>import(pathToFileURL(path.join(__dirname,'..','web',file)).href);
const HEX12=/^[0-9a-f]{12}$/i;

async function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-scope-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const exe=(folder,name,bytes)=>{const dir=path.join(root,'games',folder);fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,name);fs.writeFileSync(file,bytes);return file;};
 const wa2=exe('WHITE ALBUM2','WA2.exe','wa2'),hoshi=exe('ほしのゆめみ','game.exe','hoshi'),lone=exe('Sakura Sky','Sakura.exe','sakura');
 const key=async file=>autoProfile.exeKey(root,file);
 const keys={wa2:await key(wa2),hoshi:await key(hoshi),lone:await key(lone)};
 const config=path.join(root,'data','config');fs.mkdirSync(config,{recursive:true});
 const global=new Settings(root).read('text');
 fs.writeFileSync(path.join(config,'game-style-profiles.json'),JSON.stringify({version:3,entries:{
  [keys.wa2]:{name:'',prefs:{japaneseSize:Number(global.japaneseSize)+9,translationSize:global.translationSize},sizes:1,savedAt:3},
  [keys.hoshi]:{name:'',prefs:{},sizes:1,savedAt:2},
  [keys.lone]:{name:'',prefs:{},sizes:1,savedAt:1}}}));
 const games=[{id:'g-wa2',title:'WHITE ALBUM2',executable:wa2}];
 return {root,keys,games,global,files:{wa2,hoshi,lone}};
}

test('a game\'s own settings are named after the library game, the program or its folder, never the key',async t=>{
 const {root,keys,games}=await fixture(t);const data=new Settings(root).get('',{games,playing:keys.wa2});
 const byId=Object.fromEntries(data.profiles.map(p=>[p.id,p]));
 for(const p of data.profiles)assert.doesNotMatch(p.name,HEX12,'a hash is shown as a game name');
 assert.equal(byId[keys.wa2].name,'WHITE ALBUM2','library title first');
 assert.equal(byId[keys.wa2].gameId,'g-wa2');
 assert.equal(byId[keys.lone].name,'Sakura','program name when the game is not in the library');
 assert.equal(byId[keys.hoshi].name,'ほしのゆめみ','folder name when the program is called game.exe');
 assert.equal(data.playing,keys.wa2);assert.equal(data.gameKeys['g-wa2'],keys.wa2);
});

test('only settings that differ from the global ones count as the game\'s own, and revert / clear drop them',async t=>{
 const {root,keys,games}=await fixture(t);const settings=new Settings(root);
 const own=()=>settings.get('',{games}).profiles.find(p=>p.id===keys.wa2).overrides;
 assert.deepEqual(own(),['japaneseSize'],'translationSize equals the global value');
 await settings.profileAction({action:'revert',profile:keys.wa2,keys:['japaneseSize']});
 assert.deepEqual(own(),[]);
 await settings.save({scope:'text',profile:keys.wa2,values:{japaneseSize:40}});
 assert.deepEqual(own(),['japaneseSize']);
 await settings.profileAction({action:'clear',profile:keys.wa2});
 assert.deepEqual(own(),[]);
 await settings.profileAction({action:'copyGlobal',profile:keys.wa2});
 assert.deepEqual(own(),[],'the global values copied in are not differences');
 assert.ok(Object.keys(JSON.parse(fs.readFileSync(path.join(root,'data','config','game-style-profiles.json'),'utf8')).entries[keys.wa2].prefs).length>5);
});

test('a library game without settings of its own gets an entry named after it',async t=>{
 const {root}=await fixture(t);const exe=path.join(root,'games','New','Start.exe');fs.mkdirSync(path.dirname(exe),{recursive:true});fs.writeFileSync(exe,'new');
 const {profile}=await new Settings(root).profileAction({action:'create',game:{id:'g-new',title:'サクラノ詩',executable:exe}});
 assert.match(profile,/^[0-9a-f]{64}$/);
 const data=new Settings(root).get(profile,{games:[{id:'g-new',title:'サクラノ詩',executable:exe}]});
 assert.equal(data.profiles.find(p=>p.id===profile).name,'サクラノ詩');
});

test('the picker finds games by Japanese, Chinese, romaji and folder name, and lists the game being played first',async()=>{
 const {scopeItems,scopeRows,matches,romaji}=await web('settings-scope.js');
 assert.equal(romaji('ほしのゆめみ'),'hoshinoyumemi');assert.equal(romaji('シャッフル'),'shaffuru');
 const K=n=>String(n).repeat(64);
 const data={profiles:[{id:K(1),name:'WHITE ALBUM2',overrides:['japaneseSize','gap']},{id:K(2),name:'Sakura',overrides:[]}],gameKeys:{g1:K(1)},playing:K(1)};
 const games=[{id:'g1',title:'WHITE ALBUM2',aliases:['白色相簿2'],executable:'D:\\Games\\WA2\\WA2.exe',lastPlayedAt:5},
  {id:'g2',title:'ほしのゆめみ',aliases:[],executable:'D:\\Games\\planetarian\\game.exe',lastPlayedAt:9},
  {id:'g3',title:'千恋＊万花',aliases:['Senren Banka'],executable:'D:\\Games\\senren\\SenrenBanka.exe'}];
 const items=scopeItems({data,games,locale:'zh'});
 const find=q=>items.filter(item=>matches(item,q)).map(item=>item.name);
 assert.deepEqual(find('white'),['WHITE ALBUM2']);
 assert.deepEqual(find('白色'),['WHITE ALBUM2']);
 assert.deepEqual(find('hoshino'),['ほしのゆめみ']);
 assert.deepEqual(find('planetarian'),['ほしのゆめみ'],'install folder');
 assert.deepEqual(find('senren'),['千恋＊万花']);
 assert.deepEqual(find('Sakura'),['Sakura'],'a game known only by its own settings');
 const rows=scopeRows(items,'','zh');
 assert.equal(rows[0].global,true,'global first');
 assert.equal(rows[1].head,'正在玩');assert.equal(rows[2].name,'WHITE ALBUM2');assert.equal(rows[2].overrides,2);
 assert.ok(rows.some(r=>r.head==='全部游戏'));
 for(const row of rows)if(row.name)assert.doesNotMatch(row.name,HEX12);
 assert.equal(scopeRows(items,'zzzz','zh').length,0);
});
