// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Property tests of the settings store and its one-time migrations (docs/bug-ledger.md, docs/assumptions-audit.md「设置存储与迁移」):
   - #1985 (「Hook 模式」 removed: read / off move to embed once), f9832f058 (fonts follow the game's), #1672 (MS Gothic → Noto
     Sans JP), #1353 (round furigana → Noto Sans JP) and 44e826749 (wait markers off once): each migration, run twice, changes nothing the second time, keeps
     every key it does not own (in the global settings, the text preset and every work's saved Alt+T settings and history), and
     leaves a file it cannot read as it was;
   - E451 (Issue 119: Japanese size changes did not take effect) and 637a9c7ca (old saves of the global size follow Settings):
     a value the settings page saves for any field of any scope reads back as saved (numbers clamped
     to the field's range), and saving the form as read changes nothing (the page saves the whole form on every change).
   The settings are written to a temporary MEGULIT_ROOT whose path has spaces and Japanese in it.
   Two counterexamples are kept as skipped tests until their fix (assumptions audit「设置存储与迁移」5 and 6). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {check,gen}=require('./helpers/prop.cjs');
const {Settings}=require('../services/settings.cjs');
const {fields,groups}=require('../services/settings-schema.cjs');
const gameStyle=require('../core/game-style.js');

const getPath=(o,k)=>k.split('.').reduce((v,p)=>v?.[p],o);
function withRoot(fn){const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit prop 設定 '));const old=process.env.MEGULIT_ROOT;process.env.MEGULIT_ROOT=root;
 try{return fn(root);}finally{if(old===undefined)delete process.env.MEGULIT_ROOT;else process.env.MEGULIT_ROOT=old;fs.rmSync(root,{recursive:true,force:true});}}
/* the session file a game writes on its first run (core/gal-native.cjs: the cleaned preferences) */
const seedSession=root=>{const dir=path.join(root,'data','config');fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'gal-preferences.json'),JSON.stringify(gameStyle.clean({})));};

/* ---- save / read ---- */
/* fields whose stored value is not the typed one by design: '' in a URL / deck / model / path means the default, a path is
   kept only when it exists, a colour the page offers is #rrggbb (assumptions audit 4) */
const roundTrips=f=>!f.readOnly&&!/(Url|Path)$/.test(f.key)&&f.type!=='multiline';
function valueOf(f,x,b){
 if(f.type==='boolean')return b;
 if(f.type==='number'){const lo=f.min??0,hi=f.max??lo+100,n=lo+(hi-lo)*x/1000;return typeof f.step==='number'&&f.step!==1?Number((Math.round(n/f.step)*f.step).toFixed(4)):f.step===undefined||f.step===1?Math.round(n):Number(n.toFixed(2));}
 if(f.type==='select'){const o=f.options.filter(o=>!o.hidden);return o[x%o.length].value;}
 if(f.type==='color')return '#'+(x*16777).toString(16).padStart(6,'0').slice(0,6);
 /* an Azure region is [a-z0-9-] (core/preferences.cjs drops anything else: assumptions audit 4) */
 if(f.key==='region')return ['eastasia','japaneast',''][x%3];
 return ['abc','日本語 テキスト','Megu'][x%3];}
const formGen=gen.tuple(gen.int(0,groups.length-1),gen.array(gen.tuple(gen.int(0,400),gen.int(0,1000),gen.bool()),{min:1,max:12}));
const formOf=([g,list])=>{const scope=groups[g].id,own=fields.filter(f=>f.scope===scope&&roundTrips(f));if(!own.length)return null;
 const values={};for(const [i,x,b] of list){const f=own[i%own.length];values[f.key]=valueOf(f,x,b);}return {scope,values,own};};

test('E451 637a9c7ca: a value saved for any field reads back as saved, and saving the form as read changes nothing', () => {
 check('save/read',formGen,input=>{const form=formOf(input);if(!form)return;
  withRoot(root=>{seedSession(root);const s=new Settings(root);
   s.save({scope:form.scope,values:form.values});const back=s.read(form.scope);
   for(const [k,v] of Object.entries(form.values))assert.deepEqual(getPath(back,k),v,`${form.scope}.${k}`);
   const whole=Object.fromEntries(form.own.map(f=>[f.key,getPath(back,f.key)]).filter(([,v])=>v!==undefined));
   s.save({scope:form.scope,values:whole});const again=s.read(form.scope);
   for(const f of form.own)assert.deepEqual(getPath(again,f.key),getPath(back,f.key),`saving the form again moved ${form.scope}.${f.key}`);});
 },{seed:451,runs:80});
});

/* ---- the one-time migrations ---- */
const MIGRATIONS=[
 ['f9832f058 fonts follow the game',require('../services/font-follow-migration.cjs'),p=>p.japaneseFontSource==='game'],
 ['#1985 hookProfile read/off → embed',require('../services/hook-profile-migration.cjs'),p=>!['read','off'].includes(p.hookProfile)],
 ['#1672 japanese font MS Gothic → Noto Sans JP',require('../services/japanese-font-migration.cjs'),p=>p.japaneseFont!=='originalGothic'||p.japaneseFontSource==='user'],
 ['#1353 ruby font round → Noto Sans JP',require('../services/ruby-font-migration.cjs'),p=>p.rubyFont!=='round'],
 ['44e826749 wait markers off',require('../services/wait-marker-migration.cjs'),p=>p.hideWaitMarker===false&&p.relocateWaitMarker===false],
];
const OWNED=new Set(['japaneseFont','japaneseFontSource','hookProfile','rubyFont','hideWaitMarker','relocateWaitMarker']);
const prefsGen=gen.record({
 japaneseFont:gen.oneOf([undefined,'originalGothic','notoSansJP','originalMincho','game:0123456789','engine:MS UI Gothic','yuGothic']),
 japaneseFontSource:gen.oneOf([undefined,'user','game','']),
 hookProfile:gen.oneOf([undefined,'read','off','embed','euphoria474']),
 rubyFont:gen.oneOf([undefined,'round','notoSansJP','mincho']),
 hideWaitMarker:gen.oneOf([undefined,true,false]),relocateWaitMarker:gen.oneOf([undefined,true,false]),
 other:gen.string(['ascii','kana'],{max:6}),size:gen.int(14,60)});
