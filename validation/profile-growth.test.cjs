// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-16 owner: 成长 moves out of 学习 into the growth section of your own 个人主页. The learning menu no longer
   lists it; every old way in (the home page's Lv, a level-up prompt, the 成长 links on the cards) lands on that section;
   only you see your experience records and study calendar, never another reader looking at your card, and the 别人看到的
   preview hides them too. The learning pages repeat neither their tab's name as a heading nor the top bar's profile.
   The real app in headless Edge with the real local service in a temporary folder; the relay is answered here. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge,startService,startWeb}=require('./library-views-perf.cjs');

const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));
const NAME='爆裂の読者';

function relay(){
 const stats={characters:79621,seconds:24060,words:14,streak:8,reviews:3,study:1};
 return {
  account_status:()=>({configured:true,loggedIn:true,email:'reader@example.com'}),
  account_me:()=>({email:'reader@example.com',username:'',hasPassword:false}),
  leaderboard_profile:()=>({configured:true,joined:true,name:NAME,shareGames:true}),
  profile_local:()=>({configured:true,joined:true,enabled:true,name:NAME,shareGames:true,account:true,stats,currentStreak:8,games:[],avatar:null,banner:''}),
  leaderboard_profile_get:()=>({state:'ok',joined:true,public:true,bio:'',favorites:[]}),
  leaderboard_avatar_status:()=>({state:'ok',status:'none'}),
  leaderboard_banner_status:()=>({state:'ok',image:''}),
  reader_class_get:()=>({element:''}),
  leaderboard_library:()=>[],
  profile_covers:()=>({covers:{}}),
  profile_chip:()=>({name:NAME,self:{avatar:null},avatars:{}}),
  sharing_defaults:()=>({state:'done'}),
  leaderboard_view:()=>({state:'ok',configured:true,account:true,joined:true,name:NAME,tab:'board',self:{avatar:null},avatars:{},board:{state:'ok',entries:[],me:null},
   local:{stats:{all:stats,week:stats,month:stats},currentStreak:8,totals:{words:14},games:[]}}),
  /* another reader's public card: only what they share */
  leaderboard_member:()=>({state:'ok',pid:'p-other',name:'ほかの読者',stats:{characters:1200,seconds:600},games:[]}),
 };
}

