'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path');
const {launch,findBrowser}=require('../services/cardinal/cdp.cjs');
const N=f=>fs.readFileSync(path.join(__dirname,'..','native',f),'utf8');
test('lookup card presses use the pointer gate while Alt+T controls retain native drags',()=>{
 const g=N('ReaderPointerGate.cs'),b=N('GalWindowBridge.cs');
 assert.match(b,/Lookup=Bool\(rect,"lookup"\)/);
 assert.match(b,/HitRegions\.FindAll\(h=>h\.Lookup\|\|h\.Relay\)\.ConvertAll\(h=>h\.Bounds\)\.ToArray\(\)/);
 assert.match(g,/if\(gesture\.Owner==null&&index>=0&&context\.NativeMenu\(point\.X,point\.Y\)\)return false;/);
 assert.match(g,/foreach\(var rect in LookupPanels\)if\(Contains\(rect,x,y\)\)return false;/);
 assert.doesNotMatch(b,/LookupOpen\?CreateRectRgn/,'lookup does not expand the overlay input region');
 assert.match(g,/context\.Grip\.Hit\(point\.X,point\.Y\)/);
 assert.match(fs.readFileSync(path.join(__dirname,'..','web','reader','modules','interaction.js'),'utf8'),/menu:isMenu,\.\.\.picks,\.\.\.\(lookup\?\{lookup:true\}/);
 /* #1136: the 对话记录 is relayed like the card (a polling game never sees a press on it); Alt+T stays native */
 assert.match(b,/Relay=Bool\(rect,"relay"\)/);
 assert.match(fs.readFileSync(path.join(__dirname,'..','web','reader','modules','interaction.js'),'utf8'),/const relay=!lookup&&node\.matches\('\.megulit-backlog'\);[\s\S]*?\.\.\.\(relay\?\{relay:true\}:\{\}\)/);
});
test('the live DOM resolves ambiguous wheel events before the bridge forwards them to the game',async t=>{
 const g=N('ReaderPointerGate.cs'),r=fs.readFileSync(path.join(__dirname,'..','desktop','src','reader_pointer.rs'),'utf8');
 const web=fs.readFileSync(path.join(__dirname,'..','web','reader','modules','interaction.js'),'utf8');
 assert.match(g,/NeedsWheelHitTest\(false,false,true,false,true\)/,'a stale native rectangle still needs a DOM hit test on the reader window');
 assert.match(g,/NeedsWheelHitTest\(true,false,false,true,true\)/,'a moved lookup card needs a live hit test even when Windows reports the game below it');
 assert.match(g,/kind="wheelHitTest"/);
 assert.match(g,/if\(WheelToPanel\(panel,panelUp,wheel\.Message,[^{]+\{[\s\S]+?kind="mouseWheel"/);
 assert.match(g,/else\{\s*var foreground=GetAncestor\(GetForegroundWindow\(\),2\);[\s\S]+?PostGameWheel\(context\.Game,wheel\);/);
 assert.match(g,/PostMessage\(game,\(uint\)wheel\.Message,/);
 assert.match(r,/window\.__megulitResolveWheel/);
 assert.match(r,/if kind == "mouseWheel" \{\s*packet\["deltaX"\]/);
 assert.match(web,/document\.elementFromPoint\(x,y\)/);
 await t.test('an Alt+T control owns the wheel until the menu closes', {skip:!process.env.CI&&!findBrowser()&&'no browser installed'},async t=>{
  const browser=await launch();
  t.after(()=>browser.close());
  await browser.page.evaluate(web);
  const decisions=await browser.page.evaluate(()=>{
   document.body.innerHTML='<dialog open class="megulit-cn-dialog"><button>Settings</button></dialog>';
   const menu=document.querySelector('dialog');
   const button=menu.querySelector('button').getBoundingClientRect();
   const x=button.left+button.width/2,y=button.top+button.height/2;
   const replies=[];
   window.__megulitTranslateRequest=payload=>{
    const message=JSON.parse(payload);
    if(message.type==='galWheelDecision')replies.push(message);
   };
   window.__megulitResolveWheel(1,x,y);
   window.__megulitResolveWheel(2,menu.getBoundingClientRect().right+1,y);
   // The bridge can still have the old rectangle when the next wheel arrives.
   menu.close();
   window.__megulitResolveWheel(3,x,y);
   return replies;
  });
  assert.deepStrictEqual(decisions,[
   {type:'galWheelDecision',id:1,panel:true,panelUp:false},
   {type:'galWheelDecision',id:2,panel:false,panelUp:false},
   {type:'galWheelDecision',id:3,panel:false,panelUp:false},
  ]);
 });
});
