// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 (owner: 「撤回上次修改和撤回撤回…恢复已保存的设置 但是要点两次确认」) settings undo / redo (web/settings-history.js), in
   headless Edge: several steps back and forward, a slider drag is one step, 放弃本次修改 needs two clicks and can itself be undone, each
   scope keeps its own history, and Ctrl+Z leaves a text box alone. Every step reaches the form as input + change, the events autosave saves. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
let chromium;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const BASE='http://megulit.test/harness.html';
const HTML=`<!doctype html><meta charset="utf-8"><body style="margin:40px;font:14px sans-serif">
<div id="head"></div>
<form id="f">
 <label class="settings-row">日文字号 <input type="range" name="japaneseSize" min="10" max="60" step="1" value="27" style="width:500px"></label>
 <label class="settings-row">注音 <input type="checkbox" name="furigana" checked></label>
 <label class="settings-row">阴影 <select name="shadow"><option value="outline">描边</option><option value="soft">柔和阴影</option><option value="off">关闭</option></select></label>
 <label class="settings-row">备注 <input type="text" name="note" value=""></label>
</form>
<script type="module">
 import {mountSettingsHistory,resetSettingsHistory} from '/web/settings-history.js';
 const form=document.getElementById('f'),labels={japaneseSize:'日文字号',furigana:'注音',shadow:'阴影',note:'备注'};
 window.saved=[];form.addEventListener('change',e=>window.saved.push([e.target.name,e.target.type==='checkbox'?e.target.checked:e.target.value]));
 window.mount=key=>{window.history_?.stop();window.history_=mountSettingsHistory({form,key,host:document.getElementById('head'),locale:'zh',label:n=>labels[n]});};
 window.reset=resetSettingsHistory;window.values=()=>({size:form.japaneseSize.value,furigana:form.furigana.checked,shadow:form.shadow.value});
 window.set=(name,value)=>{const e=form.elements[name];if(e.type==='checkbox')e.checked=value;else e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));};
 window.mount('text|');window.ready=true;
</script>`;
const page=(name,fn)=>test(name,{skip:!chromium&&'no playwright-core'},async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{const p=await (await browser.newContext({viewport:{width:900,height:500}})).newPage();
  await p.route('http://megulit.test/**',route=>{const u=new URL(route.request().url());if(u.pathname==='/harness.html')return route.fulfill({contentType:'text/html',body:HTML});
   const f=path.join(root,decodeURIComponent(u.pathname));return fs.existsSync(f)?route.fulfill({path:f,contentType:'text/javascript'}):route.fulfill({status:404,body:''});});
  await p.goto(BASE);await p.waitForFunction(()=>window.ready);await fn(p);}
 finally{await browser.close();}});
const values=p=>p.evaluate(()=>window.values());
const button=(p,cls)=>p.locator('#head .'+cls);
const tick=p=>p.waitForTimeout(650);

page('undo and redo walk several steps back to how the page opened and forward again',async p=>{
 assert.equal(await button(p,'sh-undo').isDisabled(),true,'nothing to undo yet');
 await p.evaluate(()=>window.set('japaneseSize','36'));await tick(p);
 await p.evaluate(()=>window.set('furigana',false));await tick(p);
 await p.evaluate(()=>window.set('shadow','soft'));await tick(p);
 assert.equal(await button(p,'sh-undo').getAttribute('title'),'撤销：阴影 描边 → 柔和阴影 (Ctrl+Z)');
 await button(p,'sh-undo').click();assert.deepEqual(await values(p),{size:'36',furigana:false,shadow:'outline'});
 await button(p,'sh-undo').click();await button(p,'sh-undo').click();
 assert.deepEqual(await values(p),{size:'27',furigana:true,shadow:'outline'},'back to the start');
 assert.equal(await button(p,'sh-undo').isDisabled(),true);
 assert.equal(await button(p,'sh-redo').getAttribute('title'),'重做：日文字号 27 → 36 (Ctrl+Y)');
 const saved=await p.evaluate(()=>window.saved.length);
 await p.keyboard.press('Control+y');await p.keyboard.press('Control+Shift+Z');
 assert.deepEqual(await values(p),{size:'36',furigana:false,shadow:'outline'},'Ctrl+Y and Ctrl+Shift+Z redo');
 assert.ok(await p.evaluate(()=>window.saved.length)>saved,'each step reaches the form as a change, so autosave writes it');
 await p.keyboard.press('Control+z');assert.equal((await values(p)).furigana,true);
 await button(p,'sh-redo').click();await button(p,'sh-redo').click();
 assert.deepEqual(await values(p),{size:'36',furigana:false,shadow:'soft'});
 assert.equal(await button(p,'sh-redo').isDisabled(),true);
});

