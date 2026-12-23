// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* rc/1.4.23-engines: every engine-draw hook is off by default and goes on only when the game's seed asks for it
   (draw.roles -> MeguLit's control file %TEMP%\MeguLit\draw\<pid>.txt says roles=1). Pinned on both sides:
   - native: in each engine-draw runtime (GDI draw sites, YU-RIS, SiglusEngine, MAGES, CatSystem2, BGI) MinHook is only created /
     enabled inside Install() (or a helper only Install() calls), Install() is only called right behind the roles=1 check,
     and Arm() (run at engine detection in every game) never hooks;
   - kernel: the default profile has draw.roles / draw.embed off, its control text says roles=0, an EngineDraw with nothing
     on writes no control file at all;
   - seeds: no game's seed turns draw.roles / draw.embed on except the ones listed here (none yet: the owner turns them on
     per game after a live check). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),hook=path.join(root,'native','megulithook');
const RUNTIMES=['DrawSites.h','YurisDraw.h','SiglusDraw.h','MagesDraw.h','CS2Draw.h','BgiDraw.h','MajiroDraw.h','RealliveDraw.h'];
const SEEDS_ON=[]; /* seed folders (engine/game) allowed to turn draw.roles or draw.embed on */
/* seed folders allowed to set draw.sourceHide (the engine leaves a role's glyphs undrawn at its own glyph function), each after a live check */
const SEEDS_SOURCE_HIDE=[
 'nitropak/saya-no-uta-jp',
 'siglus/clannad',
 'spikechunsoft/danganronpa-2-goodbye-despair',
 'spikechunsoft/danganronpa-trigger-happy-havoc',
];

