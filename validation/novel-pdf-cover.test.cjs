// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const test = require('node:test');
const {spawn} = require('node:child_process');
const {createInterface} = require('node:readline');
const { deflateSync } = require('node:zlib');
const { assertReaderDetailsCollapse, openReaderFixture, readerClock, waitForReader } = require('./helpers/novel-reader-test.cjs');
const { listenWeb, startEdge } = require('./library-views-perf.cjs');
const { openStore } = require('../services/store.cjs');
const { dispatch } = require('../services/novel/index.cjs');
const { pageText } = require('../services/novel/comic.cjs');

const edge = [process.env.MEGULIT_EDGE,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(file => file && fs.existsSync(file));
const web = path.resolve(__dirname,'../web');
const stream = (content, properties = '') =>
  '<< ' + properties + ' /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream';
function samplePdf(extra = 0) {
  const width = 1800;
  const height = 2400;
  const blue = Buffer.alloc(width * height * 3, Buffer.from([0, 0, 255]));
  const image = stream(deflateSync(blue).toString('latin1'),
    '/Type /XObject /Subtype /Image /Width ' + width + ' /Height ' + height + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 3 /Kids [3 0 R 4 0 R 8 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 250] /Resources << /Font << /F1 10 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 250] /Resources << /XObject << /Scan 7 0 R >> >> /Contents 6 0 R >>',
    stream('1 0 0 rg 0 0 200 250 re f BT /F1 12 Tf 0 0 0 rg 24 145 Td (Read OpenAI PDF.) Tj ET'),
    stream('q 200 0 0 250 0 0 cm /Scan Do Q'), image,
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 250] /Contents 9 0 R >>',
    stream('0 0 0 rg 0 0 200 250 re f 1 1 1 rg 45 132 102 62 re f 0 0 0 rg ' +
      '61 160 8 10 re f 74 160 8 10 re f 87 160 8 10 re f 100 160 8 10 re f 113 160 8 10 re f 126 160 8 10 re f'),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  if (extra) {
    const kids = Array.from({ length: extra }, (_, i) => `${i + 11} 0 R`);
    objects[1] = `<< /Type /Pages /Count ${3 + extra} /Kids [3 0 R 4 0 R 8 0 R ${kids.join(' ')}] >>`;
    for (const [index] of kids.entries()) {
      const contents = index === 12 ? 5 : 9;
      objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 250] /Resources << /Font << /F1 10 0 R >> >> /Contents ' + contents + ' 0 R >>');
    }
  }
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((object, i) => { offsets.push(pdf.length); pdf += (i + 1) + ' 0 obj\n' + object + '\nendobj\n'; });
  const xref = pdf.length;
  const size = objects.length + 1;
  return pdf + 'xref\n0 ' + size + '\n0000000000 65535 f \n' + offsets.map(off => String(off).padStart(10,'0') + ' 00000 n \n').join('') +
    'trailer\n<< /Root 1 0 R /Size ' + size + ' >>\nstartxref\n' + xref + '\n%%EOF\n';
}

test('横排续行、纵向短列及英文词使用同一段落和字位索引', async () => {
  const {comicPassages,comicFragmentRects,tokenWords}=await import('../web/novel-comic-layout.js');
  const regions=[
    {text:'今のうちに',x:.65,y:.15,w:.025,h:.080,vertical:true,bubble:1},
    {text:'い、',x:.69,y:.12,w:.040,h:.021,vertical:false,bubble:1},
    {text:'おはよう。',x:.61,y:.15,w:.028,h:.08,vertical:true,bubble:2},
    {text:'今日はPDF',x:.37,y:.51,w:.26,h:.023,native:true,eol:true},
    {text:'ファイルを開く。',x:.40,y:.543,w:.32,h:.023,native:true,eol:true},
    {text:'かい',x:.41,y:.529,w:.046,h:.010,native:true},
    {text:'別の段落。',x:.44,y:.65,w:.35,h:.023,native:true}
  ];
  const passages=comicPassages(regions,.635);
  assert(passages.some(p=>p.text==='い、今のうちに'));
  assert(passages.some(p=>p.text==='おはよう。'));
  const mixed=passages.find(p=>p.text==='今日はPDFファイルを開く。');
  assert.equal(mixed.fragments.length,2);
  assert(mixed.words.some(word=>word.surface==='PDF'));
  assert.deepEqual(tokenWords('𠀋PDF', [{surface:'PDF',start:1,end:4}]).map(word=>[word.start,word.end]),[[2,5]]);
  const uncertain={text:'実家',charBoxes:[null,[.3,.52,.4,.18]],fit:[.2,.1,.5,.7],vertical:true};
  assert.deepEqual(comicFragmentRects(uncertain,0,2,true),[]);
  assert.deepEqual(comicFragmentRects(uncertain,1,2,true),[[.3,.52,.4,.18]]);
  assert.deepEqual(comicPassages([
    {text:'古見さんがいいと',x:.65,y:.4,w:.03,h:.21,vertical:true,panelRow:0},
    {text:'落ち着いてるしー、',x:.62,y:.4,w:.03,h:.20,vertical:true,panelRow:1}
  ],.635).map(p=>p.text).sort(),['古見さんがいいと','落ち着いてるしー、'].sort());
});

test('密集 PDF 竖排按字形位置复原原句，跨列续读并保留文本层的正确字', async () => {
  const {comicPassages,comicFragmentRects,nativeComicColumns,nativeNeedsOcr,repairNativeColumns}=await import('../web/novel-comic-layout.js');
  const aspect=.7, font=.021, pitch=.022;
  const source=['﹁年取\0ちゃうの︒それで', '\0るか、見送\0か？﹂','﹁そうだね﹂','﹁またね﹂'];
  const rows=source.flatMap((text,col)=>[...text].map((char,i)=>({text:char,x:.8-col*.054,y:.21+i*pitch,
    w:font/aspect,h:font,font,angle:0,vertical:false,native:true,eol:true})));
  rows.sort((a,b)=>a.y-b.y||b.x-a.x);
  const native=nativeComicColumns(rows,aspect);
  assert(nativeNeedsOcr(native));
  const scanned=native.slice(0,2).map((line,index)=>({...line,native:false,ref:String(index),
    text:['「年取っちゃうの。それで','取るか、見送るか？」'][index]}));
  const result=comicPassages(repairNativeColumns(native,scanned,aspect),aspect);
  assert.deepEqual(result.map(p=>p.text),['「年取っちゃうの。','それで取るか、見送るか？」','「そうだね」','「またね」']);
  const second=result[1];
  assert.equal(second.fragments.length,2);
  assert.notEqual(second.fragments[0].line.x,second.fragments[1].line.x);
  const first=result[0].fragments[0], glyph=comicFragmentRects(first.line,first.start+1,first.start+2,true);
  assert.equal(glyph.length,1);
  const scanColumns=[
    {text:'成長率は、労働力供給の減少によって大',x:.66,y:.36,w:.03,h:.42},
    {text:'きく低下すると見込まれる。',x:.61,y:.32,w:.03,h:.34},
    {text:'◆人口の高齢化が続く。',x:.56,y:.31,w:.03,h:.32},
    {text:'下の段に続く。',x:.8,y:.73,w:.03,h:.22,documentBand:1}
  ].map(line=>({...line,font:.021,vertical:true,documentColumn:true}));
  assert.deepEqual(comicPassages(scanColumns,aspect).map(p=>p.text),
    ['成長率は、労働力供給の減少によって大きく低下すると見込まれる。','◆人口の高齢化が続く。','下の段に続く。']);
});

test('斜排校订和分词使用同一组四角坐标',async()=>{
  const {comicLineQuad,comicFragmentRects,projectComicRect,quadBounds,validComicQuad}=await import('../web/novel-comic-layout.js');
  const line={text:'横書きです',x:.55,y:.42,w:.23,h:.042,angle:27};
  const aspect=.65, original=comicLineQuad(line,aspect);
  assert(validComicQuad(original));
  assert.notEqual(original[0][1],original[1][1]);
  const quad=original.map((point,i)=>i===0?[point[0]-.022,point[1]+.008]:point);
  const adjusted={...line,quad,corrected:true};
  assert.deepEqual(comicLineQuad(adjusted,aspect),quad);
  const [word]=comicFragmentRects(adjusted,0,3,true);
  const points=projectComicRect(adjusted,word,aspect);
  assert(quadBounds(points)[2]<quadBounds(quad)[2]);
  assert(Math.abs(points[0][0]-quad[0][0])<1e-10);
  assert(Math.abs(points[0][1]-quad[0][1])<1e-10);
  assert(!validComicQuad([quad[0],quad[2],quad[1],quad[3]]));
});

