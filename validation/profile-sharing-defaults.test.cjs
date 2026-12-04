// SPDX-License-Identifier: GPL-3.0-or-later
/* 1.4.32 sharing on by default (services/leaderboard.cjs sharingDefaults): a signed-in reader is switched to joined
   leaderboard + shared game titles + public profile card ONCE, with one notice; what they switch off later stays off;
   a failure keeps the old switches. The app service talks to the real relay worker (node:sqlite D1 stand-in). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{pathToFileURL}=require('node:url'),{DatabaseSync}=require('node:sqlite');
const lb=require('../services/leaderboard.cjs'),relay=require('../services/relay-config.cjs'),{SCHEMA}=require('../services/store.cjs');
const relayDir=path.join(__dirname,'..','relay');
const MIGRATIONS=fs.readdirSync(path.join(relayDir,'migrations')).filter(f=>f.endsWith('.sql')).sort().map(f=>fs.readFileSync(path.join(relayDir,'migrations',f),'utf8')).join('');
const ENV={MEGULIT_RELAY_BASE:'https://relay.test'},NOW=new Date('2026-12-05T04:00:00Z'),T=Math.floor(NOW.getTime()/1000);
const sha=v=>crypto.createHash('sha256').update(v).digest('hex');
function d1(){
 const db=new DatabaseSync(':memory:');db.exec(MIGRATIONS);
 const stmt=(sql,args=[])=>({bind:(...a)=>stmt(sql,a),first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>{db.prepare(sql).run(...args);return {success:true};}});
 return {prepare:sql=>stmt(sql),batch:async list=>{db.exec('BEGIN');try{for(const s of list)await s.run();db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}},raw:db};
}
/* one relay, any number of readers; down=true answers 503 like an unreachable relay */
async function world(t){
 const {handle}=await import(pathToFileURL(path.join(relayDir,'src','worker.js')).href);
 const e={DB:d1(),BUCKET:{put:async()=>{},get:async()=>null,delete:async()=>{}},HASH_SALT:'s'},net={down:false,failProfile:false,requests:[],hold:null};let ip=0;
 const fetch=async(url,init={})=>{const request=init.method+' '+new URL(url).pathname;net.requests.push(request);
  /* hold {request,wait,reached}: the relay handles that request at once but its answer arrives only when wait resolves */
  if(net.hold?.request===request){const held=net.hold;net.hold=null;const answer=await handle(new Request(url,{method:init.method,headers:{...init.headers,'cf-connecting-ip':'10.9.0.'+(ip++%250)},body:init.body}),e,NOW);held.reached();await held.wait;return answer;}if(net.down||net.failProfile&&/\/api\/profile$/.test(url)&&init.method==='PUT')return Response.json({error:'NETWORK'},{status:503});
  return handle(new Request(url,{method:init.method,headers:{...init.headers,'cf-connecting-ip':'10.9.0.'+(ip++%250)},body:init.body}),e,NOW);};
 const reader=n=>{
  const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-share-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const db=new DatabaseSync(':memory:');db.exec(SCHEMA);t.after(()=>db.close());
  const token='mgl_'+String(n).repeat(43).slice(0,43);
  e.DB.raw.prepare('INSERT INTO accounts(id,email,created_at,last_login_at) VALUES(?,?,?,?)').run('acc'+n,n+'@example.com',T,T);
  e.DB.raw.prepare('INSERT INTO account_sessions(id,account_id,token_hash,created_at,last_used_at,rotated_at,expires_at) VALUES(?,?,?,?,?,?,?)').run('s'+n,'acc'+n,sha(token),T,T,T,T+86400*100);
  const options={env:ENV,now:NOW,fetch,account:{accountId:'acc'+n,token:()=>token,save:()=>{}}};
  return {root,db,options,hash:sha('account:acc'+n),
   apply:(locale='zh')=>lb.sharingDefaults(root,db,{locale},options),
   switches:()=>{const c=lb.config(root,ENV,options);return {joined:c.joined,shareGames:c.shareGames,name:c.name};},
   remote:()=>{const u=e.DB.raw.prepare('SELECT name,share_games FROM leaderboard_users WHERE id_hash=?').get(sha('account:acc'+n));const p=e.DB.raw.prepare('SELECT public,bio FROM profiles WHERE id_hash=?').get(sha('account:acc'+n));
    return {joined:!!u,name:u?.name??null,shareGames:u?.share_games===1,public:p?.public===1,bio:p?.bio??null};}};
 };
 return {e,net,reader};
}

test('a signed-in reader who never joined is switched to sharing once, with one notice, under a neutral nickname',async t=>{
 const {reader}=await world(t),A=reader(1);
 assert.deepEqual(A.switches(),{joined:false,shareGames:false,name:''});
 assert.deepEqual(await A.apply('zh'),{state:'notice',shared:{leaderboard:true,games:true,profile:true}});
 const name=A.switches().name;assert.match(name,/^读者[0-9a-f]{4}$/);assert.equal(name.includes('example'),false,'never from the e-mail');
 assert.deepEqual(A.switches(),{joined:true,shareGames:true,name});
 assert.deepEqual(A.remote(),{joined:true,name,shareGames:true,public:true,bio:''},'the relay has the row, shared games and a public card');
 /* the notice stays due until the page has shown it, then never again */
 assert.equal((await A.apply()).state,'notice');
 assert.deepEqual(lb.sharingNoticeSeen(A.root),{state:'ok'});
 assert.deepEqual(await A.apply(),{state:'done',shared:{leaderboard:true,games:true,profile:true}});
 const mark=relay.readJSON(lb.stateFile(A.root)).sharingDefaults;
 assert.deepEqual([mark.version,mark.notice,mark.before],['1.4.32','seen',{enabled:false,shareGames:false,name:''}],'the old switches are kept');
});

