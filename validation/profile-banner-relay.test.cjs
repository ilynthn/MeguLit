process.env.MEGULIT_RELAY_BASE??='off';/* tests never reach the real relay */
// SPDX-License-Identifier: GPL-3.0-or-later
/* 1.4.32 profile banners on the relay and what a profile card shows of another reader: upload (same sign-in, id and
   limits as avatars, checked before it is stored), remove, serve only while it exists, gone when the reader leaves;
   the card carries level, all-time totals and most-read games only from what the reader made public.
   Worker runs against a node:sqlite D1 stand-in with every migration applied. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{pathToFileURL}=require('node:url'),{DatabaseSync}=require('node:sqlite');
const relayDir=path.join(__dirname,'..','relay');
const load=name=>import(pathToFileURL(path.join(relayDir,'src',name)).href);
const MIGRATIONS=fs.readdirSync(path.join(relayDir,'migrations')).filter(f=>f.endsWith('.sql')).sort().map(f=>fs.readFileSync(path.join(relayDir,'migrations',f),'utf8')).join('');
function d1(){
 const db=new DatabaseSync(':memory:');db.exec(MIGRATIONS);
 const stmt=(sql,args=[])=>({bind:(...a)=>stmt(sql,a),first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>{db.prepare(sql).run(...args);return {success:true};}});
 return {prepare:sql=>stmt(sql),batch:async list=>{db.exec('BEGIN');try{for(const s of list)await s.run();db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}},raw:db};
}
function r2(){const store=new Map();return {store,put:async(k,b)=>{store.set(k,new Uint8Array(b));},get:async k=>store.has(k)?{body:store.get(k)}:null,delete:async k=>{store.delete(k);}};}
const env=(answer='SAFE')=>({DB:d1(),BUCKET:r2(),HASH_SALT:'s',LINK_SECRET:'l',AI:{run:async()=>({response:answer})}});
const NOW=new Date('2026-12-05T04:00:00Z'),T=Math.floor(NOW.getTime()/1000);
const sha=v=>crypto.createHash('sha256').update(v).digest('hex');
let ipN=0;
const req=(method,url,data,headers={},raw)=>new Request('https://relay.test'+url,{method,headers:{'cf-connecting-ip':'10.4.'+(ipN>>8&255)+'.'+(ipN++&255),...(data!==undefined?{'content-type':'application/json'}:{}),...(raw?{'content-type':'image/webp','content-length':String(raw.length)}:{}),...headers},body:raw||(data===undefined?undefined:JSON.stringify(data))});
const uuid=n=>`${String(n).padStart(8,'0')}-2222-4222-8222-222222222222`;
const stats={week:{characters:100,seconds:60,words:1,streak:1},month:{characters:100,seconds:60,words:1,streak:1},all:{characters:123456,seconds:7200,words:321,streak:14}};
function account(e,n){const token='mgl_'+String(n).repeat(43).slice(0,43);e.DB.raw.prepare('INSERT INTO accounts(id,email,created_at,last_login_at) VALUES(?,?,?,?)').run('acc'+n,n+'@example.com',T,T);
 e.DB.raw.prepare('INSERT INTO account_sessions(id,account_id,token_hash,created_at,last_used_at,rotated_at,expires_at) VALUES(?,?,?,?,?,?,?)').run('s'+n,'acc'+n,sha(token),T,T,T,T+86400*100);return {authorization:'Bearer '+token};}
const body=(n,games)=>({version:1,id:uuid(n),name:'Reader'+n,keys:{week:'2026-W49',month:'2026-12'},stats,level:12,...(games?{games}:{})});
const call=async(handle,e,...a)=>{const r=await handle(req(...a),e,NOW);return {status:r.status,data:await r.json()};};
const upload=async(handle,e,n,bytes,auth)=>{const r=await handle(req('POST','/api/leaderboard/banner?id='+uuid(n),undefined,auth,bytes),e,NOW);return {status:r.status,data:await r.json()};};
/* a still WebP header (VP8L) of the given size, padded to `length` bytes */
function webp(width,height,length=64){const b=new Uint8Array(length),put=(o,s)=>{for(let i=0;i<s.length;i++)b[o+i]=s.charCodeAt(i);};
 put(0,'RIFF');const riff=length-8;b[4]=riff&255;b[5]=riff>>8&255;b[6]=riff>>16&255;b[7]=riff>>24&255;put(8,'WEBP');put(12,'VP8L');b[16]=20;b[20]=0x2f;
 const bits=(width-1)|(height-1)<<14;b[21]=bits&255;b[22]=bits>>8&255;b[23]=bits>>16&255;b[24]=bits>>>24&255;return b;}

test('banner validation: still WebP, 3:1, 480–960 px wide, at most 160 KB',async()=>{
 const {validateBanner,BANNER}=await load('validate.js');
 assert.equal(BANNER.bytes,160*1024);
 assert.equal(validateBanner(webp(960,320)).ok,true);assert.equal(validateBanner(webp(480,160)).ok,true);
 assert.equal(validateBanner(webp(961,320)).error,'BANNER_SIZE');assert.equal(validateBanner(webp(300,100)).error,'BANNER_SIZE');
 assert.equal(validateBanner(webp(256,256)).error,'BANNER_SIZE','an avatar-shaped picture is not a banner');
 assert.equal(validateBanner(webp(960,320,160*1024+2)).error,'PAYLOAD_TOO_LARGE');
 assert.equal(validateBanner(new Uint8Array(80).fill(7)).error,'BANNER_NOT_WEBP');
});

