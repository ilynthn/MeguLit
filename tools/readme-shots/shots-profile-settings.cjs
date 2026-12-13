// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* README screenshots: 个人主页 (资料卡 and level), 教程中心, 工具, 设置 (dark and light).
   The account is invented (nickname 星見, no e-mail shown, painted avatar and banner); nothing reaches the online service.
   Usage: node tools/readme-shots/shots-profile-settings.cjs [profile|tutorial|tools|settings ...] */
const {openDemo,GAMES,sleep}=require('./lib.cjs');
const want=process.argv.slice(2).filter(a=>!a.startsWith('-')&&!/^\d+x\d+$/.test(a));
const on=n=>!want.length||want.includes(n);

/* a wide night-sky banner and a round avatar, painted in the page like the demo covers */
const BANNER_JS=`(()=>{const W=1500,H=500,c=new OffscreenCanvas(W,H),x=c.getContext('2d');
 let g=x.createLinearGradient(0,0,0,H);g.addColorStop(0,'#1b1838');g.addColorStop(.6,'#4a2f5e');g.addColorStop(1,'#b0607a');x.fillStyle=g;x.fillRect(0,0,W,H);
 let seed=7;const r=()=>(seed=(seed*9301+49297)%233280)/233280;
 for(let i=0;i<220;i++){x.fillStyle='rgba(255,240,230,'+(.25+r()*.6)+')';x.beginPath();x.arc(r()*W,r()*H*.7,.6+r()*1.8,0,7);x.fill();}
 const m=x.createRadialGradient(W*.78,H*.32,8,W*.78,H*.32,160);m.addColorStop(0,'rgba(255,236,214,.95)');m.addColorStop(.25,'rgba(255,220,200,.35)');m.addColorStop(1,'rgba(255,220,200,0)');x.fillStyle=m;x.fillRect(0,0,W,H);
 x.fillStyle='#fff3e6';x.beginPath();x.arc(W*.78,H*.32,40,0,7);x.fill();
 for(let n=0;n<3;n++){x.fillStyle=['#3a2546','#2a1a36','#180f22'][n];x.beginPath();x.moveTo(0,H*(.7+n*.1));for(let i=0;i<=12;i++)x.lineTo(W*i/12,H*(.7+n*.1)-24*Math.sin(i*1.1+n*2)-r()*18);x.lineTo(W,H);x.lineTo(0,H);x.fill();}
 return c.convertToBlob({type:'image/jpeg',quality:.85}).then(b=>b.arrayBuffer()).then(a=>{let s='';const u=new Uint8Array(a);for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return 'data:image/jpeg;base64,'+btoa(s);});})()`;
const AVATAR_JS=`(()=>{const S=256,c=new OffscreenCanvas(S,S),x=c.getContext('2d');
 let g=x.createLinearGradient(0,0,S,S);g.addColorStop(0,'#f6c9a8');g.addColorStop(1,'#a23a52');x.fillStyle=g;x.fillRect(0,0,S,S);
 x.fillStyle='rgba(255,255,255,.9)';x.beginPath();for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,rr=i%2?36:84;x.lineTo(S/2+rr*Math.cos(a),S/2+rr*Math.sin(a));}x.closePath();x.fill();
 return c.convertToBlob({type:'image/png'}).then(b=>b.arrayBuffer()).then(a=>{let s='';const u=new Uint8Array(a);for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return 'data:image/png;base64,'+btoa(s);});})()`;