test('what the reader turns off afterwards stays off',async t=>{
 const {reader}=await world(t),A=reader(1);
 await A.apply();lb.sharingNoticeSeen(A.root);
 /* stops sharing game titles and hides the card, then leaves the board altogether */
 await lb.join(A.root,{name:A.switches().name,shareGames:false,consent:true,requireAccount:true},A.options);
 const own=await lb.profileGet(A.root,A.options);await lb.profileSave(A.root,{bio:own.bio,favorites:own.favorites,public:false},A.options);
 await A.apply();await A.apply();
 assert.equal(A.switches().shareGames,false);assert.equal(A.remote().public,false);
 await lb.leave(A.root,A.options);
 assert.equal((await A.apply()).state,'done');
 assert.deepEqual(A.switches().joined,false);assert.equal(A.remote().joined,false,'not re-joined');
});

test('an already joined reader keeps nickname, signature and favourites; only the sharing switches turn on',async t=>{
 const {reader}=await world(t),A=reader(1);
 lb.join(A.root,{name:'惠惠',shareGames:false,consent:true,requireAccount:true},A.options);
 await lb.submit(lb.collectStats(A.db,NOW,A.root),{...A.options,root:A.root,force:true});
 await lb.profileSave(A.root,{bio:'爆裂魔法一日一发',favorites:[{title:'ATRI -My Dear Moments-'}],public:false},A.options);
 assert.deepEqual(A.remote(),{joined:true,name:'惠惠',shareGames:false,public:false,bio:'爆裂魔法一日一发'});
 assert.equal((await A.apply('ja')).state,'notice');
 assert.deepEqual(A.switches(),{joined:true,shareGames:true,name:'惠惠'});
 assert.deepEqual(A.remote(),{joined:true,name:'惠惠',shareGames:true,public:true,bio:'爆裂魔法一日一发'});
 assert.deepEqual((await lb.profileGet(A.root,A.options)).favorites,[{title:'ATRI -My Dear Moments-',vndb:''}]);
});

test('a taken nickname falls back to the neutral one instead of failing',async t=>{
 const {reader}=await world(t),A=reader(1),B=reader(2);
 lb.join(A.root,{name:'Megumin',consent:true,requireAccount:true},A.options);await lb.submit(lb.collectStats(A.db,NOW,A.root),{...A.options,root:A.root,force:true});
 await lb.saveProfileName(B.root,B.db,{name:'megumin'},B.options);
 assert.equal((await B.apply('en')).state,'notice');assert.match(B.switches().name,/^Reader [0-9a-f]{4}$/);assert.equal(A.remote().name,'Megumin');
});

test('signed out or relay down: nothing changes and it is tried again later',async t=>{
 const {reader,net}=await world(t),A=reader(1);
 const signedOut={...A.options,account:null};
 assert.deepEqual(await lb.sharingDefaults(A.root,A.db,{},signedOut),{state:'login'});
 await lb.saveProfileName(A.root,A.db,{name:'惠惠'},A.options);
 net.down=true;
 assert.equal((await A.apply()).state,'retry');
 assert.deepEqual(A.switches(),{joined:false,shareGames:false,name:'惠惠'},'old switches kept');
 assert.equal(relay.readJSON(lb.stateFile(A.root)).sharingDefaults,undefined,'not marked done');
 net.down=false;
 assert.equal((await A.apply()).state,'notice');assert.deepEqual(A.switches(),{joined:true,shareGames:true,name:'惠惠'});
});

test('only the card step failed: it is retried on a later start unless the reader set the switch themselves',async t=>{
 const {reader,net}=await world(t),A=reader(1),B=reader(2);
 net.failProfile=true;
 assert.deepEqual(await A.apply(),{state:'notice',shared:{leaderboard:true,games:true,profile:false}});
 assert.deepEqual(await B.apply(),{state:'notice',shared:{leaderboard:true,games:true,profile:false}});
 net.failProfile=false;
 assert.equal((await A.apply()).shared.profile,true);assert.equal(A.remote().public,true);
 /* B saves the profile as private before the retry: the retry is dropped */
 await lb.profileSave(B.root,{bio:'',favorites:[],public:false},B.options);
 assert.equal((await B.apply()).shared.profile,false);assert.equal(B.remote().public,false);
});

test('leaving the board while the default is still being applied wins, now and on later starts',async t=>{
 const {reader,net}=await world(t),A=reader(1);
 /* the relay has stored the row but its answer is slow; meanwhile the reader leaves the leaderboard */
 let release,reached;const arrived=new Promise(r=>reached=r);
 net.hold={request:'POST /api/leaderboard',wait:new Promise(r=>release=r),reached};
 const applying=A.apply();
 await arrived;
 const leaving=lb.leave(A.root,A.options);
 release();
 const [applied,left]=await Promise.all([applying,leaving]);
 assert.equal(left.state,'left');
 assert.equal(applied.state,'done','no "sharing is on" notice for a reader who just left');
 assert.equal(A.switches().joined,false,'the local switch stays off');
 assert.equal(A.remote().joined,false,'the row the default published is deleted');
 assert.equal(A.remote().public,false,'the card is not made public');
 /* the next start does not apply the default again */
 assert.equal((await A.apply()).state,'done');
 assert.equal(A.switches().joined,false);assert.equal(A.remote().joined,false);
});
