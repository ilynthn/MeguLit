// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 社区「今日」（日报并进社区）：类型、库里作品排前、只在本机比对、今天更新的动画、断网用上次的、旧入口、前进后退、三语。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{pathToFileURL}=require('node:url'),{DatabaseSync}=require('node:sqlite');
const load=f=>import(pathToFileURL(path.join(__dirname,'..',f)).href),daily=require('../services/daily.cjs'),front=require('../services/community-front.cjs');
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const temp=t=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-front-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:150}));return root;};
function library(){
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE games(id TEXT,title TEXT,original TEXT,removed_at TEXT,hidden_at TEXT);CREATE TABLE novels(id TEXT,title TEXT,original TEXT,status TEXT,source TEXT,last_opened_at TEXT,added_at TEXT);
  CREATE TABLE video_works(id TEXT,title TEXT,original TEXT,removed_at TEXT,listed INTEGER);CREATE TABLE library_item_statuses(item_id TEXT,status TEXT);CREATE TABLE dictionary_entries(spelling TEXT,reading TEXT,definition TEXT,frequency INTEGER);
  INSERT INTO games VALUES('g1','魔法使いの夜','{}',NULL,NULL),('g2','こころ','{}',NULL,NULL),('g3','星の歌物語','{}',NULL,NULL);
  INSERT INTO novels VALUES('b1','姫騎士様のヒモ 第3巻','{}','active','local',NULL,'2026');INSERT INTO video_works VALUES('v1','Spirit Circle','スピリットサークル',NULL,1);
  INSERT INTO library_item_statuses VALUES('game:g3','finished');`);
 return db;
}
test('新闻按类型分：小说改编漫画两边都算，日剧、美剧、电影各归各的，来源自己分好的直接用',()=>{
 const of=(cat,title,more={})=>daily.newsTypes({cat,title,...more});
 assert.deepEqual(of('ln','『作品』のコミカライズ連載が開始'),['novel','manga']);
 assert.deepEqual(of('gal','新作ADVが発売'),['game']);
 assert.deepEqual(of('acg','ドラマ「作品」主演が決定'),['jdrama']);assert.deepEqual(of('acg','海外ドラマ「作品」シーズン2'),['usdrama']);assert.deepEqual(of('acg','実写映画「作品」公開'),['film']);
 assert.deepEqual(of('acg','「作品」実写化決定'),['jdrama','film'],'看不出是哪种的，日剧和电影里都列');
 assert.deepEqual(of('acg','声優インタビュー'),['anime']);
 assert.ok(!of('acg','アニメ映画「作品」公開').includes('film'),'动画电影算动画');
 assert.ok(!of('gal','実写群像劇ADV「作品」').some(t=>['jdrama','film'].includes(t)),'实写的游戏还是游戏');
 assert.ok(!of('ln','『作品』ボイスドラマが公開').includes('jdrama'));
 assert.deepEqual(of('acg','Title',{types:['live']}),['jdrama','film'],'中转和旧缓存给的 live 照样认');
});
test('库里的作品：引号里就是作品名，或名字够长；看完的和两三个字的普通词不算',()=>{
 const index=front.libraryIndex(library());
 assert.deepEqual(index.news('「魔法使いの夜」の続報'),{kind:'game',id:'g1',name:'魔法使いの夜'});
 assert.equal(index.news('アニメ『姫騎士様のヒモ』第1話').id,'b1','卷数不影响');
 assert.equal(index.news('心に残る、こころの話'),null);assert.equal(index.news('「こころ」展').id,'g2');
 assert.equal(index.news('「星の歌物語」発売'),null,'玩完的不再提');
 assert.equal(index.title('スピリットサークル').kind,'video');
});
test('比对只在本机：新闻、热词和新作的请求里没有库里的任何东西',async t=>{
 const root=temp(t),db=library(),sent=[];
 const fetcher=async(url,init={})=>{sent.push(String(url)+' '+String(init.body||'')+JSON.stringify(init.headers||{}));const u=String(url);
  if(u.includes('/api/news'))return {ok:true,json:async()=>({items:[{title:'「魔法使いの夜」の続報',link:'https://a.test/1',cat:'gal'}]})};
  if(u.includes('/api/hotwords'))return {ok:true,json:async()=>({words:[]})};return {ok:true,status:200,json:async()=>u.includes('calendar')?[]:{data:[]}};};
 const env={MEGULIT_RELAY_BASE:'https://relay.test'};
 const v=await daily.view(root,db,{env,fetch:fetcher});assert.equal(v.news.items[0].mine.id,'g1');
 for(const kind of ['anime','jdrama','usdrama','film','novel','manga'])await front.releases(root,db,{kind},{fetch:fetcher,env});
 assert.ok(sent.length>=5);const all=decodeURIComponent(sent.join('\n').replace(/%(?![0-9a-f]{2})/gi,'%25'));
 for(const name of ['魔法使いの夜','こころ','姫騎士','スピリット','Spirit'])assert.ok(!all.includes(name),name+' 不发出去');
});
test('今天更新的动画：只列今天的，库里有的排最前；断网用上次的，没有上次的就说明连不上',async t=>{
 const root=temp(t),db=library(),now=Date.UTC(2027,0,1,3),env={MEGULIT_RELAY_BASE:'https://relay.test'};
 const item=(id,name,doing)=>({id,name,name_cn:'',images:{common:'https://lain.bgm.tv/pic/cover/c/'+id+'.jpg'},collection:{doing}});
 const calendar=[{weekday:{id:5},items:[item(1,'人気作',900),item(2,'スピリットサークル',3)]},{weekday:{id:6},items:[item(3,'明日の作品',5)]}];
 const up=async()=>({ok:true,status:200,json:async()=>calendar}),down=async()=>{throw Error('offline');};
 assert.deepEqual(await front.releases(temp(t),db,{kind:'anime'},{fetch:down,env,now}),{kind:'anime',items:[],state:'error'});
 const v=await front.releases(root,db,{kind:'anime'},{fetch:up,env,now});
 assert.deepEqual(v.items.map(x=>x.title),['スピリットサークル','人気作']);assert.equal(v.items[0].mine.id,'v1');
 const later=await front.releases(root,db,{kind:'anime',force:true},{fetch:down,env,now:now+864e5});
 assert.equal(later.state,'stale');assert.deepEqual(later.items.map(x=>x.title),['明日の作品'],'过了一天，按新的一天取同一份表');
 await assert.rejects(front.releases(root,db,{kind:'x'},{fetch:up,env,now}),/INVALID_KIND/);
});
test('新闻存一份在本机：断网照样有得看；先取本机那份时完全不联网',async t=>{
 const root=temp(t),env={MEGULIT_RELAY_BASE:'https://relay.test'};let calls=0;
 const up=async url=>{calls++;return {ok:true,json:async()=>url.includes('/api/news')?{items:[{title:'新作ゲーム',link:'https://a.test/1'}]}:{words:[{term:'文化祭',gloss:'学校活动'}]}};};
 assert.equal((await daily.view(root,null,{env,fetch:up,cached:true})).state,'error','从没取到过');assert.equal(calls,0);
 await daily.view(root,null,{env,fetch:up});
 const off=await daily.view(root,null,{env,fetch:async()=>{throw Error('offline');}});
 assert.equal(off.state,'ok');assert.equal(off.stale,true);assert.equal(off.news.items[0].title,'新作ゲーム');assert.equal(off.words.words[0].term,'文化祭');
 const before=calls,cached=await daily.view(root,null,{env,fetch:up,cached:true});
 assert.equal(calls,before);assert.equal(cached.cached,true);assert.equal(cached.stale,undefined);assert.equal(cached.news.items.length,1);
});
test('配图不塞进新闻的回答里：给地址，滚到哪张取哪张，取过的存在本机',async t=>{
 const root=temp(t),env={MEGULIT_RELAY_BASE:'https://relay.test'},ref='/api/news/img/'+'a'.repeat(32);let images=0;
 const fetcher=async url=>{if(url.includes('/img/')){images++;return {ok:true,status:200,headers:new Headers({'content-type':'image/png'}),arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer};}
  return {ok:true,json:async()=>url.includes('/api/news')?{items:[{title:'a',link:'https://a.test/1',image:ref}]}:{words:[]}};};
 const v=await daily.view(root,null,{env,fetch:fetcher,lazy:true});assert.equal(v.news.items[0].image,ref);assert.equal(images,0);
 for(let i=0;i<2;i++)assert.equal(await daily.image(root,ref,{env,fetch:fetcher}),'data:image/png;base64,AQID');assert.equal(images,1);
 await assert.rejects(daily.image(root,'/api/news/img/../../x',{env,fetch:fetcher}),/INVALID_IMAGE/);
 const {topHTML}=await load('web/community-front.js');assert.match(topHTML(v.news.items,{locale:'zh',esc}),/<img data-dl-thumb="\/api\/news\/img\/a+"/);
});
test('排法：库里作品的消息最前；「全部」各栏目轮流出；头条要有图且不是敏感图；首页点过来的那条当头条',async()=>{
 const {arrange}=await load('web/community-front.js'),n=(id,cat,date,more={})=>({title:id,link:id,cat,date,source:'S',image:'data:,',...more});
 const acg=[1,2,3,4,5].map(i=>n('a'+i,'acg','2027-01-0'+(9-i))),gal=[n('g1','gal','2026-12-30'),n('g2','gal','2026-12-29')],ln=[n('l1','ln','2026-12-28')];
 assert.deepEqual(arrange([...acg,...gal,...ln]).slice(0,5).map(x=>x.title),['g1','a1','l1','g2','a2'],'一天几十条的站不占满整页');
 assert.equal(arrange([...acg,n('mine','ln','2026-12-01',{mine:{kind:'book',id:'b',name:'x'}})])[0].title,'mine');
 const first=arrange([n('s','gal','2027-01-03',{sensitive:true}),n('p','gal','2027-01-02',{image:''}),n('ok','gal','2027-01-01')],'game');assert.equal(first[0].title,'ok');
 assert.equal(arrange([...acg,...gal],'all',{focus:'a5'})[0].title,'a5');
 const mixed=[n('en','acg','2027-01-05',{lang:'en'}),n('ja','acg','2027-01-01')];
 assert.deepEqual(arrange(mixed,'anime',{locale:'zh'}).map(x=>x.title),['ja','en']);assert.deepEqual(arrange(mixed,'anime',{locale:'en'}).map(x=>x.title),['en','ja']);
});
test('以前记住的日报分类照样认，新的选择存在同一个键里',async()=>{
 const {savedType}=await load('web/community-front.js'),at=v=>savedType({getItem:k=>k==='megulit-daily-cat'?v:null});
 assert.deepEqual(['gal','acg','ln',null,'live','???'].map(at),['game','anime','novel','all','jdrama','all']);
});
test('三种界面语言的字都有，画面上不写死「日文」',async()=>{
 const {frontWords,frontSubRow,releasesHTML}=await load('web/community-front.js'),{leaderboardHTML}=await load('web/leaderboard-view.js'),keys=o=>Object.keys(o).sort();
 for(const l of ['ja','en']){assert.deepEqual(keys(frontWords(l)),keys(frontWords('zh')));assert.deepEqual(keys(frontWords(l).recent),keys(frontWords('zh').recent));}
 assert.doesNotMatch(JSON.stringify(frontWords('zh')),/日文|日语/);
 for(const [l,today,live] of [['zh','今日',['漫画','番剧','日剧','美剧','电影']],['ja','今日',['マンガ','TVアニメ','日本ドラマ','米国ドラマ','映画']],['en','Today',['Manga','TV anime','Japanese drama','US series','Films']]]){
  const html=leaderboardHTML(null,l,esc);assert.match(html,new RegExp('data-lb-tab="front" aria-pressed="true"[^>]*>'+today+'<'));
  for(const name of live)assert.ok(frontSubRow(l,esc).includes('>'+name+'<')&&leaderboardHTML({tab:'works',state:'ok',items:[]},l,esc),name);
 }
 const row=releasesHTML({kind:'anime',items:[{title:'原題',zh:'中文名',cover:'c',url:'https://bgm.tv/subject/1',mine:{kind:'video',id:'v',name:'原題'}},{title:'別作',zh:'',cover:'c',url:'https://bgm.tv/subject/2'}]},{locale:'zh',esc});
 assert.match(row,/data-cf-own="0"[^>]*title="中文名"/);assert.match(row,/在库中/);assert.match(row,/data-cf-site="https:\/\/bgm\.tv\/subject\/2"/);
});
test('中转的新来源默认一个都不取；开了以后放在单独的 extra 里，旧版应用的栏目不受影响',async()=>{
 const d=await load('relay/src/daily.js'),rows=new Map();
 const DB={prepare:sql=>({bind:(...a)=>({run:async()=>{rows.set(a[0]+a[1],{payload:a[2],updated_at:a[3]});},first:async()=>[...rows].filter(([k])=>k.startsWith(a[0])).sort().at(-1)?.[1]||null})})};
 const item=(title,link,cat='')=>`<item><title>${title}</title><link>${link}</link><pubDate>Fri, 01 Jan 2027 00:00:00 GMT</pubDate>${cat?`<category>${cat}</category>`:''}</item>`,asked=[];
 const fetcher=async url=>{asked.push(url);const u=String(url);return {ok:true,text:async()=>u.includes('animenewsnetwork')?item('Live-Action Film Opens','https://www.animenewsnetwork.com/news/1','Live-Action'):u.includes('/eiga/')?item('ドラマ主演決定','https://natalie.mu/eiga/news/1')+item('アニメ「作品」公開','https://natalie.mu/eiga/news/2'):u.includes('moepedia')?item('新作','https://moepedia.net/1'):''};};
 const now=new Date('2027-01-01T01:00:00Z'),off={DB},on={DB,NEWS_EXTRA_SOURCES:'ann, eiga-natalie'};
 await d.refreshNews(off,now,fetcher);assert.ok(!asked.some(u=>/animenewsnetwork|eiga|gematsu|cinematoday/.test(u)));
 await d.refreshNews(on,now,fetcher);const v=await d.newsGet(on,{json:x=>x},now);
 assert.deepEqual(v.items.map(n=>n.sourceId),['moepedia']);assert.ok(!v.sources.some(s=>s.id==='ann'));
 assert.deepEqual(Object.fromEntries(v.extra.map(n=>[n.title,[n.types,n.lang]])),{'Live-Action Film Opens':[['live'],'en'],'ドラマ主演決定':[['live'],undefined],'アニメ「作品」公開':[['anime'],undefined]});
 assert.deepEqual((await d.newsGet(off,{json:x=>x},now)).extra,[],'关掉以后不再给出');
 assert.match(fs.readFileSync(path.join(__dirname,'..','relay','wrangler.toml'),'utf8'),/^NEWS_EXTRA_SOURCES = ""/m);
});
test('竖封面的头条：文字下面再放两条标题，下面的列表不重复；没有封面的作品用写着作品名的底板，不是一个字',async()=>{
 const {topHTML,listHTML,readingHTML,typesWith}=await load('web/community-front.js'),n=i=>({title:'记事'+i,link:'https://a.test/'+i,source:'S',image:'',types:['game']});
 const list=[{...n(0),cover:'data:image/png;base64,AA=='},...[1,2,3,4,5,6,7].map(n)],at={locale:'zh',esc},links=h=>[...h.matchAll(/data-dl-open="https:\/\/a\.test\/(\d)"/g)].map(m=>m[1]).join('');
 assert.match(topHTML(list,at),/cf-lead has-cover[\s\S]*cf-under[\s\S]*cf-next/);assert.equal(links(topHTML(list,at)),'045123');assert.equal(links(listHTML(list,12,at)),'67');
 const wide=[{...n(0),image:'data:image/png;base64,AA=='},...list.slice(1)];assert.doesNotMatch(topHTML(wide,at),/cf-under/);assert.equal(links(listHTML(wide,12,at)),'4567');
 const shelf=readingHTML([{title:'長い作品名',readers:2},{title:'成人作品',readers:3,adult:true}],at);
 assert.match(shelf,/<span class="cf-plate"[^>]*>長い作品名<\/span>/);assert.doesNotMatch(shelf,/成人作品/);
 assert.deepEqual(typesWith([n(1)],t=>t==='film'),['all','game','film']);assert.equal(typesWith([]).length,8,'还没取到新闻时先都列着');
});
test('大家在读补封面：先用已适配目录认作品号，只把榜上的作品名拿去问；只有成人版的没开成人向就不列，认过的不再问',async t=>{
 const root=temp(t),{fill}=require('../services/reading-works.cjs'),env={MEGULIT_RELAY_BASE:'https://relay.test'},bodies=[];
 fs.mkdirSync(path.join(root,'data','config'),{recursive:true});fs.writeFileSync(path.join(root,'data','config','seed-catalog.json'),JSON.stringify({vn:{v1:{at:1,title:'Sakuhin A',alttitle:'作品A'},v2:{at:1,title:'Sakuhin B',alttitle:'作品B'}}}));
 const pic={url:'https://t.vndb.org/cv/1/1.jpg',sexual:0,violence:0},vn={v1:{id:'v1',title:'Sakuhin A',image:pic,titles:[{lang:'zh-Hans',title:'甲'}]},v2:{id:'v2',title:'Sakuhin B',image:pic,titles:[]},v3:{id:'v3',title:'Sakuhin C',alttitle:'作品C',image:{...pic,sexual:1.5},titles:[]}};
 const fetcher=async(url,init={})=>{if(!String(url).includes('api.vndb.org'))return {ok:true,status:200,headers:new Headers({'content-type':'image/jpeg'}),arrayBuffer:async()=>new Uint8Array([1,2]).buffer};
  const q=String(init.body);bodies.push(q);const results=q.includes('"search"')?(q.includes('作品C')?[vn.v3]:[]):Object.values(vn).filter(x=>q.includes('"'+x.id+'"')&&!(q.includes('minage')&&x.id==='v2'));return {ok:true,status:200,json:async()=>({results})};};
 const games=['作品A','作品B','作品C','作品D'].map(title=>({title,cover:''})),out=await fill(root,games,{fetch:fetcher,env});
 assert.deepEqual(out.map(g=>[g.vndb,g.zh,!!g.adult,/^data:image/.test(g.cover)]),[['v1','甲',false,true],['v2','',true,false],['v3','',false,false],[undefined,undefined,false,false]]);
 assert.equal(bodies.filter(b=>b.includes('"search"')).length,2,'目录里有的不按名字搜');
 const n=bodies.length;await fill(root,games,{fetch:fetcher,env});assert.equal(bodies.length,n);
 assert.equal((await fill(root,[{title:'作品E',cover:''}],{fetch:async()=>{throw Error('offline');},env}))[0].title,'作品E','连不上照样列出来');
});
test('社区打开就是「今日」：旧的日报入口、换页签后前进后退、点热词和帖子，都到对的地方',{timeout:120000,skip:![process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p))&&'Edge not installed'},async t=>{
 const {startEdge}=require('./library-views-perf.cjs'),{openAppPage}=require('./helpers/edge-page-ready.cjs'),http=require('node:http'),WEB=path.join(__dirname,'..','web'),root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-front-'));
 const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json'};
 const server=http.createServer((q,r)=>{const p=decodeURIComponent(new URL(q.url,'http://x').pathname),file=path.resolve(WEB,p==='/'?'index.html':p.slice(1));if(!file.startsWith(WEB+path.sep)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':MIME[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(r);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const STUB={home:{games:[],stats:{readingSeconds:0,words:0,lookups:0},preferences:{language:'zh',accent:'#ad1539'}},
  daily_view:{state:'ok',news:{items:[{title:'新作ゲーム',link:'https://a.test/1',source:'S',cat:'gal',types:['game'],summary:'',image:'',date:''},{title:'新刊小説',link:'https://a.test/2',source:'S',cat:'ln',types:['novel'],summary:'',image:'',date:''}]},words:{words:[{term:'文化祭',reading:'ぶんかさい',gloss:'学校活动'}],source:'T'}},
  front_releases:null,forum_list:{state:'ok',posts:[{id:'p1',title:'一个帖子',excerpt:'',tag:'other',author:{name:'甲'},created:1,active:1,replies:0}],avatars:{}},forum_status:{configured:true,signedIn:false},
  forum_get:{state:'ok',signedIn:false,post:{id:'p1',title:'一个帖子',body:'内容',tag:'other',author:{name:'甲'},created:1,replies:0},replies:[],avatars:{},pictures:{}},leaderboard_view:{configured:true,tab:'board',local:{stats:{},totals:{}},board:{state:'ok',entries:[{name:'乙',value:60,rank:1,pid:'x'}]},avatars:{}},charts_view:{state:'ok',items:[]},update_required_status:null};
 let browser;t.after(async()=>{await browser?.stop();server.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});/* 先关浏览器再删资料夹 */browser=await startEdge(path.join(root,'edge'));
 await browser.send('Emulation.setDeviceMetricsOverride',{width:1600,height:900,deviceScaleFactor:1,mobile:false});
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:`const STUB=${JSON.stringify(STUB)};window.__calls=[];window.__MEGULIT_TEST_TRANSPORT__=async(c,a)=>{if(c!=='service')return {};const q=a?.request||{};window.__calls.push(q);if(q.action==='front_releases')return q.kind==='anime'||q.kind==='film'?{kind:q.kind,state:'ok',items:[{kind:q.kind,title:'作品',zh:'作品',cover:'',url:'https://bgm.tv/subject/1'}]}:{kind:q.kind,state:'empty',items:[]};return q.action in STUB?structuredClone(STUB[q.action]):{};};`});
 await openAppPage(browser,'home','http://127.0.0.1:'+server.address().port+'/');const ev=x=>browser.evaluate(x);
 const until=async(x,label)=>{for(let i=0;i<300;i++){if(await ev(x).catch(()=>false))return;await new Promise(r=>setTimeout(r,50));}throw Error('timed out: '+label+' '+await ev("JSON.stringify({route:document.querySelector('#main')?.dataset.route,parts:[...document.querySelectorAll('[data-cf]')].map(e=>e.dataset.cf+':'+e.innerText.slice(0,60)),title:document.querySelector('h1')?.textContent})").catch(String));};
 const at=tab=>`document.querySelector('#main').dataset.route==='leaderboard'&&document.querySelector('button[data-lb-tab="${tab}"]')?.getAttribute('aria-pressed')==='true'`;
 await ev("document.querySelectorAll('dialog').forEach(d=>{try{d.close()}catch{}d.remove()}),1");
 assert.equal(await ev("!!document.querySelector('[data-route=daily]')"),false,'顶栏没有「日报」');
 await ev("window.__megulitTest.navigate('daily'),1");await until(at('front')+"&&document.querySelectorAll('.cf-lead,.cf-item').length===2&&!!document.querySelector('.cf-words li')&&!!document.querySelector('.cf-posts li')&&!!document.querySelector('.cf-readers li')&&!!document.querySelector('.cf-works li')",'旧入口打开今日，各块都有');
 await until("[...document.querySelectorAll('[data-cf-type]')].map(b=>b.dataset.cfType).join()==='all,game,novel,anime,film'",'只列有新闻或有最近作品的类型');
 await ev("document.querySelector('[data-cf-type=novel]').click()");await until("document.querySelector('.cf-lead h2')?.textContent==='新刊小説'&&document.querySelectorAll('.cf-lead,.cf-item').length===1",'点类型');
 assert.equal(await ev("localStorage.getItem('megulit-daily-cat')"),'novel');
 await ev("document.querySelector('[data-cf-tab=hot]').click()");await until(at('hot')+"&&!!document.querySelector('.cf-wordpage .dl-word')",'热词 › 今日');
 await ev("document.querySelector('[data-nav-step=\"-1\"]').click()");await until(at('front')+"&&!!document.querySelector('.cf-lead h2')",'后退回今日');
 await ev("document.querySelector('[data-nav-step=\"1\"]').click()");await until(at('hot')+"&&!!document.querySelector('.cf-wordpage')",'前进到热词');
 await ev("document.querySelector('[data-nav-step=\"-1\"]').click()");await until("!!document.querySelector('.cf-posts [data-cf-post]')",'再回今日');
 await ev("document.querySelector('[data-cf-post]').click()");await until(at('forum')+"&&document.querySelector('.forum-title')?.textContent==='一个帖子'",'点帖子打开那一帖');
 await ev("document.querySelector('[data-nav-step=\"-1\"]').click()");await until("!!document.querySelector('.cf-words [data-dl-lookup]')",'从帖子后退');
 await ev("document.querySelector('.cf-words [data-dl-lookup]').click()");await until("document.querySelector('#main').dataset.route==='learning'",'点热词进词典');
 await ev("document.querySelector('[data-nav-step=\"-1\"]').click()");await until(at('front')+"&&!!document.querySelector('.cf-lead h2')",'从词典后退回今日');
});
/* 2027-01-02 维护者：并列的小字不用逗号、点号、竖线串起来；社区各处不放难度 */
test('社区的并列小字：年份、话数、国家、在不在库里、作者、时间各是一项，三语都不用分隔号，也不显示难度',async()=>{
 const charts=await load('web/charts-view.js'),front=await load('web/community-front.js'),board=await load('web/leaderboard-view.js');
 const SEP=/[，、,·・|｜／]/;
 const item={rank:1,title:'作品',score:8,votes:5,year:2011,eps:24,regions:['JP','US'],mine:{kind:'video',id:'v1'},url:'https://bgm.tv/subject/1',level:'N3',difficulty:30};
 const games=[{title:'作品',readers:2,gameId:'g1',top:null,difficulty:30}];
 const post={id:'a',title:'标题',excerpt:'正文',replies:2,created:1795119859,active:1795119859,author:{name:'读者'}};
 for(const l of ['zh','ja','en']){
  const parts=[charts.chartsHTML({board:'film',source:'bangumi',state:'ok',items:[item]},l,esc),charts.basisHTML('bangumi','2027-01-02',l,esc),charts.basisHTML('bangumi-year','2027-01-02',l,esc),
   board.gamesHTML(games,board.leaderboardWords(l),l,esc,{}),front.sidePostsHTML([post],{locale:l,esc})];
  const counts=[5,3,3,2,3];
  parts.forEach((html,i)=>{const m=/<span class="mini-facts">((?:<span>[^<]*<\/span> ?)+)<\/span>/.exec(html);assert.ok(m,l+i);
   const items=[...m[1].matchAll(/<span>([^<]*)<\/span>/g)].map(x=>x[1]);assert.equal(items.length,counts[i],l+i+JSON.stringify(items));
   for(const x of items)assert.doesNotMatch(x,SEP,l+i);assert.doesNotMatch(html.replace(/<[^>]*>/g,' '),/难度|難易度|difficulty|\bN[1-5]\b/i);});
 }
});
