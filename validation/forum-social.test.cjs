process.env.MEGULIT_RELAY_BASE??='off';/* tests never reach the real relay */
// SPDX-License-Identifier: GPL-3.0-or-later
/* 交流 after migration 0050 (relay/src/forum.js, relay/src/forum-social.js): works, progress, spoilers, adult topics, quotes, edits, marks,
   follows, notices, hides, reports, search, the 60 s list cache, and what an app from before all this still sees. Every request
   goes through the worker's own handle(); only D1, R2, the AI and the Cache API are stand-ins. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{pathToFileURL}=require('node:url'),{DatabaseSync}=require('node:sqlite');
const relayDir=path.join(__dirname,'..','relay'),load=name=>import(pathToFileURL(path.join(relayDir,'src',name)).href);
const files=fs.readdirSync(path.join(relayDir,'migrations')).filter(f=>f.endsWith('.sql')).sort(),sqlOf=list=>list.map(f=>fs.readFileSync(path.join(relayDir,'migrations',f),'utf8')).join('');
function d1(schema=sqlOf(files)){
 const db=new DatabaseSync(':memory:');db.exec(schema);const seen=[];
 const stmt=(sql,args=[])=>({bind:(...a)=>{assert.ok(a.length<=100,'D1 takes at most 100 values: '+a.length);return stmt(sql,a);},first:async()=>{seen.push([sql,args]);return db.prepare(sql).get(...args)??null;},all:async()=>{seen.push([sql,args]);return {results:db.prepare(sql).all(...args)};},run:async()=>{seen.push([sql,args]);const r=db.prepare(sql).run(...args);return {success:true,meta:{changes:Number(r.changes)}};}});
 return {prepare:sql=>stmt(sql),batch:async list=>{db.exec('BEGIN');try{const out=[];for(const s of list)out.push(await s.run());db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}},raw:db,seen};
}
const NOW=new Date('2027-01-02T04:00:00Z'),T=Math.floor(NOW.getTime()/1000),DAY=86400;
const sha=v=>crypto.createHash('sha256').update(v).digest('hex'),hashOf=n=>sha('account:acc'+n);
const NEW={'x-megulit-forum':'2'};
/* `asked` collects every [prompt, text] the AI was given; `say` decides the answer */
async function setup(t,n=4){
 const {handle,scheduled}=await load('worker.js'),forum=await load('forum.js'),e={DB:d1(),HASH_SALT:'s',LINK_SECRET:'l',ADMIN_TOKEN:'admin-key-123'},ai={say:()=>'SAFE',asked:[]};
 e.AI={run:async(_model,o)=>{ai.asked.push([o.messages[0].content,o.messages[1].content]);return {response:ai.say(o.messages[1].content,o.messages[0].content)};}};
 const who={};
 for(let i=1;i<=n;i++){const token='mgl_'+String(i).repeat(43).slice(0,43);e.DB.raw.prepare('INSERT INTO accounts(id,email,created_at,last_login_at) VALUES(?,?,?,?)').run('acc'+i,i+'@example.com',T,T);
  e.DB.raw.prepare('INSERT INTO account_sessions(id,account_id,token_hash,created_at,last_used_at,rotated_at,expires_at) VALUES(?,?,?,?,?,?,?)').run('s'+i,'acc'+i,sha(token),T,T,T,T+DAY*100);
  e.DB.raw.prepare('INSERT INTO leaderboard_users(id_hash,name,share_games,element,level,created_at,updated_at) VALUES(?,?,0,?,0,?,?)').run(hashOf(i),'Reader'+i,'',T,T);who[i]={authorization:'Bearer '+token};}
 let ip=0,now=NOW;
 const call=async(as,method,url,data,headers=NEW)=>{const r=await handle(new Request('https://relay.test'+url,{method,headers:{'cf-connecting-ip':'10.3.'+(ip>>8&255)+'.'+(ip++&255),...(data===undefined?{}:{'content-type':'application/json'}),...headers,...(as?who[as]:{})},body:data===undefined?undefined:JSON.stringify(data)}),e,now);return {status:r.status,data:await r.json()};};
 const post=async(as,extra={},headers)=>{const r=await call(as,'POST','/api/forum',{title:'这句怎么理解',body:'想问问大家',tag:'question',...extra},headers);assert.equal(r.status,201,JSON.stringify(r.data));return r.data.id;};
 const reply=async(as,id,extra={})=>{const r=await call(as,'POST',`/api/forum/${id}/replies`,{body:'我也想知道',...extra});assert.equal(r.status,201,JSON.stringify(r.data));return r.data.id;};
 return {e,ai,who,call,post,reply,handle,scheduled,forum,sql:(q,...a)=>e.DB.raw.prepare(q).all(...a),at:seconds=>{now=new Date((T+seconds)*1000);}};
}
const ids=r=>r.data.posts.map(p=>p.id);

