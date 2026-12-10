// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-10 shared game profiles end to end: a player's model completes a profile (services/game-memory-job.cjs completeOnce), the
   characters and terms go to the relay's review queue (relay/src/game-memory.js, in-process: D1 on node:sqlite) only with 共享适配 on;
   we sign a reviewed draft offline (tools/sign-game-memory.cjs, a key made here); another player of the same game then gets the
   signed document (services/game-memory-share.cjs), checks its signature and asks no model. A bad signature counts as none.
   No network: fetch to the test relay is answered in-process; everything in a temporary MEGULIT_ROOT. */
process.env.MEGULIT_RELAY_BASE='https://relay.test';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{pathToFileURL}=require('node:url'),{DatabaseSync}=require('node:sqlite');
const tmp=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-memory-share-'));
process.env.MEGULIT_ROOT=path.join(tmp,'root');process.env.MEGULIT_WORK=path.join(tmp,'work');
test.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
const relayDir=path.join(__dirname,'..','relay'),MIGRATION=fs.readdirSync(path.join(relayDir,'migrations')).filter(f=>f.endsWith('.sql')).sort().map(f=>fs.readFileSync(path.join(relayDir,'migrations',f),'utf8')).join('');
function d1(){const db=new DatabaseSync(':memory:');db.exec(MIGRATION);const stmt=(sql,args=[])=>({bind:(...a)=>stmt(sql,a),first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>({success:true,meta:{changes:Number(db.prepare(sql).run(...args).changes)}})});return {prepare:sql=>stmt(sql),raw:db};}
let mod;const relay=async()=>mod??=await import(pathToFileURL(path.join(relayDir,'src','worker.js')).href);
const ENV={DB:d1(),HASH_SALT:'salt',ADAPTER_ADMIN_TOKEN:'admin-token'};
/* fetch to the test relay is answered by the worker in this process; each player has an address */
let ip='1.1.1.1';const sent=[];
const relayFetch=async(url,init={})=>{const {handle}=await relay();sent.push({url:String(url),method:init.method||'GET',body:init.body});
 return handle(new Request(url,{method:init.method||'GET',headers:{'cf-connecting-ip':ip,...(init.headers||{})},body:init.body}),ENV,new Date());};
const realFetch=globalThis.fetch;globalThis.fetch=(url,init)=>new URL(String(url)).host==='relay.test'?relayFetch(url,init):realFetch(url,init);
test.after(()=>{globalThis.fetch=realFetch;});

/* our key: a PEM outside the repository, named by the environment, trusted by the app as services/profile-keys.json would be */
const feed=require('../services/auto-profile-feed.cjs'),tool=require('../tools/sign-game-memory.cjs'),profileTool=require('../tools/sign-profile.cjs');
const KEYDIR=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-memory-key-')),PEM=path.join(KEYDIR,'megulit-profile-m1.pem');
{const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');fs.writeFileSync(PEM,privateKey.export({format:'pem',type:'pkcs8'}));
 feed._trust([{id:'m1',alg:'ed25519',publicKey:publicKey.export({format:'der',type:'spki'}).toString('base64')}]);}
test.after(()=>{feed._trust(null);fs.rmSync(KEYDIR,{recursive:true,force:true});});
const TOOLENV={MEGULIT_PROFILE_KEY:PEM,MEGULIT_PROFILE_KEY_ID:'m1',MEGULIT_ADMIN_TOKEN:'admin-token'};
const OURS=profileTool.privateKey(TOOLENV),EVIL=crypto.generateKeyPairSync('ed25519').privateKey;

