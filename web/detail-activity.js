// SPDX-License-Identifier: GPL-3.0-or-later
/* 「动态」 tab of the shared detail page (2026-12-15, owner chose design A): a day-by-day timeline of what happened with
   this work (services/detail-activity.cjs reads it from records already kept) and a right column with the user's own
   我的评价 and 笔记 (services/library-marks.cjs, this PC only), the kept game pictures, then the page's own cards.
   Games and books both use it; detail-head.js draws the head above it. */
import { meanings, rubyHTML } from './detail-collect.js';

const WORDS = {
  zh: {
    empty: '还没有动态。玩一会儿或读一会儿，这里会按天记下来。', loading: '正在整理动态…', failed: '动态没能读出来。',
    readGame: n => `读了 ${n} 次`, readTo: n => `读到第 ${n} 话`, minutes: n => `${n} 分钟`, chars: n => `${n} 字`, lines: n => `${n} 句`,
    times: n => `读了 ${n} 次`, ofChapters: (n, p) => `全 ${n} 话 · 已读 ${p}`,
    words: n => `收录 ${n} 个生词`, hard: n => `其中 N1–N2 ${n} 个`, sentences: n => `收录 ${n} 句`,
    firstGame: '第一次启动', firstGameSub: t => `从这里开始用 MeguLit 读 ${t}`, firstBook: '加入书架', firstBookSub: n => n ? `共 ${n} 话` : '',
    releasedGame: '发行', releasedBook: '出版', more: '更早的动态没有列出',
    review: '我的评价', reviewHint: '读完一段后写几句，会和收录的句子一起留在这部作品里。', writeReview: '写评价', editReview: '修改',
    notes: '笔记', notesCount: n => `${n} 条`, notesHint: '记下想回头看的地方、角色名或没懂的表达。', addNote: '新建笔记',
    save: '保存', cancel: '取消', remove: '删除', confirmRemove: '确认删除', reviewPlaceholder: '这部作品给你留下了什么？',
    notePlaceholder: '想记下什么？', saveFailed: '没能保存，再试一次', shots: '截图与收录', shotsCount: n => `${n} 句`,
    shotsHint: '游戏里截图或收录句子后，会排在这里。', openSentences: '查看全部收录',
  },
  ja: {
    empty: 'まだ記録がありません。遊んだり読んだりすると、日ごとにここへ残ります。', loading: '記録を整理しています…', failed: '記録を読み込めませんでした。',
    readGame: n => `${n} 回プレイ`, readTo: n => `第 ${n} 話まで`, minutes: n => `${n} 分`, chars: n => `${n} 字`, lines: n => `${n} 文`,
    times: n => `${n} 回読書`, ofChapters: (n, p) => `全 ${n} 話 · ${p} 読了`,
    words: n => `単語を ${n} 個保存`, hard: n => `うち N1–N2 ${n} 個`, sentences: n => `${n} 文を保存`,
    firstGame: '初めて起動', firstGameSub: t => `ここから MeguLit で ${t} を読み始めました`, firstBook: '本棚に追加', firstBookSub: n => n ? `全 ${n} 話` : '',
    releasedGame: '発売', releasedBook: '刊行', more: 'それより前の記録は省略しています',
    review: 'わたしの感想', reviewHint: '読み終えたところで少し書いておくと、保存した文と一緒にこの作品に残ります。', writeReview: '感想を書く', editReview: '編集',
    notes: 'メモ', notesCount: n => `${n} 件`, notesHint: 'あとで見返したい場面、キャラ名、わからなかった表現を残しておけます。', addNote: 'メモを追加',
    save: '保存', cancel: 'キャンセル', remove: '削除', confirmRemove: '本当に削除', reviewPlaceholder: 'この作品で心に残ったことは？',
    notePlaceholder: '何を残しますか？', saveFailed: '保存できませんでした。もう一度お試しください', shots: 'スクリーンショットと保存した文', shotsCount: n => `${n} 文`,
    shotsHint: 'ゲーム中にスクリーンショットを撮ったり文を保存したりすると、ここに並びます。', openSentences: '保存した文をすべて見る',
  },
  en: {
    empty: 'Nothing yet. Play or read a little and each day will show up here.', loading: 'Gathering activity…', failed: 'Could not read the activity.',
    readGame: n => `Played ${n} ${n === 1 ? 'time' : 'times'}`, readTo: n => `Reached chapter ${n}`, minutes: n => `${n} min`, chars: n => `${n} chars`, lines: n => `${n} lines`,
    times: n => `Read ${n} ${n === 1 ? 'time' : 'times'}`, ofChapters: (n, p) => `${n} chapters · ${p} read`,
    words: n => `Saved ${n} ${n === 1 ? 'word' : 'words'}`, hard: n => `${n} at N1–N2`, sentences: n => `Saved ${n} ${n === 1 ? 'sentence' : 'sentences'}`,
    firstGame: 'First launch', firstGameSub: t => `Started reading ${t} with MeguLit here`, firstBook: 'Added to the shelf', firstBookSub: n => n ? `${n} chapters` : '',
    releasedGame: 'Released', releasedBook: 'Published', more: 'Older activity is not listed',
    review: 'My review', reviewHint: 'Write a few lines after a stretch of reading. It stays with this work next to the sentences you saved.', writeReview: 'Write a review', editReview: 'Edit',
    notes: 'Notes', notesCount: n => `${n}`, notesHint: 'Keep places to revisit, character names, or phrases you did not get.', addNote: 'New note',
    save: 'Save', cancel: 'Cancel', remove: 'Delete', confirmRemove: 'Really delete', reviewPlaceholder: 'What did this work leave you with?',
    notePlaceholder: 'What do you want to keep?', saveFailed: 'Could not save. Try again', shots: 'Screenshots & saved lines', shotsCount: n => `${n}`,
    shotsHint: 'Screenshots and sentences you save in the game line up here.', openSentences: 'See all saved sentences',
  },
};
export const activityWords = locale => WORDS[locale] || WORDS.zh;

