// SPDX-License-Identifier: GPL-3.0-or-later
/* 详情页「作品资料」里的 Bangumi：这部对着哪个条目、我的评分，都能当场改。没连接 Bangumi 时什么都不显示。
   游戏（game-detail.js）和小说漫画（novel-online.js）用同一份。 */
import { bangumiWords, bangumiError, fill, mountEntrySearch, openSubject } from './bangumi-sync.js';

const more = {
  zh: { entry: 'Bangumi', rating: '我的评分', unrated: '没打分', change: '更改', none: '没找到对应的条目', find: '自己找', off: '不同步', on: '继续同步', series: '整个系列' },
  en: { entry: 'Bangumi', rating: 'My rating', unrated: 'Not rated', change: 'Change', none: 'No matching entry', find: 'Find it', off: 'Not synced', on: 'Sync again', series: 'Whole series' },
  ja: { entry: 'Bangumi', rating: '自分の評価', unrated: '未評価', change: '変更', none: '対応する項目が見つかりません', find: '自分で探す', off: '同期しない', on: '同期を再開', series: 'シリーズ全体' }
};

export async function mountBangumiRow({ host, api, item, title, locale, esc, toast, isCurrent = () => true }) {
  let entry = await api('bangumi_entry', { item });
  if (!entry?.connected || !isCurrent() || !host.isConnected) return;
  const t = { ...bangumiWords(locale), ...(more[locale] || more.zh) };
  const box = document.createElement('div');
  box.dataset.bangumi = '';
  host.append(box);
  function render() {
    const link = entry.id ? `<button type="button" class="detail-engine-link" data-open lang="ja">${esc(entry.title)}</button>${entry.series ? `<small>${esc(t.series)}</small>` : ''}`
      : entry.unsure ? `<span>${esc(fill(t.maybe, { title: entry.candidate.title }))}</span>` : `<span>${esc(t.none)}</span>`;
    const tools = [entry.unsure ? ['yes', t.yes] : null, ['find', entry.id ? t.change : entry.unsure ? t.other : t.find], entry.id ? ['skip', entry.skipped ? t.on : t.skip] : null].filter(Boolean);
    box.innerHTML = `<div class="detail-info-row"><span>${esc(t.entry)}</span><span class="bgm-entry">${link}${entry.skipped ? `<small>${esc(t.off)}</small>` : ''}<span class="bgm-tools">${tools.map(([key, label]) => `<button type="button" class="text-button" data-act="${key}">${esc(label)}</button>`).join('')}</span></span></div><div class="bgm-finder" hidden></div>
      <label class="detail-info-row"><span>${esc(t.rating)}</span><span><select data-rate><option value="0">${esc(t.unrated)}</option>${[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(n => `<option value="${n}" ${entry.rate === n ? 'selected' : ''}>${n}</option>`).join('')}</select></span></label>`;
  }
  const run = async work => { try { entry = await work(); render(); } catch (error) { toast(bangumiError(t, error)); render(); } };
  box.addEventListener('click', event => {
    if (event.target.closest('[data-open]')) return void openSubject(api, entry.id).catch(() => {});
    const act = event.target.closest('[data-act]')?.dataset.act;
    if (act === 'yes') run(() => api('bangumi_bind', { item, id: entry.candidate.id }));
    if (act === 'skip') run(() => api('bangumi_skip', { item, on: !entry.skipped }));
    if (act === 'find') {
      const finder = box.querySelector('.bgm-finder');
      finder.hidden = !finder.hidden;
      if (!finder.hidden) mountEntrySearch(finder, { api, locale, esc, item, query: title, onPicked: next => { entry = next; render(); } });
    }
  });
  box.addEventListener('change', event => {
    if (event.target.matches('[data-rate]')) run(() => api('bangumi_rate', { item, rate: Number(event.target.value) }));
  });
  render();
}