test('a post carries its work, progress, spoiler mark and quotes; lists filter by work and follow works and people',async t=>{
 const k=await setup(t);
 const a=await k.post(1,{game:'ATRI -My Dear Moments-',work:{type:'game',id:'v27448'},progress:{unit:'percent',value:40},quotes:['「私、高性能ですから！」'],spoiler:true});
 k.at(10);const b=await k.post(2,{work:{type:'novel',id:'b876'},progress:{unit:'done'}});k.at(20);const c=await k.post(3);
 const one=(await k.call(0,'GET','/api/forum/'+a)).data.post;
 assert.deepEqual([one.work,one.progress,one.spoiler,one.rating,one.quotes,one.edited,one.likes,one.learned,one.marks],[{type:'game',id:'v27448'},{unit:'percent',value:40},true,'all',['「私、高性能ですから！」'],0,0,0,{like:false,learned:false,save:false}]);
 assert.deepEqual((await k.call(0,'GET','/api/forum/'+b)).data.post.progress,{unit:'done'});
 assert.deepEqual(ids(await k.call(0,'GET','/api/forum?work=v27448')),[a]);assert.equal((await k.call(0,'GET','/api/forum?work=nope')).status,400);
 assert.equal((await k.call(0,'GET','/api/forum?follow=1')).status,401);assert.deepEqual(ids(await k.call(4,'GET','/api/forum?follow=1')),[]);
 assert.equal((await k.call(0,'PUT','/api/works/b876/follow')).status,401);assert.equal((await k.call(4,'PUT','/api/works/876/follow')).status,404);
 for(let i=0;i<2;i++)assert.deepEqual((await k.call(4,'PUT','/api/works/b876/follow')).data,{ok:true,following:true});
 assert.equal(k.sql('SELECT COUNT(*) n FROM work_follows')[0].n,1);assert.equal((await k.call(4,'GET','/api/forum?work=b876')).data.following,true);
 k.e.DB.raw.prepare('INSERT INTO follows(follower,followee,created_at) VALUES(?,?,?)').run(hashOf(4),hashOf(3),T);
 assert.deepEqual(ids(await k.call(4,'GET','/api/forum?follow=1')),[b],'someone without a public profile cannot be followed through the list');
 const shown=(open,hidden)=>k.e.DB.raw.prepare('INSERT OR REPLACE INTO profiles(id_hash,pid,public,hidden,updated_at) VALUES(?,?,?,?,?)').run(hashOf(3),'3'.repeat(16),open,hidden,T);
 for(const [open,hidden]of [[0,0],[1,1]]){shown(open,hidden);assert.deepEqual(ids(await k.call(4,'GET','/api/forum?follow=1')),[b],'closed or hidden again');}shown(1,0);
 assert.deepEqual(ids(await k.call(4,'GET','/api/forum?follow=1')),[c,b]);
 await k.call(4,'DELETE','/api/works/b876/follow');assert.deepEqual(ids(await k.call(4,'GET','/api/forum?follow=1')),[c]);
 for(const [bad,error]of [[{work:{type:'x',id:'v1'}},'INVALID_WORK'],[{work:{type:'game',id:'27448'}},'INVALID_WORK'],[{progress:{unit:'percent',value:101}},'INVALID_PROGRESS'],[{spoiler:1},'INVALID_SPOILER'],[{rating:'r18'},'INVALID_RATING']])assert.equal((await k.call(4,'POST','/api/forum',{title:'标题',body:'正文',tag:'other',...bad})).data.error,error);
});

test('newest, hottest and search; the words searched for are stored nowhere',async t=>{
 const k=await setup(t);
 k.at(-40*DAY);const old=await k.post(1,{title:'很早的帖子'});k.at(0);const a=await k.post(1,{title:'カロリーの話',body:'Hello 100%_x'}),b=(k.at(10),await k.post(2,{title:'第二帖'}));
 k.at(20);await k.reply(3,old);await k.reply(3,a);await k.reply(3,a);await k.call(3,'PUT',`/api/forum/${b}/marks/learned`);await k.call(4,'PUT',`/api/forum/${b}/marks/learned`);
 assert.equal(ids(await k.call(0,'GET','/api/forum'))[2],b,'without sort: last answered first, as before');
 assert.deepEqual(ids(await k.call(0,'GET','/api/forum?sort=new')),[b,a,old]);
 assert.deepEqual(ids(await k.call(0,'GET','/api/forum?sort=hot')),[b,a],'two people learned something: ahead of two replies; the last 30 days only');
 assert.equal((await k.call(0,'GET','/api/forum?sort=best')).status,400);
 k.e.DB.seen.length=0;
 assert.deepEqual(ids(await k.call(0,'GET','/api/forum?q='+encodeURIComponent('カロリー'))),[a]);
 assert.deepEqual(ids(await k.call(0,'GET','/api/forum?q='+encodeURIComponent('HELLO 100%_'))),[a],'no wildcards');assert.deepEqual(ids(await k.call(0,'GET','/api/forum?q='+encodeURIComponent('100xx'))),[]);
 assert.equal((await k.call(0,'GET','/api/forum?q='+'あ'.repeat(41))).status,400);
 assert.ok(k.e.DB.seen.every(([sql,args])=>/^\s*SELECT/.test(sql)||!args.some(v=>/カロリー|100/.test(String(v)))),'a search word only ever goes into a SELECT');
 for(const {name}of k.sql("SELECT name FROM sqlite_master WHERE type='table'"))assert.ok(!JSON.stringify(k.sql(`SELECT * FROM "${name}"`)).includes('100xx'),name);
});

test('a spoiler is not found by its words, and a reply to one is not quoted in the bell',async t=>{
 const k=await setup(t),find=async(q,as=2)=>ids(await k.call(as,'GET','/api/forum?q='+encodeURIComponent(q)));
 const id=await k.post(1,{title:'管家的秘密',body:'凶手是管家',game:'かまいたちの夜',spoiler:true}),open=await k.post(1,{title:'管家是谁',body:'刚开始玩',game:'別の作品'});
 assert.deepEqual(await find('凶手'),[]);assert.deepEqual(await find('管家'),[open],'nor by its title, which is folded as well');assert.deepEqual(await find('かまいたち'),[id],'its work is shown, so it is found by that');
 await k.reply(2,id,{body:'没想到是管家'});await k.reply(2,open,{body:'我也在玩'});
 const rows=(await k.call(1,'GET','/api/notices')).data.notices,of=post=>rows.find(n=>n.post.id===post).reply;
 assert.deepEqual(of(id),{spoiler:true,excerpt:''});assert.deepEqual(of(open),{spoiler:false,excerpt:'我也在玩'});
});

