// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-14 QQ 群友日志（ダンガンロンパ 希望の学園と絶望の高校生 Steam 版，MeguLit 1.4.43）：HookBridge 自动选中
   WideCharToMultiByte，这条流带着剧本的显示控制码，阅读层画出「<CLT 4>そんな学園への入学資格は２つ…」，下一行单独一个「<CLT>」，
   翻译、记录拿到的也是带标签的句子。下面的句子全部取自那份日志（hook-diagnostics / reader-host），回放走真实链路：
   游戏档案 → HookNative.bridgeProfile（交给 HookBridge 的 stripCodes）→ HookBridge StripCodes 的同一规则 → HookNative 收句 → 阅读层的句子。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const {HookNative}=require('../core/hook-native.cjs'),Profiles=require('../core/profiles/index.cjs');

/* 群友这份拷贝：Steam 启动器换成 DR1_us.exe，游戏库识别为 Spike Chunsoft (WAD) */
const LAIN={engine:'Spike Chunsoft (WAD)',exe:'D:/SteamLibrary/steamapps/common/Danganronpa Trigger Happy Havoc/DR1_us.exe',title:'ダンガンロンパ 希望の学園と絶望の高校生',steamAppId:'413410'};
const bp=p=>HookNative.prototype.bridgeProfile.call({profile:p});
/* native/HookBridge.cs StripCodes：按顺序对整句 Regex.Replace，有捕获组时留第一组，其余删掉 */
const bridgeStrip=(codes,s)=>codes.reduce((t,r)=>t.replace(new RegExp(r,'g'),(m,...g)=>typeof g[0]==='string'?g[0]:''),s);

const LINES=[
 ['<CLT 4>そんな学園への入学資格は２つ…\n<CLT>','そんな学園への入学資格は２つ…'],
 ['<CLT 4>そんな“超高校級”が揃うメンバーの中に、\nどうして普通の高校生のボクが選ばれたのかって事だ。\n<CLT>','そんな“超高校級”が揃うメンバーの中に、\nどうして普通の高校生のボクが選ばれたのかって事だ。'],
 ['<CLT 4>つまり、ボクが選ばれたのは、ただの<CLT><CLT 3>“運”<CLT><CLT 4>って訳だ。\nここに','つまり、ボクが選ばれたのは、ただの“運”って訳だ。\nここに'],
 ['<CLT 23>「コンコン…」\n<CLT>','「コンコン…」'],
 ['<CLT 23><CLT><CLT 3>%CTRL_EXIT_RETURN%<CLT><CLT 23>を押して頂くと、\n','を押して頂くと、'],
];

function bridge(t,profile){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'spike-strip-')),child=new EventEmitter(),clock={at:100000};
 for(const name of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(root,name),'synthetic component, never executed');
 child.stdout=new PassThrough();child.stdin=new PassThrough();child.pid=undefined;
 const h=new HookNative({native:root,hook:root,logs:root},()=>{},()=>child,()=>clock.at);
 h.trace=()=>{};h.drawSync=()=>{};
 t.mock.method(HookNative,'syncShippedHook',()=>{});t.mock.method(HookNative,'fetchRuntimeDump',()=>{});
 h.profile=profile;h.preferences={hookProfile:'read'};h.wanted=true;
 h.start({pid:123,hwnd:'123',name:'DR1_us.exe',started:'1797256526000'});
 t.after(async()=>{child.stdout.end();h.process=null;await h.stop();fs.rmSync(root,{recursive:true,force:true});});
 /* the player clicks on every few seconds, as in the log */
 return {h,send:async m=>{clock.at+=6000;child.stdout.write(JSON.stringify(m)+'\n');await new Promise(r=>setImmediate(r));}};
}

test('ダンガンロンパ: the reader line, translation and history get the dialogue without <CLT> / %…% codes',async t=>{
 const profile=Profiles.profileFor(LAIN);
 assert.equal(profile.gameKey,'danganronpa-trigger-happy-havoc');assert.equal(profile.engine,'spikechunsoft');
 /* no list = HookBridge hands the line over as the hook gave it (1.4.43) */
 const codes=bp(profile).stripCodes||[];
 const {h,send}=bridge(t,profile);
 for(const [raw,clean] of LINES){
  await send({type:'hookSource',sourceName:'WideCharToMultiByte',sourceCode:'HQC@0:kernel32.dll:WideCharToMultiByte',text:bridgeStrip(codes,raw),hookActive:true});
  assert.equal(h.state.hookSource,clean,'the reader draws, translates and records the line as the player reads it');
 }
});

test('the same codes for every Spike Chunsoft release; other engines keep the kernel rule',()=>{
 const want=bp(Profiles.profileFor(LAIN)).stripCodes||[];
 for(const input of [{engine:'Spike Chunsoft (WAD)',exe:'D:/g/DR2_us.exe',title:'スーパーダンガンロンパ２ さよなら絶望学園'},{engine:'Spike Chunsoft (DRV3)',exe:'D:/g/Dangan3Win.exe',title:'ニューダンガンロンパV3 みんなのコロシアイ新学期'}])
  assert.deepEqual(bp(Profiles.profileFor(input)).stripCodes,want,input.exe);
 assert.equal(bridgeStrip(want,'<CLT=cltSTRONG>希望<CLT>の<PAD=CIRCLE>で'),'希望ので','V3 key form and pad icons');
 assert.equal(bridgeStrip(want,'成功率は100%だ'),'成功率は100%だ','a percent sign in dialogue stays');
 for(const p of [Profiles.profileFor({}),Profiles.profileFor({engine:'kirikiri',exe:'D:/x/other.exe',title:'other'})]){
  assert.deepEqual(p.source.stripCodes,[]);assert.equal('stripCodes' in bp(p),false);}
});

test('HookBridge strips the selected line before the glyph hide, the reader and translation see it',()=>{
 const cs=fs.readFileSync(path.join(__dirname,'..','native','HookBridge.cs'),'utf8');
 assert.ok(cs.includes('text=StripCodes(text);'));
 assert.ok(cs.includes('t=r.Replace(t,m=>m.Groups.Count>1?m.Groups[1].Value:"");'),'the rule bridgeStrip mirrors');
 assert.ok(cs.includes('ProfileStripCodes=d!=null&&d.TryGetValue("stripCodes",out av)?AutoSelectSkipFrom(av)'));
});
