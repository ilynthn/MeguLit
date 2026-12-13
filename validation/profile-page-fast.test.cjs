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
  const send=window.__MEGULIT_TEST_TRANSPORT__,requests={};window.__MEGULIT_TEST_TRANSPORT__=(command,args)=>{const action=args?.request?.action,at=()=>Math.round(performance.now()-start);if(!('mount' in marks)&&action==='account_status')marks.mount=at();
   const asked=send(command,args);if(action&&!requests[action]){const r=requests[action]={sent:at()};Promise.resolve(asked).finally(()=>{r.answered=at();}).catch(()=>{});}return asked;};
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
  window.__MEGULIT_TEST_TRANSPORT__=send;return {...marks,requests};})()`);
 console.log('个人主页 timeline after the click (ms):',JSON.stringify(timeline));
 /* 2026-12-13 (CI of #2224: card 1923 ms, side 1744 ms after the click, though the page draws them as soon as this PC's
    answers are in; on that runner the answers themselves came late) what is checked is the order the reader sees, not the
    runner's speed: the card and the column beside it come before any answer from the relay, and each part from the relay comes
    once its own answer is in, without waiting for the whole leaderboard (leaderboard_view, the slowest) */
 const answered=action=>timeline.requests[action]?.answered,relay=Object.keys(SLOW).map(answered).filter(Number.isFinite);
 assert.ok(relay.length,'the relay was asked after the click');const firstRelay=Math.min(...relay);
 assert.ok(timeline.card<firstRelay,`the card shows this PC's numbers, name and picture before any answer from the relay (card ${timeline.card} ms, first relay answer ${firstRelay} ms)`);
 assert.ok(timeline.side<firstRelay,`the column beside it is there too before the relay answers (${timeline.side} ms)`);
 for(const [part,from] of [['signature','leaderboard_profile_get'],['games','leaderboard_profile_get'],['banner','leaderboard_banner_status']]){
  assert.ok(Number.isFinite(answered(from))&&timeline[part]>=answered(from),`the ${part} fills in once the relay's ${from} is in (${timeline[part]} ms, answered ${answered(from)} ms)`);
  if(timeline.requests.leaderboard_view)assert.ok(!Number.isFinite(answered('leaderboard_view'))||timeline[part]<answered('leaderboard_view'),`the ${part} does not wait for the whole leaderboard (${timeline[part]} ms)`);
 }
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

/* two small pictures that differ, for a cover and for the banner the relay changes */
const PNG_A='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const PNG_B='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';