test('what a request costs: a search reads 500 posts, no filter reads every post, the version question reads nothing',async t=>{
 const k=await setup(t);k.e.DB.raw.prepare("INSERT INTO forum_marks(account,post_id,target,kind,created_at) VALUES(?,'x','x','save',1)").run(hashOf(1));
 const add=k.e.DB.raw.prepare("INSERT INTO forum_posts(id,author,name,title,body,tag,created_at,active_at) VALUES(?,'h','n',?,'正文','other',?,?)");for(let i=0;i<520;i++)add.run(String(i).padStart(16,'0'),i<20?'很久没人回的':'新的',T-9999+i,T-9999+i);
 assert.deepEqual(ids(await k.call(1,'GET','/api/forum?q='+encodeURIComponent('很久没人回'))),[],'only the last answered 500 are searched');
 const list=async(url,as=1)=>{k.e.DB.seen.length=0;assert.equal((await k.call(as,'GET',url)).status,200,url);return k.e.DB.seen.findLast(([sql])=>/FROM \(?(?:SELECT .*)?forum_posts/.test(sql)&&/LIMIT \? OFFSET/.test(sql));};
 const plan=([sql,args])=>k.sql('EXPLAIN QUERY PLAN '+sql,...args).map(r=>r.detail).filter(d=>/forum_posts|forum_marks/.test(d)).join(' | ');
 for(const sort of ['','&sort=new','&sort=hot']){
  for(const [url,index]of [['?work=v17','forum_posts_work'],['?game=ATRI','forum_posts_game'],['?engine=Siglus','forum_posts_engine'],['?work=v17&game=ATRI','forum_posts_work (work_id=?) | SEARCH forum_posts USING INDEX forum_posts_game'],['?mine=1','forum_posts_author'],['?follow=1','forum_posts_author'],['?saved=1','forum_marks_saved']]){const got=plan(await list('/api/forum'+url+sort));assert.ok(got.includes(index)&&!/SCAN|forum_posts_(?:active|created)/.test(got),url+sort+': '+got);}
  for(const more of ['','&engine=Siglus','&tag=share','&work=v17&game=ATRI','&saved=1']){const row=await list('/api/forum?q=ATRI'+more+sort),got=plan(row);assert.match(got,/^SEARCH forum_posts USING INDEX forum_posts_active \(deleted=\?\)/,more+sort+': '+got);assert.match(row[0],/WHERE deleted=0 ORDER BY active_at DESC LIMIT 500\)/);assert.doesNotMatch(row[0],/SELECT \*/);}
 }
 const far=(await k.call(0,'GET','/api/forum?page=100000')).data;assert.equal(far.page,49);assert.equal(far.more,false);
 k.e.DB.seen.length=0;assert.deepEqual((await k.call(1,'GET','/api/forum?probe=1&tag=probe')).data,{ok:true,forum:2,posts:[]});assert.deepEqual(k.e.DB.seen.filter(([sql])=>!/rate_limits/.test(sql)),[]);
});

test('limits: searching signed out runs out sooner, and with the bindings a request writes no row for its limits',async t=>{
 const k=await setup(t),{RATE,NATIVE}=await load('worker.js'),ask=(headers)=>k.handle(new Request('https://relay.test/api/forum?q=a',{headers:{...NEW,'cf-connecting-ip':'10.9.9.9',...headers}}),k.e,NOW).then(r=>r.status);
 for(let i=0;i<5;i++)assert.equal(await ask({}),200);assert.equal(await ask({}),429);for(let i=0;i<20;i++)assert.equal(await ask(k.who[1]),200);assert.equal(await ask(k.who[1]),429);
 const toml=fs.readFileSync(path.join(relayDir,'wrangler.toml'),'utf8'),bound=new Map([...toml.matchAll(/name = "(RL_\w+)"\s+type = "ratelimit"\s+namespace_id = "(\d+)"\s+simple = \{ limit = (\d+), period = (\d+) \}/g)].map(m=>[m[1],m]));
 assert.equal(new Set([...bound.values()].map(m=>m[2])).size,bound.size,'a counter of its own each');
 for(const kind of ['user','ip-shared','forum-search','forum-search-guest']){const m=bound.get(NATIVE[kind]);assert.ok(m,kind);assert.deepEqual([Number(m[3]),Number(m[4])],RATE[kind],kind);}
 for(const name of new Set(Object.values(NATIVE)))k.e[name]={limit:async()=>({success:true})};k.e.DB.seen.length=0;
 assert.equal(await ask(k.who[2]),200);assert.deepEqual(k.e.DB.seen.filter(([sql])=>!/^\s*SELECT/.test(sql)),[]);
});

test('quotes: three lines and 120 characters, read apart from the text',async t=>{
 const k=await setup(t),send=extra=>k.call(1,'POST','/api/forum',{body:'这句的语气该怎么理解',tag:'question',...extra});
 assert.equal((await send({quotes:['一','二','三','四']})).data.error,'INVALID_QUOTES');assert.equal((await send({quotes:['あ'.repeat(61),'い'.repeat(60)]})).data.error,'QUOTE_LENGTH');
 k.ai.say=text=>text==='お前を殺す'?'SAFE':text.includes('殺す')?'ABUSE':'SAFE';
 const ok=await send({quotes:['お前を殺す']});assert.equal(ok.status,201);
 assert.deepEqual(k.ai.asked.slice(-2).map(([prompt,text])=>[/quoted/.test(prompt),text]),[[false,'这句的语气该怎么理解'],[true,'お前を殺す']]);
 assert.equal((await send({body:'我要殺す你'})).data.error,'MODERATION_ABUSE');
 k.ai.say=text=>text.startsWith('加群')?'SPAM':'SAFE';const ad=await send({quotes:['加群领福利']});assert.deepEqual([ad.status,ad.data.error],[422,'QUOTE_SPAM']);
 const n=k.ai.asked.length;await k.call(2,'POST',`/api/forum/${ok.data.id}/replies`,{body:'没有引用'});assert.equal(k.ai.asked.length,n+1,'no quotes, one question to the AI');
 delete k.e.AI;assert.equal((await k.call(3,'POST','/api/forum',{body:'什么意思',tag:'question',quotes:['死ね']})).data.error,'MODERATION_UNAVAILABLE','nobody has read the quote');
});

