// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 首页内容（services/home-feed.cjs 和中转 relay/src/home-feed.js）：VNDB 的热门、新作、高分和按类型的作品，Bangumi 的漫画。
   假的 VNDB / Bangumi 回答，不联网。先问中转，中转问不到时本机直连，两边筛法一样；中转只给全年龄，自己缓存。
   成人作品不给（成人类标签评分 ≥ 1；查询只要出过全年龄版的）；截图只要色情和暴力都是 0 的横版；推荐位要四张以上合格截图；
   在 The Seed 里的标上已适配；联网功能关着时不联网；图片只取 VNDB 和 Bangumi 的图床；首页牌上的简介交给库的简介（按信息源顺序和界面语言）。 */
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),test=require('node:test');
const {feed,image,synopsis,subject}=require('../services/home-feed.cjs');
const {seedList}=require('../services/seed-catalog.cjs');
const {pathToFileURL}=require('node:url');
const relayHome=()=>import(pathToFileURL(path.join(__dirname,'..','relay','src','home-feed.js')).href);

const tempRoot=()=>fs.mkdtempSync(path.join(os.tmpdir(),'home-feed-'));
const shot=(n,extra)=>({url:`https://t.vndb.org/sf/0${n}.jpg`,thumbnail:`https://t.vndb.org/st/0${n}.jpg`,sexual:0,violence:0,dims:[1280,720],...extra});
const vn=(id,extra)=>({id,title:'Title '+id,alttitle:'作品 '+id,titles:[{lang:'zh-Hans',title:'中文 '+id}],released:'2025-05-01',rating:80,votecount:500,languages:['ja','zh-Hans'],
 developers:[{name:'Dev',original:'開発'}],image:{url:`https://t.vndb.org/cv/${id}.jpg`,sexual:0,violence:0},screenshots:[1,2,3,4].map(n=>shot(n)),tags:[{id:'g147',rating:2.5,spoiler:0,category:'cont'}],...extra});
function fakeFetch(results,log){return async(url,init)=>{log.push({url:String(url),body:init?.body?JSON.parse(init.body):null});
 if(String(url).startsWith('https://relay.invalid/'))return {ok:false,status:503};
 if(String(url).includes('api.bgm.tv'))return {ok:true,json:async()=>({data:[{id:1,name:'漫画',name_cn:'漫画中文',nsfw:false,images:{common:'https://lain.bgm.tv/c.jpg'},rating:{score:8}},{id:2,name:'成人',nsfw:true,images:{common:'https://lain.bgm.tv/x.jpg'}}]})};
 return {ok:true,json:async()=>({results})};};}

const adultMix=seeded=>[
  vn(seeded),
  vn('v2',{tags:[{id:'g147',rating:2,spoiler:0,category:'cont'},{id:'g83',rating:1.2,spoiler:0,category:'ero'}]}),
  vn('v3',{screenshots:[shot(1),shot(2,{sexual:1}),shot(3,{violence:2}),shot(4,{dims:[600,800]})],image:{url:'https://t.vndb.org/cv/x.jpg',sexual:1,violence:0}}),
  vn('v4',{tags:[{id:'g83',rating:0.4,spoiler:0,category:'ero'}]})];
test('首页内容：中转问不到时直连，去掉成人作品和不合格的截图，推荐位要四张截图，标出已适配',async t=>{
 const root=tempRoot(),relay=process.env.MEGULIT_RELAY_BASE;process.env.MEGULIT_RELAY_BASE='https://relay.invalid';
 t.after(()=>{if(relay===undefined)delete process.env.MEGULIT_RELAY_BASE;else process.env.MEGULIT_RELAY_BASE=relay;fs.rmSync(root,{recursive:true,force:true});});
 const seeded=seedList().find(g=>g.vndb)?.vndb||'v99999';
 const results=adultMix(seeded);
 const log=[];const r=await feed(root,{fetch:fakeFetch(results,log),wait:true});
 assert.equal(r.offline,false);
 assert.deepEqual(r.hot.map(w=>w.vndb),[seeded,'v3','v4'],'成人类标签评分 ≥ 1 的不给');
 const v3=r.hot.find(w=>w.vndb==='v3');
 assert.deepEqual(v3.shots.map(s=>s.url),['https://t.vndb.org/sf/01.jpg'],'只留色情和暴力都是 0 的横版截图');
 assert.equal(v3.cover,'','封面不是全年龄的不给');
 assert.deepEqual(r.spotlight.map(w=>w.vndb),[seeded,'v4'],'推荐位只要有四张合格截图的');
 assert.equal(r.hot[0].seed,true,'在 The Seed 里的标上已适配');
 assert.equal(r.hot[0].zh,'中文 '+seeded);
 assert.ok(r.hot[0].genres.includes('drama'),'类型从 VNDB 标签来');
 assert.deepEqual(r.manga.map(m=>m.zh),['漫画中文'],'Bangumi 的成人作品不给');
 assert.deepEqual(log.filter(x=>x.url.startsWith('https://relay.invalid/')).map(x=>x.url),['https://relay.invalid/api/home/feed','https://relay.invalid/api/home/manga'],'先问过中转');
 const queries=log.filter(x=>x.body);
 assert.equal(queries.length,3);
 for(const q of queries)assert.deepEqual(q.body.filters.at(-1),['release','=',['minage','<',18]],'只查出过全年龄版的作品');
});

