// SPDX-License-Identifier: GPL-3.0-or-later
/* 交流的发帖窗口（talk-view.js）：新帖、带图片或句子的回复、改自己写过的。
   左边就是要发出去的全部内容：文字、句子、图片、作品名、聊到哪、标记，都能去掉；图片在点「发布」时才上传，之前什么都不发。
   右边从本机拿：收藏的句子、单词的例句、库里的作品。 */
import {talkWords, fill, icon} from './talk-words.js';
import {forumWords, TAGS} from './forum-view.js';
import {mountTray} from './forum-pictures.js';
import {paragraphHTML, fitRuby} from './daily-view.js';
import {COVER, talkError} from './talk-view.js';

const MAX = 120, LINES = 3, UNITS = ['percent', 'chapter', 'volume', 'episode', 'done'];
const UNIT_OF = { game: ['percent', 'chapter', 'done'], novel: ['chapter', 'volume', 'percent', 'done'], comic: ['chapter', 'volume', 'percent', 'done'], video: ['episode', 'done'] };
const flat = text => String(text || '').replace(/\s+/g, ' ').trim();
const size = list => [...list.join('')].length;
/* 没发出去就关掉的新帖，再打开时还在 */
let kept = null;

export function composePayload(d) {
  return { title: d.titled ? d.title.trim() : '', body: d.text.trim(), tag: d.tag || 'other', game: d.work?.title || '', engine: d.tag === 'hook' ? d.engine.trim() : '',
    ...(d.work?.id ? { work: { type: d.work.type, id: d.work.id } } : {}), ...(d.work && d.progress ? { progress: d.progress } : {}), spoiler: d.spoiler, adult: d.adult, quotes: d.quotes };
}

