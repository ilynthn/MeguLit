// SPDX-License-Identifier: GPL-3.0-or-later
// Pure helpers for the website (also run by validation/site-mirror.test.cjs).

export const MIRROR = 'https://dl.megulit.com';
export const GH_PROXIES = ['https://gh-proxy.com/', 'https://ghproxy.net/'];

export function installerDownload(release) {
  const setup = release?.setup;
  return setup && /^MeguLit-v\d+\.\d+\.\d+-win-x64-setup\.exe$/.test(setup.name) ? setup : null;
}

// Bring the cached site data up to date from GitHub when the mirror lacks the installer.
export function mergeGithub(snapshot, release) {
  if (release?.assets?.some(a => a?.name?.startsWith('next-MeguLit-'))) return snapshot;
  const update = release?.assets?.find(a => /^MeguLit-v\d+\.\d+\.\d+-win-x64\.zip$/.test(a.name));
  if (!update) return snapshot;
  const label = (/v?(\d+\.\d+\.\d+[a-z]?)\s*$/i.exec(release.name || '') ||
    /^v?(\d+\.\d+\.\d+[a-z]?)$/i.exec(release.tag_name || ''))?.[1]?.toLowerCase();
  if (!label) return snapshot;
  const name = update.name.replace(/\.zip$/, '-setup.exe');
  const asset = release.assets.find(a => a.name === name && a.size > 0 && /^sha256:[a-f0-9]{64}$/i.test(a.digest || ''));
  const same = snapshot?.label === label;
  return {
    label, tag: release.tag_name, published: release.published_at, page: release.html_url,
    notes: same ? snapshot.notes : null, macos: same ? snapshot.macos : undefined,
    setup: asset ? { name, size: asset.size, sha256: asset.digest.slice(7).toLowerCase(), github: asset.browser_download_url } : null,
  };
}

// Download sources in the order the site tries them: the R2 mirror, gh-proxy mirrors, then GitHub itself.
export function downloadSources(latest, mirror = MIRROR) {
  const gh = latest?.github;
  const out = [];
  if (latest?.key) out.push({ id: 'mirror', url: `${mirror}/${latest.key}` });
  else if (latest?.url) out.push({ id: 'mirror', url: latest.url });
  if (gh && /^https:\/\/github\.com\//.test(gh)) {
    for (const p of GH_PROXIES) out.push({ id: 'proxy', host: new URL(p).host, url: p + gh });
    out.push({ id: 'github', url: gh });
  }
  return out;
}

// The macOS builds in latest.json (`macos.arm64`, `macos.intel`, `macos.install`). Missing or malformed entries come
// back as null, so a release without macOS builds shows them as unavailable instead of breaking the page.
export function macDownloads(release) {
  const m = release?.macos;
  const https = u => typeof u === 'string' && /^https:\/\/[^\s]+$/.test(u);
  const build = b => (b && https(b.url) ? { name: String(b.name || ''), size: Number(b.size) || 0, sha256: String(b.sha256 || ''), url: b.url } : null);
  return { arm64: build(m?.arm64), intel: build(m?.intel), install: https(m?.install?.url) ? m.install.url : null };
}

// Which system the visitor is on: 'mac', 'windows' or 'other'. iPadOS reports itself as a Mac but has a touch screen.
export function detectOs(nav = {}) {
  const hint = String(nav.userAgentData?.platform || '').toLowerCase();
  if (hint) return hint === 'macos' ? 'mac' : hint === 'windows' ? 'windows' : 'other';
  const ua = `${nav.platform || ''} ${nav.userAgent || ''}`;
  if (/iPhone|iPad|iPod|Android/i.test(ua)) return 'other';
  if (/Mac/i.test(ua)) return (nav.maxTouchPoints || 0) > 1 ? 'other' : 'mac';
  if (/Win/i.test(ua)) return 'windows';
  return 'other';
}

// Apple silicon or Intel from the browser's architecture hint ('arm' / 'x86') or the WebGL renderer name.
// Safari reports only "Apple GPU" on both kinds, so that stays unknown (null).
export function macArch({ architecture, renderer } = {}) {
  const a = String(architecture || '').toLowerCase();
  if (a === 'arm') return 'arm64';
  if (a === 'x86') return 'intel';
  const r = String(renderer || '');
  if (/Apple M\d/i.test(r)) return 'arm64';
  if (/Intel|AMD|Radeon|NVIDIA/i.test(r)) return 'intel';
  return null;
}

export function formatSize(bytes, lang = 'zh') {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  const mb = bytes / 1048576;
  return `${mb.toFixed(1)} MB`;
}

export function formatDate(iso, lang = 'zh') {
  const d = new Date(iso || '');
  if (Number.isNaN(d.getTime())) return '';
  const locale = lang === 'ja' ? 'ja-JP' : lang === 'en' ? 'en-US' : 'zh-CN';
  return d.toLocaleDateString(locale, { year: 'numeric', month: lang === 'en' ? 'short' : 'long', day: 'numeric', timeZone: 'Asia/Shanghai' });
}

// The notes of one release as the site shows them (Markdown). The site adds its own 「only tested on the developer's machine」
// line under every release, so the one many release bodies end with is left out, and so is a heading that only names the
// language (「## 中文」 / 「## English」 at the top of the 1.4.9 and 1.4.10 bodies).
const LANG_HEADING = /^#{1,6}[ \t]*(?:中文|简体中文|English|日本語)[ \t]*(?:\n+|$)/i;
const CAVEAT = /(?:^|\n\n)[^\n]*(?:仅在开发者本地|tested only on the developer|only (?:been )?tested on the developer|開発者の手元)[^\n]*\s*$/i;
export function releaseNotes(notes, which = 'zh') {
  return String(notes?.[which] || notes?.zh || '').replace(/\r\n?/g, '\n').trim().replace(LANG_HEADING, '').replace(CAVEAT, '').trim();
}

// zh / ja / en from a saved choice or the browser languages. Simplified Chinese is the default.
export function pickLang(saved, languages = []) {
  if (['zh', 'ja', 'en'].includes(saved)) return saved;
  for (const l of languages) {
    const s = String(l).toLowerCase();
    if (s.startsWith('zh')) return 'zh';
    if (s.startsWith('ja')) return 'ja';
    if (s.startsWith('en')) return 'en';
  }
  return 'zh';
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// The small Markdown subset release notes use: ### headings, - lists, **bold**, `code`, [links](https://...).
// Everything is escaped first; only https links survive, so notes can never inject markup.
export function renderMarkdown(md) {
  const inline = s => esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2" rel="noopener" target="_blank">$1</a>');
  const out = [];
  let list = false;
  for (const raw of String(md || '').replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    const item = /^[-*]\s+(.*)$/.exec(line);
    if (item) { if (!list) { out.push('<ul>'); list = true; } out.push(`<li>${inline(item[1])}</li>`); continue; }
    if (list) { out.push('</ul>'); list = false; }
    if (!line || /^-{3,}$/.test(line) || /^<\/?(details|summary)/i.test(line)) continue;
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) out.push(`<h4>${inline(h[2])}</h4>`);
    else out.push(`<p>${inline(line.replace(/^>\s?/, ''))}</p>`);
  }
  if (list) out.push('</ul>');
  return out.join('');
}