test('首页内容：封面评分接近 0 的照给；中转去掉的封面拿作品号补上；原图太大的改取小图',async t=>{
 const root=tempRoot(),relay=process.env.MEGULIT_RELAY_BASE;process.env.MEGULIT_RELAY_BASE='https://relay.test';
 t.after(()=>{if(relay===undefined)delete process.env.MEGULIT_RELAY_BASE;else process.env.MEGULIT_RELAY_BASE=relay;fs.rmSync(root,{recursive:true,force:true});});
 const {safeWork}=await relayHome();assert.deepEqual([.07,1.2].map(sexual=>!!safeWork(vn('v1',{image:{url:'https://t.vndb.org/cv/v1.jpg',sexual,violence:0}})).image),[true,false],'中转同一条线');
 const covers={v1:{url:'https://t.vndb.org/cv/v1.jpg',sexual:.07,violence:0},v2:{url:'https://t.vndb.org/cv/v2.jpg',sexual:1.2,violence:0},v3:{url:'https://t.vndb.org/cv/v3.jpg',sexual:0,violence:null}},bare=Object.keys(covers).map(id=>vn(id,{image:null}));
 const fetcher=async(url,init)=>{url=String(url);if(url.includes('/api/home/feed'))return {ok:true,json:async()=>({hot:bare,fresh:[],top:[vn('v4')]})};if(url.includes('/api/home/manga'))return {ok:true,json:async()=>({manga:[]})};
  return {ok:true,json:async()=>({results:Object.entries(covers).map(([id,image])=>({id,image}))})};};
 const r=await feed(root,{fetch:fetcher,wait:true});
 assert.deepEqual(r.hot.map(w=>w.cover),['https://t.vndb.org/cv/v1.jpg','',''],'十几人里一个人投了「有点性感」的照给；真有成人内容的、没评过分的不给');
 const asked=[],big=async url=>{asked.push(String(url));if(String(url).startsWith('https://relay.test'))return {ok:false,status:502};return {ok:true,headers:{get:()=>'image/jpeg'},arrayBuffer:async()=>Buffer.alloc(String(url).includes('/cv.t/')?10:5*1024*1024)};};
 assert.match(await image(root,'https://t.vndb.org/cv/65/101465.jpg',{fetch:big}),/^data:image\/jpeg;/,'原图超过 4 MB 的改取小图');assert.equal(asked.at(-1),'https://t.vndb.org/cv.t/65/101465.jpg');
});

test('首页内容：刚装好第一次没取到，几秒后再问就有；取到过的失败了才歇 10 分钟',async t=>{
 const root=tempRoot(),relay=process.env.MEGULIT_RELAY_BASE;process.env.MEGULIT_RELAY_BASE='https://relay.invalid';
 t.after(()=>{if(relay===undefined)delete process.env.MEGULIT_RELAY_BASE;else process.env.MEGULIT_RELAY_BASE=relay;fs.rmSync(root,{recursive:true,force:true});});
 const at=Date.parse('2026-12-26T00:00:00Z'),log=[],down=async url=>{log.push(url);throw Error('ETIMEDOUT');};
 assert.equal((await feed(root,{fetch:down,now:at,wait:true})).offline,true);
 const r=await feed(root,{fetch:fakeFetch([vn('v1')],[]),now:at+3000,wait:true});
 assert.deepEqual([r.offline,r.hot.map(w=>w.vndb)],[false,['v1']],'第一次没取到，3 秒后再问要取得到');
 const day=at+24*36e5;await feed(root,{fetch:down,now:day,wait:true});const asked=log.length;
 assert.deepEqual((await feed(root,{fetch:down,now:day+60e3,wait:true})).hot.map(w=>w.vndb),['v1'],'有旧的就给旧的');
 assert.equal(log.length,asked,'有旧的时失败后 10 分钟内不再问');
});