const memory=require('../core/game-memory.cjs'),done=require('../core/game-memory-complete.cjs'),job=require('../services/game-memory-job.cjs'),share=require('../services/game-memory-share.cjs');
/* a small script; its lines must never leave this PC */
const LINES=[],WHO=[];for(let i=0;i<30;i++){LINES.push('「春希、秘密の合言葉は青い鳥'+i+'だよね」');WHO.push('雪菜');LINES.push('「ああ、峰城大付属で会おう'+i+'」');WHO.push('春希');}
const INDEX={lines:LINES,who:WHO};
const PROFILE={schema:1,vndb:'v1234',title:{ja:'テスト'},characters:[{id:'c1',name:'雪菜',lines:30},{id:'c2',name:'春希',lines:30}],terms:[{id:'t1',ja:'峰城大付属',kind:'org',count:30}]};
const ANSWER=JSON.stringify({characters:[{id:'c1',zh:'雪菜',gender:'f',style:'温柔，句尾常带よね'},{id:'c2',zh:'春希',gender:'m',style:'简短'}],terms:[{id:'t1',zh:'峰城大附属'}]});
function player(name,{share:on=true,profile=PROFILE}={}){
 const root=path.join(tmp,name);memory.save(root,'g',memory.clean(profile,'g'));
 if(!on){fs.mkdirSync(path.join(root,'data','config'),{recursive:true});fs.writeFileSync(path.join(root,'data','config','library.json'),JSON.stringify({sharedAdaptation:false}));}
 const asked=[];
 const reader={root,workKey:'g',prefs:()=>({memoryComplete:true,provider:'deepseek',model:'deepseek-chat',apiKey:'k'}),translator:()=>({chat:async()=>{asked.push(1);return {text:ANSWER};}})};
 const complete=()=>job.complete(reader,{key:'g',exe:'',gameId:null},{prepareWith:async j=>done.prepare(memory.view(memory.load(j.root,j.key)),INDEX)});
 return {root,asked,complete,view:()=>memory.view(memory.load(root,'g'))};
}
const settle=()=>new Promise(r=>setTimeout(r,150));
const queued=key=>ENV.DB.raw.prepare('SELECT body FROM game_memory_submissions WHERE game_key=?').all(key).map(r=>JSON.parse(r.body));
const posts=()=>sent.filter(s=>s.method==='POST'&&/\/api\/game-memory\/submit/.test(s.url));

test('共享适配 off: the model completes the profile and nothing is sent',async()=>{
 ip='2.2.2.2';const p=player('off',{share:false}),before=posts().length;
 assert.ok(await p.complete());await settle();
 assert.equal(p.asked.length,1);assert.equal(p.view().characters.find(c=>c.name==='雪菜').zh,'雪菜');
 assert.equal(posts().length,before,'no upload');assert.equal(queued('v1234').length,0);
});

test('共享适配 on: the characters and terms go to the review queue, no line of the script, no path, no ids',async()=>{
 ip='3.3.3.3';const p=player('on');
 assert.ok(await p.complete());await settle();assert.equal(p.asked.length,1);
 const body=posts().at(-1).body,q=queued('v1234');assert.equal(q.length,1);
 for(const line of LINES)assert.ok(!body.includes(line)&&!body.includes(line.slice(1,10)),'a script line was sent');
 assert.ok(!body.includes(tmp.replace(/\\/g,'\\\\'))&&!/[A-Za-z]:\\\\|"(?:lines|samples|firstSeen|count|id|from|user|model)"/.test(body),body);
 assert.deepEqual(Object.keys(JSON.parse(body)).sort(),['characters','key','terms','version']);
 assert.deepEqual(q[0].characters.map(c=>[c.name,c.zh,c.gender]),[['雪菜','雪菜','f'],['春希','春希','m']]);
 assert.deepEqual(q[0].terms,[{ja:'峰城大付属',reading:'',zh:'峰城大附属',kind:'org'}]);
});

