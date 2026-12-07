// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-08 (店主: 打开主页太慢了). 1.4.37 drew your own 个人主页 card 2.5–3 s after the click on the picture in the
   top bar: the card waited for every request at once, the slowest being leaderboard_view (the whole remote leaderboard
   and its pictures, asked only for this PC's own numbers). The real app in headless Edge with the real local service;
   the relay's answers are held back here as a slow network would. The card must be drawn with this PC's numbers, name
   and cached picture well before the relay answers; the signature, the games and the banner fill in when it does.
   And bridge profile_local reads only this PC: no relay call. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge,startService,startWeb}=require('./library-views-perf.cjs');

const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));
/* a 1×1 WebP, as the avatar and banner caches hold them */
const WEBP='data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=';
const SLOW={leaderboard_view:2500,leaderboard_profile_get:1200,leaderboard_avatar_status:1200,leaderboard_banner_status:1200,profile_covers:1200};
/* the page must show the card this long after the click at most, though the relay takes SLOW to answer */
const CARD_WITHIN=1000;

function relay(){
 const calls=[];
 const stats={characters:79621,seconds:24060,words:14,streak:8,reviews:3,study:1};
 const now=Math.floor(Date.now()/1000),games=[{title:'Alpha',characters:52000,seconds:16000,last:now-7200},{title:'Beta',characters:21000,seconds:6000,last:now-86400*3}];
 const answers={
  account_status:()=>({configured:true,loggedIn:true,email:'reader@example.com'}),
  account_me:()=>({email:'reader@example.com',username:'',hasPassword:false}),
  leaderboard_profile:()=>({configured:true,joined:true,name:'魚魚棟',shareGames:true}),
  profile_local:()=>({configured:true,joined:true,enabled:true,name:'魚魚棟',shareGames:true,account:true,stats,currentStreak:8,games,avatar:{status:'approved',image:WEBP},banner:''}),
  leaderboard_profile_get:()=>({state:'ok',joined:true,public:true,bio:'一日一爆裂',favorites:[{title:'Alpha',vndb:''}]}),
  leaderboard_avatar_status:()=>({state:'ok',status:'approved',image:WEBP}),
  leaderboard_banner_status:()=>({state:'ok',image:WEBP}),
  reader_class_get:()=>({element:''}),
  leaderboard_library:()=>['Alpha','Beta','Gamma'],
  profile_covers:()=>({covers:{}}),
  profile_chip:()=>({name:'魚魚棟',self:{avatar:null},avatars:{}}),
  sharing_defaults:()=>({state:'done'}),
  leaderboard_view:()=>({state:'ok',configured:true,account:true,joined:true,name:'魚魚棟',tab:'board',self:{avatar:null},avatars:{},board:{state:'ok',entries:[],me:null},
   local:{stats:{all:stats,week:stats,month:stats},currentStreak:8,totals:{words:14},games}})
 };
 return {calls,answers};
}