test('the second visit draws the kept signature, games and banner on the first frame; the relay\'s changes fade in without a flash',{skip:!hasEdge,timeout:300000},async t=>{
 const {browser,fake}=await openApp(t);
 /* this PC kept the signature, one game and banner A; the relay now has a second game and banner B, the same signature */
 Object.assign(fake.answers,{
  profile_local:()=>({configured:true,joined:true,enabled:true,name:'魚魚棟',shareGames:true,account:true,stats:{characters:79621,seconds:24060,words:14,streak:8},currentStreak:8,games:[],
   avatar:{status:'approved',image:WEBP},banner:WEBP,profile:{bio:'一日一爆裂',favorites:[{title:'Alpha',vndb:''}]}}),
  leaderboard_profile_get:()=>({state:'ok',joined:true,public:true,bio:'一日一爆裂',favorites:[{title:'Alpha',vndb:''},{title:'Beta',vndb:''}]}),
  leaderboard_banner_status:()=>({state:'ok',image:PNG_B}),
  profile_covers:r=>({covers:Object.fromEntries((r.titles||[]).map(title=>[title,PNG_A]))})});
 delete SLOW.profile_covers;t.after(()=>{SLOW.profile_covers=1200;});
 await browser.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
 const seen=await browser.evaluate(`(async()=>{
  document.querySelectorAll('dialog[open]').forEach(d=>{try{d.close();}catch{}d.remove();});
  await window.__megulitTest.navigate('home');document.querySelectorAll('dialog[open]').forEach(d=>{try{d.close();}catch{}d.remove();});
  await new Promise(r=>setTimeout(r,2000));
  const q=s=>document.querySelector('#main .profile-page:not(.is-other) '+s),op=el=>Number(getComputedStyle(el).opacity);
  const out={first:null,bioGone:0,bioDim:0,alphaGone:0,coverLost:0,bannerBare:0};let alphaCover=false;
  /* CI 2026-12-08: a fade is 180 ms; on a busy runner the frames read here can be further apart than that, so a fade looked
     for by its opacity on some frame between 0 and 1 was missed though it ran. Every fade the page starts is kept here and
     asked afterwards whether it ran to its end on the element the card shows, from below full opacity to full. */
  const runs=[],animate=Element.prototype.animate;Element.prototype.animate=function(...a){const run=animate.apply(this,a);runs.push({el:this,run});return run;};
  const fadedIn=el=>!!el&&runs.some(({el:on,run})=>{const k=run.effect.getKeyframes();return on===el&&run.playState==='finished'&&Number(k[0]?.opacity)<1&&Number(k.at(-1)?.opacity)===1;});
  const start=performance.now();document.querySelector('[data-top-me]').click();
  while(performance.now()-start<${SLOW.leaderboard_profile_get}+1300){
   const card=q('.pcard .pcard-fig-main');
   if(card){
    const bio=q('.pcard .pcard-bio'),alpha=q('.pcard [data-cover-title="Alpha"]'),beta=q('.pcard [data-cover-title="Beta"]'),imgs=[...(q('.pcard .pcard-banner')?.querySelectorAll('img')||[])];
    if(!out.first)out.first={bio:bio?.textContent||'',games:[...document.querySelectorAll('#main .pcard [data-cover-title]')].map(li=>li.dataset.coverTitle),banner:imgs.map(i=>i.getAttribute('src')===${JSON.stringify(WEBP)}?'A':'?')};
    /* the signature is the same on both sides: it never goes away or dims */
    if(!bio||bio.textContent!=='一日一爆裂')out.bioGone++;else if(op(bio)<1)out.bioDim++;
    /* the game kept on this PC stays, and its cover, once shown, never falls back to the stand-in */
    if(!alpha)out.alphaGone++;else{const has=!!alpha.querySelector('.pcard-cover.has-image');if(alphaCover&&!has)out.coverLost++;alphaCover||=has;}
    /* some banner picture is fully shown on every frame: the old one stays under the new one until it is covered */
    if(!imgs.some(i=>op(i)>=0.999&&i.complete&&i.naturalWidth))out.bannerBare++;}
   await new Promise(r=>requestAnimationFrame(r));}
  Element.prototype.animate=animate;
  out.betaFade=fadedIn(q('.pcard [data-cover-title="Beta"]'));
  out.bannerFade=fadedIn([...q('.pcard .pcard-banner').querySelectorAll('img')].find(i=>i.getAttribute('src')===${JSON.stringify(PNG_B)}));
  out.last={bio:!!q('.pcard [data-bio-edit]'),games:[...document.querySelectorAll('#main .pcard [data-cover-title]')].map(li=>li.dataset.coverTitle),banner:[...q('.pcard .pcard-banner').querySelectorAll('img')].map(i=>i.getAttribute('src')===${JSON.stringify(PNG_B)}?'B':'?')};
  return out;})()`);
 console.log('second visit, frame by frame:',JSON.stringify(seen));
 assert.deepEqual(seen.first,{bio:'一日一爆裂',games:['Alpha'],banner:['A']},'the first frame of the card already has what this PC kept');
 assert.deepEqual({bioGone:seen.bioGone,bioDim:seen.bioDim,alphaGone:seen.alphaGone,coverLost:seen.coverLost,bannerBare:seen.bannerBare},{bioGone:0,bioDim:0,alphaGone:0,coverLost:0,bannerBare:0},'nothing the relay confirms blinks');
 assert.equal(seen.betaFade,true,'the game the relay adds fades in');
 assert.equal(seen.bannerFade,true,'the new banner fades in over the old one');
 assert.deepEqual(seen.last,{bio:true,games:['Alpha','Beta'],banner:['B']},'then the card is the relay\'s, editable, with one banner picture');
});

test('the signature and games are kept on this PC for the signed-in account only, written when they change, gone on leaving',async t=>{
 const lb=require('../services/leaderboard.cjs'),{SCHEMA}=require('../services/store.cjs');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-profile-kept-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const db=new DatabaseSync(':memory:');db.exec(SCHEMA);t.after(()=>db.close());
 let answer={joined:true,public:true,bio:'一日一爆裂',favorites:[{title:'ATRI',vndb:''}]};
 const me={accountId:'acc1',token:()=>''},env={MEGULIT_RELAY_BASE:'https://relay.test'},fetch=async()=>Response.json(answer);
 assert.equal((await lb.profileGet(root,{env,account:me,fetch})).bio,'一日一爆裂');
 assert.deepEqual(lb.profileLocal(root,db,{env,account:me}).profile,{bio:'一日一爆裂',favorites:[{title:'ATRI',vndb:''}]});
 assert.equal(lb.profileLocal(root,db,{env,account:{accountId:'acc2',token:()=>''}}).profile,null,'another account on this PC does not get it');
 assert.equal(lb.profileLocal(root,db,{env,account:null}).profile,null,'nor does nobody signed in');
 const old=new Date(2026,0,1);fs.utimesSync(lb.stateFile(root),old,old);
 await lb.profileGet(root,{env,account:me,fetch});
 assert.equal(fs.statSync(lb.stateFile(root)).mtimeMs,old.getTime(),'the same answer is not written again');
 answer={...answer,bio:'新しいひとこと'};await lb.profileGet(root,{env,account:me,fetch});
 assert.equal(lb.profileLocal(root,db,{env,account:me}).profile.bio,'新しいひとこと');
 await lb.leave(root,{env:{MEGULIT_RELAY_BASE:'off'}});
 assert.equal(lb.profileLocal(root,db,{env,account:me}).profile,null,'leaving the leaderboard forgets it');
});
