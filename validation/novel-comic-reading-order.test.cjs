// SPDX-License-Identifier: GPL-3.0-or-later
// Manga tap-reading reads scanned pages only with the manga models (Comic Text Detector + Manga OCR on ONNX Runtime).
// Reported on 『ブラックジャックによろしく』 第1巻 page 9: without the model pack the reader showed a sentence put together
// by a general OCR across the columns of a vertical balloon, 「と国医学その一家のは知をもので」 for
// 「ところがその国家試験は医学の知識をみるもので」.
// The vertical lines below are what the models returned for that balloon (text and geometry; title: ブラックジャックによろしく,
// author: 佐藤秀峰, site: 漫画 on web). The horizontal lines are the models' output for a balloon drawn for this test.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const test = require('node:test');
const { openReaderFixture, waitForReader } = require('./helpers/novel-reader-test.cjs');
const { listenWeb, startEdge } = require('./library-views-perf.cjs');
const { openStore } = require('../services/store.cjs');
const { dispatch } = require('../services/novel/index.cjs');

const edge = [process.env.MEGULIT_EDGE,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(file => file && fs.existsSync(file));
const web = path.resolve(__dirname, '../web');

const verticalSentence = 'ところがその国家試験は医学の知識をみるもので';
const horizontalSentence = '明日の手術は午前九時から始まります。';
const generalOcr = 'と国医学その一家のは知をもので';
const balloon = { bubble:140, bubbleBounds:[.6838,.3943,.1653,.1375], vertical:true };
// In the order the recognizer returns them, which is not reading order.
const vertical = [
  { ...balloon, text:'もので', angle:0, x:.7205, y:.4268, w:.0760, h:.0506, fit:[.4070,.0741,.2093,.8395], cells:[0,.3382,.6618,1], font:.0078 },
  { ...balloon, text:'医学の知識をみる', angle:1.06, x:.7453, y:.4639, w:.0689, h:.14, fit:[.3974,.0804,.2051,.8482],
    cells:[0,.1211,.2526,.3737,.5,.6263,.7526,.8737,1], font:.0059 },
  { ...balloon, text:'ところがその', angle:.84, x:.7971, y:.4497, w:.0698, h:.1038, fit:[.4051,.0783,.1899,.8494],
    cells:[0,.1631,.3333,.5035,.6667,.8369,1], font:.0060 },
  { ...balloon, text:'国家試験は', angle:.88, x:.7723, y:.4424, w:.0689, h:.0863, fit:[.3974,.0725,.2051,.8623],
    cells:[0,.2017,.4034,.5966,.7983,1], font:.0059 }
];
const horizontal = [
  { text:'明日の手術は', angle:0, vertical:false, x:.5, y:.2081, w:.2682, h:.105, fit:[.0644,.3571,.8746,.2857],
    cells:[0,.1667,.3333,.5,.6667,.8333,1], font:.0263, bubble:3, bubbleBounds:[.2557,.1511,.4886,.1989] },
  { text:'始まります。', angle:0, vertical:false, x:.4982, y:.2859, w:.2409, h:.0994, fit:[.0642,.3491,.8113,.3019],
    cells:[0,.1814,.3767,.507,.6186,.814,1], font:.0263, bubble:3, bubbleBounds:[.2557,.1511,.4886,.1989] },
  { text:'午前九時から', angle:0, vertical:false, x:.5, y:.2469, w:.2664, h:.0994, fit:[.0614,.3175,.8737,.3175],
    cells:[0,.168,.332,.5039,.6758,.8438,1], font:.0263, bubble:3, bubbleBounds:[.2557,.1511,.4886,.1989] }
];

test('竖排四列和横排三行都按阅读顺序拼成整句，每个字有自己的位置', async () => {
  const { comicPassages, comicCharAt } = await import('../web/novel-comic-layout.js');
  for (const [lines, aspect, sentence, order] of [
    [vertical, 1132/1600, verticalSentence, ['ところがその','国家試験は','医学の知識をみる','もので']],
    [horizontal, 1100/1600, horizontalSentence, ['明日の手術は','午前九時から','始まります。']]
  ]) {
    const passages = comicPassages(lines, aspect);
    assert.deepEqual(passages.map(passage => passage.text), [sentence]);
    const [{ fragments }] = passages;
    assert.deepEqual(fragments.map(({ line }) => line.text), order);
    // Every character of the sentence is reached from its own place on its own line, in reading direction.
    const reached = fragments.flatMap(fragment => {
      const count = [...fragment.line.text].length;
      return Array.from({ length:count }, (_, i) => comicCharAt(fragment, (i + .5) / count));
    });
    assert.deepEqual(reached, Array.from({ length:sentence.length }, (_, i) => i));
    assert.equal(sentence[comicCharAt(fragments[1], 0)], order[1][0]);
    assert.equal(sentence[comicCharAt(fragments[1], 1)], order[1].at(-1));
  }
  // The recognizer's cell edges place a pointer, not an equal split: 「り」 is narrower than its neighbours here.
  const narrow = { text:'あり得る', vertical:true, x:.5, y:.5, w:.03, h:.2, fit:[0,0,1,1], cells:[0,.4,.5,.75,1] };
  const [{ fragments:[column] }] = comicPassages([narrow], .7);
  assert.deepEqual([.3, .45, .6, .9].map(along => 'あり得る'[comicCharAt(column, along)]), ['あ','り','得','る']);
  const boxed = { ...narrow, cells:undefined, charBoxes:[[0,0,1,.1],[0,.1,1,.1],[0,.2,1,.4],[0,.6,1,.4]] };
  const [{ fragments:[placed] }] = comicPassages([boxed], .7);
  assert.equal('あり得る'[comicCharAt(placed, .5)], '得');
});

test('漫画识字组件用 ONNX Runtime 运行，国内镜像排在前面，不再安装 PyTorch', () => {
  const pack = require('../core/comic-ocr-pack.cjs');
  assert.deepEqual(pack.packages.map(name => name.split('==')[0]).sort(), ['numpy','onnxruntime','opencv-python-headless','pillow']);
  const models = pack.weights.filter(item => item.file.startsWith('manga-ocr-onnx/'));
  assert.deepEqual(models.map(item => item.file).sort(),
    ['manga-ocr-onnx/decoder_model_int8.onnx','manga-ocr-onnx/encoder_model_int8.onnx','manga-ocr-onnx/vocab.txt']);
  for (const item of [...models, ...pack.weights.filter(entry => entry.file.startsWith('manga-ocr-charspot-small/'))]) {
    assert.deepEqual(item.urls.map(url => new URL(url).hostname), ['hf-mirror.com','huggingface.co'], item.file);
    assert.match(item.sha256, /^[0-9a-f]{64}$/);
  }
  assert(!pack.weights.some(item => item.file.endsWith('.safetensors')));
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '../setup/runtime.json'), 'utf8').replace(/^\uFEFF/, ''));
  assert.equal(manifest.packs['comic-ocr'].size, [...pack.weights, ...pack.modules].reduce((size, item) => size + item.size, 0));
});