page('a slider drag is one step, and quick changes of one setting merge',async p=>{
 const box=await p.locator('[name=japaneseSize]').boundingBox(),y=box.y+box.height/2;
 await p.mouse.move(box.x+box.width*0.34,y);await p.mouse.down();
 for(let i=1;i<=12;i++){await p.mouse.move(box.x+box.width*(0.34+i*0.04),y);await p.waitForTimeout(60);}
 await p.waitForTimeout(700);await p.mouse.move(box.x+box.width*0.9,y);await p.mouse.up();
 assert.notEqual((await values(p)).size,'27');
 assert.equal(await p.evaluate(()=>window.history_.state().length),1,'the whole drag, even with a pause, is one step');
 await button(p,'sh-undo').click();assert.equal((await values(p)).size,'27');
 await p.evaluate(()=>{window.set('japaneseSize','30');});await p.waitForTimeout(100);await p.evaluate(()=>{window.set('japaneseSize','33');});await tick(p);
 assert.equal(await p.evaluate(()=>window.history_.state().length),1,'two changes 100 ms apart are one step (the redo of the drag is gone)');
 await p.keyboard.press('Control+z');assert.equal((await values(p)).size,'27');
});

page('放弃本次修改 needs a second click within 3 s, and the restore can be undone',async p=>{
 await p.evaluate(()=>window.set('japaneseSize','40'));await tick(p);await p.evaluate(()=>window.set('shadow','off'));await tick(p);
 const restore=button(p,'sh-restore');
 await restore.click();
 assert.deepEqual(await values(p),{size:'40',furigana:true,shadow:'off'},'one click changes nothing');
 assert.equal(await restore.textContent(),'再点一次确认恢复');
 await p.waitForTimeout(3200);assert.equal(await restore.textContent(),'放弃本次修改','the confirm runs out');
 await restore.click();await restore.click();
 assert.deepEqual(await values(p),{size:'27',furigana:true,shadow:'outline'},'two clicks restore the opened state');
 await button(p,'sh-undo').click();
 assert.deepEqual(await values(p),{size:'40',furigana:true,shadow:'off'},'undo after restore');
});

page('each scope keeps its own history, and Ctrl+Z in a text box is the text box\'s own',async p=>{
 await p.evaluate(()=>window.set('japaneseSize','45'));await tick(p);
 await p.evaluate(()=>window.mount('text|'+'a'.repeat(64)));
 assert.equal(await button(p,'sh-undo').isDisabled(),true,'another game starts with nothing to undo');
 await p.evaluate(()=>window.mount('text|'));
 assert.equal(await button(p,'sh-undo').isDisabled(),false,'the global history is still there');
 await p.locator('[name=note]').focus();await p.keyboard.type('abc');await p.keyboard.press('Control+z');
 assert.equal((await values(p)).size,'45','Ctrl+Z in a text box does not undo a setting');
 await tick(p);await p.evaluate(()=>document.activeElement.blur());
 for(let i=0;i<4&&!(await button(p,'sh-undo').isDisabled());i++)await p.keyboard.press('Control+z');
 assert.deepEqual(await values(p),{size:'27',furigana:true,shadow:'outline'},'outside a text box Ctrl+Z undoes the settings');
 assert.equal(await p.locator('[name=note]').inputValue(),'');
});