test('signed by us: another player of the game gets it, asks no model, and their own edit still wins',async()=>{
 const out=path.join(KEYDIR,'review'),list=await tool.pending('https://relay.test',out,{env:TOOLENV});
 assert.deepEqual(list.map(x=>[x.key,x.state]),[['v1234','draft']]);
 /* the reviewer corrects the draft by hand, then signs and hands it out */
 const draft=JSON.parse(fs.readFileSync(path.join(out,'v1234.draft.json'),'utf8'));assert.equal(draft.rev,1);
 draft.characters[1].zh='北原春希';
 const doc=tool.sign(draft,OURS,'m1');assert.equal(tool.check(doc),'ok');
 assert.deepEqual(await tool.upload('https://relay.test',doc,{env:TOOLENV}),{ok:true,key:'v1234',rev:1});
 assert.equal(queued('v1234').length,0,'the queue is cleared');
 ip='4.4.4.4';const p=player('second');memory.edit(p.root,'g','characters','c1',{zh:'小木曾雪菜'});
 const before=posts().length;
 assert.ok(await p.complete());await settle();
 assert.equal(p.asked.length,0,'no model asked');assert.equal(posts().length,before,'nothing uploaded back');
 const v=p.view(),zh=n=>v.characters.find(c=>c.name===n).zh;
 assert.equal(zh('春希'),'北原春希','from the shared profile');assert.equal(zh('雪菜'),'小木曾雪菜','the user\'s own edit wins');
 assert.equal(v.terms[0].zh,'峰城大附属');
 assert.equal(await p.complete(),null,'applied once per revision');assert.equal(p.asked.length,0);
});

test('a bad signature or a changed document counts as none: the model is asked as before',async()=>{
 const key='v555',draft=require('../core/game-memory-share.cjs').build({key,rev:1,characters:[{name:'雪菜',zh:'假名字'}],terms:[]});
 for(const [name,doc] of [['evil',tool.sign(draft,EVIL,'m1')],['changed',{...tool.sign(draft,OURS,'m1'),characters:[{name:'雪菜',reading:'',aliases:[],zh:'改过',gender:'',style:''}]}]]){
  ENV.DB.raw.prepare('DELETE FROM game_memory_signed WHERE game_key=?').run(key);
  ENV.DB.raw.prepare('INSERT INTO game_memory_signed(game_key,rev,body,updated_at) VALUES(?,?,?,?)').run(key,1,JSON.stringify(doc),1);
  ip='5.5.5.'+name.length;const p=player('bad-'+name,{share:false,profile:{...PROFILE,vndb:key}});
  assert.equal(await share.lookup(p.root,key),null,name);
  assert.ok(await p.complete());assert.equal(p.asked.length,1,name+': the model is asked');
  assert.notEqual(p.view().characters.find(c=>c.name==='雪菜').zh,'假名字');
 }
});

test('the relay: only our token reviews; an unsigned or older document is refused; a submission is cleaned',async()=>{
 const call=async(method,route,body,token)=>{const r=await relayFetch('https://relay.test'+route,{method,headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:body&&JSON.stringify(body)});return {status:r.status,body:await r.json()};};
 assert.equal((await call('GET','/api/game-memory/pending',null,'wrong')).status,401);
 const draft=require('../core/game-memory-share.cjs').build({key:'v1234',rev:1,characters:[{name:'雪菜',zh:'雪菜'}],terms:[]});
 assert.equal((await call('POST','/api/game-memory/signed',{doc:draft},'admin-token')).status,422,'unsigned');
 assert.equal((await call('POST','/api/game-memory/signed',{doc:tool.sign(draft,OURS,'m1')},'admin-token')).status,409,'not above rev 1');
 assert.equal((await call('GET','/api/game-memory?key=v9')).status,404);
 assert.equal((await call('GET','/api/game-memory?key=../x')).status,400);
 ip='6.6.6.6';
 assert.equal((await call('POST','/api/game-memory/submit',{version:1,key:'v42',characters:[{name:'雪菜',zh:'雪菜',lines:9,note:'x'},{name:'C:\\Users\\x',zh:'y'}],terms:[{ja:'台詞',zh:''}]})).status,202);
 assert.deepEqual(queued('v42'),[{characters:[{name:'雪菜',reading:'',aliases:[],zh:'雪菜',gender:'',style:''}],terms:[]}]);
 assert.equal((await call('POST','/api/game-memory/submit',{version:1,key:'v42',characters:[],terms:[]})).status,400,'nothing to share');
});
