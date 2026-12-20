// SPDX-License-Identifier: GPL-3.0-or-later
// Generates the website's data files from the repository and GitHub:
//   site/public/data/engines.json   engine list from core/library.cjs + the dedicated adapters in services/original-engines
//   site/public/data/latest.json    snapshot of the latest release (used when dl.megulit.com cannot be reached)
//   site/public/data/releases.json  snapshot for the changelog page
// Usage (from the repo root): node site/tools/gen-data.mjs [--offline]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { pickAsset, shapeSiteLatest, shapeReleases, REPO } from '../mirror/src/release.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = path.join(root, 'site', 'public', 'data');

// ---- engines ---------------------------------------------------------------------------------------------------------
// The engine list lives in services/original-engines/registry.cjs (core/library.cjs only re-exports it).
const { ENGINES } = createRequire(import.meta.url)(path.join(root, 'services', 'original-engines', 'registry.cjs'));
const detected = ENGINES.filter(e => e && typeof e.name === 'string').map(e => ({ name: e.name, generic: Boolean(e.generic) }));
if (detected.length < 20) throw new Error(`engine parse found only ${detected.length} engines`);

// Engines with their own adapter (zero-latency bilingual tables, Japanese import or page layout). Each entry names the
// files it relies on; a missing file fails the build so the site never claims an adapter that was removed.
const ADAPTERS = [
  { name: 'KiriKiri', files: ['xp3.cjs', 'ks-cx.cjs', 'psb.cjs', 'cx-worker.cjs'], games: ['千恋＊万花', '魔法使いの夜'] },
  { name: 'BGI / Ethornell', files: ['bgi.cjs'], games: [] },
  { name: 'SiglusEngine', files: ['scenes.cjs'], marker: "id:'siglus'", games: ['CLANNAD'] },
  { name: 'YU-RIS', files: ['yuris.cjs'], games: ['euphoria'] },
  { name: 'Artemis', files: ['scenes.cjs'], marker: "id:'artemis'", games: ['The Shell'] },
  { name: 'CatSystem2', files: ['catsystem2.cjs', 'blowfish.cjs'], games: ['ISLAND'] },
  { name: "Ren'Py", files: ['scenes.cjs'], marker: "id:'renpy'", games: [] },
  { name: 'HuneX', files: ['hunex.cjs'], games: ['魔法使いの夜'] },
  { name: 'Unity (Naninovel)', files: ['naninovel.cjs', 'unityfs.cjs'], games: ['魔法少女ノ魔女裁判'] },
  { name: 'MAGES', files: ['mages.cjs'], games: ['STEINS;GATE'] },
  { name: 'Leaf / AQUAPLUS', files: ['aquaplus.cjs'], games: ['WHITE ALBUM2'] },
  { name: 'NScripter', files: ['nscripter.cjs'], games: ['月姫'] },
  { name: 'Unity', files: ['unity-text.cjs', 'higurashi.cjs', 'capcom-msg.cjs'], games: [] },
];
const adapterDir = path.join(root, 'services', 'original-engines');
for (const a of ADAPTERS) for (const f of a.files) {
  const p = path.join(adapterDir, f);
  if (!fs.existsSync(p)) throw new Error(`adapter file missing: ${f}`);
  if (a.marker && !fs.readFileSync(p, 'utf8').includes(a.marker)) throw new Error(`${f} has no ${a.marker}`);
}
const GAMES = [
  { title: 'ISLAND', engine: 'CatSystem2' },
  { title: '魔法使いの夜', en: 'Witch on the Holy Night', engine: 'HuneX · KiriKiri' },
  { title: 'WHITE ALBUM2', engine: 'Leaf / AQUAPLUS' },
  { title: 'euphoria', engine: 'YU-RIS' },
  { title: '千恋＊万花', en: 'Senren＊Banka', engine: 'KiriKiri Z' },
  { title: 'CLANNAD', engine: 'SiglusEngine' },
  { title: 'The Shell', engine: 'Artemis' },
  { title: '魔法少女ノ魔女裁判', en: 'Magical Girl Witch Trials', engine: 'Unity (Naninovel)' },
  { title: 'STEINS;GATE', engine: 'MAGES' },
  { title: '月姫', en: 'Tsukihime', engine: 'NScripter' },
];
const engines = {
  adapters: ADAPTERS.map(({ name, games }) => ({ name, games })),
  detected: detected.map(d => d.name),
  games: GAMES,
};
const files = { 'engines.json': engines };

// ---- releases ----------------------------------------------------------------------------------------------------------
if (!process.argv.includes('--offline')) {
  const headers = { 'user-agent': 'megulit-site-build', accept: 'application/vnd.github+json' };
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const list = [];
  const signal = AbortSignal.timeout(60000);
  // Drafts can fill a whole page when the build has a token. Never send it to a URL from a response.
  for (let page = 1; ; page++) {
    const response = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=100&page=${page}`, { headers, signal });
    if (!response.ok) throw new Error(`GitHub releases request failed (HTTP ${response.status})`);
    const rows = await response.json();
    if (!Array.isArray(rows) || !rows.length) throw new Error('Expected a non-empty GitHub releases page');
    for (const row of rows) {
      if (row?.draft || row?.prerelease) continue;
      if (row?.draft !== false || row.prerelease !== false || !Array.isArray(row.assets) ||
          typeof row.tag_name !== 'string' || !row.tag_name.trim() || !Number.isFinite(Date.parse(row.published_at))) {
        throw new Error('Invalid GitHub release metadata');
      }
      if (pickAsset(row)) list.push(row);
    }
    if (!response.headers.get('link')?.includes('rel="next"')) break;
  }
  const releases = shapeReleases(list);
  const latest = list.find(row => row.tag_name === releases[0]?.tag);
  const snapshot = shapeSiteLatest(latest, { syncedAt: new Date().toISOString() });
  if (!snapshot.sha256 || !Number.isSafeInteger(snapshot.size) || snapshot.size <= 0 ||
      latest.assets.some(a => a?.name?.startsWith('next-MeguLit-'))) {
    throw new Error('Latest release package is incomplete');
  }
  files['latest.json'] = snapshot;
  files['releases.json'] = releases;
}

// Stage every file before touching the current snapshots. A failed build must never proceed to upload.
fs.mkdirSync(out, { recursive: true });
const stage = fs.mkdtempSync(path.join(root, 'site', '.build-'));
const replaced = new Map();
try {
  for (const [name, value] of Object.entries(files)) {
    fs.writeFileSync(path.join(stage, name), JSON.stringify(value, null, 1) + '\n');
  }
  for (const name of Object.keys(files)) {
    const target = path.join(out, name);
    const previous = fs.existsSync(target) ? fs.readFileSync(target) : null;
    fs.renameSync(path.join(stage, name), target);
    replaced.set(target, previous);
    console.log('wrote', path.relative(root, target));
  }
} catch (error) {
  for (const [target, previous] of replaced) {
    if (previous === null) fs.unlinkSync(target);
    else fs.writeFileSync(target, previous);
  }
  throw error;
} finally {
  fs.rmSync(stage, { recursive: true, force: true });
}