test('an app from before: no title becomes the start of the text, a spoiler is only named, an adult topic is not there',async t=>{
 const k=await setup(t),OLD={},long='第一行\n'+'字'.repeat(80);
 const plain=await k.post(1,{title:undefined,body:long}),spoiler=(k.at(1),await k.post(1,{title:'',body:'凶手是管家',spoiler:true,quotes:['犯人は執事']})),adult=(k.at(2),await k.post(1,{rating:'adult',body:'成人版多了什么剧情'}));
 const r1=(k.at(3),await k.reply(2,plain,{body:'结局他死了',spoiler:true})),r2=(k.at(4),await k.reply(2,plain,{rating:'adult',body:'成人向的那条线'}));k.at(5);await k.reply(2,plain,{replyTo:r1,body:'普通回复'});
 const HELD='有剧透，更新后可看';
 const list=(await k.call(1,'GET','/api/forum?adult=1',undefined,OLD)).data.posts;
 assert.deepEqual(list.map(p=>p.id),[plain,spoiler]);assert.equal([...list[0].title].length,60);assert.ok(list[0].title.startsWith('第一行 字字'));
 assert.ok(list[1].title.startsWith(HELD)&&list[1].excerpt.startsWith(HELD));assert.ok(list[1].title.length<=60);
 assert.deepEqual(Object.keys(list[0]).sort(),['active','author','created','engine','excerpt','game','id','pictures','replies','tag','title'],'the answer an old app knows, nothing added');
 const thread=(await k.call(1,'GET','/api/forum/'+plain,undefined,OLD)).data;
 assert.equal(thread.post.body,long);assert.ok(thread.replies[0].body.startsWith(HELD));assert.deepEqual(thread.replies[1],{id:r2,deleted:true,created:T+4});assert.equal(thread.replies[2].body,'普通回复');
 assert.equal((await k.call(1,'GET',`/api/forum/${adult}?adult=1`,undefined,OLD)).status,404);assert.ok((await k.call(1,'GET','/api/forum/'+spoiler,undefined,OLD)).data.post.body.startsWith(HELD));
 assert.ok(!/管家|執事|他死了|成人向的/.test(JSON.stringify([list,thread,(await k.call(1,'GET','/api/forum/'+spoiler,undefined,OLD)).data])));
 /* 已经发出去的客户端不带 x-megulit-forum：读、写、删都照旧能用 */
 const client=require('../services/forum.cjs'),root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-forum-old-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const options={env:{MEGULIT_RELAY_BASE:'https://relay.test'},account:{accountId:'acc3',token:()=>k.who[3].authorization.slice(7),save(){}},fetch:(url,init)=>{const headers=new Headers(init?.headers);headers.delete('x-megulit-forum');return k.handle(new Request(url,{...init,headers}),k.e,NOW);}};
 const made=await client.create(root,{title:'旧版发的',body:'旧版正文',tag:'share'},options);assert.ok((await client.list(root,{},options)).posts.some(p=>p.id===made.id&&p.author.mine));
 await client.reply(root,plain,'旧版回复',options);const read=await client.get(root,plain,options);assert.equal(read.post.replies,4);assert.equal(read.replies.filter(r=>r.deleted).length,1);
 await client.remove(root,made.id,'',options);assert.equal((await client.get(root,made.id,options)).error,'NOT_FOUND');
});

test('adult topics: posted by anyone, seen only with adult=1, explicit text and a silent AI still stop them',async t=>{
 const k=await setup(t);k.ai.say=(text,prompt)=>/露骨/.test(text)?'ADULT':/成人/.test(text)&&!/adult topic/.test(prompt)?'ADULT':'SAFE';
 assert.equal((await k.call(1,'POST','/api/forum',{body:'成人版的那条线讲了什么',tag:'other'})).data.error,'MODERATION_ADULT','not marked: the usual rules');
 const id=await k.post(1,{title:'',body:'成人版的那条线讲了什么',rating:'adult'});
 assert.deepEqual(ids(await k.call(2,'GET','/api/forum')),[]);assert.deepEqual(ids(await k.call(2,'GET','/api/forum?adult=1')),[id]);
 assert.equal((await k.call(2,'GET','/api/forum/'+id)).status,404);assert.equal((await k.call(2,'GET',`/api/forum/${id}?adult=1`)).data.post.rating,'adult');
 assert.equal((await k.call(1,'POST','/api/forum',{body:'露骨描写',tag:'other',rating:'adult'})).data.error,'MODERATION_ADULT');
 for(const bad of ['萝莉色情','child porn'])assert.equal((await k.call(1,'POST','/api/forum',{body:bad,tag:'other',rating:'adult'})).data.error,'TEXT_BLOCKED');
 await k.reply(2,id,{body:'我玩的是成人版'});const ai=k.e.AI;delete k.e.AI;
 assert.equal((await k.call(3,'POST','/api/forum',{body:'普通的一句话',tag:'other',rating:'adult'})).data.error,'MODERATION_UNAVAILABLE','marked adult and unread: it waits');k.e.AI=ai;
 assert.equal((await k.call(1,'GET','/api/notices')).data.notices.length,0);assert.equal((await k.call(1,'GET','/api/notices?count=1')).data.unread,0);assert.equal((await k.call(1,'GET','/api/notices?adult=1')).data.notices.length,1);
 /* unmarking it is read by the usual rules; the replies written under the mark stay covered */
 assert.equal((await k.call(1,'PATCH','/api/forum/'+id,{rating:'all'})).data.error,'MODERATION_ADULT');
 assert.equal((await k.call(1,'PATCH','/api/forum/'+id,{rating:'all',body:'换个话题'})).status,200);assert.equal((await k.call(3,'GET','/api/forum/'+id)).data.replies[0].adult,true);
});

