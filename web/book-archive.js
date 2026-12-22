// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-08 书本档案：无汉化的书用用户自己的翻译 API 翻译时，随每段发送的人物、术语、文体和本书提示词（core/book-memory.cjs）。
   书籍详情页和阅读器设置里都从这里打开同一个毛玻璃弹窗。人物和术语用游戏档案的同一个编辑器（web/detail-archive.js，
   game_memory_get / _edit，档案按书存在同一个地方）；文体和提示词走 novel_book_memory / _edit，「重新生成」走
   novel_book_memory_generate。用户改过的条目、文体、提示词都不会被自动生成覆盖；提示词可以恢复成自动生成的版本。 */

import { mountArchive } from './detail-archive.js';

export const bookArchiveText = {
  zh: {
    open: '小说档案', title: '小说档案', kicker: 'API 翻译 · 每段随请求发送',
    lead: '没有汉化的书用你在 设置 → 翻译 里配置的 API 翻译。开读时自动读书籍信息和前几话，用你的翻译模型整理出人物译名、性别、说话方式、专有名词和文体，翻译时随每段一起发送。这里都可以改，改过的不会被自动生成覆盖。',
    generated: (by, at) => `由 ${by} 生成于 ${at}`, never: '还没有生成：开始用 API 翻译这本书时会自动生成，也可以现在生成。',
    building: '正在用你的翻译模型生成…', generate: '生成', regenerate: '重新生成', regenerated: '小说档案已更新，你改过的内容都保留了。',
    failed: '这次没有生成成功，稍后再试；翻译照常进行。', noSamples: '还没有正文可读：先打开这本书读一话（双语），再来生成。', needsModel: '小说档案要用大模型生成：现在的翻译 API 是机器翻译，只会带上你手动填的条目。',
    notConfigured: '还没有配置翻译 API。', configure: '去配置翻译 API',
    style: '文体', styleHint: '叙述人称、口吻、语体，写给翻译模型看', prompt: '本书提示词', promptHint: '随每段一起发送，在通用规则之内使用',
    save: '保存', saved: '已保存', restore: '恢复自动生成版本', restoreStyle: '恢复自动', edited: '已改', auto: '自动生成',
    close: '关闭', cost: n => `生成一次约 ${n} token（按你的服务商计费）`,
    archive: { title: '人物与术语', generating: '还没有条目', generatingSub: '生成小说档案后，人物和专有名词会出现在这里，也可以自己添加。', errors: { GAME_MEMORY_ID: '这本书没有档案' } },
    errors: { BOOK_MEMORY_VALUE: '内容太长了', GAME_MEMORY_UNREADABLE: '档案读不了：文件损坏或是更新版本写的，原文件不会被改动。', other: '保存失败，稍后再试' }
  },
  en: {
    open: 'Novel profile', title: 'Novel profile', kicker: 'API translation · sent with every paragraph',
    lead: 'Books without a human translation are translated with the API you set up in Settings → Translation. When you start reading, your model reads the book information and the first chapters and notes the characters (names, gender, way of speaking), proper nouns and style; they go with every paragraph. Edit anything here: your edits are never overwritten.',
    generated: (by, at) => `Written by ${by} on ${at}`, never: 'Not written yet: it is written when you start translating this book with the API, or now.',
    building: 'Writing it with your model…', generate: 'Write now', regenerate: 'Write again', regenerated: 'Novel profile updated; your edits are kept.',
    failed: 'It could not be written this time; try again later. Translation goes on as usual.', noSamples: 'There is no text to read yet: open the book and read a chapter (bilingual) first.', needsModel: 'A novel profile is written by a language model: your translation API is a machine translator, so only entries you add are sent.',
    notConfigured: 'No translation API is set up yet.', configure: 'Set up a translation API',
    style: 'Style', styleHint: 'Narration, tone and register, for the model', prompt: 'Book prompt', promptHint: 'Sent with every paragraph, within the general rules',
    save: 'Save', saved: 'Saved', restore: 'Restore the generated version', restoreStyle: 'Reset to auto', edited: 'edited', auto: 'generated',
    close: 'Close', cost: n => `About ${n} tokens per run (billed by your provider)`,
    archive: { title: 'Characters and terms', generating: 'Nothing here yet', generatingSub: 'Characters and proper nouns appear here once the novel profile is written; you can also add them yourself.', errors: { GAME_MEMORY_ID: 'This book has no profile' } },
    errors: { BOOK_MEMORY_VALUE: 'Too long', GAME_MEMORY_UNREADABLE: 'The profile cannot be read: the file is damaged or was written by a newer version. It is left untouched.', other: 'Could not save, try again later' }
  },
  ja: {
    open: '小説のプロフィール', title: '小説のプロフィール', kicker: 'API 翻訳 · 段落ごとに送信',
    lead: '翻訳版のない本は、設定 → 翻訳 で設定した API で翻訳します。読み始めると本の情報と最初の数話からあなたの翻訳モデルが人物の訳名・性別・話し方、固有名詞、文体をまとめ、段落ごとに一緒に送ります。ここで自由に直せます。直した内容は自動生成で上書きされません。',
    generated: (by, at) => `${by} が ${at} に作成`, never: 'まだ作成していません。API でこの本を翻訳し始めると自動で作成されます。今すぐ作成もできます。',
    building: '翻訳モデルで作成中…', generate: '作成', regenerate: '作り直す', regenerated: '小説のプロフィールを更新しました。直した内容はそのままです。',
    failed: '今回は作成できませんでした。後でもう一度お試しください。翻訳はそのまま続きます。', noSamples: '読める本文がまだありません。先に本を開いて 1 話（対訳）読んでから作成してください。', needsModel: 'プロフィールの作成には大規模言語モデルが必要です。現在の翻訳 API は機械翻訳のため、手で追加した項目だけを送ります。',
    notConfigured: '翻訳 API がまだ設定されていません。', configure: '翻訳 API を設定する',
    style: '文体', styleHint: '語りの人称・口調・文体（翻訳モデル向け）', prompt: 'この本のプロンプト', promptHint: '段落ごとに送信し、共通ルールの範囲内で使います',
    save: '保存', saved: '保存しました', restore: '自動生成版に戻す', restoreStyle: '自動に戻す', edited: '編集済み', auto: '自動生成',
    close: '閉じる', cost: n => `1 回あたり約 ${n} トークン（各サービスの料金）`,
    archive: { title: '人物と用語', generating: 'まだ項目がありません', generatingSub: '小説のプロフィールを作成すると人物と固有名詞がここに表示されます。自分で追加することもできます。', errors: { GAME_MEMORY_ID: 'この本にはプロフィールがありません' } },
    errors: { BOOK_MEMORY_VALUE: '長すぎます', GAME_MEMORY_UNREADABLE: 'プロフィールを読めません。ファイルが壊れているか新しい版で書かれています。ファイルは変更しません。', other: '保存できませんでした。後でもう一度お試しください' }
  }
};

