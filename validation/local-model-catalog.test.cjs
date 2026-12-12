// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 设置 → 翻译 → 本地模型 in two steps (owner: 「好多版本吧sakura 而且ollama不是运行环境吗」): the runtime (MeguLit's own
   llama.cpp, Ollama, LM Studio, a custom address) and the model, from a catalog of the official files (core/local-model-catalog.json).
   What a user sees and gets: the old Sakura / Ollama / LM Studio choice read as runtime + model with the translation unchanged, the
   prompt format that follows the model on every runtime, each runtime's models tagged by a fake server, and what this computer's
   graphics card is told to run. No GPU and no real model server: fake servers and fixed hardware profiles. */
process.env.MEGULIT_RELAY_BASE ??= 'off';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const catalog = require('../core/local-model-catalog.cjs');
const { cleanPreferences } = require('../core/preferences.cjs');
const { createTranslationService } = require('../core/providers.cjs');
const engines = require('../core/engines.cjs');
const advisor = require('../core/hardware-advisor.cjs');
const GB = 1024;

test('the catalog: official files, a license and a prompt format for each, the video memory it states recomputed', () => {
  const ids = new Set();
  assert.ok(catalog.MODELS.length >= 10, 'several versions and quantizations');
  for (const m of catalog.MODELS) {
    assert.ok(!ids.has(m.id), 'unique id ' + m.id); ids.add(m.id);
    assert.match(m.repo, /^(SakuraLLM|Qwen)\//, m.id + ': the author\'s own repository');
    assert.match(m.file, /\.gguf$/, m.id);
    for (const key of ['name', 'version', 'params', 'quant', 'license']) assert.ok(String(m[key] || '').trim(), m.id + ' ' + key);
    assert.ok(['CC BY-NC-SA 4.0', 'Apache-2.0'].includes(m.license), m.id + ' license ' + m.license);
    assert.ok(catalog.TEMPLATES.includes(m.template), m.id + ' template');
    assert.ok(m.use.length && m.use.every(u => ['galgame', 'novel', 'general'].includes(u)), m.id + ' use');
    /* the weights, an 8k window and llama-server's compute buffer, rounded up to a whole GB */
    const s = m.shape, need = m.sizeGB * 1024 + 2 * s.layers * s.kvHeads * s.headDim * 8192 * 2 / 1048576 + advisor.COMPUTE_MB;
    assert.equal(m.vramGB, Math.ceil(need / 1024), m.id + ' vramGB');
  }
  /* the four Sakura formats and the versions they belong to */
  const t = id => catalog.byId(id).template;
  assert.deepEqual([t('sakura14b'), t('sakura32b-v09'), t('sakuragal14b'), t('galtransl4b'), t('qwen3_8b')], ['sakura-v1', 'sakura-v0.9', 'galtransl', 'galtransl', 'chat']);
  assert.ok(new Set(catalog.MODELS.filter(m => m.name === 'Sakura 14B v1.0').map(m => m.quant)).size >= 3, 'one model in several quantizations');
  /* the download store and the advisor read the same list */
  assert.deepEqual(require('../core/model-store.cjs').MODELS.map(m => m.id), catalog.MODELS.map(m => m.id));
  assert.deepEqual(Object.keys(advisor.SHAPES).sort(), catalog.MODELS.map(m => m.id).sort());
});

test('a runtime\'s model names: the format each takes', () => {
  const cases = {
    'sakura-14b-qwen2.5-v1.0:iq4xs': 'sakura-v1', 'hf.co/SakuraLLM/Sakura-14B-Qwen2.5-v1.0-GGUF:IQ4_XS': 'sakura-v1',
    'hf.co/SakuraLLM/Sakura-GalTransl-7B-v3.7:IQ4_XS': 'galtransl', 'galtransl-v4-4b-2601': 'galtransl',
    'sakura-32b-qwen2beta-v0.9-iq4xs.gguf': 'sakura-v0.9', 'sakuralm/sakura-14b-qwen2beta-v0.9.2': 'sakura-v0.9',
    sakuragal7b: 'galtransl', 'Qwen3-8B-Q4_K_M.gguf': null, 'qwen2.5:7b': null, 'llama3:8b': null, '': null
  };
  for (const [name, template] of Object.entries(cases)) assert.equal(catalog.templateFor(name), template, name);
});

test('the old engine choice is read as runtime + model, and the translation it gives does not change', () => {
  const read = saved => cleanPreferences(saved);
  const choice = saved => catalog.localChoice(read(saved));
  assert.deepEqual(choice({ provider: 'sakura', model: 'sakuragal7b' }), { runtime: 'builtin', provider: 'sakura', model: 'sakuragal7b', catalog: 'sakuragal7b', template: 'galtransl' });
  assert.deepEqual(choice({ provider: 'sakura', model: 'sakura' }), { runtime: 'builtin', provider: 'sakura', model: 'sakura', catalog: null, template: 'sakura-v1' }, 'the engine default name: Sakura v1.0 as before');
  assert.deepEqual(choice({ provider: 'llamacpp', model: 'qwen3_8b' }), { runtime: 'builtin', provider: 'llamacpp', model: 'qwen3_8b', catalog: 'qwen3_8b', template: 'chat' });
  /* a Sakura model a user already ran in Ollama or LM Studio before the update: still asked with the plain chat prompt */
  assert.equal(read({ provider: 'ollama', model: 'sakura-14b-qwen2.5-v1.0:iq4xs' }).localPrompt, 'chat');
  assert.deepEqual(choice({ provider: 'ollama', model: 'sakura-14b-qwen2.5-v1.0:iq4xs' }), { runtime: 'ollama', provider: 'ollama', model: 'sakura-14b-qwen2.5-v1.0:iq4xs', catalog: null, template: 'chat' });
  assert.equal(choice({ provider: 'lmstudio', model: 'sakura-galtransl-7b-v3.7' }).template, 'chat');
  /* chosen in the new picker: the format follows the model */
  assert.equal(choice({ provider: 'ollama', model: 'sakura-14b-qwen2.5-v1.0:iq4xs', localPrompt: 'auto' }).template, 'sakura-v1');
  assert.equal(choice({ provider: 'localapi', model: 'sakura-32b-qwen2beta-v0.9-q4km.gguf', localPrompt: 'auto' }).template, 'sakura-v0.9');
  assert.equal(choice({ provider: 'lmstudio', model: 'qwen2.5-7b', localPrompt: 'galtransl' }).template, 'galtransl', 'a format chosen by hand');
  assert.equal(choice({ provider: 'deepseek', model: 'deepseek-chat' }), null, 'not a local engine');
  /* the other engines get no prompt format, a broken value is dropped, and the saved object is not touched */
  assert.equal(Object.hasOwn(read({ provider: 'deepseek' }), 'localPrompt'), false);
  const saved = { provider: 'ollama', localPrompt: 'nonsense' }; assert.equal(Object.hasOwn(read(saved), 'localPrompt'), false); assert.equal(saved.localPrompt, 'nonsense');
});

test('the settings file before the update: read as the same translation, and left as it was until the user saves', () => {
  const { Settings } = require('../services/settings.cjs');
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'megulit-lm-migrate-'));
  try {
    const s = new Settings(root), file = s.file('preferences.json');
    const old = JSON.stringify({ provider: 'ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'sakura-14b-qwen2.5-v1.0:iq4xs', contextEnabled: true });
    fs.writeFileSync(file, old);
    const read = s.read('translation');
    assert.deepEqual([read.provider, read.model, read.localPrompt], ['ollama', 'sakura-14b-qwen2.5-v1.0:iq4xs', 'chat']);
    assert.equal(fs.readFileSync(file, 'utf8'), old, 'reading never rewrites the file');
    s.save({ scope: 'translation', values: { localPrompt: 'auto' } });
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).localPrompt, 'auto');
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).model, 'sakura-14b-qwen2.5-v1.0:iq4xs', 'the rest kept');
    /* a fresh install: the format follows the model */
    const fresh = new Settings(fs.mkdtempSync(path.join(root, 'fresh-')));
    assert.equal(fresh.read('translation').localPrompt, 'auto');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

