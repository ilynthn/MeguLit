// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Steam 成就只读本机 Steam 文件：binary KeyValues 解析、选哪个账号、按界面语言取名字、隐藏成就、Steam 进度来源、图标缓存。
   夹具 validation/fixtures/steam-achievements 是虚构的 Steam 客户端目录（账号 1001 最近登录、1002 较早、userdata 里还有 1003），
   由独立的编码器生成，不读真实 Steam 目录，不联网。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const kv=require('../core/binary-kv.cjs'),steam=require('../core/steam-achievements.cjs'),progress=require('../services/game-progress.cjs');
const STEAM=path.join(__dirname,'fixtures','steam-achievements'),STATS=path.join(STEAM,'appcache','stats');
const tempRoot=t=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-progress-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.mkdirSync(path.join(root,'data','config'),{recursive:true});fs.writeFileSync(path.join(root,'data','config','library.json'),JSON.stringify({steamPath:STEAM}));return root;};
const steamGame=appid=>({id:'game-'+appid,source:'steam',executable:'',original:JSON.stringify({library:{appid:String(appid)}})});
const fakeDb=game=>({prepare:()=>({get:id=>id===game.id?game:undefined})});

test('binary KeyValues：嵌套对象、字符串、int32、float、uint64 都读对，截断的文件报错', ()=>{
 const schema=kv.parse(fs.readFileSync(path.join(STATS,'UserGameStatsSchema_480001.bin')));
 const app=schema['480001'];
 assert.equal(app.gamename,'Fixture Novel');
 assert.equal(app.version,3);
 assert.equal(app.build,'12345678901234567','uint64 原样保留成字符串');
 assert.equal(app.stats['3'].default,1.5);
 assert.equal(app.stats['1'].bits['0'].display.name.japanese,'はじめの一歩');
 const bytes=fs.readFileSync(path.join(STATS,'UserGameStats_1002_480001.bin'));
 assert.throws(()=>kv.parse(bytes.subarray(0,bytes.length-12)),/BINARY_KV_TRUNCATED/);
});

test('账号顺序：最近登录的在前，再按登录时间，最后是只在 userdata 里的', ()=>{
 assert.deepEqual(steam.accounts(STEAM),['1001','1002','1003']);
});

test('多个账号取解锁最多的那个：最近登录的只解锁 1 个，较早的账号解锁 3 个，显示 3 个', ()=>{
 const r=steam.read(STEAM,'480001','zh');
 assert.deepEqual([r.unlocked,r.total],[3,5]);
 assert.deepEqual(r.items.filter(item=>item.unlocked).map(item=>[item.id,item.unlockedAt]),[['ACH_START',1690000000],['ACH_SECRET_DONE',1695000000],['ACH_COLLECTOR',1696000000]]);
 assert.equal(r.lastUnlockedAt,1696000000);
});

test('解锁数一样时取最近登录的账号', ()=>{
 const r=steam.read(STEAM,'480002','en');
 assert.deepEqual(r.items.map(item=>[item.name,item.unlocked]),[['Route X',true],['Route Y',false]],'1001（最近登录）解锁的是 X，1002 解锁的是 Y');
});

test('没玩过（没有任何账号的 stats）时全部未解锁；没有 schema 的作品不算 Steam 成就', ()=>{
 const r=steam.read(STEAM,'480003','zh');
 assert.deepEqual([r.unlocked,r.total],[0,2]);
 assert.equal(steam.read(STEAM,'480004','zh'),null);
 assert.equal(steam.read('',  '480001','zh'),null);
});

test('名字和说明按界面语言：中文缺简体用繁体，日文、中文都缺时退回英文；隐藏标记照 schema', ()=>{
 const byId=locale=>Object.fromEntries(steam.read(STEAM,'480001',locale).items.map(item=>[item.id,item]));
 const zh=byId('zh'),ja=byId('ja'),en=byId('en');
 assert.deepEqual([zh.ACH_START.name,zh.ACH_START.desc],['第一步','开始故事']);
 assert.deepEqual([zh.ACH_TRAD.name,zh.ACH_TRAD.desc],['舊信','讀信']);
 assert.deepEqual([ja.ACH_START.name,ja.ACH_TRAD.name,ja.ACH_COLLECTOR.name],['はじめの一歩','Old Letters','Collector']);
 assert.equal(en.ACH_START.name,'First Step');
 assert.deepEqual(Object.values(zh).filter(item=>item.hidden).map(item=>item.id),['ACH_SECRET_DONE','ACH_SECRET_LOCKED']);
});

