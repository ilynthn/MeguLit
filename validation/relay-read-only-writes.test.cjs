process.env.MEGULIT_RELAY_BASE??='off';/* tests never reach the real relay */
// SPDX-License-Identifier: GPL-3.0-or-later
/* A website sign-in is read-only. Every write on the relay that acts for an account must refuse it, and change nothing;
   the desktop sign-in and everything the website really does keep working. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{pathToFileURL}=require('node:url'),{DatabaseSync}=require('node:sqlite');
const relayDir=path.join(__dirname,'..','relay');
const load=()=>import(pathToFileURL(path.join(relayDir,'src','worker.js')).href);
const MIGRATIONS=fs.readdirSync(path.join(relayDir,'migrations')).filter(f=>f.endsWith('.sql')).sort().map(f=>fs.readFileSync(path.join(relayDir,'migrations',f),'utf8')).join('');
function d1(){
 const db=new DatabaseSync(':memory:');db.exec(MIGRATIONS);
 const stmt=(sql,args=[])=>({bind:(...a)=>stmt(sql,a),first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>{const r=db.prepare(sql).run(...args);return {success:true,meta:{changes:Number(r.changes)}};}});
 return {prepare:sql=>stmt(sql),batch:async list=>{db.exec('BEGIN');try{for(const s of list)await s.run();db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}},raw:db};
}
function r2(){const store=new Map();return {store,put:async(k,b)=>{store.set(k,new Uint8Array(b));},get:async k=>store.has(k)?{body:store.get(k)}:null,delete:async k=>{store.delete(k);}};}
const NOW=new Date('2026-11-10T04:00:00Z'),T=Math.floor(NOW.getTime()/1000);
const sha=v=>crypto.createHash('sha256').update(v).digest('hex');
const INSTALL='00000001-1111-4111-8111-111111111111',OTHER='00000002-1111-4111-8111-111111111111';
const HEX='a'.repeat(32),POST='b'.repeat(16),REPLY='c'.repeat(16),MINE='1'.repeat(16),THEIRS='2'.repeat(16);
const totals={characters:100,seconds:60,words:1,streak:1};
const board={version:1,id:INSTALL,name:'Reader',keys:{week:'2026-W46',month:'2026-11'},stats:{week:totals,month:totals,all:totals}};
const post={title:'抓不到文字',body:'选了自动还是没有字幕。',tag:'question',game:'',engine:''};
const webp=()=>{const b=new Uint8Array(64);b.set(Buffer.from('RIFF'),0);b.set(Buffer.from('WEBP'),8);return b;};

/* one reader signed in twice, on the desktop (full) and on the website (read), with a post, a profile and a picture */
function setup(){
 const env={DB:d1(),BUCKET:r2(),HASH_SALT:'s',LINK_SECRET:'l',AI:{run:async()=>({response:'{"approved":true}'})}},raw=env.DB.raw;
 const me=sha('account:acc'),them=sha('account:other');
 raw.prepare('INSERT INTO accounts(id,email,created_at,last_login_at) VALUES(?,?,?,?)').run('acc','a@example.com',T,T);
 const signIn=(name,scope)=>{const token='mgl_'+name.repeat(43).slice(0,43);
  raw.prepare('INSERT INTO account_sessions(id,account_id,token_hash,created_at,last_used_at,rotated_at,expires_at,scope) VALUES(?,?,?,?,?,?,?,?)').run('s-'+scope,'acc',sha(token),T,T,T,T+86400*100,scope);return {authorization:'Bearer '+token};};
 const full=signIn('f','full'),read=signIn('r','read');
 for(const [hash,name,pid] of [[me,'Reader',MINE],[them,'Other',THEIRS]]){
  raw.prepare('INSERT INTO leaderboard_users(id_hash,name,share_games,created_at,updated_at) VALUES(?,?,0,?,?)').run(hash,name,T,T);
  raw.prepare('INSERT INTO profiles(id_hash,pid,bio,public,updated_at) VALUES(?,?,?,1,?)').run(hash,pid,'',T);}
 raw.prepare('INSERT INTO forum_posts(id,author,name,title,body,tag,game_key,game_title,engine,replies,created_at,active_at,deleted,ip_hash,images) VALUES(?,?,?,?,?,?,?,?,?,1,?,?,0,?,?)').run(POST,me,'Reader','题目','正文','question','','','',T,T,'x','');
 raw.prepare('INSERT INTO forum_replies(id,post_id,author,name,body,created_at,deleted,ip_hash) VALUES(?,?,?,?,?,?,0,?)').run(REPLY,POST,me,'Reader','回复',T,'x');
 return {env,raw,me,full,read};
}