const clean=p=>Object.fromEntries(Object.entries(p).filter(([,v])=>v!==undefined));
const profilesGen=gen.array(gen.tuple(prefsGen,gen.array(prefsGen,{max:3}),gen.int(0,3)),{max:4});
function profilesDoc(list){const entries={};list.forEach(([prefs,history,shape],i)=>{const id=String(i).repeat(64).slice(0,64);
 /* shape 3: a damaged entry the migrations must step over */
 entries[id]=shape===3?'broken':{prefs:shape===2?'not an object':clean(prefs),history:shape===1?'none':history.map((h,k)=>({id:String(k),prefs:clean(h)})),savedAt:1000+i,note:'keep'};});
 return {version:1,entries,extra:{keep:true}};}
const without=(o,keys)=>JSON.parse(JSON.stringify(o,(k,v)=>keys.has(k)?undefined:v));

for(const [name,mod,done] of MIGRATIONS){
 test(`${name}: runs once, keeps every key it does not own, leaves an unreadable file alone`, () => {
  check(name,gen.tuple(prefsGen,prefsGen,profilesGen,gen.int(0,3)),([global,preset,profiles,damage])=>withRoot(root=>{
   const dir=path.join(root,'data','config');fs.mkdirSync(dir,{recursive:true});
   const files={'gal-preferences.json':clean(global),'text-defaults.json':clean(preset),'game-style-profiles.json':profilesDoc(profiles)};
   for(const [f,v] of Object.entries(files))fs.writeFileSync(path.join(dir,f),JSON.stringify(v));
   /* damage 1-3: one file the migration cannot read (not JSON, an array, null) */
   const broken=damage?Object.keys(files)[damage-1]:null;if(broken)fs.writeFileSync(path.join(dir,broken),['{not json',' [1,2]','null'][damage-1]);
   const bytes=f=>fs.readFileSync(path.join(dir,f),'utf8');const brokenBytes=broken&&bytes(broken);
   mod.migrateFiles(dir);
   const after=Object.fromEntries(Object.keys(files).map(f=>[f,bytes(f)]));
   if(broken)assert.equal(after[broken],brokenBytes,'an unreadable file was rewritten');
   /* the wait-marker run gives a work whose saved prefs are not an object the two keys it owns (by design) */
   const expect=f=>name.startsWith('44e826749')&&f==='game-style-profiles.json'?JSON.parse(JSON.stringify(files[f],(k,v)=>k==='prefs'&&(!v||typeof v!=='object')?{}:v)):files[f];
   for(const f of Object.keys(files)){if(f===broken)continue;const now=JSON.parse(after[f]);
    assert.deepEqual(without(now,OWNED),without(expect(f),OWNED),`${f}: a key the migration does not own changed`);}
   if(broken!=='gal-preferences.json')assert.ok(done(JSON.parse(after['gal-preferences.json'])),'the global settings were not migrated');
   const second=mod.migrateFiles(dir);
   assert.equal(second.global,false);assert.equal(second.profiles,0);assert.ok(!second.preset);
   for(const f of Object.keys(files))assert.equal(bytes(f),after[f],`${f} rewritten by a second run`);
  }),{seed:1985,runs:120});
 });
}

/* ---- counterexamples, skipped until the fix ---- */
test('fresh install: saving the text settings twice does not move the furigana and the line gap', {skip:'反例待修（审计「设置存储与迁移」5）：没有 gal-preferences.json 时，文字预设每存一次，rubyOffsetY +3、gap -8'}, () => {
 withRoot(root=>{const s=new Settings(root);let v={rubyOffsetY:5,gap:4,japaneseSize:40};
  for(let i=0;i<3;i++){s.save({scope:'text',values:v});const b=s.read('text');assert.deepEqual({rubyOffsetY:b.rubyOffsetY,gap:b.gap},{rubyOffsetY:5,gap:4},`save ${i+1}`);v={rubyOffsetY:b.rubyOffsetY,gap:b.gap,japaneseSize:b.japaneseSize};}});
});
test('a settings file saved with a UTF-8 BOM reads as written and keeps its values on the next save', {skip:'反例待修（审计「设置存储与迁移」6）：services/store.cjs readJSON 不去 BOM，带 BOM 的设置文件读成空，下一次保存覆盖掉其余值'}, () => {
 withRoot(root=>{const s=new Settings(root);const file=path.join(root,'data','config','native-preferences.json');
  fs.writeFileSync(file,'﻿'+JSON.stringify({lookupEnabled:false,keepMe:'yes'}));
  assert.equal(s.read('lookup').lookupEnabled,false);
  s.save({scope:'lookup',values:{}});assert.equal(JSON.parse(fs.readFileSync(file,'utf8').replace(/^﻿/,'')).keepMe,'yes');});
});
