// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 多语言学习 E (web/study-language-source.js) in the real launch dialog in headless Edge: a chosen language the folder has no script
   for is said at once and nothing is searched until the player asks; candidates say site, patch or package and size; the download
   and the clean-up are two separate confirmations; each of the five steps is shown; no result, unverified listings and unreachable
   sites read differently; the trial asks the player's own service with the built-in samples. The service's answers are fixtures
   (no site, no download, no model). What the service itself does is tested in validation/study-language-source.test.cjs. */
process.env.MEGULIT_RELAY_BASE ??= 'off';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { pathToFileURL } = require('node:url');
const hasEdge = [process.env.MEGULIT_EDGE, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p => p && fs.existsSync(p));
const MB = 1048576;

test('the copy: the same words in Chinese, English and Japanese', async () => {
  const tmp = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'megulit-ss-copy-'));
  try {
    for (const name of ['study-language-source.js', 'local-model-picker.js']) fs.copyFileSync(path.join(__dirname, '..', 'web', name), path.join(tmp, name.replace(/\.js$/, '.mjs')));
    const m = await import(pathToFileURL(path.join(tmp, 'study-language-source.mjs')).href);
    const keys = o => Object.entries(o).flatMap(([k, v]) => v && typeof v === 'object' ? keys(v).map(x => k + '.' + x) : [k]).sort();
    assert.deepEqual(keys(m.COPY.en), keys(m.COPY.zh));
    assert.deepEqual(keys(m.COPY.ja), keys(m.COPY.zh));
    /* no 实验中 / 先别开 kind of words */
    assert.doesNotMatch(JSON.stringify(m.COPY), /实验|先别|experimental|試験的/i);
    assert.equal(m.bytes(186 * MB, 'zh'), '186 MB');
    assert.equal(m.bytes(0, 'zh'), '');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('model_remove deletes a downloaded model, never the one the local server has loaded', async () => {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'megulit-model-remove-'));
  try {
    const { Runtime } = require('../services/runtime.cjs'), { dispatch } = require('../services/bridge.cjs');
    const runtime = new Runtime(root), removed = [];
    runtime.modelStore = { remove: id => { removed.push(id); return { models: [] }; } };
    runtime.localEngine = { server: { exited: false, modelId: 'qwen3_8b' } };
    await assert.rejects(dispatch({ action: 'model_remove', id: 'qwen3_8b' }, runtime), /MODEL_IN_USE/);
    assert.deepEqual(removed, []);
    assert.deepEqual(await dispatch({ action: 'model_remove', id: 'sakura7b-q6k' }, runtime), { models: [] });
    runtime.localEngine.server.exited = true;
    await dispatch({ action: 'model_remove', id: 'qwen3_8b' }, runtime);
    assert.deepEqual(removed, ['sakura7b-q6k', 'qwen3_8b']);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('study source decisions stay tied to the current language, search and translation settings', { skip: !hasEdge, timeout: 120000 }, async t => {
  const d = await require('../tools/readme-shots/lib.cjs').openDemo({ keepDialogs:true });
  async function exercise(scenario) {
    const m = await import('./study-language-source.js');
    const host = document.createElement('div'), id = 'check-' + scenario, languages = [], actions = [];
    document.body.append(host);
    const wait = async fn => {
      const end = Date.now() + 5000;
      while (!fn() && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 20));
      return !!fn();
    };
    const click = act => host.querySelector('[data-ss="' + act + '"]')?.click();
    const view = () => host.querySelector('[data-study-source]')?.dataset.view;
    let release, searches = 0, drop;
    const api = async (action, req) => {
      if (action === 'settings_get') return {values:{translation:{enabled:scenario==='enabled',provider:'google'}}};
      if (action === 'study_model') return {status:'ready',results:[]};
      if (action === 'model_status') return {runtime:{running:true,modelId:'qwen3_8b'},models:[{id:'qwen3_8b',installed:true}]};
      if (action === 'model_advice') return {choices:[{id:'qwen3_8b',name:'Qwen'}],best:'qwen3_8b'};
      actions.push(req.operation);
      if (req.operation === 'sites' && scenario === 'late') return new Promise(done => { release = done; });
      if (req.operation === 'search') {
        languages.push(req.language);
        if (scenario === 'two') return {status:'installed'};
        if (++searches > 1) return {status:'no-match'};
        return {status:'available',candidates:[{site:'test',title:'Patch',source:'patch',token:'offer'}]};
      }
      if (req.operation === 'download') return {status:'consent'};
      return {};
    };
    try {
      if (scenario === 'two') {
        host.innerHTML = '<aside class="detail-aside"></aside>';
        m.studyLanguageEvent('study-language-needed',{id,languages:['en','zh'],sourceLanguage:'ja'});
        drop = m.mountStudySourceCard({main:host,id,api});
        click('search'); await wait(()=>view()==='ready'); click('done');
        const pending = m.studyLanguageState(id).need?.languages;
        click('search'); if (view()) await wait(()=>view()==='ready');
        return {pending,languages};
      }
      drop = m.mountLanguageSource({host,id,api,missing:['en'],sourceLanguage:'ja'}).dispose;
      if (scenario === 'late') {
        click('search'); await wait(()=>release); click('notice'); click('search');
        await wait(()=>view()==='none'); release({sites:[]});
        await new Promise(resolve=>setTimeout(resolve,0)); return view();
      }
      if (scenario === 'consent' || scenario === 'decline') {
        click('search'); await wait(()=>view()==='results'); click('confirm'); await wait(()=>view()==='confirm');
        click('download'); await wait(()=>document.querySelector('[data-consent-accept]') || view()==='locked');
        if (scenario === 'decline') {
          document.querySelector('[data-consent-cancel]')?.click();
          await wait(()=>view()==='notice'); return {view:view(),actions};
        }
        document.querySelector('[data-consent-accept]')?.click();
        if (view()!=='locked') await wait(()=>view()==='none');
        return actions;
      }
      click('trial');
      if (scenario === 'disabled' || scenario === 'enabled') {
        click('run'); await wait(()=>view()==='trial-ready'); click('keep-trial');
        await wait(()=>view()!=='trial-ready'); return host.textContent;
      }
      click('model'); await wait(()=>host.querySelector('.lm-row'));
      return [!!host.querySelector('[data-act="use"]'),!!host.querySelector('[data-act="remove"]')];
    } finally { drop?.(); host.remove(); }
  }
  try {
    const run = name => d.evaluate('(' + exercise.toString() + ')(' + JSON.stringify(name) + ')');
    await t.test('the second missing language stays available',async()=>assert.deepEqual(await run('two'),{pending:['zh'],languages:['en','zh']}));
    await t.test('old site names cannot restore stale offers',async()=>assert.equal(await run('late'),'none'));
    await t.test('reauthorization searches again without downloading a stale offer',async()=>assert.deepEqual(await run('consent'),['search','sites','download','sites_consent','search']));
    await t.test('disabled translation cannot be reported as applied',async()=>assert.match(await run('disabled'),/开启整句翻译/));
    await t.test('an enabled provider can still be used',async()=>assert.match(await run('enabled'),/实时补上/));
    await t.test('declining consent returns without a new search',async()=>assert.deepEqual(await run('decline'),{view:'notice',actions:['search','sites','download']}));
    await t.test('a running model can be selected but not removed',async()=>assert.deepEqual(await run('running'),[true,false]));
  } finally { await d.close(); }
});

test('launch dialog: a missing study language, the list entries, two confirmations, five steps and the trial', { skip: !hasEdge && 'Edge unavailable', timeout: 300000 }, async () => {
  const { openDemo, sleep } = require('../tools/readme-shots/lib.cjs');
  const calls = [], st = { source: null, model: null };
  const inventory = { languages: [], scriptLanguages: ['ja'], current: 'ja', edition: 'siglus:' + 'a'.repeat(64) };
  const fixtures = {
    launch_options: async (req, real) => ({ ...(await real()), saved: { mode: 'learn', languages: ['en', 'ja'] }, ask: true, inventory }),
    language_source: async req => { calls.push(['language_source', req]); return st.source(req); },
    study_model: async req => { calls.push(['study_model', req]); return st.model(req); },
    remote_game_library: async (req, real) => req.operation === 'sites' ? { accepted: true, sites: [{ id: 'files-a', hosts: ['files-a.invalid'] }] } : real()
  };
  const d = await openDemo({ fixtures, keepDialogs: true });
  const until = async (js, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await d.evaluate(js).catch(() => false)) return; await sleep(150); } throw new Error('timed out waiting for ' + js); };
  const click = sel => d.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)throw Error('missing '+${JSON.stringify(sel)});e.click();return 1})()`);
  const region = () => d.evaluate(`(()=>{const r=document.querySelector('dialog[open] [data-study-source]');return r?{view:r.dataset.view,text:r.textContent,steps:[...r.querySelectorAll('.ss-steps li')].map(li=>[li.textContent,li.dataset.mark]),buttons:[...r.querySelectorAll('[data-ss]')].map(b=>b.textContent)}:null})()`);
  const ops = () => calls.filter(c => c[0] === 'language_source').map(c => c[1].operation);
  const open = async () => {
    /* The launch guard is released by the close event. Let the modal remove itself. */
    await d.evaluate(`document.querySelector('dialog[open] [data-launch-form] [data-cancel]')?.click();1`);
    await until(`!document.querySelector('dialog [data-launch-form]')`);
    await d.evaluate(`document.querySelector('[data-launch-menu]').click()`);
    await until(`!!document.querySelector('dialog[open] [data-study-source]')`);
  };
  const job = o => ({ id: 'x', language: 'en', mode: 'learn', token: '11111111-1111-4111-8111-111111111111', source: 'patch', received: 0, total: 186 * MB, canDelete: false, ...o });
  try {
    await d.go('game', '', 3500);

    /* said at once; nothing is searched until the player asks */
    st.source = () => { throw Error('no call expected'); };
    await open();
    let r = await region();
    assert.equal(r.view, 'notice');
    assert.match(r.text, /游戏文件夹里没有英语剧本/);
    assert.deepEqual(r.buttons, ['去清单入口找', '用我的翻译设置试译']);
    await sleep(800);
    assert.deepEqual(ops(), []);

    /* candidates: site, patch or package, size; the first confirmation says the space */
    let status = job({ status: 'downloading', step: 'download', received: 80 * MB });
    st.source = req => req.operation === 'search' ? { status: 'available', partial: true, candidates: [{ title: 'English Patch v1.2', language: 'en', site: 'files-a', size: 186 * MB, source: 'patch', token: 'c1', verified: false }] }
      : req.operation === 'download' ? job({ status: 'downloading', step: 'download' }) : req.operation === 'delete' ? { status: 'cleaned' } : status;
    await click('[data-ss=search]');
    await until(`document.querySelector('[data-study-source]').dataset.view==='results'`);
    r = await region();
    assert.match(r.text, /files-a\.invalid/); assert.match(r.text, /补丁/); assert.match(r.text, /186 MB/); assert.match(r.text, /有的入口没有连上/);
    await click('[data-ss=confirm]');
    r = await region();
    assert.equal(r.view, 'confirm');
    assert.match(r.text, /约 186 MB/); assert.match(r.text, /不改动原有文件和存档/);
    assert.deepEqual(ops(), ['search']);
    await click('[data-ss=download]');
    await until(`document.querySelector('[data-study-source]').dataset.view==='progress'`);
    const download = calls.find(c => c[1].operation === 'download')[1];
    assert.equal(download.confirmed, true); assert.equal(download.token, 'c1'); assert.equal(download.language, 'en');
    r = await region();
    assert.deepEqual(r.steps.map(s => s[0]), ['下载', '解压', '提取', '校验', '写入']);
    assert.deepEqual(r.steps.map(s => s[1]), ['now', '', '', '', '']);
    await until(`document.querySelector('[data-study-source] .ss-bar small').textContent==='80 MB / 186 MB'`);

    /* each step shows as it comes */
    status = job({ status: 'verifying', step: 'extract', received: 186 * MB });
    await until(`[...document.querySelectorAll('[data-study-source] .ss-steps li')].map(l=>l.dataset.mark).join()==='done,done,now,,'`);

    /* written and checked: the second confirmation says what it frees; nothing is deleted until it is clicked */
    status = job({ status: 'installed', step: 'write', received: 186 * MB, canDelete: true });
    await until(`document.querySelector('[data-study-source]').dataset.view==='cleanup'`);
    r = await region();
    assert.match(r.text, /腾出 186 MB/);
    assert.ok(!ops().includes('delete'));
    await click('[data-ss=clean]');
    await until(`document.querySelector('[data-study-source]').dataset.view==='cleaned'`);
    assert.equal(calls.find(c => c[1].operation === 'delete')[1].confirmed, true);

    /* a failure names the step it stopped at and where the files are */
    await open();
    st.source = req => req.operation === 'search' ? { status: 'available', candidates: [{ title: 'Pack', language: 'en', site: 'files-a', size: 3 * 1024 * MB, source: 'edition', token: 'c2' }] }
      : req.operation === 'download' ? job({ status: 'downloading', step: 'download' }) : job({ status: 'failed', step: 'verify', reason: 'coverage', received: 3 * 1024 * MB });
    await click('[data-ss=search]');
    await until(`document.querySelector('[data-study-source]').dataset.view==='results'`);
    assert.match((await region()).text, /整包/);
    assert.match((await region()).text, /没有找到补丁/);
    await click('[data-ss=confirm]'); await click('[data-ss=download]');
    await until(`document.querySelector('[data-study-source]').dataset.view==='failed'`);
    r = await region();
    assert.match(r.text, /在「校验」这一步停下了/); assert.match(r.text, /游戏文件夹没有改动/); assert.match(r.text, /data\\study-scripts\\downloads/);
    assert.deepEqual(r.steps.map(s => s[1]), ['done', 'done', 'done', 'failed', '']);

    /* nothing found, listings that do not match, and sites that cannot be reached read differently */
    const outcomes = {};
    for (const [key, answer] of Object.entries({ none: { status: 'no-match', reason: 'no-result' }, unsure: { status: 'no-match', reason: 'not-verified' }, offline: { status: 'failed', reason: 'catalog' }, locked: { status: 'unverified', reason: 'identity' } })) {
      await open();
      st.source = () => answer;
      await click('[data-ss=search]');
      await until(`document.querySelector('[data-study-source]').dataset.view===${JSON.stringify(key)}`);
      outcomes[key] = (await region()).text;
      assert.ok((await region()).buttons.includes('用我的翻译设置试译'), key);
    }
    assert.equal(new Set(Object.values(outcomes)).size, 4);
    assert.match(outcomes.none, /没找到英语版/); assert.match(outcomes.unsure, /对不上你的版本/); assert.match(outcomes.offline, /没有连上/); assert.match(outcomes.locked, /公开编号/);

    /* the trial: the built-in samples through the player's own service */
    await open();
    st.model = () => ({ status: 'ready', results: [{ sourceLanguage: 'ja', targetLanguage: 'en', sample: '図書館はどこですか？', translation: 'Where is the library?' }] });
    await click('[data-ss=trial]');
    assert.equal((await region()).view, 'trial');
    assert.ok(!calls.some(c => c[0] === 'study_model'));
    await click('[data-ss=run]');
    await until(`document.querySelector('[data-study-source]').dataset.view==='trial-ready'`);
    const trial = calls.find(c => c[0] === 'study_model')[1];
    assert.deepEqual([trial.operation, trial.sourceLanguage, trial.targets, trial.confirmed], ['try-provider', 'ja', ['en'], true]);
    assert.match((await region()).text, /Where is the library\?/);
    st.model = () => { throw Error('MODEL_PROVIDER'); };
    await click('[data-ss=model]');
    await until(`!!document.querySelector('[data-study-source] .lm-panel')`);
    assert.equal(await d.evaluate(`document.querySelector('dialog[open] [data-study-source]').closest('dialog').hasAttribute('data-source-wide')`), true);

    /* the contract of #2390, state by state */
    const view = () => d.evaluate(`document.querySelector('[data-study-source]').dataset.view`);
    const offer = { status: 'available', candidates: [{ title: 'English Patch', language: 'en', site: 'files-a', size: 186 * MB, source: 'patch', token: 'c3' }] };
    const toConfirm = async () => { await click('[data-ss=search]'); await until(`document.querySelector('[data-study-source]').dataset.view==='results'`); await click('[data-ss=confirm]'); };

    /* checking arrives as an event while the search runs; a slower earlier reply never paints over a newer search */
    await open();
    let release = null, searches = 0;
    st.source = req => req.operation !== 'search' ? null : ++searches === 1 ? new Promise(done => { release = done; }) : { status: 'no-match', reason: 'no-result' };
    await click('[data-ss=search]');
    await until(`document.querySelector('[data-study-source]').dataset.view==='searching'`);
    assert.match((await region()).text, /先核对本机已有的剧本/);
    const gameId = calls.filter(c => c[1].operation === 'search').at(-1)[1].id;
    await d.evaluate(`import('./study-language-source.js').then(m=>{m.studyLanguageEvent('language-source',${JSON.stringify({ id: gameId, language: 'en', mode: 'learn', status: 'checking' })});return 1})`);
    await until(`/只发送作品的公开信息/.test(document.querySelector('[data-study-source]').textContent)`);
    await click('[data-ss=notice]'); await click('[data-ss=search]');
    await until(`document.querySelector('[data-study-source]').dataset.view==='none'`);
    release(offer);
    await sleep(600);
    assert.equal(await view(), 'none');

    /* the service still wants the yes: the same confirmation comes back, nothing starts */
    await open();
    st.source = req => req.operation === 'search' ? offer : req.operation === 'download' ? { status: 'available', reason: 'confirmation' } : null;
    await toConfirm(); await click('[data-ss=download]');
    await until(`document.querySelector('[data-study-source]').dataset.view==='confirm'&&!document.querySelector('[data-ss=download]').disabled`);

    /* installed without canDelete: no second question, nothing to delete */
    await open();
    st.source = req => req.operation === 'search' ? offer : job({ status: 'installed', step: 'write', received: 186 * MB, canDelete: false });
    await toConfirm(); await click('[data-ss=download]');
    await until(`document.querySelector('[data-study-source]').dataset.view==='ready'`);
    assert.ok(!(await region()).buttons.some(b => /删除/.test(b)));

    /* kept because something changed is not a cancellation */
    await open();
    st.source = req => req.operation === 'search' ? offer : req.operation === 'download' ? job({ status: 'downloading' }) : job({ status: 'kept', reason: 'changed', received: 186 * MB });
    await toConfirm(); await click('[data-ss=download]');
    await until(`document.querySelector('[data-study-source]').dataset.view==='kept'`);
    assert.match((await region()).text, /有变化/); assert.doesNotMatch((await region()).text, /取消/);

    /* after a restart the job is gone and status answers from the game folder (no token): follow that answer */
    await open();
    st.source = req => req.operation === 'search' ? offer : req.operation === 'download' ? job({ status: 'downloading' }) : { status: 'installed', source: 'patch' };
    await toConfirm(); await click('[data-ss=download]');
    await until(`document.querySelector('[data-study-source]').dataset.view==='ready'`);

    /* a busy download for this work is said as such, without a failed step */
    await open();
    st.source = req => req.operation === 'search' ? offer : { status: 'failed', reason: 'busy' };
    await toConfirm(); await click('[data-ss=download]');
    await until(`document.querySelector('[data-study-source]').dataset.view==='busy'`);
    assert.deepEqual((await region()).steps, []);

    /* no known source language yet: no guess at Japanese, the trial waits */
    Object.assign(inventory, { current: null, scriptLanguages: [] });
    await open();
    r = await region();
    assert.deepEqual(r.buttons, ['去清单入口找 · 英语','去清单入口找 · 日语']);
    assert.match(r.text, /还没认出游戏原文是哪种语言/);
    const requested = [];
    st.source = req => { requested.push([req.operation,req.language]); return {status:'local'}; };
    await click('[data-ss=other]');
    await until(`document.querySelector('[data-study-source]').dataset.view==='ready'`);
    await click('[data-ss=done]');
    assert.deepEqual((await region()).buttons,['去清单入口找']);
    assert.deepEqual(requested,[['search','ja']]);
    await click('[data-ss=search]');
    await until(`document.querySelector('[data-study-source]').dataset.view==='ready'`);
    assert.deepEqual(requested,[['search','ja'],['search','en']]);
  } finally { await d.close(); }
});
