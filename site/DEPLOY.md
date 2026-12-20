# Deploying megulit.com

Two pieces, both on Cloudflare:

| Piece | Source | Lives at |
|---|---|---|
| Website (Worker with static assets) | `site/public/` + `site/wrangler.toml` | `https://megulit.com` (and `www.megulit.com`) |
| Download mirror (Worker + R2 + cron) | `site/mirror/` | `https://dl.megulit.com` |

The mirror checks GitHub Releases every 10 minutes. When the asset `MeguLit-vX.Y.Z-win-x64.zip` is new, or keeps its
name but has a new digest (a hotfix), it streams the file into R2 under `files/<sha256>/<name>`. R2 refuses the upload
if the bytes do not match GitHub's SHA-256. Only then does
`latest.json` move to the new file, so visitors never get an unverified or half-uploaded installer. The current file
and the two before it are kept; older ones are deleted.

Both are live since 2026-11-10. Everything below runs from the repository root unless it says otherwise, with
Node.js 20+ installed. `npx wrangler` downloads Wrangler on first use.

## 0. Account access

Either log in interactively:

```bash
npx wrangler login
```

or use an API token (Cloudflare dashboard → My Profile → API Tokens → Create custom token) with these permissions,
scoped to your account and the `megulit.com` zone:

- Account · Cloudflare Pages · Edit
- Account · Workers Scripts · Edit
- Account · Workers R2 Storage · Edit
- Zone · Workers Routes · Edit
- Zone · DNS · Edit

```bash
export CLOUDFLARE_API_TOKEN=...      # never commit this
export CLOUDFLARE_ACCOUNT_ID=...     # dashboard → Workers & Pages → right sidebar
```

The `megulit.com` zone must be active on the same account (nameservers pointed at Cloudflare).

## 1. R2 bucket

```bash
npx wrangler r2 bucket create megulit-downloads
```

The bucket stays private. Files are served only through the Worker on `dl.megulit.com`.

## 2. Mirror Worker

```bash
cd site/mirror
npx wrangler deploy        # or from the root: npx wrangler deploy -c site/mirror/wrangler.toml
```

`wrangler.toml` already declares:

- the custom domain `dl.megulit.com` (`custom_domain = true` creates the DNS record and certificate),
- the cron trigger `*/10 * * * *`,
- the R2 binding `BUCKET` → `megulit-downloads`.

Secrets (typed in at the prompt, stored by Cloudflare, never in the repo):

```bash
npx wrangler secret put SYNC_TOKEN     # any long random string; protects POST /sync
npx wrangler secret put GITHUB_TOKEN   # optional: fine-grained token, public repositories read-only.
                                       # Without it the Worker shares GitHub's 60 requests/hour anonymous limit.
```

First sync by hand (otherwise wait up to 10 minutes for the cron):

```bash
curl -X POST -H "Authorization: Bearer $SYNC_TOKEN" https://dl.megulit.com/sync
```

Expected: `{"changed":true,"reason":"first","label":"1.2.8"}`. Then check:

```bash
curl -s https://dl.megulit.com/latest.json
curl -sIL https://dl.megulit.com/latest
curl -sL https://dl.megulit.com/latest -o MeguLit.zip && sha256sum MeguLit.zip
```

The SHA-256 must equal `sha256` in `latest.json` and the digest shown on the GitHub release page.

`POST /sync?force` re-checks even when GitHub reports no change. Logs: `npx wrangler tail megulit-dl`.

### macOS release sync

The Worker streams each file through `FixedLengthStream` and passes GitHub's SHA-256 to R2 for verification.
Hashing the same bytes again in the Worker exhausted the cron CPU budget on v1.4.45.
The macOS workflow attaches its files after publication. Once both ZIPs and the install guide appear on the
latest stable release, each cron run copies at most one missing file, including the checksum list when present.
After the set verifies, check `macos.arm64.url` and `macos.intel.url` in `/latest.json` with `curl -I`.
Both should return 200 with the sizes reported by GitHub.

### Endpoints

| Path | What it returns |
|---|---|
| `/latest` | 302 to the current installer, `/files/<sha256>/MeguLit-vX.Y.Z-win-x64.zip` |
| `/MeguLit-vX.Y.Z-win-x64.zip` | same redirect (handy for links that name the file) |
| `/files/<sha256>/<name>` | the installer; immutable, edge-cached, supports `Range` so broken downloads resume |
| `/latest.json` | version label, tag, size, sha256, release date, bilingual notes, GitHub URL (CORS `*`) |
| `/releases.json` | the last 40 app releases for the changelog page (CORS `*`) |
| `/japanese-data.json` | independently maintained Japanese package catalog in the root of the mirror bucket |
| `POST /sync` | runs a sync now; needs `Authorization: Bearer <SYNC_TOKEN>` |

