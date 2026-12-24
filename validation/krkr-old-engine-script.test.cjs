// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* KiriKiri 2 before 2.25 (2026-12-22, Fate/stay night, engine 2.19.15 with TJS 2.3.13). MeguLitKrkr32Std.dll evaluated
   native/krkrtext/script.inc as it is, and the game's own console log answered
     syntax error, unexpected "*", expecting "," or ")"
   at every function(args*) and f(a*): that TJS has no argument collapse or expansion. Nothing was installed, so no position ever
   arrived and the game's text stayed on screen. The Std build now evaluates the script with those pieces written the old way
   (native/krkrtext/script-old.inc). Checked here: the text that build evaluates has none of the rejected forms left, and its
   drawText wrapper does to the game's draws exactly what the wrapper of the other build does (the wrappers run through the TJS
   adapter of engine-draw-krkr.test.cjs: no game, no DLL). The build for 2.25 and later evaluates script.inc unchanged. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),vm=require('node:vm');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8').replace(/\r\n/g,'\n');
const file=path.join(__dirname,'engine-draw-krkr.test.cjs'),source=fs.readFileSync(file,'utf8'),rig=new Module(file,module);
rig.filename=file;rig.paths=Module._nodeModulePaths(path.dirname(file));rig._compile(source.slice(0,source.indexOf("test('"))+'\nmodule.exports={toJs};',file);
const {toJs}=rig.exports;
const cpp=read('native/krkrtext/KrkrText.cpp'),inc=read('native/krkrtext/script.inc');
/* the script as KrkrText.cpp Script() joins it: the raw-literal pieces one after the other */
const joined=(()=>{const a=inc.indexOf('LR"MGLT('),b=inc.lastIndexOf(')MGLT"');assert.ok(a>0&&b>a,'script.inc literal pieces');return inc.slice(a+8,b).split(/\)MGLT",? LR"MGLT\(/).join('');})();
const OLD='native/krkrtext/script-old.inc';
function rows(){
 if(!cpp.includes('#include "script-old.inc"')||!fs.existsSync(path.join(root,OLD)))return [];
 const out=[];for(const m of read(OLD).matchAll(/^\{LR"MGLT\((.*)\)MGLT", LR"MGLT\((.*)\)MGLT"\},$/gm))out.push([m[1],m[2]]);
 return out;
}
/* what MeguLitKrkr32Std.dll hands to Scripts.eval */
function forOldEngine(){let text=joined;for(const [from,to] of rows()){assert.equal(text.split(from).length-1,1,'stands exactly once in script.inc: '+from);text=text.replace(from,()=>to);}return text;}
/* code only: comments and string literals out */
const code=t=>t.replace(/\/\*[\s\S]*?\*\//g,' ').replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g,"''");
/* an argument collapse (function(args*)) or expansion (f(a*)): a name or an index, a star, then the closing parenthesis */
const rejected=t=>[...code(t).matchAll(/[\w\]]\s*\*\s*\)/g)].map(m=>code(t).slice(Math.max(0,m.index-40),m.index+m[0].length));

test('the script the build for engines before 2.25 evaluates has no argument collapse or expansion (TJS 2.3.13 rejects both)',()=>{
 assert.ok(rejected(joined).length>=8,'script.inc itself uses them (the build for 2.25 and later evaluates it as it is)');
 assert.deepEqual(rejected(forOldEngine()),[]);
});