test('桌面桥接保留扫描页的原始清晰度，只提高 PDF 识别请求上限', {timeout:60000}, async t => {
  const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-pdf-ipc-'));
  require('./helpers/test-service-root.cjs').quietAnki(root);
  const child=spawn(process.execPath,[path.join(__dirname,'../services/server.cjs')],{
    cwd:path.join(__dirname,'..'),env:{...process.env,MEGULIT_ROOT:root,MEGULIT_RELAY_BASE:'off'},
    stdio:['pipe','pipe','pipe'],windowsHide:true
  });
  const closed=new Promise(resolve=>child.once('close',resolve));
  t.after(async()=>{
    if (child.exitCode===null && child.signalCode===null) child.kill();
    await closed;
    fs.rmSync(root,{recursive:true,force:true});
  });
  let stderr='';
  child.stderr.setEncoding('utf8').on('data',text=>{stderr+=text;});
  child.stdin.on('error',()=>{});
  const replies=createInterface({input:child.stdout})[Symbol.asyncIterator]();
  const ask=async (id,request)=>{
    child.stdin.write(JSON.stringify({id,request})+'\n');
    for (;;) {
      const row=await replies.next();
      assert(!row.done,stderr||'desktop broker stopped while waiting for a reply');
      const reply=JSON.parse(row.value);
      if (reply.id===id) return reply;
    }
  };
  const file=path.join(root,'image.pdf');
  fs.writeFileSync(file,samplePdf(),'latin1');
  // The broker's import reply means its database is open and this PDF is ready for OCR.
  const imported=await ask(0,{action:'novel_import',paths:[file]});
  assert.equal(imported.ok,true,imported.error);
  const [{id}]=imported.data.imported;
  await t.test('同一张扫描图通过 PDF 识别并被普通请求拒绝',{timeout:12000},async()=>{
    const jpeg=Buffer.alloc(550*1024);
    jpeg.set([255,216,255]);
    const data=jpeg.toString('base64');
    assert.deepEqual(await ask(1,{action:'novel_comic_ocr',id,page:2,data}),{id:1,ok:true,data:{available:false}});
    assert.deepEqual(await ask(2,{action:'home',data}),{id:2,ok:false,error:'REQUEST_TOO_LARGE'});
  });
  child.stdin.end();
  await closed;
});

test('漫画多列校订一次保存，失败时保留原来的识别结果', async () => {
  const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-comic-corrections-'));
  const cfg=path.join(root,'runtime','comic-ocr');
  const assets=path.join(root,'data','novel-assets','test');
  const cache=path.join(root,'data','novel-cache','test');
  const document=path.join(assets,'document.pdf');
  const db={prepare:()=>({get:()=>({id:'test',local_path:document})})};
  const request={id:'test',page:1};
  try {
    fs.mkdirSync(path.join(cfg,'manga-ocr-onnx'),{recursive:true});
    fs.mkdirSync(assets,{recursive:true});
    fs.mkdirSync(cache,{recursive:true});
    for (const name of ['encoder_model_int8.onnx','decoder_model_int8.onnx','vocab.txt']) fs.writeFileSync(path.join(cfg,'manga-ocr-onnx',name),'');
    fs.writeFileSync(path.join(cfg,'ctd.onnx'),'');
    fs.writeFileSync(document,'%PDF-1.4');
    const {size,mtimeMs}=fs.statSync(document);
    const regions=[
      {text:'実家の',x:.7,y:.2,w:.05,h:.2,vertical:true,charBoxes:[[.2,.1,.4,.2]]},
      {text:'カギ',x:.65,y:.2,w:.05,h:.2,vertical:true}
    ];
    fs.writeFileSync(path.join(cache,'comic-1.json'),JSON.stringify({key:`15:${size}:${mtimeMs}:line`,regions}));
    const before=(await pageText(db,root,request)).regions;
    await assert.rejects(pageText(db,root,{...request,corrections:[
      {ref:before[0].ref,text:'自宅の'},{ref:'invalid',text:'鍵'}
    ]}),/INVALID_COMIC_CORRECTION/);
    assert.deepEqual((await pageText(db,root,request)).regions,before);
    await pageText(db,root,{...request,corrections:[
      {ref:before[0].ref,text:'自宅の',rect:[.66,.1,.08,.23]},{ref:before[1].ref,text:'鍵'}
    ]});
    const after=(await pageText(db,root,request)).regions;
    assert.deepEqual(after.map(line=>line.text),['自宅の','鍵']);
    assert.deepEqual(after[0].originalCenter,[.7,.2,.2]);
    assert.equal(after[0].h,.23);
    assert(after.every(line=>line.corrected&&!line.charBoxes));
    const ref='native-6650_2150_300_2000_1';
    await pageText(db,root,{id:'test',page:2,corrections:[{ref,text:'文章',rect:[.65,.1,.03,.18]}]});
    assert.equal((await pageText(db,root,{id:'test',page:2,nativeOnly:true})).nativeCorrections[ref].text,'文章');
  } finally {
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5});
  }
});

