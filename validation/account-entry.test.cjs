// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 登录 / 注册：整个应用只有一个弹窗。真页面开在无头 Edge 里，账号、社区、排行榜全是替身，不联网、不读用户目录、不发验证码。
   每个用例从没登录开始；替身照服务端的规矩来：验证码只能用一次，对了账号就建好，昵称被占用时先用「读者xxxx」顶着。 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));
const PASSWORD='example-pass',MAIL='you@example.com',TAKEN='有人的名字';

function relay(){
 const S={calls:[],forms:[]},now=()=>Math.floor(Date.now()/1000),fail=code=>{throw Error(code);};
 /* account：null = 这个邮箱没注册过 */
 S.reset=(account=null,rules={})=>Object.assign(S,{in:false,account,name:'',joined:false,code:'',broken:{},rules,calls:[]});S.reset();
 const status=()=>({configured:true,loggedIn:S.in,webSync:true,email:S.in?MAIL:'',accountId:S.in?'demo':'',lastSyncAt:0,kinds:{words:true,sentences:true,reading:true,settings:true},pending:{},username:'',hasPassword:S.in&&!!S.account.password,passwordKnown:S.in,codeFresh:S.in});
 const board=()=>({configured:true,joined:S.joined,enabled:S.joined,name:S.name,shareGames:S.joined,account:S.in});
 const answers={
  account_status:status,
  account_code:r=>{S.code='402816';return {sent:true,email:r.email,expiresIn:600};},
  account_verify:r=>{if(!S.code)fail('NO_CODE');if(r.code!==S.code)fail('WRONG_CODE');S.code='';S.account||={createdAt:now(),password:''};S.in=true;return status();},
  account_password_login:r=>{if(!S.account?.password||r.password!==S.account.password)fail('WRONG_PASSWORD');S.in=true;return status();},
  account_password:r=>{if(S.rules.oldSession&&r.code!=='555555')fail('CODE_REQUIRED');if(/^(.)\1+$/.test(r.password))fail('PASSWORD_WEAK');S.account.password=r.password;return status();},
  account_password_code:()=>({sent:true,email:MAIL,expiresIn:600}),
  account_me:()=>({email:MAIL,username:'',hasPassword:!!S.account.password,createdAt:S.account.createdAt,devices:[]}),
  profile_name_save:r=>{if(S.joined&&r.name===TAKEN)fail('LEADERBOARD_NAME_TAKEN');S.name=r.name;return {name:r.name};},
  sharing_defaults:()=>{if(!S.in)return {state:'login'};if(S.joined)return {state:'done'};S.joined=true;if(!S.name||S.name===TAKEN)S.name='读者1a2b';return {state:'notice',shared:{leaderboard:true,games:true,profile:true}};},
  sharing_notice_seen:()=>({state:'ok'}),
  leaderboard_profile:board,
  profile_local:()=>({...board(),stats:{characters:5200,seconds:1600,words:14,streak:2},currentStreak:2,games:[],avatar:{status:S.avatar||'',image:''},banner:''}),
  profile_chip:()=>({name:S.name,self:{avatar:null},avatars:{}}),
  leaderboard_profile_get:()=>S.in?{state:'ok',joined:S.joined,public:true,bio:'',favorites:[]}:{state:'login'},
  leaderboard_avatar_status:()=>({state:'ok',status:'none'}),leaderboard_banner_status:()=>({state:'ok',image:''}),
  leaderboard_view:r=>({state:'ok',configured:true,account:S.in,joined:S.joined,name:S.name,tab:r.tab||'board',avatars:{},board:{state:'ok',entries:[{rank:1,pid:'0123456789abcdef',name:'加持',value:720}]},local:{stats:{all:{},week:{},month:{}},currentStreak:0,totals:{words:0},games:[]},social:{state:'login'}}),
  forum_status:()=>({configured:true,signedIn:S.in}),forum_list:()=>({state:'ok',posts:[],more:false,avatars:{}}),
  forum_post:()=>{if(!S.in)fail('FORUM_UNAUTHORIZED');return {id:'p1'};},forum_get:()=>({state:'ok',post:{id:'p1',title:'t',body:'b',tag:'question',at:now(),name:'n',images:[]},replies:[],avatars:{}}),
  anki_status:()=>({available:false,connected:false}),charts_view:()=>({state:'offline'}),daily_view:()=>({state:'error'})
 };
 S.call=request=>{S.calls.push(JSON.parse(JSON.stringify(request)));const left=S.broken[request.action];if(left){S.broken[request.action]=left-1;fail('NETWORK');}return answers[request.action](request);};
 S.has=action=>action in answers;S.count=action=>S.calls.filter(c=>c.action===action).length;
 return S;
}

