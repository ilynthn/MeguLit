// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* README screenshots: 游戏库 (series collection, filters), 游戏获取 (NAS / 网盘 window, the download panel, 缺日文一键获取) and 游戏详情.
   Invented demo works only (lib.cjs GAMES); every network answer is a fixture, nothing is downloaded or deployed.
   node tools/readme-shots/shots-games.cjs [library|filters|acquire|downloads|jpfetch|detail ...] */
const {openDemo,GAMES,sleep}=require('./lib.cjs');
const want=process.argv.slice(2).filter(a=>!a.startsWith('-')&&!/^\d+x\d+$/.test(a));const on=n=>!want.length||want.includes(n);

const SERIES={name:'星灯りシリーズ',members:['星降る丘の約束','月灯りの図書室','終電のあとで']};
/* what the work metadata (services/game-metadata.cjs) would say about each demo work */
const WORK={
 '星降る丘の約束':{genres:['romance','drama'],themes:['school'],length:3,year:2021,chinese:true,engine:'kirikiri'},
 '白鷺と硝子の街':{genres:['mystery','drama'],themes:['crime'],length:4,year:2018,chinese:false,engine:'artemis'},
 '紅茶と夜明け前':{genres:['romance','comedy'],themes:['school'],length:2,year:2023,chinese:true,engine:'kirikiri'},
 '潮騒のレター':{genres:['romance','nakige'],themes:['family'],length:3,year:2016,chinese:true,engine:'siglus'},
 '花冠のアルカナ':{genres:['fantasy','romance'],themes:['magic'],length:4,year:2020,chinese:false,engine:'yuris'},
 '雨宿りの停留所':{genres:['sliceOfLife','romance'],themes:['school'],length:1,year:2024,chinese:false,engine:'renpy'},
 '月灯りの図書室':{genres:['mystery','fantasy'],themes:['magic'],length:3,year:2022,chinese:true,engine:'kirikiri'},
 '猫とオルゴール':{genres:['comedy','sliceOfLife'],themes:['family'],length:2,year:2012,chinese:false,engine:'artemis'},
 '夏空コンチェルト':{genres:['romance','drama'],themes:['school'],length:3,year:2019,chinese:true,engine:'siglus'},
 '終電のあとで':{genres:['drama','nakige'],themes:['timeTravel'],length:5,year:2024,chinese:false,engine:'kirikiri'}};
const DEV_ID={'Lumière Soft':'p9001','あかね工房':'p9002','青灯舎':'p9003'};
const meta=title=>GAMES.find(g=>g.title===title)||GAMES[0];
const workOf=title=>{const w=WORK[title]||WORK[GAMES[0].title],g=meta(title);return {genres:w.genres,themes:w.themes,developers:[{id:DEV_ID[g.dev],name:g.dev}],length:w.length,year:w.year,chinese:w.chinese};};

const LINES=['夜空に浮かぶ星は、約束の数だけ増えていく。','きみが笑うと、街の硝子まで少しだけ明るくなる気がした。','紅茶が冷める前に、本当のことを話そうと思った。'];
const WORDS=[['約束','やくそく','约定'],['硝子','がらす','玻璃'],['夜明け','よあけ','黎明'],['流れ星','ながれぼし','流星'],['停留所','ていりゅうじょ','车站']];
const SYNOPSIS='主人公の湊は、町はずれの丘にある古い天文台で、星を数える少女・ひなたと出会う。十年に一度の流星群の夜、二人は「もう一度ここで会おう」と約束を交わした。けれど翌年、天文台は取り壊しが決まり、ひなたは町から姿を消してしまう。残された星図と手紙を手がかりに、湊は約束の意味を探しはじめる。';
const GB=1024**3,MB=1024**2;
const JOBS=[
 {id:'demo-job-1',name:'夏空コンチェルト.7z',status:'downloading',received:2.3*GB,total:3.6*GB,speed:18.4*MB,eta:74,libraryId:'demo-nas'},
 {id:'demo-job-2',name:'花冠のアルカナ.part1.rar',status:'extracting',received:5.1*GB,total:5.1*GB,volume:2,volumes:3,libraryId:'demo-nas'},
 {id:'demo-job-3',name:'雨宿りの停留所.zip',status:'done',received:1.4*GB,total:1.4*GB,libraryId:'demo-alist'}];
