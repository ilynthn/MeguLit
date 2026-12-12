// SPDX-License-Identifier: GPL-3.0-or-later
import { historyMessages } from './history-i18n.js';

function groupSessions(rows) {
  const localDay = at => new Date(at * 1000).toDateString();
  const key = row => row.kind === 'book' ? `book:${row.book_id}:${Boolean(row.bilingual)}` : 'game:' + row.game_id;
  const groups = [];
  for (const row of rows) {
    const previous = groups.at(-1);
    const end = row.kind === 'book' ? row.ended_at : row.started_at + (row.active_seconds || 0);
    if (previous && !previous.legacy && !row.legacy && key(previous) === key(row) &&
        localDay(previous.started_at) === localDay(row.started_at)) {
      previous.parts.push(row);
      previous.active_seconds += row.active_seconds || 0;
      previous.characters += row.characters || 0;
      previous.sentences += row.sentences || 0;
      if (row.xp != null) previous.xp = (previous.xp || 0) + row.xp;
      previous.first = Math.min(previous.first, row.started_at);
      previous.last = Math.max(previous.last, end);
    } else {
      groups.push({ ...row, parts: [row], active_seconds: row.active_seconds || 0, characters: row.characters || 0,
        sentences: row.sentences || 0, first: row.started_at, last: end });
    }
  }
  return groups;
}

export function historyHTML(items, { mode, locale, text, esc, icon, duration, datetime, number, games, cover, empty }) {
  const sessions = mode === 'sessions';
  if (!items.length) return empty(sessions ? text.emptyHistory : text.emptyDialogue, 'history');
  const w = historyMessages[locale] || historyMessages.zh;
  const language = { zh: 'zh-CN', ja: 'ja-JP', en: 'en-US' }[locale];
  const hm = at => new Date(at * 1000).toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' });
  const byGame = new Map(games.map(game => [game.id, game]));
  const metrics = row => {
    const values = [[text.duration, duration(row.active_seconds || 0)]];
    if (row.kind !== 'book' || row.characters) values.push([text.characters, number(row.characters || 0)]);
    if (row.kind !== 'book' || row.sentences) {
      values.push([row.kind === 'book' ? w.passages : text.sentenceCount, number(row.sentences || 0)]);
    }
    return `<dl class="history-metrics">${values.map(([label, value]) =>
      `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`;
  };

  let previous = '';
  return `<div class="history-journal">${(sessions ? groupSessions(items) : items).map(item => {
    const at = sessions ? item.started_at : item.read_at;
    const date = new Date(at * 1000);
    const day = date.toDateString();
    const heading = previous === day ? '' : `<h2 class="history-day" aria-label="${esc(date.toLocaleDateString(language))}">
      <b>${String(date.getDate()).padStart(2, '0')}</b><span>${esc(date.toLocaleDateString(language, { year: 'numeric', month: 'long' }))}</span>
      <small>${esc(date.toLocaleDateString(language, { weekday: 'long' }))}</small></h2>`;
    previous = day;
    const book = item.kind === 'book';
    const game = !book && byGame.get(item.game_id);
    const title = esc(game?.title || item.title || '—');
    const target = book && item.available ? `data-history-book="${esc(item.book_id)}"`
      : game ? `data-game="${esc(game.id)}"` : '';
    const meta = book ? item.bilingual ? w.bilingual : item.format === 'pdf' ? 'PDF' : w.book : '';
    if (sessions) {
      const count = item.parts.length;
      const elapsed = item.legacy ? w.daily : count > 1
        ? `${hm(item.first)} – ${hm(item.last)} · ${w.times(count)}`
        : book && item.last > item.first ? `${hm(item.first)} – ${hm(item.last)}` : datetime(at);
      const bookArt = book && item.available ? ` data-book-cover="${esc(item.book_id)}"` : '';
      const image = game ? cover(game, 'history-cover')
        : `<span class="history-cover"${bookArt} aria-hidden="true">${icon(book ? 'book' : 'game')}</span>`;
      /* 2026-12-12 the experience this session earned (services/xp.cjs sessionXp, its share of the day's reading) */
      const gained = !book && item.xp != null ? `<small class="xp-session">+${esc(number(item.xp))} ${esc(w.xp)}</small>` : '';
      const block = `${image}<span><strong>${title}</strong><time>${meta ? esc(meta) + ' · ' : ''}${esc(elapsed)}</time>${gained}</span>`;
      const link = target ? `<button type="button" class="history-game" ${target}>${block}</button>`
        : `<div class="history-game">${block}</div>`;
      const parts = count > 1 ? `<details class="history-parts"><summary>${esc(w.times(count))}</summary><ol>${
        item.parts.map(row => `<li><time>${esc(hm(row.started_at))}</time>${metrics(row)}</li>`).join('')}</ol></details>` : '';
      return heading + `<article class="history-session${count > 1 ? ' is-group' : ''}">${link}${metrics(item)}${parts}</article>`;
    }
    const identity = book ? '' : `data-history-id="${esc(item.id)}"`;
    const source = book && target ? `<button type="button" class="text-button" ${target}>${title}</button>` : `<span>${title}</span>`;
    const position = !book ? '' : item.format === 'pdf' ? w.page(item.page + 1) : w.chapter(item.chapter_idx + 1);
    const location = item.bilingual ? `${w.bilingual} · ${position}` : position;
    const translation = item.translation ? `<p class="dialogue-translation">${esc(item.translation)}</p>`
      : book ? '' : `<p class="dialogue-translation is-missing"><span data-history-status>${esc(w.waiting)}</span>
        <button type="button" class="history-translate-retry" data-history-retry hidden>${esc(w.retry)}</button></p>`;
    return heading + `<article class="history-dialogue" ${identity}><header>${source}<time>${location ? esc(location) + ' · ' : ''}${esc(datetime(at))}</time></header>
      <p lang="${esc(book ? item.languages || 'und' : 'ja')}" class="dialogue-source">${esc(item.text)}</p>${translation}</article>`;
  }).join('')}</div>`;
}

export function mountBookCovers(root, getCover) {
  const nodes = root.querySelectorAll('[data-book-cover]');
  if (!nodes.length) return () => {};
  let active = true;
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      void getCover(target.dataset.bookCover).then(source => {
        if (!active || !source || !target.isConnected) return;
        const image = new Image();
        image.className = target.className;
        image.classList.remove('hero-placeholder');
        image.alt = '';
        image.decoding = 'async';
        image.onload = () => { if (active) target.replaceWith(image); };
        image.src = source;
      });
    }
  });
  nodes.forEach(node => observer.observe(node));
  return () => { active = false; observer.disconnect(); };
}
