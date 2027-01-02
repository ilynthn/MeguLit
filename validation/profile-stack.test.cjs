// SPDX-License-Identifier: GPL-3.0-or-later
// 2026-11-21 one diff system (docs/diff-layers.md): one value-domain table (core/profiles/domains.cjs), one exe key (the full
// SHA-256), one layer order core <- engine <- game <- shared <- auto <- official <- stepdown, and the engineTrial keys HookBridge
// reads. The signed documents and the relay are covered by auto-profile-relay.test.cjs and self-check-gate.test.cjs.
'use strict';
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const Profiles=require('../core/profiles/index.cjs'),Domains=require('../core/profiles/domains.cjs');
const root=path.join(__dirname,'..'),HASH='ab'.repeat(32);

test('every kernel key has a value domain, at any depth; a bad key or value is listed',()=>{
 const D=require('../core/profiles/defaults.cjs');assert.deepEqual(Domains.leaves(D).filter(k=>!Domains.DOMAINS[k]),[]);assert.deepEqual(Object.keys(Domains.DOMAINS).filter(k=>!Domains.leaves(D).includes(k)),[]);
 assert.deepEqual(Domains.clean({hide:{engineTrial:{enabled:false,unconfirmedLines:3}}}),{value:{hide:{engineTrial:{enabled:false,unconfirmedLines:3}}},rejected:[]});
 for(const [bad,key] of [[{hide:{engineTrial:{clickMs:1.5}}},'hide.engineTrial.clickMs'],[{hide:{engineTrial:{nope:1}}},'hide.engineTrial.nope'],[{page:{holdMs:-1}},'page.holdMs'],[{choice:{filters:['(a+)+$']}},'choice.filters'],[{nope:{a:1}},'nope.a']])
  assert.deepEqual(Domains.clean(bad).rejected,[key]);
});

test('layers stack in one order, the local step-down last; a layer with a bad key is left out whole',()=>{
 const input={exe:'D:/g/Unknown.exe',engine:'kirikiri',exeSha256:HASH,shared:{page:{holdMs:1,flowPage:true}},auto:{page:{holdMs:2}},official:{page:{holdMs:3}},stepDown:{hide:{textEffectsRead:true}}};
 const p=Profiles.profileFor(input);
 assert.equal(p.layers,'core+engine+shared+auto+official+stepdown');assert.equal(p.page.holdMs,3);assert.equal(p.page.flowPage,true);assert.equal(p.hide.textEffectsRead,true);
 assert.match(Profiles.traceLine(p),/^profile auto-[0-9a-f]{10} match=engine exe=abababab layers=core\+engine\+shared\+auto\+official\+stepdown engine=kirikiri/);
 const q=Profiles.profileFor({...input,official:{page:{holdMs:3,bogus:1}}});assert.equal(q.layers,'core+engine+shared+auto+stepdown');assert.equal(q.page.holdMs,2);assert.match(q.rejected,/official: page\.bogus/);
 assert.equal(Profiles.profileFor({}).exeSha256,'');assert.match(Profiles.traceLine(Profiles.profileFor({exe:'D:/x/a.exe'})),/ exe=- /);
 assert.ok(Profiles.matchScore({match:{exeSha256:[HASH]}},{exe:'D:/x/renamed.exe',exeSha256:HASH}).score>=10,'a repo game file may name its versions by hash');
});

/* 2026-12-22 `uncalibrated` in core/profiles/engines/<engine>.cjs: what the engine file advises for a game nobody calibrated. It is a
   layer of its own right over the engine diff, so a seed, a downloaded or local diff and the player's switches all win over it. */