export function openCompose({ api, locale, esc, toast, adult = false, work = null, panel = '', text = '', reply = null, edit = null, onDone = () => {} }) {
  const w = talkWords(locale), f = forumWords(locale), isReply = !!reply || !!edit?.reply, fresh = !reply && !edit, from = edit?.post;
  const d = fresh && kept ? kept : { titled: !!from?.title, title: from?.title || '', text: from?.body ?? text, quotes: [...from?.quotes || []], work: null, progress: from?.progress || null, spoiler: from?.spoiler === true, adult: from?.adult === true, tag: from && from.tag !== 'other' ? from.tag : '', engine: from?.engine || '' };
  if (from?.game || from?.work) d.work = { title: from.game, id: from.work?.id || '', type: from.work?.type || 'game', fixed: true };
  if (work?.title) { d.work = work; d.progress = work.progress || null; }
  let side = panel === 'work' ? 'work' : 'quote', sources = null, sent = false;
  const box = document.createElement('dialog'); box.className = 'tlk-dlg';
  const tool = (id, on = false) => `<button type="button" data-do="${id}" aria-pressed="${on}">${icon(id)}${w[id]}</button>`;
  box.innerHTML = `<form class="tlk-cl" novalidate><header>${isReply ? `<b>${reply?.to ? esc(fill(w.to, { name: reply.to.author.name })) : w.reply}</b>` : `<button type="button" class="tlk-link" data-do="title">${w.addTitle}</button>`}<button type="button" class="tlk-x" data-do="close" aria-label="${w.close}">${icon('close')}</button></header>
    <div class="tlk-cscroll"><input type="text" class="tlk-title" maxlength="60" placeholder="${w.title}" aria-label="${w.title}" hidden><textarea class="tlk-write" maxlength="${isReply ? 2000 : 4000}" rows="3" placeholder="${isReply ? w.answer : w.say}" aria-label="${w.text}"></textarea>
    <div data-quotes></div><div class="forum-pics" data-forum-pics><ul class="forum-pic-list" data-pic-list></ul><input type="file" accept="image/*" multiple data-pic-input hidden></div>
    <div class="tlk-row" data-work></div><div class="tlk-row" data-marks></div>${isReply ? '' : `<div class="tlk-row" data-tags>${TAGS.filter(tag => tag !== 'other').map(tag => `<button type="button" class="tlk-chip" data-tag="${tag}">${f[tag]}</button>`).join('')}<input type="text" class="tlk-input" data-engine maxlength="24" placeholder="${w.engine}" aria-label="${w.engine}" autocomplete="off" spellcheck="false" hidden></div>`}</div>
    <p class="tlk-error" role="alert" hidden></p><footer><span class="tlk-tools">${edit ? '' : tool('picture')}${tool('quote')}${isReply || edit ? '' : tool('work')}</span><button type="submit" class="tlk-go">${edit ? w.saveEdit : reply ? w.send : w.publish}</button></footer></form>
    <aside class="tlk-pick"><label class="tlk-find">${icon('search', 16)}<input type="search" maxlength="40" autocomplete="off" spellcheck="false"></label><div class="tlk-found" tabindex="-1"></div></aside>`;
  const $ = selector => box.querySelector(selector), write = $('.tlk-write'), title = $('.tlk-title'), send = $('[type=submit]'), find = $('.tlk-find input'), error = $('.tlk-error');
  document.body.append(box);
  const tray = mountTray(box, { api, locale, toast, esc, later: true });
  const say = message => { error.textContent = message; error.hidden = !message; };
  const grow = () => { write.style.height = 'auto'; write.style.height = Math.max(84, Math.min(280, write.scrollHeight)) + 'px'; };

  /* ---- 左边 ---- */
  let quoting = 0;
  async function drawQuotes() {
    const slot = $('[data-quotes]'), mine = ++quoting;
    slot.innerHTML = d.quotes.length ? `<div class="tlk-q is-big">${d.quotes.map((line, i) => `<div class="tlk-qline"><p class="tlk-jp">${esc(line)}</p><button type="button" data-drop="${i}" aria-label="${w.drop}">${icon('close', 14)}</button></div>`).join('')}<footer><span lang="ja">${esc(d.work?.title || '')}</span><span class="tlk-num">${size(d.quotes)} / ${MAX}</span></footer></div>` : '';
    slot.querySelectorAll('[data-drop]').forEach(el => { el.onclick = () => { d.quotes.splice(Number(el.dataset.drop), 1); void drawQuotes(); drawSide(); }; });
    const lines = [...slot.querySelectorAll('.tlk-jp')].filter(line => /[ぁ-ヿ]/.test(line.textContent)); if (!lines.length) return;
    const answer = await api('forum_quotes', { language: locale, texts: lines.map(line => line.textContent) }).catch(() => null);
    if (mine !== quoting || !answer) return;
    lines.forEach((line, i) => { line.lang = 'ja'; if (answer.lines?.[i]?.tokens?.length) line.innerHTML = paragraphHTML(answer.lines[i], esc); }); fitRuby(slot);
  }
  function drawWork() {
    const slot = $('[data-work]');
    slot.hidden = isReply || !d.work; if (slot.hidden) { slot.innerHTML = ''; return; }
    const units = UNIT_OF[d.work.type] || UNITS, now = d.progress?.unit || '', options = [...new Set([...units, ...(now ? [now] : [])])];
    slot.innerHTML = `<span class="tlk-wkchip">${COVER(d.work.cover) ? `<span class="tlk-cover is-xs"><img src="${esc(d.work.cover)}" alt=""></span>` : ''}<b lang="ja">${esc(d.work.title)}</b>${d.work.fixed ? '' : `<button type="button" data-nowork aria-label="${w.drop}">${icon('close', 14)}</button>`}</span>
      <label class="tlk-sel${now ? '' : ' is-off'}"><span>${w.talkTo}</span><select aria-label="${w.talkTo}"><option value="">${w.none}</option>${options.map(unit => `<option value="${unit}"${unit === now ? ' selected' : ''}>${w.units[unit]}</option>`).join('')}</select><input type="number" min="1" max="${now === 'percent' ? 100 : 9999}" value="${d.progress?.value ?? ''}" aria-label="${w.number}"${!now || now === 'done' ? ' hidden' : ''}></label>`;
    slot.querySelector('[data-nowork]')?.addEventListener('click', () => { d.work = null; d.progress = null; drawWork(); void drawQuotes(); });
    const unit = slot.querySelector('select'), number = slot.querySelector('input');
    const read = () => { const value = Number(number.value), top = unit.value === 'percent' ? 100 : 9999; d.progress = unit.value === 'done' ? { unit: 'done' } : unit.value && Number.isInteger(value) && value >= 1 && value <= top ? { unit: unit.value, value } : null; number.hidden = !unit.value || unit.value === 'done'; number.max = top; slot.querySelector('.tlk-sel').classList.toggle('is-off', !unit.value); };
    unit.onchange = () => { number.value = ''; read(); if (!number.hidden) number.focus(); }; number.oninput = read;
  }
  function drawMarks() {
    const slot = $('[data-marks]'), list = [['spoiler', w.spoiler], ...(adult || d.adult ? [['adult', w.adult]] : [])];
    slot.innerHTML = list.map(([key, label]) => `<button type="button" class="tlk-chip" data-mark="${key}" aria-pressed="${d[key]}">${label}</button>`).join('');
    slot.querySelectorAll('[data-mark]').forEach(el => { el.onclick = () => { d[el.dataset.mark] = !d[el.dataset.mark]; drawMarks(); }; });
  }
  const drawTags = () => { box.querySelectorAll('[data-tag]').forEach(el => el.setAttribute('aria-pressed', String(el.dataset.tag === d.tag))); const engine = $('[data-engine]'); if (engine) engine.hidden = d.tag !== 'hook'; if (!isReply) write.placeholder = d.tag === 'hook' ? f.hookBodyHint : w.say; };

  /* ---- 右边 ---- */
  /* 选了句子、还没选作品：出处是哪部就先写上哪部，用户看得见也能去掉 */
  async function workFrom(source) {
    if (isReply || edit || d.work || !source.key && !source.title) return;
    const local = await api('forum_work', { key: source.key, title: source.title }).catch(() => null);
    if (d.work || !box.isConnected || !d.quotes.length) return;
    d.work = local || { title: source.title, id: '', type: 'game' }; d.progress = d.work.progress || null; drawWork(); void drawQuotes();
  }
  const toggle = row => {
    const at = d.quotes.indexOf(row.text);
    if (at >= 0) d.quotes.splice(at, 1);
    else { if (d.quotes.length >= LINES) { toast(w.threeQuotes); return; } if (size([...d.quotes, row.text]) > MAX) { toast(w.tooLong); return; } d.quotes.push(row.text); void workFrom(row); }
    void drawQuotes(); drawSide();
  };
  async function load() {
    const keyOf = (game, book) => game ? 'game:' + game : book ? /^video:/.test(book) ? book : 'book:' + book : '';
    const [saved, words] = await Promise.all([api('sentences').catch(() => []), api('vocabulary').catch(() => [])]), seen = new Set();
    const unique = list => list.filter(row => row.text && !seen.has(row.text) && seen.add(row.text));
    sources = { saved: unique((saved || []).map(row => ({ text: flat(row.text), title: row.title || '', key: keyOf(row.game_id, row.book_id) }))), words: unique((Array.isArray(words) ? words : words?.words || []).map(row => ({ text: flat(row.example_text), title: row.example_title || '', key: keyOf(row.example_game_id, row.example_book_id), word: row.spelling }))) };
    if (box.isConnected) drawSide();
  }
  let asking = 0;
  async function drawSide() {
    const slot = $('.tlk-found'), words = find.value.trim().toLowerCase(), top = slot.scrollTop;
    find.placeholder = side === 'work' ? w.findWork : w.findQuote; find.setAttribute('aria-label', find.placeholder);
    box.querySelectorAll('footer [data-do]').forEach(el => el.setAttribute('aria-pressed', String(el.dataset.do === side)));
    if (side === 'work') {
      const mine = ++asking, list = await api('forum_works', { query: words, limit: 20 }).catch(() => []); if (mine !== asking || side !== 'work') return;
      const typed = flat(find.value);
      slot.innerHTML = `<ul>${list.map((row, i) => `<li><button type="button" data-at="${i}" aria-pressed="${d.work?.key === row.key}"><span class="tlk-cover is-xs">${COVER(row.cover) ? `<img src="${esc(row.cover)}" alt="" loading="lazy">` : ''}</span><span><b lang="ja">${esc(row.title)}</b></span></button></li>`).join('')}${typed ? `<li><button type="button" data-typed>${esc(fill(w.useName, { name: typed }))}</button></li>` : ''}</ul>`;
      const pick = row => { d.work = row; d.progress = row.progress || null; drawWork(); void drawQuotes(); void drawSide(); };
      slot.querySelectorAll('[data-at]').forEach(el => { el.onclick = () => pick(list[Number(el.dataset.at)]); });
      slot.querySelector('[data-typed]')?.addEventListener('click', () => pick({ title: typed.slice(0, 120), id: '', type: 'game' })); return;
    }
    asking++;
    if (!sources) { slot.innerHTML = '<span class="spinner"></span>'; return; }
    const match = list => list.filter(row => !words || (row.text + row.title + (row.word || '')).toLowerCase().includes(words)).slice(0, 60), saved = match(sources.saved), examples = match(sources.words), rows = [...saved, ...examples];
    const html = (list, base) => `<ul>${list.map((row, i) => { const on = d.quotes.includes(row.text); return `<li><button type="button" data-at="${base + i}" aria-pressed="${on}"${!on && size([row.text]) > MAX ? ' disabled' : ''}><i>${on ? icon('ok', 14) : ''}</i><span><span class="tlk-line-text" lang="ja">${esc(row.text)}</span><small><span>${esc(row.title)}</span>${row.word ? `<span lang="ja">${esc(row.word)}</span>` : ''}</small></span></button></li>`; }).join('')}</ul>`;
    slot.innerHTML = (saved.length ? html(saved, 0) : examples.length ? '' : `<p class="tlk-none">${words ? w.emptySearch : w.noQuotes}</p>`) + (examples.length ? `<h3>${w.fromWords}</h3>${html(examples, saved.length)}` : '');
    slot.querySelectorAll('[data-at]').forEach(el => { el.onclick = () => toggle(rows[Number(el.dataset.at)]); }); slot.scrollTop = top;
  }

  const open = { title: () => { d.titled = !d.titled; title.hidden = !d.titled; $('[data-do=title]').hidden = d.titled; title.focus(); }, close: () => box.close(), picture: () => $('[data-pic-input]').click(),
    quote: () => { side = 'quote'; find.value = ''; void drawSide(); find.focus(); }, work: () => { side = 'work'; find.value = ''; void drawSide(); find.focus(); } };
  box.querySelectorAll('[data-do]').forEach(el => { el.onclick = () => open[el.dataset.do](); });
  box.querySelectorAll('[data-tag]').forEach(el => { el.onclick = () => { d.tag = d.tag === el.dataset.tag ? '' : el.dataset.tag; drawTags(); }; });
  $('[data-engine]')?.addEventListener('input', event => { d.engine = event.target.value; });
  write.oninput = () => { d.text = write.value; grow(); say(''); }; title.oninput = () => { d.title = title.value; };
  let typing = 0; find.oninput = () => { clearTimeout(typing); typing = setTimeout(drawSide, 160); };
  find.onkeydown = event => { if (event.key === 'Enter') event.preventDefault(); };
  box.querySelector('form').onsubmit = async event => {
    event.preventDefault(); if (send.disabled) return;
    if (!d.text.trim()) { say(f.BODY_REQUIRED); write.focus(); return; }
    if (d.titled && d.title.trim() && [...d.title.trim()].length < 2) { say(f.TITLE_LENGTH); title.focus(); return; }
    if (tray.busy()) { say(tray.busyText); return; }
    const label = send.textContent; send.disabled = true; send.textContent = isReply ? w.sending : w.publishing; say('');
    try {
      const images = await tray.send();
      const value = { ...composePayload(d), images };
      if (edit) await api('forum_edit', { ...value, progress: d.progress, id: edit.id, reply: edit.reply || '' });
      else if (reply) await api('forum_reply', { id: reply.id, body: value.body, images, quotes: value.quotes, spoiler: d.spoiler, adult: d.adult, replyTo: reply.replyTo || '', mention: reply.mention || '' });
      else await api('forum_post', value);
      sent = true; kept = null; if (!edit) toast(reply ? w.replied : w.posted); box.close(); onDone();
    } catch (problem) { send.disabled = false; send.textContent = label; say(talkError(problem, locale, { adult: adult && !d.adult })); }
  };
  box.addEventListener('close', () => { if (fresh && !sent) kept = d.text.trim() || d.quotes.length ? d : null; box.remove(); }, { once: true });
  write.value = d.text; title.value = d.title; title.hidden = !d.titled; if (d.titled && $('[data-do=title]')) $('[data-do=title]').hidden = true; if ($('[data-engine]')) $('[data-engine]').value = d.engine;
  drawWork(); drawMarks(); drawTags(); void drawQuotes(); void drawSide(); void load();
  box.showModal(); grow(); (panel && panel !== 'picture' ? find : write).focus(); if (panel === 'picture') open.picture();
  return box;
}