test('首页内容：点「再试一次」马上问，不受歇几秒影响；漫画单独取，VNDB 连不上也有；空的不存成 12 小时',async t=>{
 const root=tempRoot(),relay=process.env.MEGULIT_RELAY_BASE;process.env.MEGULIT_RELAY_BASE='https://relay.invalid';
 t.after(()=>{if(relay===undefined)delete process.env.MEGULIT_RELAY_BASE;else process.env.MEGULIT_RELAY_BASE=relay;fs.rmSync(root,{recursive:true,force:true});});
 const at=Date.parse('2027-01-01T00:00:00Z'),down=async()=>{throw Error('ENOTFOUND');};
 assert.equal((await feed(root,{fetch:down,now:at})).offline,true);
 assert.equal((await feed(root,{fetch:fakeFetch([],[]),now:at+100,retry:true})).offline,true,'连上了但一部都没有，不算取到');
 const noVndb=async(url,init)=>{if(String(url).includes('vndb'))throw Error('ETIMEDOUT');return fakeFetch([],[])(url,init);};
 assert.deepEqual((await feed(root,{fetch:noVndb,now:at+200,onlyManga:true})).manga?.map(m=>m.zh),['漫画中文'],'VNDB 连不上，漫画照样有');
 assert.deepEqual((await feed(root,{fetch:fakeFetch([vn('v1')],[]),now:at+300,retry:true})).hot.map(w=>w.vndb),['v1'],'刚失败就点，也马上取到');
});