/* what a model server is sent, through the real translation service and a fake server */
function fakeServer() {
  const bodies = [];
  const service = createTranslationService(async (url, request) => { bodies.push(JSON.parse(request.body)); return { ok: true, json: async () => ({ choices: [{ message: { content: '译文' } }] }) }; }, '');
  return { service, bodies };
}
const NOTES = { schema: 1, characters: [{ id: 'a', name: 'リシア', gender: 'f', zh: '莉西亚', lines: 9 }], terms: [] };

test('each runtime and model gets its own prompt format', async () => {
  const memory = require('../core/game-memory.cjs'), profile = memory.view(memory.clean(NOTES, 'g'));
  const ask = async (options, line = 'リシアが来た') => { const f = fakeServer(); await f.service.translate(line, { contextEnabled: true, gameMemory: profile, ...options }); return f.bodies[0]; };
  const sys = body => body.messages[0].content;
  /* Ollama with a Sakura model chosen in the picker: Sakura's own prompt and glossary */
  let b = await ask({ provider: 'ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'sakura-14b-qwen2.5-v1.0:iq4xs', localPrompt: 'auto' });
  assert.equal(sys(b), engines.SAKURA_SYSTEM); assert.match(b.messages[1].content, /^根据以下术语表（可以为空）：\nリシア->莉西亚 #女角色名\n/);
  assert.equal(b.model, 'sakura-14b-qwen2.5-v1.0:iq4xs');
  /* LM Studio with a GalTransl model */
  b = await ask({ provider: 'lmstudio', baseUrl: 'http://127.0.0.1:1234/v1', model: 'sakura-galtransl-14b-v3.8', localPrompt: 'auto' });
  assert.equal(sys(b), engines.GALTRANSL_SYSTEM);
  /* a server of the user's own running Sakura v0.9: the plain request, never the glossary it was not trained on */
  b = await ask({ provider: 'localapi', baseUrl: 'http://127.0.0.1:5000/v1', model: 'sakura-32b-qwen2beta-v0.9-q4km', localPrompt: 'auto' });
  assert.deepEqual(b.messages, [{ role: 'system', content: engines.SAKURA_SYSTEM }, { role: 'user', content: engines.SAKURA_PROMPT.user + 'リシアが来た' }]);
  /* a general model in Ollama: the chat prompt with the game profile, as before */
  b = await ask({ provider: 'ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b', localPrompt: 'auto' });
  assert.notEqual(sys(b), engines.SAKURA_SYSTEM); assert.match(b.messages[1].content, /"profile"/);
  /* the settings of a user from before the update (read through cleanPreferences): a Sakura model in Ollama keeps the chat prompt */
  b = await ask(cleanPreferences({ provider: 'ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'sakura-14b-qwen2.5-v1.0:iq4xs' }));
  assert.notEqual(sys(b), engines.SAKURA_SYSTEM, 'unchanged by the update');
  /* MeguLit's own server: the format of the file it runs, whatever localPrompt says */
  b = await ask({ provider: 'sakura', baseUrl: 'http://127.0.0.1:8080/v1', localModel: 'Sakura-Galtransl-14B-v3.8-Q5_K_S.gguf', localPrompt: 'chat' });
  assert.equal(sys(b), engines.GALTRANSL_SYSTEM);
});

test('the runtimes, through the service and fake Ollama / LM Studio servers: their models, which are for Japanese to Chinese, whether installed', async t => {
  const { startService } = require('./library-views-perf.cjs');
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'megulit-lm-runtimes-')); require('../services/store.cjs').openStore(root).close();
  const ollama = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(req.url === '/api/tags' ? { models: [{ name: 'hf.co/SakuraLLM/Sakura-GalTransl-7B-v3.7:IQ4_XS', size: 4252017623 }, { name: 'qwen2.5:7b', size: 4683087332 }] } : req.url === '/api/ps' ? { models: [{ name: 'qwen2.5:7b' }] } : {})); });
  const lmstudio = http.createServer((req, res) => { if (req.url !== '/api/v0/models') { res.writeHead(404); return res.end(); } res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ data: [{ id: 'sakura-14b-qwen2.5-v1.0', type: 'llm', state: 'loaded' }, { id: 'text-embedding-nomic', type: 'embeddings' }, { id: 'gemma-3-12b', type: 'llm', state: 'not-loaded' }] })); });
  await Promise.all([ollama, lmstudio].map(s => new Promise(r => s.listen(0, '127.0.0.1', r))));
  const service = startService(root);
  t.after(async () => { ollama.close(); lmstudio.close(); await service.stop(); await new Promise(r => setTimeout(r, 300)); fs.rmSync(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 }); });
  const o = await service.call({ action: 'local_models', provider: 'ollama', baseUrl: `http://127.0.0.1:${ollama.address().port}/v1` });
  assert.deepEqual([o.reachable, o.models, o.loaded], [true, ['hf.co/SakuraLLM/Sakura-GalTransl-7B-v3.7:IQ4_XS', 'qwen2.5:7b'], 'qwen2.5:7b']);
  assert.deepEqual(o.templates, { 'hf.co/SakuraLLM/Sakura-GalTransl-7B-v3.7:IQ4_XS': 'galtransl' }, 'only the model made for Japanese to Chinese, with its format');
  assert.deepEqual(o.sizes, { 'hf.co/SakuraLLM/Sakura-GalTransl-7B-v3.7:IQ4_XS': 4055, 'qwen2.5:7b': 4466 });
  assert.ok(['boolean', 'object'].includes(typeof o.installed), 'installed is said (or null where it cannot be known)');
  for (const fit of Object.values(o.fits)) assert.ok([null, 'ok', 'tight', 'no'].includes(fit));
  const l = await service.call({ action: 'local_models', provider: 'lmstudio', baseUrl: `http://127.0.0.1:${lmstudio.address().port}/v1` });
  assert.deepEqual([l.models, l.loaded, l.templates], [['sakura-14b-qwen2.5-v1.0', 'gemma-3-12b'], 'sakura-14b-qwen2.5-v1.0', { 'sakura-14b-qwen2.5-v1.0': 'sakura-v1' }]);
  const off = await service.call({ action: 'local_models', provider: 'localapi', baseUrl: 'http://127.0.0.1:9/v1' });
  assert.deepEqual([off.managed, off.reachable, off.models], [false, false, []], 'a custom address that does not answer: never started by MeguLit');
});