test('engine-uncalibrated: only a game nobody calibrated gets the advice; a game with a seed of any status, a seed version, a relay diff, and every other engine run as before',()=>{
 const D=require('../core/profiles/defaults.cjs'),advice=require('../core/profiles/engines/kirikiri.cjs').uncalibrated,/* a key it says false to is one of the generic part this engine does without (placement.calibrateThenHide) */keys=Domains.leaves(advice).filter(k=>Profiles.get(advice,k,null)!==false);
 const has=p=>p.layers.split('+').includes('engine-uncalibrated');
 assert.ok(keys.length>0);
 for(const k of keys){assert.equal(Profiles.get(advice,k,null),true,k);assert.equal(Profiles.get(D,k,null),false,k+': left out, the kernel keeps the old behaviour');}
 const bare=Profiles.profileFor({engine:'kirikiri',exe:'D:/g/Unknown.exe'});
 assert.equal(bare.layers,'core+engine+engine-uncalibrated');for(const k of keys)assert.equal(Profiles.get(bare,k,null),true,k);
 /* a seed of its own: none of it, unless that seed sets a key itself */
 for(const exe of ['D:/g/SenrenBanka.exe','D:/g/fata_jp.exe']){
  const p=Profiles.profileFor({engine:'KiriKiri',exe});assert.match(p.seedStatus,/^(verified|owner-ok)$/,exe);assert.equal(has(p),false,exe+' '+p.layers);
  for(const k of keys)if(!Object.hasOwn(p.application.values,k))assert.equal(Profiles.get(p,k,null),false,exe+' '+k);
 }
 /* a skeleton seed pins what its build was measured with: it is calibrated, the advice stays out */
 const skeletons=Profiles.games().filter(g=>g.seed&&g.status==='skeleton'&&Profiles.engineId(g.engine)==='kirikiri'&&g.match?.exeSha256?.[0]&&g.match?.exe?.[0]);
 assert.ok(skeletons.length,'KiriKiri skeleton seeds in The Seed');
 for(const g of skeletons){const p=Profiles.profileFor({engine:'kirikiri',exe:'D:/g/'+g.match.exe[0],exeSha256:g.match.exeSha256[0]});assert.ok(p.seedStatus,g.key);assert.equal(has(p),false,g.key+' '+p.layers);}
 /* a seed version file that names the exe, though no game file matched it */
 const version=[...require('../core/profiles/seed.cjs').seeds().versions.keys()][0];assert.ok(version);
 assert.equal(has(Profiles.profileFor({engine:'kirikiri',exe:'D:/g/renamed.exe',exeSha256:version,title:'x'})),false,'seed version');
 /* a diff somebody made for this game, from the relay or verified here by a build before the advice */
 for(const field of ['sharedGame','shared','officialGame','official','verifiedLocal'])
  assert.equal(has(Profiles.profileFor({engine:'kirikiri',exe:'D:/g/Unknown.exe',[field]:{page:{holdMs:5}}})),false,field);
 /* a calibration verified here that was measured over the advice (its record's base) stays over it: else the second play of a game
    no seed knows lost its in-place display (validation/uncalibrated-calibration.test.cjs) */
 assert.equal(Profiles.profileFor({engine:'kirikiri',exe:'D:/g/Unknown.exe',verifiedLocal:{page:{holdMs:5}},verifiedLocalBase:'engine-uncalibrated'}).layers,'core+engine+engine-uncalibrated+verified-local');
 /* a relay diff left out for a bad key says nothing about this game */
 assert.equal(has(Profiles.profileFor({engine:'kirikiri',exe:'D:/g/Unknown.exe',official:{page:{bogus:1}}})),true,'rejected official');
 /* this PC's first-play calibration and the player's switches are made over the advice and stay over it */
 assert.equal(Profiles.profileFor({engine:'kirikiri',exe:'D:/g/Unknown.exe',auto:{page:{holdMs:5}}}).layers,'core+engine+engine-uncalibrated+auto');
 /* 2026-12-23 an engine whose file gives no advice gets the part every engine gets (core/profiles/uncalibrated.cjs) and nothing else */
 const every=require('../core/profiles/uncalibrated.cjs'),generic=Domains.leaves(every);assert.ok(generic.length>0);
 for(const k of generic)assert.ok([false,0].includes(Profiles.get(D,k,null)),k+': left out, the kernel keeps the old behaviour');
 for(const file of fs.readdirSync(Profiles.ENGINE_DIR).filter(f=>f.endsWith('.cjs'))){
  const e=require(path.join(Profiles.ENGINE_DIR,file));if(e.parent)continue; /* a framework or component inside that engine, found by the program (unityComponent below) */
  const p=Profiles.profileFor({engine:e.engine,exe:'D:/g/Unknown.exe'});assert.equal(has(p),true,e.engine);
  /* an engine file may leave a part of it out */const said=k=>Profiles.get(e.uncalibrated||{},k,null);
  for(const k of generic)assert.equal(Profiles.get(p,k,null),said(k)??Profiles.get(every,k,null),e.engine+' '+k);
  if(!Domains.leaves(e.uncalibrated||{}).some(k=>!generic.includes(k))){const known=require('./helpers/kirikiri-seeded.cjs').seededFor(e.engine,{exe:'D:/g/Unknown.exe'});for(const k of Domains.leaves(D))if(!generic.includes(k))assert.deepEqual(Profiles.get(p,k,null),Profiles.get(known,k,null),e.engine+' '+k);}
 }
 assert.equal(has(Profiles.profileFor({})),false);
 /* any later layer wins, key by key */
 const mine=Profiles.profileFor({engine:'kirikiri',exe:'D:/g/Unknown.exe',user:{hide:{giveBack:false}}});
 assert.equal(mine.layers,'core+engine+engine-uncalibrated+user');assert.equal(mine.hide.giveBack,false);assert.equal(mine.hide.engineAlone,true);
});