test('editing: only the author, checked like a new post, a deleted text does not come back',async t=>{
 const k=await setup(t),id=await k.post(1,{work:{type:'game',id:'v17'},quotes:['一行']}),rid=await k.reply(2,id);
 assert.equal((await k.call(0,'PATCH','/api/forum/'+id,{body:'x'})).status,401);
 for(const [as,url]of [[2,'/api/forum/'+id],[1,`/api/forum/${id}/replies/${rid}`]])assert.deepEqual((await k.call(as,'PATCH',url,{body:'改成别的'})).data,{ok:false,error:'FORBIDDEN'});
 assert.equal((await k.call(1,'PATCH','/api/forum/'+id,{body:'x'},{'x-megulit-admin':'admin-key-123'})).status,200,'the admin key adds nothing for the author');assert.equal((await k.call(0,'PATCH','/api/forum/'+id,{body:'y'},{'x-megulit-admin':'admin-key-123'})).status,401,'and lets nobody rewrite someone else');
 assert.equal((await k.call(2,'PATCH',`/api/forum/${'0'.repeat(16)}/replies/${rid}`,{body:'x'})).status,404,'a reply belongs to its thread');
 k.at(60);const asked=k.ai.asked.length;assert.equal((await k.call(1,'PATCH','/api/forum/'+id,{spoiler:true,progress:{unit:'chapter',value:3}})).status,200);assert.equal(k.ai.asked.length,asked,'same words: the AI is not asked again');
 let post=(await k.call(1,'GET','/api/forum/'+id)).data.post;assert.deepEqual([post.body,post.title,post.spoiler,post.progress,post.work.id,post.quotes,post.edited,post.active],['x','这句怎么理解',true,{unit:'chapter',value:3},'v17',['一行'],T+60,T]);
 k.at(90);assert.equal((await k.call(1,'PATCH','/api/forum/'+id,{spoiler:true})).data.edited,T+60,'nothing changed, nothing written');
 assert.equal((await k.call(1,'PATCH','/api/forum/'+id,{body:'你这个傻逼'})).data.error,'TEXT_BLOCKED');k.ai.say=()=>'SPAM';assert.equal((await k.call(1,'PATCH','/api/forum/'+id,{body:'广告'})).data.error,'MODERATION_SPAM');
 assert.equal((await k.call(1,'PATCH','/api/forum/'+id,{quotes:['广告']})).data.error,'QUOTE_SPAM');k.ai.say=()=>'SAFE';
 assert.equal((await k.call(2,'PATCH',`/api/forum/${id}/replies/${rid}`,{body:'改过的回复',quotes:['二行']})).status,200);
 const reply=(await k.call(2,'GET','/api/forum/'+id)).data.replies[0];assert.deepEqual([reply.body,reply.quotes,reply.edited],['改过的回复',['二行'],T+90]);
 /* deleted while the AI reads the new text */
 k.ai.say=()=>{k.e.DB.raw.prepare("UPDATE forum_replies SET deleted=1,body='' WHERE id=?").run(rid);return 'SAFE';};
 assert.equal((await k.call(2,'PATCH',`/api/forum/${id}/replies/${rid}`,{body:'又回来了'})).status,404);assert.equal(k.sql('SELECT body FROM forum_replies WHERE id=?',rid)[0].body,'');
});

test('marks: pressed twice they count once, on posts and on replies, and show only to who made them',async t=>{
 const k=await setup(t),id=await k.post(1),rid=await k.reply(1,id),base='/api/forum/'+id;
 assert.equal((await k.call(0,'PUT',base+'/marks/like')).status,401);assert.equal((await k.call(2,'PUT',base+'/marks/star')).status,404);
 const both=await Promise.all([2,2,2].map(as=>k.call(as,'PUT',base+'/marks/like')));assert.deepEqual(both.map(r=>r.data.likes),[1,1,1]);
 assert.deepEqual((await k.call(3,'PUT',base+'/marks/like')).data,{ok:true,kind:'like',on:true,likes:2,learned:0});await k.call(2,'PUT',base+'/marks/save');
 for(const likes of [1,1])assert.equal((await k.call(3,'DELETE',base+'/marks/like')).data.likes,likes,'taken back twice counts once');
 for(let i=0;i<2;i++)assert.equal((await k.call(2,'PUT',`${base}/replies/${rid}/marks/learned`)).data.learned,1);
 const mine=(await k.call(2,'GET',base)).data,other=(await k.call(3,'GET',base)).data;
 assert.deepEqual([mine.post.likes,mine.post.marks,mine.replies[0].learned,mine.replies[0].marks],[1,{like:true,learned:false,save:true},1,{like:false,learned:true,save:false}]);assert.deepEqual(other.post.marks,{like:false,learned:false,save:false});
 assert.deepEqual((await k.call(2,'GET','/api/forum')).data.posts[0].marks,{like:true,learned:false,save:true});
 assert.deepEqual(ids(await k.call(2,'GET','/api/forum?saved=1')),[id]);assert.deepEqual(ids(await k.call(3,'GET','/api/forum?saved=1')),[]);
 await k.call(1,'DELETE',base);assert.equal((await k.call(3,'PUT',base+'/marks/like')).status,404);assert.equal((await k.call(3,'PUT',`${base}/replies/${rid}/marks/like`)).status,404);
});