test('Steam 成就来源：库列表的摘要和详情页的轨道；没有 appid 的作品没有进度', async t=>{
 const root=tempRoot(t),game=steamGame(480001);
 assert.deepEqual(progress.summary(root,game),[{source:'steam-achievements',kind:'achievements',title:{zh:'Steam 成就',en:'Steam achievements',ja:'Steam 実績'},done:3,total:5}]);
 assert.deepEqual(progress.summary(root,steamGame(480003)),[{source:'steam-achievements',kind:'achievements',title:{zh:'Steam 成就',en:'Steam achievements',ja:'Steam 実績'},done:0,total:2}],'没玩过也有总数，算有数据');
 assert.equal(progress.summary(root,{id:'game-x',source:'manual',executable:path.join(root,'nowhere','game.exe'),original:'{}'}),null);
 const {tracks}=await progress.tracks(fakeDb(game),root,game.id,'zh');
 assert.equal(tracks.length,1);
 const [track]=tracks;
 assert.deepEqual([track.source,track.kind,track.title,track.done,track.total,track.lastAt],['steam-achievements','achievements','Steam 成就',3,5,1696000000]);
 const locked=track.items.find(item=>item.id==='ACH_SECRET_LOCKED'),done=track.items.find(item=>item.id==='ACH_START');
 assert.deepEqual([locked.done,locked.hidden,locked.icon],[false,true,'9'.repeat(40)+'.jpg'],'未解锁的用灰图标');
 assert.deepEqual([done.done,done.icon],[true,'a'.repeat(40)+'.jpg']);
 assert.deepEqual(await progress.tracks(fakeDb(steamGame(480004)),root,'game-480004','zh'),{tracks:[]});
});

test('库列表的每部作品带进度摘要（store.games）', t=>{
 const root=tempRoot(t),store=require('../services/store.cjs'),db=store.openStore(root);
 try{
 db.prepare('INSERT INTO games(id,title,source,original) VALUES(?,?,?,?)').run('game-steam','Fixture Novel','steam',JSON.stringify({library:{appid:'480001'}}));
 db.prepare('INSERT INTO games(id,title,original) VALUES(?,?,?)').run('game-plain','Plain','{}');
 const games=Object.fromEntries(store.games(db,root).map(game=>[game.id,game]));
 assert.deepEqual(games['game-steam'].progress,[{source:'steam-achievements',kind:'achievements',title:{zh:'Steam 成就',en:'Steam achievements',ja:'Steam 実績'},done:3,total:5}]);
 assert.equal(games['game-plain'].progress,null);
 }finally{db.close();}
});

test('图标：只按 appid 和文件名从 Steam 公开 CDN 取，缓存后不再联网，不合格的名字不请求', async t=>{
 const root=tempRoot(t),game=steamGame(480001),urls=[];
 const jpeg=Buffer.from([0xff,0xd8,0xff,0xe0,1,2,3,4]);
 const fetcher=async url=>{urls.push(url);return {ok:true,arrayBuffer:async()=>jpeg};};
 const keys=['a'.repeat(40)+'.jpg','9'.repeat(40)+'.jpg','../../evil.jpg'];
 const first=await progress.icons(fakeDb(game),root,game.id,'steam-achievements',keys,{fetcher});
 assert.deepEqual(Object.keys(first.icons).sort(),keys.slice(0,2).sort());
 assert.equal(first.icons[keys[0]],'data:image/jpeg;base64,'+jpeg.toString('base64'));
 assert.deepEqual(urls.sort(),keys.slice(0,2).map(key=>'https://shared.fastly.steamstatic.com/community_assets/images/apps/480001/'+key).sort());
 assert.ok(fs.existsSync(path.join(root,'cache','progress-icons','steam','480001',keys[0])));
 const second=await progress.icons(fakeDb(game),root,game.id,'steam-achievements',keys,{fetcher:async()=>assert.fail('缓存命中时不联网')});
 assert.deepEqual(second.icons,first.icons);
 assert.deepEqual(await progress.icons(fakeDb(game),root,game.id,'cg',keys,{fetcher}),{icons:{}},'没有的来源不请求');
});

test('一个账号的 stats 文件损坏时跳过它，其他账号的成就照常显示', t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-steam-broken-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const copy=(from,to)=>{fs.mkdirSync(to,{recursive:true});for(const d of fs.readdirSync(from,{withFileTypes:true})){const a=path.join(from,d.name),b=path.join(to,d.name);if(d.isDirectory())copy(a,b);else fs.writeFileSync(b,fs.readFileSync(a));}};
 copy(STEAM,root);
 const broken=path.join(root,'appcache','stats','UserGameStats_1002_480001.bin'),bytes=fs.readFileSync(broken);
 fs.writeFileSync(broken,bytes.subarray(0,bytes.length-12));
 const r=steam.read(root,'480001','zh');
 assert.ok(r,'坏掉的 1002 不该让整部作品的成就消失');
 assert.deepEqual([r.unlocked,r.total],[1,5],'只剩完好的 1001：解锁 1 个');
});
