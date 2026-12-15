// SPDX-License-Identifier: GPL-3.0-or-later
// The download buttons open a small panel right under themselves: Windows 11, or macOS for Apple silicon / Intel.
// The visitor's own system is marked (and focused first); on a Mac the chip is read from the browser when it says.
// The panel lives at the end of <body> so the hero's clipped edges cannot cut it off; Tab out of it, Esc or a click
// anywhere else closes it and hands focus back to the button.
import { detectOs, formatSize, macArch, macDownloads } from './core.mjs';

const svgNs = 'http://www.w3.org/2000/svg';
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v; else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter(k => k != null && k !== false));
  return el;
}
function arrow() {
  const s = document.createElementNS(svgNs, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', '14'); s.setAttribute('height', '14'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(svgNs, 'path');
  p.setAttribute('d', 'M7 17 17 7m0 0H9m8 0v8');
  s.append(p);
  return s;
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

/* buttons: the .js-download anchors (they keep their href, so the page still downloads without scripts).
   t(key): the current language's strings. */
export function downloadPicker(buttons, t) {
  const os = detectOs(navigator);
  let arch = null, data = { version: '', win: null, release: null };
  let openBtn = null;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.documentElement.dataset.os = os;

  const panels = buttons.map((btn, i) => {
    const p = h('div', { class: `plat plat--${btn.dataset.plat || 'card'}`, id: `plat-${i}`, hidden: true });
    document.body.append(p);
    btn.setAttribute('role', 'button');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', p.id);
    btn.addEventListener('click', e => { e.preventDefault(); openBtn === btn ? close(true) : open(btn); });
    btn.addEventListener('keydown', e => {
      if (e.key === ' ') { e.preventDefault(); btn.click(); }
      if (e.key === 'ArrowDown' && openBtn !== btn) { e.preventDefault(); open(btn); }
    });
    p.addEventListener('keydown', e => onKey(e, btn, p));
    p.addEventListener('click', e => { if (e.target.closest('a[href]')) setTimeout(() => close(false), 0); });
    return p;
  });

  function render(p) {
    const mac = macDownloads(data.release), macOk = Boolean(mac.arm64 || mac.intel);
    const tag = (text, cls = '') => h('span', { class: `pr-tag ${cls}`.trim() }, text);
    const head = h('p', { class: 'plat-head' }, h('span', {}, t('platPick')), h('span', { class: 'ph-v' }, data.version ? 'v' + data.version : ''));
    const win = h('a', { class: `plat-row plat-win${os === 'windows' ? ' is-yours' : ''}`, href: data.win?.url || buttonsHref(), rel: 'noopener', 'data-os': 'windows' },
      h('span', { class: 'pr-title' }, h('span', { class: 'pr-os' }, 'Windows 11'), os === 'windows' && tag(t('platYours'))),
      h('span', { class: 'pr-size' }, formatSize(data.win?.size) || ''),
      h('span', { class: 'pr-sub' }, t('platWinSub')));
    const cell = (key, name, sub) => {
      const b = mac[key], rec = os === 'mac' && arch === key && b;
      const kids = [h('span', { class: 'pc-top' }, h('b', {}, name), rec && tag(t('platRec'), 'is-rec')), h('span', { class: 'pc-sub' }, sub),
        h('span', { class: 'pc-size' }, b ? formatSize(b.size) : t('platOff'))];
      return b ? h('a', { class: `pm-cell${rec ? ' is-rec' : ''}`, href: b.url, rel: 'noopener', download: b.name || null, 'data-arch': key }, kids)
        : h('span', { class: 'pm-cell', 'aria-disabled': 'true', 'data-arch': key }, kids);
    };
    const macId = `${p.id}-mac`;
    const macBox = h('div', { class: `plat-row plat-mac${os === 'mac' ? ' is-yours' : ''}${macOk ? '' : ' is-off'}`, role: 'group', 'aria-labelledby': macId, 'data-os': 'mac' },
      h('span', { class: 'pr-title' }, h('span', { class: 'pr-os', id: macId }, 'macOS'), os === 'mac' && tag(t('platYours'))),
      h('span', { class: 'pr-sub' }, macOk ? t('platMacSub') : t('platMacNone')),
      h('span', { class: 'pm-arch' }, cell('arm64', t('platArm'), t('platArmSub')), cell('intel', 'Intel', t('platIntelSub'))),
      macOk && os !== 'windows' && !(os === 'mac' && arch && mac[arch]) && h('span', { class: 'pm-hint' }, t('platHint')),
      macOk && mac.install && h('a', { class: 'pm-help', href: mac.install, rel: 'noopener', target: '_blank' }, t('platInstall'), arrow()));
    p.replaceChildren(head, win, macBox);
  }
  const buttonsHref = () => buttons[0]?.getAttribute('href') || 'https://github.com/ilynthn/MeguLit/releases/latest';

  function place(btn, p) {
    const r = btn.getBoundingClientRect(), vw = document.documentElement.clientWidth, edge = 12;
    const base = p.offsetParent ? p.offsetParent.getBoundingClientRect() : { left: -scrollX, top: -scrollY };
    const width = Math.min(Math.max(r.width, 352), vw - edge * 2);
    const left = Math.min(Math.max(r.left, edge), vw - edge - width);
    p.style.width = `${width}px`;
    p.style.left = `${left - base.left}px`;
    p.style.top = `${r.bottom + 8 - base.top}px`;
  }
  const focusables = p => [...p.querySelectorAll('a[href]')];
  function first(p) {
    const pick = os === 'mac' ? p.querySelector('.pm-cell.is-rec') || p.querySelector('.plat-mac a[href]') : null;
    return pick || p.querySelector('.plat-win');
  }

  function open(btn) {
    if (openBtn) close(false);
    const p = panels[buttons.indexOf(btn)];
    render(p);
    p.hidden = false;
    place(btn, p);
    openBtn = btn;
    btn.setAttribute('aria-expanded', 'true');
    first(p)?.focus({ preventScroll: true });
    const r = p.getBoundingClientRect();
    if (r.bottom > innerHeight || r.top < 0) p.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
  }
  function close(focusBack) {
    if (!openBtn) return;
    const btn = openBtn, p = panels[buttons.indexOf(btn)];
    p.hidden = true;
    openBtn = null;
    btn.setAttribute('aria-expanded', 'false');
    if (focusBack) btn.focus({ preventScroll: true });
  }
  function onKey(e, btn, p) {
    const list = focusables(p), i = list.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); close(true); return; }
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (step) { e.preventDefault(); list[(i + step + list.length) % list.length]?.focus(); return; }
    if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); list[e.key === 'Home' ? 0 : list.length - 1]?.focus(); return; }
    if (e.key === 'Tab' && ((e.shiftKey && i <= 0) || (!e.shiftKey && i === list.length - 1))) { e.preventDefault(); close(true); }
  }

  document.addEventListener('pointerdown', e => {
    if (!openBtn) return;
    if (e.target.closest?.('.plat') || openBtn.contains(e.target)) return;
    close(false);
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && openBtn) close(true); });
  addEventListener('resize', () => { if (openBtn) place(openBtn, panels[buttons.indexOf(openBtn)]); });

  if (os === 'mac') readArch().then(a => { arch = a; if (openBtn) render(panels[buttons.indexOf(openBtn)]); });

  return {
    update(next) { data = { ...data, ...next }; if (openBtn) { const p = panels[buttons.indexOf(openBtn)]; const had = p.contains(document.activeElement); render(p); if (had) first(p)?.focus({ preventScroll: true }); } },
    rerender() { this.update({}); },
  };
}
