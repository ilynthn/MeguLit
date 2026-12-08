// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Property tests of the translation context window (docs/bug-ledger.md, docs/assumptions-audit.md「翻译上下文预算」):
   - #1455 (long context: up to 80 previous lines within a budget, the window opening on a block boundary so the provider's
     prefix cache applies): whatever the lines and settings, the window stays within the line limit and the budget, keeps the
     lines in their order, sends nothing at or after the line being translated, opens on a block boundary when nothing had to
     go, and drops nothing when everything fits;
   - #1128 (死に逝く君、館に芽吹く憎悪（濒死之君、馆中萌芽的憎恶）: the line went out as its own context and came back translated
     twice): through the translation service, the context never carries the line being translated and only carries lines
     the reader showed before it;
   - #1455 migrate(): the one-time move of the stored default runs once, keeps every value the user chose and every other key.
   The budget counts tokens (lineTokens / TOKENS) or, after the owner's 2026-12-08 change, characters (lineChars / CHARS):
   the tests read whichever the module exports and pass the budget under both option names. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {check,checkAsync,gen}=require('./helpers/prop.cjs');
const budget=require('../core/context-budget.cjs');
const {createTranslationService}=require('../core/providers.cjs');

const BOUNDS=budget.CHARS||budget.TOKENS;
const lineCost=budget.lineChars||budget.lineTokens;
const clamp=(v,{min,max})=>Math.max(min,Math.min(max,Math.round(v)));
const historyGen=gen.array(gen.tuple(gen.int(1,3),gen.string(['kana','kanji','punct','ascii'],{min:1,max:90}),gen.string(['ascii','kanji'],{max:120})),{max:110});
const lines=h=>{let p=0;return h.map(([gap,source,translation])=>({position:(p+=gap),source,...(translation?{translation}:{})}));};
const options=(L,B)=>({contextLines:L,contextTokens:B,contextChars:B});

test('#1455: the window stays within the line limit and the budget, in order, before the line being translated', () => {
 check('pick bounds',gen.tuple(historyGen,gen.int(-5,100),gen.int(0,20000),gen.int(0,4)),([h,L,B,ahead])=>{
  const all=lines(h);const next=(all.at(-1)?.position??0)+1+ahead;
  const out=budget.pick(all,options(L,B),next);
  const limit=clamp(L,budget.LINES),cap=clamp(B,BOUNDS);
  assert.ok(out.length<=limit,`${out.length} lines > limit ${limit}`);
  assert.ok(out.reduce((n,x)=>n+lineCost(x),0)<=cap,'over the budget');
  for(const x of out){assert.ok(all.includes(x),'a line that was not a candidate');assert.ok(x.position<next,'a line at or after the one translated');}
  for(let i=1;i<out.length;i++)assert.ok(out[i].position>out[i-1].position,'out of order');
  /* what is sent is the newest stretch: every candidate after the first one sent is sent too */
  if(out.length)assert.deepEqual(out,all.filter(x=>x.position>=out[0].position&&x.position<next));
 },{seed:1455,runs:800,budget:300});
});

test('#1455: with room to spare the window is every line since the block boundary, and drops nothing that fits', () => {
 check('pick alignment',gen.tuple(historyGen,gen.int(1,80)),([h,L])=>{
  const all=lines(h);if(!all.length)return;const next=all.at(-1).position+1;
  const block=budget.blockFor(L);const start=Math.ceil((next-L)/block)*block;
  const window=all.filter(x=>x.position>=start);
  const out=budget.pick(all,options(L,BOUNDS.max),next);
  if(window.reduce((n,x)=>n+lineCost(x),0)<=BOUNDS.max)assert.deepEqual(out,window);
  else assert.ok(out.length<window.length);
 },{seed:1456,runs:600,budget:300});
});

