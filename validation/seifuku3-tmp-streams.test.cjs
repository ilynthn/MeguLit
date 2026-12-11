// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {execFileSync, spawnSync} = require('node:child_process');
const {compileRoslyn, findRoslynCompiler} = require('./helpers/roslyn-compile.cjs');
const {interpret} = require('../services/original-engines/utage-rows.cjs');
const {profileFor} = require('../core/profiles/index.cjs');
const {HookNative} = require('../core/hook-native.cjs');
const {replay} = require('./helpers/hook-replay.cjs');
const compiler = findRoslynCompiler();

const profile = profileFor({engine:'unity', exe:'SEIFUKU3.exe',
  exeSha256:'6ea5057778ca3b2e1b87af7249a4ec18009726345d7398bc9f38959c5a359faf'});
const code = 'EXHMXF2@Unity.TextMeshPro:TMPro:TMP_Text:set_text:1:JIT:UNITY';
const name = 'TMP_Text:TMP_Text:ring:String:String:String:String:String:';
const yui = '「衣装おっけー！　ウエストぴったりでよかった～」';
const mio = '「メイクもばっちり！\n　とびきりの表情で魅了しちゃうよ～！」';
const names = '許斐ゆい、八尋実桜、玉依ひまり、桃尻芹香。';
const next = '彼女たちは制服の魅力を世界に発信する、\n『制服カノジョプロジェクト』のメンバーだ。';
function sheet(name, rows) {
  return interpret(name, {rows:[['Command','Arg1','Text'], ...rows]}, {hi:0,srcCol:2,zhCol:-1},
    speaker => speaker, new Map(), () => '');
}
const model = [
  sheet('0001_intro', [['','ゆい',yui], ['','実桜',mio], ['','',names], ['','',next]]),
  sheet('3dtest001', ['ゆい','実桜','ひまり','芹香'].map((actor,i) => ['Selection','*'+i,actor])),
];
function published(messages) {
  return replay(messages, {profile,model}).events.filter(e => e.hookSource)
    .map(e => [e.hookSource,e.hookSpeaker || '']);
}
function source(t, text) {
  return {t, m:{type:'hookSource',sourceCode:code,sourceName:name,text}};
}

test('宴姓名框与其他场景选项同文时，正文和翻译输入只含这一句', () => {
  const rawMio = mio.replace('魅了','<nobr>魅了</nobr>');
  assert.deepEqual(published([
    source(1000,yui+'\nゆい\n'), source(2445,'ゆい'), source(6350,rawMio),
    source(8080,rawMio+'\n実桜\n'), source(12000,next),
  ]), [[yui,'ゆい'],[mio,'実桜'],[next,'']]);
  const {ScriptLineSync} = require('../core/script-line-sync.cjs');
  const sync = new ScriptLineSync(model);
  const choices = ['ゆい','実桜','ひまり','芹香'];
  assert.deepEqual(sync.choiceGroup(choices).options.map(o=>o.text), choices);
  assert.equal(sync.find(yui+'\n実桜',true), null);
});

function bridgeReplay(tmp) {
  const native = path.join(__dirname,'../native');
  const unity = fs.readFileSync(path.join(native,'megulithook/UnityEngine.cpp'),'utf8');
  // Run the actual TMP callback, including its Mono caller lookup, before the
  // recorded LunaHost flush and the real HookBridge selection / write-back.
  const start = unity.indexOf('  /* engine-draw: read the string');
  const end = unity.indexOf('  void tmpfilter(',start);
  assert.ok(start >= 0 && end > start);
  fs.writeFileSync(path.join(tmp,'utage-setter.inc'), unity.slice(start,end));
  fs.writeFileSync(path.join(tmp,'utage-bind.inc'), unity.match(/^[ \t]*UtageTmp::Bind\(.*\);/m)?.[0] || '');
  const fixture = path.join(__dirname,'helpers');
  fs.copyFileSync(path.join(fixture,'utage-tmp-setter.cpp'), path.join(tmp,'setter.cpp'));
  const vs = process.env.MEGULIT_VS || path.resolve(path.dirname(compiler),'../../../../Common7/Tools/VsDevCmd.bat');
  fs.writeFileSync(path.join(tmp,'build.cmd'), '@echo off\r\ncall "%MEGULIT_VS%" -arch=x64 -host_arch=x64 -no_logo >nul || exit /b 1\r\ncl /nologo /std:c++17 /EHsc /utf-8 setter.cpp /Fe:setter.exe\r\n');
  const opts = {cwd:tmp, env:{...process.env, MEGULIT_VS:vs, MEGULIT_ROOT:tmp, MEGULIT_WORK:tmp},
    encoding:'utf8', timeout:120000};
  const build = spawnSync('cmd.exe',['/d','/c','.\\build.cmd'],{...opts, windowsHide:true});
  assert.ifError(build.error);
  assert.equal(build.status,0,build.stdout+build.stderr);
  const ruby = execFileSync(path.join(tmp,'setter.exe'),[],{...opts, windowsHide:true}).replace(/\r/g,'');
  const bridge = path.join(tmp,'BridgeReplay.exe');
  const sources = ['HookBridge','CaptureSchedule','EmbedTextPolicy','HookSourceFrames','WaitRenderHook','HookTarget','HookSignature','TextPathCanary','GpuHideLayer'];
  compileRoslyn(['/nologo','/codepage:65001','/langversion:5','/main:UtageTmpBridgeReplay','/out:'+bridge,
    ...['System','System.Core','System.Drawing','System.Web.Extensions','System.Windows.Forms'].map(n=>'/reference:'+n+'.dll'),
    path.join(fixture,'UtageTmpBridgeReplay.cs'), ...sources.map(n=>path.join(native,n+'.cs'))]);
  const hooks = new HookNative({},()=>{});
  hooks.profile = profile;
  const events = execFileSync(bridge,[JSON.stringify(hooks.bridgeProfile()), ruby],{...opts, windowsHide:true})
    .trim().split(/\r?\n/).map(JSON.parse);
  return {lines:published(events.filter(e=>e.type==='hookSource').map((m,i)=>({t:1000+5000*i,m}))),
    draws:events.filter(e=>e.type==='draw')};
}

test('制服カノジョ３（制服女友3）光盘版 TMP 实测流切换回放', {skip:process.platform!=='win32' || !compiler}, async t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'utage-tmp-'));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const {lines, draws} = bridgeReplay(tmp);
  await t.test('四人介绍只读出有汉字的剧本文字和下一句旁白', () => {
    assert.deepEqual(lines, [[names,''],[next,'']]);
  });
  await t.test('下一句进入 TMP 时正文流仍负责隐藏，游戏不重画上一行或这句日文', () => {
    assert.equal(draws.length,2);
    assert.equal(draws[1].raw,next);
    for (const frame of draws) assert.equal(frame.visible, '<color=#01010100>'+frame.raw+'</color>');
  });
});