test('installed: where the Ollama and LM Studio installers put them', () => {
  const { installedApp } = require('../core/local-models.cjs');
  const env = { LOCALAPPDATA: 'C:\\U\\AppData\\Local', ProgramFiles: 'C:\\Program Files', USERPROFILE: 'C:\\U' };
  const has = (...want) => p => want.some(w => p.endsWith(w));
  assert.equal(installedApp('ollama', { env, platform: 'win32', exists: has('Ollama\\ollama.exe') }), true);
  assert.equal(installedApp('ollama', { env, platform: 'win32', exists: () => false }), false);
  assert.equal(installedApp('lmstudio', { env, platform: 'win32', exists: has('LM Studio\\LM Studio.exe') }), true);
  assert.equal(installedApp('lmstudio', { env, platform: 'win32', exists: has('.lmstudio\\bin\\lms.exe') }), true);
  assert.equal(installedApp('localapi', { env, platform: 'win32', exists: () => true }), null, 'a custom server: nothing to look for');
});

/* the profiles of recommend(): one card (total, free), memory (total, free) */
const pc = ({ vram = 0, free = null, ram = 32 * GB, freeRam = 18 * GB, name = 'NVIDIA GeForce RTX 4070' } = {}) => ({ gpus: vram ? [{ name, vendor: 'nvidia', vramMB: vram, freeVramMB: free, integrated: false }] : [{ name: 'Intel(R) UHD Graphics', vendor: 'intel', vramMB: 128, freeVramMB: 128, integrated: true }], ramMB: ram, freeRamMB: freeRam, commitFreeMB: null, freeDiskMB: 200 * GB });