test('#1455: consecutive lines of one block open their window on the same line (the prefix the provider caches)', () => {
 /* the window opens at ceil((next-limit)/block)*block: the `block` lines whose next-limit falls in one block share that opening */
 check('shared prefix',gen.tuple(gen.int(1,80),gen.int(1,20)),([L,k])=>{
  const block=budget.blockFor(L);const all=[];for(let p=0;p<L+k*block+2;p++)all.push({position:p,source:'あいうえお'});
  const first=[];for(let next=L+(k-1)*block+1;next<=L+k*block;next++){const out=budget.pick(all.filter(x=>x.position<next),options(L,BOUNDS.max),next);first.push(out[0]?.position);}
  assert.deepEqual([...new Set(first)],[k*block],`window openings ${first}`);
 },{seed:1457,runs:300});
});

/* a translation service whose model records the context it was sent */
function service(){
 const sent=[];
 const s=createTranslationService(async(url,request)=>{
  const user=JSON.parse(request.body).messages.at(-1).content;let current=user,previous=[];
  try{const j=JSON.parse(user);current=j.current;previous=j.previous||[];}catch{}
  sent.push({current,previous:previous.map(p=>p.source)});
  return {ok:true,json:async()=>({choices:[{message:{content:'译'+sent.length}}]})};
 },'fixture-key');
 return {s,sent};
}
test('#1128 #1455: through the service, the context is earlier shown lines only, never the line itself, within the limit', async () => {
 const lineGen=gen.string(['kana','kanji'],{min:4,max:24});
 await checkAsync('service context',gen.tuple(gen.array(gen.tuple(lineGen,gen.bool()),{min:1,max:30}),gen.int(1,12)),async([stream,L])=>{
  const {s,sent}=service();const shown=[];const o={provider:'gpt',contextEnabled:true,contextLines:L};
  for(const [text,ask] of stream){s.observeSource(text);shown.push(text);if(!ask)continue;
   await s.translate(text,o);const last=sent.at(-1);
   assert.equal(last.current,text);
   assert.ok(!last.previous.includes(text),'the line is in its own context');
   assert.ok(last.previous.length<=L,`${last.previous.length} context lines > ${L}`);
   /* in the order shown, all from before this line */
   const before=shown.slice(0,shown.lastIndexOf(text));let at=-1;
   for(const p of last.previous){const k=before.indexOf(p,at+1);assert.ok(k>at,`context line ${JSON.stringify(p)} not shown before, in order`);at=k;}}
 },{seed:1128,runs:60});
});

test('#1455: migrate() runs once, keeps the user\'s own values and every other key', () => {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-prop-ctx-'));
 try{
  const prefsGen=gen.tuple(gen.oneOf([undefined,4,1,8,12,40,80]),gen.oneOf([undefined,true,false]),gen.oneOf([undefined,0,600]),gen.oneOf([undefined,1]),gen.oneOf([undefined,1]),gen.string(['ascii','kana'],{max:6}));
  check('migrate',prefsGen,([contextLines,contextEnabled,memoryTokens,contextMigrated,memoryMigrated,other])=>{
   const file=path.join(dir,'preferences.json');
   const before=Object.fromEntries(Object.entries({contextLines,contextEnabled,memoryTokens,contextMigrated,memoryMigrated,other}).filter(([,v])=>v!==undefined));
   fs.writeFileSync(file,JSON.stringify(before));
   const first=budget.migrate(dir);const after=JSON.parse(fs.readFileSync(file,'utf8'));
   for(const [k,v] of Object.entries(before)){if(k==='contextLines'&&v===budget.LINES.old&&contextMigrated!==1)continue;if(k==='memoryTokens'||k==='other'||k==='contextEnabled'||k==='contextLines')assert.deepEqual(after[k],v,`${k} changed`);}
   if(contextMigrated!==1&&contextLines===budget.LINES.old)assert.equal(after.contextLines,budget.LINES.default);
   assert.equal(after.contextMigrated,1);assert.equal(after.memoryMigrated,1);
   const bytes=fs.readFileSync(file,'utf8');
   assert.equal(budget.migrate(dir),false,'a second run reports a change');
   assert.equal(fs.readFileSync(file,'utf8'),bytes,'a second run rewrote the file');
   if(contextMigrated===1)assert.equal(first,false,'a migrated file notifies again');
  },{seed:1129,runs:200});
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
