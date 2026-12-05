// SPDX-License-Identifier: GPL-3.0-or-later
/* 可复用的筛选控件，书架和统一搜索共用。店主：「这些类型啥的 都应该是集成进搜索附件的筛选控件之类的 不要一直常驻」。
   由四块组成，放在哪里由调用方决定（书架：分段放进搜索框，筛选按钮紧跟搜索框，已选条件排在搜索框下面）：
     toggle   漏斗「筛选」按钮，有已选条件时带数量角标；点开 panel
     segment  可选的轻量分段（如 全部 / 小说 / 漫画），单选
     picked   已选条件的小标签，逐个点 × 去掉，末尾「清除」；没有已选条件时整行隐藏
     panel    毛玻璃弹出面板（popover），按维度分组、多选、带计数，开着时可以连着点
   组件不持有筛选状态，也不懂数据：调用方算好每个维度的选项、计数、是否已选，交给 update(view)；
   用户点了什么由 onSelect(facet, key) 告诉调用方（清除全部时 facet === 'clear'），调用方改好状态后再 update 一次。

   createFilterBar({ esc, text, onSelect })
     esc(value)   转义 HTML
     text         { filter, done, clear, updating, picked, remove: name => string }
   返回 { toggle, segment, picked, panel, update(view), close(), hidden }（hidden 可读写，隐藏全部四块）

   view = {
     segment: { facet, label, options: [{ key, label, count, selected, disabled }] } | null,
     facets:  [{ facet, label, options: [{ key, label, count, selected }] }],  // 如 来源 / 类型 / 题材 / 语言 / 状态
     pending: false,   // 计数还在更新：数字显示为「…」，picked 行写「更新中」
     active:  false    // 有没有选中的条件（决定「清除」是否可用）
   }
   每个选项按钮带 data-nv-facet / data-nv-key / aria-pressed；样式在 novel.css 的 .nv-filter-*、.nv-kinds、.nv-chip。 */

const filterIcon = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16l-6 7.5V19l-4-2v-4.5z"/></svg>';

