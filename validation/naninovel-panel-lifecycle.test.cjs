// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {HookNative}=require('../core/hook-native.cjs');
const {profileFor}=require('../core/profiles/index.cjs');
const {choice}=require('../core/naninovel-ui-source.cjs');
const {menuVisibility}=require('../core/profiles/engines/naninovel.cjs');

function reader(t){
 const messages=[],hooks=new HookNative({},m=>messages.push(m));
 clearInterval(hooks.timer);
 t.after(()=>clearTimeout(hooks.choiceTimer));
 hooks.windowState={bound:true};
 hooks.trace=()=>{};
 hooks.locateChoices=()=>{};
 hooks.profile=profileFor({engine:'Unity (Naninovel)',official:{draw:{engineTable:{
  engine:'naninovel',namespace:'Example.Views',fullScreenMenus:['Log']
 }}}});
 const panels=new Map();
 const send=(event,data={})=>choice(hooks,panels,{panel:'1',id:'a',event,...data});
 const box=(x=10)=>({sw:800,sh:600,size:20,button:[x,20,x+60,50],offset:0,count:2,
  glyphs:[[x,20,x+20,40],[x+20,20,x+40,40]]});
 const captions=()=>hooks.state.hookChoices?.items.map(i=>[i.text,i.box?.button[0]]);
 return {hooks,send,box,captions,messages};
}

for(const interruption of ['probe','unbound']){
 test('Naninovel clears a retired panel during '+interruption+' before its address is reused',t=>{
  const {hooks,send,box,captions,messages}=reader(t);
  send('add',{text:'戻る'});send('box',box());
  assert.deepEqual(captions(),[['戻る',10]]);
  if(interruption==='probe')hooks.streamProbe={id:1};
  else hooks.windowState.bound=false;
  send('clear');
  send('add',{text:'進む'});
  send('box',box(30));
  assert.equal(messages.filter(m=>'hookChoices' in m).at(-1).hookChoices,null);
  hooks.streamProbe=null;hooks.windowState.bound=true;
  send('add',{id:'b',text:'続行'});
  send('box',{id:'b',...box(50)});
  assert.deepEqual(captions(),[['続行',50]]);
 });
}
test('Naninovel hides only the matching panel and ignores its late geometry',t=>{
 const {send,box,captions}=reader(t);
 send('add',{text:'戻る'});send('box',box());
 send('add',{panel:'2',text:'進む'});send('box',{panel:'2',...box(60)});
 send('clear');send('box',box(40));
 assert.deepEqual(captions(),[['進む',60]]);
 send('hide',{panel:'2'});
 assert.equal(captions(),undefined);
 send('show',{panel:'2'});
 assert.deepEqual(captions(),[['進む',undefined]]);
});
test('Naninovel log closure while unbound releases the menu pause once, after the last panel closes',t=>{
 const {hooks}=reader(t),panels=new Set(),visibility=[];
 hooks.menuVisibility=visible=>visibility.push(visible);
 const menu=(panel,component,visible)=>menuVisibility(hooks,panels,{panel,component,visible});
 menu('1','Example.Views.Log',true);
 menu('2','Naninovel.UI.BacklogPanel',true);
 hooks.windowState.bound=false;
 menu('3','Naninovel.UI.TitleMenu',true);
 menu('2','Other.Log',false);
 menu('1','Example.Views.Log',false);
 assert.deepEqual(visibility,[true]);
 menu('2','Naninovel.UI.BacklogPanel',false);
 menu('2','Naninovel.UI.BacklogPanel',false);
 hooks.windowState.bound=true;
 menu('4','Naninovel.UI.TitleMenu',true);
 menu('4','Naninovel.UI.TitleMenu',false);
 assert.deepEqual(visibility,[true,false,true,false]);
});
