// SPDX-License-Identifier: GPL-3.0-or-later

/* 设置 → 翻译 → 本地模型：「帮我选」。读这台电脑的显卡、显存和内存（model_advice，core/hardware-advisor.cjs），推荐装哪个模型、
   放在显卡还是内存、窗口多大；一键装好服务程序和模型、选上、启动，再翻一句话给用户看它能用。
   第一次用（没有装过任何模型）时这块自动展开；之后收成一行，随时可以重新检测。
   下载、取消、启动都复用「运行组件」那一套（model_download / model_cancel / runtime_download / local_start），进度由它们的状态给出。 */

const copy = {
  zh: {
    title: '帮我选', first: '第一次用本地模型？', firstSub: '看一下这台电脑，告诉你装哪个最合适。', detect: '重新检测', detecting: '正在看这台电脑…',
    failed: '这台电脑的配置读不出来，下面可以手动选。', install: '一键安装并使用', installing: '正在安装…', cancel: '取消', use: '使用此模型', installedUse: '已安装，使用它',
    others: '其他模型', where: { gpu: '全部放在显卡上', partial: '一部分放显卡、其余放内存', cpu: '只用 CPU 和内存', no: '放不下' },
    window: k => `上下文 ${k}`, size: gb => `约 ${gb} GB`, diskLow: (free, need) => `磁盘空间不够：还剩 ${free} GB，需要约 ${need} GB`,
    step: { runtime: '下载本地服务程序', model: '下载模型', start: '启动并加载模型', test: '试译一句' },
    downloading: p => `下载中 ${p}%`, done: '好了，已经选上这个模型。', tested: (src, out, s) => `试译「${src}」→「${out}」，用了 ${s} 秒。`, testFailed: '模型装好了，但试译这一句没成功，可以去上面手动启动看看。',
    cloud: '这台电脑现在不太适合本地模型，在线翻译会更省事。', noBest: '现在的空闲显存和内存放不下任何本地模型。', cancelled: '已取消安装。', installFailed: '安装没完成，可以重试。',
    installedTag: '已安装', recommended: '推荐', unsuitable: '不适合翻译', sample: '今日はいい天気ですね。'
  },
  en: {
    title: 'Help me choose', first: 'First time with a local model?', firstSub: 'MeguLit looks at this computer and tells you which one fits best.', detect: 'Check again', detecting: 'Looking at this computer…',
    failed: 'Could not read this computer\'s hardware; pick one below by hand.', install: 'Install and use', installing: 'Installing…', cancel: 'Cancel', use: 'Use this model', installedUse: 'Installed; use it',
    others: 'Other models', where: { gpu: 'entirely on the graphics card', partial: 'partly on the graphics card, the rest in memory', cpu: 'on the CPU and memory only', no: 'does not fit' },
    window: k => `${k} context`, size: gb => `about ${gb} GB`, diskLow: (free, need) => `Not enough disk space: ${free} GB left, about ${need} GB needed`,
    step: { runtime: 'Downloading the local server', model: 'Downloading the model', start: 'Starting and loading the model', test: 'Translating a test line' },
    downloading: p => `Downloading ${p}%`, done: 'Done. This model is selected.', tested: (src, out, s) => `Test: "${src}" → "${out}" in ${s} s.`, testFailed: 'The model is installed, but the test line failed; try starting it by hand above.',
    cloud: 'This computer is not a great fit for local models now; an online API is easier.', noBest: 'The free video memory and memory now cannot hold any local model.', cancelled: 'Installation cancelled.', installFailed: 'Installation did not finish; you can retry.',
    installedTag: 'Installed', recommended: 'Recommended', unsuitable: 'Not for translation', sample: '今日はいい天気ですね。'
  },
  ja: {
    title: 'おまかせ選択', first: 'ローカルモデルは初めてですか？', firstSub: 'このパソコンを調べて、合うモデルをお知らせします。', detect: '再検出', detecting: 'このパソコンを調べています…',
    failed: 'このパソコンの構成を読み取れませんでした。下から手動で選んでください。', install: 'まとめて導入して使う', installing: '導入中…', cancel: 'キャンセル', use: 'このモデルを使う', installedUse: '導入済み・使う',
    others: '他のモデル', where: { gpu: 'すべてグラフィックカード上', partial: '一部をグラフィックカード、残りをメモリに', cpu: 'CPU とメモリのみ', no: '入りません' },
    window: k => `コンテキスト ${k}`, size: gb => `約 ${gb} GB`, diskLow: (free, need) => `空き容量が足りません：残り ${free} GB、約 ${need} GB 必要`,
    step: { runtime: 'ローカルサーバーを取得中', model: 'モデルを取得中', start: '起動してモデルを読み込み中', test: '試し訳を実行中' },
    downloading: p => `取得中 ${p}%`, done: '完了しました。このモデルを選択済みです。', tested: (src, out, s) => `試し訳「${src}」→「${out}」（${s} 秒）。`, testFailed: '導入は完了しましたが試し訳に失敗しました。上で手動起動してみてください。',
    cloud: 'このパソコンは今ローカルモデル向きではありません。オンライン API のほうが手軽です。', noBest: '現在の空きビデオメモリとメモリにはどのローカルモデルも入りません。', cancelled: '導入をキャンセルしました。', installFailed: '導入が完了しませんでした。再試行できます。',
    installedTag: '導入済み', recommended: 'おすすめ', unsuitable: '翻訳には不向き', sample: '今日はいい天気ですね。'
  }
};