test('what the graphics card is told: the version and quantization that fit, 能跑 / 勉强 / 不够 for each, a cloud API when nothing fits', () => {
  const r = advisor.recommend(pc({ vram: 12 * GB, free: 11 * GB }));
  assert.equal(r.best, 'sakuragal14b');
  assert.equal(r.headline.zh, '你的显卡 NVIDIA GeForce RTX 4070 有 12 GB 显存，推荐 Sakura-GalTransl 14B v3.8 IQ4_XS');
  assert.equal(r.headline.en, 'Your NVIDIA GeForce RTX 4070 has 12 GB of video memory: Sakura-GalTransl 14B v3.8 IQ4_XS is recommended');
  assert.equal(r.headline.ja, 'お使いの NVIDIA GeForce RTX 4070 のビデオメモリは 12 GB。おすすめは Sakura-GalTransl 14B v3.8 IQ4_XS');
  const tier = id => r.choices.find(c => c.id === id).tier;
  assert.deepEqual([tier('sakuragal14b'), tier('sakuragal7b'), tier('sakuragal14b-q5ks'), tier('sakura32b-v09-q4km')], ['ok', 'ok', 'tight', 'no']);
  const best = r.choices[0];
  assert.deepEqual([best.model, best.quant, best.params, best.vramGB, best.template, best.license, best.use], ['Sakura-GalTransl 14B v3.8', 'IQ4_XS', '14B', 10, 'galtransl', 'CC BY-NC-SA 4.0', ['galgame']]);
  /* a bigger card: a better quantization of the same model */
  assert.equal(advisor.recommend(pc({ vram: 16 * GB, free: 15.5 * GB })).best, 'sakuragal14b-q5ks');
  assert.equal(advisor.recommend(pc({ vram: 8 * GB, free: 7.8 * GB })).best, 'sakuragal7b');
  /* a 4 GB card: it runs, slowly, and the cloud is named */
  const small = advisor.recommend(pc({ vram: 4 * GB, free: 3.9 * GB }));
  assert.equal(small.choices[0].tier, 'tight');
  assert.match(small.headline.zh, /有 4\.0 GB 显存，放不下整个模型，GalTransl v4 4B Q5_K_S 能跑但每句较慢；想要即时翻译建议用云翻译/);
  /* no card and little memory: said plainly, with the cloud */
  const none = advisor.recommend(pc({ ram: 8 * GB, freeRam: 5 * GB }));
  assert.equal(none.best, null); assert.equal(none.cloud, true);
  assert.equal(none.headline.zh, '没有找到独立显卡，显存不够跑本地模型，建议用云翻译（上面的 API）');
  assert.ok(none.choices.every(c => c.tier === 'no'));
  /* a model a runtime lists with only its size */
  const room = advisor.available(pc({ vram: 8 * GB, free: 7.8 * GB }));
  assert.deepEqual([advisor.fitBySize(4055, room), advisor.fitBySize(7803, room), advisor.fitBySize(16916, room), advisor.fitBySize(0, room)], ['ok', 'tight', 'no', null]);
});
