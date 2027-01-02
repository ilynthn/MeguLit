'use strict';
/* 2026-11-26 (オルフレール, Ctrl fast-forward; Cardinal r1/r2: the reader page stopped answering for good after about 89 s). The hook
   sends the skipped text as one line (3996 characters, 8000 char tokens with the translation). Every DOM mutation ran a hit-region report
   in a microtask, and a report reads each token's style and boxes (about 110 ms for 8000 tokens); a typing line mutates every frame, so
   reports ran back to back and the page answered nothing else. The interaction reporter (web/reader/modules/interaction.js) runs in a vm
   with a fake DOM whose box reads cost time on a fake clock. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const SOURCE = fs.readFileSync(path.join(__dirname, '../web/reader/modules/interaction.js'), 'utf8');
const { findBrowser, launch } = require('../services/cardinal/cdp.cjs');

test('first bind reports every painted fragment after layout and skips empty and hidden text', {skip:!findBrowser(),timeout:30000}, async t=>{
  const browser=await launch({viewport:{width:640,height:360}});
  t.after(()=>browser.close());
  const {page}=browser;
  page.route(()=>({headers:{'Content-Type':'text/html; charset=utf-8'},body:`<!doctype html><style>
    body{margin:0}.sentence-window{width:220px}.megulit-gal-bound .sentence-window{width:72px}
    .megulit-cn-output{overflow-wrap:anywhere;font:20px/1.5 monospace}
  </style><div class="sentence-window"><div class="sentence-text"><span class="char-token">光</span></div>
  <div class="megulit-cn-output"></div><div class="megulit-cn-output">翻译文字自动换行</div>
  <div hidden><span class="megulit-translation-char">隐藏</span></div></div>`}));
  await page.goto('https://reader-regions.invalid/');
  await page.evaluate(()=>{window.__megulitTranslateRequest=()=>{};});
  await page.addScriptTag({path:path.join(__dirname,'../web/reader/modules/interaction.js')});
  const result=await page.evaluate(async()=>{
    const line=document.querySelector('.char-token'),[empty,output]=document.querySelectorAll('.megulit-cn-output');
    const hidden=document.querySelector('[hidden] span');
    let reads=0,unpainted=0;
    for(const proto of [Range.prototype,Element.prototype]){
      const original=proto.getClientRects;
      proto.getClientRects=function(){
        const node=this.commonAncestorContainer||this;
        if(node===line||node===output)reads++;
        if(node===empty||node===hidden)unpainted++;
        return original.call(this);
      };
    }
    const sent=new Promise(resolve=>{window.__megulitTranslateRequest=data=>{
      const message=JSON.parse(data);
      if(message.type==='galHitRegions'&&message.regions.length)resolve(message.regions);
    };});
    document.body.classList.add('megulit-gal-bound');
    window.__megulitHitRegionsRefresh(true);
    await new Promise(resolve=>queueMicrotask(()=>queueMicrotask(resolve)));
    const synchronousReads=reads,regions=await sent;
    const range=document.createRange();range.selectNodeContents(output);
    const fragments=[...line.getClientRects(),...range.getClientRects()];
    const covered=fragments.every(r=>regions.some(box=>
      box.x<=r.left&&box.y<=r.top&&box.x+box.width>=r.right&&box.y+box.height>=r.bottom));
    return {synchronousReads,unpainted,covered,fragments:fragments.length};
  });
  assert.ok(result.fragments>=3&&result.covered,'the first native region includes the Japanese and every wrapped translation fragment');
  t.diagnostic(`first bind: ${result.synchronousReads} synchronous text reads, ${result.unpainted} empty/hidden reads`);
  assert.equal(result.synchronousReads,0,'binding must not synchronously lay out the document for its pointer regions');
  assert.equal(result.unpainted,0,'empty and hidden text has no painted fragment to measure');
});
function page(tokens, costPerToken, menu = false, bound = true) {
  let now = 0, boxReads = 0, reports = 0, mutated = null, nextId = 0;
  const heard = {}, micro = [], timers = [], frames = new Map(), sent = [];
  const node = i => ({ closest: () => null, matches: () => false, classList: { contains: () => false }, parentElement: null,
    getClientRects: () => { boxReads++; now += costPerToken; const x = (i % 40) * 20, y = Math.floor(i / 40) * 24; return [{ left: x, top: y, right: x + 20, bottom: y + 20, width: 20, height: 20 }]; } });
  const nodes = Array.from({ length: tokens }, (_, i) => node(i));
  const document = { documentElement: {}, body: { classList: { contains: c => bound && c === 'megulit-gal-bound' }, append() {}, appendChild() {} },
    querySelector: sel => menu && sel === '.megulit-cn-dialog[open]' ? {} : null,
    querySelectorAll: sel => { if (sel.includes('.char-token') && sel.includes('.sentence-placeholder')) { reports++; return nodes; } return []; },
    createElement: () => ({ setAttribute() {}, style: {}, remove() {}, isConnected: false }), addEventListener(type, fn) { (heard[type] ||= []).push(fn); }, elementFromPoint: () => null };
  const window = { __megulitTranslateRequest: p => sent.push(p) };
  vm.runInNewContext(SOURCE, { window, document, devicePixelRatio: 1, innerWidth: 1920, innerHeight: 1080, Date, JSON, Math, Number, Map, WeakSet,
    performance: { now: () => now }, queueMicrotask: fn => micro.push(fn),
    setTimeout: (fn, ms) => { const id=++nextId; timers.push({ id, at: now + ms, fn }); return id; },
    clearTimeout: id => { const i=timers.findIndex(t=>t.id===id); if(i!==-1)timers.splice(i,1); },
    requestAnimationFrame: fn => { const id=++nextId; frames.set(id,fn); return id; }, cancelAnimationFrame: id => frames.delete(id),
    getComputedStyle: () => ({ display: 'inline', visibility: 'visible', opacity: '1', fontSize: '24px', getPropertyValue: () => '' }),
    ResizeObserver: class { observe() {} disconnect() {} }, MutationObserver: class { constructor(fn) { mutated = fn; } observe() {} }, addEventListener() {} });
  const flush = () => { while (micro.length) micro.shift()(); };
  const advance = ms => { const end = now + ms; for (;;) { flush(); timers.sort((a, b) => a.at - b.at); const t = timers[0]; if (!t || t.at > end) break; timers.shift(); now = Math.max(now, t.at); t.fn(); } now = Math.max(now, end); flush(); };
  flush();
  const frame = () => { const pending=[...frames.values()]; frames.clear(); for(const fn of pending)fn(now); flush(); };
  const mutate=()=>mutated([{target:{nodeType:1,closest:()=>menu?{}:null}}]);
  return { get reports() { return reports; }, get now() { return now; }, get boxTime() { return boxReads*costPerToken; }, mutate, press:type=>{for(const fn of heard[type]||[])fn({target:null});}, lineChanged:()=>mutated([{target:document.documentElement},{target:{nodeType:1,closest:sel=>sel==='.sentence-window'?{}:null}}]), bind:()=>{bound=true;mutate();}, force:()=>window.__megulitHitRegionsRefresh(true), advance, frame, sent };
}
test('when a bound WebView delivers no frame the first region still reaches the host',()=>{
  const p=page(1,0,false,false);
  p.bind();p.advance(0);p.force();p.advance(0);
  assert.equal(p.reports,0);
  p.advance(32);
  assert.equal(p.reports,1);
  assert.equal(JSON.parse(p.sent.at(-1)).regions.length,1);
});
test('an open menu reports once per frame and still reports when frames stop', () => {
  const p=page(40,0,true);
  const first=p.reports;
  p.mutate();p.mutate();p.advance(0);
  assert.equal(p.reports,first,'mutations wait for the same frame');
  p.frame();p.advance(32);
  assert.equal(p.reports,first+1,'the frame cancels its fallback');
  p.mutate();p.advance(32);p.frame();
  assert.equal(p.reports,first+2,'the fallback cancels the stalled frame');
  p.mutate();p.force();p.advance(0);
  assert.equal(p.reports,first+3,'a native drag request preempts the pending menu frame');
  p.frame();p.advance(32);assert.equal(p.reports,first+3);
});
test('a 4000-character line (8000 tokens) typing for a second: hit-region reports take at most about a quarter of the time', () => {
  const p = page(8000, 0.014);
  const start = p.now, before = p.reports, boxTime = p.boxTime;
  for (let frame = 0; frame < 60; frame++) { p.mutate(); p.advance(16); }
  const spent = p.boxTime - boxTime, wall = p.now - start;
  assert.ok(p.reports - before <= 4, 'reports in one second of typing: ' + (p.reports - before));
  assert.ok(spent / wall <= 0.3, 'share of time in reports: ' + (spent / wall).toFixed(2));
  p.advance(2000); assert.ok(p.sent.length >= 1, 'the regions still reach the host');
});
test('a page of normal size still reports at once on every change (no delay added)', () => {
  const p = page(40, 0.014);
  const before = p.reports;
  for (let frame = 0; frame < 10; frame++) { p.mutate(); p.advance(0); }
  assert.equal(p.reports - before, 10);
});
test('the last change after a long report is reported (held back, never dropped)', () => {
  const p = page(8000, 0.014);
  p.mutate(); p.advance(0);
  const n = p.reports; p.mutate(); p.advance(0);
  assert.equal(p.reports, n, 'held back right after a long report');
  p.advance(1000); assert.equal(p.reports, n + 1, 'runs once the hold is over');
});
/* 2027-01-02: every message of a typing line (four or five in one frame) was followed by a report of its own */
test('the changes of a line within one frame are reported at once and then once more, before the frame is painted', () => {
  const p=page(40,0);p.advance(100);p.frame();
  const first=p.reports;
  p.lineChanged();p.advance(0);
  assert.equal(p.reports,first+1,'the first one does not wait');
  for(let i=0;i<4;i++){p.lineChanged();p.advance(1);}
  assert.equal(p.reports,first+1,'the others wait for the frame');
  p.frame();
  assert.equal(p.reports,first+2,'and the frame is painted with its regions told');
  p.lineChanged();p.advance(0);p.lineChanged();p.advance(40);
  assert.equal(p.reports,first+4,'no frame comes: they are told all the same');
  p.advance(100);p.frame();p.lineChanged();p.advance(0);p.lineChanged();p.mutate();p.advance(0);
  assert.equal(p.reports,first+6,'a window or a panel that changes does not wait');
  p.advance(100);p.frame();p.press('pointerdown');const before=p.reports;
  for(let i=0;i<3;i++){p.lineChanged();p.advance(1);}
  assert.equal(p.reports,before+3,'nor does what is dragged');
});
test('the colours a line sets on the page do not ask for the theme again, another theme does', () => {
  let asked=0,changed=null;const values={'--theme-background':'#14161b'};
  const root={dataset:{},className:'',style:{getPropertyValue:k=>values[k]||''}};
  const document={documentElement:root,head:{appendChild(){}},getElementById:()=>null,createElement:()=>({})};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../web/reader/modules/controls-b.js'),'utf8'),{document,window:{},
    getComputedStyle:()=>{asked++;return root.style;},MutationObserver:class{constructor(fn){changed=fn;}observe(){}}});
  const start=asked;
  for(let i=0;i<5;i++){values['--megulit-gal-color']='#'+i;changed();}
  assert.equal(asked,start,'no style is worked out for a line');
  values['--theme-background']='#f5f5f7';changed();assert.equal(root.dataset.theme,'light');
  values['--theme-background']='#14161b';changed();assert.equal(root.dataset.theme,undefined);
});