const DONE=Object.fromEntries(['add-local','launch','bind','capsule','hide-original','calibrate','click-lookup','cloud-translate','text-style'].map((id,i)=>[id,Date.now()-86400000*(i+1)]));
let demo=null,banner='',avatar='';
const NAME='星見';
/* Lv.23 fire school: 1000 xp to Lv.6, then 600 a level */
const STATS={xp:1000+17*600+380,characters:486200,seconds:145*3600+16*60,words:1284,streak:12};
const LEVEL={level:23,into:380,need:600,xp:STATS.xp,element:'fire',locked:false};
const FAVS=[GAMES[0],GAMES[6],GAMES[2]].map(g=>({title:g.title}));
const READ=GAMES.slice(0,6).map((g,i)=>({title:g.title,characters:[186400,121000,84300,52100,26800,15600][i],last:Math.floor(Date.now()/1000)-86400*(i*2+1)}));
const PROFILE={state:'ok',joined:true,bio:'今年の目標：ボイスなしで一本読み切る。',favorites:FAVS,public:true,shareGames:true};
const fixtures={
 account_status:async()=>({configured:true,loggedIn:true,email:'',username:NAME}),
 profile_local:async()=>({name:NAME,avatar:{status:'approved',image:avatar},banner,profile:{bio:PROFILE.bio,favorites:FAVS},stats:STATS,currentStreak:12,games:READ,joined:true}),
 reader_class_get:async()=>({element:'fire'}),
 leaderboard_library:async()=>GAMES.map(g=>g.title),
 leaderboard_profile_get:async()=>PROFILE,
 leaderboard_profile:async()=>({configured:true,joined:true,name:NAME,shareGames:true,profilePublic:true}),
 leaderboard_avatar_status:async()=>({state:'ok',status:'approved',image:avatar}),
 leaderboard_banner_status:async()=>({state:'ok',image:banner}),
 profile_covers:async req=>{const covers={};for(const t of req.titles||[]){const g=GAMES.find(x=>x.title===t);if(g&&demo)covers[t]=await demo.coverURL(g);}return {covers};},
 xp_state:async(req,real)=>{const out=await real().catch(()=>null);return out&&typeof out==='object'?{...out,...LEVEL}:out;},
 learning_level:async()=>({level:'n3'}),
 learning_goal:async(req,real)=>{const out=await real().catch(()=>({}));return {...(out||{}),goal:{...(out?.goal||{}),goals:['fun']}};},
 /* the growth line: what the last day and week earned, 30 days of bars, the level-ups so far */
 xp_growth:async(req,real)=>{const out=await real().catch(()=>({}));const now=Math.floor(Date.now()/1000);
  const days=[];for(let n=29;n>=0;n--){const d=new Date(Date.now()-n*86400000);days.push({day:d.toISOString().slice(0,10),xp:n%6===5?0:120+((n*733)%420)});}
  return {...out,...LEVEL,today:386,todayRows:[{kind:'read',n:214},{kind:'lookup',n:58},{kind:'anki',n:46},{kind:'grammar',n:40},{kind:'word',n:28}],
   weekRows:[{kind:'read',n:1460},{kind:'lookup',n:402},{kind:'anki',n:318},{kind:'grammar',n:220},{kind:'kana',n:96},{kind:'chapter',n:80},{kind:'sentence',n:42}],
   days,levelUps:[23,22,21,20,19].map((level,i)=>({level,at:now-86400*(i*3+1)}))};},
 /* a few topics already learned, so the progress bar is not at zero */
 tutorial_state:async()=>({v:1,done:DONE,ever:DONE,step:{},asked:{},quiet:true}),
};

async function clickText(d,selector,text){return d.evaluate(`(()=>{const n=[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>e.textContent.trim()===${JSON.stringify(text)}&&e.offsetParent);if(!n)return false;n.click();return true;})()`);}

async function run(theme,jobs){
 const d=await openDemo({fixtures,theme});demo=d;
 try{
  banner=await d.evaluate(BANNER_JS);avatar=await d.evaluate(AVATAR_JS);
  for(const job of jobs)await job(d);
 }finally{await d.close();}
}

const shots={
 async profile(d){await d.go('profile','',5000);console.log(await d.shot('profile'));},
 async level(d){await d.go('learning','growth',4000);console.log(await d.shot('level'));},
 async tutorial(d){await d.go('home','',2000);
  console.log('open',await clickText(d,'button,a','教程'));await sleep(3000);console.log(await d.shot('tutorial'));
  /* one topic open: its animated demo beside the steps */
  console.log('topic',await d.evaluate(`(()=>{const c=[...document.querySelectorAll('dialog[open] *')].find(e=>e.children.length<3&&e.textContent.trim()==='从外部网站、NAS 或网盘添加');const b=c&&c.closest('button,a,[role=button],li,article');if(!b)return false;b.click();return true;})()`));
  await sleep(4500);console.log(await d.shot('tutorial-topic'));},
 async tools(d){await d.go('tools','',3000);console.log(await d.shot('tools'));},
 async settings(d,name,section='general'){await d.go('settings','',3000);
  console.log('nav',await d.evaluate(`(()=>{const b=document.querySelector('button[data-section=${section}]');if(!b)return false;const c=b.closest('details');if(c)c.open=true;b.click();return true;})()`));
  await sleep(3500);await d.clean();console.log(await d.shot(name));},
};

(async()=>{
 const dark=[];
 if(on('profile')){dark.push(shots.profile,shots.level);}
 if(on('tutorial'))dark.push(shots.tutorial);
 if(on('tools'))dark.push(shots.tools);
 if(on('settings'))dark.push(d=>shots.settings(d,'settings-dark'));
 if(dark.length)await run('dark',dark);
 if(on('settings'))await run('light',[d=>shots.settings(d,'settings-light')]);
})().catch(e=>{console.error(e);process.exit(1);});