test('self-check-live hands the four outside layers to profileFor from the stored record and the relay answer',()=>{
 const {inputOf}=require('../services/self-check-live.cjs');const K=HASH;
 const a=inputOf({key:K,input:{exe:'a.exe'},stored:{source:'calibration',settings:{page:{holdMs:2}}},shared:{version:{source:'official',settings:{page:{holdMs:3}}},game:null}});
 assert.deepEqual([a.exeSha256,a.auto,a.official,a.shared,a.stepDown],[HASH,{page:{holdMs:2}},{page:{holdMs:3}},undefined,undefined]);
 const b=inputOf({key:K,input:{exe:'a.exe',official:{x:1}},stored:{source:'gate',settings:{hide:{textEffectsRead:true}}},shared:{version:{source:'auto',settings:{page:{holdMs:1}}},game:null}});
 assert.deepEqual([b.stepDown,b.shared,b.official,b.auto],[{hide:{textEffectsRead:true}},{page:{holdMs:1}},undefined,undefined]);
 assert.equal(Profiles.profileFor(b).layers,'core+shared+stepdown');
});

test('one exe key: the full SHA-256, remembered by path, size and mtime',async()=>{
 const ap=require('../core/auto-profile.cjs'),gd=require('../core/game-diff.cjs');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-key-')),exe=path.join(dir,'Game.exe');fs.writeFileSync(exe,'MZ-1');
 const k=await ap.exeKey(dir,exe);assert.equal(k,crypto.createHash('sha256').update('MZ-1').digest('hex'));assert.ok(ap.KEY.test(k)&&gd.KEY.test(k));assert.equal(ap.exeKeySync(dir,exe),k);
 assert.equal(require('../services/auto-profile-feed.cjs').dir(dir),path.join(dir,'data','The Seed'));
 assert.ok(fs.readFileSync(path.join(root,'relay/src/auto-profile.js'),'utf8').includes(String.raw`game-profile\/([0-9a-f]{64})`),'the relay route takes the full SHA-256');
});

test('HookBridge gets hide.engineTrial: env at spawn, a message when it changes, the kernel rule when unset',t=>{
 const {HookNative}=require('../core/hook-native.cjs');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-bridge-'));const h=new HookNative({native:dir,hook:dir,logs:dir},()=>{});h.trace=()=>{};
 assert.deepEqual(h.bridgeProfile(),{engineTrial:{}});
 const sent=[];h.process={stdin:{writable:true,write:l=>sent.push(JSON.parse(l))}};
 h.setProfile(Profiles.profileFor({exe:'D:/g/SenrenBanka.exe',official:{hide:{engineTrial:{enabled:false}}}}));
 assert.deepEqual(sent.at(-1),{type:'profile',engineTrial:{enabled:false},engineRetrial:true});const n=sent.length;
 h.setProfile(Profiles.profileFor({exe:'D:/g/SenrenBanka.exe',official:{hide:{engineTrial:{enabled:false}}}}));assert.equal(sent.length,n,'unchanged: not sent again');
 /* the bridge HookNative really spawns carries the profile in MEGULIT_PROFILE */
 const bridge=require('./helpers/hook-bridge-start.cjs').hookBridge(t,fs.mkdtempSync(path.join(os.tmpdir(),'megulit-bridge-')));
 bridge.h.trace=()=>{};bridge.h.setProfile(Profiles.profileFor({exe:'D:/g/SenrenBanka.exe',official:{hide:{engineTrial:{enabled:false}}}}));
 bridge.start('SenrenBanka');assert.deepEqual(JSON.parse(bridge.spawned[0].env.MEGULIT_PROFILE),{engineTrial:{enabled:false},engineRetrial:true});
 const cs=fs.readFileSync(path.join(root,'native/HookBridge.cs'),'utf8');
 for(const re of [/type=="profile"\)\{ApplyProfile\(d\);\}/,/ProfileFromEnv\(\);IntPtr module/,/\+\+EngineUnconfirmed>=ProfileUnconfirmed/,/TotalMilliseconds<ProfileClickMs/,/if\(ProfileTrial==0\)return false;/,/if\(!ProfileSelfTest\(\)\)/])assert.match(cs,re);
});
