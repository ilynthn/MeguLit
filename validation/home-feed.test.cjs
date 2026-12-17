// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 首页内容（services/home-feed.cjs）：VNDB 的热门、新作、高分和按类型的作品，Bangumi 的漫画。假的 VNDB / Bangumi 回答，不联网。
   成人作品不给（成人类标签评分 ≥ 1；查询只要出过全年龄版的）；截图只要色情和暴力都是 0 的横版；推荐位要四张以上合格截图；
   在 The Seed 里的标上已适配；联网功能关着时不联网；图片只取 VNDB 和 Bangumi 的图床。 */
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),test=require('node:test');
const {feed,image}=require('../services/home-feed.cjs');
const {seedList}=require('../services/seed-catalog.cjs');

const tempRoot=()=>fs.mkdtempSync(path.join(os.tmpdir(),'home-feed-'));
const shot=(n,extra)=>({url:`https://t.vndb.org/sf/0${n}.jpg`,thumbnail:`https://t.vndb.org/st/0${n}.jpg`,sexual:0,violence:0,dims:[1280,720],...extra});
const vn=(id,extra)=>({id,title:'Title '+id,alttitle:'作品 '+id,titles:[{lang:'zh-Hans',title:'中文 '+id}],released:'2025-05-01',rating:80,votecount:500,languages:['ja','zh-Hans'],
 developers:[{name:'Dev',original:'開発'}],image:{url:`https://t.vndb.org/cv/${id}.jpg`,sexual:0,violence:0},screenshots:[1,2,3,4].map(n=>shot(n)),tags:[{id:'g147',rating:2.5,spoiler:0,category:'cont'}],...extra});
function fakeFetch(results,log){return async(url,init)=>{log.push({url:String(url),body:init?.body?JSON.parse(init.body):null});
 if(String(url).includes('api.bgm.tv'))return {ok:true,json:async()=>({data:[{id:1,name:'漫画',name_cn:'漫画中文',nsfw:false,images:{common:'https://lain.bgm.tv/c.jpg'},rating:{score:8}},{id:2,name:'成人',nsfw:true,images:{common:'https://lain.bgm.tv/x.jpg'}}]})};
 return {ok:true,json:async()=>({results})};};}

test('首页内容：去掉成人作品和不合格的截图，推荐位要四张截图，标出已适配',async t=>{
 const root=tempRoot(),relay=process.env.MEGULIT_RELAY_BASE;process.env.MEGULIT_RELAY_BASE='https://relay.invalid';
 t.after(()=>{if(relay===undefined)delete process.env.MEGULIT_RELAY_BASE;else process.env.MEGULIT_RELAY_BASE=relay;fs.rmSync(root,{recursive:true,force:true});});
 const seeded=seedList().find(g=>g.vndb)?.vndb||'v99999';
 const results=[
  vn(seeded),
  vn('v2',{tags:[{id:'g147',rating:2,spoiler:0,category:'cont'},{id:'g83',rating:1.2,spoiler:0,category:'ero'}]}),
  vn('v3',{screenshots:[shot(1),shot(2,{sexual:1}),shot(3,{violence:2}),shot(4,{dims:[600,800]})],image:{url:'https://t.vndb.org/cv/x.jpg',sexual:1,violence:0}}),
  vn('v4',{tags:[{id:'g83',rating:0.4,spoiler:0,category:'ero'}]})];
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
 const queries=log.filter(x=>x.body);
 assert.equal(queries.length,3);
 for(const q of queries)assert.deepEqual(q.body.filters.at(-1),['release','=',['minage','<',18]],'只查出过全年龄版的作品');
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