test('notices: one per person for the closest reason, none to oneself or from someone hidden, gone after 60 days',async t=>{
 const k=await setup(t),id=await k.post(1,{title:''}),first=await k.reply(2,id);k.at(10);
 const r=await k.reply(3,id,{replyTo:first,mention:first,body:'你们看'});k.at(20);await k.reply(1,id,{replyTo:r,mention:id});
 const thread=(await k.call(0,'GET','/api/forum/'+id)).data.replies;assert.deepEqual([thread[1].floor,thread[1].replyTo,thread[1].mention],[2,{id:first,floor:1},{id:first,name:'Reader2'}]);
 const of=async n=>(await k.call(n,'GET','/api/notices')).data.notices.map(x=>[x.kind,x.author.name]);
 assert.deepEqual(await of(1),[['reply','Reader3'],['reply','Reader2']]);assert.deepEqual(await of(2),[['mention','Reader3']]);assert.deepEqual(await of(3),[['floor','Reader1']]);assert.equal((await k.call(0,'GET','/api/notices')).status,401);
 const list=(await k.call(1,'GET','/api/notices')).data;assert.equal(list.unread,2);assert.deepEqual([list.notices[0].reply.excerpt,list.notices[0].post.excerpt,list.notices[0].read],['你们看','想问问大家',false]);
 await k.call(1,'POST','/api/notices/read',{ids:[r]});assert.deepEqual((await k.call(1,'GET','/api/notices?count=1')).data,{ok:true,unread:1});await k.call(1,'POST','/api/notices/read',{});assert.equal((await k.call(1,'GET','/api/notices?count=1')).data.unread,0);assert.equal((await k.call(3,'GET','/api/notices?count=1')).data.unread,1,'other people keep theirs');
 assert.equal((await k.call(4,'POST',`/api/forum/${id}/replies`,{body:'x',replyTo:'0'.repeat(16)})).data.error,'INVALID_REPLY_TO');assert.equal((await k.call(4,'POST',`/api/forum/${id}/replies`,{body:'x',mention:await k.post(4)})).data.error,'INVALID_MENTION','only someone in this thread');
 await k.reply(4,id,{spoiler:true,body:'凶手是管家'});assert.deepEqual((await k.call(1,'GET','/api/notices')).data.notices[0].reply,{spoiler:true,excerpt:''});
 /* reader 1 hides reader 3: the floor keeps its number, no more notices, and it can be undone after the post is gone */
 assert.equal((await k.call(1,'PUT','/api/forum/hides?person='+id)).data.error,'CANNOT_HIDE_SELF');assert.equal((await k.call(1,'PUT','/api/forum/hides?person='+r)).status,200);
 const seen=(await k.call(1,'GET','/api/forum/'+id)).data.replies[1];assert.deepEqual(seen,{id:r,hidden:true,created:T+10,floor:2});
 assert.deepEqual(await of(1),[['reply','Reader4'],['reply','Reader2']],'what they sent before is gone too');const n=(await of(1)).length;await k.reply(3,id,{body:'还在吗'});assert.equal((await of(1)).length,n);
 const hides=(await k.call(1,'GET','/api/forum/hides')).data.hides;assert.deepEqual(hides.map(h=>[h.kind,h.id,h.name]),[['person',r,'Reader3']]);assert.ok(!JSON.stringify(hides).includes(hashOf(3)));
 await k.call(3,'DELETE',`/api/forum/${id}/replies/${r}`);await k.call(1,'DELETE','/api/forum/hides?person='+r);assert.equal(k.sql('SELECT COUNT(*) n FROM forum_hides')[0].n,0);
 const count=async()=>(await k.call(1,'GET','/api/notices?count=1')).data.unread,before=await count();assert.ok(before>0);await k.call(1,'PUT','/api/forum/hides?post='+id);assert.deepEqual([await of(1),await count()],[[],0],'a hidden post rings no more');await k.call(1,'DELETE','/api/forum/hides?post='+id);assert.equal(await count(),before);
 const other=await k.post(4);await k.call(1,'PUT','/api/forum/hides?post='+other);assert.ok(!ids(await k.call(1,'GET','/api/forum')).includes(other));assert.ok(ids(await k.call(2,'GET','/api/forum')).includes(other));
 k.at(61*DAY);k.e.DB.raw.prepare('UPDATE account_sessions SET expires_at=?').run(T+100*DAY);assert.deepEqual(await of(2),[]);
 const {cleanupNotices}=await load('forum-social.js');await cleanupNotices(k.e,new Date((T+30*DAY)*1000));assert.ok(k.sql('SELECT COUNT(*) n FROM notices')[0].n>0);await cleanupNotices(k.e,new Date((T+61*DAY)*1000));assert.equal(k.sql('SELECT COUNT(*) n FROM notices')[0].n,0);
});

