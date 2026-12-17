// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');

/* 2026-12-17: a :has() on the root (or on body) made every inserted element anywhere in the page restyle the whole document,
   211 ms per insertion with the card wall shown (validation/has-insert-recalc.test.cjs), and the library's view switch lost its
   arrival on slow PCs (#2526). Chromium marks the root as affected by :has() the first time such a rule is matched and never
   clears the mark, so one rule is enough, and taking it out of a live page does not help. #2507 replaced the two in
   titlebar-rows.css with a data attribute that syncTopTabs (web/app.js) keeps in step. State that the page needs at the root is
   written there by script, not queried with :has(). Every stylesheet and inline <style> under web/ is checked, nested rules with
   their parents' selectors. */

const WEB=path.join(__dirname,'..','web');
const sources=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{const file=path.join(dir,entry.name);
 if(entry.isDirectory())return entry.name==='node_modules'?[]:sources(file);
 if(entry.name.endsWith('.css'))return [{file,css:fs.readFileSync(file,'utf8')}];
 if(entry.name.endsWith('.html'))return [...fs.readFileSync(file,'utf8').matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m=>({file,css:m[1]}));
 return [];});

// Splits a selector list on its top-level commas.
function splitList(text){const out=[];let depth=0,cur='',quote='';
 for(const ch of text){if(quote){cur+=ch;if(ch===quote)quote='';continue;}if(ch==='"'||ch==="'"){quote=ch;cur+=ch;continue;}
  if(ch==='('||ch==='[')depth++;if(ch===')'||ch===']')depth--;if(ch===','&&!depth){out.push(cur.trim());cur='';}else cur+=ch;}
 if(cur.trim())out.push(cur.trim());return out;}

// Every style rule's selectors, with nested rules written out against their parents (& or a descendant).
function selectors(css){
 css=css.replace(/\/\*[\s\S]*?\*\//g,c=>c.replace(/[^\n]/g,' '));
 const out=[],stack=[];let head='',line=1,quote='';
 for(let i=0;i<css.length;i++){const ch=css[i];if(ch==='\n')line++;
  if(quote){head+=ch;if(ch===quote&&css[i-1]!=='\\')quote='';continue;}
  if(ch==='"'||ch==="'"){quote=ch;head+=ch;continue;}
  if(ch==='{'){const text=head.trim();head='';
   if(text.startsWith('@')){stack.push({kind:/^@(media|supports|container|layer|scope|document)\b/.test(text)?'group':'other'});continue;}
   if(stack.some(s=>s.kind==='other')){stack.push({kind:'other'});continue;}
   const parent=[...stack].reverse().find(s=>s.kind==='rule'),own=splitList(text);
   const list=parent?own.map(s=>s.includes('&')?s.replace(/&/g,':is('+parent.list.join(', ')+')'):':is('+parent.list.join(', ')+') '+s):own;
   stack.push({kind:'rule',list});for(const selector of list)out.push({selector,line});continue;}
  if(ch==='}'){stack.pop();head='';continue;}
  if(ch===';'){head='';continue;}
  head+=ch;}
 return out;}

// A compound that is the root or body itself and carries a :has() of its own.
const PSEUDO='(?:\\((?:[^()]|\\((?:[^()]|\\([^()]*\\))*\\))*\\))?';
const SIMPLE=`(?:\\[[^\\]]*\\]|\\.[\\w-]+|#[\\w-]+|::?[\\w-]+${PSEUDO})`;
const ROOT_HAS=new RegExp(`(?:^|[\\s>+~(,])(?:(?:html|body)(?![\\w-])${SIMPLE}*|${SIMPLE}*:root(?![\\w-])${SIMPLE}*):has\\(`);
// a nested rule under :root, html or body is written out as :is(:root):has(...): unwrap that before looking
const rootHas=selector=>{let s=selector,prev;do{prev=s;s=s.replace(/:is\(((?:html|body|:root)[^(),\s]*)\)/g,'$1');}while(s!==prev);return ROOT_HAS.test(s);};

test('the guard catches a :has() on the root or body and lets other :has() through', ()=>{
 // the two rules #2507 took out of web/titlebar-rows.css
 const before=`:root:has(#app > .app-frame > .titlebar .top-tabs-main > [data-route="novel"][hidden]) {
  --titlebar-height: 76px;
  & #app > .app-frame > .titlebar { display: grid; & .learning-mode span { display: none; } }
 }
 html:not(#tb1):not(#tb2):has(.top-tabs-main > [data-route="novel"][hidden]) body .titlebar > .nav-history { background: transparent !important; }`;
 const found=selectors(before).filter(r=>rootHas(r.selector));
 assert.equal(found.length,4,JSON.stringify(found));
 for(const selector of ['body:has(dialog[open])','html[data-theme=light]:has(.x)','@media(min-width:9px){:root:lang(ja):has(.y){}}',':root{&:has(.z){color:red}}'])
  assert.ok(selectors(selector.includes('{')?selector:selector+'{}').some(r=>rootHas(r.selector)),selector);
 for(const selector of [':root[data-library-merged]:not(#_) #app','.titlebar:has(.top-tabs-util [aria-current="page"]) .tab-ink','html body .settings-row:has(input) .label',
  ':is(html:not(#a) body) .lookup-form>.select-control:not(:has(:not([hidden])))+input','.library-card:has(.game-card:focus-visible) .game-hover>*','tbody:has(tr)','.html:has(.x)','#body:has(.x)'])
  assert.equal(selectors(selector+'{}').some(r=>rootHas(r.selector)),false,selector);
});

test('no stylesheet under web/ puts a :has() on the root or body', ()=>{
 const found=[];
 for(const {file,css} of sources(WEB))for(const {selector,line} of selectors(css))if(rootHas(selector))found.push(`${path.relative(WEB,file)}:${line}  ${selector.replace(/\s+/g,' ').slice(0,160)}`);
 assert.deepEqual(found,[],'a :has() on :root, html or body restyles the whole page on every insertion; write the state as a class or data attribute from script instead:\n'+found.join('\n'));
});
