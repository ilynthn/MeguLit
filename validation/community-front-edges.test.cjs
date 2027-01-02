// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 社区「今日」的边角：今天一条新闻都没有时不说连不上；「大家在读」的作品号缓存过期的会去掉，文件不会一直变大。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const temp=t=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-front-edge-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:150}));return root;};

test('大家在读的作品号缓存：过期的写回时去掉，不会一周一周越存越多',async t=>{
 const root=temp(t),{fill}=require('../services/reading-works.cjs'),env={MEGULIT_RELAY_BASE:'https://relay.test'},DAY=864e5,now=Date.UTC(2027,0,2);
 fs.mkdirSync(path.join(root,'data','config'),{recursive:true});fs.writeFileSync(path.join(root,'data','config','seed-catalog.json'),JSON.stringify({vn:{v1:{at:1,title:'Sakuhin A',alttitle:'作品A'}}}));
 const file=path.join(root,'data','cache','reading-works.json'),old={};
 for(let i=0;i<300;i++)old['旧作品'+i]={at:now-40*DAY,id:'v'+(100+i),zh:'',cover:'',adult:false};
 for(let i=0;i<300;i++)old['没认到'+i]={at:now-5*DAY};
 old['还新的']={at:now-DAY,id:'v9',zh:'',cover:'',adult:false};
 fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(old));
 const fetcher=async(url,init={})=>{if(!String(url).includes('api.vndb.org'))throw Error('no images here');const q=String(init.body);return {ok:true,status:200,json:async()=>({results:q.includes('"v1"')?[{id:'v1',title:'Sakuhin A',image:null,titles:[]}]:[]})};};
 await fill(root,[{title:'作品A',cover:''}],{fetch:fetcher,env,now});
 const kept=Object.keys(JSON.parse(fs.readFileSync(file,'utf8')));
 assert.ok(kept.includes('作品a')&&kept.includes('还新的'),'新认到的和没过期的留着');
 assert.equal(kept.length,2,'过期的都去掉了，不是 '+kept.length+' 条');
});

test('清理联网内容也清掉大家在读的作品号缓存',t=>{
 const root=temp(t),f=path.join(root,'data','cache','reading-works.json');fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,'{}');
 require('../services/tools-cache.cjs').clear(root,{ids:['online'],confirmed:true});
 assert.equal(fs.existsSync(f),false);
});

test('今日：连上了、今天一条新闻都没有时，说没有新闻，不说连不上联网服务',{timeout:120000,skip:![process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p))&&'Edge not installed'},async t=>{
 const {startEdge}=require('./library-views-perf.cjs'),{openAppPage}=require('./helpers/edge-page-ready.cjs'),http=require('node:http'),WEB=path.join(__dirname,'..','web'),root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-front-edge-'));
 const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json'};
 const server=http.createServer((q,r)=>{const p=decodeURIComponent(new URL(q.url,'http://x').pathname),file=path.resolve(WEB,p==='/'?'index.html':p.slice(1));if(!file.startsWith(WEB+path.sep)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':MIME[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(r);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const STUB={home:{games:[],stats:{readingSeconds:0,words:0,lookups:0},preferences:{language:'zh',accent:'#ad1539'}},daily_view:{state:'empty',news:{items:[],sources:[],updatedAt:null},words:{words:[]}},
  forum_list:{state:'ok',posts:[],avatars:{}},forum_status:{configured:true,signedIn:false},leaderboard_view:{configured:true,tab:'board',local:{stats:{},totals:{}},board:{state:'ok',entries:[]},avatars:{}},charts_view:{state:'ok',items:[]},update_required_status:null};
 let browser;t.after(async()=>{await browser?.stop();server.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});browser=await startEdge(path.join(root,'edge'));
 await browser.send('Emulation.setDeviceMetricsOverride',{width:1600,height:900,deviceScaleFactor:1,mobile:false});
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:`const STUB=${JSON.stringify(STUB)};window.__MEGULIT_TEST_TRANSPORT__=async(c,a)=>{if(c!=='service')return {};const q=a?.request||{};if(q.action==='front_releases')return {kind:q.kind,state:'empty',items:[]};return q.action in STUB?structuredClone(STUB[q.action]):{};};`});
 await openAppPage(browser,'home','http://127.0.0.1:'+server.address().port+'/');const ev=x=>browser.evaluate(x);
 await ev("document.querySelectorAll('dialog').forEach(d=>{try{d.close()}catch{}d.remove()}),1");
 await ev("window.__megulitTest.navigate('daily'),1");
 let text='';for(let i=0;i<200&&!text;i++){text=await ev("document.querySelector('[data-cf=\"top\"] .cf-none')?.textContent||''").catch(()=>'');if(!text)await new Promise(r=>setTimeout(r,50));}
 assert.ok(text,'今日的新闻那一块画出来了');
 assert.doesNotMatch(text,/连不上/,'服务答了「今天没有」，页面却说连不上');
 assert.match(text,/没有新闻/);
});