const WRITES=[
 ['POST','/api/forum',post],['POST',`/api/forum/${POST}/replies`,{body:'我也遇到过。'}],['DELETE',`/api/forum/${POST}`],['DELETE',`/api/forum/${POST}/replies/${REPLY}`],['POST','/api/forum/images',webp()],
 ['POST','/api/leaderboard',board],['DELETE','/api/leaderboard?id='+INSTALL],
 ['POST','/api/leaderboard/avatar?id='+INSTALL,webp()],['DELETE','/api/leaderboard/avatar?id='+INSTALL],['POST','/api/leaderboard/avatar/appeal?id='+INSTALL,{}],
 ['POST','/api/leaderboard/banner?id='+INSTALL,webp()],['DELETE','/api/leaderboard/banner?id='+INSTALL],['POST',`/api/avatar/${HEX}/report`,{}],
 ['PUT','/api/profile',{bio:'改了',public:false,favorites:[]}],['POST','/api/profile/appeal',{}],['POST',`/api/profile/${THEIRS}/report`,{kind:'spam'}],
 ['POST','/api/follow/'+THEIRS],['DELETE','/api/follow/'+THEIRS],
 ['POST','/api/game-profile/report',{}],['PUT','/api/game-profile/credit',{key:'0'.repeat(64),name:'Reader'}],
];
let n=0;
async function call(env,method,url,body,headers={}){
 const {handle}=await load(),binary=body instanceof Uint8Array;
 const r=await handle(new Request('https://relay.test'+url,{method,headers:{'cf-connecting-ip':'10.3.0.'+(++n%250),...(body?{'content-type':binary?'image/webp':'application/json'}:{}),...headers},body:body===undefined?undefined:binary?body:JSON.stringify(body)}),env,NOW);
 return {status:r.status,data:await r.json().catch(()=>null)};
}
/* everything but the rate-limit counters */
function contents({raw,env}){
 const out={files:[...env.BUCKET.store.keys()]};
 for(const {name} of raw.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '%fts%'").all())if(!/rate|hits|pulse/.test(name))out[name]=raw.prepare(`SELECT * FROM "${name}"`).all();
 return JSON.stringify(out);
}

for(const [method,url,body] of WRITES)test(`a website sign-in cannot ${method} ${url.split('?')[0]}`,async()=>{
 const s=setup(),before=contents(s),r=await call(s.env,method,url,body,s.read);
 assert.deepEqual([r.status,r.data?.error],[403,'READ_ONLY_SESSION']);
 assert.equal(contents(s),before,'nothing was written');
});

test('the desktop sign-in still posts, replies, follows, edits its profile and deletes',async()=>{
 const s=setup(),ok=async(...a)=>{const r=await call(s.env,...a,s.full);assert.ok(r.status<300,a[0]+' '+a[1]+' '+r.status+' '+JSON.stringify(r.data));return r.data;};
 await ok('POST','/api/forum',post);
 await ok('POST',`/api/forum/${POST}/replies`,{body:'我也遇到过。'});
 await ok('POST','/api/follow/'+THEIRS,undefined);
 await ok('PUT','/api/profile',{bio:'改了',public:true,favorites:[]});
 await ok('POST','/api/leaderboard',board);
 await ok('DELETE',`/api/forum/${POST}`,undefined);
 assert.equal(s.raw.prepare('SELECT deleted FROM forum_posts WHERE id=?').get(POST).deleted,1);
});

test('a website sign-in still reads, and reading does not tie an install to the account',async()=>{
 const s=setup();
 for(const url of ['/api/me','/api/sync','/api/forum',`/api/forum/${POST}`,'/api/profile','/api/profile/'+THEIRS,'/api/following','/api/kindred','/api/leaderboard/avatar?id='+OTHER,'/api/leaderboard/banner?id='+OTHER])
  assert.equal((await call(s.env,'GET',url,undefined,s.read)).status,200,url);
 assert.equal(s.raw.prepare('SELECT COUNT(*) n FROM install_links').get().n,0);
 assert.equal((await call(s.env,'POST','/api/auth/logout',{},s.read)).status,200);
 assert.equal((await call(s.env,'GET','/api/me',undefined,s.read)).status,401);
});

test('the maintainer key still removes a post, and an install without an account still joins the board',async()=>{
 const s=setup();
 assert.equal((await call(s.env,'DELETE',`/api/forum/${POST}`,undefined,{'x-megulit-admin':'l'})).status,200);
 assert.equal((await call(s.env,'POST','/api/leaderboard',{...board,name:'Newcomer'})).status,200);
});
