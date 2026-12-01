// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-01 星空鉄道とシロの旅（星空列车与白的旅行）, Unity IL2CPP: the reader got no line and the game's own dialogue stayed.
   A game whose profile asks for the IL2CPP plugin (hide.il2cppPlugin) starts from the shadow folder without a private owner
   grant, its setter text reaches the reader, and the plugin is told to hide the component showing that text. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net');
const I=require('../core/unity-il2cpp-source.cjs'),L=require('../core/text-paths-launch.cjs'),Profiles=require('../core/profiles/index.cjs');
const OWNER={pid:process.pid,started:'638000000000000000'};
const packet=(scope,seq,text='',kind='full',stream='abc')=>I.PREFIX+[scope,seq,OWNER.pid,OWNER.started,kind==='hello'?'0':stream,kind,Buffer.from(text).toString('base64')].join('\t');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const SHA='515f47e498f7094c1345612b7d0d8e152a1b6d6e5cef59ba8589a8a2cdc3c1c9';

function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'il2cpp-plugin-')),root=path.join(dir,'root'),game=path.join(dir,'game');
 for(const p of ['data/config','cache','logs','runtime/unity-text'])fs.mkdirSync(path.join(root,p),{recursive:true});fs.mkdirSync(path.join(game,'Game_Data'),{recursive:true});
 const exe=path.join(game,'Game.exe'),pe=Buffer.alloc(512);pe.write('MZ');pe.writeUInt32LE(0x80,0x3c);pe.write('PE\0\0',0x80);pe.writeUInt16LE(0x14c,0x84);fs.writeFileSync(exe,pe);
 fs.writeFileSync(path.join(game,'GameAssembly.dll'),'neutral assembly');
 const pack=path.join(root,'runtime/unity-text');
 for(const f of ['MeguLitUnityText.dll','MeguLitUnityText.IL2CPP.dll','il2cpp-x86/winhttp.dll','il2cpp-x86/doorstop_config.ini','il2cpp-x86/BepInEx/core/fixture','il2cpp-x86/dotnet/fixture']){fs.mkdirSync(path.dirname(path.join(pack,f)),{recursive:true});fs.writeFileSync(path.join(pack,f),'neutral fixture');}
 t.after(()=>{const sh=path.join(root,'data/unity-shadow');if(fs.existsSync(sh))for(const d of fs.readdirSync(sh))for(const n of fs.readdirSync(path.join(sh,d))){const p=path.join(sh,d,n);if(fs.lstatSync(p).isSymbolicLink())fs.rmdirSync(p);}fs.rmSync(dir,{recursive:true,force:true});});
 return {root,game,exe};
}
const asks=on=>({layers:'core+engine+seed',hide:{il2cppPlugin:on}});

test('profile 要插件的 IL2CPP 游戏不需要私有授权就从影子目录启动；没要的照旧原样启动', async t => {
 const f=fixture(t),traces=[];
 assert.equal(await L.prepare({root:f.root,exe:f.exe,profile:asks(false),trace:(s,o)=>traces.push(s+' '+JSON.stringify(o))}),null);
 const p=await L.prepare({root:f.root,exe:f.exe,profile:asks(true),trace:(s,o)=>traces.push(s+' '+JSON.stringify(o))});
 assert.ok(p,traces.join('\n'));t.after(()=>p.session.stop());
 assert.equal(p.kind,'il2cpp');assert.equal(p.ownerTestGrant,null);assert.notEqual(p.exe,f.exe);
 assert.equal(fs.existsSync(path.join(p.cwd,'BepInEx/plugins/MeguLit/MeguLitUnityText.IL2CPP.dll')),true);
 assert.equal(fs.readFileSync(path.join(p.cwd,'BepInEx/plugins/MeguLit/MeguLitUnityText.auth'),'utf8'),p.session.il2cpp.scope);
 assert.equal(p.observeProcess({pid:OWNER.pid,started:OWNER.started}),true);
});

test('插件的正文进阅读层，插件被要求隐藏显示这句的组件，停下时还原', async t => {
 const f=fixture(t),p=await L.prepare({root:f.root,exe:f.exe,profile:asks(true)});t.after(()=>p.session.stop());
 const shown=[];
 const {HookNative}=require('../core/hook-native.cjs'),hook=new HookNative({native:f.root,logs:path.join(f.root,'logs')},m=>{if(m.hookSourceOrigin==='unity-il2cpp')shown.push(m.hookSource);},()=>{},Date.now);
 clearInterval(hook.timer);t.after(()=>hook.stop());Object.assign(hook,{trace:()=>{},target:{...OWNER},wanted:true,profileInput:{exe:f.exe,engine:'unity'}});
 hook.profile=Profiles.profileFor({engine:'unity',exe:f.exe});L.attach(p,hook);hook.send({type:'enable'});
 assert.equal(p.session.canSource(OWNER),true);
 const sock=net.connect(p.session.server.address().port,'127.0.0.1');t.after(()=>sock.destroy());let controls='';sock.setEncoding('utf8');sock.on('data',d=>controls+=d);await new Promise(r=>sock.once('connect',r));
 const scope=p.session.il2cpp.scope;
 sock.write(packet(scope,1,'','hello')+'\n');for(let n=0;n<50&&!/SOURCE [a-f0-9]{32} 1/.test(controls);n++)await pause(10);
 assert.match(controls,/SOURCE [a-f0-9]{32} 1\nWANT \nHIDE 1\n/);
 sock.write(packet(scope,2,'这是车窗外的星空。')+'\n');for(let n=0;n<100&&!shown.length;n++)await pause(10);
 assert.deepEqual(shown,['这是车窗外的星空。']);
 for(let n=0;n<50&&!controls.includes('WANT 这是车窗外的星空。');n++)await pause(10);
 assert.match(controls,/WANT 这是车窗外的星空。\nHIDE 1\n$/);
 hook.send({type:'disable'});await pause(20);assert.match(controls,/HIDE 0\n$/);
 hook.send({type:'enable'});await pause(20);assert.match(controls,/HIDE 1\n$/);
 const closed=new Promise(r=>sock.once('end',r));p.session.stop();await closed;assert.match(controls,/SOURCE [a-f0-9]{32} 0\nHIDE 0\n$/);
});

test('星空列车 Seed 让 IL2CPP 插件读正文并隐藏原文', () => {
 const profile=Profiles.profileFor({engine:'unity',exe:'星空列车与白的旅行.exe',exeSha256:SHA});
 assert.equal(profile.layers.split('+').includes('seed'),true);
 assert.equal(Profiles.get(profile,'hide.il2cppPlugin',false),true);
 assert.equal(Profiles.get(Profiles.profileFor({engine:'unity',exe:'Neutral.exe'}),'hide.il2cppPlugin',false),false,'kernel: an IL2CPP game starts as it is');
});