async function openApp(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-profile-fast-'));process.env.MEGULIT_WORK=root;
 fs.mkdirSync(path.join(root,'data'),{recursive:true});fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify({language:'zh'}));
 const real=startService(root),fake=relay();let server,browser;
 t.after(async()=>{await browser?.stop();server?.close();await real.stop();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 const service={warm:real.warm,call:async request=>{const answer=fake.answers[request.action];if(!answer)return real.call(request);
  fake.calls.push(request.action);if(SLOW[request.action])await new Promise(r=>setTimeout(r,SLOW[request.action]));return answer(request);}};
 server=await startWeb(service);browser=await startEdge(path.join(root,'edge'));
 await browser.send('Emulation.setFocusEmulationEnabled',{enabled:true}).catch(()=>{});
 await openAppPage(browser,'home',`http://127.0.0.1:${server.address().port}/`);
 return {browser,fake};
}

test('your 个人主页 card is drawn from this PC at once; the relay\'s parts fill in when it answers',{skip:!hasEdge,timeout:300000},async t=>{
 const {browser}=await openApp(t);
 /* each moment after the click, read every animation frame: the side column, the card with this PC's numbers, name
    and picture, then the signature, the favourite game and the banner from the relay */
 const timeline=await browser.evaluate(`(async()=>{
  document.querySelectorAll('dialog[open]').forEach(d=>{try{d.close();}catch{}d.remove();});
  await window.__megulitTest.navigate('home');document.querySelectorAll('dialog[open]').forEach(d=>{try{d.close();}catch{}d.remove();});
  /* the app has finished starting (library scan, home) before the click, as when the reader clicks */
  await new Promise(r=>setTimeout(r,2000));
  const me=document.querySelector('[data-top-me]');const marks={},start=performance.now();
  /* the page starts once the app has faded out the page it leaves (the same for every page): marked by its first request */
  const send=window.__MEGULIT_TEST_TRANSPORT__;window.__MEGULIT_TEST_TRANSPORT__=(command,args)=>{if(!('mount' in marks)&&args?.request?.action==='account_status')marks.mount=Math.round(performance.now()-start);return send(command,args);};
  me.click();
  const q=s=>document.querySelector('#main .profile-page:not(.is-other) '+s);
  const checks={
   side:()=>q('.pp-side'),
   card:()=>q('.pcard .pcard-fig-main b')?.textContent==='79,621'&&q('.pcard-name')?.textContent.includes('魚魚棟')&&q('.pcard [data-hero-avatar] img'),
   signature:()=>q('.pcard [data-bio-edit]')?.textContent==='一日一爆裂',
   games:()=>q('.pcard [data-pcard-favorites] [data-cover-title="Alpha"]'),
   banner:()=>q('.pcard .pcard-banner img')};
  while(Object.keys(checks).some(k=>!(k in marks))&&performance.now()-start<15000){
   for(const [k,f] of Object.entries(checks))if(!(k in marks)&&f())marks[k]=Math.round(performance.now()-start);
   await new Promise(r=>requestAnimationFrame(r));}
  window.__MEGULIT_TEST_TRANSPORT__=send;return marks;})()`);
 console.log('个人主页 timeline after the click (ms):',JSON.stringify(timeline));
 assert.ok(timeline.card<CARD_WITHIN,`the card shows this PC's numbers, name and picture within ${CARD_WITHIN} ms, though the relay takes ${SLOW.leaderboard_view} ms (${timeline.card} ms)`);
 assert.ok(timeline.side<CARD_WITHIN,`the column beside it is there too (${timeline.side} ms)`);
 for(const part of ['signature','games','banner'])assert.ok(timeline[part]>=SLOW.leaderboard_profile_get-50&&timeline[part]<SLOW.leaderboard_view,`the ${part} from the relay fills in when it answers, not after the slowest request (${timeline[part]} ms)`);
});

test('bridge profile_local reads this PC only: numbers, name, cached picture and banner, no relay call',async t=>{
 const lb=require('../services/leaderboard.cjs'),{SCHEMA}=require('../services/store.cjs');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-profile-local-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const db=new DatabaseSync(':memory:');db.exec(SCHEMA);t.after(()=>db.close());
 db.prepare("INSERT INTO games(id,title) VALUES('g1','ATRI')").run();
 db.prepare('INSERT INTO reading_sessions(game_id,started_at,ended_at,active_seconds,characters) VALUES(?,?,?,?,?)').run('g1',Math.floor(Date.now()/1000)-3600,null,600,1000);
 const avatar='a'.repeat(32),banner='b'.repeat(32),bytes=Buffer.from(WEBP.split(',')[1],'base64');
 for(const [kind,id] of [['avatars',avatar],['banners',banner]]){fs.mkdirSync(path.join(root,'data','cache',kind),{recursive:true});fs.writeFileSync(path.join(root,'data','cache',kind,id+'.webp'),bytes);}
 fs.mkdirSync(path.dirname(lb.stateFile(root)),{recursive:true});fs.writeFileSync(lb.stateFile(root),JSON.stringify({avatar:{status:'approved',id:avatar},banner}));
 const fetch=globalThis.fetch;let sent=0;globalThis.fetch=async()=>{sent++;throw Error('no relay here');};t.after(()=>{globalThis.fetch=fetch;});
 const local=lb.profileLocal(root,db,{env:{MEGULIT_RELAY_BASE:'https://relay.test'}});
 assert.equal(local.stats.characters,1000);assert.equal(local.stats.seconds,600);
 assert.deepEqual(local.games.map(g=>g.title),['ATRI']);
 assert.deepEqual(local.avatar,{status:'approved',image:WEBP});
 assert.equal(local.banner,WEBP);
 assert.equal(sent,0,'nothing goes to the relay');
});