test('PDF 封面、漫画整句点读、跨列分词及连续翻页', {skip:!edge && 'Edge not installed',timeout: 120000}, async t => {
  const started = performance.now();
  const phase = label => t.diagnostic(label + ' at ' + Math.round(performance.now() - started) + ' ms');
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(),'megulit-pdf-cover-'));
  const db = openStore(root);
  let browser;
  let server;
  const submitted = [];
  const queriedOcr = [];
  const seenTranslations = [];
  const seenModes=[];
  let retryTranslation = true;
  let seenLookup = '';
  // Block preloading only until the first assertion. A new promise for each
  // render left later OCR requests waiting until the browser navigated away.
  const {promise: ocrReady, resolve: releaseOcr} = Promise.withResolvers();
  let corrections;
  let retriedRegion;
  const mixed = [
    { text:'らない。', x:.58, y:.42, w:.028, h:.19, vertical:true, bubble:1, ref:'b'.repeat(20),
      charMode:'exact', charBoxes:[[.1,.04,.6,.20],[.1,.32,.6,.20],[.1,.54,.6,.20],[.1,.79,.6,.17]] },
    { text:'京都', x:.30, y:.70, w:.18, h:.06, angle:-22, bubble:2 },
    { text:'意外に知', x:.62, y:.42, w:.031, h:.19, vertical:true, bubble:1, ref:'a'.repeat(20),
      charMode:'partial', candidate:'意外に', charBoxes:[[.1,.04,.62,.18],[.1,.30,.62,.20],[.1,.54,.62,.20],[.1,.81,.62,.18]] },
    { text:'引っ越す。休む。', x:.75,y:.68,w:.28,h:.05, bubble:3, ref:'c'.repeat(20) }
  ];
  const call = (action, params) => dispatch({action,...params},{root,db});
  try {
    const file = path.join(root,'sample.pdf');
    fs.writeFileSync(file,samplePdf(),'latin1');
    const {imported:[{id}]} = await call('novel_import',{paths:[file]});
    assert.equal((await call('novel_detail',{id})).book.cover,'');
    server = http.createServer(async (req,res) => {
      try {
        if (req.url === '/') {
          res.setHeader('Content-Type','text/html; charset=utf-8');
          return res.end('<link rel="stylesheet" href="/daily.css"><link rel="stylesheet" href="/novel.css"><style>#host>.nv-pdf{height:100%;width:100%}body [hidden]{display:none!important}</style><div style="height:90vh" id="host"></div><script type="module" src="/fixture.mjs"></script>');
        }
        if (req.url === '/fixture.mjs') {
          res.setHeader('Content-Type','text/javascript; charset=utf-8');
          return res.end("import {createPdfCover,openPdfReader} from '/novel-pdf-reader.js';\n" +
            "const api=async (action,args)=>{const response=await fetch('/api',{method:'POST',body:JSON.stringify({action,...args})});" +
            "if(!response.ok)throw Error(await response.text());return response.json()};" +
            "const id=" + JSON.stringify(id) + ";window.cover=()=>createPdfCover(api,id);window.testLibraryApi=api;" +
            "let focused=false;document.hasFocus=()=>focused;" +
            "window.focusReader=value=>{focused=value;dispatchEvent(new Event(value?'focus':'blur'));};" +
            "window.windowActions=[];window.reader=(startPage=0,bookId=id)=>openPdfReader(document.querySelector('#host'),{api,id:bookId,esc:String,startPage,cover:bookId===id?window.fixtureCover:undefined,windowAction:async action=>{windowActions.push(action);return window.pdfWindowAction?.(action);},beforeExit:()=>window.pdfBeforeExit?.(),onExit:()=>{}});" +
            `window.pageColor = () => {
              const stage = document.querySelector('.nv-pdf-stage');
              const page = document.querySelector('[data-pdf-page]')?.value;
              const canvas = stage?.querySelector('[data-pdf-sheet="' + page + '"] canvas:not([hidden])');
              if (!canvas) return '';
              const box = canvas.getBoundingClientRect(), view = stage.getBoundingClientRect();
              if (box.right <= view.left || box.left >= view.right || box.bottom <= view.top || box.top >= view.bottom) return '';
              return [...canvas.getContext('2d').getImageData(20, 20, 1, 1).data].slice(0, 3).join(',');
            };` +
            "window.turn=key=>dispatchEvent(new KeyboardEvent('keydown',{key,cancelable:true}));");
        }
        if (req.url === '/api') {
          const chunks = [];
          for await (const data of req) chunks.push(data);
          const {action,...args} = JSON.parse(Buffer.concat(chunks));
          res.setHeader('Content-Type','application/json');
          /* the shared detail page's own marks and 动态 (library-marks.cjs, detail-activity.cjs) are not this test's */
          if (/^library_|^detail_activity$/.test(action)) return res.end('null');
          if (action === 'novel_comic_ocr') {
            if (args.nativeOnly) return res.end(JSON.stringify({available:true,nativeCorrections:{}}));
            queriedOcr.push(args.page);
            if (args.region) {
              retriedRegion=args.region.quad;
              assert.equal(Buffer.from(args.data,'base64').subarray(0,3).toString('hex'),'ffd8ff');
              return res.end(JSON.stringify({available:true,text:'実は知',charBoxes:[[0,0,1,.3],[0,.35,1,.26],[0,.68,1,.29]]}));
            }
            if (args.corrections) {
              corrections = args.corrections;
              return res.end(JSON.stringify({ available:true, regions:mixed.map(line=>{
                const match=corrections.find(change=>change.ref===line.ref);
                return match?{...line,text:match.text,corrected:true,candidate:undefined,quad:match.quad,fit:undefined,charBoxes:match.charBoxes}:line;
              }) }));
            }
            if (!args.data) return res.end(JSON.stringify(args.page === 3 ? { available:true } : { available:true, regions:[] }));
            assert.equal(Buffer.from(args.data,'base64').subarray(0,3).toString('hex'), 'ffd8ff');
            submitted.push(args.page);
            await ocrReady;
            return res.end(JSON.stringify({ available:true, regions:mixed }));
          }
          if (action === 'tokenize') {
            const start=args.text.indexOf('知らない');
            const tokens=start<0?[]:[{surface:'知らない',base_form:'知る',start,end:start+4}];
            return res.end(JSON.stringify(tokens));
          }
          if (action === 'dictionary') {
            seenLookup = args.query;
            return res.end(JSON.stringify([{spelling:args.query,reading:'がっこう',definition:'用于测试的词典释义'}]));
          }
          if (action === 'daily_translate') {
            seenTranslations.push(args.texts);
            seenModes.push(args.mode);
            if (args.texts[0]==='休む。'&&retryTranslation) {
              retryTranslation=false;
              return res.end(JSON.stringify({texts:[]}));
            }
            return res.end(JSON.stringify({texts:['这是学校。']}));
          }
          if (action==='daily_anki') {
            assert.equal(args.check,true,'已加入 Anki 的词不再触发写入');
            return res.end(JSON.stringify({added:true}));
          }
          if (action==='novel_pdf_battery') return res.end(JSON.stringify({percent:72}));
          assert(['novel_shelf','novel_detail','novel_pdf','novel_pdf_cover_save','novel_progress_save','novel_excerpt_add','novel_event','novel_history_status'].includes(action), action);
          return res.end(JSON.stringify(await call(action,args)));
        }
        const local = path.join(web,req.url.split('?')[0]);
        assert(local.startsWith(web + path.sep));
        res.setHeader('Content-Type',local.endsWith('.mjs') || local.endsWith('.js') ? 'text/javascript' : local.endsWith('.css') ? 'text/css' : 'application/octet-stream');
        res.end(fs.readFileSync(local));
      } catch (error) { res.statusCode=500; res.end(error.message); }
    });
    await listenWeb(server);
    browser = await startEdge(path.join(root,'edge'));
    await browser.send('Emulation.setDeviceMetricsOverride',{width:1000,height:740,deviceScaleFactor:1,mobile:false});
    const url = 'http://127.0.0.1:' + server.address().port;
    await openReaderFixture(browser, url, '/fixture.mjs');
    phase('PDF fixture ready');
    const result = await browser.evaluate('(async()=>{const cover=await window.cover();if(!cover)return null;const image=new Image();image.src=cover;await image.decode();' +
      'const canvas=document.createElement("canvas");const ctx=canvas.getContext("2d");ctx.drawImage(image,0,0);return {cover,pixel:[...ctx.getImageData(30,30,1,1).data]}})()');
    assert(result,'PDF produced a cover');
    assert(result.pixel[0] > 200 && result.pixel[2] < 30,'red first page was rendered, not the blue second page');
    assert.equal((await call('novel_shelf',{})).books[0].cover,result.cover);
    assert.equal((await call('novel_detail',{id})).book.cover,result.cover);
    const existing=await call('novel_pdf_cover_save',{id,data:Buffer.from('replace').toString('base64')});
    assert.equal(existing.cover,result.cover);
    const waitForColor = color => waitForReader(browser, `pageColor() === ${JSON.stringify(color)}`);
    await browser.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    assert.deepEqual(await browser.evaluate(`(() => {
      window.fixtureCover = ${JSON.stringify(result.cover)};
      window.pdfReader = reader();
      const stage = document.querySelector('.nv-pdf-stage');
      stage.style.backgroundColor = '#181818';
      document.querySelector('.nr-menu-trigger').click();
      const menu = document.querySelector('[data-reader-menu]');
      const style = getComputedStyle(menu.querySelector('button'));
      return [style.color, style.textShadow, Boolean(menu.getAnimations().length)];
    })()`), ['rgb(245, 245, 245)', 'none', true], 'the PDF menu has readable ink on its first frame before the page loads');
    await waitForReader(browser, `document.querySelector('.nr-entry-icon img')?.src === window.fixtureCover`);
    await waitForColor('255,0,0');
    assert.equal(await browser.evaluate('document.querySelector("[data-action=next]").disabled'), false, 'next page is available on first open');
    await browser.evaluate(`document.querySelector('.nv-pdf-stage').style.removeProperty('background-color');
      document.querySelector('.nr-menu-trigger').click(); true`);
    await browser.evaluate('turn("ArrowRight")');
    await waitForColor('0,0,255');
    const burst = await browser.evaluate('(()=>{turn("ArrowLeft");const a=pageColor();turn("ArrowRight");const b=pageColor();turn("ArrowLeft");return [a,b,pageColor()]})()');
    assert.deepEqual(burst,['255,0,0','0,0,255','255,0,0'],'each turn displayed the previously rendered page immediately');
    const waitUntil = async predicate => {
      for (let i = 0; i < 80; i++) {
        if (await predicate()) return;
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      assert.fail(JSON.stringify(await browser.evaluate(`(()=>{
        const c=document.querySelector('.nv-pdf-stage canvas');
        return {status:document.querySelector('[data-comic-status]').textContent,
          page:document.querySelector('[data-pdf-page]').value,size:[c?.width,c?.height],
          samples:[[.1,.1],[.25,.4],[.7,.2],[.45,.34]].map(([x,y])=>Array.from(c.getContext('2d').getImageData(c.width*x,c.height*y,1,1).data))};
      })()`)));
    };
    await browser.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    const pdfGlass = `['.nr-exit-trigger','.nr-menu-trigger','[data-reader-menu]'].map(selector =>
      getComputedStyle(document.querySelector(selector)).backdropFilter)`;
    await browser.evaluate('document.querySelector(".nr-menu-trigger").click()');
    await waitForReader(browser, `${pdfGlass}.every(filter => filter.includes('nr-refraction-'))`);
    assert.deepEqual((await browser.evaluate(pdfGlass)).map(value=>value.match(/blur\(([^)]+)\)/)?.[1]), [
      '3.85px', '3.85px', '11px'
    ]);
    const exitColor = `getComputedStyle(document.querySelector('.nr-exit-trigger')).color`;
    const invertPDF = `document.querySelector('[data-pdf-setting="invert"]').click()`;
    await browser.evaluate(`(() => {
      const page = document.querySelector('.nv-pdf-sheet canvas').getBoundingClientRect();
      const ui = document.querySelector('.nr-reader-ui').getBoundingClientRect();
      const exit = document.querySelector('.nr-exit-trigger');
      Object.assign(exit.style, { left: (page.left - ui.left + page.width * .1) + 'px',
        top: (page.top - ui.top + page.height * .1) + 'px', right: 'auto' });
      ${invertPDF};
    })()`);
    await waitForReader(browser, `${exitColor} === 'rgb(34, 34, 34)'`);
    await browser.evaluate(invertPDF);
    await waitForReader(browser, `${exitColor} === 'rgb(245, 245, 245)'`);
    await browser.evaluate(`['top', 'left', 'right'].forEach(key =>
      document.querySelector('.nr-exit-trigger').style.removeProperty(key))`);
    await browser.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    assert.deepEqual(await browser.evaluate(pdfGlass), ['none','none','none']);
    assert.equal(await browser.evaluate(`getComputedStyle(document.querySelector('.nr-entry-progress')).animationName`), 'none');
    assert.equal(await browser.evaluate(`getComputedStyle(document.querySelector('.nr-glass-settings')).display`), 'none');
    await browser.evaluate('document.querySelector(".nr-menu-trigger").click()');
    await browser.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    const pickMode = async mode => browser.evaluate(`(()=>{
      const trigger=document.querySelector('.nr-menu-trigger');
      trigger.click();
      document.querySelector('[data-comic-mode=${mode}]').click();
      trigger.click();
      return true;
    })()`);
    assert.equal(await browser.evaluate('document.querySelector("[data-comic-mode=tap]").getAttribute("aria-pressed")'), 'true');
    assert.equal(await browser.evaluate('document.querySelector("[data-comic-mode=replace]")===null'),true);
    await waitForReader(browser, '[...document.querySelectorAll(".nv-comic-line-hit")].some(button=>button.ariaLabel==="Read OpenAI PDF.")');
    assert(!queriedOcr.includes(1),'PDF 自带的英文文本无需光学识别');
    await waitUntil(() => submitted.includes(3));
    assert.equal(await browser.evaluate('pageColor()'),'255,0,0','提前识别还未翻到的第三页');
    releaseOcr();
    await browser.evaluate('turn("ArrowRight");turn("ArrowRight")');
    await waitForColor('0,0,0');
    await waitForReader(browser, 'document.querySelectorAll(".nv-comic-line-hit").length===5');
    const heatAreas=await browser.evaluate(`[...document.querySelectorAll('.nv-comic-line-hit')].map(button=>button.ariaLabel)`);
    assert.equal(heatAreas.filter(text=>text==='意外に知らない。').length,2,'先拼竖排两列，再提供共同的点读热区');
    assert(heatAreas.includes('引っ越す。')&&heatAreas.includes('休む。'),'同一气泡内句子独立命中');
    /* 点读框是游戏阅读层那一张（web/lookup-host.js）；这里用假的宿主接住漫画页交过去的请求 */
    await browser.evaluate(`(async()=>{
      const {useLookupHost}=await import('/lookup-host.js');
      let open=null,context={};const closed=new Set();window.comicLookups=[];
      useLookupHost({setContext:value=>{context=value;},setArea(){},capsule:shown=>{window.comicCapsule=shown;},solid:()=>false,menuOpen:()=>false,closeMenu(){},
        word:async request=>{const at=request.text.indexOf('知らない'),found=at>=0?{start:at,end:at+4}:{start:request.position,end:request.position+1};
          open={kind:'word',text:request.text,position:request.position,context,marks:request.rects(found.start,found.end).length};window.comicLookups.push(open);return found;},
        range:request=>{open={kind:'range',text:request.text,start:request.start,end:request.end,context,rects:request.rects.length,actions:request.actions||[]};window.comicLookups.push(open);},
        close:()=>{if(!open)return;open=null;for(const fn of closed)fn();},isOpen:()=>!!open,onClosed:fn=>{closed.add(fn);}});
      window.comicLookup=()=>open;
      window.closeComicLookup=()=>{if(open){open=null;for(const fn of closed)fn();}};
      /* 真实界面里按下鼠标时卡片先收起，再处理这次点击 */
      window.clickGlyph=(label,along)=>{const hit=[...document.querySelectorAll('.nv-comic-line-hit')].filter(button=>button.ariaLabel===label).at(-1),r=hit.getBoundingClientRect();
        window.closeComicLookup();hit.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,detail:1,clientX:r.left+r.width/2,clientY:r.top+r.height*along}));};
      return true;
    })()`);
    await browser.evaluate(`[...document.querySelectorAll('.nv-comic-line-hit')].filter(button=>button.ariaLabel==='意外に知らない。').at(-1).click()`);
    await waitForReader(browser, 'comicLookup()?.kind==="range"');
    const sentence=await browser.evaluate('(()=>{const {kind,text,start,end,context,rects,actions}=comicLookup();return {kind,text,start,end,context,rects,actions:actions.map(action=>action.label)};})()');
    assert.deepEqual({text:sentence.text,start:sentence.start,end:sentence.end},{text:'意外に知らない。',start:0,end:8},'键盘上按这一格对白：整格对白交给点读框，出整句翻译和逐词分段');
    assert.deepEqual({bookId:sentence.context.bookId,sentence:sentence.context.sentence,excerpt:sentence.context.excerpt},{bookId:id,sentence:'意外に知らない。',excerpt:{page:3,chapterIdx:2}},'收藏句子时记进这本书第 3 页的摘录');
    assert.ok(sentence.rects>=2,'跨列的对白每一列都有位置');
    assert.deepEqual(sentence.actions,['校订原文']);
    assert.deepEqual(seenTranslations,[],'整句翻译由点读框做，漫画页不另外调翻译');
    assert.equal(seenLookup,'','漫画页不再自己查词典');
    assert.equal(await browser.evaluate('window.comicCapsule'),true,'漫画阅读页有点读设置的胶囊');
    /* 和游戏里一样，点哪个字查那个字所在的词，页上标出这个词 */
    await browser.evaluate('clickGlyph("意外に知らない。",.5)');
    await waitForReader(browser, 'comicLookup()?.kind==="word"');
    const word=await browser.evaluate('(()=>{const {text,position,marks}=comicLookup();return {text,position,marks,frames:[...new Set([...document.querySelectorAll(".nv-comic-highlight")].map(node=>node.style.left))]};})()');
    assert.equal(word.text,'意外に知らない。');
    assert.ok(word.position>=0&&word.position<8);
    assert.equal(word.frames.length,2,'跨列的词在画面上保留两列位置');
    assert.ok(word.marks>0);
    await browser.evaluate('turn("Escape")');
    assert.equal(await browser.evaluate('comicLookup()'),null);
    assert.equal(await browser.evaluate('document.querySelectorAll(".nv-comic-highlight").length'),0);
    /* 校订原文从点读框上进 */
    await browser.evaluate(`[...document.querySelectorAll('.nv-comic-line-hit')].filter(button=>button.ariaLabel==='意外に知らない。').at(-1).click()`);
    await waitForReader(browser, 'comicLookup()?.kind==="range"');
    await browser.evaluate(`(()=>{
      comicLookup().actions[0].run();
      document.querySelector('.nv-comic-adjust [data-corner=nw]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true,cancelable:true}));
      document.querySelector('.nv-comic-redetect').click();
    })()`);
    assert.equal(await browser.evaluate('comicLookup()'),null,'校订时点读框收起');
    assert(await browser.evaluate(`(()=>{
      const editor=document.querySelector('.nv-comic-adjust'), canvas=editor.querySelector('svg');
      const a=editor.getBoundingClientRect(), b=canvas.getBoundingClientRect();
      return a.x===b.x&&a.y===b.y&&a.width===b.width&&a.height===b.height;
    })()`));
    await waitForReader(browser, 'document.querySelector(".nv-comic-correction textarea")?.value==="実は知"');
    await browser.evaluate(`(()=>{
      const form=document.querySelector('.nv-comic-correction');
      const fields=[...form.querySelectorAll('textarea')];
      fields[0].dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true,cancelable:true}));
      fields[1].value='っている。';
      form.requestSubmit();
    })()`);
    assert.equal(await browser.evaluate('document.querySelector("[data-pdf-page]").value'),'3');
    await waitForReader(browser, 'comicLookup()?.text==="実は知っている。"');
    assert.equal(await browser.evaluate('document.querySelector(".nv-comic-study:not([hidden])")'),null,'保存校订后表单收起，回到这格对白的点读框');
    assert.deepEqual(corrections[0].quad,retriedRegion);
    assert.equal(corrections[0].charBoxes.length,3);
    assert.equal(corrections[1].text,'っている。');
    await browser.evaluate('clickGlyph("実は知っている。",.5)');
    await waitForReader(browser, 'comicLookup()?.kind==="word"');
    const position=await browser.evaluate(`[...document.querySelectorAll('.nv-comic-highlight')].map(node=>({width:node.style.width,clip:node.style.clipPath}))`);
    assert(position.length>0&&position.every(frame=>frame.clip.startsWith('polygon(')));
    await browser.evaluate(`(()=>{
      closeComicLookup();
      const hits=[...document.querySelectorAll('.nv-comic-line-hit')].filter(button=>button.ariaLabel==='実は知っている。');
      const [a,b]=hits.map(button=>button.getBoundingClientRect());
      /* 从第一列的第一个字拖到第二列的最后一个字：跨列选中整句 */
      hits[0].dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:9,clientX:a.left+a.width/2,clientY:a.top+1}));
      hits[1].dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerId:9,clientX:b.left+b.width/2,clientY:b.bottom-1}));
      hits[1].dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:9,clientX:b.left+b.width/2,clientY:b.bottom-1}));
    })()`);
    await waitForReader(browser, 'comicLookup()?.kind==="range"');
    const dragged=await browser.evaluate('(()=>{const {text,start,end,rects}=comicLookup();return {text,picked:[...text].slice(start,end).join(""),rects,marks:document.querySelectorAll(".nv-comic-highlight").length};})()');
    assert.deepEqual({text:dragged.text,picked:dragged.picked},{text:'実は知っている。',picked:'実は知っている。'},'在对白上拖选（跨列）：选中的那一段交给点读框，整格对白作上下文');
    assert.ok(dragged.marks>=2&&dragged.rects===dragged.marks,'选中的两列都标出来');
    /* v1.4.29 实测：起点没按在字上就选不中（识别出来的列只有半个字宽）。从对白框外面拖进来、紧挨着字起拖，都要选中拖过的全部列 */
    const dragFrom=async where=>{
      await browser.evaluate(`(()=>{
        closeComicLookup();
        const hits=[...document.querySelectorAll('.nv-comic-line-hit')].filter(button=>button.ariaLabel==='実は知っている。');
        const [a,b]=hits.map(button=>button.getBoundingClientRect());
        const from=${JSON.stringify(where)}==='outside'?{x:Math.max(a.right,b.right)+40,y:Math.min(a.top,b.top)-30}:{x:a.right+5,y:a.top+1};
        const at=(x,y)=>document.elementFromPoint(x,y);
        window.dragStartOnText=!!at(from.x,from.y)?.closest('.nv-comic-line-hit');
        at(from.x,from.y).dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:11,clientX:from.x,clientY:from.y}));
        /* 先经过第一列，再到第二列的最后一个字 */
        for (const [x,y] of [[a.left+a.width/2,a.top+4],[b.left+b.width/2,b.bottom-1]]) at(x,y).dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerId:11,clientX:x,clientY:y}));
        at(b.left+b.width/2,b.bottom-1).dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:11,clientX:b.left+b.width/2,clientY:b.bottom-1}));
      })()`);
      await new Promise(resolve=>setTimeout(resolve,300));
      return browser.evaluate('(()=>{const open=comicLookup();return {onText:window.dragStartOnText,kind:open?.kind||null,picked:open?[...open.text].slice(open.start,open.end).join(""):"",marks:document.querySelectorAll(".nv-comic-highlight").length};})()');
    };
    for (const where of ['outside','beside']) {
      const picked=await dragFrom(where);
      assert.equal(picked.onText,false,where+'：起点不在字上');
      assert.deepEqual({kind:picked.kind,picked:picked.picked},{kind:'range',picked:'実は知っている。'},where==='outside'?'从对白框外面拖进来：选中拖过的全部列，出选区翻译':'紧挨着字起拖：选中拖过的全部列，出选区翻译');
      assert.ok(picked.marks>=2,where+'：两列都标出来');
    }
    /* #1795 审查：连续滚动时在页面上拖动是移动页面。按在字旁边起拖是选字，页面不能跟着动（阅读器的按下监听在里层、先收到，
       已经把这一下当成拖动页面的开始；漫画层认定是选字时要它放手） */
    const modeInput="document.querySelector('[data-pdf-setting=mode]')";
    const setMode=value=>browser.evaluate(`(()=>{const input=${modeInput};input.value=${JSON.stringify(value)};input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    const modeBefore=await browser.evaluate(modeInput+'.value');
    await setMode('flow-down');
    await waitForReader(browser, '[...document.querySelectorAll(".nv-comic-line-hit")].some(button=>button.ariaLabel==="実は知っている。")');
    await browser.evaluate(`[...document.querySelectorAll('.nv-comic-line-hit')].find(button=>button.ariaLabel==='実は知っている。').scrollIntoView({block:'center'})`);
    await new Promise(resolve=>setTimeout(resolve,600));
    const scroll=()=>browser.evaluate('(()=>{const stage=document.querySelector(".nv-pdf-stage");return [Math.round(stage.scrollLeft),Math.round(stage.scrollTop)];})()');
    const scrollBefore=await scroll();
    const flowPicked=await dragFrom('beside');
    assert.equal(flowPicked.onText,false,'连续滚动：起点在字旁边');
    assert.deepEqual(await scroll(),scrollBefore,'连续滚动时按在字旁边起拖：页面不跟着移动');
    assert.deepEqual({kind:flowPicked.kind,picked:flowPicked.picked},{kind:'range',picked:'実は知っている。'},'连续滚动时按在字旁边起拖：选中拖过的全部列，选区没有被页面滚动收掉');
    /* 2026-12-15（CI #2335）：滚动事件下一帧才派发。页面先滚过（切换翻页方式、重排时都会这样），同一帧里再次点开同一句，
       晚到的那次滚动事件不能把刚开的点读框收掉 */
    assert.deepEqual(await browser.evaluate(`(()=>{
      document.querySelector('.nv-pdf-stage').scrollTop+=40;
      [...document.querySelectorAll('.nv-comic-line-hit')].find(button=>button.ariaLabel==='実は知っている。').click();
      return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve([comicLookup()?.kind,comicLookup()?.text]))));
    })()`),['range','実は知っている。'],'点开之前的那次滚动晚到，点读框仍然开着');
    assert.equal(await browser.evaluate(`new Promise(resolve=>{document.querySelector('.nv-pdf-stage').scrollTop+=40;
      requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(comicLookup())));})`),null,'点开以后再滚动页面：点读框收起');
    await setMode(modeBefore);
    await waitForReader(browser, '[...document.querySelectorAll(".nv-comic-line-hit")].some(button=>button.ariaLabel==="実は知っている。")');
    /* 从页面空白处起拖过，阅读器把这一下当成拖动（松手不翻页）；真实操作里下一次按下会清掉这个状态，这里补上那一下按下 */
    await browser.evaluate(`(()=>{const stage=document.querySelector('.nv-pdf-stage'),r=stage.getBoundingClientRect(),point={clientX:r.left+3,clientY:r.top+3,pointerId:12,button:0,bubbles:true};
      stage.dispatchEvent(new PointerEvent('pointerdown',point));stage.dispatchEvent(new PointerEvent('pointerup',point));})()`);
    await browser.evaluate(`[...document.querySelectorAll('.nv-comic-line-hit')].find(button=>button.ariaLabel==='休む。').click()`);
    assert.deepEqual(await browser.evaluate('[comicLookup()?.kind,comicLookup()?.text]'),['range','休む。']);
    await pickMode('original');
    assert.equal(await browser.evaluate('document.querySelectorAll(".nv-comic-line, .nv-comic-study:not([hidden])").length'),0);
    await browser.evaluate('document.querySelector(".nr-menu-trigger").click();document.querySelector(".nv-pdf-options summary").click()');
    assert(await browser.evaluate(`(()=>{
      const menu=document.querySelector('[data-reader-menu]');
      return !menu.hidden&&menu.querySelector('[data-pdf-setting=mode]').closest('details').open&&
        menu.querySelector('[data-pdf-setting=mode]').options.length===8&&menu.scrollHeight>=menu.clientHeight;
    })()`));
    const pdfOptions = 'document.querySelector(".nv-pdf-options")';
    assert.deepEqual(await browser.evaluate(`(() => {
      const menu = document.querySelector('[data-reader-menu]');
      const glass = ${pdfOptions}.querySelector('.nv-pdf-settings > .nr-glass-settings');
      return [Boolean(glass), menu.querySelectorAll('.nr-glass-settings').length, glass?.open];
    })()`), [true, 1, false], 'glass controls sit inside reading settings');
    await browser.evaluate(`(() => {
      const glass = ${pdfOptions}.querySelector('.nr-glass-settings');
      glass.querySelector('summary').click();
      const blur = glass.querySelector('[data-glass-setting=blur]');
      blur.value = 7;
      blur.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    assert(await browser.evaluate(`getComputedStyle(document.querySelector('[data-reader-menu]')).backdropFilter.includes('blur(7px)')`));
    await browser.evaluate(`${pdfOptions}.querySelector('[data-glass-reset]').click();
      ${pdfOptions}.querySelector('.nr-glass-settings summary').click(); true`);
    assert(await browser.evaluate(`getComputedStyle(document.querySelector('[data-reader-menu]')).backdropFilter.includes('blur(11px)')`));
    await waitForReader(browser, `getComputedStyle(${pdfOptions}.querySelector('.nr-glass-settings'), '::details-content').contentVisibility === 'hidden'`);
    await assertReaderDetailsCollapse(browser, pdfOptions);
    assert.deepEqual(await browser.evaluate(`(() => {
      const menu = document.querySelector('[data-reader-menu]');
      const trigger = document.querySelector('.nr-menu-trigger');
      trigger.click();
      const retracting = [getComputedStyle(menu).display, getComputedStyle(menu).backdropFilter.includes('nr-refraction-'), menu.inert];
      trigger.click();
      const reopened = !menu.inert && trigger.ariaExpanded === 'true';
      trigger.click();
      return [...retracting, reopened];
    })()`), ['grid', true, true, true]);
    const setting=async (name,value)=>browser.evaluate(`(()=>{
      const input=document.querySelector('[data-pdf-setting="${name}"]');
      if(input.type==='checkbox')input.checked=${JSON.stringify(value)};else input.value=${JSON.stringify(value)};
      input.dispatchEvent(new Event(input.type==='range'?'input':'change',{bubbles:true}));
    })()`);
    const pageIs=page=>browser.evaluate(`document.querySelector('[data-pdf-page]').value==='${page}'`);
    await browser.evaluate('turn("Home")');
    await setting('mode','page-rtl');
    await waitForColor('255,0,0');
    await browser.evaluate('turn("ArrowLeft")');
    await waitUntil(()=>pageIs(2));
    await waitForColor('0,0,255');
    /* 双页：第一页单独显示，之后两页一对，右边是前一页；翻一下走两页 */
    await setting('mode','double-rtl');
    await browser.evaluate('turn("Home")');
    const pairText=()=>browser.evaluate('document.querySelector("[data-pdf-indicator]").textContent');
    await waitForReader(browser, 'document.querySelector("[data-pdf-indicator]").textContent.startsWith("1 /")');
    await browser.evaluate('turn("ArrowLeft")');
    await waitForReader(browser, 'document.querySelector("[data-pdf-indicator]").textContent.startsWith("2–3 /")');
    assert.match(await pairText(),/^2–3 \/ /);
    const shownPages=()=>browser.evaluate(`[...document.querySelectorAll('.nv-pdf-stage canvas')].filter(c=>c.checkVisibility()&&c.width).map(c=>[c.getBoundingClientRect().left,[...c.getContext('2d').getImageData(0,0,1,1).data].slice(0,3).join(',')]).sort((a,b)=>a[0]-b[0]).map(c=>c[1])`);
    await waitUntil(async()=>(await shownPages()).length===2);
    assert.deepEqual(await shownPages(),['0,0,0','0,0,255'],'从右往左：第 2 页在右，第 3 页在左');
    await browser.evaluate('turn("ArrowRight")');
    await waitForReader(browser, 'document.querySelector("[data-pdf-indicator]").textContent.startsWith("1 /")');
    await browser.evaluate('turn("ArrowLeft")');
    await setting('mode','page-down');
    await waitUntil(()=>pageIs(2));
    await browser.evaluate('turn("ArrowDown")');
    await waitUntil(()=>pageIs(3));
    await waitForColor('0,0,0');
    await setting('mode','page-ltr');
    await setting('doubleZoom',false);
    await setting('click',true);
    await setting('reverse',true);
    await browser.evaluate(`(()=>{
      const stage=document.querySelector('.nv-pdf-stage'), r=stage.getBoundingClientRect();
      stage.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:r.right-10,clientY:r.top+r.height/2}));
    })()`);
    await waitUntil(()=>pageIs(2));
    await setting('pageNumber',false);
    assert(await browser.evaluate('document.querySelector("[data-pdf-indicator]").hidden'));
    await setting('info',true);
    await waitForReader(browser, '!document.querySelector("[data-pdf-clock]").hidden&&document.querySelector("[data-pdf-clock]").textContent.endsWith("72%")');
    await setting('systemBars',false);
    await waitForReader(browser, 'windowActions.includes("fullscreen_on")');
    await browser.evaluate(`window.pdfWindowAction = action => action === 'fullscreen_off'
      ? new Promise(resolve => { window.restorePdfWindow = resolve; }) : undefined; true`);
    await setting('systemBars',true);
    await waitForReader(browser, 'Boolean(window.restorePdfWindow)');
    assert(await browser.evaluate('document.querySelector("#host").classList.contains("nr-fullscreen")'),
      'PDF pages still use fullscreen layout while the OS is restoring the window');
    await browser.evaluate('restorePdfWindow(); window.pdfWindowAction = null; true');
    await waitForReader(browser, '!document.querySelector("#host").classList.contains("nr-fullscreen")');
    await browser.evaluate('document.querySelector("[data-action=fullscreen]").click()');
    assert(await browser.evaluate('document.querySelector("[data-action=fullscreen]").textContent==="退出全屏"'));
    await browser.evaluate('document.querySelector("[data-action=fullscreen]").click()');
    await waitForColor('0,0,255');

    await setting('personal',true);
    await setting('brightness',135);
    assert(await browser.evaluate('getComputedStyle(document.querySelector(".nv-pdf-rail canvas")).filter.includes("1.35")'));
    await setting('personal',false);
    assert(await browser.evaluate('getComputedStyle(document.querySelector(".nv-pdf-rail canvas")).filter.includes("brightness(1)")'));
    await setting('personal',true);
    assert(await browser.evaluate('document.querySelector("[data-pdf-setting=brightness]").value==="135"'));
    await browser.evaluate('document.querySelector("[data-action=image-reset]").click()');
    assert(await browser.evaluate('document.querySelector("[data-pdf-setting=brightness]").value==="100"'));

    const assertSeam = async mode => {
      await waitForReader(browser, `[1,2].every(page=>document.querySelector('[data-pdf-sheet="'+page+'"] canvas'))`);
      const [gap, ...shadows] = await browser.evaluate(`(() => {
        const pages = [1,2].map(page=>document.querySelector('[data-pdf-sheet="'+page+'"] canvas'));
        const [a,b] = pages.map(canvas=>canvas.getBoundingClientRect());
        const mode = ${JSON.stringify(mode)};
        const gap = mode==='flow-down' ? b.top-a.bottom : mode==='flow-rtl' ? a.left-b.right : b.left-a.right;
        return [gap,...pages.map(canvas=>getComputedStyle(canvas).boxShadow)];
      })()`);
      assert.equal(gap,0,mode+' page edges meet at the same coordinate');
      assert.deepEqual(shadows,['none','none'],mode+' page edges have no shadow');
    };
    // A fitted horizontal strip reaches both screen edges when the reader enters fullscreen.
    await browser.evaluate('document.querySelector("#host").classList.add("nr-host")');
    await setting('mode','flow-ltr');
    // Leave page 2 mounted before going Home: DOM insertion order and page order can differ.
    await browser.evaluate('turn("End")');
    await waitForColor('0,0,0');
    await browser.evaluate('turn("Home")');
    await waitForColor('255,0,0');
    const viewportGaps = page => browser.evaluate(`(() => {
      const canvas = document.querySelector('[data-pdf-sheet="${page}"] canvas');
      if (!canvas) return null;
      const stage = document.querySelector('.nv-pdf-stage').getBoundingClientRect();
      const image = canvas.getBoundingClientRect();
      return [stage.top, innerHeight-stage.bottom, image.top-stage.top, stage.bottom-image.bottom];
    })()`);
    const toggleFullscreen = () => browser.evaluate('document.querySelector("[data-action=fullscreen]").click()');
    await waitUntil(async () => (await viewportGaps(1))?.slice(2).every(gap => gap === 16));
    assert.deepEqual((await viewportGaps(1)).slice(2),[16,16],'the windowed page keeps its reading margins');
    await toggleFullscreen();
    await waitUntil(async () => (await viewportGaps(1))?.every(gap => gap === 0));
    await waitForColor('255,0,0');
    if (process.env.MEGULIT_PDF_FULLSCREEN_SCREENSHOT) {
      await browser.evaluate(`new Promise(resolve => {
        dispatchEvent(new Event('resize'));
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)));
      })`);
      await waitForColor('255,0,0');
      const shot = await browser.send('Page.captureScreenshot',{format:'png'});
      fs.writeFileSync(process.env.MEGULIT_PDF_FULLSCREEN_SCREENSHOT,Buffer.from(shot.data,'base64'));
    }
    assert.deepEqual(await viewportGaps(1),[0,0,0,0],'fullscreen horizontal pages reach the top and bottom');
    assert(await browser.evaluate(`(() => {
      const exit = document.querySelector('.nr-exit-trigger').getBoundingClientRect();
      const menu = document.querySelector('.nr-menu-trigger').getBoundingClientRect();
      return exit.right === menu.right && exit.bottom < menu.top &&
        Math.abs(exit.top - (innerHeight - menu.bottom)) < 1;
    })()`),'fullscreen exit and menu share a vertical axis on opposite corners');
    assert.equal(await browser.evaluate('document.querySelector(".nv-pdf-stage").scrollLeft'),0,
      'entering fullscreen keeps the start of the strip visible');
    await setting('mode','flow-rtl');
    await browser.evaluate('turn("Home")');
    await waitUntil(async () => (await viewportGaps(1))?.every(gap => gap === 0));
    await setting('mode','flow-down');
    await browser.evaluate('turn("Home")');
    await waitUntil(async () => (await viewportGaps(1))?.[2] === 0);
    await browser.evaluate(`(() => {
      const stage = document.querySelector('.nv-pdf-stage');
      stage.scrollTop = stage.scrollHeight;
    })()`);
    await waitUntil(async () => (await viewportGaps(3))?.[3] === 0);
    await setting('mode','page-ltr');
    await browser.evaluate('turn("Home")');
    await waitForColor('255,0,0');
    assert.deepEqual(await viewportGaps(1),[0,0,0,0],'fullscreen paged mode fits the entire portrait page');
    await toggleFullscreen();
    await waitUntil(async () => (await viewportGaps(1))?.slice(2).every(gap => gap === 16));
    assert.deepEqual((await viewportGaps(1)).slice(2),[16,16],'leaving fullscreen restores the margins');
    await browser.evaluate('document.querySelector("#host").classList.remove("nr-host")');

    await setting('mode','flow-ltr');
    await browser.evaluate('turn("Home")');
    await waitForReader(browser, 'document.querySelectorAll("[data-pdf-sheet] canvas").length>=2');
    assert(await browser.evaluate('document.querySelector(".nv-pdf-stage").scrollLeft===0'));
    await assertSeam('flow-ltr');
    await pickMode('tap');
    await browser.evaluate('document.querySelector("[data-action=smaller]").click();document.querySelector("[data-action=smaller]").click()');
    await waitForReader(browser, `
      document.querySelector('[data-pdf-sheet="1"] .nv-comic-line-hit')&&
      document.querySelector('[data-pdf-sheet="3"] .nv-comic-line-hit')
    `);
    await browser.evaluate(`[...document.querySelectorAll('[data-pdf-sheet="3"] .nv-comic-line-hit')]
      .find(button=>button.ariaLabel==='実は知っている。').click()`);
    assert.deepEqual(await browser.evaluate('[comicLookup()?.kind,comicLookup()?.text,comicLookup()?.context.excerpt.page]'),['range','実は知っている。',3]);
    assert(await pageIs(1),'连续模式下可以点读另一张可见页');
    await pickMode('original');
    await browser.evaluate('document.querySelector("[data-action=fit]").click()');
    await setting('mode','flow-rtl');
    await browser.evaluate('turn("Home")');
    await waitForReader(browser, `(()=>{const s=document.querySelector('.nv-pdf-stage');return s.scrollLeft>0&&Math.abs(s.scrollWidth-s.clientWidth-s.scrollLeft)<=2})()`);
    await assertSeam('flow-rtl');
    await browser.evaluate('turn("End")');
    await waitUntil(()=>pageIs(3));
    assert(await browser.evaluate('document.querySelector(".nv-pdf-stage").scrollLeft<=2'));
    await setting('mode','flow-down');
    await browser.evaluate('turn("Home")');
    await waitUntil(()=>pageIs(1));
    await setting('widthLimit',false);
    await browser.evaluate(`(() => {
      const stage = document.querySelector('.nv-pdf-stage');
      const page = document.querySelector('[data-pdf-sheet="1"]');
      stage.scrollTop = page.offsetTop + page.offsetHeight - stage.clientHeight / 2;
    })()`);
    await assertSeam('flow-down');
    await browser.evaluate('turn("Home")');
    await setting('preload',0);
    await setting('animation',false);
    await setting('speed',2);
    await browser.evaluate('document.querySelector(".nv-pdf-stage").dispatchEvent(new WheelEvent("wheel",{deltaY:850,cancelable:true}))');
    await waitForReader(browser, 'document.querySelector(".nv-pdf-stage").scrollTop>1000');
    await browser.evaluate('turn("Home")');
    await setting('interval',2);
    await setting('auto',true);
    await waitForReader(browser, 'Number(document.querySelector("[data-pdf-page]").value)>1');
    await setting('auto',false);
    await setting('mode','page-ltr');
    await browser.evaluate('turn("Home")');
    await waitForColor('255,0,0');
    await browser.evaluate('document.querySelector("[data-pdf-favorites]").open=true;document.querySelector("[data-action=favorite]").click()');
    await waitForReader(browser, 'document.querySelectorAll(".nv-pdf-saved-row img").length===1');
    assert(await browser.evaluate('document.querySelector(".nv-pdf-saved-row a").href.startsWith("blob:")'));
    await setting('favoriteGesture','right');
    await browser.evaluate('turn("ArrowRight")');
    await waitForColor('0,0,255');
    await browser.evaluate(`document.querySelector('[data-pdf-sheet="2"] canvas').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))`);
    await waitForReader(browser, 'document.querySelectorAll(".nv-pdf-saved-row img").length===2');
    await setting('zoomAt','center');
    await browser.evaluate('document.querySelector(".nv-pdf-stage").dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,button:0,pointerId:33,clientX:490,clientY:330}))');
    await waitForReader(browser, 'document.querySelector("[data-action=fit]").textContent==="180%"');
    await browser.evaluate('window.dispatchEvent(new PointerEvent("pointerup",{pointerId:33}))');
    assert(await browser.evaluate('document.querySelector("[data-action=fit]").textContent==="100%"'));
    await setting('doubleZoom',true);
    await browser.evaluate('document.querySelector(".nv-pdf-stage").dispatchEvent(new MouseEvent("dblclick",{bubbles:true,clientX:490,clientY:330}))');
    assert(await browser.evaluate('document.querySelector("[data-action=fit]").textContent==="180%"'));
    await pickMode('original');
    await browser.evaluate('turn("Home")');
    await waitForColor('255,0,0');
    await browser.evaluate('document.querySelector("[data-action=fit]").click(); window.pdfReader.exit()');
    const galleryFile = path.join(root, 'gallery.pdf');
    fs.writeFileSync(galleryFile, samplePdf(17), 'latin1');
    const { imported: [{ id: galleryId }] } = await call('novel_import', { paths: [galleryFile] });
    await browser.evaluate(`document.querySelector('#host').inert=false; window.pdfReader=reader(6,${JSON.stringify(galleryId)});`);
    await setting('mode', 'page-ltr');
    const film = 'document.querySelector(".nv-pdf-filmstrip")';
    const center = `${film}.querySelector('.nv-filmstrip-center')`;
    const track = `${film}.querySelector('.nv-filmstrip-track')`;
    const tiles = () => browser.evaluate(`[...${track}.children].map(tile => +tile.dataset.filmPage).sort((a, b) => a - b)`);
    const centered = () => browser.evaluate(`(() => {
      const stripBox = ${film}.getBoundingClientRect();
      const preview = ${center}.getBoundingClientRect();
      return Math.abs(stripBox.left + stripBox.width / 2 - preview.left - preview.width / 2) < 1;
    })()`);
    /* 缩略图条不常驻：打开时露一会儿，指针不在底部就收到页面外，不再盖住页面最下面一截；指针移到底部再出来 */
    await waitForReader(browser, `!${film}.hidden`);
    await waitForReader(browser, `${film}.hidden && ${film}.inert`);
    await browser.evaluate(`window.dispatchEvent(new PointerEvent('pointermove',{pointerType:'mouse',clientX:innerWidth/2,clientY:${film}.parentElement.getBoundingClientRect().bottom-10}));true`);
    await waitForReader(browser, `!${film}.hidden && ${center}.dataset.filmPage === '7' && ${center}.querySelector('img[src]') !== null`);
    /* 指针从窗口底边直接移出窗口：没有后续 pointermove，条也要收起，不一直盖住页面 */
    await browser.evaluate(`document.documentElement.dispatchEvent(new PointerEvent('pointerout',{bubbles:true,pointerType:'mouse',relatedTarget:null}));true`);
    await waitForReader(browser, `${film}.hidden`);
    await browser.evaluate(`window.dispatchEvent(new PointerEvent('pointermove',{pointerType:'mouse',clientX:innerWidth/2,clientY:${film}.parentElement.getBoundingClientRect().bottom-10}));true`);
    await waitForReader(browser, `!${film}.hidden`);
    assert.deepEqual(await tiles(), [5, 6, 7, 8, 9]);
    assert(await centered());
    assert.equal(await browser.evaluate(`${film}.querySelector('input')`), null);
    const indicators = () => browser.evaluate(`document.querySelector('.nv-pdf-indicators').getBoundingClientRect().top`);
    const indicatorTop = await indicators();
    const snapshotFilmstrip = async name => {
      if (!process.env.MEGULIT_READER_GLASS_SHOTS) return;
      const shot = await browser.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(process.env.MEGULIT_READER_GLASS_SHOTS, name + '.png'), Buffer.from(shot.data, 'base64'));
    };
    await waitForReader(browser, `${film}.getAnimations().length === 0`);
    await snapshotFilmstrip('pdf-gallery-nearby');
    const start = await browser.evaluate(`(() => {
      const box = ${center}.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    })()`);
    const mouse = (type, dx, buttons) => browser.send('Input.dispatchMouseEvent', {
      type, x: start.x + dx, y: start.y, button: 'left', buttons, clickCount: 1
    });
    await mouse('mousePressed', 0, 1);
    await mouse('mouseMoved', -16, 1);
    assert(await browser.evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() =>
      resolve(${film}.getAnimations({ subtree: true }).some(animation => animation.transitionProperty === 'filter')))))`),
    'extra thumbnails sharpen as the ruler expands');
    assert(await browser.evaluate(`(() => {
      const transform = new DOMMatrix(getComputedStyle(${track}).transform);
      return Math.abs(transform.m41 % 72) === 16;
    })()`), 'a partial-page drag moves the ruler by pixels');
    await mouse('mouseMoved', -634, 1);
    await waitForReader(browser, `${center}.dataset.filmPage === '16'`);
    const dense = await tiles();
    assert(dense.length > 5);
    assert(dense.every((number, index) => number === dense[0] + index));
    assert(await centered());
    const scrubColor = `(() => {
      const canvas = document.querySelector('.nv-pdf-scrub-preview canvas');
      return canvas && [...canvas.getContext('2d').getImageData(0, 0, 1, 1).data].slice(0, 3).join(',');
    })()`;
    await waitForReader(browser, `${scrubColor} === '255,0,0'`);
    assert.equal(await browser.evaluate(scrubColor), '255,0,0', 'the PDF viewport shows the red target page while dragging');
    await snapshotFilmstrip('pdf-gallery-scrubbing');
    assert(await pageIs(7), 'a drag previews the page while the committed position stays put');
    await mouse('mouseMoved', -407, 1);
    await waitForReader(browser, `${scrubColor} === '0,0,0'`);
    await mouse('mouseMoved', -634, 1);
    await mouse('mouseReleased', -634, 0);
    await waitUntil(() => pageIs(16));
    assert(await browser.evaluate(`[...${track}.querySelectorAll('[data-retiring]')].some(tile =>
      tile.getAnimations().some(animation => animation.transitionProperty === 'filter'))`),
    'extra thumbnails blur as the ruler returns to five pages');
    await waitUntil(async () => (await tiles()).length === 5);
    assert.deepEqual(await tiles(), [14, 15, 16, 17, 18]);
    assert(await centered());
    const toggleFilm = () => browser.evaluate(`(() => {
      const stage = document.querySelector('.nv-pdf-stage');
      const box = stage.getBoundingClientRect();
      stage.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:box.left+box.width/2,clientY:box.top+box.height/2}));
    })()`);
    const bottom = await browser.evaluate(`${film}.getBoundingClientRect().bottom`);
    assert(await browser.evaluate(`${film}.offsetHeight <= 120 && parseFloat(getComputedStyle(${film}).bottom) < 16`),
      'the strip stays low and close to the bottom edge');
    assert(await browser.evaluate(`${center}.offsetWidth >= 64 && ${center}.offsetHeight >= 88`), 'a thumbnail is large enough to recognise the page');
    await toggleFilm();
    assert(await browser.evaluate(`!${film}.hidden && ${film}.inert && ${film}.getAnimations().length > 0`));
    await waitForReader(browser, `${film}.hidden`);
    assert(await browser.evaluate(`${film}.getBoundingClientRect().height === 0 && !document.querySelector('.nv-filmstrip-reveal')`));
    assert.equal(await indicators(), indicatorTop);
    await toggleFilm();
    assert(await browser.evaluate(`!${film}.hidden && ${film}.getBoundingClientRect().bottom > ${bottom}`));
    await toggleFilm();
    await toggleFilm();
    await waitForReader(browser, `${film}.getAnimations().length === 0`);
    assert(await browser.evaluate(`!${film}.hidden && !${film}.inert`), 'rapid toggles settle in the requested state');
    assert.equal(await indicators(), indicatorTop);
    await setting('mode','flow-down');
    assert(await browser.evaluate(`${film}.hidden`));
    await waitForReader(browser, `Boolean(document.querySelector('[data-pdf-sheet="16"] canvas'))`);
    assert(await browser.evaluate(`(() => {
      window.pdfBeforeExit = () => new Promise(resolve => { window.finishClose = resolve; });
      window.pendingClose = window.pdfReader.exit();
      return typeof window.finishClose === 'function' && document.querySelector('[data-pdf-sheet="16"] canvas')?.width > 0;
    })()`), 'the PDF stays painted for the shared exit transition');
    await browser.evaluate('finishClose(); window.pendingClose');
    await call('novel_progress_save', { id, page: 1 });
    await browser.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    await browser.evaluate(`(async () => {
      const { mountNovel } = await import('/novel-page.js');
      document.querySelector('#host').remove();
      const main = document.createElement('main');
      main.id = 'library';
      main.style.cssText = 'height: 90vh; overflow: auto';
      document.body.append(main);
      localStorage.setItem('megulit-novel-view', 'list');
      await mountNovel(main, {api: (action,args) => window.testLibraryApi(action,args), invoke:async () => {}, esc:String, locale:'zh', toast:()=>{}});
    })()`);
    await waitForReader(browser, `Boolean(document.querySelector('[data-nv-book="${id}"]'))`);
    await browser.evaluate(`document.querySelector('[data-nv-book="${id}"]').click()`);
    await waitForReader(browser, `document.querySelectorAll('[data-nv-saved-list] img').length === 2`);
    await browser.evaluate(`window.savedDetail = document.querySelector('.nv-detail');
      window.savedDetail.style.minHeight = '120vh';
      window.originalThumbnail = savedDetail.querySelector('[data-nv-saved-list] img');
      window.originalThumbnailUrl = originalThumbnail.src;`);
    await browser.evaluate(`localStorage.removeItem('megulit-pdf-reader-settings:${id}')`);
    // Only virtualize timers scheduled synchronously by the opening click. Pausing the
    // whole document would also freeze PDF.js. Keep the callback and its actual delay,
    // so a change to either side of the 480 ms limit fails independently of the runner.
    await browser.evaluate(`window.openWithClock = () => {
      const {setTimeout, clearTimeout} = window;
      const jobs = new Map();
      let next = 0, now = 0;
      const cancel = id => {
        if (!jobs.delete(id)) return clearTimeout(id);
        if (!jobs.size) window.clearTimeout = clearTimeout;
      };
      window.setTimeout = (fn, delay = 0, ...args) => {
        const id = --next;
        jobs.set(id, {at: now + delay, run: () => fn(...args)});
        window.clearTimeout = cancel;
        return id;
      };
      try { savedDetail.querySelector('[data-nv-read]').click(); }
      finally { window.setTimeout = setTimeout; }
      window.tickPreview = ms => {
        now += ms;
        let fired = 0;
        for (const [id, job] of jobs) {
          if (job.at <= now) { cancel(id); job.run(); fired++; }
        }
        return fired;
      };
    }; true`);
    const beginPreview = async fullscreen => {
      await waitForReader(browser, 'window.pdfWaiting', `
        localStorage.setItem('megulit-pdf-reader-settings', JSON.stringify({systemBars:${!fullscreen}}));
        document.querySelector('#library').scrollTop = 28;
        window.detailScroll = document.querySelector('#library').scrollTop;
        const realApi = window.testLibraryApi;
        const blocked = Promise.withResolvers();
        window.pdfWaiting = false;
        window.testLibraryApi = async (action, args) => {
          if (action === 'novel_pdf') {
            window.testLibraryApi = realApi;
            window.pdfWaiting = true;
            await blocked.promise;
          }
          return realApi(action, args);
        };
        window.resumePdf = blocked.resolve;
        openWithClock();`);
      assert.equal(await browser.evaluate(`tickPreview(479); Boolean(document.querySelector('.nr-host[data-reader-opening]'))`), true,
        'at 479 ms the reader is still waiting for the cover preview');
    };
    for (const fullscreen of [false, true]) {
      await beginPreview(fullscreen);
      const openingPage = await waitForReader(browser, `(() => {
        const preview = document.querySelector('.nr-book-page-preview');
        const animation = preview?.getAnimations().find(item => item.id === 'nr-pdf-page-expand');
        if (!animation) return false;
        const front = document.querySelector('.nr-book-front');
        const color = [...preview.getContext('2d').getImageData(20,20,1,1).data].slice(0,3);
        const [first,,, last] = animation.effect.getKeyframes();
        return [color, Boolean(front.querySelector('img')), first.transform !== last.transform];
      })()`, 'resumePdf();');
      assert.deepEqual(openingPage, [[0,0,255], true, true], 'the blue resume page expands from behind the PDF cover in either window mode');
      assert.equal(await browser.evaluate('tickPreview(1)'), 0, 'a timely preview cancels the pending fallback');
      await waitForReader(browser, `!document.querySelector('.nr-book-opening') &&
        Boolean(document.querySelector('.nr-host canvas'))`);
      assert.equal(await browser.evaluate(`document.querySelector('.nr-host').classList.contains('nr-fullscreen')`), fullscreen);
      if (fullscreen) {
        await browser.evaluate(`(async () => {
          const { pdfFavorites } = await import('/novel-pdf-favorites.js');
          const blob = await fetch(originalThumbnailUrl).then(response => response.blob());
          await pdfFavorites.remove(${JSON.stringify(id)}, 2);
          await pdfFavorites.put(${JSON.stringify(id)}, 3, blob);
        })()`);
      }
      await browser.evaluate(`document.querySelector('.nr-host .nr-exit-trigger').click()`);
      await waitForReader(browser, `!document.querySelector('.nr-host') && !savedDetail.closest('[inert]')`);
      assert(await browser.evaluate(`document.querySelector('.nv-detail') === savedDetail &&
        savedDetail.querySelector('[data-nv-saved-list] img') === originalThumbnail &&
        originalThumbnail.src === originalThumbnailUrl &&
        document.querySelector('#library').scrollTop === detailScroll`),
        'returning from either PDF window mode keeps the detail, decoded thumbnail, and scroll position');
      if (fullscreen) await waitForReader(browser, `savedDetail.querySelector('[data-nv-saved-list]').textContent.includes('3')`);
    }

    await beginPreview(false);
    assert.equal(await browser.evaluate(`tickPreview(1); Boolean(document.querySelector('.nr-host:not([data-reader-opening]) .nr-exit-trigger'))`), true,
      'at 480 ms the exit control is available even while the PDF is still pending');
    assert.equal(await browser.evaluate('Boolean(document.querySelector(".nr-book-opening"))'), false,
      'a blocked PDF falls back without a cover animation');
    const latePage = await waitForReader(browser, `pageColor() === '0,0,255' &&
      ({animating: Boolean(document.querySelector('.nr-book-opening'))})`, 'resumePdf();');
    assert.equal(latePage.animating, false, 'the late page appears without restarting the cover animation');
    await browser.evaluate(`document.querySelector('.nr-host .nr-exit-trigger').click()`);
    await waitForReader(browser, `!document.querySelector('.nr-host') && !savedDetail.closest('[inert]')`);

    // Keep Edge virtual time on its own document, after the real pointer and animation checks.
    await openReaderFixture(browser, url, '/fixture.mjs');
    phase('PDF history fixture ready');
    await browser.evaluate('window.pdfReader = reader(); true');
    await setting('systemBars', true);
    await waitForReader(browser, "!document.querySelector('#host').classList.contains('nr-fullscreen')");
    await waitForColor('255,0,0');
    await pickMode('original');
    // PDF.js paints through animation frames. Render both pages before pausing Edge's clock.
    await browser.evaluate('turn("ArrowRight")');
    await waitForColor('0,0,255');
    await browser.evaluate('turn("Home")');
    await waitForColor('255,0,0');
    const clock = readerClock(browser);
    t.mock.timers.enable({apis: ['Date'], now: Date.now()});
    const readFor = async ms => {
      // SQLite caps measured seconds at the service's wall clock.
      t.mock.timers.tick(ms);
      await clock(ms);
    };
    const ocrBeforeHistory = queriedOcr.length;
    const bookHistory = require('../services/history-view.cjs');
    const hasFirstPassage = () => bookHistory.dialogue(db,root,true).some(row =>
      row.book_id === id && row.page === 0 && row.text.includes('Read OpenAI PDF.'));
    await browser.evaluate('window.focusReader(true)');
    // PDF.js extracts the native text in a worker. Advance individual sampling
    // ticks until the reader's periodic save actually publishes that passage.
    for (let seconds = 0; seconds < 65 && !hasFirstPassage(); seconds++) await readFor(1000);
    assert(hasFirstPassage(), 'native text went through the real PDF reader and service');
    const firstPageSeconds = (await call('novel_detail',{id})).seconds;
    assert.equal(await browser.evaluate('turn("ArrowRight"); pageColor()'), '0,0,255');
    await readFor(2200);
    await browser.evaluate(`(() => {
      const host = document.querySelector('#host');
      host.inert = true;
      host.dispatchEvent(new Event('reader-visibilitychange'));
    })()`);
    await waitUntil(async () => (await call('novel_detail',{id})).seconds > firstPageSeconds);
    const {seconds} = await call('novel_detail',{id});
    await readFor(1100);
    await browser.evaluate('window.pdfReader.exit()');
    assert.equal((await call('novel_detail',{id})).seconds,seconds);
    const entries = bookHistory.sessions(db,root,true).filter(row => row.book_id === id);
    assert(entries.some(row => row.page === 1 && row.active_seconds >= 3), 'the session counts both rendered PDF pages and keeps the resume page');
    const textHistory = bookHistory.dialogue(db,root,true).filter(row => row.book_id === id);
    assert.equal(textHistory.some(row => row.page === 1), false, 'a scanned page does not fabricate passages');
    assert.equal(queriedOcr.length, ocrBeforeHistory, 'history does not launch OCR on scanned pages');
  } finally {
    phase('Stopping PDF fixture');
    releaseOcr();
    try {
      await browser?.stop();
    } finally {
      if (server) await new Promise(resolve => server.close(resolve));
      db.close();
      fs.rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});
    }
  }
});
