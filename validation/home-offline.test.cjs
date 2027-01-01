// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 首页一次推荐都没取到、又连不上（2027-01-01 店主：「首页咋老这样啊」，整页只剩一行「连不上 VNDB」）。在无头 Edge 里打开真实 web/ 界面，
   联网的回答都是假的，不联网。看用户看得到的：库里有作品时三个分区都摆出他自己的作品，库是空的给添加的入口；
   提示条不贴着搜索栏，旁边的「再试一次」点了马上重取；网络恢复后不用点也换回正常首页。 */
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),test=require('node:test');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startService,startWeb,startEdge,png}=require('./library-views-perf.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const image=(a,b)=>'data:image/png;base64,'+png(120,160,a,b).toString('base64');
const cover=image([110,60,70],[230,200,170]);
const work=n=>({vndb:'v'+n,title:'推荐作品 '+n,latin:'',zh:'',dev:'',released:'2015-04-01',year:2015,rating:8,votes:800,genres:['drama'],themes:[],cover:'https://t.vndb.org/cv/'+n+'.jpg',
 shots:[1,2,3,4].map(i=>({url:`https://t.vndb.org/sf/${n}${i}.jpg`,thumb:`https://t.vndb.org/st/${n}${i}.jpg`}))});
const FEED={spotlight:[1,2,3].map(work),hot:[1,2,3,4].map(work),fresh:[],top:[],offline:false,manga:[1,2,3,4].map(n=>({id:'bgm'+n,title:'おすすめ漫画 '+n,zh:'',cover:'https://lain.bgm.tv/'+n+'.jpg',score:8}))};
const CHART={state:'ok',items:[1,2,3,4].map(n=>({id:'bgm:10'+n,title:'おすすめ小説 '+n,zh:'',cover,score:8,votes:300,year:2010}))};
const book=(id,title,kind,extra)=>({id,title,author:'作者',cover,addedAt:100,lastOpenedAt:null,classification:{kind,genres:[],themes:[]},progress:null,...extra});

async function open(t,{games=[],books=[]}={}){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megu-home-offline-')),root=path.join(temp,'root');fs.mkdirSync(root);
 const service=startService(root),net={up:false,asked:0};let web,edge;
 t.after(async()=>{await edge?.stop();web?.close();await service.stop();await sleep(300);fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:300});});
 for(const [i,title] of games.entries()){const exe=path.join(temp,'g'+i,'game.exe');fs.mkdirSync(path.dirname(exe));fs.writeFileSync(exe,'MZ');await service.call({action:'save_game',title,executable:exe});}
 const call=service.call;
 service.call=(r,ms)=>{const a=r?.action||'';
  if(a==='home')return call(r,ms).then(m=>{for(const g of m.games||[]){g.cover=cover;const n=games.indexOf(g.title);g.lastPlayedAt=n<2?1798000000-n*86400:0;g.addedOrder=n+1;}return m;});
  if(a==='home_feed'){if(!r.genres?.length)net.asked++;return Promise.resolve(r.genres?.length?{genre:[],offline:!net.up}:net.up?FEED:{spotlight:[],hot:[],fresh:[],top:[],manga:[],offline:true});}
  if(a==='charts_view')return Promise.resolve(net.up?CHART:{state:'error',error:'NETWORK',items:[]});
  if(a==='novel_shelf')return Promise.resolve({books,collections:[],totals:{},categoryLabels:{}});
  if(a==='home_image')return Promise.resolve(cover);
  if(a==='home_synopsis'||a==='home_subject')return Promise.resolve(null);
  if(a==='novel_wish_find')return Promise.resolve({});
  return call(r,ms);};
 web=await startWeb(service);
 try{edge=await startEdge(path.join(temp,'edge'));}catch(error){if(error.message==='EDGE_NOT_FOUND'){t.skip('Edge unavailable');return null;}throw error;}
 const {send,evaluate}=edge;
 await send('Emulation.setFocusEmulationEnabled',{enabled:true});
 await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 await openAppPage(edge,'home',`http://127.0.0.1:${web.address().port}/#%7B%7D`);
 const until=async(js,label)=>{const end=Date.now()+20000;while(!await evaluate(js).catch(()=>false)){assert.ok(Date.now()<end,label);await sleep(100);}};
 /* 自己重试的间隔拉长：下面换回正常首页只能是点了按钮，或者网络恢复 */
 await evaluate("import(new URL('home-discover.js',document.querySelector('script[src*=\"app.js\"]').src).href).then(m=>{m.homeTiming.feedRetry=[600000];return 1;})");
 await until("!!document.querySelector('.hd-offline:not([hidden])')",'连不上时有一行说明');
 await evaluate("document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});1");
 const shown=()=>evaluate(`(()=>{const all=s=>[...document.querySelectorAll('.hd '+s)].filter(n=>n.getClientRects().length).map(n=>n.textContent.trim());
  return {heads:all('.hd-h'),lead:all('.hd-spot-title'),cards:all('.hd-pc b'),buttons:all('.hd-body .dh-primary')};})()`);
 const part=k=>evaluate(`document.querySelector('.hd-sw[data-part="${k}"]').click(),1`);
 return {evaluate,until,shown,part,net};
}
const NORMAL="[...document.querySelectorAll('.hc-card')].length>=3&&document.querySelector('.hd-offline').hidden&&![...document.querySelectorAll('.hd-local')].some(n=>n.getClientRects().length)";