### Japanese package catalog

Neither cron nor `POST /sync` publishes this catalog. From the repository root, check
`curl -i https://dl.megulit.com/japanese-data.json` first. A plain 404 means the request
did not reach the catalog handler. Check the domain binding and deploy the reviewed mirror
Worker with `npx wrangler deploy -c site/mirror/wrangler.toml` if outdated. The handler
returns 503 for a missing R2 object. Preserve any existing object before replacing it.

Prepare a complete, reviewed version 1 manifest outside the checkout. Each package needs
the target executable SHA-256, VNDB ID, engine, release, kind, archive format, exact byte
size, archive SHA-256 and stable HTTPS URLs (see `services/japanese-catalog.cjs`).
Verify redistribution rights, download integrity and compatibility with the target release
before publishing. The tool checks structure only. The empty bundled catalog is not a
production source and cannot overwrite the remote object.

```bash
node tools/japanese-catalog.cjs reviewed.json expected.json
node tools/japanese-catalog.cjs reviewed.json --publish
curl -fsS https://dl.megulit.com/japanese-data.json -o served.json
cmp expected.json served.json
```

Run the comparison only after a successful download. Publishing uses the mirror's Wrangler
account and replaces the entire `megulit-downloads/japanese-data.json` object. To roll back,
republish the previous reviewed manifest. Clients can cache a successful response for six hours.

## 3. Website (Worker with static assets)

Wrangler's `pages project create` now makes a Worker instead of a Pages project, so the site is deployed as a Worker
that serves `site/public/` (`_headers` and `404.html` work the same). Deploy from the repository root
with the config named explicitly; without `-c`, Wrangler may generate a new config in the repository root and
deploy the wrong folder:

```bash
npx wrangler deploy -c site/wrangler.toml
```

The Wrangler build hook also runs when deploying from `site/` with `npx wrangler deploy`. It regenerates
`data/engines.json`, `data/latest.json` and `data/releases.json` before upload. Both release snapshots use the
same public, stable app releases from GitHub. If a request fails or no valid current package is available,
the build stops before upload. Retry the deployment once the issue is resolved. An optional `GITHUB_TOKEN`
raises the API rate limit. For local engine data only, run `node site/tools/gen-data.mjs --offline`
from the root. This does not bypass the deployment check.

`site/wrangler.toml` declares `megulit.com` and `www.megulit.com` as custom domains, so Cloudflare creates the DNS
records and issues and renews the HTTPS certificates. On Windows PowerShell use `npx.cmd` if `npx.ps1` is blocked.

To send `www` to the bare domain, add a Redirect Rule on the zone: `www.megulit.com/*` → `https://megulit.com/${1}`, 301.