const ENTRIES=[
 {name:'星灯りシリーズ',dir:true,kind:'folder',path:'/Galgame/星灯りシリーズ',modified:'2026-11-30T12:00:00Z'},
 {name:'あかね工房',dir:true,kind:'folder',path:'/Galgame/あかね工房',modified:'2026-11-21T09:00:00Z'},
 {name:'夏空コンチェルト.7z',kind:'archive',path:'/Galgame/夏空コンチェルト.7z',size:3.6*GB,modified:'2026-12-02T20:10:00Z'},
 {name:'花冠のアルカナ.part1.rar',kind:'archive',path:'/Galgame/花冠のアルカナ.part1.rar',size:2*GB,modified:'2026-12-01T18:00:00Z'},
 {name:'花冠のアルカナ.part2.rar',kind:'archive',path:'/Galgame/花冠のアルカナ.part2.rar',size:2*GB,modified:'2026-12-01T18:00:00Z'},
 {name:'花冠のアルカナ.part3.rar',kind:'archive',path:'/Galgame/花冠のアルカナ.part3.rar',size:1.1*GB,modified:'2026-12-01T18:00:00Z'},
 {name:'雨宿りの停留所.zip',kind:'archive',path:'/Galgame/雨宿りの停留所.zip',size:1.4*GB,modified:'2026-11-18T22:40:00Z'},
 {name:'猫とオルゴール_体験版.zip',kind:'archive',path:'/Galgame/猫とオルゴール_体験版.zip',size:640*MB,modified:'2026-10-05T10:00:00Z'}];
const LIBRARIES=[{id:'demo-nas',name:'家里的 NAS',protocol:'webdav'},{id:'demo-alist',name:'Alist 网盘',protocol:'alist'},{id:'demo-smb',name:'书房电脑的共享文件夹',protocol:'smb'}];

const now=()=>Math.floor(Date.now()/1000);
/* a fixture answer skips lib's path rewrite, so the demo executable is set here (never the temp folder) */
const exe=(g,ctx)=>'D:\\Games\\'+(ctx.nameOf[g.id]||'Demo')+'\\game.exe';
let panelOnly=false,jpDemoId='';
const fixtures={
 home:async(req,real,ctx)=>{const out=await real();const secs=[5400,3600,7200,2700,1800,900,600,300,200,100];
  out.games.forEach((g,i)=>{g.executable=exe(g,ctx);const w=WORK[g.title];g.work=workOf(g.title);if(w)g.engine=w.engine;g.readingSeconds=secs[i%10]*3;g.characters=[18400,9200,12100,5300,7600,3100,2400,1800,900,400][i%10];
   g.learnedWords=[142,66,98,40,71,28,19,12,6,3][i%10];g.lastPlayedAt=i<7?now()-3600*(i+1)*20:0;if(i>=7)g.readingSeconds=0;});
  out.workPending=false;if(out.preferences)out.preferences.username='';return out;},
 game_detail:async(req,real,ctx)=>{const out=await real();const g=out.game,w=WORK[g.title];g.executable=exe(g,ctx);if(w)g.engine=w.engine;g.work=workOf(g.title);
  out.homeAuto=LINES;out.recentLines=LINES.map(text=>({text}));
  out.words=WORDS.map(([spelling,reading,gloss],i)=>({id:i+1,spelling,reading,meaning:gloss,gloss,status:i%3,count:3+i}));
  out.sentences=LINES.map((text,i)=>({id:i+1,text,translation:['夜空中浮现的星星，随着约定的次数一颗颗增多。','你一笑，好像连街上的玻璃都变亮了一点。','我想在红茶凉掉之前，把真心话说出来。'][i]}));
  out.sessions=[0,1,2,4,6].map((n,i)=>({id:i+1,startedAt:now()-86400*n-4000,activeSeconds:2400+i*600,characters:1800+i*300,sentences:120+i*20}));
  out.counts={sessions:5,sentences:3,words:{total:WORDS.length,byStatus:{}}};
  g.readingSeconds=16200;g.characters=18400;g.learnedWords=142;g.lastPlayedAt=now()-7200;
  out.synopsis={text:SYNOPSIS,source:'萌娘百科'};out.synopsisChoices={moegirl:{text:SYNOPSIS,source:'萌娘百科'},bangumi:{text:SYNOPSIS,source:'Bangumi'},preferred:'moegirl'};
  out.info={...out.info,developer:meta(g.title).dev,released:'2021-04-23',names:[g.title,meta(g.title).zh],vndbId:'v90010',executable:g.executable};return out;},
 game_reviews_summary:async()=>({platforms:[
  {key:'bangumi',name:'Bangumi',region:'zh',available:true,value:8.1,scale:10,votes:1284},
  {key:'twodfan',name:'2DFan',region:'zh',available:true,value:8.6,scale:10,votes:312},
  {key:'egs',name:'批評空間',region:'ja',available:true,value:82,scale:100,votes:906},
  {key:'vndb',name:'VNDB',region:'en',available:true,value:7.94,scale:10,votes:653},
  {key:'steam',name:'Steam',region:'en',available:true,value:94,scale:'%',votes:2210}]}),
 game_enrich:async()=>({ok:true}),
 game_original_executable:async(req,real,ctx)=>{const r=await real().catch(()=>({}));return {...r,executable:'D:\\Games\\'+(ctx.nameOf[req.id]||'Demo1')+'\\game.exe'};},
 remote_game_library:async(req,real)=>{const op=req.operation;
  if(op==='list')return {libraries:LIBRARIES};
  if(op==='browse')return {items:req.path==='/'?[{name:'Galgame',dir:true,kind:'folder',path:'/Galgame',modified:'2026-12-02T20:10:00Z'},{name:'乙女ゲーム',dir:true,kind:'folder',path:'/乙女ゲーム',modified:'2026-11-12T20:10:00Z'}]:ENTRIES,cursor:null};
  if(op==='state')return {jobs:panelOnly?JOBS.filter(j=>j.status!=='done'):JOBS,destination:'D:\\Games'};
  if(op==='groups')return {groups:[]};
  return real();},
 jp_restore_detect:async()=>({state:'translated-only',reason:'chinese-only'}),
 jp_fetch_absence:async()=>({absent:true,evidence:['chinese-only']}),
 jp_fetch_find:async()=>({sources:[{source:'local',count:0,reasonCode:'no_match'},{source:'catalog',count:1},{source:'agent',count:1}],
  candidates:[{candidateId:'demo-c1',source:'catalog',name:'日本語版データ（パッケージ版 1.02）',size:2.8*GB,release:'パッケージ版',trust:'high'},
   {candidateId:'demo-c2',source:'agent',name:'日本語版データ（DL 版）',size:2.7*GB,release:'DL 版',trust:'unverified'}],selectedId:'demo-c1'}),
 /* the download panel follows one Japanese-data job; the 自动获取 window starts from 找 (idle) */
 jp_fetch_status:async req=>req.id===jpDemoId?{status:'downloading',received:1.1*GB,total:2.7*GB,speed:9.6*MB,eta:170}:{status:'idle'},
 novel_downloads:async()=>panelOnly?{tasks:[{id:'demo-book-1',phase:'downloading',received:38*MB,total:61*MB,speed:2.1*MB,display:{title:'星屑の図書館 第1巻'}}],concurrency:3,active:1}:{tasks:[],concurrency:3,active:0}
};