test('成长 lives in your own 个人主页: not in the learning menu, every old link lands there, nobody else sees it',{skip:!hasEdge,timeout:300000},async t=>{
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-profile-growth-'));
 fs.mkdirSync(path.join(root,'data'),{recursive:true});fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify({language:'zh'}));
 const real=startService(root),answers=relay();let server,browser;
 t.after(async()=>{await browser?.stop();server?.close();await real.stop();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 server=await startWeb({warm:real.warm,call:async request=>answers[request.action]?answers[request.action](request):real.call(request)});
 browser=await startEdge(path.join(root,'edge'));
 await browser.send('Emulation.setFocusEmulationEnabled',{enabled:true}).catch(()=>{});
 await browser.send('Emulation.setDeviceMetricsOverride',{width:1600,height:900,deviceScaleFactor:1,mobile:false});
 await openAppPage(browser,'home',`http://127.0.0.1:${server.address().port}/`);
 const ev=expr=>browser.evaluate(expr);
 const until=async(expr,label)=>{for(let i=0;i<400;i++){if(await ev(expr).catch(()=>false))return;await new Promise(r=>setTimeout(r,50));}throw Error('timed out: '+label);};
 const closeDialogs="document.querySelectorAll('dialog[open]').forEach(d=>{try{d.close();}catch{}d.remove();}),1";
 await ev(closeDialogs);

 /* the learning menu: no 成长, and no page repeats its tab's name as a heading or carries the top bar's profile */
 await ev("window.__megulitTest.navigate('learning','review'),1");
 await until("document.querySelectorAll('#main>.tabs [data-tab]').length>=6",'the learning tabs');
 const tabs=JSON.parse(await ev("JSON.stringify([...document.querySelectorAll('#main>.tabs [data-tab]:not([data-subtab-tool])')].map(b=>({tab:b.dataset.tab,label:(b.firstChild?.textContent||b.textContent).trim()})))"));
 assert.ok(tabs.length>=7,'the learning tabs are there: '+JSON.stringify(tabs));
 assert.ok(!tabs.some(x=>x.tab==='growth'||/成长/.test(x.label)),'成长 is not in the learning menu: '+JSON.stringify(tabs));
 for(const {tab,label} of tabs){
  await ev(closeDialogs);
  await ev(`document.querySelector('#main>.tabs [data-tab="${tab}"]').click(),1`);
  await until(`document.querySelector('#main>.tabs [data-tab="${tab}"]').classList.contains('active')&&document.querySelector('#learning-content')?.children.length>0`,tab);
  await new Promise(r=>setTimeout(r,600));
  const seen=JSON.parse(await ev(`JSON.stringify((()=>{const c=document.querySelector('#learning-content');const heads=[...c.querySelectorAll('h1,h2')].filter(h=>h.checkVisibility()).map(h=>h.textContent.trim());
   return {heads,me:c.querySelectorAll('[data-top-me],[data-profile-chip]').length,name:c.innerText.includes(${JSON.stringify(NAME)})};})())`));
  assert.ok(!seen.heads.includes(label),`${tab}: no heading repeats the tab name 「${label}」: ${JSON.stringify(seen.heads)}`);
  assert.ok(!seen.me&&!seen.name,`${tab}: the top bar's profile is not repeated inside the page`);
 }

 /* the old ways in: 学习 › 成长 and a 成长 link land on the growth section of your own 个人主页 */
 for(const way of ["window.__megulitTest.navigate('learning','growth')","(()=>{const b=document.createElement('button');b.dataset.xpGrowth='';document.body.append(b);b.click();b.remove();})()"]){
  await ev(closeDialogs);await ev("window.__megulitTest.navigate('home'),1");await until("!document.querySelector('#main .profile-page')",'home');
  await ev(way+',1');
  await until("!!document.querySelector('#main .profile-page:not(.is-other) #pp-growth .xp-growth .gr-cal')",'the growth section with its calendar: '+way);
  await new Promise(r=>setTimeout(r,900));
  const own=JSON.parse(await ev(`JSON.stringify((()=>{const g=document.querySelector('#pp-growth'),r=g.getBoundingClientRect();
   return {route:document.querySelector('#main .profile-page')?'profile':'',top:Math.round(r.top),inView:r.top<innerHeight&&r.bottom>0,
    calendar:!!g.querySelector('.gr-heat'),sources:g.querySelectorAll('.xp-src,.gr-src').length,how:!!g.querySelector('.xp-how'),learningTab:!!document.querySelector('#main>.tabs [data-tab="growth"]')};})())`));
  assert.equal(own.route,'profile',way);
  assert.ok(await ev("['.pp-growth-title','.gr-streak dd b','.xp-card h3'].every(s=>getComputedStyle(document.querySelector('#pp-growth '+s)).fontFamily===getComputedStyle(document.documentElement).getPropertyValue('--nav-sans').trim())"),'growth headings and figures use the library font');
  assert.ok(own.inView,'the page opens at the growth section: '+JSON.stringify(own));
  assert.ok(own.calendar&&own.sources>=2&&own.how,'your growth section has the calendar, today and this week, and how experience is earned: '+JSON.stringify(own));
 }

 /* the card at the top of your own page carries the level and its bar; the section below does not draw them again */
 await until("!!document.querySelector('#main .profile-page .pcard')",'your card');
 assert.ok(await ev("getComputedStyle(document.querySelector('.profile-page .pcard-name')).fontFamily===getComputedStyle(document.documentElement).getPropertyValue('--nav-sans').trim()"),'the card and its growth section share the library font');
 const once=JSON.parse(await ev(`JSON.stringify((()=>{const v=s=>[...document.querySelectorAll('#main .profile-page '+s)].filter(e=>e.checkVisibility()).length;
  return {cardBar:v('.pcard [role=progressbar]')+v('.profile-rank-bar'),growthBar:v('#pp-growth [role=progressbar]'),growthBadge:v('#pp-growth .gr-badge')};})())`));
 assert.ok(once.cardBar>=1&&once.growthBar===0&&once.growthBadge===0,'one level bar, on the card: '+JSON.stringify(once));

 /* A completed class change must refresh the records without reopening the profile. */
 await ev("window.oldGrowth=document.querySelector('#pp-growth .xp-growth'),document.dispatchEvent(new CustomEvent('megulit:reader-class',{detail:{element:'fire'}})),1");
 await until("!!document.querySelector('#pp-growth .xp-growth .gr-cal')&&!window.oldGrowth.isConnected",'growth refreshed after class selection');

 /* 别人看到的: the preview of your card as others get it has no growth records */
 await ev("document.querySelector('#main [data-pp-view=\"visitor\"]').click(),1");
 await until("document.querySelector('#main .profile-page')?.dataset.visitor==='1'",'the visitor preview');
 assert.equal(await ev("document.querySelector('#pp-growth').checkVisibility()"),false,'the visitor preview hides your growth records');

 /* another reader's 个人主页: none of the unshared details, and none of them is even asked for */
 const asked=[];await ev(`(()=>{const send=window.__MEGULIT_TEST_TRANSPORT__;window.__asked=[];window.__MEGULIT_TEST_TRANSPORT__=(c,a)=>{window.__asked.push(a?.request?.action);return send(c,a);};})(),1`);
 await ev("window.__megulitTest.navigate('profile','p-other'),1");
 await until("!!document.querySelector('#main .profile-page.is-other')",'another reader page');
 await ev("document.dispatchEvent(new CustomEvent('megulit:reader-class',{detail:{element:'fire'}})),1");
 await new Promise(r=>setTimeout(r,1200));
 const other=JSON.parse(await ev(`JSON.stringify((()=>{const p=document.querySelector('#main .profile-page.is-other');
  return {growth:p.querySelectorAll('#pp-growth,[data-pp-growth],.xp-growth,.gr-heat,.gr-cal,.xp-src,.xp-ups,.xp-how').length,text:p.innerText,asked:window.__asked};})())`));
 asked.push(...other.asked);
 assert.equal(other.growth,0,'another reader\'s page shows no growth records');
 assert.doesNotMatch(other.text,/学习日历|升级记录|怎么获得经验|连续学习/,'nor their words');
 assert.ok(!asked.includes('xp_growth')&&!asked.includes('learning_activity'),'nor asks for them: '+JSON.stringify(asked));
});