/* 书架上的书 → 档案键：网文用来源作品号（不管在不在书架上都是同一份档案），其余用书号 */
export function bookRef(book) {
  const work = String(book?.remoteId || '').toLowerCase();
  return book?.format === 'web' && /^[a-z]{2,20}$/.test(book.source || '') && /^[a-z0-9]{1,40}$/.test(work) ? { source: book.source, work } : { id: book?.id };
}

const STYLE = `
dialog.ba-dialog{width:min(1080px,calc(100vw - 48px));max-width:none;max-height:calc(100vh - 48px);padding:0;overflow:hidden;border-radius:18px;
  border:1px solid var(--mgc-line-soft,rgba(255,255,255,.12));background:linear-gradient(180deg,var(--mgc-plate-2,#221c20),var(--mgc-plate,#171316));
  color:var(--mgc-ink,#f3f3f5);box-shadow:var(--mgc-shadow,0 30px 80px #000a)}
dialog.ba-dialog[open]{display:grid;grid-template-rows:auto minmax(0,1fr)}
dialog.ba-dialog::backdrop{background:rgb(8 5 7 / .55);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}
.ba-head{position:relative;padding:22px 28px 16px;background:radial-gradient(120% 160% at 0% 0%,color-mix(in srgb,var(--mgc-red,#a8232f) 20%,transparent),transparent 60%);border-bottom:1px solid var(--mgc-line-soft,rgba(255,255,255,.1))}
.ba-kicker{display:block;margin-bottom:6px;font-size:11px;letter-spacing:.2em;color:var(--mgc-red-ink,#f0a0a8)}
.ba-head h2{margin:0;font-size:21px;letter-spacing:.03em}.ba-head p{margin:6px 0 0;max-width:820px;font-size:13px;line-height:1.7;color:var(--mgc-ink-2,rgba(243,243,245,.72))}
.ba-close{position:absolute;top:16px;right:18px;width:34px;height:34px;border-radius:50%;font-size:18px;line-height:1;color:var(--mgc-ink-2,#ccc);background:transparent}
.ba-close:hover{background:color-mix(in srgb,var(--mgc-ink,#fff) 10%,transparent)}
.ba-body{overflow:auto;padding:18px 28px 28px;display:grid;gap:18px;align-content:start}
.ba-status{display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;font-size:13px;color:var(--mgc-ink-2,rgba(243,243,245,.72))}
.ba-status small{font-size:12px;opacity:.75}
.ba-cta{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:36px;padding:0 20px;border-radius:999px;
  border:1px solid color-mix(in srgb,var(--mgc-ink,#fff) 18%,transparent);background:linear-gradient(180deg,color-mix(in srgb,var(--mgc-ink,#fff) 12%,transparent),color-mix(in srgb,var(--mgc-ink,#fff) 4%,transparent));
  -webkit-backdrop-filter:blur(18px) saturate(1.5);backdrop-filter:blur(18px) saturate(1.5);color:var(--mgc-ink,#f3f3f5);font:600 13px/1 inherit;letter-spacing:.04em;cursor:pointer;
  box-shadow:inset 0 1px 0 color-mix(in srgb,#fff 16%,transparent),0 8px 22px rgb(0 0 0 / .2);transition:border-color .18s,background-color .18s,box-shadow .18s,transform .18s}
.ba-cta:hover{border-color:color-mix(in srgb,var(--mgc-red,#a8232f) 55%,transparent);background:linear-gradient(180deg,color-mix(in srgb,var(--mgc-red,#a8232f) 22%,transparent),color-mix(in srgb,var(--mgc-red,#a8232f) 8%,transparent))}
.ba-cta:active{transform:scale(.97)}.ba-cta[disabled]{opacity:.5;cursor:default}
.ba-quiet{min-height:30px;padding:0 14px;font-weight:500;font-size:12px;box-shadow:none}
.ba-fields{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.6fr);gap:16px}
.ba-field{display:grid;gap:8px;align-content:start;padding:16px 18px;border-radius:16px;border:1px solid rgba(237,181,110,.14);background:linear-gradient(180deg,rgba(255,232,206,.05),rgba(255,232,206,.015))}
.ba-field>header{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 10px}.ba-field b{font:600 15px/1.3 var(--t-serif,serif)}
.ba-field small{font-size:11.5px;color:var(--mgc-ink-3,rgba(243,243,245,.55))}
.ba-mark{display:inline-block;padding:0 7px;border-radius:99px;border:1px solid rgba(237,181,110,.5);background:rgba(237,181,110,.14);color:#f3d9a8;font-size:10.5px;line-height:1.7}
.ba-field textarea{width:100%;box-sizing:border-box;resize:vertical;padding:10px 12px;border-radius:12px;border:1px solid rgba(237,181,110,.18);background:rgba(8,5,6,.5);color:inherit;font:13px/1.7 inherit}
.ba-field textarea:focus{outline:0;border-color:rgba(237,181,110,.55)}
.ba-actions{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end}
.ba-note{margin:0;font-size:12.5px;line-height:1.7;color:var(--mgc-ink-2,rgba(243,243,245,.72))}.ba-note:empty{display:none}
.ba-archive .ga{padding:0}.ba-archive .ga-head h2{font-size:18px}
@media(max-width:860px){.ba-fields{grid-template-columns:1fr}}
`;

