// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-01 Alt+T in English and Japanese: no Chinese on any page, in what is shown, in a tip, in a name read aloud or in a hint inside a
   box. Every page is opened, folds and hidden fields included, with each translation engine chosen and with the states a game sends. */
const test=require('node:test'),assert=require('node:assert/strict');
const {withReader,openMenu,hasEdge,menu}=require('./helpers/altt-reader.cjs');

const {ENGINES}=require('../core/engines.cjs');

const HAN=/[\u3400-\u9fff]/;
/* characters Japanese does not use: whatever Shift_JIS cannot write is a simplified Chinese form here */
const JAPANESE=new Set();{const sjis=new TextDecoder('shift_jis');for(let a=0x81;a<0xfd;a++)for(let b=0x40;b<0xfd;b++)JAPANESE.add(sjis.decode(Uint8Array.of(a,b)));}
/* names, kept as they are written everywhere */
const NAMES=new Set([
 'BIZ UD明朝','BIZ UDP明朝', // font family names
 '中文','日本語', // the language picker names each language in itself
 '魚魚棟','这位同学 (Karaik)','穂乃井たくみ','漢字でGO!','Artemis Engine 公式サイト', // people, works and sites in the credits
]);
/* content, not interface text: the sample line and choices the previews draw (game text with its translation), what the user typed,
   and the title of a bound window */
const CONTENT='.megulit-log-preview,.megulit-look-choice-sample,.char-token,.megulit-log-tr,[data-menu-game]';
/* spelled the same in Japanese, and right there */
const SAME=new Set(['文字','原文','保存','不透明度（%）','不透明度','左右','上下','音量','位置','左','右']);

const read=`[...document.querySelectorAll('${menu},${menu} *')].filter(n=>!n.closest('style,script,${CONTENT}')).flatMap(n=>{
 const page=n.closest('[data-menu-category]')?.dataset.menuCategory||'menu';
 return [...[...n.childNodes].filter(c=>c.nodeType===3).map(c=>c.data),...['title','data-mg-tip','aria-label','aria-description','placeholder','data-placeholder','label'].map(a=>n.getAttribute(a)),
  n.matches('textarea[readonly]')?n.value:''].map(s=>(s||'').trim()).filter(Boolean).map(s=>page+': '+s);})`;
const wait=ms=>`new Promise(r=>setTimeout(r,${ms}))`;

/* everything the menu says in the language of the moment */
async function everything(cdp){
 const seen=new Set(),take=async()=>{for(const s of await cdp.evaluate(read))seen.add(s);};
 const keys=await cdp.evaluate(`[...document.querySelectorAll('${menu} [data-menu-key]')].filter(b=>b.checkVisibility()).map(b=>b.dataset.menuKey)`);
 assert.ok(keys.length>=10,`Alt+T 的页签没有全部出现：${keys}`);
 for(const key of keys){await openMenu(cdp,key);await take();}
 const engines=await cdp.evaluate(`[...document.querySelector('${menu} [name=provider]').options].map(o=>o.value)`);
 assert.ok(engines.length>10);
 for(const id of engines){
  await cdp.evaluate(`(()=>{const s=document.querySelector('${menu} [name=provider]');s.value=${JSON.stringify(id)};s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await cdp.evaluate(wait(20));await take();
 }
 for(const m of [
  {processAttached:true,streamSelected:true,receivedText:true,hookProfile:'embed',hookHide:true,hookCaptureCharacters:36,hookVisualVerified:true,hookCheckState:'verified',hookCheckedAt:1,replacementState:'callback-acknowledged',hookMessage:'已收到真实游戏台词；原文替换状态请见分阶段诊断',
   hookThreads:[{id:'1',name:'KiriKiri',selected:true,embeddable:true},{id:'2',name:'TextOutA',hideTrying:true},{id:'3',name:'GetGlyph'},{id:'4',name:'DrawText',hideOnly:true}]},
  {hookProfile:'read',hookVisualVerified:false,hookCheckState:'visible',replacementState:'clear-requested',readModeHint:true,hookCheckedAt:0,hookCheckMessage:'画面未确认：画面读取失败',hookMessage:'Hook 通信无响应；正在自动重连'},
  {hookProfile:'off',processAttached:false,streamSelected:false,receivedText:false,replacementState:'unverified',hookThreads:[],hookEmbedUnsupported:true,hookMessage:'游戏进程已退出，等待游戏重新启动后自动绑定'},
 ]){await cdp.evaluate(`window.__megulitChinese.galStatus(${JSON.stringify(m)})`);await cdp.evaluate(wait(60));await take();}
 await cdp.evaluate(`window.__megulitChinese.galStatus({hookEmbedUnsupported:false,readModeHint:false})`);
 return seen;
}
/* the sample prompt's glossary line shows game words on purpose */
const text=s=>s.slice(s.indexOf(': ')+2).replace(/^(?:Glossary: |用語：).*$/m,'');
const chinese={
 en:list=>list.filter(s=>HAN.test(text(s))&&!NAMES.has(text(s))),
 ja:(list,zh)=>list.filter(s=>{const t=text(s);return HAN.test(t)&&!NAMES.has(t)&&([...t].some(c=>HAN.test(c)&&!JAPANESE.has(c))||zh.has(s)&&!SAME.has(t));}),
};

for(const lang of ['en','ja'])test(`Alt+T 在${lang==='en'?'英文':'日文'}界面里没有中文`,{skip:!hasEdge&&'没有找到 Edge',timeout:120000},()=>withReader(async(cdp,load)=>{
 await load();
 await cdp.evaluate(`window.__megulitEngines=${JSON.stringify(ENGINES)}`);
 /* the menu opened in Chinese, the language picked while it is open */
 await openMenu(cdp,'translate');const zh=await everything(cdp);
 await cdp.evaluate(`window.__megulitI18n.set('${lang}')`);await cdp.evaluate(wait(100));
 assert.deepEqual(chinese[lang]([...await everything(cdp)],zh),[],'菜单开着时切换语言');
 /* the menu built in that language */
 await cdp.evaluate(`window.__megulitChinese.toggleGalMenu()`);await cdp.evaluate(wait(700));
 assert.equal(await cdp.evaluate(`!!document.querySelector('${menu}')`),false,'菜单应该已经关上');
 await openMenu(cdp,'translate');
 assert.deepEqual(chinese[lang]([...await everything(cdp)],zh),[],'用这种语言打开菜单');
}));