/* the detail route opens the first game of the model (夏空コンチェルト) */
const openGame=d=>d.go('game','',5000);

(async()=>{const d=await openDemo({fixtures});
 try{
  /* a series made the way the library makes one: the real series service, over the demo works */
  const home=await d.service.call({action:'home'});const ids=home.games.filter(g=>SERIES.members.includes(g.title)).map(g=>g.id);
  await d.service.call({action:'series_create',name:SERIES.name,gameIds:ids});
  await d.evaluate(`localStorage.setItem('megulit-library-view','wall')`);
  await d.send('Page.reload',{});await d.sleep(6000);await d.clean();
  if(on('library')){await d.go('library','',8000);console.log(await d.shot('library'));}
  if(on('filters')){await d.go('library','',6000);await d.evaluate(`document.querySelector('.lf-toggle').click()`);await d.sleep(1500);
   await d.evaluate(`(()=>{const b=[...document.querySelectorAll('.lf-panel button')].find(x=>/^恋爱/.test(x.textContent.trim()));if(b)b.click();return !!b;})()`);await d.sleep(1200);
   await d.evaluate(`(()=>{const b=[...document.querySelectorAll('.lf-panel button,.lf-panel [role=tab]')].find(x=>/引擎/.test(x.textContent));if(b)b.click();return !!b;})()`);await d.sleep(900);
   console.log(await d.shot('library-filters'));
   await d.evaluate(`document.querySelector('.lf-toggle').click()`);await d.sleep(800);}
  if(on('acquire')){await d.go('library','',5000);await d.evaluate(`document.querySelector('#remote-storage').click()`);await d.sleep(3500);
   await d.evaluate(`(()=>{const f=document.querySelector('.remote-folder');if(f)f.click();return !!f;})()`);await d.sleep(2500);
   console.log(await d.shot('game-acquire'));
   await d.evaluate(`document.querySelectorAll('dialog[open]').forEach(x=>x.close())`);await d.sleep(600);}
  if(on('downloads')){panelOnly=true;const tea=home.games.find(g=>g.title==='紅茶と夜明け前');jpDemoId=tea.id;await d.go('library','',2000);
   await d.evaluate(`sessionStorage.setItem('megulit-jp-fetch-jobs',JSON.stringify({[${JSON.stringify(tea.id)}]:${JSON.stringify(tea.title)}}))`);await d.send('Page.reload',{});await d.sleep(6000);await d.clean();await d.go('library','',5000);
   await d.evaluate(`document.querySelector('[data-top-downloads]').click()`);await d.sleep(3000);console.log(await d.shot('downloads'));
   await d.evaluate(`document.querySelectorAll('dialog[open]').forEach(x=>x.close());sessionStorage.removeItem('megulit-jp-fetch-jobs')`);panelOnly=false;jpDemoId='';await d.sleep(600);}
  if(on('detail')){await openGame(d);await d.sleep(2500);console.log(await d.shot('game-detail'));}
  if(on('jpfetch')){await openGame(d);await d.evaluate(`document.querySelector('[data-jp-restore]').click()`);await d.sleep(3500);
   await d.evaluate(`(()=>{const b=document.querySelector('[data-jf-auto]');if(b)b.click();return !!b;})()`);await d.sleep(3000);
   console.log(await d.shot('japanese-fetch'));}
 }finally{await d.close();}
})().catch(e=>{console.error(e);process.exit(1);});
