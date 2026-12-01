// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const {pathToFileURL} = require('node:url');
const {spawnSync} = require('node:child_process');
const {HookNative} = require('../../core/hook-native.cjs');
const {read} = require('../../services/script-model.cjs');

const script = [
  '[if exp="f.a"]アリス[endif][if exp="!f.a"]ボブ[endif]は来た。[p][cm]',
  "🌟[明日'あした]と[明日'あす]。[p][cm]",
  '[font color=0xff0000]赤だ。[p]',
  '[font color=default]戻った。[p]',
  '[font color=0xff0000]もう一度。[p]',
  '[font color=&f.ink]色は未確定。[p]'
].join('\n');
const inputs=['アリスは来た。','ボブは来た。','🌟明日と明日。','赤だ。','戻った。','もう一度。','色は未確定。'];

function render(root) {
  const dir=path.join(root,'game');
  fs.mkdirSync(dir);
  fs.mkdirSync(path.join(root,'native'));
  fs.copyFileSync(process.env.TEST_ENGINE,path.join(root,'native',path.basename(process.env.TEST_ENGINE)));
  fs.writeFileSync(path.join(dir,'main.ks'),'\uFEFF'+script);
  const hooks = new HookNative({native:dir,hook:dir,logs:root},()=>{},()=>{});
  clearInterval(hooks.timer);
  hooks.trace=()=>{};
  hooks.setScriptModel(read(root,path.join(dir,'game.exe'),'kirikiri'));
  const messages=inputs.map((text,i)=>{
    hooks.emitSource(text,'live','kirikiri',i+1);
    return {...hooks.state};
  });
  const modules=path.resolve(__dirname,'../../web/reader/modules');
  const scripts=['game-style','furigana','ruby-layout','gal','hook-reader','text-position'].map(name=>
    '<script src="'+pathToFileURL(path.join(modules,name+'.js')).href+'"></script>').join('');
  const html=path.join(root,'replay.html');
  fs.writeFileSync(html,`<meta charset="utf-8"><style>body{color:white;background:#111;font:32px sans-serif;margin:60px}</style>
    <body class="megulit-gal-bound"><main><div class="sentence-window"></div></main>
    <script>window.__megulitChinese={setTranslationVisible(){},localTokenize:async()=>[]};window.__megulitTranslateRequest=()=>{};</script>
    ${scripts}<pre id="results"></pre><script>(async()=>{
      const b=window.__megulitChinese,rows=[];
      for(const m of ${JSON.stringify(messages).replace(/</g,'\\u003c')}) {
        b.galStatus(m);
        const sentence=document.querySelector('.megulit-hook-reader .sentence-text');
        if(!sentence){rows.push({text:'',ruby:[],ink:[]});continue;}
        await b.prepareRuby(sentence);
        const glyphs=[...sentence.querySelectorAll('.char-token')];
        rows.push({text:glyphs.map(g=>g.textContent).join(''),ink:glyphs.map(g=>getComputedStyle(g).webkitTextFillColor),
          ruby:[...sentence.querySelectorAll('[data-megulit-reading]')].map(n=>[n.textContent,n.dataset.megulitReading])});
      }
      document.querySelector('#results').textContent=JSON.stringify(rows);
    })().catch(e=>document.querySelector('#results').textContent=String(e))</script></body>`);
  const browser=process.env.MEGULIT_EDGE || (process.platform==='win32'?
    [process.env['ProgramFiles(x86)'],process.env.ProgramFiles].map(d=>path.join(d,'Microsoft/Edge/Application/msedge.exe')).find(fs.existsSync):'google-chrome');
  const proc=spawnSync(browser,['--headless','--no-sandbox','--disable-gpu','--disable-extensions','--no-first-run',
    '--user-data-dir='+path.join(root,'browser'),'--virtual-time-budget=2500','--dump-dom',pathToFileURL(html).href],
    {encoding:'utf8',windowsHide:true,timeout:45000,maxBuffer:12*1024*1024});
  if (proc.error) throw proc.error;
  assert.equal(proc.status,0,proc.stderr);
  const result=proc.stdout.match(/<pre id="results">([^<]*)<\/pre>/);
  assert.ok(result,'rendered page results');
  return JSON.parse(result[1]);
}

test('KAG script to the painted reader',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'kag-render-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:150}));
  const rows=render(root);
  await t.test('both conditional alternatives appear',()=>assert.deepEqual(rows.slice(0,2).map(r=>r.text),inputs.slice(0,2)));
  await t.test('ruby stays on each occurrence after an astral character',()=>assert.deepEqual(rows[2].ruby,[['明日','あした'],['明日','あす']]));
  await t.test('default and dynamic ink restore the ordinary glyph colour',()=>{
    for(const i of [3,5])assert.ok(rows[i].ink.length && rows[i].ink.every(c=>c==='rgb(255, 0, 0)'));
    for(const i of [4,6])assert.ok(rows[i].ink.length && rows[i].ink.every(c=>c==='rgb(255, 255, 255)'));
  });
});