export function createFilterBar({ esc, text, onSelect }) {
  const make = (tag, className) => Object.assign(document.createElement(tag), { className });
  const toggle = make('button', 'nv-filter-toggle');
  toggle.type = 'button';
  toggle.dataset.nvFilterToggle = '';
  const segment = make('div', 'nv-kinds');
  segment.setAttribute('role', 'group');
  const picked = make('div', 'nv-filter-picked');
  picked.setAttribute('role', 'group');
  picked.setAttribute('aria-label', text.picked);
  const panel = make('div', 'nv-filter-panel');
  panel.id = 'nv-filter-panel-' + Math.random().toString(36).slice(2);
  panel.popover = 'auto';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', text.filter);
  toggle.setAttribute('popovertarget', panel.id);
  toggle.setAttribute('aria-haspopup', 'dialog');
  const parts = [toggle, segment, picked, panel];
  let view = { segment: null, facets: [], pending: false, active: false };
  let hidden = false;

  const count = item => `<small>${view.pending ? '…' : item.count}</small>`;
  const attrs = (facet, item) => `data-nv-facet="${esc(facet)}" data-nv-key="${esc(item.key)}"`;
  const chip = facet => item => `<button type="button" class="nv-chip" ${attrs(facet, item)} aria-pressed="${Boolean(item.selected)}">${esc(item.label)}${count(item)}</button>`;
  const group = ({ facet, label, options }) => options.length ? `<section class="nv-filter-group" role="group" aria-label="${esc(label)}">
    <h3>${esc(label)}</h3><div class="nv-filter-chips">${options.map(chip(facet)).join('')}</div></section>` : '';
  const isOpen = () => panel.matches(':popover-open');

  function placePanel() {
    if (!isOpen()) return;
    const bounds = toggle.getBoundingClientRect();
    const left = Math.max(8, Math.min(bounds.left, innerWidth - panel.offsetWidth - 8));
    const top = Math.max(8, Math.min(bounds.bottom + 8, innerHeight - panel.offsetHeight - 8));
    Object.assign(panel.style, { left: left + 'px', top: top + 'px' });
  }

  function draw() {
    const active = document.activeElement;
    const focusedPart = parts.find(part => part !== toggle && part.contains(active));
    const focused = focusedPart ? { ...active.dataset } : null;
    const all = view.facets.flatMap(({ facet, options }) => options.map(item => ({ facet, item })));
    const chosen = all.filter(({ item }) => item.selected);
    toggle.innerHTML = `${filterIcon}<span>${esc(text.filter)}</span>${chosen.length ? `<small class="nv-filter-badge">${chosen.length}</small>` : ''}`;
    toggle.toggleAttribute('data-active', chosen.length > 0);
    toggle.setAttribute('aria-expanded', String(isOpen()));
    toggle.hidden = hidden || !all.length;
    const primary = view.segment;
    segment.setAttribute('aria-label', primary?.label || '');
    segment.innerHTML = primary ? primary.options.map(item =>
      `<button type="button" class="nv-tool" ${attrs(primary.facet, item)} aria-pressed="${Boolean(item.selected)}"${item.disabled ? ' disabled' : ''}>${esc(item.label)}${count(item)}</button>`).join('') : '';
    segment.hidden = hidden || !primary;
    picked.innerHTML = chosen.map(({ facet, item }) =>
      `<button type="button" class="nv-chip nv-chip-picked" ${attrs(facet, item)} aria-pressed="true" aria-label="${esc(text.remove(item.label))}">${
        esc(item.label)}<span class="nv-chip-x" aria-hidden="true">×</span></button>`).join('') +
      (view.pending && view.active ? `<span class="nv-cat-status" role="status">${esc(text.updating)}</span>` : '') +
      (view.active ? `<button type="button" class="nv-cat-clear" data-nv-facet="clear" data-nv-key="">${esc(text.clear)}</button>` : '');
    picked.hidden = hidden || !view.active;
    panel.innerHTML = `<div class="nv-filter-groups">${view.facets.map(group).join('')}</div>
      ${view.pending ? `<p class="nv-cat-status" role="status">${esc(text.updating)}</p>` : ''}
      <footer><button type="button" class="nv-cat-clear" data-nv-facet="clear" data-nv-key=""${view.active ? '' : ' disabled'}>${esc(text.clear)}</button>
        <button type="button" class="nv-filter-done" data-nv-filter-done>${esc(text.done)}</button></footer>`;
    if ((hidden || !all.length) && isOpen()) panel.hidePopover();
    placePanel();
    if (focused?.nvFacet) {
      (focusedPart.querySelector(`[data-nv-facet="${focused.nvFacet}"][data-nv-key="${CSS.escape(focused.nvKey || '')}"]`) ||
        (focusedPart === panel ? panel.querySelector('[data-nv-filter-done]') : toggle))?.focus({ preventScroll: true });
    }
  }

  function close() { if (isOpen()) panel.hidePopover(); }
  panel.addEventListener('toggle', event => {
    toggle.setAttribute('aria-expanded', String(event.newState === 'open'));
    if (event.newState === 'open') placePanel();
  });
  const handle = event => {
    const button = event.target.closest('button[data-nv-facet], [data-nv-filter-done]');
    if (!button) return;
    if (button.dataset.nvFilterDone !== undefined) { close(); toggle.focus(); return; }
    onSelect(button.dataset.nvFacet, button.dataset.nvKey);
  };
  for (const part of [segment, picked, panel]) part.addEventListener('click', handle);
  /* 面板里的滚轮只滚面板：不冒泡给页面上的滚轮手势（书架流用滚轮翻书） */
  panel.addEventListener('wheel', event => event.stopPropagation(), { passive: true });
  draw();

  return {
    toggle, segment, picked, panel, close,
    get hidden() { return hidden; },
    set hidden(value) {
      hidden = Boolean(value);
      draw();
    },
    update(next) {
      view = { segment: null, facets: [], pending: false, active: false, ...next };
      draw();
    }
  };
}
