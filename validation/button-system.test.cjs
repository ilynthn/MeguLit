'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-12 (owner: 方形按钮和系统按钮全部换掉，主次按钮用网盘那套毛玻璃) one button system for the main window, web/buttons.css: primary,
   secondary, text, icon, danger and segmented buttons drawn from the theme tokens, with the old class names mapped onto them.
   - the stylesheet defines every public class from theme variables only and the main window loads it
   - in the real main window (headless Edge, the real service), dark and light, no button with a label on 复习 (Anki offline), 工具,
     假名, 设置 and Anki 制卡 is drawn square or as a bare system button */
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),test=require('node:test');
const {startService,startWeb,startEdge}=require('./library-views-perf.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const WEB=path.join(__dirname,'..','web');

test('web/buttons.css defines the public buttons from theme variables and the main window loads it',()=>{
 const css=fs.readFileSync(path.join(WEB,'buttons.css'),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
 for(const name of ['mg-btn-primary','mg-btn','mg-btn-text','mg-btn-icon','mg-btn-danger','mg-seg','mg-links'])assert.match(css,new RegExp(`\\.${name}(?![\\w-])`),`.${name}`);
 /* the old names wear the same buttons */
 for(const old of ['danger-outline','stg-rs','tv-mode'])assert.match(css,new RegExp(`\\.${old}(?![\\w-])`),`.${old} is mapped`);
 /* colours come from the theme: no hex or rgb() colour outside a token definition */
 const loose=[...css.matchAll(/(?<![-\w])(?:color|background(?:-color)?|border(?:-color)?)\s*:\s*([^;}]*)/g)].map(m=>m[1]).filter(v=>/#[0-9a-f]{3,8}\b|rgba?\(/i.test(v)&&!/var\(--/.test(v));
 assert.deepEqual(loose,[],'colours outside the theme tokens');
 const html=fs.readFileSync(path.join(WEB,'index.html'),'utf8');
 assert.ok(html.indexOf('href="buttons.css"')>html.indexOf('href="controls-b.css"'),'buttons.css loads after the control system it builds on');
});

/* every visible labelled button that is square-cornered or still the browser's own button (navigation rows, card-sized tiles and the
   reader mock in the live preview are not buttons in this sense) */
const SQUARE=`(()=>{const out=[];for(const b of document.querySelectorAll('.main button,.main .btn,.main input[type=button],.main input[type=submit],dialog[open] button')){
 if(b.closest('.sp-preview,.titlebar,.top-bar,.settings-nav,.megulit-color-panel,.sc-seg,.segmented'))continue;const r=b.getBoundingClientRect();if(r.width<48||r.height<24||r.height>72||!b.getClientRects().length)continue;
 const text=(b.textContent||b.value||'').trim();if(!text)continue;const s=getComputedStyle(b);if(s.visibility==='hidden'||Number(s.opacity)===0)continue;
 const radius=Math.min(...['borderTopLeftRadius','borderTopRightRadius','borderBottomLeftRadius','borderBottomRightRadius'].map(k=>parseFloat(s[k])||0));
 const drawn=s.backgroundColor!=='rgba(0, 0, 0, 0)'||s.backgroundImage!=='none'||parseFloat(s.borderTopWidth)>0;
 if(s.appearance==='button'||s.appearance==='auto'&&b.tagName==='INPUT'||drawn&&radius<6)out.push(text.slice(0,16)+' r'+radius);}return out;})()`;

test('no square or system buttons on 复习, 工具, 假名 and 设置 in either theme',async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megu-buttons-'));const root=path.join(temp,'root');fs.mkdirSync(root);
 const service=startService(root);let web,edge;
 t.after(async()=>{await edge?.stop();web?.close();await service.stop();await sleep(300);fs.rmSync(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});});
 await service.call({action:'settings_save',scope:'anki',values:{ankiUrl:'http://127.0.0.1:9/',ankiAutoStart:false,ankiPath:''}});
 web=await startWeb(service);
 try{edge=await startEdge(path.join(temp,'edge'));}catch(error){if(error.message==='EDGE_NOT_FOUND')return t.skip('Edge unavailable');throw error;}
 const {send,evaluate}=edge;
 await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 await openAppPage(edge,'home',`http://127.0.0.1:${web.address().port}/#%7B%7D`);await sleep(1200);
 const quiet=`(()=>{document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});return 1;})()`;
 const found=[];
 for(const theme of ['dark','light']){
  await service.call({action:'save_preferences',values:{themeMode:theme}});await evaluate(`(()=>{document.documentElement.dataset.theme=${JSON.stringify(theme)};return 1;})()`);
  for(const [route,tab,section] of [['learning','review'],['tools',''],['learning','kana'],['settings','','general'],['settings','','anki']]){
   await evaluate(quiet);await evaluate(`(async()=>{await window.__megulitTest.navigate(${JSON.stringify(route)},${JSON.stringify(tab)});return 1;})()`);await sleep(1800);
   if(section){await evaluate(`(()=>{document.querySelector('.settings-nav [data-section="${section}"]')?.click();return 1;})()`);await sleep(1500);}
   await evaluate(quiet);
   for(const hit of await evaluate(SQUARE))found.push(`${theme} ${route}/${tab||section||''}: ${hit}`);
  }
 }
 assert.deepEqual(found,[],'square or system buttons');
});