const stream = content => '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream';
// Two scanned-looking pages without a text layer: a balloon with four columns of marks, then one with three rows.
function balloonPdf() {
  const marks = (xs, ys) => xs.flatMap(x => ys.map(y => `${x} ${y} 8 10 re f`)).join(' ');
  const page = body => stream('0 0 0 rg 0 0 200 250 re f 1 1 1 rg ' + body);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 2 /Kids [3 0 R 4 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 250] /Contents 5 0 R >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 250] /Contents 6 0 R >>',
    page('60 70 76 110 re f 0 0 0 rg ' + marks([114,98,82,66], [162,146,130,114,98])),
    page('40 110 120 70 re f 0 0 0 rg ' + marks([52,66,80,94,108,122], [156,140,124]))
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((object, i) => { offsets.push(pdf.length); pdf += (i + 1) + ' 0 obj\n' + object + '\nendobj\n'; });
  const xref = pdf.length;
  return pdf + 'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n' +
    offsets.map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Root 1 0 R /Size ' + (objects.length + 1) + ' >>\nstartxref\n' + xref + '\n%%EOF\n';
}

test('未装识别模型时扫描页不给出通用 OCR 拼的句子，装好后竖排、横排对白都是整句', { skip:!edge && 'Edge not installed', timeout:60000 }, async () => {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-comic-order-'));
  const db = openStore(root);
  const call = (action, params) => dispatch({ action, ...params }, { root, db });
  let job = null;
  const pack = () => ({ packs:[{ id:'comic-ocr', installed, job }] });
  let installed = false, tokenizer = false, generalRequests = 0, failProbe = false, browser, server;
  try {
    const file = path.join(root, 'balloons.pdf');
    fs.writeFileSync(file, balloonPdf(), 'latin1');
    const { imported:[{ id }] } = await call('novel_import', { paths:[file] });
    server = http.createServer(async (req, res) => {
      try {
        if (req.url === '/') {
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          return res.end('<link rel="stylesheet" href="/daily.css"><link rel="stylesheet" href="/novel.css"><style>#host>.nv-pdf{height:100%;width:100%}body [hidden]{display:none!important}</style><div style="height:90vh" id="host"></div><script type="module" src="/fixture.mjs"></script>');
        }
        if (req.url === '/fixture.mjs') {
          res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
          return res.end("import {openPdfReader} from '/novel-pdf-reader.js';\n" +
            "const api=async (action,args)=>{const response=await fetch('/api',{method:'POST',body:JSON.stringify({action,...args})});" +
            "if(!response.ok)throw Error(await response.text());return response.json()};" +
            'window.reader=()=>openPdfReader(document.querySelector("#host"),{api,id:' + JSON.stringify(id) + ',esc:String,onExit:()=>{}});' +
            "window.turn=key=>dispatchEvent(new KeyboardEvent('keydown',{key,cancelable:true}));");
        }
        if (req.url === '/api') {
          const chunks = [];
          for await (const data of req) chunks.push(data);
          const { action, ...args } = JSON.parse(Buffer.concat(chunks));
          const answer = value => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(value)); };
          if (action === 'pack_status') return answer(pack());
          if (action === 'pack_download') {
            job = { state:'downloading', stage:'download', received:23456, total:116595703 };
            return answer(pack());
          }
          if (action === 'novel_comic_ocr') {
            if (args.nativeOnly) return answer({ available:true, nativeCorrections:{} });
            if (args.page == null) {
              // The general OCR of the picture atlas: it read the balloon across its columns.
              generalRequests++;
              return answer({ lines:[{ text:generalOcr, x:0, y:8, w:200, h:24, confidence:90 }] });
            }
            if (!installed) return answer({ available:false });
            // The first request after the install fails once, as a bridge hiccup would.
            if (failProbe) { failProbe = false; throw Error('COMIC_MODEL_FAILED'); }
            if (!args.data) return answer({ available:true });
            return answer({ available:true, regions:args.page === 1 ? vertical : horizontal });
          }
          if (action === 'novel_annotate') {
            const learning = { installed: () => tokenizer, tokenize(text) {
              const surface = text.includes('医学') ? '医学' : '手術';
              const start = text.indexOf(surface);
              return [{ start, end: start + 2, surface, pos: '名詞', readingSource: 'dictionary',
                reading: surface === '医学' ? 'イガク' : 'シュジュツ' }];
            } };
            return answer(await dispatch({ action, ...args }, { root, db, runtime: { learning: () => learning } }));
          }
          if (action === 'tokenize') return answer([]);
          if (action === 'daily_translate') return answer({ texts:[] });
          if (action === 'novel_pdf_battery') return answer({ percent:72 });
          return answer(await call(action, args));
        }
        const local = path.join(web, req.url);
        assert(local.startsWith(web + path.sep));
        res.setHeader('Content-Type', /\.m?js$/.test(local) ? 'text/javascript' : local.endsWith('.css') ? 'text/css' : 'application/octet-stream');
        res.end(fs.readFileSync(local));
      } catch (error) { res.statusCode = 500; res.end(error.message); }
    });
    await listenWeb(server);
    browser = await startEdge(path.join(root, 'edge'));
    await browser.send('Emulation.setDeviceMetricsOverride', { width:1000, height:740, deviceScaleFactor:1, mobile:false });
    await openReaderFixture(browser, 'http://127.0.0.1:' + server.address().port, '/fixture.mjs');
    await browser.evaluate('window.reader();true');
    const sentences = `[...new Set([...document.querySelectorAll('.nv-comic-line-hit')].map(button => button.ariaLabel))]`;
    const status = `document.querySelector('[data-comic-status]').textContent`;

    /* CI 2026-12-13 (#2246): the first page had 5 s (waitForReader) for pdf.js and its worker to load, the page to be drawn and
       its text and recognition to be asked; on a busy runner the status still said 正在识别本页日文… or nothing yet. The test now
       waits for the page's recognition to end: the status leaves 正在识别本页日文… (and empty: no page shown yet), or a sentence is
       shown. Which way it ended is asserted below. The 30 s bound only names the state if it never ends. */
    const ended = await browser.evaluate(`new Promise(resolve => {
      const state = () => { const text = document.querySelector('[data-comic-status]')?.textContent || ''; return {
        status: text, sentences: ${sentences}.length, ended: ${sentences}.length > 0 || (!!text && text !== '正在识别本页日文…') }; };
      const check = () => { const now = state(); if (now.ended) { watch.disconnect(); clearTimeout(timer); resolve(now); } };
      const watch = new MutationObserver(check), timer = setTimeout(() => { watch.disconnect(); resolve(state()); }, 30000);
      watch.observe(document, { subtree:true, childList:true, characterData:true, attributes:true }); check();
    })`);
    assert.deepEqual(ended, { status:'此设备需要本地日语识别组件', sentences:0, ended:true }, '没有识别模型时本页提示下载识别组件');
    assert.deepEqual(await browser.evaluate(sentences), [], '没有识别模型时不显示通用 OCR 拼出的句子');
    assert.equal(generalRequests, 0, '扫描页不再交给通用 OCR');
    assert.equal(await browser.evaluate(`document.querySelector('[data-comic-model]').hidden`), false, '提供下载识别模型的按钮');

    await browser.evaluate(`document.querySelector('[data-reader-action=menu]').click();true`);
    await waitForReader(browser, `document.querySelector('[data-comic-model]').getBoundingClientRect().width > 0`);
    await browser.evaluate(`document.querySelector('[data-comic-model]').click();true`);
    const modelLabel = `document.querySelector('[data-comic-model]').textContent`;
    await waitForReader(browser, `${modelLabel} !== '下载识别模型'`);
    assert.match(await browser.evaluate(modelLabel), /23,456 \/ 116,595,703 B/);
    installed = failProbe = true;
    job = { state:'done' };
    await waitForReader(browser, `${status} === '本页文字识别失败'`);
    assert.deepEqual(await browser.evaluate(sentences), [], '识别请求失败的页不当作没有文字');
    await browser.evaluate(`document.querySelector('[data-comic-mode=tap]').click();true`);
    await waitForReader(browser, `${sentences}.includes(${JSON.stringify(verticalSentence)})`);
    assert.equal(await browser.evaluate(`[...document.querySelectorAll('[data-pdf-sheet="1"] .nv-comic-line-hit')]
      .filter(button => button.ariaLabel === ${JSON.stringify(verticalSentence)}).length`), 4, '四列各有一个点读区，读出同一句');
    assert.equal(await browser.evaluate(status), '');

    const toggle = "document.querySelector('[data-comic-ruby]')";
    const ruby = page => `document.querySelector('[data-pdf-sheet="${page}"] .nv-comic-ruby')`;
    assert.equal(await browser.evaluate(toggle + '?.ariaPressed'), 'false');
    assert.equal(await browser.evaluate('!!' + ruby(1)), false);
    const container = "getComputedStyle(document.querySelector('.nv-comic-layer')).containerType";
    assert.equal(await browser.evaluate(container), 'normal');
    await browser.evaluate(toggle + '.click()');
    await waitForReader(browser, status + '.includes("分词")');
    await browser.evaluate(toggle + '.click()');
    tokenizer = true;
    await browser.evaluate(toggle + '.click()');
    await waitForReader(browser, ruby(1) + '?.textContent === "いがく"');
    assert.deepEqual(await browser.evaluate(`[getComputedStyle(${ruby(1)}).writingMode, getComputedStyle(${ruby(1)}).pointerEvents]`),
      ['vertical-rl', 'none']);
    await browser.evaluate('turn("ArrowRight");true');
    await waitForReader(browser, `[...document.querySelectorAll('[data-pdf-sheet="2"] .nv-comic-line-hit')]
      .filter(button => button.ariaLabel === ${JSON.stringify(horizontalSentence)}).length === 3`);
    await waitForReader(browser, ruby(2) + '?.textContent === "しゅじゅつ"');
    assert.equal(await browser.evaluate('getComputedStyle(' + ruby(2) + ').writingMode'), 'horizontal-tb');
    await browser.evaluate(toggle + '.click()');
    assert.equal(await browser.evaluate('document.querySelectorAll(".nv-comic-ruby").length'), 0);
    assert.equal(await browser.evaluate(container), 'normal');
    assert.equal(generalRequests, 0);
  } finally {
    await browser?.stop();
    if (server) await new Promise(resolve => server.close(resolve));
    db.close?.();
    fs.rmSync(root, { recursive:true, force:true, maxRetries:10, retryDelay:150 });
  }
});