function ensureStyle() {
  if (document.querySelector('style[data-book-archive]')) return;
  const style = document.createElement('style');
  style.dataset.bookArchive = '';
  style.textContent = STYLE;
  document.head.append(style);
}

/* 打开书本档案弹窗。book：bookRef()；info：书名作者简介（服务端会再从书架和 Bangumi 补）；samples()：正文样本（「生成」用）；
   openSettings()：去 设置 → 翻译。返回关闭函数。 */
export function openBookArchive({ api, book, info = {}, samples = () => [], locale = 'zh', esc, toast, openSettings } = {}) {
  ensureStyle();
  const t = bookArchiveText[locale] || bookArchiveText.zh;
  const dialog = document.createElement('dialog');
  dialog.className = 'ba-dialog';
  dialog.setAttribute('aria-labelledby', 'ba-title');
  dialog.innerHTML = `<header class="ba-head"><span class="ba-kicker">${esc(t.kicker)}</span><h2 id="ba-title">${esc(t.title)}${info.title ? ` · ${esc(info.title)}` : ''}</h2>
      <p>${esc(t.lead)}</p><button type="button" class="ba-close" data-ba-close aria-label="${esc(t.close)}">×</button></header>
    <div class="ba-body"><div class="ba-status" data-ba-status role="status"></div><div data-ba-fields></div><p class="ba-note" data-ba-note role="status"></p>
      <div class="ba-archive" data-ba-archive></div></div>`;
  document.body.append(dialog);
  let state = null, status = null, busy = false, alive = true;
  const when = ms => { try { return new Date(ms).toLocaleString(locale === 'zh' ? 'zh-CN' : locale === 'ja' ? 'ja-JP' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return ''; } };
  const note = text => { dialog.querySelector('[data-ba-note]').textContent = text || ''; };
  const error = e => { const code = String(e?.message || e); return t.errors[code] || t.errors.other; };

  function paintStatus() {
    const box = dialog.querySelector('[data-ba-status]');
    if (status && status.api === false) {
      box.innerHTML = `<span>${esc(t.notConfigured)}</span>${openSettings ? `<button type="button" class="ba-cta ba-quiet" data-ba-configure>${esc(t.configure)}</button>` : ''}`;
      return;
    }
    const line = state?.building ? `<span><span class="ga-spin" aria-hidden="true"></span>${esc(t.building)}</span>`
      : state?.generated ? `<span>${esc(t.generated(state.by.replace(/:$/, '').replace(':', ' · '), when(state.at)))}</span>` : `<span>${esc(t.never)}</span>`;
    const model = status?.llm !== false;
    box.innerHTML = `${line}${model ? `<button type="button" class="ba-cta ba-quiet" data-ba-generate ${busy || state?.building ? 'disabled' : ''}>${esc(state?.generated ? t.regenerate : t.generate)}</button>` : ''}
      ${model && state?.estimate ? `<small>${esc(t.cost(state.estimate))}</small>` : ''}${model ? '' : `<small>${esc(t.needsModel)}</small>`}`;
  }
  function field(kind) {
    const edited = kind === 'style' ? state.styleEdited : state.promptEdited;
    const value = kind === 'style' ? state.style : state.prompt;
    return `<section class="ba-field" data-ba-field="${kind}"><header><b>${esc(kind === 'style' ? t.style : t.prompt)}</b>${edited ? `<span class="ba-mark">${esc(t.edited)}</span>` : `<small>${esc(t.auto)}</small>`}<small>${esc(kind === 'style' ? t.styleHint : t.promptHint)}</small></header>
      <textarea name="${kind}" rows="${kind === 'style' ? 6 : 10}" maxlength="${kind === 'style' ? 300 : 4000}" spellcheck="false">${esc(value)}</textarea>
      <div class="ba-actions">${edited ? `<button type="button" class="ba-cta ba-quiet" data-ba-restore="${kind}">${esc(kind === 'style' ? t.restoreStyle : t.restore)}</button>` : ''}<button type="button" class="ba-cta ba-quiet" data-ba-save="${kind}">${esc(t.save)}</button></div></section>`;
  }
  function paintFields() {
    const holder = dialog.querySelector('[data-ba-fields]');
    holder.innerHTML = state && state.state !== 'unreadable' ? `<div class="ba-fields">${field('style')}${field('prompt')}</div>` : state?.state === 'unreadable' ? `<p class="ba-note">${esc(t.errors.GAME_MEMORY_UNREADABLE)}</p>` : '';
  }
  async function load() {
    try {
      [state, status] = await Promise.all([api('novel_book_memory', { book, lang: locale === 'en' ? 'en' : 'zh' }), status ? status : api('novel_translation_status', {}).catch(() => null)]);
    } catch (e) { note(error(e)); return; }
    if (!alive) return;
    paintStatus();
    paintFields();
  }
  let stopArchive = null;
  const mountEntries = () => {
    stopArchive?.();
    stopArchive = mountArchive(dialog.querySelector('[data-ba-archive]'), { api, gameId: state?.key || '', locale, esc, toast, labels: t.archive });
  };

  dialog.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (event.target === dialog || button?.hasAttribute('data-ba-close')) { close(); return; }
    if (!button || busy) return;
    if (button.hasAttribute('data-ba-configure')) { close(); openSettings?.(); return; }
    const kind = button.dataset.baSave || button.dataset.baRestore;
    if (kind) {
      const value = button.dataset.baSave ? dialog.querySelector(`[data-ba-field="${kind}"] textarea`).value : null;
      busy = true;
      try { state = await api('novel_book_memory_edit', { book, changes: { [kind]: value } }); note(t.saved); }
      catch (e) { note(error(e)); }
      finally { busy = false; }
      paintFields();
      return;
    }
    if (button.hasAttribute('data-ba-generate')) {
      busy = true;
      state = { ...state, building: true };
      paintStatus();
      try {
        const result = await api('novel_book_memory_generate', { book, ...info, samples: samples() });
        state = result;
        note(result.ok ? t.regenerated : result.reason === 'samples' ? t.noSamples : t.failed);
        mountEntries();
      } catch (e) {
        if (String(e?.message || e).includes('NOVEL_TRANSLATION_API_NOT_CONFIGURED')) status = { api: false };
        note(String(e?.message || e).includes('BOOK_MEMORY_NEEDS_MODEL') ? t.needsModel : t.failed);
        state = { ...state, building: false };
      } finally { busy = false; }
      paintStatus();
      paintFields();
    }
  });
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  function close() {
    if (!alive) return;
    alive = false;
    stopArchive?.();
    dialog.close();
    dialog.remove();
  }
  dialog.showModal();
  load().then(() => { if (alive) mountEntries(); });
  return close;
}

/* 书籍详情页：日文原文的文字书（epub、txt、网文）在操作按钮旁加「书本档案」 */
export function bindBookArchiveButton(holder, { api, book, locale = 'zh', esc, toast, openSettings } = {}) {
  if (!holder || !book || !/^(?:ja|jpn)/i.test(book.languages || '') || !['epub', 'txt', 'web'].includes(book.format)) return;
  const t = bookArchiveText[locale] || bookArchiveText.zh;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'nv-ghost';
  button.dataset.nvBookMemory = '';
  button.textContent = t.open;
  button.onclick = () => openBookArchive({ api, book: bookRef(book), locale, esc, toast, openSettings,
    info: { title: book.title || '', author: book.author || '', intro: book.intro || '' } });
  holder.append(button);
}
