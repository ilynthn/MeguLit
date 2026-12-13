// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 设置 → 翻译 → 本地模型 in two steps, in the real settings page in headless Edge (owner: 「好多版本吧sakura 而且ollama不是
   运行环境吗」): the runtime cards, then the models of that runtime with what each needs (能跑 / 勉强 / 不够), downloads, the prompt
   format of what is picked, an install guide for a runtime that is not there, and the hint for a setting kept from before the
   update. The service's answers about this computer and its model servers are fixtures (no GPU, no model server, no download);
   what the service itself answers is tested in validation/local-model-catalog.test.cjs. */
process.env.MEGULIT_RELAY_BASE ??= 'off';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { pathToFileURL } = require('node:url');
const hasEdge = [process.env.MEGULIT_EDGE, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p => p && fs.existsSync(p));
const catalog = require('../core/local-model-catalog.cjs'), advisor = require('../core/hardware-advisor.cjs');
const GB = 1024;
const PROFILE = { gpus: [{ name: 'NVIDIA GeForce RTX 4070', vendor: 'nvidia', vramMB: 12 * GB, freeVramMB: 11 * GB, integrated: false }], ramMB: 32 * GB, freeRamMB: 18 * GB, commitFreeMB: null, freeDiskMB: 200 * GB };
/* what services/runtime.cjs local_models answers for a server with these models (the tags from the catalog, as the service adds them) */
const served = (models, extra = {}) => ({ managed: false, local: true, reachable: true, models, loaded: '', ...extra, templates: Object.fromEntries(models.map(n => [n, catalog.templateFor(n)]).filter(([, t]) => t)) });

