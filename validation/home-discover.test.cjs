// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-17 首页（web/home-discover.js，店主选定的方向 B）。在无头 Edge 里打开真实 web/ 界面，库里两部游戏，最近玩的是「最近玩的那部」；
   The Seed 推荐、排行、等级、聚合搜索都是假的服务回答，不联网。看用户看得到的：
   问候和等级、搜索框、继续上次那部；推荐作品的日文原名和一句话的出处评分（不是数字下面再标说明）；「因为你在玩 …」；
   在库里的作品是「开始游玩」，不在的是「下载」；点下载按发行版分开列下载源；排行那栏叫「小说」；没有宽字距小标签，
   也没有和标签同名的「首页」标题；搜索时先列库里的。
   截图：MEGULIT_SHOTS=<dir> node --test validation/home-discover.test.cjs */
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),test=require('node:test');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startService,startWeb,startEdge,png}=require('./library-views-perf.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const SHOTS=process.env.MEGULIT_SHOTS||'';

const dataUrl=(w,h,a,b)=>'data:image/png;base64,'+png(w,h,a,b).toString('base64');
const work=(vndb,alttitle,extra)=>({vndb,slug:vndb,status:'ok',engine:'kirikiri',title:alttitle,alttitle,developers:[],zh:'',rating:7.5,votes:800,year:2015,chinese:false,genres:[],themes:[],...extra});

test('首页：问候和等级、搜索、推荐一句话说清楚、能直接选源下载，没有小装饰',{timeout:180000},async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megu-home-discover-'));const root=path.join(temp,'root');fs.mkdirSync(root);
 const service=startService(root);let web,edge;
 t.after(async()=>{await edge?.stop();web?.close();await service.stop();await sleep(300);try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:300});}catch{}});
 for(const [i,title] of ['最近玩的那部','库里的另一部'].entries()){const dir=path.join(temp,'games','g'+i);fs.mkdirSync(dir,{recursive:true});const exe=path.join(dir,'game.exe');fs.writeFileSync(exe,'MZ');
  await service.call({action:'save_game',title,executable:exe});}
 const ids=(await service.call({action:'home'})).games.map(g=>g.id);
 for(const [i,id] of ids.entries()){const file=path.join(temp,'c'+i+'.png');fs.writeFileSync(file,png(240,320,[90+i*40,80,160],[240,230,210]));await service.call({action:'game_cover',id,path:file});}
 const lastTitle='最近玩的那部',inLibrary=ids[1],playedAt=Date.now()-3600e3;
 const works=[
  work('v1','うみねこのなく頃に',{developers:[{name:'07th Expansion',original:'07th Expansion'}],zh:'海猫鸣泣之时',rating:8.87,votes:14000,year:2007,chinese:true,genres:['mystery','drama'],themes:['family']}),
  work('v2','ひぐらしのなく頃に',{genres:['drama'],rating:7.44}),work('v3','星空鉄道とシロの旅',{genres:['drama'],themes:['family'],rating:8.03}),
  work('v4','在库里的那部',{gameId:inLibrary,rating:8.5}),work('v5','評価の低い作品',{rating:6.1})];
 const cover=dataUrl(120,160,[70,60,110],[230,200,170]);
 const chart=board=>({state:'ok',items:[1,2,3,4].map(n=>({rank:n,id:board+n,title:(board==='ln'?'小説 ':'乙女 ')+n,zh:(board==='ln'?'轻小说 ':'乙女 ')+n,cover}))});
 const call=service.call;
 service.call=(r,ms)=>{const a=r?.action||'';
  if(a==='home')return call(r,ms).then(m=>{for(const g of m.games||[])if(g.title===lastTitle){g.lastPlayedAt=playedAt;g.work={genres:['drama'],themes:['family']};}return m;});
  if(a==='seed_discover')return Promise.resolve({works,offline:false});
  if(a==='seed_cover')return Promise.resolve(cover);
  if(a==='seed_synopsis')return Promise.resolve({text:'六軒島で起きる連続殺人。',source:'vndb'});
  if(a==='charts_view')return Promise.resolve(chart(r.board));
  if(a==='xp_state')return Promise.resolve({level:17,into:15,need:600,today:0});
  if(a==='remote_game_library'&&r.operation==='aggregate_search')return Promise.resolve({cursor:'',done:true,meta:{total:2,completed:2},groups:[
   {name:'真红小站',items:[{name:'[07th Expansion] うみねこのなく頃に.rar',url:'https://example.invalid/a.rar',direct:true}]},
   {name:'鲲Galgame',items:[{name:'海猫鸣泣之时 汉化版',url:'https://example.invalid/zh'},{name:'别的作品',url:'https://example.invalid/other'}]}]});
  if(a==='remote_game_library')return Promise.resolve({});
  return call(r,ms);};
 web=await startWeb(service);
 try{edge=await startEdge(path.join(temp,'edge'));}catch(error){if(error.message==='EDGE_NOT_FOUND')return t.skip('Edge unavailable');throw error;}
 const {send,evaluate}=edge;
 await send('Emulation.setFocusEmulationEnabled',{enabled:true}).catch(()=>{});
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 await openAppPage(edge,'home',`http://127.0.0.1:${web.address().port}/#%7B%7D`);
 const until=async(js,label)=>{const deadline=Date.now()+60000;while(!await evaluate(js).catch(()=>false)){assert.ok(Date.now()<deadline,label);await sleep(200);}};
 await until(`!!document.querySelector('.hd .hd-hero:not([hidden]) .hd-desc:not([hidden])')&&!!document.querySelector('.hd-charts:not([hidden])')&&!!document.querySelector('.hd-xp:not([hidden])')`,'首页画出推荐、排行和等级');
 await evaluate(`document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();})`);await sleep(400);
 const shot=async name=>{if(!SHOTS)return;fs.mkdirSync(SHOTS,{recursive:true});const r=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(SHOTS,name+'.png'),Buffer.from(r.data,'base64'));};
 await shot('home');
 const page=await evaluate(`(()=>{const q=s=>document.querySelector(s),txt=s=>q(s)?.textContent.trim()||'',all=s=>[...document.querySelectorAll(s)].map(n=>n.textContent.trim());
  const spaced=[...document.querySelectorAll('.hd *')].filter(n=>n.childElementCount===0&&n.textContent.trim()&&n.getClientRects().length&&parseFloat(getComputedStyle(n).letterSpacing)>1).map(n=>n.textContent.trim());
  return {hello:txt('.hd-hello h1'),xp:txt('.hd-xp'),placeholder:q('[data-hd-search]')?.placeholder,cont:txt('.hd-cont-go'),title:txt('.hd-title'),sub:txt('.hd-sub'),line:txt('.hd-line'),kinds:txt('.hd-kinds'),
   side:txt('.hd-side .hd-h'),picks:all('.hd-pick b'),shelf:[...document.querySelectorAll('.hd-shelf .hd-card')].map(c=>[c.querySelector('b').textContent,c.querySelector('.hd-act').textContent]),
   heads:all('.hd h1,.hd h2,.hd h3'),charts:all('.hd-charts .hd-h'),spaced,heroButtons:all('.hd-acts button')};})()`);
 assert.ok(/^(早上好|下午好|晚上好)/.test(page.hello),'问候还在：'+page.hello);
 assert.match(page.xp,/17/,'问候下面是等级');
 assert.equal(page.placeholder,'搜游戏、小说、漫画');
 assert.equal(page.cont,'继续玩 '+lastTitle);
 assert.equal(page.title,'うみねこのなく頃に','和最近玩的那部类型、题材最像、又不在库里的作品放在推荐位');
 assert.equal(page.sub,'海猫鸣泣之时');
 assert.equal(page.line,'07th Expansion，2007 年。VNDB 8.87，1.4 万人评分，有中文版。','出处和评分是一句话');
 assert.deepEqual(page.heroButtons,['下载']);
 assert.equal(page.side,'因为你在玩 '+lastTitle);
 assert.deepEqual(page.picks,['星空鉄道とシロの旅','ひぐらしのなく頃に'],'右边只列有共同类型的');
 assert.deepEqual(Object.fromEntries(page.shelf),{'在库里的那部':'开始游玩','評価の低い作品':'下载'},'在库里的是开始游玩，不在的是下载');
 assert.deepEqual(page.charts,['小说','乙女游戏']);
 assert.ok(!page.heads.includes('首页'),'没有和标签同名的标题：'+page.heads);
 assert.deepEqual(page.spaced,[],'没有宽字距的小标签');

 await evaluate(`document.querySelector('.hd-acts [data-get]').click()`);
 await until(`/找到/.test(document.querySelector('.hd-pop-line')?.textContent||'')`,'下载源找完');
 await shot('sources');
 const pop=await evaluate(`(()=>[...document.querySelectorAll('.hd-pop section')].map(s=>[s.querySelector('h3').textContent,[...s.querySelectorAll('.hd-src')].map(b=>[b.querySelector('span').textContent,b.querySelector('em').textContent])]))()`);
 assert.deepEqual(pop,[['日文原版',[['真红小站','下载']]],['中文版',[['鲲Galgame','打开']]]],'按发行版分开，对不上名字的不列');
 await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
 assert.equal(await evaluate(`!!document.querySelector('.hd-pop')`),false,'Esc 关掉下载源');

 await evaluate(`(()=>{const i=document.querySelector('[data-hd-search]');i.value='另一部';i.dispatchEvent(new Event('input'));})()`);
 await until(`!!document.querySelector('[data-hits="local"]:not([hidden]) .hd-card')`,'搜索先列库里的');
 const hits=await evaluate(`(()=>({body:document.querySelector('.hd-body').hidden,local:[...document.querySelectorAll('[data-hits="local"] .hd-card b')].map(b=>b.textContent),head:document.querySelector('[data-hits="local"] .hd-h').textContent}))()`);
 assert.deepEqual(hits,{body:true,local:['库里的另一部'],head:'库里'});
});