test('only the build for engines before 2.25 rewrites the script',()=>{
 const at=cpp.indexOf('#include "script-old.inc"'),open=cpp.lastIndexOf('#ifdef MEGULIT_KRKR_STDCALL',at),close=cpp.indexOf('#endif',open);
 assert.ok(at>0&&open>0&&close>at,'script-old.inc is included inside #ifdef MEGULIT_KRKR_STDCALL');
 const fn=cpp.slice(cpp.indexOf('const wchar_t *Script() {'),cpp.indexOf('struct EvalCall'));
 assert.match(fn,/for \(const wchar_t \*p : ScriptParts\) ScriptText \+= p;\n#ifdef MEGULIT_KRKR_STDCALL\n[\s\S]*OldEngineForms[\s\S]*\n#endif\n return ScriptText\.c_str\(\);/);
});

/* the game's drawText through the wrapper of either build */
function wrapper(text){
 const a=text.indexOf('global.__megulitDraw=function('),b=text.indexOf('\n   };',a);assert.ok(a>0&&b>a,'the drawText wrapper');
 const S={__t:v=>v===undefined?'undefined':typeof v==='string'?'String':typeof v==='number'?'Integer':'Object'};
 vm.createContext(S);S.global=S;
 vm.runInContext(`Object.defineProperty(Array.prototype,'count',{get(){return this.length;}});Array.prototype.add=function(v){this.push(v);return this.length-1;};
  Array.prototype.erase=function(i){this.splice(i,1);};Array.prototype.assign=function(o){this.length=0;this.push(...o);return this;};`,S);
 vm.runInContext(toJs(text.slice(a,b+5)).replace(/\(\.\.\.\)/g,'(...arguments)'),S);
 return S;
}
function play(text,hide,args){
 const S=wrapper(text),calls=[],kept=[];
 const st={calls:0,art:0,hid:0,link:0,choiceDraws:0,drawOp:0,drawLo:256,drawQuiet:1,drawArgs:undefined,given:undefined,cfg:{giveBack:1},
  uiDraw:()=>'',nameHide:()=>false,hideMsg:()=>hide,keep:(l,a)=>kept.push([...a])};
 S.__megulitKrkrState=st;S.Layer={drawText(){throw new Error('the layer has its own drawText');}};
 const layer={__mgKind:'msg',__mgOld(...a){calls.push(a);return 'drawn';}};
 const result=S.__megulitDraw.apply(layer,args);
 const tail=a=>{a=[...a];while(a.length&&a[a.length-1]===undefined)a.pop();return a;};
 return {result,calls,given:calls.map(tail),kept:kept.map(tail),seen:tail(st.drawArgs),drawOp:st.drawOp,drawLo:st.drawLo,hid:st.hid,n:st.calls};
}
const DRAWS=[[10,20,'あ',0xffffff],[10,20,'あ',0xffffff,128],[10,20,'あ',0xffffff,200,true,2,0x112233,3,1,1]];

test('before 2.25: a draw MeguLit does not hide reaches the game\'s drawText with the arguments the game passed, no more and no fewer',()=>{
 for(const args of DRAWS){
  const now=play(forOldEngine(),false,args),ref=play(joined,false,args);
  assert.deepEqual(now.calls,[args],'as many arguments as the game passed');assert.deepEqual(now.calls,ref.calls);
  assert.deepEqual([now.result,now.hid,now.seen,now.drawOp,now.drawLo],[ref.result,ref.hid,ref.seen,ref.drawOp,ref.drawLo]);
 }
 assert.equal(play(forOldEngine(),false,DRAWS[0]).drawOp,255,'a draw without an opacity counts as opaque, not as opacity 0');
});

test('before 2.25: a hidden draw is the game\'s own draw at opacity 0 without shadow, and what is kept for giving back is what the game asked for',()=>{
 for(const args of DRAWS){
  const now=play(forOldEngine(),true,args),ref=play(joined,true,args);
  assert.equal(now.given.length,1);assert.deepEqual(now.given,ref.given,'the same draw as on an engine from 2.25 on');
  assert.deepEqual([now.given[0].slice(0,4),now.given[0][4],now.given[0][6]],[[-32000,...args.slice(1,4)],0,0],'same text and colour, off the layer; opacity 0, shadow off');
  assert.deepEqual(now.kept,ref.kept);assert.deepEqual([now.result,now.hid,now.seen,now.drawOp],[ref.result,ref.hid,ref.seen,ref.drawOp]);
 }
});

/* 2026-12-24 (a KiriKiri 2 game on engine 2.28.2, cdecl like the later ones): the observer gave up after a minute with
     krkr off: the exporter lacks a needed function: tTJSVariantType tTJSVariant::Type() const
   That overload came later than the interface. The DLL only ever calls the non-const one, so it must not ask for the other; and what
   it does ask for and miss is named in full. */
test('the observer asks an engine only for functions it calls: KiriKiri 2.28 has no Type() const',()=>{
 const needed=cpp.slice(cpp.indexOf('const char *const Needed[] = {'),cpp.indexOf('};',cpp.indexOf('const char *const Needed[] = {'))).split('\n').filter(l=>/^\s*"/.test(l)).join('\n');
 assert.match(needed,/"tTJSVariantType tTJSVariant::Type\(\)"/);
 assert.doesNotMatch(needed,/Type\(\) const/,'an engine without it still has everything the observer calls');
 assert.doesNotMatch(read('native/krkrtext/selftest/host.cpp'),/Table\["tTJSVariantType tTJSVariant::Type\(\) const"\]/,'the stand-in engine of the self-test is such an engine');
});
