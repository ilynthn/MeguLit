'use strict';
/* QQ #1130 (p0, 2026-11-24): the wheel over the lookup popup advanced the game, and wheel up over MeguLit's line no longer
   opened the log. In translation mode the bridge holds every wheel and asks the page (__megulitResolveWheel) whose it is. */
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const web=read('web/reader/modules/interaction.js'),log=read('web/reader/modules/backlog.js'),gate=read('native/ReaderPointerGate.cs');

/* the page decision, run on a small stand-in DOM */
function resolver(){
 const menus=web.match(/const MENUS='([^']+)'/)[1],boxes=web.match(/const WHEEL_BOXES='([^']+)'/)[1],capsule=web.match(/const CAPSULE='([^']+)'/)[1];
 const body=web.match(/function wheelOwner\(x,y\) \{([\s\S]+?)\r?\n \}/)[1],send=web.match(/window\.__megulitResolveWheel=\(id,x,y\)=>\{(.+?)\};\r?\n/)[1];
 /* 2026-12-06 any scrolling translation box owns the wheel over its painted box: movedTranslationScroll(x,y) with its helpers */
 const scroll=web.match(/ const scrolling=n=>[\s\S]+?\r?\n function movedTranslationScroll\(x,y\) \{[\s\S]+?\r?\n \}/)[0];
 return ({nodes,at,backlog})=>{const sent=[];
  const document={querySelectorAll:sel=>nodes.filter(n=>sel.split(',').includes(n.cls)),elementFromPoint:()=>at};
  const window={__megulitChinese:{backlogWheelTarget:backlog},__megulitTranslateRequest:s=>sent.push(JSON.parse(s))};
  const getComputedStyle=n=>n.style||{visibility:'visible',display:'block'};
  const wheelOwner=(x,y)=>new Function('document','window','getComputedStyle','MENUS','WHEEL_BOXES','CAPSULE','movedTranslationScroll','x','y',body)(document,window,getComputedStyle,menus,boxes,capsule,new Function('document','getComputedStyle',scroll+'\nreturn movedTranslationScroll;')(document,getComputedStyle),x,y);
  new Function('wheelOwner','window','id','x','y',send)(wheelOwner,window,7,100,100);
  return sent[0];};
}
const el=(cls,box,parents=[])=>({cls,getBoundingClientRect:()=>box,closest:sel=>[cls,...parents].some(c=>sel.split(',').includes(c))||null});
const inside={left:50,top:50,right:200,bottom:200,width:150,height:150},away={left:500,top:500,right:600,bottom:600,width:100,height:100};

test('the reader keeps a physical game wheel available beside an open KiriKiri lookup',async()=>{
 const {Reader}=require('../services/reader.cjs'),{profileFor}=require('../core/profiles/index.cjs');
 const regions=[{x:50,y:50,width:150,height:150,menu:true,lookup:true}];
 for(const engine of ['kirikiri','bgi']){
  let published;
  const reader={active:()=>true,gal:{hooks:{profile:profileFor({engine})},send:m=>{published=m;}}};
  await Reader.prototype.message.call(reader,{type:'galHitRegions',regions});
  assert.equal(published.keepPhysicalWheelOutsideLookup===true,engine==='kirikiri');
 }
});

test('the word tooltip and the lookup card own the wheel over their box',()=>{
 const decide=resolver();
 const tip=el('.lookup-tooltip',inside);
 assert.deepStrictEqual(decide({nodes:[tip],at:tip,backlog:()=>''}),{type:'galWheelDecision',id:7,panel:true,panelUp:false});
 const card=el('.megulit-selection-card',inside);
 assert.equal(decide({nodes:[card],at:null,backlog:()=>''}).panel,true,'resolved from the live box even when the hit element is something else');
 const hidden={...el('.lookup-tooltip',inside),style:{visibility:'hidden',display:'block'}},line=el('.char-token',inside,['.sentence-window']);
 assert.equal(decide({nodes:[hidden],at:line,backlog:()=>''}).panel,false,'a hidden tooltip owns nothing');
});
test('over the line the log decides: up opens it, down stays the game\'s; an open log takes both',()=>{
 const decide=resolver(),line=el('.char-token',away,['.sentence-window']);
 assert.deepStrictEqual(decide({nodes:[],at:line,backlog:()=>'up'}),{type:'galWheelDecision',id:7,panel:false,panelUp:true});
 assert.deepStrictEqual(decide({nodes:[],at:line,backlog:()=>'all'}),{type:'galWheelDecision',id:7,panel:true,panelUp:false});
 assert.deepStrictEqual(decide({nodes:[],at:line,backlog:()=>''}),{type:'galWheelDecision',id:7,panel:false,panelUp:false});
});
test('backlog says which wheels are its own',()=>{
 const src=log.match(/b\.backlogWheelTarget=target=>\{([\s\S]+?)\};\r?\n/)[1],others=log.match(/const OTHER_PANELS='([^']+)'/)[1];
 const scrolled=log.match(/const scrolledDown=target=>\{[\s\S]+?\};\r?\n/)[0];
 const run=(panel,cfg,target)=>new Function('panel','cfg','OTHER_PANELS','target',scrolled+src)(panel,cfg,others,target);
 const line=el('.char-token',away,['.sentence-window']),card=el('.megulit-selection-card',away),list=el('.megulit-log-list',away,['.megulit-backlog']);
 assert.equal(run(null,{wheel:true},line),'up');
 const scroll={scrollTop:36,scrollLeft:0,hasAttribute:()=>false,closest:s=>s==='.sentence-window'?line:null};
 const translated={closest:s=>s.includes('[data-scroll]')?scroll:line.closest(s)};
 assert.equal(run(null,{wheel:true},translated),'','let the translation scroll back first');
 scroll.scrollTop=0;
 assert.equal(run(null,{wheel:true},translated),'up','a new wheel at the top can open the log');
 /* a translation set in columns scrolls sideways (装甲悪鬼村正: the notch that brought it back opened the log as well) */
 const columns={closest:s=>s.includes('[data-vscroll]')?{scrollTop:0,scrollLeft:-43,hasAttribute:k=>k==='data-vscroll',closest:()=>line}:line.closest(s)};
 assert.equal(run(null,{wheel:true},columns),'','the columns scroll back first');
 assert.equal(run(null,{wheel:false},line),'');
 assert.equal(run(null,{wheel:true},card),'');
 assert.equal(run({},{wheel:true},line),'all');
 assert.equal(run({},{wheel:true},list),'all');
 assert.equal(run({},{wheel:true},card),'','the open card keeps its own wheel beside the log');
});
test('the bridge sends only an upward wheel to the page for panelUp',()=>{
 assert.match(gate,/internal static bool WheelToPanel\(bool panel,bool panelUp,int message,int delta\)\{return panel\|\|panelUp&&message==Wheel&&delta>0;\}/);
 assert.match(gate,/!WheelToPanel\(false,true,Wheel,120\)\|\|WheelToPanel\(false,true,Wheel,-120\)/,'covered by the bridge self-test');
 assert.match(read('native/GalWindowBridge.cs'),/PointerGate\.ResolveWheel\(id,Bool\(d,"panel"\),Bool\(d,"panelUp"\)\)/);
 assert.match(read('services/reader.cjs'),/type:'wheelDecision',id:r\.id,panel:r\.panel===true,panelUp:r\.panelUp===true/);
});