test('reports: three different people hide it, one person counts once, the maintainer can bring it back or remove it',async t=>{
 const k=await setup(t,7),id=await k.post(1),rid=await k.reply(1,id),report=(as,url=`/api/forum/${id}/report`,kind='spam')=>k.call(as,'POST',url,{kind});
 assert.equal((await report(0)).status,401);assert.equal((await report(1)).data.error,'CANNOT_REPORT_SELF');assert.equal((await report(2,undefined,'x')).data.error,'INVALID_KIND');
 await report(2);for(let i=0;i<3;i++)assert.equal((await report(2)).data.already,true);await report(3,undefined,'spoiler');
 assert.equal((await k.call(0,'GET','/api/forum/'+id)).status,200,'two people');assert.equal(k.sql('SELECT COUNT(*) n FROM moderation_queue')[0].n,0);
 await report(4);assert.equal((await k.call(0,'GET','/api/forum/'+id)).status,404);assert.deepEqual(ids(await k.call(0,'GET','/api/forum')),[]);
 assert.deepEqual(k.sql('SELECT kind,subject,reason,resolved_at FROM moderation_queue').map(r=>[r.kind,r.subject,r.reason.split(', ').sort(),r.resolved_at]),[['forum',id,['spam','spam','spoiler'],0]]);assert.equal(k.sql('SELECT body FROM forum_posts')[0].body,'想问问大家','kept for the maintainer');
 assert.equal((await k.call(1,'PATCH','/api/forum/'+id,{body:'改掉'})).status,404);
 /* the command README gives for "nothing wrong" */
 const readme=fs.readFileSync(path.join(relayDir,'README.md'),'utf8'),restore=/--command "(UPDATE forum_posts SET deleted=0[^"]+)"/.exec(readme)[1];k.e.DB.raw.exec(restore.replaceAll('<id>',id));
 assert.equal((await k.call(0,'GET','/api/forum/'+id)).status,200);assert.equal(k.sql('SELECT COUNT(*) n FROM moderation_queue WHERE resolved_at=0')[0].n,0);
 assert.equal((await report(4)).data.already,true);await report(5);await report(6);assert.equal((await k.call(0,'GET','/api/forum/'+id)).status,200,'it takes three new people');await report(7);assert.equal((await k.call(0,'GET','/api/forum/'+id)).status,404);
 assert.equal((await k.call(0,'DELETE','/api/forum/'+id,undefined,{'x-megulit-admin':'admin-key-123'})).status,200);assert.equal(k.sql('SELECT body FROM forum_posts')[0].body,'');assert.equal(k.sql('SELECT COUNT(*) n FROM moderation_queue WHERE resolved_at=0')[0].n,0);
 /* a reply */
 const second=await k.post(1),bad=await k.reply(2,second);for(const as of [3,4,5])await report(as,`/api/forum/${second}/replies/${bad}/report`,'harassment');
 assert.deepEqual((await k.call(0,'GET','/api/forum/'+second)).data.replies[0].deleted,true);assert.equal((await k.call(2,'DELETE',`/api/forum/${second}/replies/${bad}`)).status,200,'its writer can still delete it');
});

test('a picture of a hidden post is not served and not thrown away',async t=>{
 const k=await setup(t),{cleanupForumImages}=k.forum,store=new Map([['forum/'+'a'.repeat(32)+'.webp',1]]);k.e.BUCKET={get:async key=>store.has(key)?{body:new Uint8Array([1])}:null,delete:async key=>store.delete(key)};
 k.e.DB.raw.prepare("INSERT INTO forum_images(id,author,post_id,created_at) VALUES(?,?,'',?)").run('a'.repeat(32),hashOf(1),T);const id=await k.post(1,{images:['a'.repeat(32)]});
 const get=()=>k.handle(new Request('https://relay.test/api/forum/images/'+'a'.repeat(32)),k.e,NOW).then(r=>r.status);assert.equal(await get(),200);
 for(const as of [2,3,4])await k.call(as,'POST',`/api/forum/${id}/report`,{kind:'nudity'});assert.equal(await get(),404);
 await cleanupForumImages(k.e,new Date((T+2*DAY)*1000));assert.equal(store.size,1);await k.call(1,'DELETE','/api/forum/'+id);assert.equal(store.size,0);
});

test('a picture in a reply goes with the post it was written under',async t=>{
 const k=await setup(t),pic='b'.repeat(32);k.e.BUCKET={get:async()=>({body:new Uint8Array([1])}),delete:async()=>{}};k.e.DB.raw.prepare("INSERT INTO forum_images(id,author,post_id,created_at) VALUES(?,?,'',?)").run(pic,hashOf(2),T);
 const id=await k.post(1);await k.reply(2,id,{images:[pic]});const get=()=>k.handle(new Request('https://relay.test/api/forum/images/'+pic),k.e,NOW).then(r=>r.status);assert.equal(await get(),200);
 for(const as of [2,3,4])await k.call(as,'POST',`/api/forum/${id}/report`,{kind:'spam'});assert.equal(await get(),404,'the post is hidden, so is what was answered');
 k.e.DB.raw.prepare('UPDATE forum_posts SET deleted=0').run();assert.equal(await get(),200);k.e.DB.raw.prepare('UPDATE forum_replies SET deleted=1').run();assert.equal(await get(),404);
});

test('a website session may read and nothing else here',async t=>{
 const k=await setup(t),id=await k.post(2);k.e.DB.raw.prepare("UPDATE account_sessions SET scope='read' WHERE id='s1'").run();
 assert.equal((await k.call(1,'GET','/api/notices')).status,200);
 for(const [m,url,data]of [['PUT',`/api/forum/${id}/marks/like`],['PUT','/api/works/v17/follow'],['PUT','/api/forum/hides?post='+id],['POST',`/api/forum/${id}/report`,{kind:'spam'}],['POST','/api/notices/read',{}],['PATCH','/api/forum/'+id,{body:'x'}]])assert.equal((await k.call(1,m,url,data)).data.error,'READ_ONLY_SESSION',url);
});

