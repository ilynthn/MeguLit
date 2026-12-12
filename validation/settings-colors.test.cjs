'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-12 设置 → 文字与注音 colour controls (owner: 颜色选择器紧凑、成对放一行、文字阴影挨着它管的东西、渐变起点在条上拖), in the real main
   window (headless Edge, the real service): every colour is a small swatch with its hex value next to it, 文字阴影 sits in the same row as
   the two text colours, each gradient column shows its colours as one bar with the 起点 handle on it, dragging the handle sets 起点 and
   repaints the bar, and a 常用颜色 chip in the picker sets the colour. */
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),test=require('node:test');
const {startService,startWeb,startEdge}=require('./library-views-perf.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

test('colours are a swatch and a hex value, 文字阴影 sits by the colours, and the gradient start is dragged on its bar',async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megu-settings-colors-'));const root=path.join(temp,'root');fs.mkdirSync(root);
 const service=startService(root);let web,edge;
 t.after(async()=>{await edge?.stop();web?.close();await service.stop();await sleep(300);fs.rmSync(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});});
 await service.call({action:'settings_save',scope:'text',values:{textGradient:true,textGradientTop:'#ffffff',textGradientBottom:'#3366ff',textGradientStart:0}});
 web=await startWeb(service);
 try{edge=await startEdge(path.join(temp,'edge'));}catch(error){if(error.message==='EDGE_NOT_FOUND')return t.skip('Edge unavailable');throw error;}
 const {send,evaluate}=edge;
 const until=async(what,expr,ms=60000)=>{const end=Date.now()+ms;for(;;){const v=await evaluate(expr).catch(()=>false);if(v)return v;assert.ok(Date.now()<end,what);await sleep(200);}};
 await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 await openAppPage(edge,'home',`http://127.0.0.1:${web.address().port}/#%7B%7D`);await sleep(1200);
 await evaluate(`(()=>{document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});return 1;})()`);
 await until('the settings tab',`(()=>{const b=[...document.querySelectorAll('button,a')].find(e=>/^(设置|Settings)$/.test(e.textContent.trim()));if(!b)return false;b.click();return true;})()`);
 await until('文字与注音',`(()=>{const b=document.querySelector('.settings-nav [data-section=text]');if(!b)return false;b.click();return true;})()`);
 await until('the colour fields',`!!document.querySelector('#advanced-settings-form .sc-cell .megulit-color-field')`);
 const tab=name=>evaluate(`(()=>{const b=[...document.querySelectorAll('#advanced-settings-form .settings-page-tabs [data-page]')].find(e=>e.textContent.trim()===${JSON.stringify(name)});b.click();return 1;})()`);
 await tab('颜色与描边');await sleep(500);
 const colours=await evaluate(`(()=>{const f=document.querySelector('#advanced-settings-form');const field=n=>f.elements.namedItem(n).__megulitColorField;
  const one=n=>{const e=field(n),sw=e?.querySelector('.megulit-color-swatch').getBoundingClientRect(),hex=e?.querySelector('.megulit-color-text');
   return e&&{swatch:[Math.round(sw.width),Math.round(sw.height)],hex:/^#[0-9A-F]{6}$/.test(hex.value),hexShown:hex.getBoundingClientRect().width>60,copyShown:!!e.querySelector('.megulit-color-copy').getClientRects().length};};
  const shadowSelect=f.elements.namedItem('shadow'),shadow=shadowSelect?.closest('.settings-row')?.querySelector('.sc-seg')&&shadowSelect.closest('.sc-cells'),text=f.elements.namedItem('textColor').closest('.sc-cells');
  return {text:one('textColor'),outline:one('japaneseOutlineColor'),shadowByColours:!!shadow&&shadow===text};})()`);
 assert.deepEqual(colours.text,{swatch:[34,34],hex:true,hexShown:true,copyShown:false},'未读文字颜色 is a small swatch with its hex value');
 assert.equal(colours.outline?.hexShown,true,'描边颜色 too');
 assert.equal(colours.shadowByColours,true,'文字阴影 sits in the same row as the text colours');
 await tab('文字渐变');await sleep(500);
 const bar=`(()=>{const b=document.querySelector('#advanced-settings-form .sc-grad-bar'),r=b?.querySelector('input[type=range][name=textGradientStart]');if(!b||!r)return null;const box=b.getBoundingClientRect();
  return {x:box.x,y:box.y,w:box.width,h:box.height,value:r.value,paint:b.style.getPropertyValue('--sc-grad'),top:document.querySelector('#advanced-settings-form [name=textGradientTop]').closest('.sc-cells')===document.querySelector('#advanced-settings-form [name=textGradientBottom]').closest('.sc-cells')};})()`;
 await evaluate(`(()=>{document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});document.querySelector('#advanced-settings-form .sc-grad-bar')?.scrollIntoView({block:'center'});return 1;})()`);await sleep(600);
 const before=await evaluate(bar);
 assert.ok(before,'the 未读 column has a gradient bar holding the 起点 slider');
 assert.equal(before.top,true,'上色 and 下色 sit in one row');
 assert.match(before.paint,/#ffffff 0%,\s*#ffffff 0%,\s*#3366ff 100%/i);
 /* drag the handle from the left end to the middle of the bar: 起点 follows the pointer (0–95 % over the bar) */
 const y=before.y+before.h/2;
 assert.equal(await evaluate(`document.elementFromPoint(${before.x+2},${before.y+before.h/2})?.name||document.elementFromPoint(${before.x+2},${before.y+before.h/2})?.className`),'textGradientStart','the handle is under the pointer');
 await send('Input.dispatchMouseEvent',{type:'mousePressed',x:before.x+2,y,button:'left',clickCount:1});
 for(let i=1;i<=10;i++){await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:before.x+2+(before.w/2-2)*i/10,y,button:'left',buttons:1});await sleep(30);}
 await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:before.x+before.w/2,y,button:'left',clickCount:1});await sleep(300);
 const after=await evaluate(bar);
 assert.ok(Math.abs(Number(after.value)-50)<=3,`起点 follows the handle to the middle: ${after.value}`);
 assert.match(after.paint,new RegExp(`#ffffff ${after.value}%,\\s*#3366ff 100%`,'i'),'the bar repaints');
 /* a 常用颜色 chip in the picker sets the colour */
 await evaluate(`(()=>{const s=document.querySelector('#advanced-settings-form [name=textGradientBottom]').__megulitColorField.querySelector('.megulit-color-swatch');s.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));s.click();return 1;})()`);
 await until('the presets',`!!document.querySelector('.megulit-color-panel .sc-color-presets button')`,5000);
 const chip=await evaluate(`(()=>{const b=[...document.querySelectorAll('.megulit-color-panel .sc-color-presets button')].find(e=>e.getAttribute('aria-label')==='#FFD6E0');if(!b)return [...document.querySelectorAll('.megulit-color-panel .sc-color-presets button')].map(e=>e.outerHTML).join(' ');b.click();return 'ok';})()`);
 assert.equal(chip,'ok');await sleep(300);
 assert.equal(await evaluate(`document.querySelector('#advanced-settings-form [name=textGradientBottom]').value`),'#ffd6e0');
 for(let i=0;i<50&&(await service.call({action:'settings_get',profile:''})).values.text.textGradientBottom!=='#ffd6e0';i++)await sleep(100);
 assert.equal((await service.call({action:'settings_get',profile:''})).values.text.textGradientBottom,'#ffd6e0','and it is saved');
});
