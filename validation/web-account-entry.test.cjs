// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* megulit.com/me/ 的登录和注册：和桌面端同样的两个页签。页面开在无头 Edge 里，服务器请求全部是替身，不联网。
   网页的登录是只读会话，设密码要另一个验证码，所以注册完停在「账号」页设密码；哪一步没成都已经登录了。 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));
const PUB=path.join(__dirname,'..','site','public'),MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.webmanifest':'application/json'};
/* 在页面里顶替 fetch：发去服务器的请求由 R 回答，页面自己的文件照常取 */
const STUB=`localStorage.setItem('megulit-lang','zh');localStorage.setItem('megulit-me-base','https://api.megulit.com');
 const R=JSON.parse(sessionStorage.getItem('R')||'{"account":null,"calls":[]}'),real=window.fetch.bind(window);window.__R=R;
 window.fetch=async(url,init={})=>{const u=new URL(url,location.href);if(u.origin===location.origin)return real(url,init);
  const body=init.body?JSON.parse(init.body):{},p=u.pathname,say=(o,status=200)=>new Response(JSON.stringify(o),{status,headers:{'content-type':'application/json'}}),no=(error,status=400)=>say({ok:false,error},status),token='mgl_'+'a'.repeat(43);
  R.calls.push(p);if(R.down===p){R.down='';throw new DOMException('slow','TimeoutError');}
  if(p==='/api/auth/code'){R.code='402816';return say({ok:true});}
  if(p==='/api/auth/verify'){if(!R.code||body.code!==R.code)return no('WRONG_CODE');R.code='';R.account=R.account||{createdAt:Date.now()/1000|0,password:''};return say({ok:true,token,accountId:'a',email:body.email});}
  if(p==='/api/auth/password')return R.account&&R.account.password===body.password?say({ok:true,token,accountId:'a'}):no('WRONG_PASSWORD',401);
  if(p==='/api/me')return say({ok:true,email:'you@example.com',username:null,hasPassword:!!R.account.password,createdAt:R.account.createdAt,devices:[]});
  if(p==='/api/me/password'){if(body.code!==R.code)return no('CODE_REQUIRED');R.account.password=body.password;return say({ok:true});}
  return say({ok:true,items:[],records:[],cursor:0,kinds:{}});};`;

test('网页端：登录 / 注册两个页签',{skip:!hasEdge&&'Edge not installed',timeout:180000},async t=>{
 const {startEdge}=require('./library-views-perf.cjs');
 const server=http.createServer((q,r)=>{let p=decodeURIComponent(new URL(q.url,'http://x').pathname);if(p.endsWith('/'))p+='index.html';const file=path.resolve(PUB,'.'+p);if(p==='/me/sw.js'||!file.startsWith(PUB+path.sep)||!fs.existsSync(file)){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':MIME[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(r);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-web-account-'));let browser;
 t.after(async()=>{await browser?.stop();server.close();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 browser=await startEdge(path.join(root,'edge'));await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:STUB});
 const url=`http://127.0.0.1:${server.address().port}/me/`,ev=js=>browser.evaluate(js);
 const until=async(js,what)=>{for(let i=0;i<200;i++){if(await ev(js).catch(()=>false))return;await new Promise(r=>setTimeout(r,50));}throw Error('等不到：'+what+' '+await ev("document.querySelector('#app').innerText").catch(()=>''));};
 await browser.send('Page.navigate',{url});await until("document.querySelector('[data-login-tab]')",'登录页');
 const start=async account=>{await ev(`(async()=>{sessionStorage.setItem('R',JSON.stringify({account:${JSON.stringify(account||null)},calls:[]}));localStorage.removeItem('megulit-me-known');for(const d of await indexedDB.databases())await new Promise(r=>{const q=indexedDB.deleteDatabase(d.name);q.onsuccess=q.onerror=q.onblocked=r;});document.body.dataset.old='1';location.replace('/me/');return 1;})()`).catch(()=>{});
  await until("!document.body.dataset.old&&document.querySelector('[data-login-tab]')",'登录页');};
 const fill=(id,v)=>ev(`(()=>{const i=document.querySelector(${JSON.stringify(id)});i.value=${JSON.stringify(v)};i.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`),go=()=>ev("document.querySelector('.login [type=submit]').click(),1"),view=v=>until(`document.querySelector('.login')?.dataset.view==='${v}'`,v),tab=k=>ev(`document.querySelector('[data-login-tab=${k}]').click(),1`);
 const link=label=>ev(`[...document.querySelectorAll('.login .linkish')].find(b=>b.textContent===${JSON.stringify(label)}).click(),1`);
 const old={createdAt:1700000000,password:'example-pass'};

 await start();await view('signup');await fill('#login-email','you@example.com');await go();await view('code');await fill('.login-code','402816');
 await until("document.querySelector('.pwform')",'注册完到账号页设密码');assert.match(await ev("document.querySelector('.panel.account').innerText"),/注册好了/);
 assert.equal(await ev("__R.calls.filter(p=>p==='/api/auth/verify').length"),1);

 await start();await fill('#login-email','you@example.com');await go();await view('code');await ev("__R.down='/api/me',1");await fill('.login-code','402816');
 await until("document.querySelector('.mtabs')",'验证码对了以后断网，照样已经登录');

 await start(old);await tab('login');await fill('#login-id','you@example.com');await fill('#login-password','not-this-one');await go();await until("/账号或密码不对/.test(document.querySelector('.login .msg').textContent)",'密码不对');
 await link('去注册');await view('signup');assert.equal(await ev("document.querySelector('#login-email').value"),'you@example.com');
 await go();await view('code');await fill('.login-code','402816');await until("document.querySelector('.me-head .mtabs')",'老邮箱点注册也直接登录');assert.equal(await ev("location.hash"),'#/stats');assert.equal(await ev('__R.account.password'),'example-pass');

 await start(old);await tab('login');await link('忘记密码？');await view('forgot');await fill('#login-email','you@example.com');await go();await view('code');await fill('.login-code','402816');await until("document.querySelector('.pwform')",'忘记密码：登录后去设新密码');

 await start(old);await tab('login');await fill('#login-id','you@example.com');await fill('#login-password','example-pass');await go();await until("document.querySelector('.me-head .mtabs')",'密码登录');assert.equal(await ev("location.hash"),'#/stats');
});