test('the copy: the same words in Chinese, English and Japanese', async () => {
  const tmp = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'megulit-lm-copy-')), file = path.join(tmp, 'picker.mjs');
  try {
    fs.copyFileSync(path.join(__dirname, '..', 'web', 'local-model-picker.js'), file);
    const m = await import(pathToFileURL(file).href);
    const keys = o => Object.entries(o).flatMap(([k, v]) => v && typeof v === 'object' && !Array.isArray(v) ? keys(v).map(x => k + '.' + x) : [k]).sort();
    assert.deepEqual(keys(m.COPY.en), keys(m.COPY.zh)); assert.deepEqual(keys(m.COPY.ja), keys(m.COPY.zh));
    for (const table of [m.NAMES, m.NOTES, m.RUNTIME_STATE]) for (const v of Object.values(table)) for (const l of ['zh', 'en', 'ja']) assert.ok(v[l], l);
    assert.deepEqual(m.RUNTIMES, ['builtin', 'ollama', 'lmstudio', 'custom']);
    /* the engine each runtime card selects; the built-in one keeps a built-in engine already in use */
    const providers = { sakura: { runtime: 'builtin' }, llamacpp: { runtime: 'builtin' }, ollama: { runtime: 'ollama' }, lmstudio: { runtime: 'lmstudio' }, localapi: { runtime: 'custom' }, deepseek: {} };
    assert.deepEqual(['builtin', 'ollama', 'lmstudio', 'custom'].map(r => m.providerForRuntime(r, 'deepseek', providers)), ['sakura', 'ollama', 'lmstudio', 'localapi']);
    assert.equal(m.providerForRuntime('builtin', 'llamacpp', providers), 'llamacpp');
    /* the fold: the recommended row, then one file of each other model that runs, four in all */
    const rows = advisor.recommend(PROFILE).choices.map(c => ({ ...c, best: c.id === 'sakuragal14b' }));
    const [first, rest] = m.splitRows(rows, '');
    assert.deepEqual(first.map(r => r.id), ['sakuragal14b', 'sakura14b', 'sakuragal7b', 'sakura7b-q6k']);
    assert.equal(first.length + rest.length, catalog.MODELS.length);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('settings page: runtime first, then the model, with what each needs and the prompt it is asked in', { skip: !hasEdge && 'Edge unavailable', timeout: 240000 }, async () => {
  const { openDemo, sleep } = require('../tools/readme-shots/lib.cjs');
  const state = { installed: new Set(), runtime: false, calls: [] };
  const status = () => ({ dir: 'models', models: require('../core/model-store.cjs').MODELS.map(m => ({ ...m, installed: state.installed.has(m.id), job: null })), runtime: { installed: state.runtime, running: false, starting: false, version: 'b0', size: 30 * 1048576, job: null } });
  const record = name => req => { state.calls.push([name, req]); return status(); };
  const fixtures = {
    model_status: status,
    model_advice: () => { const r = advisor.recommend(PROFILE, { installed: [...state.installed] }); return { ...r, profile: PROFILE, ownServerMB: 0 }; },
    model_download: req => { state.installed.add(req.id); return record('model_download')(req); },
    runtime_download: req => { state.runtime = true; return record('runtime_download')(req); },
    model_cancel: record('model_cancel'), local_stop: record('local_stop'), local_start: record('local_start'),
    local_models: req => req.provider === 'ollama' ? served(['sakura-14b-qwen2.5-v1.0:iq4xs', 'hf.co/SakuraLLM/Sakura-GalTransl-7B-v3.7:IQ4_XS', 'qwen2.5:7b'], { installed: true, origin: 'http://127.0.0.1:11434', loaded: 'qwen2.5:7b', fits: { 'sakura-14b-qwen2.5-v1.0:iq4xs': 'ok', 'qwen2.5:7b': 'ok' } })
      : req.provider === 'lmstudio' ? { managed: false, local: true, reachable: false, installed: false, origin: 'http://127.0.0.1:1234', models: [], loaded: '', templates: {}, fits: {} }
      : req.provider === 'localapi' ? served(['sakura-32b-qwen2beta-v0.9-q4km.gguf'], { origin: 'http://127.0.0.1:5000', loaded: 'sakura-32b-qwen2beta-v0.9-q4km.gguf', fits: {} })
      : { managed: true, running: false, loaded: '', models: [], reachable: false },
    settings_save: (req, real) => { state.calls.push(['settings_save', req]); return real(); }
  };
  const d = await openDemo({ fixtures });
  const until = async (js, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await d.evaluate(js).catch(() => false)) return; await sleep(150); } throw new Error('timed out waiting for ' + js); };
  const click = sel => d.evaluate(`document.querySelector(${JSON.stringify(sel)}).click()`);
  const open = async () => {
    /* CI 2026-12-14 (#2254): 翻译与查词 and 翻译 were clicked by their text after fixed pauses (2.5 s, 1 s). When settings_get took
       longer, the settings page was still its spinner, both clicks found nothing, and the page stayed on 外观 while the cards were
       waited for. The 翻译 button is clicked once the settings page has drawn it. */
    await d.go('home', '', 800); await d.go('settings', '', 0);
    await until("!!document.querySelector('.settings-nav [data-section=translation]')");
    await click('.settings-nav [data-section=translation]');
    await until("!!document.querySelector('.tr-card[data-runtime=builtin]')");
  };
  const page = () => d.evaluate(`(()=>{const f=document.querySelector('.settings-content form')||document,v=n=>document.querySelector('[name='+n+']'),panel=document.querySelector('.lm-panel'),rowOf=n=>v(n)?.closest('.settings-row');
    return {provider:v('provider').value,model:v('model').value,prompt:v('localPrompt')?.value,panel:!!panel&&!panel.hidden,runtime:panel?.dataset.runtime||'',hint:panel?.querySelector('.lm-hint')?.textContent||'',state:panel?.querySelector('.lm-state span')?.textContent||'',
     cards:[...document.querySelectorAll('.tr-card[data-runtime]')].map(b=>[b.dataset.runtime,b.querySelector('.tr-card-name').textContent,b.querySelector('.tr-card-tag').textContent,b.getAttribute('aria-pressed')]),
     rows:[...(panel?.querySelectorAll('.lm-row')||[])].map(r=>({id:r.dataset.id||r.dataset.name,text:r.textContent,fit:r.querySelector('.lm-fit')?.textContent||'',current:r.getAttribute('aria-current')==='true'})),
     groups:[...(panel?.querySelectorAll('.lm-group')||[])].map(h=>h.textContent),body:panel?.querySelector('.lm-body')?.textContent||'',
     modelRow:!!rowOf('model')&&!rowOf('model').hidden,promptRow:!!rowOf('localPrompt')&&!rowOf('localPrompt').hidden,now:document.querySelector('.tr-now')?.textContent||'',
     address:[v('baseUrl').placeholder,rowOf('baseUrl')?.querySelector('.setting-description .settings-help')?.textContent||'']};})()`);
  try {
    await d.service.call({ action: 'settings_save', scope: 'translation', values: { provider: 'deepseek' } });
    await open();
    /* step one: four runtimes, with what this computer has of each */
    await until("document.querySelector('.tr-card[data-runtime=lmstudio] .tr-card-tag').textContent!==''");
    let p = await page();
    assert.deepEqual(p.cards.map(c => c.slice(0, 3)), [['builtin', '内置 llama.cpp', '自带'], ['ollama', 'Ollama', '运行中'], ['lmstudio', 'LM Studio', '未安装'], ['custom', '自定义地址', '']]);
    assert.equal(p.panel, false, 'no model step for a hosted engine');
    assert.doesNotMatch(await d.evaluate("document.querySelector('.tr-engines').textContent"), /约 8GB 显存/);
    /* the address field of a hosted engine speaks of the official address and a relay */
    await until("document.querySelector('[name=baseUrl]').placeholder!==''");
    const cloud = (await page()).address;
    assert.equal(cloud[0], '留空使用官方地址'); assert.match(cloud[1], /中转站/);

    /* the built-in runtime: the recommended files for this card, each with its video memory and whether it fits */
    await click('.tr-card[data-runtime=builtin]');
    await until("document.querySelectorAll('.lm-panel .lm-row').length>=4&&/推荐/.test(document.querySelector('.lm-panel .lm-hint').textContent)");
    p = await page();
    assert.deepEqual([p.provider, p.runtime, p.cards[0][3]], ['sakura', 'builtin', 'true']);
    assert.equal(p.hint, '你的显卡 NVIDIA GeForce RTX 4070 有 12 GB 显存，推荐 Sakura-GalTransl 14B v3.8 IQ4_XS');
    assert.deepEqual(p.rows.map(r => r.id), ['sakuragal14b', 'sakura14b', 'sakuragal7b', 'sakura7b-q6k']);
    assert.match(p.rows[0].text, /Sakura-GalTransl 14B v3\.8推荐14B · IQ4_XS · 7\.6 GBGalgame提示词 GalTranslCC BY-NC-SA 4\.0显存 10 GB能跑下载并使用/);
    assert.match(p.rows[1].text, /轻小说提示词 Sakura v1\.0/);
    assert.deepEqual([p.modelRow, p.promptRow], [false, false], 'the model is picked above; the built-in server follows the model it runs');
    /* each runtime's address field says what empty means there and what to type instead, not the cloud wording */
    assert.deepEqual(p.address, ['留空用 MeguLit 自带的 llama.cpp', '留空用 MeguLit 自带的；填地址则改用另一台电脑上的 llama.cpp 或 Sakura 服务']);
    await click('.lm-panel [data-act=more]');
    await until("document.querySelectorAll('.lm-panel .lm-row').length===" + catalog.MODELS.length);
    p = await page();
    const fit = id => p.rows.find(r => r.id === id).fit;
    assert.deepEqual([fit('sakuragal14b'), fit('sakuragal14b-q5ks'), fit('sakura32b-v09-q4km')], ['能跑', '勉强', '不够']);
    assert.match(p.rows.find(r => r.id === 'sakura32b-v09-q4km').text, /Sakura 32B v0\.9.*32B · Q4_K_M.*提示词 Sakura v0\.9.*显存 21 GB/);
    if (process.env.MEGULIT_SHOT_DIR) await d.shot('lm-builtin');

    /* download and use: the runtime comes with the first model, then the model is selected and saved */
    await click('.lm-panel [data-act=get][data-id=sakuragal7b]');
    await until("document.querySelector('[name=model]').value==='sakuragal7b'");
    await until("[...document.querySelectorAll('.lm-panel .lm-row')].some(r=>r.dataset.id==='sakuragal7b'&&r.getAttribute('aria-current')==='true')");
    assert.deepEqual(state.calls.filter(c => /download/.test(c[0])).map(c => [c[0], c[1].id || '']), [['runtime_download', ''], ['model_download', 'sakuragal7b']]);
    assert.equal(state.calls.find(c => c[0] === 'model_download')[1].source, 'hf');
    let saved = state.calls.filter(c => c[0] === 'settings_save').at(-1)[1].values;
    assert.deepEqual([saved.provider, saved.model, saved.localPrompt], ['sakura', 'sakuragal7b', 'auto']);

    /* Ollama: its models, the ones for Japanese to Chinese apart with the format each takes */
    await click('.tr-card[data-runtime=ollama]');
    await until("document.querySelector('.lm-panel').dataset.runtime==='ollama'&&document.querySelectorAll('.lm-panel .lm-row').length===3");
    p = await page();
    assert.equal(p.provider, 'ollama');
    assert.deepEqual(p.address, ['http://127.0.0.1:11434/v1', 'Ollama 在本机默认端口运行时留空；装在别的电脑或改过端口时填它的地址（以 /v1 结尾）']);
    assert.match(p.state, /运行中 · 端口 11434 · 已加载 qwen2\.5:7b/);
    assert.deepEqual(p.groups, ['适合日译中', '其他模型']);
    assert.deepEqual(p.rows.map(r => r.id), ['sakura-14b-qwen2.5-v1.0:iq4xs', 'hf.co/SakuraLLM/Sakura-GalTransl-7B-v3.7:IQ4_XS', 'qwen2.5:7b']);
    assert.match(p.rows[0].text, /提示词 Sakura v1\.0/); assert.match(p.rows[1].text, /提示词 GalTransl/); assert.match(p.rows[2].text, /已加载.*提示词 通用对话/);
    assert.equal(p.rows[0].fit, '能跑');
    assert.deepEqual([p.modelRow, p.promptRow], [false, true], 'the prompt format of a runtime of the user\'s own can be set by hand');
    if (process.env.MEGULIT_SHOT_DIR) await d.shot('lm-ollama');
    await click('.lm-panel [data-act=pick][data-name="sakura-14b-qwen2.5-v1.0:iq4xs"]');
    await until("document.querySelector('[name=model]').value==='sakura-14b-qwen2.5-v1.0:iq4xs'");
    await until("document.querySelector('.lm-panel .lm-row[aria-current=true]')?.dataset.name==='sakura-14b-qwen2.5-v1.0:iq4xs'");
    saved = state.calls.filter(c => c[0] === 'settings_save').at(-1)[1].values;
    assert.deepEqual([saved.provider, saved.model, saved.localPrompt], ['ollama', 'sakura-14b-qwen2.5-v1.0:iq4xs', 'auto']);
    assert.match((await page()).now, /本地模型 · Ollama/);

    /* LM Studio is not installed: how to get it, and which model to load for this card */
    await click('.tr-card[data-runtime=lmstudio]');
    await until("document.querySelector('.lm-panel').dataset.runtime==='lmstudio'&&!!document.querySelector('.lm-panel .lm-guide')");
    p = await page();
    assert.deepEqual(p.address, ['http://127.0.0.1:1234/v1', 'LM Studio 在本机默认端口开着服务时留空；装在别的电脑或改过端口时填它的地址（以 /v1 结尾）']);
    assert.match(p.body, /还没装 LM Studio/); assert.match(p.body, /SakuraLLM\/Sakura-GalTransl-14B-v3\.8/); assert.match(p.body, /IQ4_XS/);
    assert.ok(await d.evaluate("!!document.querySelector('.lm-panel [data-act=open][data-url=\"https://lmstudio.ai/\"]')"));

    /* a custom address: its model, and the format it will be asked in */
    await click('.tr-card[data-runtime=custom]');
    await until("document.querySelector('.lm-panel').dataset.runtime==='custom'&&document.querySelectorAll('.lm-panel .lm-row').length===1");
    p = await page();
    assert.equal(p.provider, 'localapi'); assert.match(p.rows[0].text, /提示词 Sakura v0\.9/);
    assert.deepEqual(p.address, ['http://127.0.0.1:5000/v1', '填你的 OpenAI 兼容服务的地址（以 /v1 结尾）；留空用 http://127.0.0.1:5000/v1']);
    /* back on a hosted engine, its own wording comes back */
    await click('.tr-card[data-engine=deepseek]');
    await until("document.querySelector('[name=provider]').value==='deepseek'");
    assert.deepEqual((await page()).address, cloud);

    /* a Sakura model run in Ollama before the update, still on the chat prompt: said, with a way to follow the model */
    await d.go('home', '', 1500); /* the page saves what it shows when it is left; the old setting is written after that */
    await d.service.call({ action: 'settings_save', scope: 'translation', values: { provider: 'ollama', model: 'sakura-14b-qwen2.5-v1.0:iq4xs', localPrompt: 'chat' } });
    await open();
    await until("(document.querySelector('.lm-panel .lm-hint')?.textContent||'').includes('升级前')");
    await click('.lm-panel .lm-hint [data-act=auto]');
    await until("document.querySelector('[name=localPrompt]').value==='auto'");
    saved = state.calls.filter(c => c[0] === 'settings_save').at(-1)[1].values;
    assert.equal(saved.localPrompt, 'auto');
  } finally { await d.close(); }
});