const strip=s=>s.replace(/\/\*[\s\S]*?\*\//g,m=>m.replace(/[^\n]/g,' ')).replace(/\/\/[^\n]*/g,m=>' '.repeat(m.length)).replace(/"(?:[^"\\\n]|\\.)*"/g,m=>'"'+' '.repeat(m.length-2)+'"');
/* function bodies: name -> [start, end] of the outermost brace block after `name(...) {` */
function bodies(src){
 const out=[],re=/\b([A-Za-z_]\w*)\s*\([^;{}()]*(?:\([^()]*\)[^;{}()]*)*\)\s*(?:noexcept\s*)?\{/g;let m;
 while((m=re.exec(src))){if(['if','for','while','switch','catch','__except','__try','sizeof','return'].includes(m[1]))continue;
  let depth=0,i=m.index+m[0].length-1;for(;i<src.length;i++){if(src[i]==='{')depth++;else if(src[i]==='}'&&--depth===0)break;}
  out.push({name:m[1],start:m.index,end:i});}
 return out;
}
const inner=(fns,at)=>fns.filter(f=>at>f.start&&at<f.end).sort((a,b)=>(a.end-a.start)-(b.end-b.start))[0];

for(const file of RUNTIMES){
 test('native '+file+': hooks only in Install(), Install() only behind roles=1, Arm() never hooks',()=>{
  const raw=fs.readFileSync(path.join(hook,file),'utf8'),src=strip(raw),fns=bodies(src);
  assert.ok(/roles=1/.test(raw),'reads roles=1 from the control file');
  const install=fns.filter(f=>f.name==='Install');assert.ok(install.length>=1,'has Install()');
  const inInstall=at=>install.some(f=>at>f.start&&at<f.end);
  /* every MinHook create / enable: inside Install(), or inside a helper whose every call is inside Install() */
  for(const m of src.matchAll(/\bMH_(?:CreateHook|EnableHook)\s*\(/g)){
   if(inInstall(m.index))continue;
   const f=inner(fns,m.index);assert.ok(f,'MinHook call outside any function at '+m.index);
   const calls=[...src.matchAll(new RegExp('\\b'+f.name+'\\s*\\(','g'))].filter(c=>!(c.index>=f.start&&c.index<f.start+f.name.length+1)&&!fns.some(g=>g.name===f.name&&g.start===c.index));
   assert.ok(calls.length>0&&calls.every(c=>inInstall(c.index)),file+': '+f.name+'() hooks and is called from outside Install()');
  }
  /* every call of Install(): on a line (statement) that checks roles */
  for(const m of src.matchAll(/\bInstall\s*\(\s*\)/g)){
   if(install.some(f=>f.start===m.index))continue;
   const lineStart=src.lastIndexOf('\n',m.index)+1,lineEnd=src.indexOf('\n',m.index),line=raw.slice(lineStart,lineEnd);
   /* YU-RIS: the glyph loop hook also goes in for the message stream's hide (draw.yurisMessage), behind its own control-file
      check: HideAsked() reads the complete token yurisMessage=1 of the #cfg line, exactly one such key, nothing else */
   if(file==='YurisDraw.h'&&/HideAsked\s*\(\s*\)/.test(line)){
    const ha=fns.find(f=>f.name==='HideAsked'),pk=fns.find(f=>f.name==='ParseKey'),lk=fns.find(f=>f.name==='LoadKey');assert.ok(ha&&pk&&lk,'HideAsked / ParseKey / LoadKey');
    assert.match(raw.slice(ha.start,ha.end),/LoadKey\s*\(\s*"yurisMessage"\s*\)/,'HideAsked() reads yurisMessage from the control file');
    assert.match(src.slice(lk.start,lk.end),/\bParseKey\s*\(/,'LoadKey() parses with ParseKey()');
    const pkBody=raw.slice(pk.start,pk.end);
    assert.match(pkBody,/token\s*==\s*key\s*\+\s*"=1"/,'the complete token');assert.match(pkBody,/return\s+keys\s*==\s*1\s*&&\s*on\s*;/,'exactly one enabled key');
    continue;
   }
   /* SiglusDraw.h (2026-12-08): the control file's srcHide=<mask> (draw.sourceHide) is a grant of its own beside roles=1; both are read from
      the same first #cfg line in one LoadControl(), and the hide mask is only ever what HideFromControl() decoded there */
   const sourceHide=file==='SiglusDraw.h'&&/\(\s*roles\s*\|\|\s*hide\s*\)\s*&&\s*Install\s*\(\s*\)/.test(line);
   if(sourceHide){assert.match(raw,/bool\s+roles\s*=\s*RolesAsked\s*\(\s*\)\s*;\s*LONG\s+hide\s*=\s*ControlHide\s*;/,'roles and hide both come from the control file');
    assert.match(raw,/ControlHide\s*=\s*ok\s*\?\s*HideFromControl\s*\(\s*bytes\s*,\s*got\s*\)\s*:\s*0\s*;/,'the hide mask is the decoded srcHide of the file just read');
    for(const a of src.matchAll(/\bControlHide\s*=(?!=)\s*([^;]+);/g))assert.ok(['0','ok?HideFromControl(bytes,got):0'].includes(a[1].replace(/\s+/g,'')),'ControlHide is only ever 0 or the mask LoadControl decoded: '+a[1]);
    assert.doesNotMatch(src,/\bControlHide\s*(?:\|=|\+=|\^=)|&ControlHide\b/,'nothing adds a role to it');
    assert.equal([...src.matchAll(/InterlockedExchange\s*\(\s*&HideMask\s*,\s*hide\s*\)/g)].length,1,'HideMask takes the control value in one place');
    for(const m2 of src.matchAll(/InterlockedExchange\s*\(\s*&HideMask\s*,\s*([^)]+)\)/g))assert.ok(['hide','0'].includes(m2[1].trim()),'HideMask is only ever the control value or 0');
    continue;}
   /* RealliveDraw.h: the extra backlog grant needs a matching layout too. */
   if(file==='RealliveDraw.h'&&/\(\s*roles\s*\|\|\s*hide\s*\|\|\s*rows\s*\)\s*&&\s*Install\s*\(\s*\)/.test(line)){
    assert.match(src,/bool rows = ok && \(c\.log \|\| \(hide & 3\)\) && c\.table && c\.layout\.matches\(Sig, \(DWORD\)ImageBase\);/);
    assert.match(raw,/!memcmp\(t, "realliveLogHide=", 16\)[^]*?size != 17[^]*?c\.log = t\[16\] == '1';/);
    assert.match(raw,/bool\s+ok\s*=\s*LoadControl\s*\(\s*c\s*\)\s*;\s*bool\s+roles\s*=\s*ok\s*&&\s*c\.roles\s*;\s*LONG\s+hide\s*=\s*ok\s*\?\s*c\.hide\s*:\s*0\s*;/,'roles and hide both come from the control file just read');
    assert.match(raw,/c\.roles\s*=\s*size\s*==\s*7\s*&&\s*t\[6\]\s*==\s*'1'/,'roles is the complete token roles=1');
    assert.match(raw,/if\s*\(\s*m\s*>\s*15\s*\)\s*return\s+false\s*;\s*c\.hide\s*=\s*m\s*;/,'srcHide is 0..15, else the line is refused');
    for(const m2 of src.matchAll(/InterlockedExchange\s*\(\s*&HideMask\s*,\s*([^)]+)\)/g))assert.ok(['hide','0'].includes(m2[1].trim()),'HideMask is only ever the control value or 0');
    continue;}
   /* BgiDraw.h (2026-12-23): the hidden dialogue's places (draw.engineBody) are a grant of their own beside roles=1: srcHide with the
      line bit and body=1 on the complete first #cfg line (EngineBodyControl.h; selftest/bgibody.cpp and siglusdraw-hide.cpp run it) */
   if(file==='BgiDraw.h'&&/&BgiBody::Hide,body&&Install\(\)/.test(line)){
    assert.match(raw,/const bool found=BgiBody::Found&&FreeAt;[^\n]*\s+const bool body=found&&EngineBody::Control\(\);/);
    const control=fs.readFileSync(path.join(hook,'EngineBodyControl.h'),'utf8');
    assert.match(control,/line\.find\(" body=1 "\) == std::string::npos\) return 0;/);assert.match(control,/mask <= 15 && \(mask & 1\) \? mask : 0;/);
    continue;}
   assert.ok(/RolesAsked\s*\(\s*\)|ReadControl\s*\(\s*\)\s*&&|&&\s*roles\b|\broles\s*\)/.test(line),file+': Install() called without the roles=1 check: '+line.trim());
   /* ReadControl() as the guard (BGI): it must return the roles=1 flag of the #cfg line */
   if(/ReadControl\s*\(\s*\)\s*&&/.test(line)){const rc=fns.find(f=>f.name==='ReadControl');assert.ok(rc,file+': ReadControl()');const body=raw.slice(rc.start,rc.end);
    if(file==='BgiDraw.h'){
     /* BGI decodes the complete UTF16 first line before applying permission and role-map changes under its lock
        bgidraw-control.cpp exercises this chain with real JS transport files and negative inputs */
     for(const [parent,child] of [['ReadControl','LoadControl'],['LoadControl','ParseControl'],['ParseControl','CfgRoles']]){
      const f=fns.find(f=>f.name===parent);assert.ok(f,parent+' exists');assert.match(src.slice(f.start,f.end),new RegExp('\\b'+child+'\\s*\\('),parent+' reaches trusted '+child);
     }
     const cfg=fns.find(f=>f.name==='CfgRoles');assert.ok(cfg);const check=raw.slice(cfg.start,cfg.end);
     assert.match(check,/token\s*==\s*"roles=1"/,'BGI compares the complete token');assert.match(check,/return\s+keys\s*==\s*1\s*&&\s*on\s*;/,'BGI requires exactly one enabled key');
     assert.match(body,/return\s+allowed\s*;/,'BGI returns the decoded permission');
    }else assert.ok(/roles\s*=[^;]*roles=1/.test(body)&&/return\s+roles\s*;/.test(body),file+': ReadControl() returns the roles=1 flag');}
  }
  for(const f of fns.filter(f=>f.name==='Arm'))assert.ok(!/\bMH_(?:CreateHook|EnableHook)\b|\bInstall\s*\(/.test(src.slice(f.start,f.end)),file+': Arm() hooks by itself');
 });
}

/* Unity IL2CPP (Il2cppDraw.h): it adds no hook of its own, LunaHook's Unity engine hands it the text setters it already
   observes; Observe() does nothing until Ready, Ready is only set in Build(), Build() is only reached through SafeBuild(),
   and SafeBuild() only behind RolesAsked() */
test('native Il2cppDraw.h: nothing observed until the control file says roles=1',()=>{
 const raw=fs.readFileSync(path.join(hook,'Il2cppDraw.h'),'utf8'),src=strip(raw),fns=bodies(src);
 assert.ok(/roles=1/.test(raw)&&!/\bMH_(?:CreateHook|EnableHook)\b/.test(src),'reads roles=1, creates no hook');
 const obs=fns.find(f=>f.name==='Observe');assert.ok(obs);assert.match(src.slice(obs.start,obs.end),/\{\s*if\s*\(\s*!Ready\b[^)]*\)\s*return\s*;/,'Observe() returns at once unless Ready');
 const sets=[...src.matchAll(/InterlockedExchange\s*\(\s*&Ready\s*,\s*1\s*\)|\bReady\s*=\s*1\b/g)];assert.ok(sets.length>=1);
 for(const m of sets)assert.equal(inner(fns,m.index)?.name,'Build','Ready is set only in Build()');
 for(const m of src.matchAll(/\bBuild\s*\(\s*\)/g)){const f=inner(fns,m.index);if(!f||f.start===m.index)continue;if(f.name==='Build')continue;assert.equal(f.name,'SafeBuild','Build() only from SafeBuild()');}
 for(const m of src.matchAll(/\bSafeBuild\s*\(\s*\)/g)){if(fns.some(f=>f.name==='SafeBuild'&&f.start===m.index))continue;
  const line=raw.slice(src.lastIndexOf('\n',m.index)+1,src.indexOf('\n',m.index));assert.match(line,/RolesAsked\s*\(\s*\)/,'SafeBuild() only behind RolesAsked(): '+line.trim());}
});

test('native: every engine-draw runtime is armed from the hook build (copied by build-x86.cmd)',()=>{
 const b=fs.readFileSync(path.join(hook,'build-x86.cmd'),'utf8');for(const f of RUNTIMES)assert.ok(b.includes(f),f+' in build-x86.cmd');
});

test('kernel: the default profile asks for nothing; no control file without a seed that turns draw on',()=>{
 const P=require('../core/profiles/index.cjs'),E=require('../core/engine-draw.cjs');
 const p=P.profileFor({});assert.equal(P.get(p,'draw.roles',null),false);assert.equal(P.get(p,'draw.embed',null),null,'draw.embed is gone');assert.equal(P.get(p,'draw.kemcoSprites',null),false);
 const s=E.settings(p);assert.equal(s.roles,false);assert.equal(s.embed,undefined);
 assert.equal(P.get(p,'draw.sourceHide',null),0);assert.equal('sourceHide' in s,false);assert.doesNotMatch(E.krkrControlText(s),/srcHide/);
 assert.match(E.krkrControlText(s),/^#cfg roles=0 embed=0/);
 const calls=[];const ed=new E.EngineDraw({profile:p,transport:{write:(...a)=>calls.push(['write',...a]),stop:()=>calls.push(['stop'])}});
 assert.equal(ed.active,false);assert.ok(!calls.some(c=>c[0]==='write'),'no control file is written');
});

test('seeds: draw.sourceHide is set only by the listed games (game or version layer)',()=>{
 const dir=path.join(root,'The Seed'),on=new Set();
 for(const eng of fs.readdirSync(dir,{withFileTypes:true}).filter(d=>d.isDirectory()))
  for(const g of fs.readdirSync(path.join(dir,eng.name),{withFileTypes:true}).filter(d=>d.isDirectory())){
   const files=[path.join(dir,eng.name,g.name,'game.json')],v=path.join(dir,eng.name,g.name,'versions');
   if(fs.existsSync(v))for(const f of fs.readdirSync(v))if(f.endsWith('.json'))files.push(path.join(v,f));
   for(const f of files){if(!fs.existsSync(f))continue;const n=JSON.parse(fs.readFileSync(f,'utf8')).settings?.draw?.sourceHide;if(n!==undefined&&n!==0)on.add(eng.name+'/'+g.name);}}
 assert.deepEqual([...on].sort(),[...SEEDS_SOURCE_HIDE].sort());
});

test('seeds: draw.roles / draw.embed stay off except the listed games',()=>{
 const dir=path.join(root,'The Seed'),on=[];
 for(const eng of fs.readdirSync(dir,{withFileTypes:true}).filter(d=>d.isDirectory()))
  for(const g of fs.readdirSync(path.join(dir,eng.name),{withFileTypes:true}).filter(d=>d.isDirectory())){
   const f=path.join(dir,eng.name,g.name,'game.json');if(!fs.existsSync(f))continue;
   const d=JSON.parse(fs.readFileSync(f,'utf8')).settings?.draw||{};assert.notEqual(d.kemcoSprites,true,eng.name+'/'+g.name+': Kemco observer requires separate live acceptance');if(d.roles===true||d.embed===true)on.push(eng.name+'/'+g.name);}
 assert.deepEqual(on.sort(),[...SEEDS_ON].sort());
});