test('联网：服务进程给每个地址的连接时间够连到海外（Node 默认 250 毫秒，国内连 VNDB 全部超时）',()=>{
 const root=tempRoot();
 try{const r=require('node:child_process').spawnSync(process.execPath,['-e',`require(${JSON.stringify(path.join(__dirname,'..','services','bridge.cjs'))});process.stdout.write('ms='+require('node:net').getDefaultAutoSelectFamilyAttemptTimeout());process.exit(0)`],{env:{...process.env,MEGULIT_ROOT:root,MEGULIT_OFFLINE:'1'},encoding:'utf8',windowsHide:true,timeout:30000});
  assert.ok(Number(/ms=(\d+)/.exec(r.stdout)?.[1])>=2000,r.stdout+r.stderr);}finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('首页内容：联网功能关着时不联网；图片只取 VNDB 和 Bangumi 的图床',async t=>{
 const root=tempRoot(),relay=process.env.MEGULIT_RELAY_BASE;
 t.after(()=>{if(relay===undefined)delete process.env.MEGULIT_RELAY_BASE;else process.env.MEGULIT_RELAY_BASE=relay;fs.rmSync(root,{recursive:true,force:true});});
 const log=[],fetcher=fakeFetch([],log);
 process.env.MEGULIT_RELAY_BASE='off';
 assert.deepEqual(await feed(root,{fetch:fetcher,wait:true}),{spotlight:[],hot:[],fresh:[],top:[],manga:[],offline:true});
 assert.equal(log.length,0,'联网功能关着时不联网');
 process.env.MEGULIT_RELAY_BASE='https://relay.invalid';
 const jpeg=Buffer.from([0xff,0xd8,0xff,0xd9]);
 const imgFetch=async url=>{log.push(url);return {ok:true,headers:{get:()=>'image/jpeg'},arrayBuffer:async()=>jpeg};};
 assert.equal(await image(root,'https://example.com/a.jpg',{fetch:imgFetch}),null,'别的地址不取');
 assert.equal(await image(root,'http://t.vndb.org/sf/01.jpg',{fetch:imgFetch}),null,'只取 https');
 const src=await image(root,'https://t.vndb.org/sf/01.jpg',{fetch:imgFetch});
 assert.equal(src,'data:image/jpeg;base64,'+jpeg.toString('base64'));
 assert.equal(await image(root,'https://t.vndb.org/sf/01.jpg',{fetch:async()=>{throw Error('不该再取');}}),src,'取过的从本地拿');
 assert.equal(log.length,1);
});

test('首页中转：服务端筛掉成人内容、缓存，图片只代理 VNDB 和 Bangumi；客户端先走中转',async t=>{
 const {homeGet}=await relayHome();
 const root=tempRoot(),relay=process.env.MEGULIT_RELAY_BASE;process.env.MEGULIT_RELAY_BASE='https://relay.test';
 t.after(()=>{if(relay===undefined)delete process.env.MEGULIT_RELAY_BASE;else process.env.MEGULIT_RELAY_BASE=relay;fs.rmSync(root,{recursive:true,force:true});});
 const seeded=seedList().find(g=>g.vndb)?.vndb||'v99999';
 const upstream=[],store=new Map(),jpeg=new Uint8Array([0xff,0xd8,0xff,0xd9]);
 const cache={match:async r=>store.get(r.url)?.clone(),put:async(r,res)=>{store.set(r.url,res);}};
 const fail=(code,status)=>new Response(JSON.stringify({error:code}),{status});
 const source=fakeFetch(adultMix(seeded),upstream);
 const sourceFetch=async(url,init)=>String(url).startsWith('https://t.vndb.org/')?(upstream.push({url:String(url)}),new Response(jpeg,{headers:{'content-type':'image/jpeg'}})):source(url,init);
 const ask=href=>homeGet(new URL(href),{fail},sourceFetch,cache);
 const first=await (await ask('https://relay.test/api/home/feed')).json();
 assert.deepEqual(first.hot.map(w=>w.id),[seeded,'v3','v4'],'中转不给成人类标签评分 ≥ 1 的作品');
 const v3=first.hot.find(w=>w.id==='v3');
 assert.deepEqual([v3.image,v3.screenshots.map(x=>x.url)],[null,['https://t.vndb.org/sf/01.jpg']],'中转只给色情暴力都是 0 的封面和横版截图');
 assert.ok(first.hot.every(w=>w.tags.every(x=>x.category!=='ero')),'成人类标签本身也不给');
 for(const q of upstream.filter(x=>x.body))assert.deepEqual(q.body.filters.at(-1),['release','=',['minage','<',18]],'中转只查出过全年龄版的作品');
 const asked=upstream.length;await ask('https://relay.test/api/home/feed');
 assert.equal(upstream.length,asked,'第二次从缓存给，不再问 VNDB');
 assert.deepEqual((await (await ask('https://relay.test/api/home/manga')).json()).manga.map(m=>m.name_cn),['漫画中文'],'Bangumi 的成人作品不给');
 await ask('https://relay.test/api/home/feed?tags=147.2,3');
 const [both,fallback]=upstream.slice(-2).map(x=>x.body.filters.slice(-3,-1));
 assert.deepEqual(both,[['or',['tag','=',['g2',0,1.8]],['tag','=',['g147',0,1.8]]],['or',['tag','=',['g3',0,1.8]]]],'类型按标签号查，两组都要');
 assert.deepEqual(fallback[1],['or',['tag','=',['g2',0,1.8]],['tag','=',['g147',0,1.8]]],'两组一起不到八部时只按第一组');
 assert.equal((await ask('https://relay.test/api/home/feed?tags=x')).status,400);
 assert.equal((await ask('https://relay.test/api/home/img?u='+encodeURIComponent('https://example.com/a.jpg'))).status,400,'别的图床不代理');
 assert.equal((await ask('https://relay.test/api/home/img?u='+encodeURIComponent('http://t.vndb.org/sf/01.jpg'))).status,400,'只代理 https');
 const img=await ask('https://relay.test/api/home/img?u='+encodeURIComponent('https://t.vndb.org/sf/01.jpg'));
 assert.equal(img.headers.get('content-type'),'image/jpeg');
 /* 线上 Workers 的 fetch 只认 follow 和 manual，写 error 直接抛错，首页的图就全部 502 */
 const workers=answer=>async(url,init)=>{if(init?.redirect&&!['follow','manual'].includes(init.redirect))throw TypeError('Invalid redirect value, must be one of "follow" or "manual"');return answer();};
 const imageVia=fetcher=>homeGet(new URL('https://relay.test/api/home/img?u='+encodeURIComponent('https://t.vndb.org/sf/09.jpg')),{fail},fetcher,null);
 assert.equal((await imageVia(workers(()=>new Response(jpeg,{headers:{'content-type':'image/jpeg'}})))).status,200,'在 Workers 上取得到图');
 assert.equal((await imageVia(workers(()=>new Response(null,{status:302,headers:{location:'https://example.com/a.jpg'}})))).status,502,'跳到别处的不跟');

 /* 客户端：中转通着时列表和图片只问中转；直连 VNDB 只为补封面，连不上也不影响 */
 const client=[];
 const viaRelay=async(url,init)=>{client.push(String(url));if(!String(url).startsWith('https://relay.test/')){assert.equal(JSON.parse(init.body).fields,'image.url,image.sexual,image.violence','直连只为补中转没给的封面');throw Error('连不上');}return ask(String(url));};
 const r=await feed(root,{fetch:viaRelay,wait:true});
 assert.deepEqual(r.hot.map(w=>w.vndb),[seeded,'v3','v4']);
 assert.deepEqual(r.spotlight.map(w=>w.vndb),[seeded,'v4']);
 assert.equal(r.hot[0].seed,true);
 assert.ok(r.hot[0].genres.includes('drama'),'类型在客户端从标签归');
 assert.deepEqual(r.manga.map(m=>m.zh),['漫画中文']);
 const g=await feed(root,{fetch:viaRelay,genres:['drama'],wait:true});
 assert.ok(g.genre.length>0);
 assert.match(client.filter(url=>url.startsWith('https://relay.test/')).at(-1),/^https:\/\/relay\.test\/api\/home\/feed\?tags=[\d.]+$/);
 const src=await image(root,'https://t.vndb.org/sf/01.jpg',{fetch:viaRelay});
 assert.equal(src,'data:image/jpeg;base64,'+Buffer.from(jpeg).toString('base64'));
 assert.equal(client.at(-1),'https://relay.test/api/home/img?u='+encodeURIComponent('https://t.vndb.org/sf/01.jpg'),'图片经中转取');
});

test('首页简介：交给库的简介，带上作品号、标题、界面语言和信息源顺序；联网关着或作品号不对时不问',async t=>{
 const root=tempRoot(),relay=process.env.MEGULIT_RELAY_BASE;
 t.after(()=>{if(relay===undefined)delete process.env.MEGULIT_RELAY_BASE;else process.env.MEGULIT_RELAY_BASE=relay;fs.rmSync(root,{recursive:true,force:true});});
 const asked=[],synopses={get:async q=>{asked.push(q);return {text:'あらすじ',lang:'ja'};}};
 process.env.MEGULIT_RELAY_BASE='https://relay.invalid';
 assert.deepEqual(await synopsis(root,'v17',{title:'作品',latin:'Sakuhin',locale:'en',synopses}),{text:'あらすじ',lang:'ja'});
 assert.equal(asked.length,1);
 assert.deepEqual([asked[0].vndbId,asked[0].titles,asked[0].lang,Array.isArray(asked[0].sources)&&asked[0].sources.length>0],['v17',['作品','Sakuhin'],'en',true]);
 assert.equal(await synopsis(root,'17',{synopses}),null,'作品号不对不问');
 process.env.MEGULIT_RELAY_BASE='off';
 assert.equal(await synopsis(root,'v17',{synopses}),null,'联网关着不问');
 assert.equal(asked.length,1);
});

test('首页小说和漫画分区：Bangumi 条目给作者、简介、标签和封面；成人条目、作品号不对和联网关着时不给',async t=>{
 const root=tempRoot(),relay=process.env.MEGULIT_RELAY_BASE;
 t.after(()=>{if(relay===undefined)delete process.env.MEGULIT_RELAY_BASE;else process.env.MEGULIT_RELAY_BASE=relay;fs.rmSync(root,{recursive:true,force:true});});
 process.env.MEGULIT_RELAY_BASE='https://relay.invalid';
 const asked=[],raw=(id,extra)=>({id,type:1,name:'小説 '+id,name_cn:'小说 '+id,date:'2013-04-10',summary:'故事 '+id,platform:'小说',nsfw:false,
  infobox:[{key:'作者',value:'作者 '+id},{key:'出版社',value:'電撃文庫'}],tags:[{name:'轻小说',count:50},{name:'恋爱',count:20},{name:'少',count:1}],
  images:{common:`https://lain.bgm.tv/pic/cover/c/${id}.jpg`},rating:{score:8.4,total:900},...extra});
 const fetcher=async url=>{asked.push(String(url));const id=Number(String(url).split('/').pop());return new Response(JSON.stringify(raw(id,id===902?{nsfw:true}:{})),{status:200,headers:{'content-type':'application/json'}});};
 assert.deepEqual(await subject(root,'bgm901',{fetch:fetcher}),{id:'901',title:'小説 901',zh:'小说 901',author:'作者 901',artist:'',publisher:'電撃文庫',isbn:'',year:2013,
  summary:'故事 901',tags:['轻小说','恋爱'],cover:'https://lain.bgm.tv/pic/cover/c/901.jpg',score:8.4,votes:900,comic:false,lang:'ja',count:0});
 assert.deepEqual(asked,['https://api.bgm.tv/v0/subjects/901']);
 await subject(root,'901',{fetch:fetcher});assert.equal(asked.length,1,'问过的半小时内不再问');
 await assert.rejects(subject(root,'bgm902',{fetch:fetcher}),/NOT_A_BOOK/,'成人条目不给');
 await assert.rejects(subject(root,'bgm0',{fetch:fetcher}),/BAD_SUBJECT/);
 process.env.MEGULIT_RELAY_BASE='off';
 await assert.rejects(subject(root,'bgm903',{fetch:fetcher}),/OFFLINE/,'联网关着不问');
 assert.equal(asked.length,2);
});

test('首页小说和漫画分区的简介：繁体和简繁混写的转成简体（著按词分）、只有日文的用不同版本的中文简介、去掉末尾编者注',async t=>{
 const root=tempRoot(),relay=process.env.MEGULIT_RELAY_BASE;
 t.after(()=>{if(relay===undefined)delete process.env.MEGULIT_RELAY_BASE;else process.env.MEGULIT_RELAY_BASE=relay;fs.rmSync(root,{recursive:true,force:true});});
 process.env.MEGULIT_RELAY_BASE='https://relay.invalid';
 /* 2026-12-18 的 Bangumi 原文：安達としまむら（81467）、十二国記（12818）、SLAM DUNK 完全版（18462）和它的不同版本 SLAM DUNK（36752） */
 const book=(id,name,name_cn,summary,platform='小说')=>({id,type:1,name,name_cn,date:'2013-04-10',summary,platform,nsfw:false,infobox:[],tags:[],images:{},rating:{}});
 const raw={
  81467:book(81467,'安達としまむら','安达与岛村','★高中女孩間的微妙友誼物語就此展開。\r\n\r\n高一女學生安達與島村是好朋友，她們總是膩在一起聊天，\r\n偶爾打桌球，培育著名為友情的情感。\r\n過著日常生活的女高中生──安達與島村。'),
  12818:book(12818,'十二国記','十二国记','《十二国记》是小野不由美所著奇幻小说系列作品，故事借由一个日本女高中生卷入异世界的经过，带出庞大的十二个国家的兴衰史。\r\n2002年改编为TV动画。\r\n\r\n文庫未収録：\r\n漂舶'),
  18462:book(18462,'SLAM DUNK 完全版','灌篮高手 完全版','中学3年間で50人もの女性にフラれた高校1年の不良少年・桜木花道は……','漫画'),
  36752:book(36752,'SLAM DUNK','灌篮高手','在国中時期創下五十次失戀紀錄的著名壞學生─櫻木花道，進入了縣立湘北高中。','漫画')};
 const relations={18462:[{id:1608,type:2,relation:'动画'},{id:9093,type:1,relation:'单行本'},{id:36752,type:1,relation:'不同版本'}]};
 const fetcher=async url=>{const m=/\/subjects\/(\d+)(\/subjects)?$/.exec(String(url));const body=m[2]?relations[m[1]]||[]:raw[m[1]];
  return new Response(JSON.stringify(body),{status:body?200:404,headers:{'content-type':'application/json'}});};
 const ada=await subject(root,'81467',{fetch:fetcher});
 assert.equal(ada.summary,'★高中女孩间的微妙友谊物语就此展开。\r\n\r\n高一女学生安达与岛村是好朋友，她们总是腻在一起聊天，\r\n偶尔打桌球，培育着名为友情的情感。\r\n过着日常生活的女高中生──安达与岛村。');
 const twelve=await subject(root,'12818',{fetch:fetcher});
 assert.equal(twelve.summary,'《十二国记》是小野不由美所著奇幻小说系列作品，故事借由一个日本女高中生卷入异世界的经过，带出庞大的十二个国家的兴衰史。\r\n2002年改编为TV动画。','本来就是简体的不动「所著」，末尾的「文庫未収録」去掉');
 const slam=await subject(root,'18462',{fetch:fetcher});
 assert.equal(slam.summary,'在国中时期创下五十次失恋纪录的著名坏学生─樱木花道，进入了县立湘北高中。','只有日文简介时用不同版本的中文简介，同样转成简体');
 assert.equal(slam.zh,'灌篮高手 完全版');
});

test('首页小说和漫画分区的简介：直连 Bangumi 不通、中转可用时，只有日文的条目照样拿到不同版本的中文简介',async t=>{
 const root=tempRoot(),relay=process.env.MEGULIT_RELAY_BASE;
 t.after(()=>{if(relay===undefined)delete process.env.MEGULIT_RELAY_BASE;else process.env.MEGULIT_RELAY_BASE=relay;fs.rmSync(root,{recursive:true,force:true});});
 process.env.MEGULIT_RELAY_BASE='https://relay.example';
 const {novelBangumiGet}=await import('../relay/src/novel-bangumi.js');
 const book=(id,name,summary)=>({id,type:1,name,name_cn:'',date:'2013-04-10',summary,platform:'漫画',nsfw:false,infobox:[],tags:[],images:{},rating:{}});
 const raw={28462:book(28462,'SLAM DUNK 完全版','中学3年間で50人もの女性にフラれた高校1年の不良少年・桜木花道は……'),46752:book(46752,'SLAM DUNK','在国中时期创下五十次失恋纪录的著名坏学生。')};
 const relations={28462:[{id:1608,type:2,relation:'动画'},{id:46752,type:1,relation:'不同版本'}]};
 /* 中转背后的 Bangumi：用中转自己的代码回答，两端的路由一起验证 */
 const upstream=async url=>{const m=/\/subjects\/(\d+)(\/subjects)?$/.exec(String(url));const body=m[2]?relations[m[1]]:raw[m[1]];
  return new Response(JSON.stringify(body),{status:body?200:404,headers:{'content-type':'application/json'}});};
 const fail=(error,status)=>Response.json({error},{status}),asked=[];
 const fetcher=async href=>{const url=new URL(href);asked.push(url.origin+url.pathname);
  if(url.origin!=='https://relay.example')throw Error('direct route unavailable');
  return novelBangumiGet(url,{fail},upstream,null);};
 const slam=await subject(root,'28462',{fetch:fetcher});
 assert.equal(slam.summary,'在国中时期创下五十次失恋纪录的著名坏学生。','直连不通时经中转找到不同版本的中文简介');
 assert.ok(asked.includes('https://relay.example/api/novel/bangumi/subjects/28462/subjects'),'同作其他版本也走中转');
});

test('首页预览：保留晚出现的单语版本，未标记和多语版本不猜截图语言',async t=>{
 const root=tempRoot(),relay=process.env.MEGULIT_RELAY_BASE;process.env.MEGULIT_RELAY_BASE='https://relay.invalid';
 t.after(()=>{if(relay===undefined)delete process.env.MEGULIT_RELAY_BASE;else process.env.MEGULIT_RELAY_BASE=relay;fs.rmSync(root,{recursive:true,force:true});});
 const release=(...languages)=>({languages:languages.map(lang=>({lang}))});
 const shots=[shot(1,{release:release('en','ja')}),shot(2,{release:release('ja')}),...Array.from({length:4},(_,i)=>shot(i+3)),shot(7,{release:release('zh-Hans')}),shot(8,{release:release('en')})];
 const vn1=vn('v9921',{screenshots:shots}),requests=[];
 const v=await feed(root,{fetch:fakeFetch([vn1],requests),wait:true});
 const actual=v.spotlight[0].shots.map(x=>x.lang||null);
 assert.deepEqual(actual,[null,'ja',null,null,null,null,'zh-Hans','en'],'新增语言不会挤掉已有六张，多语版本不被误标为单语');
});
