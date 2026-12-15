// SPDX-License-Identifier: GPL-3.0-or-later
// The download section's button opens its own list of builds underneath: Windows 11 / 10, macOS on Apple silicon, macOS
// on Intel. One light "recommended" note marks the visitor's own system (on a Mac, the chip when the browser tells it).
// Esc, a click elsewhere or focus leaving closes the list. The hero button only scrolls down to this section.
import { detectOs, formatSize, macArch, macDownloads } from './core.mjs';

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v; else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter(k => k != null && k !== false && k !== ''));
  return el;
}

async function readArch() {
  try {
    const v = await navigator.userAgentData?.getHighEntropyValues?.(['architecture']);
    const a = macArch({ architecture: v?.architecture });
    if (a) return a;
  } catch {}
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const a = macArch({ renderer: gl && gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) });
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return a;
  } catch { return null; }
}

/* btn: the section's .js-download anchor (it keeps its href, so the page still downloads without scripts).
   t(key): the current language's strings. */
export function downloadPicker(btn, t) {
  const update = () => {};
  if (!btn) return { update, rerender: update };
  const os = detectOs(navigator);
  let arch = null, data = { win: null, release: null }, open = false;
  document.documentElement.dataset.os = os;

  const wrap = h('div', { class: 'dl-pick' });
  btn.before(wrap);
  const list = h('div', { class: 'plat', id: 'plat', role: 'group', 'aria-label': '' }, h('div', { class: 'plat-in' }));
  wrap.append(btn, list);
  list.inert = true;
  btn.setAttribute('role', 'button');
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', list.id);

  // the recommended build: the visitor's own; on a Mac whose chip cannot be told, Apple silicon (every Mac since 2020)
  const recommended = mac => os === 'windows' ? 'win' : os === 'mac' ? ((arch && mac[arch]) ? arch : mac.arm64 ? 'arm64' : null) : null;

  function render() {
    const mac = macDownloads(data.release), rec = recommended(mac);
    const row = (id, name, sub, build, href) => {
      const on = Boolean(href);
      const kids = [
        h('span', { class: 'po-name' }, name),
        h('span', { class: 'po-sub' }, on ? sub : t('platOff'), on && rec === id && h('span', { class: 'po-rec' }, t('platRec'))),
        on && h('span', { class: 'po-size' }, formatSize(build?.size)),
      ];
      return on ? h('a', { class: 'po', href, rel: 'noopener', 'data-build': id, 'data-rec': rec === id ? '' : null }, kids)
        : h('span', { class: 'po', 'aria-disabled': 'true', 'data-build': id }, kids);
    };
    const foot = [];
    if ((mac.arm64 || mac.intel) && os === 'mac' && !arch) foot.push(h('span', {}, t('platHint')));
    if ((mac.arm64 || mac.intel) && mac.install) foot.push(h('a', { href: mac.install, rel: 'noopener', target: '_blank' }, t('platInstall')));
    list.setAttribute('aria-label', t('platPick'));
    list.firstChild.replaceChildren(
      row('win', 'Windows 11 / 10', t('platWinSub'), data.win, data.win?.url || btn.getAttribute('href')),
      row('arm64', `macOS · ${t('platArm')}`, t('platArmSub'), mac.arm64, mac.arm64?.url),
      row('intel', 'macOS · Intel', t('platIntelSub'), mac.intel, mac.intel?.url),
      foot.length > 0 && h('p', { class: 'plat-foot' }, foot));
  }
  const links = () => [...list.querySelectorAll('a.po')];
  const first = () => list.querySelector('a.po[data-rec]') || links()[0];

  function show() {
    render();
    open = true;
    list.inert = false;
    wrap.classList.add('is-open');
    btn.setAttribute('aria-expanded', 'true');
    first()?.focus({ preventScroll: true });
  }
  function hide(focusBack) {
    if (!open) return;
    open = false;
    list.inert = true;
    wrap.classList.remove('is-open');
    btn.setAttribute('aria-expanded', 'false');
    if (focusBack) btn.focus({ preventScroll: true });
  }

  btn.addEventListener('click', e => { e.preventDefault(); open ? hide(true) : show(); });
  btn.addEventListener('keydown', e => {
    if (e.key === ' ') { e.preventDefault(); btn.click(); }
    if (e.key === 'ArrowDown' && !open) { e.preventDefault(); show(); }
  });
  list.addEventListener('keydown', e => {
    const all = links(), i = all.indexOf(document.activeElement);
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) { e.preventDefault(); all[(i + step + all.length) % all.length]?.focus(); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); all[e.key === 'Home' ? 0 : all.length - 1]?.focus(); }
  });
  list.addEventListener('click', e => { if (e.target.closest('a.po')) setTimeout(() => hide(false), 0); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && open) { e.preventDefault(); hide(true); } });
  document.addEventListener('pointerdown', e => { if (open && !wrap.contains(e.target)) hide(false); }, true);
  wrap.addEventListener('focusout', e => { if (open && e.relatedTarget && !wrap.contains(e.relatedTarget)) hide(false); });

  if (os === 'mac') readArch().then(a => { arch = a; if (open) render(); });

  return {
    update(next) {
      data = { ...data, ...next };
      if (!open) return;
      const had = list.contains(document.activeElement);
      render();
      if (had) first()?.focus({ preventScroll: true });
    },
    rerender() { this.update({}); },
  };
}