const STYLE = `
.model-advice{display:grid;gap:12px;margin:4px 0 14px;padding:16px 18px;border-radius:16px;border:1px solid rgba(237,181,110,.16);background:linear-gradient(180deg,rgba(255,232,206,.06),rgba(255,232,206,.02))}
.model-advice[data-first]{border-color:rgba(237,181,110,.42);box-shadow:0 0 0 3px rgba(237,181,110,.08)}
.ma-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}.ma-head b{font:600 15px var(--t-serif,serif)}.ma-head small{color:var(--muted,rgba(243,243,245,.6));font-size:12px}
.ma-head button{margin-left:auto;padding:6px 12px;border-radius:10px;font-size:12px}
.ma-sum{margin:0;font-size:13px;line-height:1.8;color:var(--text,#f3f3f5)}
.ma-pick{display:grid;gap:8px;padding:14px 16px;border-radius:14px;background:rgba(10,7,8,.38);border:1px solid rgba(237,181,110,.14)}
.ma-pick h4{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0;font:600 16px var(--t-serif,serif)}
.ma-tag{padding:1px 9px;border-radius:99px;font:500 11px/1.7 var(--ui-font,inherit);letter-spacing:.06em;border:1px solid rgba(237,181,110,.45);background:rgba(237,181,110,.14);color:#f3d9a8}
.ma-tag[data-plain]{border-color:rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:inherit}
.ma-facts{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12px;color:var(--muted,rgba(243,243,245,.7))}
.ma-warn{margin:0;font-size:12.5px;color:#f0a7a1}
.ma-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.ma-actions button{padding:8px 18px;border-radius:12px;font-size:13px}
.ma-actions .ma-main{background:rgba(168,35,47,.85);box-shadow:0 6px 18px rgba(168,35,47,.28)}
.ma-progress{display:grid;gap:6px}.ma-steps{display:flex;flex-wrap:wrap;gap:6px}.ma-steps span{padding:2px 10px;border-radius:99px;font-size:12px;background:rgba(255,255,255,.06);opacity:.55}
.ma-steps span[data-now]{opacity:1;background:rgba(237,181,110,.16);color:#f3d9a8}.ma-steps span[data-done]{opacity:.9;color:#a9dcc3}
.ma-bar{height:5px;border-radius:99px;background:rgba(255,255,255,.1);overflow:hidden}.ma-bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#a8232f,#edb56e);transition:width .4s}
.ma-result{margin:0;font-size:12.5px;line-height:1.7;color:#a9dcc3}.ma-result[data-bad]{color:#f0a7a1}
.ma-others summary{cursor:pointer;font-size:12.5px;color:var(--muted,rgba(243,243,245,.7))}.ma-others{display:grid;gap:6px}
.ma-other{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 12px;padding:10px 12px;border-radius:12px;background:rgba(10,7,8,.3)}
.ma-other b{font-size:13.5px}.ma-other p{grid-column:1;margin:0;font-size:12px;line-height:1.6;color:var(--muted,rgba(243,243,245,.7))}.ma-other button{grid-column:2;grid-row:1/3;align-self:center;padding:6px 12px;border-radius:10px;font-size:12px}
`;

