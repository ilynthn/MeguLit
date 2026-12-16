// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-12 设置 → 翻译 → 本地模型 in two steps (owner: 「好多版本吧sakura 而且ollama不是运行环境吗」). First where the model runs:
   MeguLit's own llama.cpp, Ollama, LM Studio or any OpenAI-compatible address (the runtime cards of web/translation-engines.js).
   Then the model: for the built-in runtime the recommended files with what each needs (core/local-model-catalog.json through
   model_advice, which reads this computer's graphics card: 能跑 / 勉强 / 不够), for the others what that runtime has, the ones made
   for Japanese to Chinese first, with the prompt format each takes (services/runtime.cjs local_models).
   A choice only sets the form's own fields (provider, model, localPrompt) and saves them, so autosave, the drafts of each engine and
   the 试译 box below work as they did. Nothing here decides what a model name means: the service says it. */

const T = (zh, en, ja) => ({ zh, en, ja });
export const RUNTIMES = ['builtin', 'ollama', 'lmstudio', 'custom'];
/* the engine each runtime is: the built-in one is the Sakura engine, or the plain llama.cpp one for a general model */
export const RUNTIME_PROVIDER = { builtin: 'sakura', ollama: 'ollama', lmstudio: 'lmstudio', custom: 'localapi' };
export const runtimeOf = (provider, providers = {}) => providers[provider]?.runtime || null;
/* the engine a runtime card selects: the built-in runtime keeps the built-in engine already in use */
export function providerForRuntime(runtime, current, providers = {}) {
  if (runtimeOf(current, providers) === runtime) return current;
  return RUNTIME_PROVIDER[runtime] || current;
}

export const NAMES = {
  builtin: T('内置 llama.cpp', 'Built-in llama.cpp', '内蔵 llama.cpp'),
  ollama: T('Ollama', 'Ollama', 'Ollama'),
  lmstudio: T('LM Studio', 'LM Studio', 'LM Studio'),
  custom: T('自定义地址', 'Custom address', 'カスタムアドレス')
};
export const NOTES = {
  builtin: T('MeguLit 自带，按显卡推荐模型', 'Comes with MeguLit; models picked for your card', 'MeguLit に同梱・GPU に合うモデルを推薦'),
  ollama: T('用你装好的 Ollama 跑模型', 'Runs models in your Ollama', 'インストール済みの Ollama で実行'),
  lmstudio: T('用你装好的 LM Studio 跑模型', 'Runs models in your LM Studio', 'インストール済みの LM Studio で実行'),
  custom: T('任意 OpenAI 兼容服务', 'Any OpenAI-compatible server', '任意の OpenAI 互換サーバー')
};
/* the tag on a runtime card: what this computer has */
export const RUNTIME_STATE = {
  bundled: T('自带', 'Built in', '同梱'),
  running: T('运行中', 'Running', '実行中'),
  stopped: T('已安装 · 未运行', 'Installed · not running', 'インストール済み・停止中'),
  missing: T('未安装', 'Not installed', '未インストール'),
  offline: T('未连接', 'Not connected', '未接続')
};
export function runtimeState(runtime, found) {
  if (runtime === 'builtin') return 'bundled';
  if (!found) return '';
  if (found.reachable) return 'running';
  if (runtime === 'custom') return 'offline';
  return found.installed === true ? 'stopped' : found.installed === false ? 'missing' : 'offline';
}

const TEMPLATE_NAMES = { 'sakura-v1': 'Sakura v1.0', 'sakura-v0.9': 'Sakura v0.9', galtransl: 'GalTransl' };
const W = {
  zh: {
    title: '选模型', on: n => `运行在 ${n}`, detect: '重新检测', detecting: '正在检测…', start: '启动', stop: '停止', starting: '正在加载模型…',
    running: '运行中', port: p => `端口 ${p}`, loaded: n => `已加载 ${n}`, idle: '未启动 · 翻译时自动启动', models: n => `${n} 个模型`,
    ok: '能跑', tight: '勉强', no: '不够', vram: gb => `显存 ${gb} GB`, gb: gb => `${gb} GB`,
    use: { galgame: 'Galgame', novel: '轻小说', general: '通用' }, prompt: n => `提示词 ${n}`, chat: '通用对话',
    recommended: '推荐', downloaded: '已下载', current: '当前', loadedTag: '已加载',
    pick: '使用', get: '下载并使用', cancel: '取消', retry: '重试', downloading: p => `下载中 ${p}%`, waiting: '准备下载…',
    more: n => `其他版本和量化（${n}）`, less: '收起', source: '下载源', mirror: '国内镜像',
    runtimeMissing: mb => `还没装 llama.cpp 运行库（约 ${mb} MB），下载模型时会一起装好。`, runtimeDownloading: p => `正在下载 llama.cpp 运行库 ${p}%`,
    placement: (p, k, fell) => `运行方式：${p.ngl >= 99 ? '全部放在显卡上' : p.ngl > 0 ? `显卡放 ${p.ngl}${p.layers ? '/' + p.layers : ''} 层，其余放内存` : '只用 CPU'}，窗口 ${k}${fell ? '（显存或内存不够，按较小的设置启动）' : ''}`,
    own: '用你自己运行的服务',
    external: '这台电脑上 MeguLit 不自带 llama.cpp 服务：请自己运行 llama.cpp 或 Sakura 服务，在下面的连接设置里填它的地址和模型名。',
    detectFailed: '读不到这台电脑的显卡，下面的显存要求供参考。',
    suitable: '适合日译中', others: '其他模型', manual: '手动填写模型名', manualHint: '服务里的模型名，例如 sakura-14b',
    none: '这个服务里还没有模型。', noSuitable: '还没有日译中专用的模型。按你的显卡推荐：', copy: '复制', copied: '已复制',
    pull: (repo, quant) => `ollama pull hf.co/${repo}:${quant}`, lmSearch: quant => ['在 LM Studio 搜索', `，下载 ${quant} 版本`],
    guide: {
      ollamaMissing: ['还没装 Ollama', ['到 ollama.com 下载并安装 Ollama', '安装后在终端运行下面这行，下载推荐的模型', '回到这里点「重新检测」'], '打开 ollama.com'],
      ollamaStopped: ['Ollama 已安装，但没有在运行', ['从开始菜单打开 Ollama，任务栏托盘出现图标即可', '再点「重新检测」']],
      lmstudioMissing: ['还没装 LM Studio', ['到 lmstudio.ai 下载并安装 LM Studio', '在 LM Studio 的搜索里找 SakuraLLM，下载推荐的模型', '在 Developer 页打开 Start server（端口 1234），加载模型后点「重新检测」'], '打开 lmstudio.ai'],
      lmstudioStopped: ['LM Studio 没有开启服务', ['打开 LM Studio 的 Developer 页，打开 Start server（端口 1234）', '加载一个模型，再点「重新检测」']],
      custom: o => `连不上 ${o}：先启动你的服务，或在下面改地址。`
    },
    legacy: '这个模型是 Sakura / GalTransl，但提示词格式还是升级前的「通用对话」。', toAuto: '改为按模型自动',
    saved: '已选择模型', failed: '操作失败，请重试',
    remove: '删除', removeConfirm: gb => gb ? `确认删除，腾出 ${gb}` : '确认删除', removed: '已删除模型文件', inUse: '这个模型正在运行，先停止再删除'
  },
  en: {
    title: 'Choose a model', on: n => `Runs in ${n}`, detect: 'Check again', detecting: 'Checking…', start: 'Start', stop: 'Stop', starting: 'Loading the model…',
    running: 'Running', port: p => `port ${p}`, loaded: n => `${n} loaded`, idle: 'Not started · starts when translating', models: n => `${n} models`,
    ok: 'Fits', tight: 'Tight', no: 'Too big', vram: gb => `${gb} GB VRAM`, gb: gb => `${gb} GB`,
    use: { galgame: 'Visual novels', novel: 'Light novels', general: 'General' }, prompt: n => `${n} prompt`, chat: 'general chat',
    recommended: 'Recommended', downloaded: 'Downloaded', current: 'In use', loadedTag: 'Loaded',
    pick: 'Use', get: 'Download and use', cancel: 'Cancel', retry: 'Retry', downloading: p => `Downloading ${p}%`, waiting: 'Starting download…',
    more: n => `Other versions and quantizations (${n})`, less: 'Fewer', source: 'Download from', mirror: 'China mirror',
    runtimeMissing: mb => `The llama.cpp runtime (about ${mb} MB) is not installed yet; it comes with the first model you download.`, runtimeDownloading: p => `Downloading the llama.cpp runtime ${p}%`,
    placement: (p, k, fell) => `Running ${p.ngl >= 99 ? 'entirely on the graphics card' : p.ngl > 0 ? `${p.ngl}${p.layers ? ' of ' + p.layers : ''} layers on the graphics card, the rest in memory` : 'CPU only'}, ${k} window${fell ? ' (not enough memory for the first choice; started with less)' : ''}`,
    own: 'Your own server',
    external: 'MeguLit does not bring its own llama.cpp server on this computer: run a llama.cpp or Sakura server yourself and enter its address and model name under Connection below.',
    detectFailed: 'Could not read this computer\'s graphics card; the video memory figures below are a guide.',
    suitable: 'Made for Japanese → Chinese', others: 'Other models', manual: 'Type a model name', manualHint: 'The name the server uses, such as sakura-14b',
    none: 'This server has no models yet.', noSuitable: 'No model made for Japanese → Chinese yet. For your card:', copy: 'Copy', copied: 'Copied',
    pull: (repo, quant) => `ollama pull hf.co/${repo}:${quant}`, lmSearch: quant => ['Search LM Studio for', `and download ${quant}`],
    guide: {
      ollamaMissing: ['Ollama is not installed', ['Download and install Ollama from ollama.com', 'Then run this line in a terminal to get the recommended model', 'Come back and click Check again'], 'Open ollama.com'],
      ollamaStopped: ['Ollama is installed but not running', ['Open Ollama from the Start menu; its icon appears in the tray', 'Then click Check again']],
      lmstudioMissing: ['LM Studio is not installed', ['Download and install LM Studio from lmstudio.ai', 'Search LM Studio for SakuraLLM and download the recommended model', 'Turn on Start server under Developer (port 1234), load the model and click Check again'], 'Open lmstudio.ai'],
      lmstudioStopped: ['LM Studio\'s server is off', ['Open Developer in LM Studio and turn on Start server (port 1234)', 'Load a model, then click Check again']],
      custom: o => `Cannot reach ${o}: start your server, or change the address below.`
    },
    legacy: 'This is a Sakura / GalTransl model, but it is still asked with the general chat prompt kept from before the update.', toAuto: 'Follow the model',
    saved: 'Model selected', failed: 'That did not work; try again',
    remove: 'Delete', removeConfirm: gb => gb ? `Delete and free ${gb}` : 'Confirm delete', removed: 'Model file deleted', inUse: 'This model is running. Stop it before deleting'
  },
  ja: {
    title: 'モデルを選ぶ', on: n => `${n} で実行`, detect: '再検出', detecting: '検出中…', start: '起動', stop: '停止', starting: 'モデルを読み込み中…',
    running: '実行中', port: p => `ポート ${p}`, loaded: n => `${n} を読み込み済み`, idle: '停止中・翻訳時に自動起動', models: n => `モデル ${n} 件`,
    ok: '快適', tight: 'ぎりぎり', no: '不足', vram: gb => `VRAM ${gb} GB`, gb: gb => `${gb} GB`,
    use: { galgame: 'ギャルゲー', novel: 'ライトノベル', general: '汎用' }, prompt: n => `プロンプト ${n}`, chat: '汎用チャット',
    recommended: 'おすすめ', downloaded: '取得済み', current: '使用中', loadedTag: '読み込み済み',
    pick: '使う', get: '取得して使う', cancel: 'キャンセル', retry: '再試行', downloading: p => `取得中 ${p}%`, waiting: '取得を準備中…',
    more: n => `ほかの版・量子化（${n}）`, less: '閉じる', source: '取得元', mirror: '中国ミラー',
    runtimeMissing: mb => `llama.cpp ランタイム（約 ${mb} MB）は未導入です。最初のモデルと一緒に導入します。`, runtimeDownloading: p => `llama.cpp ランタイムを取得中 ${p}%`,
    placement: (p, k, fell) => `実行方法：${p.ngl >= 99 ? 'すべてグラフィックカード' : p.ngl > 0 ? `グラフィックカードに ${p.ngl}${p.layers ? '/' + p.layers : ''} 層、残りはメモリ` : 'CPU のみ'}、コンテキスト長 ${k}${fell ? '（メモリが足りないため小さい設定で起動）' : ''}`,
    own: '自分で起動したサーバー',
    external: 'このパソコンでは MeguLit は llama.cpp サーバーを内蔵していません。llama.cpp か Sakura のサーバーを自分で起動し、下の接続設定にアドレスとモデル名を入力してください。',
    detectFailed: 'このパソコンのグラフィックカードを読み取れません。下の VRAM の目安を参考にしてください。',
    suitable: '日中翻訳向け', others: 'その他のモデル', manual: 'モデル名を入力', manualHint: 'サーバー側のモデル名（例：sakura-14b）',
    none: 'このサーバーにはまだモデルがありません。', noSuitable: '日中翻訳向けのモデルがまだありません。お使いの GPU には：', copy: 'コピー', copied: 'コピーしました',
    pull: (repo, quant) => `ollama pull hf.co/${repo}:${quant}`, lmSearch: quant => ['LM Studio で', `を検索し、${quant} を取得`],
    guide: {
      ollamaMissing: ['Ollama が未インストールです', ['ollama.com から Ollama をインストール', 'ターミナルで次の行を実行しておすすめのモデルを取得', 'ここに戻って「再検出」を押す'], 'ollama.com を開く'],
      ollamaStopped: ['Ollama はインストール済みですが起動していません', ['スタートメニューから Ollama を起動（タスクトレイにアイコンが出れば OK）', '「再検出」を押す']],
      lmstudioMissing: ['LM Studio が未インストールです', ['lmstudio.ai から LM Studio をインストール', 'LM Studio で SakuraLLM を検索し、おすすめのモデルを取得', 'Developer で Start server（ポート 1234）をオンにし、モデルを読み込んで「再検出」'], 'lmstudio.ai を開く'],
      lmstudioStopped: ['LM Studio のサーバーがオフです', ['LM Studio の Developer で Start server（ポート 1234）をオン', 'モデルを読み込んでから「再検出」']],
      custom: o => `${o} に接続できません。サーバーを起動するか、下でアドレスを変更してください。`
    },
    legacy: 'Sakura / GalTransl のモデルですが、プロンプトは更新前の「汎用チャット」のままです。', toAuto: 'モデルに合わせる',
    saved: 'モデルを選択しました', failed: '失敗しました。もう一度お試しください',
    remove: '削除', removeConfirm: gb => gb ? `削除して ${gb} 空ける` : '削除する', removed: 'モデルファイルを削除しました', inUse: 'このモデルは実行中です。停止してから削除してください'
  }
};
export const COPY = W;
const SITES = { ollama: 'https://ollama.com/download', lmstudio: 'https://lmstudio.ai/' };
const gbText = n => (Math.round(Number(n) * 10) / 10).toFixed(Number(n) >= 10 ? 0 : 1);
const percent = job => job?.total > 0 ? Math.min(99, Math.floor(job.received / job.total * 100)) : 0;
const portOf = origin => { try { const u = new URL(origin); return u.port || (u.protocol === 'https:' ? '443' : '80'); } catch { return ''; } };

/* the rows of the built-in runtime: the recommendation's order (the best first), each with what it needs and whether it fits */
export function builtinRows(advice, status) {
  const files = new Map((status?.models || []).map(m => [m.id, m]));
  if (advice?.direction && !advice.choices?.length) return [];
  if (advice?.choices?.length) return advice.choices.map(c => ({ ...c, installed: files.get(c.id)?.installed ?? c.installed, job: files.get(c.id)?.job || null, best: c.id === advice.best }));
  /* no reading of this computer: the catalog with its own figures, no verdict */
  return (status?.models || []).map(m => ({ id: m.id, name: m.label, model: m.label, quant: '', sizeGB: m.size, vramGB: m.vram, installed: m.installed, job: m.job, tier: null }));
}
/* the rows shown before the fold: the recommended one, the downloaded ones and the one in use, then the best fitting file of other
   models (one quantization each) up to four; the other versions and quantizations fold away */
export function splitRows(rows, current, limit = 4) {
  const keep = new Set(rows.filter(r => r.best || r.installed || r.id === current).map(r => r.id));
  const named = new Set(rows.filter(r => keep.has(r.id)).map(r => r.model || r.name));
  for (const r of rows) {
    if (keep.size >= limit) break;
    if (keep.has(r.id) || named.has(r.model || r.name) || r.tier === 'no') continue;
    keep.add(r.id); named.add(r.model || r.name);
  }
  return [rows.filter(r => keep.has(r.id)), rows.filter(r => !keep.has(r.id))];
}
/* the models a runtime has: the ones made for Japanese to Chinese apart, the loaded one first within each */
export function runtimeRows(found) {
  const templates = found?.templates || {}, fits = found?.fits || {}, sizes = found?.sizes || {};
  const rows = (found?.models || []).map(name => ({ name, template: templates[name] || null, tier: fits[name] || null, sizeMB: sizes[name] || null, loaded: name === found.loaded }));
  const order = list => list.sort((a, b) => b.loaded - a.loaded);
  return { suitable: order(rows.filter(r => r.template)), others: order(rows.filter(r => !r.template)) };
}

// A script may lack either track or both. The deployment and the recommendation
// always use the same verified source and the same missing targets, never a line.
export function studyModelPicker(api, { sourceLanguage, targets }) {
  const pair = { sourceLanguage, targets: [...targets] };
  return {
    advice: fresh => api('model_advice', { purpose: 'translate', fresh, ...pair }),
    deploy: (id, source) => api('study_model', { operation: 'deploy', id, source, ...pair, confirmed: true }),
    trial: () => api('study_model', { operation: 'try-provider', ...pair, confirmed: true }),
    status: token => api('study_model', { operation: 'status', token }),
    cancel: token => api('study_model', { operation: 'cancel', token })
  };
}
export function mountLocalPicker({ form, panel, locale = 'zh', esc, api, toast = () => {}, providers = {}, save, onChange = () => {}, onStatus = () => {}, study }) {
  const guided = study && studyModelPicker(api, study);
  let deployment = null;
  const w = W[locale] || W.zh, tx = v => (v && (v[locale] || v.zh)) || '';
  const provider = form.elements.namedItem('provider'), model = form.elements.namedItem('model'), base = form.elements.namedItem('baseUrl'), prompt = form.elements.namedItem('localPrompt');
  let status = null, advice = null, adviceAsked = false, adviceLoading = false, found = null, foundFor = '', checking = false, more = false, pendingUse = '', timer = 0, gone = false, ask = 0, armed = '', disarm = 0;
  const probes = {};
  const runtime = () => runtimeOf(provider.value, providers);
  const set = (el, value) => { if (!el || el.value === value) return; el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };

  panel.classList.add('lm-panel');
  panel.innerHTML = `<div class="lm-head"><div class="lm-title"><h3>${esc(w.title)}</h3><span class="lm-on"></span></div><div class="lm-state" role="status" aria-live="polite"><i></i><span></span></div><div class="lm-tools"></div></div><p class="settings-help local-hint lm-hint"></p><div class="lm-body"></div><div class="lm-foot"><label class="download-source">${esc(w.source)}<span><label><input type="radio" form="megulit-download-source" name="download-source" value="hf" checked> Hugging Face</label> <label><input type="radio" form="megulit-download-source" name="download-source" value="mirror"> ${esc(w.mirror)}</label></span></label><span class="lm-runtime"></span></div>`;
  for (const type of ['input', 'change']) panel.addEventListener(type, event => event.stopPropagation());
  const $ = s => panel.querySelector(s), source = () => panel.querySelector('[name=download-source]:checked')?.value || 'hf';

  /* ---------- reading ---------- */
  async function refreshStatus() {
    try { status = await api('model_status'); } catch { status = null; }
    if (deployment && !gone) {
      const active = deployment;
      try {
        const result = await guided.status(active.token);
        if (gone || deployment !== active) return;
        study.onProgress?.(result);
        if (['ready', 'failed', 'cancelled', 'unknown'].includes(result.status)) {
          deployment = null;
          if (result.status === 'ready') study.onApplied?.(result);
        }
      } catch { if (deployment === active) deployment = null; toast(w.failed); }
    }
    if (!gone) { onStatus(status); paint(); }
    if (!gone && pendingUse && status?.models?.some(m => m.id === pendingUse && m.installed)) { const id = pendingUse; pendingUse = ''; useBuiltin(id); }
  }
  async function loadAdvice(fresh = false) {
    adviceAsked = true; adviceLoading = true;
    try { advice = guided ? await guided.advice(fresh) : await api('model_advice', { purpose: 'translate', fresh }); } catch { advice = null; }
    adviceLoading = false;
    if (!gone) paint();
  }
  async function listRuntime() {
    const r = runtime(), mine = ++ask;
    if (!r || r === 'builtin') { found = null; foundFor = ''; return; }
    checking = true; paint();
    let out = null; try { out = await api('local_models', { provider: provider.value, baseUrl: base?.value || '' }); } catch { out = null; }
    if (mine !== ask || gone) return;
    checking = false; found = out; foundFor = provider.value; probes[r] = out; onChange(r, out); paint();
  }
  /* the runtime cards say what this computer has: each other runtime asked once at its saved address */
  async function probe(r) {
    const p = RUNTIME_PROVIDER[r];
    try { probes[r] = await api('local_models', { provider: p, baseUrl: providers[p]?.baseUrl || '' }); } catch { probes[r] = null; }
    if (!gone) onChange(r, probes[r]);
  }
  function tick() {
    clearTimeout(timer); if (gone || !panel.isConnected) return;
    const busy = deployment || status?.runtime?.job?.state === 'downloading' || status?.runtime?.starting || (status?.models || []).some(m => m.job?.state === 'downloading');
    timer = setTimeout(async () => { if (!panel.hidden && runtime() === 'builtin') await refreshStatus(); tick(); }, busy ? 1200 : 5000);
  }

  /* ---------- choosing ---------- */
  async function guidedUse(id) {
    if (deployment) return;
    try {
      const result = await guided.deploy(id, source());
      if (gone) return;
      study.onProgress?.(result);
      if (result.token) deployment = result;
    } catch { toast(w.failed); }
    await refreshStatus(); tick();
  }
  async function useBuiltin(id) {
    if (guided) return guidedUse(id);
    const row = builtinRows(advice, status).find(r => r.id === id);
    const next = row?.template === 'chat' ? 'llamacpp' : 'sakura';
    if (provider.value !== next) set(provider, next);
    set(model, id); if (prompt) set(prompt, 'auto');
    try {
      await save();
      /* a server already running another model would keep answering with it */
      const running = status?.runtime;
      if (running?.running && running.modelId && running.modelId !== id) await api('local_stop', {});
      toast(w.saved);
    } catch { toast(w.failed); }
    await refreshStatus();
  }
  async function getBuiltin(id) {
    if (guided) return guidedUse(id);
    try {
      if (!status?.runtime?.installed && status?.runtime?.job?.state !== 'downloading' && !status?.runtime?.external) await api('runtime_download', {});
      await api('model_download', { id, source: source() });
      pendingUse = id;
    } catch { toast(w.failed); }
    await refreshStatus(); tick();
  }
  async function useNamed(name) {
    set(model, name); if (prompt) set(prompt, 'auto');
    try { await save(); toast(w.saved); } catch { toast(w.failed); }
    paint();
  }

  /* ---------- drawing ---------- */
  const badge = (text, kind = '') => `<span class="lm-badge"${kind ? ` data-kind="${kind}"` : ''}>${esc(text)}</span>`;
  const fit = tier => tier ? `<span class="lm-fit" data-tier="${tier}">${esc(w[tier])}</span>` : '';
  const promptName = t => t ? (TEMPLATE_NAMES[t] || t) : w.chat;
  function builtinRow(r, current) {
    const running = status?.runtime?.running ? status.runtime.modelId : '';
    const job = r.job, downloading = job?.state === 'downloading' || (pendingUse === r.id && !r.installed);
    const facts = [[r.params, r.quant].filter(Boolean).join(' · '), r.sizeGB ? w.gb(gbText(r.sizeGB)) : ''].filter(Boolean).join(' · ');
    const sub = [facts, ...(r.use || []).map(u => w.use[u] || u), r.template ? w.prompt(promptName(r.template === 'chat' ? null : r.template)) : '']
      .filter(Boolean).map(s => `<span>${esc(s)}</span>`).join('') + (r.license ? `<button type="button" class="lm-link" data-act="open" data-url="https://huggingface.co/${esc(r.repo)}" title="huggingface.co/${esc(r.repo)}">${esc(r.license)}</button>` : '');
    const action = current ? `<span class="lm-now">${esc(w.current)}</span>`
      : downloading ? `<button type="button" class="lm-btn" data-act="cancel" data-id="${esc(r.id)}">${esc(w.cancel)}</button>`
      : r.installed ? `<button type="button" class="lm-btn" data-act="use" data-id="${esc(r.id)}">${esc(w.pick)}</button>`
        /* a downloaded file not in use can be deleted; the first click only arms it and says how much it frees */
        + (running !== r.id ? `<button type="button" class="lm-link lm-remove" data-act="remove" data-id="${esc(r.id)}"${armed === r.id ? ' data-armed' : ''}>${esc(armed === r.id ? w.removeConfirm(r.sizeGB ? w.gb(gbText(r.sizeGB)) : '') : w.remove)}</button>` : '')
      : `<button type="button" class="lm-btn${r.best ? ' lm-main' : ''}" data-act="get" data-id="${esc(r.id)}"${r.tier === 'no' ? ' data-quiet' : ''}>${esc(job?.state === 'error' ? w.retry : w.get)}</button>`;
    const p = percent(job);
    return `<div class="lm-row" data-id="${esc(r.id)}"${r.tier ? ` data-tier="${r.tier}"` : ''}${current ? ' aria-current="true"' : ''}>`
      + `<div class="lm-main"><b class="lm-name">${esc(r.model || r.name)}</b>${r.best ? badge(w.recommended, 'gold') : ''}${r.installed ? badge(w.downloaded) : ''}</div>`
      + `<div class="lm-sub">${sub}</div>`
      + `<div class="lm-need">${r.vramGB ? `<span class="lm-vram">${esc(w.vram(r.vramGB))}</span>` : ''}${fit(r.tier)}</div>`
      + `<div class="lm-act">${action}</div>`
      + (downloading ? `<div class="lm-progress" role="progressbar" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100"><span class="lm-bar"><i style="width:${p}%"></i></span><small>${esc(p ? w.downloading(p) : w.waiting)}</small></div>` : '')
      + (job?.state === 'error' && job.error ? `<p class="lm-error">${esc(job.error)}</p>` : '')
      + `</div>`;
  }
  function namedRow(r) {
    const current = model.value === r.name;
    const sub = [w.prompt(promptName(r.template)), r.sizeMB ? w.gb(gbText(r.sizeMB / 1024)) : ''].filter(Boolean).map(s => `<span>${esc(s)}</span>`).join('');
    return `<div class="lm-row" data-name="${esc(r.name)}"${r.tier ? ` data-tier="${r.tier}"` : ''}${current ? ' aria-current="true"' : ''}>`
      + `<div class="lm-main"><b class="lm-name" title="${esc(r.name)}">${esc(r.name)}</b>${r.loaded ? badge(w.loadedTag) : ''}</div>`
      + `<div class="lm-sub">${sub}</div><div class="lm-need">${fit(r.tier)}</div>`
      + `<div class="lm-act">${current ? `<span class="lm-now">${esc(w.current)}</span>` : `<button type="button" class="lm-btn" data-act="pick" data-name="${esc(r.name)}">${esc(w.pick)}</button>`}</div></div>`;
  }
  /* the model this computer is told to get for a runtime of the user's own: the recommended one, by its official file */
  function suggestion(r) {
    const best = advice?.choices?.find(c => c.id === advice.best) || advice?.choices?.find(c => c.template && c.template !== 'chat');
    if (!best?.repo) return '';
    if (r !== 'ollama') { const [before, after] = w.lmSearch(best.quant); return `<div class="lm-cmd"><span>${esc(before)}</span><code>${esc(best.repo)}</code><span>${esc(after)}</span></div>`; }
    const line = w.pull(best.repo, best.quant);
    return `<div class="lm-cmd"><code>${esc(line)}</code><button type="button" class="lm-btn" data-act="copy" data-text="${esc(line)}">${esc(w.copy)}</button></div>`;
  }
  function guide(r) {
    const g = r === 'custom' ? null : w.guide[r + (found?.installed === false ? 'Missing' : 'Stopped')];
    if (!g) { let o = base?.value || ''; try { o = new URL(o).origin; } catch { /* the typed address as it is */ } return `<p class="lm-guide-line">${esc(w.guide.custom(o))}</p>`; }
    const [title, steps, link] = g;
    return `<div class="lm-guide"><b>${esc(title)}</b><ol>${steps.map((s, i) => `<li>${esc(s)}${i === 1 && found?.installed === false ? suggestion(r) : ''}</li>`).join('')}</ol>${link ? `<button type="button" class="lm-btn" data-act="open" data-url="${SITES[r]}">${esc(link)}</button>` : ''}</div>`;
  }
  function manualRow() {
    return `<label class="lm-manual"><span>${esc(w.manual)}</span><input type="text" class="lm-manual-input" form="megulit-local-manual" spellcheck="false" placeholder="${esc(w.manualHint)}" value="${esc(model.value)}"></label>`;
  }
  function headState(r) {
    if (r === 'builtin') {
      const s = status?.runtime;
      if (s?.external) return ['off', w.own];
      if (s?.starting) return ['busy', w.starting];
      if (s?.running) return ['on', [w.running, w.port(portOf(base?.value || '') || '8080'), s.model ? w.loaded(s.model) : ''].filter(Boolean).join(' · ')];
      return ['off', w.idle];
    }
    if (checking && !found) return ['busy', w.detecting];
    if (!found) return ['off', ''];
    const state = runtimeState(r, found);
    if (state === 'running') return ['on', [w.running, w.port(portOf(found.origin)), found.loaded ? w.loaded(found.loaded) : w.models(found.models.length)].join(' · ')];
    return ['off', tx(RUNTIME_STATE[state])];
  }
  function paint() {
    if (gone) return;
    const r = runtime();
    panel.hidden = !r;
    if (!r) return;
    panel.dataset.runtime = r;
    $('.lm-on').textContent = w.on(tx(NAMES[r]));
    const [state, text] = headState(r);
    $('.lm-state').dataset.state = state; $('.lm-state span').textContent = text;
    const s = status?.runtime;
    $('.lm-tools').innerHTML = (r === 'builtin' && s && !s.external ? (s.running ? `<button type="button" class="lm-btn" data-act="stop">${esc(w.stop)}</button>` : `<button type="button" class="lm-btn" data-act="start"${!s.installed || !(status.models || []).some(m => m.installed) || s.starting ? ' disabled' : ''}>${esc(w.start)}</button>`) : '')
      + `<button type="button" class="lm-btn" data-act="detect"${checking ? ' disabled' : ''}>${esc(checking ? w.detecting : w.detect)}</button>`;
    $('.lm-foot').hidden = r !== 'builtin' || !!s?.external;
    const hint = $('.lm-hint'), body = $('.lm-body');
    /* macOS: no llama-server of MeguLit's own (core/local-llm.cjs external); the server is the user's, typed in below */
    if (r === 'builtin' && s?.external) { hint.textContent = w.external; hint.dataset.tone = ''; body.innerHTML = ''; return; }
    if (r === 'builtin') {
      if (!adviceAsked) loadAdvice(false);
      hint.textContent = advice ? tx(advice.headline) || tx(advice.reason) : adviceLoading ? w.detecting : adviceAsked ? w.detectFailed : '';
      hint.dataset.tone = advice && (advice.cloud || !advice.best) ? 'warn' : '';
      const rows = guided && !advice ? [] : builtinRows(advice, status);
      const running = s?.running ? s.modelId : '';
      // A running server does not mean this guided language pair was applied.
      const current = rows.some(x => x.id === model.value) ? model.value : guided ? '' : running;
      const [first, rest] = splitRows(rows, current);
      body.innerHTML = `<div class="lm-list">${first.map(x => builtinRow(x, x.id === current)).join('')}</div>`
        + (rest.length ? `<button type="button" class="lm-more" data-act="more" aria-expanded="${more}">${esc(more ? w.less : w.more(rest.length))}</button>${more ? `<div class="lm-list">${rest.map(x => builtinRow(x, x.id === current)).join('')}</div>` : ''}` : '');
      const job = s?.job;
      /* how the running server placed the model (core/local-llm.cjs placement), and when it had to start with less */
      const placed = s?.running && s.placement;
      $('.lm-runtime').textContent = s && !s.installed && !s.external ? (job?.state === 'downloading' ? w.runtimeDownloading(percent(job)) : w.runtimeMissing(Math.round((s.size || 0) / 1048576) || '…')) : placed ? w.placement(placed, Math.round(placed.ctx / 1024) + 'k', placed.fellBack) : '';
      return;
    }
    hint.dataset.tone = '';
    const mine = found && foundFor === provider.value ? found : null;
    if (!mine || !mine.reachable) {
      hint.textContent = '';
      body.innerHTML = checking && !mine ? '' : (mine ? guide(r) : '') + manualRow();
      if (mine && !mine.reachable && r !== 'custom' && !adviceAsked) loadAdvice(false);
      return;
    }
    const { suitable, others } = runtimeRows(mine);
    const legacy = prompt?.value === 'chat' && suitable.some(x => x.name === model.value);
    hint.innerHTML = legacy ? `${esc(w.legacy)} <button type="button" class="lm-link" data-act="auto">${esc(w.toAuto)}</button>` : '';
    if (!suitable.length && (r === 'ollama' || r === 'lmstudio') && !adviceAsked) loadAdvice(false);
    body.innerHTML = (mine.models.length ? '' : `<p class="lm-guide-line">${esc(w.none)}</p>`)
      + `<h4 class="lm-group">${esc(w.suitable)}</h4>` + (suitable.length ? `<div class="lm-list">${suitable.map(namedRow).join('')}</div>` : `<div class="lm-empty"><p>${esc(w.noSuitable)}</p>${r === 'custom' ? '' : suggestion(r)}</div>`)
      + (others.length ? `<h4 class="lm-group">${esc(w.others)}</h4><div class="lm-list">${others.map(namedRow).join('')}</div>` : '')
      + manualRow();
  }

  panel.addEventListener('click', async event => {
    const b = event.target.closest('[data-act]'); if (!b || gone) return;
    const act = b.dataset.act;
    if (act === 'detect') { checking = runtime() !== 'builtin'; paint(); if (runtime() === 'builtin') { await Promise.all([loadAdvice(true), refreshStatus()]); } else await listRuntime(); for (const x of ['ollama', 'lmstudio']) if (x !== runtime()) probe(x); return; }
    if (act === 'more') { more = !more; paint(); return; }
    if (act === 'use') return useBuiltin(b.dataset.id);
    if (act === 'get') return getBuiltin(b.dataset.id);
    if (act === 'cancel' && deployment?.id === b.dataset.id) { await guided.cancel(deployment.token); return refreshStatus(); }
    if (act === 'cancel') { if (pendingUse === b.dataset.id) pendingUse = ''; try { await api('model_cancel', { id: b.dataset.id }); } catch { /* it has stopped already */ } return refreshStatus(); }
    if (act === 'pick') return useNamed(b.dataset.name);
    if (act === 'remove') {
      clearTimeout(disarm);
      if (armed !== b.dataset.id) { armed = b.dataset.id; disarm = setTimeout(() => { armed = ''; paint(); }, 5000); return paint(); }
      armed = ''; b.disabled = true;
      try { await api('model_remove', { id: b.dataset.id }); toast(w.removed); } catch (error) { toast(String(error?.message || error).includes('MODEL_IN_USE') ? w.inUse : w.failed); }
      if (guided) loadAdvice(true);
      return refreshStatus();
    }
    if (act === 'auto') { if (prompt) set(prompt, 'auto'); try { await save(); } catch { toast(w.failed); } paint(); return; }
    if (act === 'start' || act === 'stop') { b.disabled = true; try { if (act === 'start') await save(); await api(act === 'start' ? 'local_start' : 'local_stop', {}); } catch { toast(w.failed); } return refreshStatus().then(tick); }
    if (act === 'open') { api('open_source', { url: b.dataset.url }).catch(() => toast(b.dataset.url)); return; }
    if (act === 'copy') { try { await navigator.clipboard.writeText(b.dataset.text); b.textContent = w.copied; } catch { toast(b.dataset.text); } }
  });
  panel.addEventListener('change', event => { if (event.target.matches('.lm-manual-input')) { const v = event.target.value.trim(); if (v) useNamed(v); } });

  const refresh = () => { found = null; foundFor = ''; more = false; paint(); if (runtime() === 'builtin') refreshStatus().then(tick); else listRuntime(); };
  provider.addEventListener('change', refresh);
  let typing = 0; base?.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { if (runtime() && runtime() !== 'builtin') listRuntime(); }, 600); });
  refreshStatus().then(tick);
  if (runtime() && runtime() !== 'builtin') listRuntime();
  if (!guided) for (const r of ['ollama', 'lmstudio']) if (r !== runtime()) probe(r);
  paint();
  return { paint, refresh, probes, destroy() { gone = true; clearTimeout(timer); clearTimeout(disarm); clearTimeout(typing); } };
}