test('lists are kept 60 s, a write shows at once, and what belongs to one reader never lands in the shared copy',async t=>{
 const store=new Map(),puts=[];let clock=0;globalThis.caches={default:{match:async key=>{const v=store.get(key);return v&&v.until>clock?new Response(v.text):undefined;},put:async(key,r)=>{const age=Number(/max-age=(\d+)/.exec(r.headers.get('cache-control'))[1]),text=await r.text();puts.push(key+text);store.set(key,{text,until:clock+age});}}};t.after(()=>{delete globalThis.caches;});
 const k=await setup(t),id=await k.post(1),other=await k.post(1,{rating:'adult'}),reads=()=>k.e.DB.seen.filter(([sql])=>/FROM forum_posts WHERE deleted=0.*ORDER BY/.test(sql)).length;
 await k.call(2,'PUT',`/api/forum/${id}/marks/like`);
 const before=reads();for(let i=0;i<5;i++)assert.deepEqual(ids(await k.call(i,'GET','/api/forum')),[id]);assert.equal(reads(),before+1,'five readers, one query');
 assert.equal((await k.call(2,'GET','/api/forum')).data.posts[0].marks.like,true);assert.equal((await k.call(3,'GET','/api/forum')).data.posts[0].marks.like,false);
 assert.deepEqual(ids(await k.call(3,'GET','/api/forum?adult=1')).sort(),[id,other].sort());assert.deepEqual(ids(await k.call(3,'GET','/api/forum')),[id],'the adult list is another copy');
 const next=await k.post(3);assert.ok(ids(await k.call(3,'GET','/api/forum')).includes(next),'the writer sees it at once');
 k.e.DB.raw.prepare("UPDATE forum_posts SET title='改了' WHERE id=?").run(id);const title=async()=>(await k.call(0,'GET','/api/forum')).data.posts.find(p=>p.id===id).title;assert.notEqual(await title(),'改了');clock=61;assert.equal(await title(),'改了');
 assert.deepEqual(ids(await k.call(2,'GET','/api/forum?q='+encodeURIComponent('秘密的词'))),[],'the kept list does not answer a search');assert.ok(!puts.some(p=>/秘密的词|%E7%A7%98/.test(p)),'searches are not kept');
});

test('deleting the account removes all of it and takes its marks off other people\'s counts',async t=>{
 const k=await setup(t),me=hashOf(1),mine=await k.post(1,{game:'ATRI',work:{type:'game',id:'v27448'},quotes:['一行'],progress:{unit:'done'}}),other=await k.post(2),rid=await k.reply(2,other),own=(k.at(5),await k.reply(1,other,{replyTo:rid,mention:rid,quotes:['二行']}));
 k.at(10);await k.reply(3,other,{replyTo:own,mention:own});await k.reply(2,mine);
 for(const as of [1,3])for(const url of [`/api/forum/${other}/marks/like`,`/api/forum/${other}/marks/learned`,`/api/forum/${other}/replies/${rid}/marks/like`])await k.call(as,'PUT',url);
 await k.call(1,'PUT',`/api/forum/${other}/marks/save`);await k.call(1,'PUT','/api/works/v17/follow');await k.call(1,'PUT','/api/forum/hides?person='+rid);await k.call(3,'PUT','/api/forum/hides?person='+own);
 await k.call(1,'POST',`/api/forum/${other}/report`,{kind:'spam',reason:'我写的理由'});await k.call(2,'POST',`/api/forum/${mine}/report`,{kind:'spam'});
 assert.equal((await k.call(1,'DELETE','/api/me')).status,200);
 const counts=k.sql('SELECT likes,learned FROM forum_posts WHERE id=?',other)[0];assert.deepEqual([counts.likes,counts.learned],[1,1]);assert.equal(k.sql('SELECT likes FROM forum_replies WHERE id=?',rid)[0].likes,1);
 for(const table of ['forum_marks','work_follows','notices','forum_hides','forum_reports'])assert.ok(!JSON.stringify(k.sql(`SELECT * FROM ${table}`)).includes(me),table);assert.equal(k.sql('SELECT COUNT(*) n FROM forum_reports')[0].n,0,'nor what others reported of theirs');
 const left=[...k.sql('SELECT * FROM forum_posts WHERE author=?',me),...k.sql('SELECT * FROM forum_replies WHERE author=?',me)];assert.equal(left.length,2);assert.ok(!/Reader1|一行|二行|ATRI|atri|v27448|done|想问/.test(JSON.stringify(left)));
 const thread=(await k.call(3,'GET','/api/forum/'+other)).data.replies;assert.equal(thread[1].deleted,true);assert.equal(thread[2].mention,null);assert.deepEqual(thread[2].replyTo,{id:own,floor:2});assert.ok(!JSON.stringify(thread).includes('Reader1'));
});

test('a thread of more than a hundred people opens and can be deleted: D1 takes 100 values in a query',async t=>{
 const k=await setup(t),id=await k.post(1),add=k.e.DB.raw.prepare("INSERT INTO forum_replies(id,post_id,author,name,body,created_at) VALUES(?,?,?,'n','回复',?)");for(let i=0;i<150;i++)add.run(String(i).padStart(16,'0'),id,sha('p'+i),T+i);
 for(const headers of [NEW,{}]){const r=await k.call(2,'GET','/api/forum/'+id,undefined,headers);assert.equal(r.status,200);assert.equal(r.data.replies.length,150);}
 assert.equal((await k.call(1,'DELETE','/api/forum/'+id)).status,200);assert.equal(k.sql("SELECT COUNT(*) n FROM forum_replies WHERE body<>''")[0].n,0);
});

test('0050 only adds: rows written before it read as they did',async()=>{
 const before=d1(sqlOf(files.filter(f=>f<'0050')));before.raw.prepare("INSERT INTO forum_posts(id,author,name,title,body,tag,created_at,active_at) VALUES('aaaaaaaaaaaaaaaa','h','n','标题','正文','other',1,1)").run();
 const row={...before.raw.prepare('SELECT * FROM forum_posts').get()};before.raw.exec(sqlOf(['0050_forum_social.sql']));const after=before.raw.prepare('SELECT * FROM forum_posts').get();for(const key of Object.keys(row))assert.equal(after[key],row[key],key);
 assert.doesNotMatch(sqlOf(['0050_forum_social.sql']).replace(/--.*/g,''),/\b(?:DROP|RENAME|DELETE|UPDATE)\b/i);
});