test('banner upload, remove and serving: joined readers only, refused pictures are never stored, leaving removes it',async()=>{
 const {handle}=await load('worker.js'),e=env(),A=account(e,1);
 assert.equal((await upload(handle,e,1,webp(960,320),A)).data.error,'NOT_JOINED','join the leaderboard first');
 assert.equal((await call(handle,e,'POST','/api/leaderboard',body(1),A)).status,200);
 assert.equal((await upload(handle,e,1,webp(256,256),A)).data.error,'BANNER_SIZE');
 const first=(await upload(handle,e,1,webp(960,320),A)).data;
 assert.equal(first.status,'approved');assert.match(first.banner,/^[0-9a-f]{32}$/);
 assert.deepEqual((await call(handle,e,'GET','/api/leaderboard/banner?id='+uuid(1),undefined,A)).data,{banner:first.banner});
 const served=await handle(req('GET','/api/banner/'+first.banner),e,NOW);assert.equal(served.status,200);assert.equal(served.headers.get('content-type'),'image/webp');
 /* a new one replaces the old: the old id stops being served and its bytes are deleted */
 const second=(await upload(handle,e,1,webp(960,320,128),A)).data;
 assert.notEqual(second.banner,first.banner);
 assert.equal((await handle(req('GET','/api/banner/'+first.banner),e,NOW)).status,404);assert.equal(e.BUCKET.store.has(`banners/${first.banner}.webp`),false);
 /* refused by the vision check: not stored, the current banner stays */
 e.AI={run:async()=>({response:'UNSAFE'})};
 const refused=(await upload(handle,e,1,webp(960,320,96),A)).data;
 assert.deepEqual([refused.status,refused.banner],['rejected',null]);
 assert.deepEqual([...e.BUCKET.store.keys()].filter(k=>k.startsWith('banners/')),[`banners/${second.banner}.webp`]);
 assert.equal((await handle(req('GET','/api/banner/'+second.banner),e,NOW)).status,200);
 /* five changes an hour, like avatars */
 assert.equal((await upload(handle,e,1,webp(960,320),A)).status,429);e.DB.raw.exec('DELETE FROM rate_limits');
 /* removed by the owner */
 assert.equal((await call(handle,e,'DELETE','/api/leaderboard/banner?id='+uuid(1),undefined,A)).status,200);
 assert.equal((await handle(req('GET','/api/banner/'+second.banner),e,NOW)).status,404);assert.equal(e.BUCKET.store.size,0);
 /* leaving the leaderboard takes it down too */
 e.AI={run:async()=>({response:'SAFE'})};const third=(await upload(handle,e,1,webp(960,320),A)).data;
 assert.equal((await call(handle,e,'DELETE','/api/leaderboard?id='+uuid(1),undefined,A)).status,200);
 assert.equal((await handle(req('GET','/api/banner/'+third.banner),e,NOW)).status,404);
 assert.equal(e.DB.raw.prepare('SELECT COUNT(*) n FROM banners').get().n,0);
});

test("another reader's card shows only what they made public: banner, level and totals while public, games only while shared",async()=>{
 const {handle}=await load('worker.js'),e=env(),A=account(e,1),B=account(e,2);
 const games=[{title:'サクラノ詩',characters:9000,seconds:900,last:T-3600},{title:'ATRI -My Dear Moments-',characters:20000,seconds:1800,last:T-86400}];
 await call(handle,e,'POST','/api/leaderboard',body(1,games),A);await call(handle,e,'POST','/api/leaderboard',body(2),B);
 const banner=(await upload(handle,e,1,webp(960,320),A)).data.banner;
 const pid=(await call(handle,e,'PUT','/api/profile',{bio:'今日も一章',favorites:[{title:'サクラノ詩'}],public:true},A)).data.pid;
 const card=(await call(handle,e,'GET','/api/profile/'+pid,undefined,B)).data;
 assert.equal(card.banner,banner);assert.equal(card.level,12);
 assert.deepEqual(card.stats,{characters:123456,seconds:7200,words:321,streak:14},'the all-time totals the leaderboard already shows');
 assert.deepEqual(card.games.map(g=>[g.title,g.characters]),[['ATRI -My Dear Moments-',20000],['サクラノ詩',9000]],'most read first');
 for(const key of ['email','id_hash','installId'])assert.equal(key in card,false,key);
 assert.equal(JSON.stringify(card).includes('1@example.com'),false,'never the e-mail');
 /* stops sharing game titles: no games, no recent; the rest of the public card stays */
 await call(handle,e,'POST','/api/leaderboard',body(1),A);
 const unshared=(await call(handle,e,'GET','/api/profile/'+pid,undefined,B)).data;
 assert.deepEqual([unshared.games,unshared.recent,unshared.banner],[[],[],banner]);
 /* goes private: nothing at all, banner included */
 await call(handle,e,'PUT','/api/profile',{public:false},A);
 const hidden=await call(handle,e,'GET','/api/profile/'+pid,undefined,B);assert.equal(hidden.status,404);assert.equal(JSON.stringify(hidden.data).includes(banner),false);
 /* the report issue's "clear it" command also removes the banner */
 await call(handle,e,'PUT','/api/profile',{public:true},A);
 const calls=[];e.REPORT_REPO='owner/megulit-reports';e.GITHUB_TOKEN='ghp_x';e.fetch=async(url,init)=>{calls.push(JSON.parse(init.body));return new Response('{}',{status:201});};
 await call(handle,e,'POST',`/api/profile/${pid}/report`,{kind:'nudity'},B);
 assert.match(calls[0].body,/DELETE FROM banners WHERE id_hash=\(SELECT id_hash FROM profiles WHERE pid='[0-9a-f]{16}'\)/);
});