test('登录 / 注册弹窗',{skip:!hasEdge&&'Edge not installed',timeout:240000},async t=>{
 const {startService,startWeb,startEdge}=require('./library-views-perf.cjs'),{openAppPage}=require('./helpers/edge-page-ready.cjs');
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-account-entry-')),base=process.env.MEGULIT_RELAY_BASE;process.env.MEGULIT_RELAY_BASE='off';
 fs.mkdirSync(path.join(root,'data'),{recursive:true});fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify({language:'zh'}));
 const real=startService(root),S=relay();let browser,server;
 t.after(async()=>{await browser?.stop();server?.close();await real.stop();if(base===undefined)delete process.env.MEGULIT_RELAY_BASE;else process.env.MEGULIT_RELAY_BASE=base;await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 server=await startWeb({warm:real.warm,call:async request=>S.has(request.action)?S.call(request):real.call(request)});
 browser=await startEdge(path.join(root,'edge'));
 await browser.send('Emulation.setFocusEmulationEnabled',{enabled:true}).catch(()=>{});
 await openAppPage(browser,'home',`http://127.0.0.1:${server.address().port}/`);
 const ev=js=>browser.evaluate(js);
 const until=async(js,what)=>{for(let i=0;i<200;i++){if(await ev(js).catch(()=>false))return;await new Promise(r=>setTimeout(r,50));}throw Error('等不到：'+what+' '+await ev("document.querySelector('.mg-account-dialog')?.outerHTML||document.querySelector('#main').className+' '+document.querySelector('#main').dataset.route").catch(()=>''));};
 const D='document.querySelector("dialog.mg-account-dialog[open]")',at=view=>until(`${D}?.dataset.view===${JSON.stringify(view)}&&!${D}.querySelector('form button[type=submit]')?.disabled`,'弹窗停在 '+view);
 const fill=values=>ev(`(()=>{for(const [k,v] of Object.entries(${JSON.stringify(values)})){const i=${D}.querySelector('[data-ac='+k+']');i.value=v;i.dispatchEvent(new Event('input',{bubbles:true}));}return 1;})()`);
 const press=sel=>ev(`${D}.querySelector(${JSON.stringify(sel)}).click(),1`),go=()=>press('form button[type=submit]');
 const fields=()=>ev(`[...${D}.querySelectorAll('[data-ac]')].map(i=>i.dataset.ac).join()`),said=()=>ev(`${D}.querySelector('[data-ac-error]').textContent`),closed=()=>until(`!document.querySelector('dialog.mg-account-dialog')`,'弹窗关掉');
 const route=()=>ev("document.querySelector('#main').dataset.route");
 const start=async(account,rules,open=true)=>{await ev("document.querySelectorAll('dialog').forEach(d=>{d.close();d.remove();}),1");S.reset(account,rules);S.avatar='';
  await ev("localStorage.removeItem('megulit.loginId'),localStorage.removeItem('megulit.accountNext'),dispatchEvent(new Event('megulit-profile-changed')),1");
  await ev("window.__megulitTest.navigate('home').then(()=>1)");await until("document.querySelector('[data-top-me]').classList.contains('is-out')",'顶栏写着登录 / 注册');
  if(open){await ev("document.querySelector('[data-top-me]').click(),1");await until(D,'弹窗打开');}};
 const signup=async(nickname='小满',password=PASSWORD)=>{await at('signup');await fill({email:MAIL,nickname,password});await go();await at('code');await fill({code:'402816'});};
 const old=()=>({createdAt:1700000000,password:PASSWORD});

 await t.test('注册：两步走完，直接到个人主页，「现在可以」在最上面',async()=>{
  await start();assert.equal(await ev("document.querySelector('[data-top-me]').innerText.trim()"),'登录 / 注册');
  await signup();await closed();await until("document.querySelector('.pp-next [data-step]')",'现在可以');
  assert.equal(await route(),'profile');
  await until("document.querySelector('.pp-next [data-step]')&&document.querySelector('[data-hero-name-text]')&&(window.__page=JSON.stringify({steps:[...document.querySelectorAll('.pp-next [data-step]')].map(s=>s.dataset.step),first:document.querySelector('.pp-body').firstElementChild.contains(document.querySelector('.pp-next')),name:document.querySelector('[data-hero-name-text]').textContent}))",'列表和名字都画好');const page=JSON.parse(await ev('window.__page'));
  assert.deepEqual(page,{steps:['avatar','talk','board','game','anki'],first:true,name:'小满'});
  await until("!document.querySelector('[data-top-me]').classList.contains('is-out')",'顶栏换成头像');
  assert.equal(S.account.password,PASSWORD);
  assert.ok(!(await ev("JSON.stringify(Object.entries(localStorage))+JSON.stringify(Object.entries(sessionStorage))")).includes(PASSWORD),'密码不留在浏览器存储里');
 });
 await t.test('「现在可以」：去过的消失，收起后不再自动展开，能再打开',async()=>{
  await ev("document.querySelector('[data-step-go=talk]').click(),1");await until("document.querySelector('[data-forum-new]')",'社区的交流');
  await ev("window.__megulitTest.navigate('profile').then(()=>1)");await until("document.querySelector('.pp-next [data-step]')",'现在可以');
  assert.equal(await ev("!!document.querySelector('[data-step=talk]')"),false,'去过交流就不再列');
  await ev("document.querySelector('[data-next-fold]').click(),1");assert.equal(await ev("document.querySelectorAll('.pp-next [data-step]').length"),0);
  await ev("window.__megulitTest.navigate('home').then(()=>window.__megulitTest.navigate('profile')).then(()=>1)");await until("document.querySelector('[data-next-fold]')",'收起的标题');
  assert.equal(await ev("document.querySelectorAll('.pp-next [data-step]').length"),0,'回来还是收着的');
  await ev("document.querySelector('[data-next-fold]').click(),1");assert.ok(await ev("document.querySelectorAll('.pp-next [data-step]').length")>0);
  S.avatar='approved';await ev("dispatchEvent(new Event('megulit-profile-changed')),1");await until("!document.querySelector('[data-step=avatar]')",'换过头像就不再列');
  await ev("document.querySelector('[data-step-go=anki]').click(),1");await until("document.querySelector('#main').dataset.route==='settings'&&document.querySelector('.settings-nav [data-section=anki]')?.getAttribute('aria-current')",'设置里的 Anki');
 });
 await t.test('登录：密码不对当场说，能直接去注册；对了就进',async()=>{
  await start(old());await press('[data-ac-tab=login]');await fill({id:MAIL,password:'not-this-one'});await go();await until(`${D}.querySelector('[data-ac-wrong]')`,'去注册');
  assert.match(await said(),/账号或密码不对/);await press('[data-ac-wrong]');assert.equal(await ev(`${D}.querySelector('[data-ac=email]').value`),MAIL,'邮箱带过去');
  await press('[data-ac-tab=login]');await fill({id:MAIL,password:PASSWORD});await go();await closed();assert.equal(await route(),'home','老账号登录后留在原来的页面');
  await until("!document.querySelector('[data-top-me]').classList.contains('is-out')",'顶栏换成头像');
  await ev("window.__megulitTest.navigate('profile').then(()=>1)");await until("document.querySelector('.pp-body')?.children.length>1",'主页画好');await new Promise(r=>setTimeout(r,800));
  assert.equal(await ev("!!document.querySelector('.pp-next')"),false,'老账号的主页照旧从资料卡开始，不冒出列表');
 });
 await t.test('在网页注册、七天内头一回到桌面登录：也有「现在可以」；收起后再登录不会又展开',async()=>{
  const login=async()=>{await press('[data-ac-tab=login]');await fill({id:MAIL,password:PASSWORD});await go();await closed();},day=86400,now=Math.floor(Date.now()/1000);
  await start({createdAt:now-6*day,password:PASSWORD});await login();await until("document.querySelector('.pp-next [data-step]')",'现在可以');assert.equal(await route(),'profile');
  await ev("document.querySelector('[data-next-fold]').click(),1");S.in=false;await ev("dispatchEvent(new Event('megulit-profile-changed')),1");
  await ev("window.__megulitTest.navigate('home').then(()=>1)");await until("document.querySelector('[data-top-me]').classList.contains('is-out')",'退出了');await ev("document.querySelector('[data-top-me]').click(),1");await until(D,'弹窗打开');await login();
  assert.equal(await route(),'home','不是头一回，登录后留在原来的页面');assert.equal(await ev("JSON.parse(localStorage.getItem('megulit.accountNext')).folded"),true,'收起的还收着');
  await start({createdAt:now-8*day,password:PASSWORD});await login();assert.equal(await route(),'home');assert.equal(await ev("localStorage.getItem('megulit.accountNext')"),null,'过了七天按老账号');
 });
 await t.test('忘记密码：一个弹窗里设好新密码',async()=>{
  await start(old());await press('[data-ac-tab=login]');await press('[data-ac-go=forgot]');await fill({email:MAIL,password:'another-pass'});await go();await at('code');await fill({code:'402816'});await closed();
  assert.equal(S.account.password,'another-pass');assert.equal(S.in,true);
 });
 await t.test('点错页签：老邮箱点注册直接登录，密码不动；新邮箱用验证码登录补上昵称和密码',async()=>{
  await start(old());await signup('新名字','typed-by-mistake');await closed();assert.equal(S.account.password,PASSWORD);assert.equal(S.count('profile_name_save'),0);assert.equal(await route(),'home');
  await start();await press('[data-ac-tab=login]');await press('[data-ac-go=bycode]');await fill({email:MAIL});await go();await at('code');
  assert.ok(!/注册过|没有注册|未注册/.test(await ev(`${D}.innerText`)),'验证码对之前不透露邮箱注册过没有');
  await fill({code:'402816'});await at('more');assert.equal(await fields(),'nickname,password');await fill({nickname:'小满',password:PASSWORD});await go();await closed();assert.equal(S.name,'小满');
 });
 await t.test('验证码对了以后断网：从断的那一步接着做，不用再发验证码',async()=>{
  await start();S.broken={account_password:1};await signup();await at('more');
  assert.match(await ev(`${D}.innerText`),/账号建好了/);assert.ok(await said());await go();await closed();
  assert.equal(S.count('account_code'),1);assert.equal(S.count('account_verify'),1);assert.equal(S.account.password,PASSWORD);assert.equal(S.name,'小满');
  await start();S.broken={account_me:1};await signup();await at('online');await go();await closed();assert.equal(S.count('account_verify'),1);assert.equal(S.name,'小满');
 });
 await t.test('密码被拒、昵称被占用：各停在自己那一步，做完的不重来',async()=>{
  await start();await signup(TAKEN,'aaaaaaaa');await at('more');assert.match(await said(),/太简单/);assert.equal(await fields(),'nickname,password');
  await fill({password:PASSWORD});await go();await until(`/有人用了/.test(${D}?.querySelector('[data-ac-error]')?.textContent)`,'昵称被占用');
  assert.equal(await fields(),'nickname','密码已经设好，不再问');const set=S.count('account_password');
  await go();await until(`/有人用了/.test(${D}?.querySelector('[data-ac-error]')?.textContent)&&!${D}.querySelector('form button[type=submit]').disabled`,'还是被占用');
  await fill({nickname:'小满'});await go();await closed();assert.equal(S.name,'小满');assert.equal(S.count('account_password'),set);assert.equal(S.count('account_verify'),1);
 });
 await t.test('没填完就关窗：人已经登录，剩下的在个人主页接着填',async()=>{
  await start();S.broken={account_password:1};await signup();await at('more');await press('[data-ac-close]');await closed();
  await until("!document.querySelector('[data-top-me]').classList.contains('is-out')",'顶栏换成头像');
  await ev("window.__megulitTest.navigate('profile').then(()=>1)");await until("document.querySelector('.pp-next [data-step=password]')&&document.querySelector('.pp-next [data-step=nickname]')",'接着填昵称和密码');
 });
 await t.test('隔了十分钟才设密码：再确认一次邮箱，还在同一个弹窗里',async()=>{
  await start(null,{oldSession:true});await signup();await until(`${D}?.dataset.view==='more'&&${D}.querySelector('[data-ac=code]')`,'再要一次验证码');
  await fill({code:'555555'});await go();await closed();assert.equal(S.account.password,PASSWORD);
 });
 await t.test('从发帖进来：注册完接着发帖，不被带去个人主页，列表留着',async()=>{
  await start(null,{},false);await ev("window.__megulitTest.navigate('leaderboard').then(()=>1)");await until("document.querySelector('[data-lb-tab=forum]')",'社区');
  await ev("document.querySelector('[data-lb-tab=forum]').click(),1");await until("document.querySelector('[data-forum-new]')&&!document.querySelector('.lb-body .spinner')",'交流');
  await ev("document.querySelector('[data-forum-new]').click(),1");await until(D,'弹窗打开');assert.match(await ev(`${D}.innerText`),/接着发帖/);
  await signup();await closed();await until("document.querySelector('[data-forum-title]')",'发帖的页面');assert.equal(await route(),'leaderboard');
  /* 写到一半登录过期：草稿还在，登录完接着发 */
  S.in=false;await ev("document.querySelector('[data-forum-title]').value='一个标题';document.querySelector('[data-forum-body]').value='写了很久的正文';document.querySelector('[data-forum-publish]').click(),1");await until(D,'登录过期再打开弹窗');
  assert.equal(await ev("document.querySelector('[data-forum-body]').value"),'写了很久的正文');
  await press('[data-ac-tab=login]');await fill({id:MAIL,password:PASSWORD});await go();await closed();await until("!document.querySelector('[data-forum-publish]')",'发出去了');
  assert.equal(S.calls.filter(c=>c.action==='forum_post').at(-1).body,'写了很久的正文');
  await ev("window.__megulitTest.navigate('profile').then(()=>1)");await until("document.querySelector('.pp-next [data-step]')",'个人主页上的列表留着');
 });
 await t.test('没登录时别的入口：个人主页和设置都开同一个弹窗，菜单里的个人主页照样打开',async()=>{
  await start(null,{},false);await ev("window.__megulitTest.navigate('profile').then(()=>1)");await until("document.querySelector('[data-join=login]')",'个人主页的登录');
  await ev("document.querySelector('[data-join=login]').click(),1");await at('login');await press('[data-ac-close]');await closed();
  await ev("localStorage.setItem('megulit-settings-section','online'),window.__megulitTest.navigate('home').then(()=>1)");
  const pick=async label=>{await ev("document.querySelector('.brand-menu').click(),1");await until("document.querySelector('.brand-menu-list')",'菜单');
   await ev(`[...document.querySelectorAll('.brand-menu-list [role=menuitem],.brand-menu-list button')].find(b=>b.textContent.includes('${label}')).click(),1`);};
  await pick('个人主页');await until("document.querySelector('[data-join=login]')",'菜单打开个人主页');assert.equal(await ev(`!!${D}`),false,'菜单的个人主页不弹登录');
  await pick('账号与登录');
  await until("document.querySelector('[data-account-open=signup]')",'设置里的注册');await ev("document.querySelector('[data-kind=reading]').click(),document.querySelector('[data-account-open=signup]').click(),1");
  await signup();await closed();assert.deepEqual(S.calls.find(c=>c.action==='account_verify').kinds,{words:true,sentences:true,reading:false,settings:true},'选好的同步内容一起存');
 });
});