test('首页连不上：摆出自己库里的游戏、小说、漫画，「再试一次」马上重取',{timeout:120000},async t=>{
 const p=await open(t,{games:['最近玩的','上次玩的','刚加的','早加的'],books:[book('n1','读到一半的小说','novel',{lastOpenedAt:200,progress:{percent:.4}}),book('n2','没读过的小说','novel',{cover:''}),book('c1','看过的漫画','comic',{lastOpenedAt:300})]});if(!p)return;
 /* 默认的「全部」：游戏、漫画、小说按上次打开的先后摆在一起（2027-01-02 店主：首页四种混着推荐） */
 await p.until("document.querySelector('.hd-part[data-part=all] .hd-pc')?.getClientRects().length>0",'全部分区摆出库里的作品');
 {const all=await p.shown();assert.deepEqual([all.heads,all.lead,all.cards.slice(0,3)],[['接着上次的','最近加的'],['最近玩的'],['上次玩的','看过的漫画','读到一半的小说']]);}
 await p.part('game');
 await p.until("document.querySelectorAll('.hd-part[data-part=game] .hd-pc').length===3",'游戏分区摆出库里的作品');
 assert.deepEqual(await p.shown(),{heads:['接着玩','最近加的'],lead:['最近玩的'],cards:['上次玩的','早加的','刚加的'],buttons:['开始游玩']});
 const gap=await p.evaluate("Math.round(document.querySelector('.hd-offline').getBoundingClientRect().top-document.querySelector('.hd-search').getBoundingClientRect().bottom)");
 assert.ok(gap>=16,'提示条不贴着搜索栏：'+gap);
 await p.part('novel');await p.until("document.querySelector('.hd-part[data-part=novel] .hd-pc')?.getClientRects().length>0&&!document.querySelector('.hd-offline').hidden",'小说分区摆出库里的小说');
 assert.deepEqual(await p.shown(),{heads:['接着读','最近加的'],lead:['读到一半的小说'],cards:['没读过的小说'],buttons:['打开']});
 assert.match(await p.evaluate("document.querySelector('.hd-part[data-part=novel] .hd-pc-card').textContent"),/没读过的小说/,'没有封面的书，牌上写着书名，不是一块空板');
 await p.until("!document.querySelector('.hd-lower').style.height",'换分区后高度放开，不留一大截空白');
 await p.part('manga');await p.until("document.querySelector('.hd-part[data-part=manga] .hd-spot')?.getClientRects().length>0&&!document.querySelector('.hd-offline').hidden",'漫画分区摆出库里的漫画');
 assert.deepEqual((await p.shown()).lead,['看过的漫画']);
 await p.part('game');
 const again="[...document.querySelectorAll('.hd-offline button')].find(b=>/再试一次/.test(b.textContent))";
 const before=p.net.asked;await p.evaluate(again+'.click(),1');
 await p.until("!!"+again+"&&!"+again+".disabled",'没连上，按钮回到能再点');
 assert.ok(p.net.asked>before,'点了真的去取');
 p.net.up=true;await p.evaluate(again+'.click(),1');
 await p.until(NORMAL,'取到了换回正常首页');
 assert.ok((await p.shown()).heads.includes('精选推荐'));
});

test('首页连不上、库是空的：给添加的入口；网络恢复后自己换回正常首页',{timeout:120000},async t=>{
 const p=await open(t);if(!p)return;
 await p.until("!!document.querySelector('.hd-local .dh-primary')",'游戏分区有下一步');
 assert.deepEqual(await p.shown(),{heads:['库里还没有作品'],lead:[],cards:[],buttons:['添加游戏']},'全部分区');
 await p.part('game');await p.until("document.querySelector('.hd-part[data-part=game] .dh-primary')?.getClientRects().length>0",'游戏分区有下一步');
 assert.deepEqual(await p.shown(),{heads:['库里还没有游戏'],lead:[],cards:[],buttons:['添加游戏']});
 for(const [k,head] of [['novel','库里还没有小说'],['manga','库里还没有漫画']]){
  await p.part(k);await p.until(`!!document.querySelector('.hd-part[data-part=${k}] .dh-primary')&&!document.querySelector('.hd-offline').hidden`,k+' 分区有下一步');
  assert.deepEqual(await p.shown(),{heads:[head],lead:[],cards:[],buttons:['导入小说和漫画']});}
 p.net.up=true;await p.evaluate("window.dispatchEvent(new Event('online')),1");
 for(const k of ['manga','novel','game','all']){await p.part(k);await p.until(NORMAL,k+' 分区自己换回正常首页');}
});