function ensureStyle() {
  if (document.querySelector('style[data-model-advice]')) return;
  const style = document.createElement('style');
  style.dataset.modelAdvice = '';
  style.textContent = STYLE;
  document.head.append(style);
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const gb = mb => (mb / 1024).toFixed(mb >= 10240 ? 0 : 1);

/* hooks: { getStatus(), refreshStatus(), source(), useModel(id), cloudHint?() } */
export function mountModelAdvice(host, { api, locale = 'zh', esc, toast, hooks, pollMs = 1200 }) {
  ensureStyle();
  const t = copy[locale] || copy.zh;
  let alive = true, advice = null, loading = false, run = null, last = null;
  const box = document.createElement('div');
  box.className = 'model-advice';
  host.append(box);

  /* unknown (no status yet) is not "first time" */
  const nothingInstalled = () => { const status = hooks.getStatus(); return !!status && !(status.models || []).some(model => model.installed); };
  const text = value => (value && (value[locale] || value.zh)) || '';

  async function load(fresh = false) {
    if (loading) return;
    loading = true;
    paint();
    try { advice = await api('model_advice', { purpose: 'translate', fresh }); } catch { advice = null; }
    loading = false;
    if (alive) paint();
  }

  function pickCard(choice, isBest) {
    const installed = choice.installed;
    const facts = [t.where[choice.fits] || '', choice.ctx ? t.window(Math.round(choice.ctx / 1024) + 'k') : '', t.size(gb(choice.sizeMB))].filter(Boolean);
    const disk = choice.disk ? `<p class="ma-warn">${esc(t.diskLow(gb(choice.disk.free), gb(choice.disk.need)))}</p>` : '';
    const blocked = choice.fits === 'no' || choice.unsuitable || !!choice.disk || !!run;
    const action = installed ? `<button type="button" class="ma-main" data-ma-use="${esc(choice.id)}"${run ? ' disabled' : ''}>${esc(t.installedUse)}</button>`
      : `<button type="button" class="ma-main" data-ma-install="${esc(choice.id)}"${blocked ? ' disabled' : ''}>${esc(t.install)}</button>`;
    return `<div class="ma-pick" data-ma-choice="${esc(choice.id)}"><h4>${esc(choice.name)}${isBest ? `<span class="ma-tag">${esc(t.recommended)}</span>` : ''}${installed ? `<span class="ma-tag" data-plain>${esc(t.installedTag)}</span>` : ''}</h4>
      <div class="ma-facts">${facts.map(fact => `<span>${esc(fact)}</span>`).join('')}</div><p class="ma-sum">${esc(text(choice.reason))}</p>${disk}
      <div class="ma-actions">${action}</div></div>`;
  }

  function paint() {
    if (!alive) return;
    const first = nothingInstalled();
    box.toggleAttribute('data-first', first && !run);
    const head = `<div class="ma-head"><b>${esc(first ? t.first : t.title)}</b>${first ? `<small>${esc(t.firstSub)}</small>` : ''}<button type="button" data-ma-detect${loading || run ? ' disabled' : ''}>${esc(t.detect)}</button></div>`;
    if (loading && !advice) { box.innerHTML = `${head}<p class="ma-sum" role="status">${esc(t.detecting)}</p>`; return; }
    if (!advice) { box.innerHTML = `${head}<p class="ma-sum">${esc(t.failed)}</p>`; return; }
    const best = advice.choices?.find(choice => choice.id === advice.best);
    const others = (advice.choices || []).filter(choice => choice !== best);
    const progress = run ? `<div class="ma-progress" role="status"><div class="ma-steps">${run.steps.map((step, i) => `<span${i < run.at ? ' data-done' : i === run.at ? ' data-now' : ''}>${esc(t.step[step])}</span>`).join('')}</div><div class="ma-bar"><i style="width:${run.percent || 0}%"></i></div>
      <p class="ma-sum">${esc(run.percent ? t.downloading(run.percent) : t.step[run.steps[run.at]])}</p>${['runtime', 'model'].includes(run.steps[run.at]) ? `<div class="ma-actions"><button type="button" data-ma-cancel>${esc(t.cancel)}</button></div>` : ''}</div>` : '';
    const note = !run && last ? `<p class="ma-result"${last.bad ? ' data-bad' : ''}>${esc(last.note)}</p>` : '';
    box.innerHTML = `${head}<p class="ma-sum">${esc(text(advice.reason))}</p>
      ${best ? pickCard(best, true) : `<p class="ma-warn">${esc(t.noBest)}</p>`}${advice.cloud ? `<p class="ma-sum">${esc(t.cloud)}</p>` : ''}${progress}${note}
      ${others.length ? `<details class="ma-others"><summary>${esc(t.others)}</summary>${others.map(choice => `<div class="ma-other" data-ma-choice="${esc(choice.id)}"><b>${esc(choice.name)}${choice.installed ? ' · ' + esc(t.installedTag) : ''}${choice.unsuitable ? ' · ' + esc(t.unsuitable) : ''}</b>
        <p>${esc(t.where[choice.fits] || '')}${choice.ctx ? ' · ' + esc(t.window(Math.round(choice.ctx / 1024) + 'k')) : ''} · ${esc(t.size(gb(choice.sizeMB)))}</p>
        ${choice.installed ? `<button type="button" data-ma-use="${esc(choice.id)}"${run ? ' disabled' : ''}>${esc(t.use)}</button>` : `<button type="button" data-ma-install="${esc(choice.id)}"${choice.fits === 'no' || choice.unsuitable || choice.disk || run ? ' disabled' : ''}>${esc(t.install)}</button>`}</div>`).join('')}</details>` : ''}`;
  }

  /* wait until `ready(status)` holds; stops when the run is cancelled or an error shows up in the job */
  async function until(ready, { id, percentOf }) {
    for (;;) {
      if (!alive || !run || run.cancelled) return false;
      await hooks.refreshStatus();
      const status = hooks.getStatus();
      const job = percentOf?.(status);
      if (job?.state === 'error') throw Error('JOB_FAILED');
      if (job?.state === 'cancelled') { run.cancelled = true; return false; }
      if (job?.total > 0) { run.percent = Math.min(100, Math.round(job.received / job.total * 100)); paint(); }
      if (ready(status)) return true;
      await wait(pollMs);
    }
  }

  async function install(id) {
    if (run) return;
    const status = hooks.getStatus() || {};
    const needRuntime = !status.runtime?.installed;
    run = { id, steps: [...(needRuntime ? ['runtime'] : []), 'model', 'start', 'test'], at: 0, percent: 0, cancelled: false };
    last = null;
    paint();
    try {
      if (needRuntime) {
        await api('runtime_download', {});
        if (!await until(s => s.runtime?.installed, { id, percentOf: s => s.runtime?.job })) return finish(t.cancelled, true);
        run.at++; run.percent = 0; paint();
      }
      if (!(hooks.getStatus()?.models || []).some(model => model.id === id && model.installed)) {
        await api('model_download', { id, source: hooks.source() });
        if (!await until(s => (s.models || []).some(model => model.id === id && model.installed), { id, percentOf: s => (s.models || []).find(model => model.id === id)?.job })) return finish(t.cancelled, true);
      }
      run.at++; run.percent = 0; paint();
      await hooks.useModel(id);
      if (run.cancelled) return finish(t.cancelled, true);
      /* a server already running another model would answer the test line with that one */
      const running = hooks.getStatus()?.runtime;
      if (running?.running && running.modelId && running.modelId !== id) await api('local_stop', {});
      await api('local_start', {});
      run.at++; paint();
      const started = Date.now();
      let out = '';
      try { out = String((await api('translate_preview', { text: t.sample }))?.text || '').trim(); } catch { out = ''; }
      const seconds = Math.max(1, Math.round((Date.now() - started) / 1000));
      finish(out ? `${t.done} ${t.tested(t.sample, out, seconds)}` : t.testFailed, !out);
    } catch {
      finish(t.installFailed, true);
    }
  }

  function finish(note, bad = false) {
    run = null;
    last = { note, bad };
    paint();
    hooks.refreshStatus();
    load(false);
  }

  box.onclick = async event => {
    const button = event.target.closest('button');
    if (!button || !alive) return;
    if (button.hasAttribute('data-ma-detect')) { load(true); return; }
    if (button.hasAttribute('data-ma-cancel')) {
      const id = run?.id, step = run?.steps[run.at];
      if (run) run.cancelled = true;
      try { await api(step === 'runtime' ? 'runtime_cancel' : 'model_cancel', step === 'runtime' ? {} : { id }); } catch { /* 已经停了 */ }
      return;
    }
    if (button.dataset.maInstall) { install(button.dataset.maInstall); return; }
    if (button.dataset.maUse) {
      try { await hooks.useModel(button.dataset.maUse); toast?.(t.done); } catch { toast?.(t.installFailed); }
    }
  };

  load(false);
  return { refresh: () => load(false), repaint: paint, destroy() { alive = false; box.remove(); } };
}
