// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-10 the game profile's Chinese names from Bangumi (core/bangumi.cjs cast / workCast, core/game-memory-build.cjs
   chineseNames): the characters Bangumi lists for the matched work fill the empty zh of the profile's characters, never over the
   model's or the user's; a character with a Chinese name is not asked about its name again. No network: Bangumi answers are fixtures
   (validation/fixtures/bangumi, the Summer Pockets entry), everything in a temporary MEGULIT_ROOT. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const tmp=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-memory-bangumi-'));
process.env.MEGULIT_ROOT=path.join(tmp,'root');process.env.MEGULIT_WORK=path.join(tmp,'work');
test.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
const bangumi=require('../core/bangumi.cjs'),memory=require('../core/game-memory.cjs'),{build}=require('../core/game-memory-build.cjs');
const done=require('../core/game-memory-complete.cjs'),job=require('../services/game-memory-job.cjs');
const fixture=name=>JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures','bangumi',name),'utf8'));
const reply=(status,body)=>({ok:status>=200&&status<300,status,json:async()=>body});
/* Bangumi as the fixtures answer it: the search finds Summer Pockets, the legacy subject lists its cast; `r18` answers the subject
   the way Bangumi answers an R18 work without a token */
function bangumiSite({r18=false,down=false}={}){
 const asked=[];
 const fetcher=async url=>{asked.push(url);if(down)throw Error('offline');
  if(/\/search\/subject\//.test(url))return reply(200,fixture('search-sp.json'));
  if(/\/v0\/subjects\//.test(url))return reply(404,{});
  if(/\/subject\/200763\?responseGroup=large/.test(url))return reply(200,r18?{request:'/subject/200763',code:404,error:'Not Found'}:fixture('legacy-subject-200763.json'));
  return reply(404,{});};
 return {fetcher,asked};
}

/* a small script: しろは and 蒼 speak; 羽依里 is the one Bangumi does not list in this script */
function script(){const lines=[],who=[];for(let i=0;i<8;i++){lines.push('「暑いね'+i+'」');who.push('しろは');lines.push('「蒼だよ'+i+'」');who.push('蒼');lines.push('「行こう'+i+'」');who.push('のみき');}return {lines,who};}
const VNDB=[{id:'c1',name:'Shiroha Naruse',original:'鳴瀬 しろは',aliases:['しろは'],sex:'f'},{id:'c2',name:'Ao Sorakado',original:'空門 蒼',aliases:['蒼'],sex:'f'},{id:'c3',name:'Nomiki Nomura',original:'野村 美希',aliases:['のみき'],sex:'f'}];

test('the cast: Chinese name and Japanese aliases from the legacy subject answer; nothing for an R18 work',async()=>{
 bangumi._reset();
 const cast=await bangumi.cast('200763',{fetcher:bangumiSite().fetcher,gap:0});
 assert.equal(cast.length,5);
 const shiroha=cast.find(c=>c.name==='鳴瀬しろは');
 assert.equal(shiroha.nameCn,'鸣濑白羽');assert.ok(shiroha.aliases.includes('鳴瀬 しろは'));
 assert.ok(!cast.some(c=>c.aliases.some(a=>/^[\x00-\x7f]+$/.test(a))),'no romaji');
 assert.deepEqual(await bangumi.cast('200763',{fetcher:bangumiSite({r18:true}).fetcher,gap:0}),[]);
});

test('the cast is cached like the VNDB names: a week when found, a day when not, the old answer when Bangumi is down',async()=>{
 bangumi._reset();
 const folder=path.join(tmp,'cast-cache'),key=bangumi.castKey('v20424',['Summer Pockets']);assert.equal(key,'v20424');
 const site=bangumiSite();
 const got=await bangumi.workCast(['Summer Pockets'],{folder,key,fetcher:site.fetcher,gap:0,now:1000});
 assert.equal(got.find(c=>c.name==='空門蒼').nameCn,'空门苍');assert.equal(bangumi.cachedCast(folder,key).subject,'200763');
 const n=site.asked.length;
 await bangumi.workCast(['Summer Pockets'],{folder,key,fetcher:site.fetcher,gap:0,now:1000+6*24*3600e3});
 assert.equal(site.asked.length,n,'within a week Bangumi is not asked again');
 const down=bangumiSite({down:true});
 assert.equal((await bangumi.workCast(['Summer Pockets'],{folder,key,fetcher:down.fetcher,gap:0,now:1000+8*24*3600e3})).length,5,'offline: the old cast stays');
 /* an R18 work: no cast, asked again after a day */
 const k2=bangumi.castKey('',['Summer Pockets']);assert.match(k2,/^t-[0-9a-f]{16}$/);
 const r18=bangumiSite({r18:true});
 assert.deepEqual(await bangumi.workCast(['Summer Pockets'],{folder,key:k2,fetcher:r18.fetcher,gap:0,now:5000}),[]);
 const m=r18.asked.length;await bangumi.workCast(['Summer Pockets'],{folder,key:k2,fetcher:r18.fetcher,gap:0,now:5000+3600e3});assert.equal(r18.asked.length,m);
 await bangumi.workCast(['Summer Pockets'],{folder,key:k2,fetcher:r18.fetcher,gap:0,now:5000+25*3600e3});assert.ok(r18.asked.length>m,'asked again after a day');
});

test('build: Bangumi fills the empty Chinese name by full name or alias; without Bangumi the profile is as before',()=>{
 const cast=fixture('legacy-subject-200763.json').crt.map(c=>({name:c.name,nameCn:c.name_cn,aliases:[]}));
 const without=build({...script(),vndbCharacters:VNDB}),with_=build({...script(),vndbCharacters:VNDB,bangumiCharacters:cast});
 const by=(p,id)=>p.characters.find(c=>c.id===id);
 assert.equal(by(with_,'vndb:c1').zh,'鸣濑白羽');assert.equal(by(with_,'vndb:c1').from.zh,'bangumi');
 assert.equal(by(with_,'vndb:c2').zh,'空门苍','鳴瀬 しろは and 空門 蒼 match without the space');
 assert.equal(by(with_,'vndb:c3').zh,'','not in the cast: left empty');
 assert.deepEqual(without,build({...script(),vndbCharacters:VNDB,bangumiCharacters:[]}));
 assert.ok(without.characters.every(c=>c.zh===''&&!c.from.zh),'no Bangumi: no Chinese names');
 /* a form two Bangumi characters share decides nothing */
 const twice=build({...script(),vndbCharacters:VNDB,bangumiCharacters:[{name:'空門 蒼',nameCn:'空门苍'},{name:'X',nameCn:'某',aliases:['空門蒼']}]});
 assert.equal(by(twice,'vndb:c2').zh,'');
});

test('the job: the cached cast reaches the profile, never over the model\'s or the user\'s Chinese name, and no cast adds no rebuild',()=>{
 /* a stored script that names the three (services/original-text.cjs, as the reader stores it) */
 const ot=require('../services/original-text.cjs'),game=path.join(tmp,'job-game'),root=path.join(tmp,'job','data'),key='sp';fs.mkdirSync(game,{recursive:true});
 const lines=['鳴瀬しろはが来た。','空門蒼が来た。','野村美希が来た。'];fs.writeFileSync(path.join(game,'first.ks'),'*start\r\n'+lines.map(l=>l+'[p]\r\n').join('')+'@s\r\n');fs.writeFileSync(path.join(game,'game.exe'),'MZ');
 const exe=path.join(game,'game.exe');assert.equal(ot.scanRunning(root,'1',exe).status,'native-japanese');
 fs.mkdirSync(path.join(root,'cache','vndb-names'),{recursive:true});
 fs.writeFileSync(path.join(root,'cache','vndb-names','v20424.json'),JSON.stringify({characters:VNDB}));
 const run=now=>job.runNow({root,key,exe,gameId:'1',vndbId:'v20424',titles:['Summer Pockets'],now});
 const first=run(10);assert.equal(first.characters.length,3);
 assert.ok(first.characters.every(c=>c.zh===''));assert.equal(first.sources.build.bangumi,undefined,'no cast: the stamp is as before');
 /* the model named 蒼, the user named のみき */
 const stored=memory.load(root,key);stored.characters.find(c=>c.id==='vndb:c2').model={zh:'苍（模型）',by:'m',at:1};memory.save(root,key,stored);
 memory.edit(root,key,'characters','vndb:c3',{zh:'野村美希（用户）'});
 const dir=path.join(root,'cache','bangumi-names');fs.mkdirSync(dir,{recursive:true});
 const cast=fixture('legacy-subject-200763.json').crt.map(c=>({name:c.name,nameCn:c.name_cn,aliases:[]}));cast.push({name:'野村美希',nameCn:'野村美希',aliases:[]});
 fs.writeFileSync(path.join(dir,'v20424.json'),JSON.stringify({at:20,subject:'200763',characters:cast}));
 const second=run(30);
 assert.equal(second.updatedAt,30,'the cast arriving rebuilds the profile');
 const view=memory.view(memory.load(root,key)),zh=id=>view.characters.find(c=>c.id===id).zh;
 assert.equal(zh('vndb:c1'),'鸣濑白羽','empty: filled from Bangumi');
 assert.equal(zh('vndb:c2'),'苍（模型）','the model\'s name stays');
 assert.equal(zh('vndb:c3'),'野村美希（用户）','the user\'s name stays');
 assert.equal(run(40).updatedAt,30,'same cast: no rebuild');
});

test('completion: a character with a Chinese name is not asked for one, and its name is kept',()=>{
 const root=path.join(tmp,'complete'),key='c';
 memory.save(root,key,memory.merge(memory.load(root,key),{...build({...script(),vndbCharacters:VNDB,bangumiCharacters:[{name:'鳴瀬しろは',nameCn:'鸣濑白羽'}]}),key,updatedAt:1}));
 const s=memory.load(root,key);s.characters.find(c=>c.id==='vndb:c2').model={zh:'苍',by:'m',at:1};memory.save(root,key,s);
 const prep=done.prepare(memory.view(memory.load(root,key)),script());
 const ask=Object.fromEntries(prep.characters.map(c=>[c.id,c]));
 assert.equal(ask['vndb:c1'].named,true);assert.equal(ask['vndb:c2'].named,true);assert.equal(ask['vndb:c3'].named,undefined);
 assert.match(JSON.parse(done.messages(prep)[1].content).instruction,/标了 named 的角色不写 zh/);
 assert.match(JSON.parse(done.messages(prep,{lang:'en'})[1].content).instruction,/marked named leave zh out/);
 const r=done.parse(JSON.stringify({characters:[{id:'vndb:c1',zh:'白羽',style:'安静'},{id:'vndb:c2',zh:'苍2',style:'活泼'},{id:'vndb:c3',zh:'美希',style:'认真'}]}),prep);
 assert.deepEqual(r.characters.map(c=>c.zh),['','','美希'],'a name for a named character is dropped');
 done.apply(root,key,r,{by:'m2',now:2});
 const view=memory.view(memory.load(root,key)),zh=id=>view.characters.find(c=>c.id===id).zh;
 assert.equal(zh('vndb:c1'),'鸣濑白羽');assert.equal(zh('vndb:c2'),'苍','the earlier model name stays');assert.equal(zh('vndb:c3'),'美希');
 assert.equal(view.characters.find(c=>c.id==='vndb:c1').style,'安静','the other fields as before');
});
