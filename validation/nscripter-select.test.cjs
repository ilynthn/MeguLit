// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 NScripter (the original nscr.exe builds): with the dialogue left undrawn at its source, the options of select /
   selgosub / selnum were still drawn in the game's text, in the same text window. The hook now has the choice routine draw
   blanks of the same length while the reader hides the game's text, and says where each option stands as a row of the
   engine-neutral channel (ToMe_ENGINE_TEXT, core/engine-text-rows.cjs). This test pins
   - the routines: cell (by its grid conversion) and select, found by structure in both builds, near misses refused;
   - the rows the hook writes, followed through the real HookNative reader and the real placement to what the reader draws;
   - the native side: blanks only while the reader hides, only the choice routine's own calls, two-byte options only. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {PassThrough}=require('node:stream'),{EventEmitter}=require('node:events');
const {HookNative}=require('../core/hook-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
const T=require('../tools/engine-sigs/nscripter-text.cjs');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const fixture=JSON.parse(read('validation/fixtures/engine-sigs/nscripter-text.json')).files;
const tmp=p=>fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),p));

async function rig(t,{client=[1280,960]}={}){
 const out=new PassThrough(),child=Object.assign(new EventEmitter(),{stdout:out,stdin:{write:()=>true,on(){}},kill(){}});
 const native=tmp('n-'),hook=tmp('h-'),logs=tmp('l-'),folder=tmp('ns-game-');t.after(()=>{for(const d of [native,hook,logs,folder])fs.rmSync(d,{recursive:true,force:true});});
 fs.writeFileSync(path.join(native,'HookBridge.exe'),'');for(const n of ['LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(hook,n),'');
 const sent=[];let placement;
 const h=new HookNative({native,hook,logs},e=>{if(e.type==='hookGlyphExtra')placement.extras(h.state.hookGlyphExtras);},()=>child,()=>100000);
 clearInterval(h.timer);t.after(()=>clearInterval(h.timer));
 h.start({pid:process.pid,hwnd:'1',name:'game.exe',started:'1234567890123'});h.process=child;h.send=()=>{};h.trace=()=>{};
 h.profileInput={folder};
 placement=new OverlayPlacement({send:m=>sent.push(m)});
 placement.configure({},{bound:true,clientWidth:client[0],clientHeight:client[1]});
 const say=async(...lines)=>{for(const line of lines)out.write(JSON.stringify({type:'hookEngineText',line})+'\n');for(let i=0;i<3;i++)await new Promise(r=>setImmediate(r));};
 const drawn=()=>sent.filter(m=>m.type==='textPlaceExtra').at(-1)?.items||[];
 return {h,say,drawn,sent};
}
/* the rows exactly as NScripterText.h CellEnter / SelectLeft write them */
const row=(menu,i,hidden,x,y,size,text)=>'ToMe_ENGINE_TEXT engine=nscripter ev=text role=choice id=s'+menu+'.'+i+' x='+x+' y='+y+' size='+size+' canvas=640x480 hidden='+hidden+' text='+text;
const gone=(menu,i)=>'ToMe_ENGINE_TEXT engine=nscripter ev=gone id=s'+menu+'.'+i;
const round=r=>r.map(v=>Math.round(v));

test('隐藏着的选项：阅读层在原位画（游戏画布 640x480 放大两倍），选完就收走', async t=>{
 const {say,drawn}=await rig(t);
 await say(row(1,0,1,34,264,26,'はい、森へ行きます'),row(1,1,1,34,290,26,'いいえ、ここに残ります'));
 const now=drawn();
 assert.deepEqual(now.map(x=>[x.kind,x.text]),[['o','はい、森へ行きます'],['o','いいえ、ここに残ります']]);
 assert.equal(now[0].rects.length,9);assert.deepEqual(round(now[0].rects[0]),[68,528,52,52]);assert.deepEqual(round(now[0].rects[8]),[484,528,52,52]);
 assert.deepEqual(round(now[1].rects[0]).slice(0,2),[68,580]);
 await say(gone(1,0),gone(1,1));
 assert.deepEqual(drawn(),[]);
});

test('引擎报了选项之后，之前在画面上找选项的结果才到：没找到也好、找到别处也好，选项的注音译文都留着', async t=>{
 const {h,say}=await rig(t),texts=['海を見に行く','山を見に行く'];
 h.profile=require('../core/profiles/index.cjs').profileFor({engine:'nscripter',exe:'Z:/no/game.exe'});
 await say(...texts.map((text,i)=>row(1,i,1,34,264+i*28,26,text)));
 h.choiceBoxes({type:'hookChoiceBoxes',sw:640,sh:480,items:texts.map((text,i)=>({text,x0:21,y0:44+i*28,x1:177,y1:70+i*28})),missed:[],drawn:true});/* the places come back through the placement */
 const up=()=>h.state.hookChoices?.items.map(i=>[i.text,i.x0,i.y0]),before=up();assert.deepEqual(before.map(i=>i[0]),texts);
 h.choiceBoxes({type:'hookChoiceBoxes',serial:3,items:[],missed:texts,rows:[],status:'miss'});assert.deepEqual(up(),before);
 h.choiceBoxes({type:'hookChoiceBoxes',serial:3,sw:640,sh:480,items:texts.map((text,i)=>({text,x0:300,y0:100+i*40,x1:400,y1:120+i*40})),missed:[],rows:[],status:'found'});assert.deepEqual(up(),before);
 await say(gone(1,0),gone(1,1));assert.equal(up(),undefined);
});

test('游戏自己画的选项（没在隐藏）：一个都不画第二遍', async t=>{
 const {say,drawn,sent}=await rig(t);
 await say(row(2,0,0,34,264,26,'はい'),row(2,1,0,34,290,26,'いいえ'),gone(2,0),gone(2,1));
 assert.deepEqual(drawn(),[]);assert.equal(sent.some(m=>m.type==='textPlaceExtra'&&m.items.length),false);
});

test('签名：每个构建的选项例程各找到一处，格子换算的全局量和夹具一致；JS 与原生同一套', ()=>{
 for(const f of fixture){const img=T.windowsImage(f.base,f.slots,f.windows),r=T.findChoice(img);
  assert.equal(r.ok,true,f.name+': '+r.reason);assert.deepEqual(T.rvaChoice(img,r),f.choice,f.name);
  assert.ok(r.calls>=3&&r.selectEnd>r.select);
  const cut=fn=>{const w=f.windows.map(x=>({va:x.va,hex:x.hex}));fn(w);return T.findChoice(T.windowsImage(f.base,f.slots,w));};
  const at=kind=>f.windows.findIndex(w=>w.kind===kind);
  assert.match(cut(w=>{w.splice(at('cell'),1);}).reason,/no cell routine/);
  /* without select there is no routine left that calls cell often enough to look at */
  assert.equal(cut(w=>{w.splice(at('select'),1);}).ok,false);
  assert.match(cut(w=>{const s=w[at('select')],b=Buffer.from(s.hex,'hex'),end=r.selectEnd-3-s.va;assert.equal(b[end],0xc2);b[end+1]=0x08;s.hex=b.toString('hex');}).reason,/no select routine/,'a routine that returns with ret 8 is not select');
  /* the cell grid and the pen of the text routine are the same window grid */
  for(const k of ['pitchX','originX','pitchY','originY'])assert.equal(f.choice[k],f.expect.pen[k],f.name+' '+k);
 }
 assert.notDeepEqual(fixture[0].choice,fixture[1].choice);
 const h=read('native/megulithook/NScripterTextSig.h');
 assert.match(h,new RegExp('CellSpan = 0x'+T.CELL_SPAN.toString(16)+','));
 const snippets=read('native/megulithook/selftest/nscriptertext-snippets.h');
 for(const f of fixture)assert.ok(snippets.includes('0x'+f.choice.cell.toString(16)+', 0x'+f.choice.select.toString(16)+', 0x'+f.choice.selectEnd.toString(16)),f.name);
});

test('右键菜单和剧本的选项共用一个例程：每个构建都从调用处分得出是谁', ()=>{
 for(const f of fixture){const pen={col:f.base+f.expect.pen.col,row:f.base+f.expect.pen.row},call=hex=>T.scriptCall(Buffer.from(hex,'hex'),pen);
  assert.deepEqual([f.calls.script.map(call),call(f.calls.menu)],[[true,true,true],false],f.name);}
});

test('原生：只在阅读层隐藏时留空，留空的是等长全角空白；行用不分引擎的 ToMe_ENGINE_TEXT', ()=>{
 const src=read('native/megulithook/NScripterText.h'),bridge=read('native/HookBridge.cs');
 assert.match(src,/const bool hide = InterlockedCompareExchange\(&ChoiceOn, 0, 0\) && InterlockedCompareExchange\(&SourceHide, 0, 0\);/);
 assert.match(src,/if \(!NScripterTextSig::WholeCells\(text, len\)\) return false;/);
 assert.match(src,/m\.blank\[i\]\[k\] = \(char\)0x81; m\.blank\[i\]\[k \+ 1\] = \(char\)0x40;/);
 assert.match(src,/if \(!len \|\| len > MaxOption \|\| \(len & 1\)\) return false;/,'an option that is not two-byte characters is left to the game');
 assert.match(src,/if \(from < C\.select \|\| from >= C\.selectEnd\) return;/,'only the choice routine\'s own calls of cell');
 assert.match(src,/if \(hide\) \{[^}]*? KeepOption\([^;]*; s->stack\[1\] = \(uintptr_t\)M\.blank\[i\]; \}/);
 assert.match(src,/"ToMe_ENGINE_TEXT engine=nscripter ev=text role=choice id=s%ld\.%d x=%d y=%d size=%d canvas=%dx%d hidden=%d text=%s"/);
 assert.match(src,/"ToMe_ENGINE_TEXT engine=nscripter ev=gone id=s%ld\.%d"/);
 assert.match(src,/HasChoice = one && NewHook\(select, "NScripterSelect"\);/);
 const install=src.slice(src.indexOf('inline bool Install()'),src.indexOf('inline DWORD WINAPI Watch'));
 assert.equal([...src.matchAll(/\bNewHook\s*\(/g)].length,[...install.matchAll(/\bNewHook\s*\(/g)].length,'NewHook only in Install()');
 assert.doesNotMatch(src+bridge,/ToMe_NSCRIPTER_SELECT/,'no engine-specific line of its own');
 assert.match(bridge,/StartsWith\("ToMe_ENGINE_TEXT engine=",StringComparison\.Ordinal\)/);
});
