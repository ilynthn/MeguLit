// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-17 首页（web/home-discover.js），照游戏平台商店首页做，内容来自 home_feed（VNDB、Bangumi）。在无头 Edge 里打开真实 web/ 界面，
   库里两部游戏，最近玩的是「最近玩的那部」，还有五部玩得更近但已经不在了的；联网的回答都是假的，不联网。看用户看得到的：
   牌桌上方只有一个搜索胶囊（问候、等级和继续玩那一行，还有板块导航的横栏，2026-12-17 都删了）；「因为你玩过」认最近玩的那部（不在了的不算）；首页自己不画铺满整页的底（滚动条槽在 .hd 外，画了右边会露缝）；首屏是「今日之牌」：作品竖版牌发到桌上，第一张翻面同时展成横版信息牌（占满首页的内容栏，其余的牌是它下面的一手牌；左边 16:9 大图和四张小图，右边作品名、简介、评分、主按钮），首屏背景是它清楚的横版截图（不模糊），点另一张牌换过去；
   已适配只是一个小字；每个区块一行标题，没有「能直接玩」；横版卡片 16:9、放在不透明的板上，竖版图都是牌（首屏、已适配、类型、小说漫画）；
   下半部分（2026-12-17 v7）：没有最近七天的阅读那一行，也没有已适配的游戏那一排（店主看了都删了），也不去问它们的数据；新作与热门两列，按钮在行里；今天的一句 2026-12-18 整块删了；类型大横幅点下面的牌换过去；
   在库里的是「开始游玩」，不在的是「下载」；连点两下下载只开一个弹窗，下载源按发行版分开；开始下载后按任务 id 显示进度
   （文件名和显示的名字不一样也认得出）；没有宽字距小标签，也没有和标签同名的「首页」标题；搜索时先列库里的。
   截图：MEGULIT_SHOTS=<dir> node --test validation/home-discover.test.cjs */
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),test=require('node:test');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startService,startWeb,startEdge,png}=require('./library-views-perf.cjs');
const { parse:parseRelease }=require('../services/remote-games/release-name.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const SHOTS=process.env.MEGULIT_SHOTS||'';

const dataUrl=(w,h,a,b)=>'data:image/png;base64,'+png(w,h,a,b).toString('base64');
const shots=(id,n=4)=>Array.from({length:n},(_,i)=>({url:`https://t.vndb.org/sf/${id}${i}.jpg`,thumb:`https://t.vndb.org/st/${id}${i}.jpg`}));
const work=(vndb,title,extra)=>({vndb,title,latin:title,zh:'',dev:'',devLatin:'',year:2015,released:'2015-04-01',rating:7.5,votes:800,chinese:false,genres:['drama'],themes:[],cover:'',shots:shots(vndb),seed:false,...extra});

test('首页：今日之牌翻成信息卡、商店式分区、已适配是小字、按任务 id 显示下载进度、游戏小说漫画三个分区',{timeout:180000},async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megu-home-discover-'));const root=path.join(temp,'root');fs.mkdirSync(root);
 const service=startService(root);let web,edge;
 t.after(async()=>{await edge?.stop();web?.close();await service.stop();await sleep(300);try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:300});}catch{}});
 for(const [i,title] of ['最近玩的那部','库里的另一部'].entries()){const dir=path.join(temp,'games','g'+i);fs.mkdirSync(dir,{recursive:true});const exe=path.join(dir,'game.exe');fs.writeFileSync(exe,'MZ');
  await service.call({action:'save_game',title,executable:exe});}
 const ids=(await service.call({action:'home'})).games.map(g=>g.id);
 for(const [i,id] of ids.entries()){const file=path.join(temp,'c'+i+'.png');fs.writeFileSync(file,png(240,320,[90+i*40,80,160],[240,230,210]));await service.call({action:'game_cover',id,path:file});}
 const lastTitle='最近玩的那部',inLibrary=ids[1],playedAt=Date.now()-3600e3;
 const cover=id=>`https://t.vndb.org/cv/${id}.jpg`;
 const umineko=work('v1','うみねこのなく頃に',{zh:'海猫鸣泣之时',dev:'07th Expansion',rating:8.87,votes:14000,genres:['mystery','drama'],seed:true,cover:cover('v1')});
 const higurashi=work('v2','ひぐらしのなく頃に',{zh:'寒蝉鸣泣之时',rating:8.2,votes:9000,genres:['horror'],cover:cover('v2')});
 const owned=work('v3','在库里的那部',{gameId:inLibrary,rating:8.5,votes:3000,genres:['romance'],cover:cover('v3')});
 const fresh=work('v4','出たばかりの作品',{released:'2026-12-01',rating:0,votes:3});
 const feed={spotlight:[umineko,higurashi],hot:[umineko,owned,higurashi],fresh:[fresh],top:[higurashi,umineko],offline:false,
  manga:[1,2,3,4,5].map(n=>({id:'bgm'+n,title:'漫画 '+n,zh:'漫画作品 '+n,cover:`https://lain.bgm.tv/pic/m${n}.jpg`,score:8}))};
 const similar=[1,2,3,4,5,6,7,8,9].map(n=>work('v1'+n,'似ている作品 '+n,{rating:8,votes:600,cover:cover('v1'+n)}));
 const wide=dataUrl(160,90,[70,60,110],[230,200,170]),tall=dataUrl(120,160,[110,60,70],[230,200,170]);
 /* 每张截图一张不同的图，背景和大图是不是同一张看得出来 */
 const shotImages=new Map(),shotImage=url=>{if(!shotImages.has(url)){const n=shotImages.size;shotImages.set(url,dataUrl(160,90,[40+n*9%200,60+n*23%160,110],[230,200,170]));}return shotImages.get(url);};
 const requests=[],asked=new Set(),wishes=[],chartsOpened=[],fetches=[];
 const gates={},gate=id=>gates[id]??=(()=>{let open;const p=new Promise(r=>{open=r;});p.open=open;return p;})();let state=null;
 const call=service.call;
 service.call=(r,ms)=>{const a=r?.action||'';asked.add(a);
  if(a==='home')return call(r,ms).then(m=>{for(const g of m.games||[]){if(g.title===lastTitle){g.lastPlayedAt=playedAt;g.work={genres:['drama'],themes:[]};}if(g.title==='库里的另一部'){g.vndbId='v1';g.aliases=['库里的另一部','另一部的中文名'];}}
   for(let i=0;i<5;i++)m.games.push({...m.games[0],id:'gone'+i,title:'不在了 '+i,aliases:[],vndbId:'',available:false,lastPlayedAt:playedAt+(i+1)*60e3});return m;});
  if(a==='home_feed')return Promise.resolve(r.genres?.length?{genre:similar,offline:false}:feed);
  if(a==='home_image')return Promise.resolve(/lain\.bgm\.tv|\/cv\//.test(r.url)?tall:shotImage(r.url));
  if(a==='home_synopsis')return Promise.resolve({text:r.vndb==='v1'?'【あらすじ】\n六つの島で起きる連続殺人。':'',lang:'ja'});
  if(a==='sentences')return Promise.resolve([{id:1,game_id:ids[0],text:'また明日。',translation:'明天见。',title:lastTitle,source:'auto'},{id:2,game_id:'gone',text:'消えた。',translation:'不在了。'}]);
  if(a==='charts_view')return Promise.resolve({state:'ok',items:[1,2,3,4,5,6,7,8].map(n=>({rank:n,id:'bgm:10'+n,vndb:'',title:'小説 '+n,zh:'轻小说 '+n,cover:tall,score:9-n/10,votes:300,year:2010+n,url:'https://bgm.tv/subject/10'+n}))});
  if(a==='novel_search_sources')return Promise.resolve({sources:[]});
  if(a==='detail_banner')return Promise.resolve(null);
  if(a==='charts_open'){chartsOpened.push(r.url);return Promise.resolve({opened:true});}
  if(a==='novel_wish_find')return Promise.resolve(r.provider==='bangumi'&&r.ids?.includes('103')?{103:'wish-old'}:{});
  /* 小説 1、小説 2 的作者和简介要等测试放行才到（比发牌前等的时间晚） */
  if(a==='home_subject'){const n=Number(r.id)%100,manga=Number(r.id)<100;return (['101','102'].includes(r.id)?gate(r.id):Promise.resolve()).then(()=>({id:r.id,title:'',zh:'',author:(manga?'漫画家 ':'作者 ')+n,artist:'',publisher:'電撃文庫',isbn:'',year:2000+n,
   summary:n===3?'高中女孩間的微妙友誼就此展開，兩人總是膩在一起，作者所著。':n===5?'小野不由美所著的奇幻小说。':'一人の少女の物語 '+n+'。',tags:['轻小说','校园',...(n%2?['恋爱']:[]),'電撃文庫'],cover:'https://lain.bgm.tv/pic/cover/l/'+r.id+'.jpg',score:0,votes:0,comic:manga}));}
  if(a==='novel_wish_add'){wishes.push(r);return Promise.resolve({bookId:'wish-'+r.id});}
  if(a==='remote_game_library'){requests.push(r.operation);
   if(r.operation==='sites')return Promise.resolve({accepted:true});
   /* 服务给每条结果附上 release（searchgal.cjs 用 release-name.cjs 读出的名字和标签），这里照样附上 */
   if(r.operation==='aggregate_search')return sleep(300).then(()=>({cursor:'',done:true,meta:{total:2,completed:2},groups:[
    {name:'真红小站',items:[{name:'うみねこのなく頃に（生肉）',url:'https://example.invalid/Umineko.7z',direct:true}]},
    {name:'鲲Galgame',items:[{name:'海猫鸣泣之时 汉化版',url:'https://example.invalid/zh'},{name:'海猫鸣泣之时 简体中文',url:'https://www.kungal.com/galgame/1',fetch:true},{name:'别的作品',url:'https://example.invalid/other'}]}].map(g=>({...g,items:g.items.map(i=>({...i,release:parseRelease(i.name)}))}))}));
   /* 作品页结果（12-19 店主：点了就在后台直接下载）：第一次站点没回应，第二次进下载队列 */
   if(r.operation==='aggregate_fetch'){fetches.push({url:r.url,translated:r.translated});return fetches.length===1?Promise.reject(Error('HOSTED_NETWORK')):Promise.resolve({libraryId:'site',job:{id:'job-8'}});}
   if(r.operation==='aggregate_download'){state={jobs:[{id:'job-7',name:'Umineko.7z',work:'Umineko',status:'downloading',received:50,total:100}]};return Promise.resolve({libraryId:'site',job:{id:'job-7'}});}
   if(r.operation==='state')return Promise.resolve(state||{jobs:[]});
   return Promise.resolve({});}
  return call(r,ms);};
 web=await startWeb(service);
 try{edge=await startEdge(path.join(temp,'edge'));}catch(error){if(error.message==='EDGE_NOT_FOUND')return t.skip('Edge unavailable');throw error;}
 const {send,evaluate}=edge;
 await send('Emulation.setFocusEmulationEnabled',{enabled:true}).catch(()=>{});
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 /* 记下首页里用 Web Animations 起的每个动画（入场测速用） */
 await send('Page.addScriptToEvaluateOnNewDocument',{source:`window.__homeAnims=[];{const A=Element.prototype.animate;Element.prototype.animate=function(k,o){if(this.closest?.('.hd'))window.__homeAnims.push({t:performance.now(),cls:this.classList[0],n:Array.isArray(k)?k.length:0,
  ms:typeof o==='number'?o:(o?.duration||0)+(o?.delay||0),props:[...new Set((Array.isArray(k)?k:[]).flatMap(f=>Object.keys(f).filter(p=>!['offset','easing','composite'].includes(p))))]});return A.call(this,k,o);};}
  window.__pageAnims=[];addEventListener('animationstart',e=>{const n=e.target;if(!n.matches?.('.app-backdrop,.titlebar,#main>*'))return;const c=getComputedStyle(n);window.__pageAnims.push({name:e.animationName,cls:String(n.className).split(' ')[0],ms:parseFloat(c.animationDuration)*1000,delay:parseFloat(c.animationDelay)*1000});},true);`});
 await openAppPage(edge,'home',`http://127.0.0.1:${web.address().port}/#%7B%7D`);
 const until=async(js,label)=>{const deadline=Date.now()+60000;while(!await evaluate(js).catch(()=>false)){assert.ok(Date.now()<deadline,label);await sleep(200);}};
 await until(`/六つの島/.test(document.querySelector('.hc-card.is-info .hc-syn')?.textContent||'')&&!document.querySelector('.hc-card.is-info').getAnimations({subtree:true}).some(x=>x.playState==='running')&&!!document.querySelector('.hc-card.is-info .hc-shot.in')&&!!document.querySelector('.hc-bg img.on')&&!!document.querySelector('.hd-because:not([hidden])')`,'首屏发牌并把第一张翻成信息卡，因为你玩过也画出来');
 await evaluate(`document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();})`);await sleep(400);
 /* 入场（2026-12-19 店主：入场动画太慢也难看，首屏要立即可读，回首页不重播）：第一次进首页，台面只淡入一次、不超过 200ms，没有逐张发牌，第一张一出来就是翻开的；
    去库再回来，整页和台面都不再播入场 */
 {const first=await evaluate(`window.__homeAnims`);t.diagnostic('第一次进首页的动画 '+JSON.stringify(first));
  assert.ok(first.length&&first.every(a=>a.ms<=200&&a.n<=2&&a.props.every(p=>p==='opacity'||p==='transform')),'第一次进首页：每个动画不超过 200ms、只动 opacity 和 transform、没有逐张发牌的路线：'+JSON.stringify(first));
  assert.ok(!first.some(a=>a.cls==='hc-card'),'牌不一张张发出来');
  const page=await evaluate(`window.__pageAnims`);t.diagnostic('启动时整页的动画 '+JSON.stringify(page));
  assert.ok(page.some(a=>a.cls==='hd')&&page.every(a=>a.ms<=240&&a.delay===0),'启动进首页：背景、顶栏、整页一起淡入，各不超过 240ms，没有延迟：'+JSON.stringify(page));
  await evaluate(`(async()=>{await window.__megulitTest.navigate('library');return 1;})()`);await sleep(600);
  await evaluate(`(async()=>{window.__homeAnims=[];window.__pageAnims=[];await window.__megulitTest.navigate('home');return 1;})()`);
  await until(`!!document.querySelector('.hd .hc-card.is-info .hc-title')`,'回到首页');
  const back=await evaluate(`(()=>{const hd=document.querySelector('.hd');return {again:hd.classList.contains('is-again'),page:[...hd.getAnimations().map(a=>a.animationName||a.id),...window.__pageAnims.filter(a=>a.cls==='hd').map(a=>a.name)],anims:window.__homeAnims.filter(a=>a.cls!=='hd-part'),
   open:!!document.querySelector('.hc-card.is-info[aria-pressed="true"]')};})()`);
  t.diagnostic('回首页 '+JSON.stringify(back));
  assert.deepEqual(back,{again:true,page:[],anims:[],open:true},'从库回首页：整页和台面都不再播入场，第一张已经翻开');
  await until(`/六つの島/.test(document.querySelector('.hc-card.is-info .hc-syn')?.textContent||'')&&!!document.querySelector('.hc-card.is-info .hc-shot.in')`,'回首页后简介和截图都在');
  /* 无头 Edge 没有动画时不主动出帧，简介行数（ResizeObserver）要等下一帧才算：等两帧再往下量 */
  await evaluate(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(1))))`);}
 /* QQ 交流群（2026-12-19 店主：首页正文里那块一悬停就把整页往上挤，移开又闪一下）：入口在顶栏「学习模式」左边，卡片浮在页面上层；
    指上去、移开，首页主内容的位置和大小一点不变，首页正文里没有 QQ 那块 */
 {const at=JSON.parse(await evaluate(`(()=>{const p=document.querySelector('.qq-top-pill')||document.querySelector('.qq-pill');p.scrollIntoView({block:'nearest'});const r=p.getBoundingClientRect();return JSON.stringify([r.left+r.width/2,r.top+r.height/2]);})()`));
  await sleep(300);
  const box=()=>evaluate(`JSON.stringify(['.hd','.hd-body','.hd-foot','#main'].map(s=>{const r=document.querySelector(s).getBoundingClientRect();return [s,Math.round(r.x*10)/10,Math.round(r.y*10)/10,Math.round(r.width*10)/10,Math.round(r.height*10)/10];}).concat([['scroll',document.querySelector('#main').scrollTop,document.querySelector('#main').scrollHeight]]))`);
  const before=await box();
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:at[0],y:at[1]});await sleep(500);
  const during=await box(),open=await evaluate(`(()=>{const c=document.querySelector('#qq-top-card')||document.querySelector('.qq-card');const l=c.closest('.megulit-qq-pop');return {shown:!c.hidden,layer:!!l&&getComputedStyle(l).position==='fixed'&&l.parentNode===document.body};})()`);
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:4,y:600});await sleep(700);
  const after=await box();
  t.diagnostic('QQ 悬停前后首页主内容 '+JSON.stringify({before,during,after}));
  assert.deepEqual(open,{shown:true,layer:true},'指上去卡片出来，卡片在 body 下的 fixed 浮层里');
  assert.equal(during,before,'指上 QQ 入口时首页主内容不动');assert.equal(after,before,'移开后首页主内容也不动');
  assert.deepEqual(await evaluate(`(()=>{const q=document.querySelector('.titlebar-end .qq-top'),l=document.querySelector('.titlebar-end .learning-mode');return {inTop:!!q,leftOfLearning:!!q&&q.getBoundingClientRect().right<=l.getBoundingClientRect().left,height:q&&document.querySelector('.qq-top-pill').getBoundingClientRect().height===l.getBoundingClientRect().height,inHome:!!document.querySelector('.hd .qq-anchor,.hd .qq-pill')};})()`),
   {inTop:true,leftOfLearning:true,height:true,inHome:false},'QQ 入口在顶栏学习模式左边、和它一样高，首页正文里没有');
  await evaluate(`document.querySelector('#main').scrollTo({top:0})`);}
 /* 下半部分的卡片是普通封面卡（2026-12-19 店主：不要镭射卡的全息、虹彩、高光扫过），首屏的牌照旧 */
 assert.deepEqual(await evaluate(`(()=>{const L=document.querySelector('.hd-lower');return {holo:L.querySelectorAll('.tv-holo,.tv-foil,.tv-glare').length,plain:L.querySelectorAll('.hd-plain').length>0,top:document.querySelectorAll('.hc-card.tv-holo').length>0};})()`),{holo:0,plain:true,top:true},'下半部分没有镭射卡效果');
 const shot=async name=>{if(!SHOTS)return;fs.mkdirSync(SHOTS,{recursive:true});const r=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(SHOTS,name+'.png'),Buffer.from(r.data,'base64'));};
 await shot('home');
 const page=await evaluate(`(()=>{const q=s=>document.querySelector(s),txt=s=>q(s)?.textContent.trim()||'',all=s=>[...document.querySelectorAll(s)].filter(n=>n.getClientRects().length).map(n=>n.textContent.trim());
  const spaced=[...document.querySelectorAll('.hd *')].filter(n=>n.childElementCount===0&&n.textContent.trim()&&n.getClientRects().length&&parseFloat(getComputedStyle(n).letterSpacing)>1).map(n=>n.textContent.trim());
  const ratio=s=>[...document.querySelectorAll(s)].filter(n=>n.getClientRects().length).map(n=>{const r=n.getBoundingClientRect();return Math.round(r.width/r.height*100)/100;});
  const alpha=c=>{const m=c.match(/rgba?\\(([^)]+)\\)/);if(m)return Number((m[1].split(',')[3]??'1').trim());const k=c.match(/^color\\([^/)]+(?:\\/\\s*([\\d.]+))?\\)/);return k?Number(k[1]??'1'):0;};
  return {top:[...q('.hd-band [data-hd-search]').closest('.hd-search').parentNode.children].map(n=>n.className),placeholder:q('[data-hd-search]')?.placeholder,greeting:/(早上好|下午好|晚上好|继续玩|Lv\.)/.test(q('.hd-band').innerText),
   ground:(s=>[s.backgroundColor,s.backgroundImage])(getComputedStyle(q('.hd'))),
   cards:[...document.querySelectorAll('.hc-card')].map(c=>c.getAttribute('aria-label')),
   title:txt('.hc-card.is-info .hc-title'),sub:txt('.hc-card.is-info .hc-sub'),by:txt('.hc-card.is-info .hc-by'),syn:txt('.hc-card.is-info .hc-syn'),score:q('.hc-card.is-info .hd-score')?.getAttribute('data-tooltip')||q('.hc-card.is-info .hd-score')?.title||'',
   buttons:all('.hc-card.is-info button.dh-primary'),ok:all('.hc-card.is-info .hd-ok'),
   wide:(c=>c&&c.offsetWidth>c.offsetHeight*1.8)(q('.hc-card.is-info')),
   drawer:(c=>{const r=c.getBoundingClientRect(),x=c.querySelector('.hc-text'),t=x.getBoundingClientRect();return {inside:t.left>=r.left-1&&t.right<=r.right+1&&t.top>=r.top-1&&t.bottom<=r.bottom+1,opacity:getComputedStyle(x).opacity,full:c.offsetWidth===parseFloat(getComputedStyle(q('.hc-table')).getPropertyValue('--hc-ww'))};})(q('.hc-card.is-info')),share:Math.round(q('.hc-card.is-info').offsetWidth/q('.hc-table').clientWidth*100)/100,thumbs:document.querySelectorAll('.hc-card.is-info .hc-thumb').length,
   main:[...document.querySelectorAll('.hc-card.is-info .hc-shots')].map(n=>Math.round(n.offsetWidth/n.offsetHeight*100)/100),backdrop:(i=>i&&[i.getBoundingClientRect().width>=innerWidth-24,getComputedStyle(i).filter,getComputedStyle(i.parentNode).filter])(q('.hc-bg img.on')),caps:ratio('.hd-cap .hd-cap-img'),capGround:[...document.querySelectorAll('.hd-cap>.tv-face')].map(c=>alpha(getComputedStyle(c).backgroundColor)),
   portrait:[...document.querySelectorAll('.hd img')].filter(i=>i.getClientRects().length&&i.getBoundingClientRect().height>i.getBoundingClientRect().width*1.1).map(i=>i.closest('.hd-pc,.hc-card')?'card':'elsewhere'),
   heads:all('.hd h2'),featHead:(h=>{const l=q('.hd-lists .hd-h'),a=getComputedStyle(h),b=getComputedStyle(l);return h.getBoundingClientRect().bottom<=q('.hc-card.is-info').getBoundingClientRect().top&&['fontSize','fontWeight','lineHeight','color','fontFamily'].every(k=>a[k]===b[k]);})(q('.hd-feat .hd-h')),tabs:all('.hd-lists [data-tab]'),items:all('.hd-item b'),capButtons:all('.hd-because .hd-cap .dh-primary'),text:document.querySelector('.hd').innerText,
   spaced,fonts:(()=>{const ff=s=>getComputedStyle(q(s)).fontFamily,serif=f=>/Mincho|Noto Serif|SimSun|宋体/i.test(f),ja=f=>f.indexOf('Yu Gothic UI')>=0&&(f.indexOf('Microsoft YaHei')<0||f.indexOf('Yu Gothic UI')<f.indexOf('Microsoft YaHei'));
    return {title:[serif(ff('.hc-card.is-info .hc-title')),ja(ff('.hc-card.is-info .hc-title'))],head:serif(ff('.hd h2')),spot:serif(ff('.hd-spot-title')),item:serif(ff('.hd-item b'))};})(),gone:['.hd-study','.hd-adapted','[data-study]','[data-seed-all]'].filter(s=>q(s)),
   spotTitle:txt('.hd-spot-title'),spotRow:all('.hd-genres .hd-row .hd-pc b'),
   rowButton:q('.hd-item[data-card="v3"] .dh-primary')?.textContent};})()`);
 assert.equal(page.placeholder,'搜游戏','默认是游戏分区，搜索范围跟着分区');
 assert.deepEqual(page.top,['hd-switch hd-parts','hd-search'],'牌桌上方是分区切换和搜索胶囊，没有板块导航的横栏');
 assert.equal(page.greeting,false,'没有问候、等级和继续玩');
 assert.deepEqual(page.ground,['rgba(0, 0, 0, 0)','none'],'.hd 不画底色，右边滚动条槽不露缝，背景压暗只听设置');
 assert.deepEqual(page.cards,['うみねこのなく頃に','ひぐらしのなく頃に','在库里的那部'],'推荐和热门合成一手牌，同一部不发两张');
 assert.equal(page.title,'うみねこのなく頃に','第一张翻成信息卡');
 assert.equal(page.sub,'海猫鸣泣之时');
 assert.match(page.by,/^07th Expansion · .*2015/,'出品方和日期');
 assert.equal(page.syn,'六つの島で起きる連続殺人。','简介去掉「あらすじ」小标题');
 assert.equal(page.score,'VNDB 8.87，1.4 万人评分','分数悬停是一句话');
 assert.deepEqual(page.buttons,['下载'],'不在库里的是实色的下载');
 assert.deepEqual(page.ok,['已适配'],'已适配只是一个小字');
 assert.ok(page.wide,'翻开的牌是横版的');
 assert.deepEqual(page.drawer,{inside:true,opacity:'1',full:true},'抽屉拉开后，信息栏完整可见，牌宽到终值');
 assert.ok(page.share>=.99,'横牌占满首页的内容栏：'+page.share);
 assert.equal(page.thumbs,4,'大图下面一排四张小图');
 assert.deepEqual(page.main,[1.78],'信息牌上的大图是 16:9 横版');
 const big=()=>evaluate(`document.querySelector('.hc-card.is-info .hc-shot').dataset.url`);const first=await big();
 await evaluate(`document.querySelector('.hc-card.is-info .hc-thumb:nth-child(3)').click()`);
 assert.notEqual(await big(),first,'点小图，大图换成它');
 assert.equal(await evaluate(`document.querySelector('.hc-card.is-info .hc-thumb[aria-current="true"]')?.dataset.hcShot`),'2');
 assert.deepEqual(page.backdrop,[true,'none','none'],'首屏背景是铺满的清楚截图，不模糊');
 assert.ok(page.caps.length>=4&&page.caps.every(r=>r===1.78),'横版卡片都是 16:9：'+page.caps);
 assert.ok(page.capGround.every(a=>a>=.9),'卡片放在接近不透明的板上：'+page.capGround);
 assert.ok(page.portrait.length>=6&&page.portrait.every(p=>p==='card'),'竖版图都是牌：'+page.portrait);
 /* 2026-12-19 店主：「新作与热门」和「按类型浏览」对调 */
 assert.deepEqual(page.heads,['精选推荐','按类型浏览','因为你玩过 '+lastTitle,'新作与热门'],'游戏分区里没有轻小说和漫画两栏，也没有今天的一句（2026-12-18 店主：整块删掉）；按类型浏览在新作与热门前面');
 assert.deepEqual(['charts_view','home_subject'].filter(a=>asked.has(a)),[],'没进小说、漫画分区就不去取它们的数据');
 assert.deepEqual(page.fonts,{title:[false,true],head:false,spot:false,item:false},'标题、区块标题、横幅都是无衬线（日文作品名用日文字形优先）');
 assert.deepEqual(page.gone,[],'没有最近七天的阅读那一行，也没有已适配的游戏那一排');
 assert.deepEqual(['learning_activity','vocabulary','seed_catalog','seed_cover'].filter(a=>asked.has(a)),[],'也不去问它们的数据');
 assert.ok(!asked.has('sentences')&&!/今天的一句/.test(page.text),'今天的一句整块删掉，也不去取收藏的句子');
 assert.equal(page.spotTitle,'似ている作品 5','类型横幅是「因为你玩过」之外的第一部');
 assert.deepEqual(page.spotRow,['似ている作品 5','似ている作品 6','似ている作品 7','似ている作品 8','似ている作品 9'],'横幅下面一排竖版牌，横幅那部也在里面');
 assert.equal(page.rowButton,'开始游玩','新作与热门的行里，库里的那部是开始游玩');
 assert.deepEqual(page.tabs,['热门新作','新近发行','好评如潮']);
 assert.ok(!/能直接玩/.test(page.text),'没有「能直接玩」');
 assert.ok(!page.heads.some(h=>['首页','游戏','小说','漫画'].includes(h)),'没有和导航、分区标签同名的标题');
 assert.equal(page.featHead,true,'「精选推荐」标题在主角牌上面，和「新作与热门」同一个样子');
 assert.deepEqual(page.spaced,[],'没有宽字距的小标签');
 assert.deepEqual(page.items,['うみねこのなく頃に','在库里的那部','ひぐらしのなく頃に']);
 assert.deepEqual(page.capButtons,['下载','下载','下载','下载']);
 /* 全页一套字阶、上下一体、主角牌不空（2026-12-18 店主：字体有点问题、选区和板块不像一体、很多地方很空） */
 const rhythm=await evaluate(`(()=>{const q=s=>document.querySelector(s),cs=s=>getComputedStyle(q(s)),font=s=>{const c=cs(s);return [c.fontSize,c.lineHeight,c.fontWeight,c.color].join(' ');},box=s=>q(s).getBoundingClientRect();
  return {parts:font('.hd-parts .hd-sw:not([aria-selected="true"])'),tabs:font('.hd-lists .hd-switch .hd-sw:not([aria-selected="true"])'),
   weights:['.hc-card.is-info .hc-title','.hd-lists .hd-h','.hd-item b','.hd-cap-body b','.hd-genres .hd-pc b','.hd-spot-title'].map(s=>cs(s).fontWeight),
   subs:[...new Set(['.hc-card.is-info .hc-sub','.hd-item small','.hd-cap-body>:nth-child(2)','.hd-genres .hd-pc small'].map(s=>cs(s).fontSize+' '+cs(s).color))].length,
   lines:Number(q('.hc-card.is-info .hc-syn').style.getPropertyValue('--hc-lines')),
   gap:Math.round(box('.hd-part:not([hidden])>.hd-sec:not([hidden]) .hd-head').top-Math.max(...[...document.querySelectorAll('.hc-card')].map(n=>n.getBoundingClientRect().bottom)))};})()`);
 assert.equal(rhythm.parts,rhythm.tabs,'上面的分区切换和区块里的榜单切换是同一个样子');
 assert.deepEqual(rhythm.weights,['400','700','700','700','700','400'],'标题只用常规和粗两种，中文、日文标题一样粗（没有落到半粗的 600）');
 assert.equal(rhythm.subs,1,'副标题（中文名）全页同一个字号和颜色');
 assert.ok(rhythm.lines<=7,'简介最多 7 行，多的渐隐收尾，不铺成一大段：'+rhythm.lines);
 assert.ok(rhythm.lines>=5,'简介按信息栏剩下的高度放满行（牌翻开以前量到的一行不算）：'+rhythm.lines);
 assert.ok(rhythm.gap<=80,'主角牌和下面那手牌到第一个区块不空一大条：'+rhythm.gap);
 /* 主角牌的按钮在任何宽度下都在信息栏底部：左边缘和标题左对齐，底边贴着信息栏的内边距、和小图条底边齐；按钮随窗口宽度缩放，2560 比 1920 高；
    简介不随栏宽变长，最多 7 行（2026-12-18 店主：按钮靠左更顺手、2560 下按钮太小、简介铺满 17 行太爆炸） */
 const PIN=sel=>`(()=>{const q=s=>document.querySelector('${sel} '+s),text=q('.hc-text'),cs=getComputedStyle(text),tb=text.getBoundingClientRect(),acts=q('.hc-acts>:first-child').getBoundingClientRect(),title=q('.hc-title').getBoundingClientRect(),th=q('.hc-thumb:last-child'),syn=q('.hc-syn');
   return {left:Math.round(acts.left-title.left),bottom:Math.round(tb.bottom-parseFloat(cs.paddingBottom)-acts.bottom),thumbs:th?Math.round(th.getBoundingClientRect().bottom-acts.bottom):null,height:Math.round(acts.height),
    lines:Number(syn.style.getPropertyValue('--hc-lines')),shown:Math.round(syn.clientHeight/parseFloat(getComputedStyle(syn).lineHeight))};})()`;
 const pins={};
 for(const [width,height] of [[1920,1080],[2560,1440]]){
  await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await sleep(700);
  const pin=pins[width]=await evaluate(PIN('.hc-card.is-info'));
  t.diagnostic(width+' 主角牌按钮和简介：'+JSON.stringify(pin));
  assert.ok(Math.abs(pin.left)<=1&&Math.abs(pin.bottom)<=1&&Math.abs(pin.thumbs)<=1,width+' 下按钮和标题左对齐、在底部和小图条底边齐：'+JSON.stringify(pin));
  assert.ok(pin.lines<=7&&pin.shown<=7,width+' 下简介最多 7 行：'+JSON.stringify(pin));
 }
 assert.equal(pins[1920].height,40,'1920 下按钮保持原来的 40 高');
 assert.ok(pins[2560].height>pins[1920].height,'2560 下按钮比 1920 大：'+JSON.stringify(pins));
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});await sleep(700);
 /* 一条内容栏：分区切换贴栏左边、搜索贴栏右边，主角牌占满这条栏，新作与热门的面板也是这条栏，左右边线对齐；其余的牌是主角牌下面的一手牌，整张在栏里、不压在主角牌上；
    区块标题贴着自己的面板、离上一块远（2026-12-18 店主：牌只占中间一小块、两边空着，和下面的列表错开；上面那行和标题悬空） */
 const band=await evaluate(`(()=>{const q=s=>document.querySelector(s),box=n=>n.getBoundingClientRect(),row=box(q('[data-hd-search]').closest('.hd-search').parentNode),card=box(q('.hc-card.is-info')),head=box(q('.hd-lists .hd-head')),panel=box(q('.hd-lists .hd-items'));
  const parts=box(q('.hd-parts')),search=box(q('.hd-search')),hand=[...document.querySelectorAll('.hc-card:not(.is-info)')].map(box),shown=[...document.querySelectorAll('.hc-card:not(.is-info):not(.is-spare)')].map(box);
  return {row:[Math.round(parts.left-card.left),Math.round(search.right-card.right)],panel:[Math.round(panel.left-card.left),Math.round(panel.right-card.right)],
   hand:shown.length,ends:[Math.round(Math.min(...shown.map(r=>r.left))-card.left),Math.round(Math.max(...shown.map(r=>r.right))-card.right)],inside:hand.every(r=>r.left>=card.left-2&&r.right<=card.right+2&&r.top>=card.bottom),below:Math.round(card.top-row.bottom),above:Math.round(head.top-card.bottom),under:Math.round(panel.top-head.bottom)};})()`);
 assert.ok([...band.row,...band.panel].every(d=>Math.abs(d)<=2),'分区切换、搜索、主角牌、列表面板左右边线对齐：'+JSON.stringify(band));
 assert.ok(band.hand>0&&band.inside,'其余的牌整张排在主角牌下面、在内容栏里：'+JSON.stringify(band));
 assert.ok(band.ends.every(d=>Math.abs(d)<=2),'这手牌铺满内容栏，两头的牌贴栏的左右边（2026-12-18 店主：挤在中间、两边空着）：'+JSON.stringify(band));
 /* 分区切换 → 16 →「精选推荐」→ 12 → 主角牌，三层贴成一块（2026-12-18 店主：照 Steam 商店，顶上那行和标题、主角牌不能像两块拼起来） */
 const feat=await evaluate(`(()=>{const box=s=>document.querySelector(s).getBoundingClientRect(),row=box('.hd-band-row'),h=box('.hd-feat .hd-h'),c=box('.hc-card.is-info');return {top:Math.round(h.top-row.bottom),bottom:Math.round(c.top-h.bottom),left:Math.round(h.left-c.left)};})()`);
 assert.deepEqual(feat,{top:16,bottom:12,left:0},'精选推荐标题在分区切换下面 16、主角牌上面 12，和主角牌左边齐：'+JSON.stringify(feat));
 assert.ok(band.below<=56,'分区切换挨着主角牌，中间只有一行标题：'+JSON.stringify(band));
 assert.ok(band.under<=12&&band.under*3<=band.above,'区块标题贴着下面的面板、离上面远：'+JSON.stringify(band));
 /* 主角牌随鼠标倾斜的角度是原来的 0.35×0.3（2026-12-18 店主：减弱 65%；12-19 再减到 30%）：指在牌的左上角，满幅 10 度的牌只转 1 度左右 */
 {const r=JSON.parse(await evaluate(`JSON.stringify(document.querySelector('.hc-card.is-info').getBoundingClientRect())`));
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:r.left+6,y:r.top+6});await sleep(900);
  const tilt=await evaluate(`(()=>{const t=document.querySelector('.hc-card.is-info .tv-face').style.transform,a=k=>Math.round(Math.abs(parseFloat(t.split(k+'(')[1])||0)*100)/100;return [a('rotateX'),a('rotateY')];})()`);
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:4,y:4});await sleep(400);
  t.diagnostic('倾斜 '+JSON.stringify(tilt));
  assert.ok(Math.max(...tilt)>=.6&&Math.max(...tilt)<=1.2,'主角牌倾斜减弱到原来的 0.105：'+JSON.stringify(tilt));}
 /* 牌背柔和（2026-12-18 店主：卡背锐化过度、描边发硬，要像真实的卡面）：没有细颗粒噪点，内圈的边是模糊过的光边，没有不透明的硬线 */
 const backart=await evaluate(`(()=>{const c=getComputedStyle(document.querySelector('.hc-card .hc-backart'));
  const shadows=c.boxShadow.split(/,(?![^(]*\\))/).map(x=>x.trim()).filter(x=>/inset/.test(x)).map(x=>{const n=(x.replace(/(rgba?|color)\\([^)]*\\)/,'').match(/-?[\\d.]+px/g)||[]).map(parseFloat),m=x.match(/rgba?\\(([^)]+)\\)/),c=m?m[1].split(/[\\s,/]+/).filter(Boolean).map(Number):[];return {blur:n[2]||0,spread:n[3]||0,alpha:c.length>3?c[3]:1};});
  return {noise:/feTurbulence/.test(c.backgroundImage),hard:shadows.filter(s=>s.blur===0&&s.spread>0&&s.alpha>.35).length};})()`);
 assert.deepEqual(backart,{noise:false,hard:0},'牌背没有细颗粒噪点，也没有不透明的硬线');

 /* 日文假名用日文字体的全角字形，和同字号的汉字一样宽：Yu Gothic UI 的假名压到约 0.73 字宽，开了 palt 也只有约 0.84，作品名比用雅黑时还窄（2026-12-18 店主两次说假名窄）；中文照旧用微软雅黑。
    机器上没有 Yu Gothic 也没有 Meiryo（CI 的 Windows Server 可能没装日文字体）就量不出来，跳过这几条 */
 await send('DOM.enable');await send('CSS.enable');
 const fontsOf=async sel=>{const {root}=await send('DOM.getDocument',{depth:1});const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:sel});return (await send('CSS.getPlatformFontsForNode',{nodeId})).fonts.map(f=>f.familyName);};
 await evaluate(`(()=>{const p=document.createElement('span');p.id='kana-probe';p.style.cssText='position:fixed;left:-99px';p.style.setProperty('font-family','"Yu Gothic","Meiryo",serif','important');p.textContent='あ';document.body.append(p);return 1;})()`);
 const japanese=(await fontsOf('#kana-probe')).some(f=>/Yu Gothic|Meiryo/i.test(f));
 await evaluate(`document.getElementById('kana-probe').remove(),1`);
 if(japanese){
  /* 一段假名的平均字宽除以同一个元素里一个汉字的宽 */
  const kana=await evaluate(`(()=>{const w=(n,from,to)=>{const r=document.createRange();r.setStart(n.firstChild,from);r.setEnd(n.firstChild,to);return r.getBoundingClientRect().width/(to-from);};
   const ratio=(sel,k,h)=>{const n=document.querySelector(sel);return [n.textContent,Math.round(w(n,k[0],k[1])/w(n,h,h+1)*100)/100];};
   return {title:ratio('.hd-lists .hd-item b',[0,4],7),card:ratio('.hd-genres .hd-pc b',[1,4],0)};})()`);
  t.diagnostic('假名和汉字的字宽比 '+JSON.stringify(kana));
  assert.ok(Math.abs(kana.title[1]-1)<=0.02,'日文作品名的假名和汉字一样宽（不压窄）：'+JSON.stringify(kana));
  assert.ok(Math.abs(kana.card[1]-1)<=0.02,'没标日文的地方，假名也和汉字一样宽：'+JSON.stringify(kana));
  assert.ok((await fontsOf('.hd-lists .hd-item small')).includes('Microsoft YaHei UI'),'中文副标题照旧是微软雅黑');
 }else t.diagnostic('没有 Yu Gothic / Meiryo，跳过假名字宽');

 /* 类型横幅：点下面的牌，横幅换成它 */
 await evaluate(`document.querySelector('.hd-genres [data-spot="v17"]').click()`);
 assert.deepEqual(await evaluate(`[document.querySelector('.hd-spot-title').textContent,document.querySelector('.hd-genres [data-spot="v17"]').getAttribute('aria-current')]`),['似ている作品 7','true']);
 /* 点回横幅一开始那部（Codex #2529 P2） */
 await evaluate(`document.querySelector('.hd-genres [data-spot="v15"]')?.click()`);
 assert.deepEqual(await evaluate(`[document.querySelector('.hd-spot-title').textContent,document.querySelector('.hd-genres [data-spot="v15"]')?.getAttribute('aria-current')]`),['似ている作品 5','true'],'点过别的，还能点回横幅一开始那部');

 /* 窄窗口（桌面最小 620px 宽）：新作与热门收成一列，每行的字和按钮都在行里（Codex #2529 P2） */
 await send('Emulation.setDeviceMetricsOverride',{width:640,height:900,deviceScaleFactor:1,mobile:false});await sleep(400);
 const narrow=await evaluate(`(()=>{const rows=[...document.querySelectorAll('.hd-lists .hd-item')];return {cols:new Set(rows.map(r=>Math.round(r.getBoundingClientRect().left))).size,
  fit:rows.filter(r=>{const b=r.getBoundingClientRect(),p=r.querySelector('.hd-primary').getBoundingClientRect(),t=r.querySelector('.hd-item-text').getBoundingClientRect();return p.right<=b.right+.5&&p.left>=t.right&&t.width>=80;}).length,rows:rows.length};})()`);
 assert.deepEqual(narrow,{cols:1,fit:narrow.rows,rows:3},'窄窗口一列，按钮和字都没被裁');
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});await sleep(400);
 /* 点另一张牌：上一张翻回去，这张翻成信息卡；翻牌途中把窗口改窄，翻完按新的宽度重排（Codex #2524 P2） */
 const settled=`!document.querySelector('.hc-card.is-info').getAnimations({subtree:true}).some(x=>x.playState==='running')`;
 await evaluate(`document.querySelector('.hc-card[data-hc="v3"]').click()`);await sleep(200);
 await send('Emulation.setDeviceMetricsOverride',{width:1200,height:900,deviceScaleFactor:1,mobile:false});
 await until(`document.querySelectorAll('.hc-card.is-info').length===1&&document.querySelector('.hc-card.is-info')?.dataset.hc==='v3'&&${settled}`,'点另一张换成它');await sleep(300);
 const fit=await evaluate(`(()=>{const c=document.querySelector('.hc-card.is-info'),t=document.querySelector('.hc-table'),r=c.getBoundingClientRect(),b=t.getBoundingClientRect();return {share:Math.round(c.offsetWidth/t.clientWidth*100)/100,off:Math.round(Math.abs(r.left+r.width/2-(b.left+b.width/2)))};})()`);
 assert.ok(fit.share>=.99&&fit.off<=4,'翻牌途中改了窗口大小，翻完横牌按新的宽度占满内容栏：'+JSON.stringify(fit));
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});await sleep(300);
 assert.deepEqual(await evaluate(`[document.querySelector('.hc-card.is-info .hc-title').textContent,document.querySelector('.hc-card.is-info .dh-primary').textContent,document.querySelector('.hc-card.is-info .hc-more').textContent]`),['在库里的那部','开始游玩','详情'],'库里的那部是开始游玩和详情');
 /* 主角牌两边的箭头翻上一部、下一部，下面的小圆点跟着走，点哪个点翻哪部（2026-12-18 店主：照 Steam 商店的精选推荐） */
 const dots=()=>evaluate(`[document.querySelector('.hc-card.is-info')?.dataset.hc,[...document.querySelectorAll('.hc-dot')].map(d=>d.getAttribute('aria-current')==='true'?d.dataset.hcDot:'').filter(Boolean)]`);
 assert.deepEqual(await dots(),['v3',['v3']],'小圆点标着翻开的那部');
 await evaluate(`document.querySelector('.hc-nav.is-prev').click()`);
 await until(`document.querySelector('.hc-card.is-info')?.dataset.hc==='v2'&&document.querySelectorAll('.hc-card.is-info').length===1&&${settled}`,'左箭头翻到上一部');
 assert.deepEqual(await dots(),['v2',['v2']],'翻到上一部，小圆点跟着走');
 await evaluate(`document.querySelector('.hc-dot[data-hc-dot="v3"]').click()`);
 await until(`document.querySelector('.hc-card.is-info')?.dataset.hc==='v3'&&document.querySelectorAll('.hc-card.is-info').length===1&&${settled}`,'点小圆点翻到那部');await sleep(300);
 /* 再点回第一张：背景、大图和小图的选中都回到它自己的（之前选的是第三张小图；Codex #2524 P2）。
    抽屉：牌落定时只有左边截图那么宽（横牌的 60% 加 16px），然后才拉开；拉到一半时信息栏被牌框裁住，框外（框和牌边之间）看不到字 */
 await evaluate(`(()=>{window.__drawer=[];const A=window.__animate=Element.prototype.animate;Element.prototype.animate=function(k,o){if(o&&o.id==='hc-drawer')window.__drawer.push({w:Math.round(parseFloat(k[0].width)),ww:parseFloat(getComputedStyle(this.closest('.hc-table')).getPropertyValue('--hc-ww'))});const a=A.call(this,k,o);
  if(o&&o.id==='hc-drawer-text'){window.__half=document.getAnimations().filter(x=>x.id==='hc-drawer'||x.id==='hc-drawer-text');window.__half.forEach(x=>{x.pause();x.currentTime=60;});}return a;};})()`);
 await evaluate(`document.querySelector('.hc-card[data-hc="v1"]').click()`);
 await until(`window.__half?.length===2`,'抽屉开始拉开');await sleep(100);
 const half=await evaluate(`(()=>{const c=document.querySelector('.hc-card.is-info'),r=c.getBoundingClientRect(),t=c.querySelector('.hc-title').getBoundingClientRect(),y=t.top+t.height/2;
  const hits=[2,4,6].map(d=>document.elementFromPoint(r.right-d,y)).filter(e=>e?.closest?.('.hc-text'));window.__half.forEach(x=>x.play());
  return {wider:t.right>r.right,hits:hits.length,narrow:r.width<parseFloat(getComputedStyle(c.closest('.hc-table')).getPropertyValue('--hc-ww'))-24};})()`);
 assert.deepEqual(half,{wider:true,hits:0,narrow:true},'抽屉拉到一半：作品名比牌宽，但框外看不到字');
 await until(`document.querySelector('.hc-card.is-info')?.dataset.hc==='v1'&&document.querySelectorAll('.hc-card.is-info').length===1&&${settled}`,'点回第一张');
 const back=async()=>evaluate(`(()=>{const c=document.querySelector('.hc-card.is-info');return {same:document.querySelector('.hc-bg img.on')?.src===c.querySelector('.hc-shot').src,thumb:c.querySelector('.hc-thumb[aria-current="true"]')?.dataset.hcShot};})()`);
 const drawn=await evaluate(`(Element.prototype.animate=window.__animate,window.__drawer.map(d=>d.w===Math.round(d.ww*.6)+16))`);
 assert.deepEqual(drawn,[true],'落定时只露出截图区，之后抽屉拉开');
 {const deadline=Date.now()+5000;let got=await back();while(!got.same&&Date.now()<deadline){await sleep(200);got=await back();}
  assert.deepEqual(got,{same:true,thumb:'2'},'回到第一张，背景是它选中的那张截图');}

 /* 下载：连点两下只开一个弹窗；按发行版分开；直链开始后按任务 id 显示进度 */
 await evaluate(`(()=>{const b=document.querySelector('.hc-card.is-info [data-get]');b.click();b.click();})()`);
 await until(`/找到/.test(document.querySelector('.hd-pop-line')?.textContent||'')`,'下载源找完');
 await shot('sources');
 assert.equal(await evaluate(`document.querySelectorAll('.hd-pop').length`),1,'连点两下只开一个弹窗');
 /* 下载源不被牌盖住（12-19 店主截图：手牌和翻页箭头压在下载源上）：每个下载源链接的中心点上，命中的就是这个链接本身 */
 {const hits=await evaluate(`[...document.querySelectorAll('.hd-pop .hd-src')].map(b=>{const r=b.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,e=document.elementFromPoint(x,y);
   return {link:b.querySelector('span').textContent,self:!!e&&b.contains(e),hit:e&&!b.contains(e)?String(e.className||e.tagName).slice(0,40):''};})`);
  t.diagnostic('下载源命中 '+JSON.stringify(hits));
  assert.ok(hits.length&&hits.every(h=>h.self),'下载源链接完整可见、在最上层：'+JSON.stringify(hits));}
 const pop=await evaluate(`(()=>[...document.querySelectorAll('.hd-pop section')].map(s=>[s.querySelector('h3').textContent,[...s.querySelectorAll('.hd-src')].map(b=>[b.querySelector('span').textContent,b.querySelector('em').textContent])]))()`);
 assert.deepEqual(pop,[['日文原版',[['真红小站','下载']]],['中文版',[['鲲Galgame','打开'],['鲲Galgame','下载']]]],'按发行版分开，对不上名字的不列；规则能读的站上的作品页也是「下载」');
 await evaluate(`document.querySelector('.hd-pop .hd-src').click()`);
 await until(`!document.querySelector('.hd-pop')&&/下载中 50%/.test(document.querySelector('.hc-card.is-info .hd-state')?.textContent||'')`,'按任务 id 认出这次下载（文件名和显示名不同）');
 assert.ok(requests.includes('aggregate_download'));
 /* 作品页：在后台直接下载，不开网页（不问 site_page）；中文那一栏要中文资源；站点没回应时写明是哪个站连不上 */
 await evaluate(`document.querySelector('.hc-card.is-info [data-get]').click()`);
 await until(`/找到/.test(document.querySelector('.hd-pop-line')?.textContent||'')`,'下载源再找一次');
 await evaluate(`[...document.querySelectorAll('.hd-pop .hd-src')].find(b=>b.dataset.src.includes('kungal')).click()`);
 await until(`/连不上 www\\.kungal\\.com/.test(document.querySelector('.hd-pop-line')?.textContent||'')`,'站点没回应：写明连不上的是 www.kungal.com');
 assert.doesNotMatch(await evaluate(`document.querySelector('.hd-pop-line').textContent`),/服务器/);
 await evaluate(`[...document.querySelectorAll('.hd-pop .hd-src')].find(b=>b.dataset.src.includes('kungal')).click()`);
 await until(`!document.querySelector('.hd-pop')`,'进了下载队列，弹窗收起');
 assert.deepEqual(fetches,[{url:'https://www.kungal.com/galgame/1',translated:true},{url:'https://www.kungal.com/galgame/1',translated:true}]);
 assert.ok(!requests.includes('site_page'),'没有打开网页');

 await evaluate(`(()=>{const i=document.querySelector('[data-hd-search]');i.value='另一部';i.dispatchEvent(new Event('input'));})()`);
 await until(`!!document.querySelector('[data-hits="local"]:not([hidden]) .hd-hit')`,'搜索先列库里的');
 /* 搜索（2026-12-18 店主：输入时搜索框有黄框、结果太丑、在线搜不出来）：聚焦时和库的搜索框一样，只有胶囊自己的金边，里面的输入框不再画一圈黄框；
    库里的每部一行：中等大小的竖版封面、名字、中文名、简介和开始游玩；在线结果是库页的同一个组件、同一种搜法（游戏下载站和小说漫画书源一起搜），放在库的 .lm-online 格子里 */
 await evaluate(`document.querySelector('[data-hd-search]').focus()`);await sleep(500);
 const ring=await evaluate(`(()=>{const i=getComputedStyle(document.querySelector('[data-hd-search]')),c=getComputedStyle(document.querySelector('.hd-search'));return {outline:i.outlineStyle,shadow:i.boxShadow,ring:/ 3px/.test(c.boxShadow),edge:(c.borderTopColor.match(/[\d.]+/g)||[]).slice(0,3).map(Number)};})()`);
 const tint=Math.max(...ring.edge)-Math.min(...ring.edge);
 assert.deepEqual({outline:ring.outline,shadow:ring.shadow,ring:ring.ring,gold:tint>60},{outline:'none',shadow:'none',ring:false,gold:false},'聚焦时和库页的搜索框一样克制：没有金色光圈，边框不发黄：'+JSON.stringify(ring));
 await until(`/六つの島/.test(document.querySelector('[data-hits="local"] .hd-hit-syn')?.textContent||'')`,'库里那部的简介到了');
 const hits=await evaluate(`(()=>{const q=s=>document.querySelector(s),row=q('[data-hits="local"] .hd-hit'),cover=row.querySelector('.hd-hit-cover').getBoundingClientRect();
  return {body:q('.hd-body').hidden,local:[...document.querySelectorAll('[data-hits="local"] .hd-hit b')].map(b=>b.textContent),head:q('.hd-hits-h').firstChild.textContent,count:q('.hd-hits-n').textContent,
   cover:[Math.round(cover.width),Math.round(cover.height/cover.width*100)/100],zh:row.querySelector('small')?.textContent,syn:row.querySelector('.hd-hit-syn').textContent,button:row.querySelector('.dh-primary').textContent};})()`);
 assert.deepEqual(hits,{body:true,local:['库里的另一部'],head:'库里',count:'1',cover:[96,1.33],zh:'另一部的中文名',syn:'六つの島で起きる連続殺人。',button:'开始游玩'},'库里的那部：中等封面、名字、中文名、简介、开始游玩');
 await until(`document.querySelector('.hd-online [data-library-online]')?.dataset.state==='found'&&!!document.querySelector('.hd-online .lo-game .ag-source')`,'在线结果出来了');
 const onlineBox=await evaluate(`(()=>{const slot=document.querySelector('.hd-online'),p=slot.querySelector('[data-library-online]');return {slot:slot.classList.contains('lm-online'),docked:p.hasAttribute('data-docked'),works:[...slot.querySelectorAll('.lo-game')].map(b=>b.dataset.work).sort(),
  sites:[...new Set([...slot.querySelectorAll('.lo-game .ag-src-site')].map(n=>n.textContent))].sort(),shown:[...slot.querySelectorAll('.lo-game')].every(b=>b.getClientRects().length>0)};})()`);
 /* 2026-12-18 库页在线结果改成按作品分块（#2586）：首页用的是同一个组件，所以也是一部作品一块、下面挂各站的下载源 */
 assert.deepEqual(onlineBox,{slot:true,docked:true,works:['うみねこのなく頃に','别的作品','海猫鸣泣之时'],sites:['真红小站','鲲Galgame'],shown:true},'在线结果是库页那一格（.lm-online）里的同一个组件，按作品分块，来源列着各站');
 assert.ok(asked.has('novel_search_sources'),'和库页一样，游戏下载站和小说漫画书源一起搜');
 await evaluate(`(()=>{const i=document.querySelector('[data-hd-search]');i.value='';i.dispatchEvent(new Event('input'));})()`);
 await until(`!document.querySelector('.hd-body').hidden`,'清掉搜索回到首页');

 /* 分区：点「小说」，游戏的台面淡出，再摆上小说的牌；主角牌左边是封面，抽屉里作者、简介、标签、在线读和加入库；下面换成小说的区块 */
 /* 记下换分区这一阵里牌和台面上起的动画（2026-12-19 店主：不要逐张发牌、收牌），还有每一帧下面区块和页脚的位置 */
 await evaluate(`(()=>{window.__anims=[];const A=Element.prototype.animate;
  Element.prototype.animate=function(k,o){if(this.closest?.('.hc-stage'))window.__anims.push({cls:this.classList[0],n:Array.isArray(k)?k.length:0,ms:typeof o==='number'?o:(o?.duration||0)+(o?.delay||0),
    props:[...new Set((Array.isArray(k)?k:[]).flatMap(f=>Object.keys(f).filter(p=>!['offset','easing','composite'].includes(p))))]});return A.call(this,k,o);};
  window.__glide=[];const top=s=>{const n=document.querySelector(s);return n?n.getBoundingClientRect().top:NaN;};
  const tick=t=>{if(!window.__glide)return;window.__glide.push([t,top('.hd-part:not([hidden])'),top('.hd-foot')]);requestAnimationFrame(tick);};requestAnimationFrame(tick);})()`);
 /* 发牌前只等 50 毫秒（真机是两秒半），晚到的场景不用真等 */
 await evaluate(`import(new URL('home-discover.js',document.querySelector('script[src*="app.js"]').src).href).then(m=>{m.homeTiming.dealWait=50;return 1;})`);
 await evaluate(`document.querySelector('.hd-parts [data-part="novel"]').click()`);
 /* 晚到的作者和简介接回已经发出的牌上（Codex #2531 P2） */
 await until(`document.querySelector('.hc-card.is-info .hc-title')?.textContent==='小説 1'&&!!document.querySelector('.hc-card.is-info .hc-more')`,'小说先发牌');
 /* 换分区：整张台面淡出、新的台面淡入，各不超过 200ms，只动 opacity 和 transform；牌自己不飞（没有逐张的发牌、收牌路线） */
 const swap=await evaluate(`window.__anims`);t.diagnostic('换分区的动画 '+JSON.stringify(swap));
 assert.deepEqual(swap.filter(a=>a.cls==='hc-table').map(a=>a.ms),[140,200],'旧台面淡出 140ms，新台面淡入 200ms：'+JSON.stringify(swap));
 assert.ok(swap.every(a=>a.props.every(p=>p==='opacity'||p==='transform')),'只动 opacity 和 transform：'+JSON.stringify(swap));
 assert.ok(!swap.some(a=>a.cls==='hc-card'||a.n>10),'牌不一张张飞：'+JSON.stringify(swap));
 /* 换分区时首屏的牌和下面的区块不跳（2026-12-18 店主：高度变化太生硬）：旧牌收走、新牌发上来之间，下面的区块和页脚是平滑挪过去的，不会一帧之内挪一大截 */
 await sleep(900);
 const glide=await evaluate(`(()=>{const s=window.__glide;window.__glide=null;let worst=0;for(let i=1;i<s.length;i++){const dt=Math.max(4,s[i][0]-s[i-1][0]);for(const k of [1,2]){const d=Math.abs(s[i][k]-s[i-1][k]);if(Number.isFinite(d))worst=Math.max(worst,d/dt);}}return {frames:s.length,speed:Math.round(worst*10)/10};})()`);
 t.diagnostic('换分区 '+JSON.stringify(glide));
 assert.ok(glide.frames>20&&glide.speed<=12,'换分区时下面的区块不跳（挪动速度每毫秒不过 12px，跳一下是一帧几百 px）：'+JSON.stringify(glide));

 assert.equal(await evaluate(`document.querySelector('.hc-card.is-info .hc-syn').textContent`),'','发牌时简介还没到');
 gate('101').open();
 await until(`/物語 1/.test(document.querySelector('.hc-card.is-info .hc-syn').textContent)&&document.querySelector('.hc-card.is-info .hc-by').textContent==='作者 1 · 2011'`,'晚到的作者和简介接回牌上');
 /* 收牌、发牌、抽屉的动画上面都验过了；下面来回换分区只看换完的结果，打开「减少动态效果」省掉每次三秒多的动画 */
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 /* 小説 2 的作者简介还没到时点加入库、马上换到漫画：书还是归小说（Codex #2531 P2） */
 await evaluate(`document.querySelector('.hc-card[data-hc="bgm102"]').click()`);
 await until(`document.querySelector('.hc-card.is-info')?.dataset.hc==='bgm102'&&!!document.querySelector('.hc-card.is-info .hc-more[data-wish]')`,'翻开小説 2');
 await evaluate(`(()=>{document.querySelector('.hc-card.is-info .hc-more').click();document.querySelector('.hd-parts [data-part="manga"]').click();})()`);
 await until(`document.querySelector('.hd-parts [data-part="manga"]').getAttribute('aria-selected')==='true'`,'已经换到漫画');gate('102').open();
 {const deadline=Date.now()+30000;while(!wishes.length){assert.ok(Date.now()<deadline,'加入库发出去');await sleep(200);}}
 assert.deepEqual(wishes.map(w=>[w.id,w.title,w.bookKind]),[['102','小説 2','novel']],'等作者简介时换到漫画，书还是归小说');
 await until(`document.querySelector('.hc-card.is-info .hc-title')?.textContent==='漫画 1'&&${settled}`,'换到漫画分区');
 /* 小说、漫画的主角牌后面也有和游戏同一层的首屏背景图：这部的大封面，半透明渐隐，不模糊，等比裁切不拉伸（2026-12-18 店主：三个分区一样，背景不垫高斯模糊） */
 const art=async()=>{await until(`!!document.querySelector('.hc-bg.is-book img.on')`,'小说漫画的主角牌后面有首屏背景图');await sleep(500);
  return evaluate(`(i=>{const s=getComputedStyle(i),b=getComputedStyle(i.parentNode);return {filter:[s.filter,b.filter,s.backdropFilter],fit:s.objectFit,opacity:s.opacity,wide:i.getBoundingClientRect().width>=innerWidth-24,mask:b.maskImage!=='none'||b.webkitMaskImage!=='none'};})(document.querySelector('.hc-bg.is-book img.on'))`);};
 const ART_OK={filter:['none','none','none'],fit:'cover',opacity:'1',wide:true,mask:true};
 const mangaArt=await art();t.diagnostic('漫画首屏背景：'+JSON.stringify(mangaArt));
 assert.deepEqual(mangaArt,ART_OK,'漫画的首屏背景图铺满、四边渐隐、没有模糊滤镜、裁切不拉伸');
 await evaluate(`document.querySelector('.hd-parts [data-part="novel"]').click()`);
 const opened=title=>`document.querySelector('.hc-card.is-info .hc-title')?.textContent===${JSON.stringify(title)}&&/物語/.test(document.querySelector('.hc-card.is-info .hc-syn')?.textContent||'')&&${settled}&&!!document.querySelector('.hd-part:not([hidden]) .hd-genres:not([hidden])')`;
 await until(opened('小説 1'),'回到小说分区，发牌并翻开第一张');await sleep(300);
 await shot('novel');
 const novel=await evaluate(`(()=>{const q=s=>document.querySelector(s),txt=s=>q(s)?.textContent.trim()||'',all=s=>[...document.querySelectorAll(s)].filter(n=>n.getClientRects().length).map(n=>n.textContent.trim());
  const c=q('.hc-card.is-info'),m=c.querySelector('.hc-shots');
  return {parts:[...document.querySelectorAll('.hd-parts .hd-sw')].map(b=>b.getAttribute('aria-selected')),placeholder:q('[data-hd-search]').placeholder,saved:localStorage.getItem('megulit.homePart'),
   cards:[...document.querySelectorAll('.hc-card')].map(c=>c.getAttribute('aria-label')),sub:txt('.hc-card.is-info .hc-sub'),by:txt('.hc-card.is-info .hc-by'),syn:txt('.hc-card.is-info .hc-syn'),
   tags:all('.hc-card.is-info .hc-kind'),buttons:[txt('.hc-card.is-info .dh-primary'),txt('.hc-card.is-info .hc-more')],cover:Math.round(m.offsetWidth/m.offsetHeight*100)/100,thumbs:c.querySelectorAll('.hc-thumb').length,
   full:c.offsetWidth===parseFloat(getComputedStyle(q('.hc-table')).getPropertyValue('--hc-ww')),heads:all('.hd h2'),tabs:all('.hd-part:not([hidden]) [data-btab]'),
   items:all('.hd-part:not([hidden]) .hd-item b').slice(0,3),genres:all('.hd-part:not([hidden]) [data-bgenre]'),spot:txt('.hd-part:not([hidden]) .hd-spot-title'),spotSyn:txt('.hd-part:not([hidden]) .hd-spot-syn'),
   row:all('.hd-part:not([hidden]) .hd-genres .hd-row .hd-pc b'),game:document.querySelector('[data-part="game"].hd-part').hidden};})()`);
 assert.deepEqual(novel.parts,['false','true','false']);
 assert.equal(novel.placeholder,'搜小说');
 assert.equal(novel.saved,'novel','记住停在哪个分区');
 assert.deepEqual(novel.cards,['小説 1','小説 2','小説 4','小説 5','小説 6','小説 7','小説 8','小説 3'],'小说分区发小说的牌（一手牌按栏宽摆，最多十七张，这里八部都发）；没有阅读记录时按评分和热度排，已经在库里的小説 3 排到最后');
 assert.deepEqual([novel.sub,novel.by,novel.syn],['轻小说 1','作者 1 · 2011','一人の少女の物語 1。'],'抽屉里中文名、作者和年份、简介');
 assert.deepEqual(novel.tags,['校园','恋爱'],'标签去掉「轻小说」和出版社');
 assert.deepEqual(novel.buttons,['在线读','加入库']);
 assert.ok(novel.cover>=.7&&novel.cover<=.8&&novel.thumbs===0,'左边是一张竖版封面，没有截图小图：'+novel.cover);
 assert.equal(novel.full,true,'抽屉拉开后和游戏的横牌一样宽');
 const novelArt=await art();t.diagnostic('小说首屏背景：'+JSON.stringify(novelArt));
 assert.deepEqual(novelArt,ART_OK,'小说的首屏背景图铺满、四边渐隐、没有模糊滤镜、裁切不拉伸');
 assert.deepEqual(novel.heads,['精选推荐','按类型浏览','新作与热门'],'下面换成小说的区块，按类型浏览在前');
 assert.equal(novel.game,true,'游戏的区块收起来');
 /* 小说的主角牌用同一个按钮位置 */
 const npin=await evaluate(PIN('.hc-card.is-info'));
 t.diagnostic('小说主角牌按钮：'+JSON.stringify(npin));
 assert.ok(Math.abs(npin.left)<=1&&Math.abs(npin.bottom)<=1&&npin.lines<=7,'小说的按钮也和标题左对齐、在底部，简介最多 7 行：'+JSON.stringify(npin));
 /* 窄窗口（内容栏约 550）：小说横牌不被压到 200 来高，书名、作者、标签和按钮都完整在牌里（Codex 评审 P2） */
 await send('Emulation.setDeviceMetricsOverride',{width:640,height:900,deviceScaleFactor:1,mobile:false});await sleep(700);
 const slim=await evaluate(`(()=>{const q=s=>document.querySelector('.hc-card.is-info '+s),box=q('.hc-text').getBoundingClientRect(),clip=q('.hc-clip').getBoundingClientRect(),t=q('.hc-title');
   return {col:Math.round(document.querySelector('.hc-table').clientWidth),h:[t.scrollHeight,t.clientHeight,Math.round(box.height)],title:t.scrollHeight<=t.clientHeight+4&&t.clientHeight>=parseFloat(getComputedStyle(t).lineHeight)-1,btn:Math.round(q('.hc-acts>:first-child').getBoundingClientRect().height),inside:['.hc-title','.hc-sub','.hc-by','.hc-meta','.hc-acts'].every(s=>{const r=q(s)?.getBoundingClientRect();return !r||r.height===0||r.top>=clip.top-1&&r.bottom<=clip.bottom+1;})};})()`);
 t.diagnostic('窄窗口小说牌：'+JSON.stringify(slim));
 assert.deepEqual({title:slim.title,inside:slim.inside,btn:slim.btn>=36},{title:true,inside:true,btn:true},'窄窗口里小说牌的内容完整放得下：'+JSON.stringify(slim));
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});await sleep(700);
 assert.deepEqual(novel.tabs,['热门','新作','高分']);
 assert.deepEqual(novel.items,['小説 1','小説 2','小説 3']);
 assert.deepEqual(novel.genres,['恋爱','校园'],'类型来自标签（至少四部）');
 assert.deepEqual([novel.spot,novel.spotSyn],['小説 1','一人の少女の物語 1。']);
 assert.deepEqual(novel.row,['小説 1','小説 3','小説 5','小説 7'],'横幅下面是同类型的几部，横幅那部也在里面');
 /* 点下面的牌换横幅；台版繁体简介在简体界面下转成简体；点得回横幅一开始那部 */
 await evaluate(`document.querySelector('.hd-part:not([hidden]) [data-bspot="bgm103"]').click()`);
 assert.deepEqual(await evaluate(`(()=>{const q=s=>document.querySelector('.hd-part:not([hidden]) '+s);return [q('.hd-spot-title').textContent,q('.hd-spot-syn').textContent,q('[data-bspot="bgm103"]').getAttribute('aria-current')];})()`),['小説 3','高中女孩间的微妙友谊就此展开，两人总是腻在一起，作者所著。','true']);
 assert.deepEqual(await evaluate(`(b=>[b.textContent,b.dataset.book])(document.querySelector('.hd-part:not([hidden]) .hd-spot .hd-wish'))`),['在库里','wish-old'],'之前加进库的，按钮一出来就是「在库里」');
 await evaluate(`document.querySelector('.hd-part:not([hidden]) [data-bspot="bgm105"]').click()`);
 assert.equal(await evaluate(`document.querySelector('.hd-part:not([hidden]) .hd-spot-syn').textContent`),'小野不由美所著的奇幻小说。','本来就是简体的不转（「著」不会变成「着」）');
 await evaluate(`document.querySelector('.hd-part:not([hidden]) [data-bspot="bgm101"]').click()`);
 assert.equal(await evaluate(`document.querySelector('.hd-part:not([hidden]) .hd-spot-title').textContent`),'小説 1');
 await evaluate(`document.querySelector('.hd-part:not([hidden]) [data-btab="fresh"]').click()`);
 assert.deepEqual(await evaluate(`[...document.querySelectorAll('.hd-part:not([hidden]) .hd-item b')].slice(0,2).map(b=>b.textContent)`),['小説 8','小説 7'],'新作按年份排');
 /* 加入库：作为待读书，按钮换成「在库里」 */
 await evaluate(`document.querySelector('.hc-card.is-info .hc-more').click()`);
 await until(`document.querySelector('.hc-card.is-info .hc-more')?.textContent==='在库里'`,'加入库后按钮换成在库里');
 assert.deepEqual(wishes.slice(1).map(w=>[w.provider,w.id,w.title,w.author,w.cover,w.bookKind]),[['bangumi','101','小説 1','作者 1','https://lain.bgm.tv/pic/cover/l/101.jpg','novel']]);
 /* 换到漫画再回来，牌和横幅重画后还是「在库里」（Codex #2531 P2） */
 await evaluate(`document.querySelector('.hd-parts [data-part="manga"]').click()`);
 await until(`document.querySelector('.hc-card.is-info .hc-title')?.textContent==='漫画 1'&&${settled}`,'换到漫画分区');
 await evaluate(`document.querySelector('.hd-parts [data-part="novel"]').click()`);
 await until(opened('小説 1'),'回到小说分区');
 assert.deepEqual(await evaluate(`[document.querySelector('.hc-card.is-info .hc-more'),document.querySelector('.hd-part:not([hidden]) .hd-spot .hd-wish')].map(b=>[b.textContent,b.dataset.book])`),[['在库里','wish-101'],['在库里','wish-101']],'重画的按钮按库里的状态');
 /* 换了几次分区回到游戏：点一次「VNDB 页面」只打开一次（停掉的那几手牌不再接 stage 上的点击；Codex #2531 P2） */
 await evaluate(`document.querySelector('.hd-parts [data-part="game"]').click()`);
 await until(`document.querySelector('.hc-card.is-info .hc-title')?.textContent==='うみねこのなく頃に'&&${settled}`,'回到游戏分区');
 await evaluate(`document.querySelector('.hc-card.is-info [data-hc-vndb]').click()`);await sleep(500);
 assert.deepEqual(chartsOpened,['https://vndb.org/v1'],'只打开一次');
 /* 漫画分区，然后重新打开首页：停在漫画 */
 await evaluate(`document.querySelector('.hd-parts [data-part="manga"]').click()`);
 await until(`document.querySelector('.hc-card.is-info .hc-title')?.textContent==='漫画 1'&&${settled}`,'换到漫画分区');
 assert.deepEqual(await evaluate(`[document.querySelector('[data-hd-search]').placeholder,document.querySelector('.hc-card.is-info .dh-primary').textContent,document.querySelector('.hc-card.is-info .hc-by').textContent]`),['搜漫画','在线看','漫画家 1 · 2001']);
 await evaluate(`location.reload()`);
 await until(`document.querySelector('.hd-parts [data-part="manga"]')?.getAttribute('aria-selected')==='true'&&!document.querySelector('.hd-part[data-part="manga"]').hidden&&document.querySelector('.hc-card.is-info .hc-title')?.textContent==='漫画 1'`,'重新打开首页还在漫画分区');
});