const TAG = { zh: 'zh-CN', ja: 'ja-JP', en: 'en-US' };
const ICONS = {
  read: '<path d="M8 6.5v11l9-5.5z"/>',
  words: '<path d="M5 7h14M5 12h10M5 17h7"/>',
  sentences: '<path d="M7 7h4v4H8.5c0 2 1 3 2.5 3.5M14 7h4v4h-2.5c0 2 1 3 2.5 3.5"/>',
  first: '<path d="M7 20V5m0 0h9l-2 3.5 2 3.5H7"/>',
  released: '<rect x="4.5" y="6" width="15" height="13" rx="2"/><path d="M4.5 10h15M9 4v4m6-4v4"/>',
  plus: '<path d="M12 6v12M6 12h12"/>',
};
const svg = name => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;

const localDay = day => { const [y, m, d] = String(day).split('-').map(Number); return new Date(y, m - 1, d); };
function dayLabel(day, locale) {
  const date = localDay(day), tag = TAG[locale] || TAG.zh;
  return { date: new Intl.DateTimeFormat(tag, { year: 'numeric', month: 'long', day: 'numeric' }).format(date), weekday: new Intl.DateTimeFormat(tag, { weekday: 'short' }).format(date) };
}
const clock = (at, locale) => new Intl.DateTimeFormat(TAG[locale] || TAG.zh, { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(at * 1000));
const shortDate = (at, locale) => new Intl.DateTimeFormat(TAG[locale] || TAG.zh, { month: 'short', day: 'numeric' }).format(new Date(at * 1000));

function eventHTML(event, ctx) {
  const { esc, locale, kind, title, chapters } = ctx, t = activityWords(locale), n = v => new Intl.NumberFormat(TAG[locale] || TAG.zh).format(v);
  const parts = [], extra = [];
  let head = '', icon = event.type;
  if (event.type === 'read') {
    const stats = [event.seconds ? t.minutes(n(Math.max(1, Math.round(event.seconds / 60)))) : '', event.characters ? t.chars(n(event.characters)) : '', event.lines ? t.lines(n(event.lines)) : ''].filter(Boolean);
    if (kind === 'book' && Number.isInteger(event.chapter)) {
      head = t.readTo(event.chapter + 1);
      if (event.count) parts.push(t.times(n(event.count)), ...stats);
      else if (chapters) parts.push(t.ofChapters(n(chapters), new Intl.NumberFormat(TAG[locale] || TAG.zh, { style: 'percent', maximumFractionDigits: 1 }).format(Math.min(1, (event.chapter + 1) / chapters))));
    } else { head = kind === 'book' ? t.times(n(event.count)) : t.readGame(n(event.count)); parts.push(...stats); }
  } else if (event.type === 'words') {
    head = t.words(n(event.count));
    if (event.hard != null) parts.push(t.hard(n(event.hard)));
    extra.push(`<div class="da-words">${event.words.map(word => `<div class="da-word"><b>${rubyHTML(word.spelling, word.reading, esc)}</b><span>${esc(meanings(word.definitions).slice(0, 4).join('；'))}</span></div>`).join('')}</div>`);
    if (event.line?.text) extra.push(`<blockquote class="da-line"><p lang="ja">「${esc(event.line.text)}」</p>${event.line.translation ? `<p>「${esc(event.line.translation)}」</p>` : ''}</blockquote>`);
  } else if (event.type === 'sentences') {
    head = t.sentences(n(event.count));
    extra.push(`<ul class="da-sentences">${event.items.map(item => `<li>${item.scene ? `<span class="da-scene" data-da-scene="${esc(item.scene)}"></span>` : ''}<div><p lang="ja">${esc(item.text)}</p>${item.translation ? `<p>${esc(item.translation)}</p>` : ''}${item.chapter ? `<small>${esc(item.chapter)}</small>` : ''}</div></li>`).join('')}</ul>`);
  } else if (event.type === 'first') {
    head = kind === 'book' ? t.firstBook : t.firstGame;
    const sub = kind === 'book' ? t.firstBookSub(event.chapters ? n(event.chapters) : 0) : t.firstGameSub(title);
    if (sub) parts.push(sub);
  } else return '';
  return `<article class="da-event" data-da-event="${event.type}"><span class="da-ico">${svg(icon)}</span><div class="da-body"><h4>${esc(head)}</h4>${parts.length ? `<p class="da-meta">${esc(parts.join(' · '))}</p>` : ''}${extra.join('')}</div><time class="da-time">${clock(event.at, locale)}</time></article>`;
}

/* the timeline: day headers and their events, then the release day as a large card over the cover */
function communityFeed(value, {esc,locale}) {
  const [recent,empty,none,offline,unavailable] = ({
    zh:['最近在玩或阅读','暂无公开动态','暂无公开记录','暂时无法获取公开记录','暂时无法获取发行商公告'],
    ja:['最近プレイ・読書した人','公開されたお知らせはありません','公開記録なし','公開記録を取得できません','配信元のお知らせを取得できません'],
    en:['Recently played or read','No announcements yet','No public entries','Public activity unavailable','Publisher news unavailable']
  })[locale] || ['Recently played or read','No announcements yet','No public entries','Public activity unavailable','Publisher news unavailable'];
  const people = value?.readers;
  const names = people?.length ? people.join('　·　') : people ? none : offline;
  return `<section class="da-day"><h3>${esc(recent)}</h3><div class="da-card">${esc(names)}</div></section>` +
    (value?.items || []).map(item => `<section class="da-day"><h3><time>${esc(item.date)}</time><span>${esc(item.source)}</span></h3><div class="da-card">${item.url
      ? `<button class="da-link" data-da-news="${esc(item.url)}">${esc(item.text)} ↗</button>` : esc(item.text)}</div></section>`).join('') +
    (value?.newsUnavailable ? `<p class="da-empty">${esc(unavailable)}</p>` : value?.items?.length ? '' : `<p class="da-empty">${esc(empty)}</p>`);
}

export function activityFeedHTML(value, ctx) {
  const { esc, locale, kind, cover } = ctx, t = activityWords(locale);
  const days = Array.isArray(value?.days) ? value.days : [];
  if (!days.length && !value?.released) return `<p class="da-empty">${esc(t.empty)}</p>`;
  const blocks = days.map(({ day, events }) => {
    const label = dayLabel(day, locale), html = events.map(event => eventHTML(event, ctx)).join('');
    return html ? `<section class="da-day" data-da-day="${esc(day)}"><h3><time datetime="${esc(day)}">${esc(label.date)}</time><span>${esc(label.weekday)}</span></h3>${html}</section>` : '';
  });
  if (value?.more) blocks.push(`<p class="da-more">${esc(t.more)}</p>`);
  if (value?.released) {
    const label = dayLabel(value.released, locale);
    blocks.push(`<section class="da-day" data-da-day="${esc(value.released)}"><h3><time datetime="${esc(value.released)}">${esc(label.date)}</time><span>${esc(kind === 'book' ? t.releasedBook : t.releasedGame)}</span></h3><article class="da-release" data-da-event="released"${cover ? ` style="--da-cover:url(&quot;${esc(cover)}&quot;)"` : ''}><span class="da-ico">${svg('released')}</span><div class="da-body"><h4>${esc(label.date)}</h4><p class="da-meta">${esc(kind === 'book' ? t.releasedBook : t.releasedGame)}</p></div></article></section>`);
  }
  return blocks.join('');
}

function reviewHTML(marks, ctx) {
  const { esc, locale, meta } = ctx, t = activityWords(locale), review = marks?.review;
  return `<header><h3>${esc(t.review)}</h3>${meta ? `<span class="da-card-meta">${esc(meta)}</span>` : ''}</header>
    ${review ? `<p class="da-review-text">${esc(review.text)}</p><button type="button" class="da-button" data-da-edit-review>${esc(t.editReview)}</button>`
      : `<p class="da-hint">${esc(t.reviewHint)}</p><button type="button" class="da-button" data-da-edit-review>${svg('plus')}${esc(t.writeReview)}</button>`}`;
}

function notesHTML(marks, ctx) {
  const { esc, locale } = ctx, t = activityWords(locale), notes = marks?.notes || [];
  return `<header><h3>${esc(t.notes)}</h3><span class="da-card-meta">${esc(t.notesCount(notes.length))}</span></header>
    ${notes.length ? `<ul class="da-notes">${notes.map(note => `<li data-da-note="${note.id}"><p>${esc(note.text)}</p><footer><time>${esc(shortDate(note.at, locale))}</time><button type="button" class="da-link" data-da-remove-note="${note.id}">${esc(t.remove)}</button></footer></li>`).join('')}</ul>` : `<p class="da-hint">${esc(t.notesHint)}</p>`}
    <button type="button" class="da-button" data-da-add-note>${svg('plus')}${esc(t.addNote)}</button>`;
}

function editorHTML({ esc, value = '', placeholder, max, t }) {
  return `<form class="da-editor" data-da-editor><textarea rows="4" maxlength="${max}" placeholder="${esc(placeholder)}">${esc(value)}</textarea><div><button type="button" class="da-link" data-da-cancel>${esc(t.cancel)}</button><button type="submit" class="da-button da-save">${esc(t.save)}</button></div></form>`;
}

function shotsHTML(shots, ctx) {
  const { esc, locale } = ctx, t = activityWords(locale), scenes = (shots?.scenes || []).slice(0, 3);
  return `<header><h3>${esc(t.shots)}</h3><span class="da-card-meta">${esc(t.shotsCount(shots?.count || 0))}</span></header>
    <div class="da-shots">${[0, 1, 2].map(i => scenes[i] ? `<button type="button" class="da-shot" data-da-scene="${esc(scenes[i])}" data-da-open-sentences aria-label="${esc(t.openSentences)}"></button>` : '<span class="da-shot is-empty"></span>').join('')}</div>
    ${shots?.count ? `<button type="button" class="da-link" data-da-open-sentences>${esc(t.openSentences)}</button>` : `<p class="da-hint">${esc(t.shotsHint)}</p>`}`;
}

/* the tab's frame: the feed, and the right column (review, notes, pictures, then `aside`: the page's own cards) */
export function activityHTML({ esc, locale, aside = '', shots = null }) {
  const t = activityWords(locale);
  return `<div class="da-frame" data-da><div class="da"><div class="da-feed" data-da-feed aria-busy="true"><p class="da-empty">${esc(t.loading)}</p></div><aside class="da-aside"><section class="da-card" data-da-review></section><section class="da-card" data-da-notes></section>${shots ? '<section class="da-card" data-da-shots></section>' : ''}<div class="da-slot" data-dev-slot></div>${aside}</aside></div></div>`;
}

/* mountActivity(host, …) fills the frame and returns its cleanup.
   sceneURL(file) → Promise<data URL> of a kept game picture; onSentences opens the page's sentence list. */
export function mountActivity(host, { api, kind, id, community = false, locale = 'zh', esc, toast, title = '', cover = '', chapters = 0, meta = '', shots = null, sceneURL, onSentences, isCurrent = () => true }) {
  const root = host.querySelector('[data-da]'), t = activityWords(locale);
  if (!root) return () => {};
  let alive = true, marks = { review: null, notes: [] };
  const live = () => alive && isCurrent() && root.isConnected;
  const ctx = { esc, locale, kind, title, cover, chapters, meta };
  const feed = root.querySelector('[data-da-feed]'), review = root.querySelector('[data-da-review]'), notes = root.querySelector('[data-da-notes]'), shotCard = root.querySelector('[data-da-shots]');

  const paintScenes = scope => {
    if (!sceneURL) return;
    scope.querySelectorAll('[data-da-scene]').forEach(node => {
      if (node.dataset.daLoaded) return;
      node.dataset.daLoaded = '1';
      sceneURL(node.dataset.daScene).then(url => { if (live()) node.style.backgroundImage = `url("${url}")`; }).catch(() => node.classList.add('is-missing'));
    });
  };
  const paintReview = () => { review.innerHTML = reviewHTML(marks, ctx); };
  const paintNotes = () => { notes.innerHTML = notesHTML(marks, ctx); };
  const paintShots = () => { if (shotCard) { shotCard.innerHTML = shotsHTML(shots, ctx); paintScenes(shotCard); } };
  paintReview(); paintNotes(); paintShots();

  /* an editor in place of a card's button; resolves with the text, or null when cancelled */
  const edit = (card, { value, placeholder, max, save }) => {
    const anchor = card.querySelector('[data-da-edit-review],[data-da-add-note]');
    const holder = document.createElement('div');
    holder.innerHTML = editorHTML({ esc, value, placeholder, max, t });
    const form = holder.firstElementChild, area = form.querySelector('textarea');
    anchor?.replaceWith(form);
    card.querySelector('.da-review-text')?.setAttribute('hidden', '');
    area.focus();
    area.setSelectionRange(area.value.length, area.value.length);
    form.querySelector('[data-da-cancel]').onclick = () => { if (card === review) paintReview(); else paintNotes(); };
    form.onsubmit = async event => {
      event.preventDefault();
      const button = form.querySelector('.da-save');
      button.disabled = true;
      try { marks = await save(area.value); if (live()) { paintReview(); paintNotes(); } }
      catch { if (live()) { button.disabled = false; toast?.(t.saveFailed); } }
    };
    area.onkeydown = event => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) form.requestSubmit(); if (event.key === 'Escape') { event.stopPropagation(); form.querySelector('[data-da-cancel]').click(); } };
  };

  root.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target || !root.contains(target)) return;
    if (target.matches('[data-da-edit-review]')) edit(review, { value: marks.review?.text || '', placeholder: t.reviewPlaceholder, max: 4000, save: text => api('library_review_set', { kind, id, text }) });
    else if (target.matches('[data-da-add-note]')) edit(notes, { value: '', placeholder: t.notePlaceholder, max: 2000, save: text => api('library_note_add', { kind, id, text }) });
    else if (target.matches('[data-da-remove-note]')) {
      /* a note goes in two clicks: the first turns the link into 「确认删除」 */
      if (!target.dataset.daArmed) { target.dataset.daArmed = '1'; target.textContent = t.confirmRemove; setTimeout(() => { if (target.isConnected) { delete target.dataset.daArmed; target.textContent = t.remove; } }, 3000); return; }
      api('library_note_delete', { kind, id, note: Number(target.dataset.daRemoveNote) }).then(next => { marks = next; if (live()) paintNotes(); }).catch(() => { if (live()) toast?.(t.saveFailed); });
    } else if (target.matches('[data-da-open-sentences]')) onSentences?.();
  });

  Promise.resolve().then(() => api('library_marks', { kind, id })).then(value => { if (!live() || !value) return; marks = value; if (!root.querySelector('[data-da-editor]')) { paintReview(); paintNotes(); } }).catch(() => {});
  Promise.resolve().then(() => api('detail_activity', { kind, id, locale, community })).then(value => {
    if (!live()) return;
    feed.innerHTML = community ? communityFeed(value,ctx) : activityFeedHTML(value, { ...ctx, chapters: value?.chapters || chapters });
    feed.removeAttribute('aria-busy');
    if (community) {
      for (const b of feed.querySelectorAll('[data-da-news]')) b.onclick = () => api('open_source',{url:b.dataset.daNews}).catch(()=>toast?.(t.failed));
    } else paintScenes(feed);
  }).catch(() => { if (live()) { feed.innerHTML = `<p class="da-empty">${esc(t.failed)}</p>`; feed.removeAttribute('aria-busy'); } });

  return () => { alive = false; };
}
