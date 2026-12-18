// SPDX-License-Identifier: GPL-3.0-or-later
/* 首页「精选推荐」的排序（web/home-recommend.js，游戏、小说、漫画三个分区共用）：
   有游玩或阅读记录时偏向同类标签、玩过的不再推荐、库里的排到最后；没有记录时按评分和热度排 */
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const load=()=>import(pathToFileURL(path.join(__dirname,'..','web','home-recommend.js')).href);
const game=(vndb,genres,rating,votes,extra={})=>({vndb,genres,themes:[],rating,votes,...extra});
const pick={key:w=>w.vndb,tags:w=>[...w.genres,...w.themes],score:w=>w.rating,votes:w=>w.votes,owned:w=>!!w.gameId};
const ids=list=>list.map(w=>w.vndb);

test('没有记录：按评分和热度综合排，人数少的高分作品压不过公认的好作品，库里的排到最后',async()=>{
 const {recommend}=await load();
 const list=[game('v1',['drama'],7.2,500),game('v2',['horror'],8.9,30000),game('v3',['romance'],9.6,12),game('v4',['mystery'],8.4,9000),game('v5',['drama'],9.1,20000,{gameId:'g5'})];
 assert.deepEqual(ids(recommend(list,pick)),['v2','v4','v1','v3','v5']);
});

test('有游玩记录：偏向玩过的作品的类型，玩得越久的类型、对上的类型越多越靠前；玩过的那部不再推荐',async()=>{
 const {recommend,tasteOf}=await load();
 /* 玩了很久的悬疑、玩过一下的恋爱 */
 const taste=tasteOf([{tags:['mystery','drama'],weight:1+Math.log1p(40)},{tags:['romance'],weight:1}]);
 const list=[game('v1',['horror'],9.2,40000),game('v2',['mystery'],7.8,2000),game('v3',['romance'],8.0,3000),game('v4',['mystery','drama'],7.5,800),game('v9',['mystery'],9.0,10000)];
 const out=ids(recommend(list,{...pick,taste,done:new Set(['v9'])}));
 assert.ok(!out.includes('v9'),'玩过的那部不再推荐：'+out);
 assert.deepEqual(out.slice(0,2),['v4','v2'],'和玩得最久的那部同类的排最前：'+out);
});

test('有记录时库里有但没碰过的作品排到最后；书用同一份规则',async()=>{
 const {recommend,tasteOf}=await load();
 const books=[{key:'bgm1',tags:['romance'],score:8.1,votes:300,bookId:'b1'},{key:'bgm2',tags:['fantasy'],score:7.0,votes:200},{key:'bgm3',tags:['romance','school'],score:7.4,votes:150},{key:'bgm4',tags:['romance'],score:8.8,votes:900,bookId:'b4'}];
 const taste=tasteOf([{tags:['romance','school'],weight:1+3*.6}]);
 const out=recommend(books,{key:w=>w.key,tags:w=>w.tags,score:w=>w.score,votes:w=>w.votes,owned:w=>!!w.bookId,taste,done:new Set(['bgm4'])}).map(w=>w.key);
 assert.deepEqual(out,['bgm3','bgm2','bgm1'],'读过的 bgm4 不推荐，在库里的 bgm1 排最后，同类的 bgm3 在前：'+out);
});