`site/public/_headers` sets caching and a Content-Security-Policy. The CSP allows the one inline script (the theme
switch in each page's `<head>`) by its hash. If that script changes, recompute the hash:

```bash
python -c "import re,hashlib,base64;s=re.search(r'<script>(.*?)</script>',open('site/public/index.html',encoding='utf8').read(),re.S).group(1);print(base64.b64encode(hashlib.sha256(s.encode()).digest()).decode())"
```

and replace the `sha256-...` value in `_headers`.

## 4. How the download button picks a source

`site/public/assets/js/app.js` loads `https://dl.megulit.com/latest.json` (3 s timeout).

1. Mirror reachable: the main button points at the R2 file on `dl.megulit.com`.
2. Mirror unreachable: the page uses `site/public/data/latest.json` (the snapshot from step 3) and the main button
   falls back to `https://gh-proxy.com/<GitHub URL>`.
3. "备用下载" always lists the remaining sources in order: `gh-proxy.com`, `ghproxy.net`, GitHub direct.

The order lives in `downloadSources()` in `site/public/assets/js/core.mjs` and is covered by
`validation/site-mirror.test.cjs`.

The hero's download button only scrolls down to the download section. There each build has a card of its own
(`site/public/assets/js/dlpick.js`): **Windows 11 / 10** (the link above), **macOS · Apple silicon** (ARM64) and
**macOS · Intel**, each with its file name, size, SHA-256 and what it needs. The macOS cards come from the optional
`macos` object in `latest.json`:

```json
"macos": { "arm64": { "name", "size", "sha256", "url" }, "intel": { ... }, "install": { "url" } }
```

Only `https://` URLs are used. Without `macos` (older data, or a version whose Mac build is still syncing) the macOS
cards say so and link to the GitHub release page. The visitor's own build is chosen when the page opens and the hero's
size line shows it; on a Mac the chip comes from the browser's architecture hint or WebGL renderer, and when it cannot
be told Apple silicon is chosen and the install steps say where to look it up. Covered by
`validation/site-download-picker.test.cjs`.

## 5. Rebuilding assets

Only needed when screenshots, the logo or heading text change:

```bash
python -I site/tools/build-assets.py
```

The hero's background video lives in `site/public/assets/video/` (360p / 720p / 1080p, no larger than 8 MB each, so
well under Pages' 25 MB file limit). To rebuild it from a new 16:9 cut, for each width 640 / 1280 / 1920:

```bash
ffmpeg -i MeguLit-16x9.mp4 -vf scale=1280:-2 -c:v libx264 -preset slow -crf 27 -pix_fmt yuv420p -c:a aac -b:a 96k -movflags +faststart site/public/assets/video/megulit-720.mp4
```

The page picks the smallest file that is sharp on the visitor's screen, starts it muted, pauses it off-screen, and
skips it entirely when the visitor prefers reduced motion or has Data Saver on (the poster stays).

`build-assets.py` converts `docs/screenshots/*` and the logo to WebP and subsets Noto Serif SC (OFL, ships with Windows 11) to the
characters used in headings, about 100 KB. No font is loaded from Google or any other third party.

## 6. Local preview

```bash
node site/tools/serve.mjs 4173
```

Then open `http://localhost:4173`. `?lang=ja` / `?lang=en` switch languages; the page remembers the last choice.

## 7. Tests

```bash
node --test validation/*.test.cjs
```

## Rollback

- Website: `npx wrangler rollback -c site/wrangler.toml`.
- Mirror: `npx wrangler rollback` in `site/mirror`. To pin downloads to an older verified installer, put the
  previous `latest.json` back with `npx wrangler r2 object put megulit-downloads/latest.json --file latest.json --remote`
  (the last three installers stay in the bucket).

## Notes for mainland China

Cloudflare's normal network serves China from nearby regions without an ICP filing; it is usually far faster than
GitHub's release CDN but not guaranteed. If the mirror is slow for many users, the GitHub proxy fallbacks still
work, and a domestic object store (with an ICP filing) can be added as a fourth source in `downloadSources()`.

### EdgeOne relay (2026-11-12)

Measured from 29 mainland nodes (chinaz): `megulit.com` timed out on 12 and averaged 2.8 s for 14 KB; ping averaged
231 ms (China Telecom) to 298 ms (China Unicom). The same three Workers are put behind Tencent EdgeOne's free plan
(international edition, Hong Kong / Asia edges, no ICP filing, up to 200 sub-domains per site) under `cn-*` names:

| EdgeOne domain | Origin (HTTPS, origin Host header = origin domain) | Cache |
|---|---|---|
| `cn.megulit.com` | `megulit.com` | follow origin |
| `cn-api.megulit.com` | `api.megulit.com` | **no cache**, all methods, keep `authorization` / `x-megulit-token` headers |
| `cn-dl.megulit.com` | `dl.megulit.com` | follow origin (large files, cache on) |

Steps: sign up at edgeone.ai → add site `megulit.com` in **CNAME mode** (nameservers stay at Cloudflare) → verify the
TXT record in Cloudflare DNS → add the three domains above → turn on the free edge certificate for each → in Cloudflare
DNS add `CNAME cn / cn-api / cn-dl → <the *.eo.dnse*.com target EdgeOne shows>`, **DNS only (grey cloud)**.
Check: `curl https://cn-api.megulit.com/api/health` must answer `{"ok":true,"service":"megulit-relay"}`.

The app races `api.megulit.com` and `cn-api.megulit.com` on `/api/health` (`services/relay-config.cjs`) and uses the
faster one; `cn-dl` is an extra mirror for runtime packs, Anki and Hugging Face files; the notice list also tries
`cn.megulit.com`. Until the `cn-*` names resolve, everything quietly stays on Cloudflare.

## User centre (megulit.com/me/, 2026-11-27)

Static files in `site/public/me/`, `assets/js/me*.{js,mjs}`, `assets/css/me.css`, deployed with the rest of the site. Needs the relay changes of the web-session PR first (`wrangler d1 migrations apply megulit-relay --remote`, then `wrangler deploy` in `relay/`).

Before `wrangler deploy -c site/wrangler.toml` build the dictionary files (they are not committed, about 65 MB, 2049 files):

```bash
node site/tools/build-web-dict.cjs <path to jmdict.json of the app>
```

- Changing a file the service worker precaches (`me/sw.js` lists them): bump `VERSION` in `site/public/me/sw.js`.
- A rebuilt dictionary with a new format goes to a new folder (`/dict/v2/`, `DICT_URL` in `assets/js/me-dict.mjs`): the files are cached for 30 days.
- `cn.megulit.com` (EdgeOne) serves the same site; `cn-api.megulit.com` is the API the page falls back to. Both are already in the relay's `ALLOWED_ORIGINS` and the site CSP.
