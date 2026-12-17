// SPDX-License-Identifier: GPL-3.0-or-later
// The download section: one card per build (Windows 11 / 10, macOS on Apple silicon, macOS on Intel), each with its file,
// size, SHA-256 and what it needs. The visitor's own build is chosen when the page opens (on a Mac, the chip the browser
// reports; Apple silicon when it does not say) and stands out; any card can be chosen by click or the arrow keys, and the
// install steps under the cards follow the chosen one. The hero's size line shows the visitor's own build. The release
// data is app.js's (fillRelease), passed in through update(); without macOS builds in it the Mac cards point to GitHub.
import { detectOs, formatDate, formatSize, macArch, macDownloads } from './core.mjs';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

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

const text = (tag, s) => { const n = document.createElement(tag); n.textContent = s; return n; };

/* root: the #download section. t(key): the current language's dynamic strings (I18N.dyn). lang(): 'zh' | 'ja' | 'en'. */
export function downloadCards(root, t, lang) {
  const update = () => {};
  const cards = root ? $$('.pc', root) : [];
  if (!cards.length) return { update, rerender: update };
  const os = detectOs(navigator);
  document.documentElement.dataset.os = os;
  // the visitor's own build; on a Mac whose chip cannot be told, Apple silicon (every Mac since 2020)
  let own = os === 'mac' ? 'arm64' : 'win', chosen = own, chipKnown = os !== 'mac';
  let release = null, win = null;

  function build(p) {
    if (!release) return null;
    if (p === 'win') return win?.name ? win : null;
    const m = macDownloads(release)[p];
    if (!m) return null;
    const gh = release.tag ? [{ id: 'github', url: `https://github.com/ilynthn/MeguLit/releases/download/${release.tag}/${m.name}` }] : [];
    return { ...m, alt: gh };
  }

  function render() {
    const l = lang();
    if (release) $('.js-dl3-ver', root).textContent = t('dlVer').replace('{v}', release.label).replace('{d}', formatDate(release.published, l));
    for (const card of cards) {
      const p = card.dataset.plat, b = build(p), on = p === chosen;
      card.setAttribute('aria-checked', String(on));
      card.tabIndex = on ? 0 : -1;
      card.toggleAttribute('data-own', p === own);
      card.classList.toggle('missing', Boolean(release) && !b);
      $('.js-pc-file', card).textContent = b?.name || '—';
      $('.js-pc-size', card).textContent = b ? formatSize(b.size, l) : '—';
      $('.js-pc-sha', card).textContent = b?.sha256 || '—';
      $('.js-pc-req', card).textContent = t({ win: 'dlWinReq', arm64: 'dlArmReq', intel: 'dlIntelReq' }[p]);
      if (release && !b) $('.js-pc-label', card).textContent = t(p === 'win' ? 'releasePageNote' : 'dlMissing');
      if (b) $('.js-pc-get', card).href = b.url;
      else if (release) $('.js-pc-get', card).href = release.page || 'https://github.com/ilynthn/MeguLit/releases/latest';
    }
    // under the cards: how to install the chosen build, the full macOS guide, the other places to get it
    const mac = chosen !== 'win', b = build(chosen), install = macDownloads(release).install;
    $('.js-dl3-install-t', root).textContent = t(mac ? 'dlInstallMac' : 'dlInstallWin');
    $('.js-dl3-steps', root).replaceChildren(...t(mac ? 'dlMacSteps' : 'dlWinSteps').map(s => text('li', s)));
    const more = $('.js-dl3-more', root);
    more.hidden = !(mac && install);
    if (install) { more.href = install; more.textContent = t('dlMacMore'); }
    const hint = $('.js-dl3-hint', root);
    hint.hidden = !(mac && os === 'mac' && !chipKnown);
    hint.textContent = t('platHint');
    const alt = (b?.alt || []).map(s => { const a = text('a', s.id === 'proxy' ? `${t('proxy')} ${s.host}` : t(s.id)); a.href = s.url; a.rel = 'noopener'; return a; });
    $('.js-dl3-alt', root).replaceChildren(...(alt.length ? [text('span', t('dlAlt')), ...alt] : []));
    // the hero keeps its look; the size it shows is the visitor's own build
    const mine = build(own);
    for (const el of $$('.js-size')) if (!root.contains(el)) el.textContent = mine ? formatSize(mine.size, l) : '—';
  }

  const choose = (card, focus) => {
    chosen = card.dataset.plat;
    render();
    if (focus) card.focus();
  };
  for (const card of cards) {
    card.addEventListener('click', e => { if (!e.target.closest('.pc-get')) choose(card, false); });
    card.addEventListener('keydown', e => {
      if (e.target !== card) return;
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); choose(card, false); }
      else if (step) { e.preventDefault(); choose(cards[(cards.indexOf(card) + step + cards.length) % cards.length], true); }
    });
  }
  if (os === 'mac') readArch().then(a => {
    if (!a) return;
    chipKnown = true;
    if (chosen === own) chosen = a;
    own = a;
    render();
  });
  render();

  return {
    /* next: { release, win: { name, size, sha256, url, alt } } with win's links already in the order the page tries them */
    update(next) {
      ({ release, win } = { release, win, ...next });
      render();
    },
    rerender: render,
  };
}
