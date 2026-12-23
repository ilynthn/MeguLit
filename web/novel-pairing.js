// SPDX-License-Identifier: GPL-3.0-or-later
import { matchesBookSearch, searchTerms } from './book-search.js';

const words = {
  zh: { pair: '与另一本配对', unpair: '取消配对', search: '搜索库里的书名或作者', empty: '没有可配对的版本', failed: '未能更新配对，请重试', loadFailed: '未能读取库，请重试' },
  ja: { pair: '別の本とペアにする', unpair: 'ペアを解除', search: 'ライブラリの書名・著者を検索', empty: 'ペアにできる本がありません', failed: 'ペアを保存できませんでした。もう一度お試しください', loadFailed: 'ライブラリを読み込めませんでした。もう一度お試しください' },
  en: { pair: 'Pair with another book', unpair: 'Unpair', search: 'Search your library by title or author', empty: 'No matching editions', failed: 'Could not save the pairing. Try again.', loadFailed: 'Could not load the library. Try again.' }
};

export function pairingMenu(detail, locale) {
  if (!detail?.canPair) return '';
  const w = words[locale] || words.zh;
  return `<div class="nv-pair-actions">
    <button type="button" class="text-button" data-nv-pair aria-expanded="false">${w.pair}</button>
    ${detail.editions.length > 1 ? `<button type="button" class="text-button" data-nv-unpair>${w.unpair}</button>` : ''}
    </div>
    <div class="nv-pair-picker" hidden>
      <input type="search" data-nv-pair-query aria-label="${w.search}" placeholder="${w.search}" autocomplete="off">
      <div class="nv-pair-results"></div>
    </div>`;
}

export function bindPairing(view, { id, api, locale, esc, toast, onChange }) {
  const w = words[locale] || words.zh;
  let saving = false;
  async function choose(menu, toggle) {
    const picker = menu.querySelector('.nv-pair-picker');
    if (!picker.hidden) {
      picker.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
      return;
    }
    toggle.disabled = true;
    try {
      const { books } = await api('novel_edition_candidates', { id });
      if (!menu.open || !menu.isConnected) return;
      const input = picker.querySelector('input');
      const results = picker.querySelector('.nv-pair-results');
      input.value = '';
      input.oninput = () => {
        const terms = searchTerms(input.value);
        results.innerHTML = books.filter(book => matchesBookSearch(book, terms)).map(book =>
          `<button type="button" data-nv-partner="${esc(book.id)}"><span>${esc(book.title)}</span>
            <small>${esc([book.author, book.languages, book.format.toUpperCase()].filter(Boolean).join(' · '))}</small></button>`
        ).join('') || `<p role="status">${w.empty}</p>`;
        results.scrollTop = 0;
      };
      input.oninput();
      toggle.setAttribute('aria-expanded', 'true');
      picker.hidden = false;
      input.focus();
    } catch { toast(w.loadFailed); }
    finally { toggle.disabled = false; }
  }
  // 更新评分会重建菜单，事件委托给始终在场的资料栏
  view.addEventListener('click', async event => {
    const button = event.target.closest('[data-nv-pair], [data-nv-unpair], [data-nv-partner]');
    if (!button) return;
    const menu = button.closest('details');
    if (button.hasAttribute('data-nv-pair')) return choose(menu, button);
    if (saving) return;
    saving = true;
    try {
      await api('novel_edition_pair', { id, partnerId: button.dataset.nvPartner ?? null });
      menu.open = false;
      onChange();
    } catch { toast(w.failed); }
    finally { saving = false; }
  });
}
