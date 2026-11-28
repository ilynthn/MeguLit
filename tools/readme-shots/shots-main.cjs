'use strict';
/* README screenshots: home, library, The Seed catalog (demo data only). node tools/readme-shots/shots-main.cjs [home|library|seed ...] */
const {openDemo,GAMES,sleep,REAL}=require('./lib.cjs');
const want=process.argv.slice(2).filter(a=>['home','library','seed'].includes(a));const on=n=>!want.length||want.includes(n);

const LINES=['夜空に浮かぶ星は、約束の数だけ増えていく。','きみが笑うと、街の硝子まで少しだけ明るくなる気がした。','紅茶が冷める前に、本当のことを話そうと思った。','雨の音の向こうで、バスのライトが近づいてくる。','手紙の最後の一行だけ、どうしても読めなかった。'];
const WORDS=[['約束','やくそく','promise'],['硝子','がらす','glass'],['夜明け','よあけ','dawn'],['潮騒','しおさい','sound of the tide'],['停留所','ていりゅうじょ','bus stop'],['図書室','としょしつ','library room']];
const day=n=>{const d=new Date();d.setDate(d.getDate()-n);return d.toISOString().slice(0,10);};

let demo=null;
const SEED=GAMES.map((g,i)=>({slug:'demo-'+(i+1),engine:['kirikiri','artemis','siglus','renpy','yuris'][i%5],status:i%3===2?'skeleton':'verified',vndb:'v9000'+String(i+10),title:g.title,alttitle:g.title,developers:[{id:'p'+(9000+['Lumière Soft','あかね工房','青灯舎'].indexOf(g.dev)),name:g.dev,original:g.dev}],cover:'safe',_g:g}));
const fixtures={
 seed_catalog:async()=>({games:SEED.map(({_g,...r})=>r)}),
 seed_catalog_engines:async()=>({engines:[['kirikiri','KiriKiri',4487],['tyrano','TyranoScript',3669],['nscripter','NScripter / ONScripter',1444],['renpy',"Ren'Py",811],['yuris','YU-RIS',512],['artemis','Artemis',251],['siglus','SiglusEngine',95]].map(([id,name,count])=>({id,name,count,stale:false}))}),
 seed_cover:async(req)=>{const s=SEED.find(x=>x.vndb===req.vndb);return s&&demo?demo.coverURL(s._g):null;},
 seed_logo:async()=>null,
 home:async(req,real)=>{const out=await real();const secs=[5400,3600,7200,2700,1800,900,600,300,200,100];
  out.games.forEach((g,i)=>{g.readingSeconds=secs[i%secs.length]*3;g.characters=[18400,9200,12100,5300,7600,3100,2400,1800,900,400][i%10];g.learnedWords=[142,66,98,40,71,28,19,12,6,3][i%10];g.lastPlayedAt=Math.floor(Date.now()/1000)-3600*(i+1)*5;});
  out.stats={readingSeconds:41400,words:560,lookups:812,total:{seconds:41400*3,characters:63400,lookups:2140}};return out;},
 game_detail:async(req,real)=>{const out=await real();const g=out.game;
  out.homeAuto=LINES;out.recentLines=LINES.map(text=>({text}));
  out.words=WORDS.map(([spelling,reading,gloss],i)=>({id:i+1,spelling,reading,meaning:gloss,gloss,status:i%3,count:3+i}));
  out.sentences=LINES.slice(0,3).map((text,i)=>({id:i+1,text,translation:['星は、約束の数だけ増えていく。','连街上的玻璃，好像都变亮了一点。','趁红茶还没凉，说出真话吧。'][i]}));
  out.sessions=[0,1,2,4,6].map((n,i)=>({id:i+1,startedAt:Math.floor(Date.now()/1000)-86400*n-4000,activeSeconds:2400+i*600,characters:1800+i*300,sentences:120+i*20}));
  out.counts={sessions:5,sentences:3,words:{total:WORDS.length,byStatus:{}}};
  out.info={...out.info,developer:out.info?.developer||'',released:'2024-05-24',names:[g.title]};return out;},
 learning_activity:async()=>{const a=[];for(let n=0;n<371;n++){const on=n<7||(n>9&&n%5===0&&n<90);a.push({day:day(n),seconds:on?1200+((n*977)%5400):0,characters:on?1800+((n*313)%9000):0,sentences:on?120:0,lookups:on?6+(n%12):0});}return a.reverse();}
};

if(REAL){delete fixtures.home;delete fixtures.game_detail;delete fixtures.learning_activity;delete fixtures.seed_catalog;delete fixtures.seed_catalog_engines;delete fixtures.seed_cover;delete fixtures.seed_logo;}
(async()=>{const d=await openDemo({fixtures});demo=d;
 try{
  if(on('home')){await d.go('home','',3500);console.log(await d.shot('home'));}
  if(on('library')){await d.evaluate(`localStorage.setItem('megulit-library-view','wall')`);await d.go('library','',9000);console.log(await d.shot('library'));}
 if(on('seed')){await d.go('home','',2500);await d.evaluate("document.querySelector('[data-seed-open]').click()");await d.sleep(2500);await d.evaluate("document.querySelector('[data-seed-catalog]').click()");await d.sleep(5000);console.log(await d.shot('seed'));}
 }finally{await d.close();}
})().catch(e=>{console.error(e);process.exit(1);});
