# MeguLit relay

One Cloudflare Worker that MeguLit's online features talk to, so nothing depends on reaching GitHub from mainland China:

| Endpoint | Used by | Storage |
|---|---|---|
| `POST /api/diagnostics` | 诊断上传 (`services/diagnostics-upload.cjs`) | zip in R2, a GitHub issue on `ilynthn/MeguLit` |
| `POST /api/adaptation`, `POST /api/adaptation/query`, `GET /api/adaptation?fp=` | 共享适配 (`services/shared-adaptation-sync.cjs`) | D1 `adaptation_records` |
| `POST` / `GET` / `DELETE /api/leaderboard` | 排行榜 (`services/leaderboard.cjs`) | D1 `leaderboard_*` |
| `POST/GET/DELETE /api/leaderboard/avatar`, `GET /api/avatar/:id`, `POST /api/avatar/:id/report` | 排行榜头像 | R2 `avatars/`, D1 `avatars`, `avatar_reports`, `moderation_queue` |
| `POST/GET/DELETE /api/leaderboard/banner`, `GET /api/banner/:id` | 个人主页背景图 | R2 `banners/`, D1 `banners` |
| `GET /api/hotwords` + weekly cron | 每周热词 | D1 `hot_lookups` (raw, deleted after settling), `hot_awards`, `hot_weeks` |
| `/api/auth/*`, `/api/me`, `/api/sync/*` | 账号与云同步 (`relay/ACCOUNTS.md`) | D1 `accounts`, `account_sessions`, `sync_records` |
| `GET /api/health` | checks | none |

Nothing is deployed yet. The app works without the relay: each feature reports "not configured" until the
client knows the relay's address (see [Point the app at the relay](#5-point-the-app-at-the-relay)).

## What you need

- A Cloudflare account, with the domain you want to use added as a zone (for example `megulit.example` → `relay.megulit.example`).
- A GitHub fine-grained token with access to **ilynthn/MeguLit** only, permission **Issues: Read and write**. Nothing else.
- Node.js 18 or newer. Wrangler comes from `npm install` in this folder.

The token file the debug session reads should hold these lines (it stays outside the repo and is never committed):

```
CLOUDFLARE_ACCOUNT_ID=...
RELAY_HOST=relay.megulit.example
GITHUB_TOKEN=github_pat_...
```

## Deploy

All commands run inside `relay/`.

### 1. Install and sign in

```bash
cd relay
npm install
npx wrangler login
npx wrangler whoami
```

`wrangler login` opens a browser for the Cloudflare sign-in. In a non-interactive shell, use an API token instead:
`CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=...` in the environment (token permissions: Workers Scripts Edit,
D1 Edit, Workers R2 Storage Edit, Zone → Workers Routes Edit for the zone).

### 2. Create the database and the bucket

```bash
npx wrangler d1 create megulit-relay
```

Copy the `database_id` it prints into `wrangler.toml` (replace `REPLACE_WITH_D1_DATABASE_ID`). Then:

```bash
npx wrangler d1 migrations apply megulit-relay --remote
npx wrangler r2 bucket create megulit-diagnostics
```

Optional, keeps the bucket small: delete diagnostics after 90 days.

```bash
npx wrangler r2 bucket lifecycle add megulit-diagnostics expire-diagnostics diagnostics/ --expire-days 90
```

`migrations apply` runs every file in `migrations/` in order: `0001_init.sql` (leaderboard, adaptation, diagnostics),
`0005_accounts.sql` (accounts, relay/ACCOUNTS.md), `0006_community.sql` (avatars, reports, hot words) and
`0007_social.sql` (public profiles, follows, profile reports; adds `last_at` to `leaderboard_games`) and
`0008_learning.sql` (`reviews` and `kana` columns on `leaderboard_stats`: word reviews incl. Anki, and kana questions
answered; older clients leave them out and they count as 0) and `0017_study.sql` (学习练习: `grammar`, `anki`,
`practice`, `study_seconds` and `study` = kana + grammar + anki + practice, the column the 学习练习 board ranks by;
existing rows start with study = kana). Avatars live in
the same bucket as diagnostics under `avatars/`; do not add a lifecycle rule for that prefix.

### 2b. Workers AI (avatar moderation and hot-word guesses)

The Worker reaches Workers AI through the `[ai]` binding in `wrangler.toml` (`binding = "AI"`); no AI token is stored
in the Worker. The deploy token needs nothing extra for the binding. Usage is billed to the account (free daily
allowance first).

| Use | Model (var) | Notes |
|---|---|---|
| Avatar NSFW check | `@cf/meta/llama-3.2-11b-vision-instruct` (`AVATAR_MODEL`) | Answers SAFE / UNSAFE. Only a clean `SAFE` publishes; UNSAFE, an unclear answer, a model error or a missing binding all reject. |
| "为什么是这个词" | `@cf/meta/llama-3.1-8b-instruct` (`HOT_MODEL`) | One call per category per week for the top 10. If it fails, a plain "N 位读者查过" line is stored and not labelled as AI. |

The Llama 3.2 vision model needs its license accepted once per account before the first real call. Run this once
(an API token with **Account → Workers AI → Read** is enough; it is not stored anywhere):

```bash
curl https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/ai/run/@cf/meta/llama-3.2-11b-vision-instruct   -H "Authorization: Bearer $CLOUDFLARE_AI_TOKEN" -d '{"prompt":"agree"}'
```

Until that is done every avatar is rejected with `MODERATION_ERROR` (fail closed), which is safe but means no avatars.
`HOT_MIN_USERS` (default 3) is the privacy threshold for hot words, `REPORT_THRESHOLD` (default 3) the number of
different reporters that hides an avatar.

The weekly settlement runs from `[triggers] crons = ["0 16 * * SUN"]` (Monday 00:00 UTC+8). It settles every finished
week that still has raw rows, so a missed run catches up the next week. To run it by hand while testing locally:
`npx wrangler dev --test-scheduled`, then `curl "http://127.0.0.1:8787/__scheduled?cron=0+16+*+*+SUN"`.

### 3. Secrets

Each command asks for the value on stdin; nothing is written to disk.

```bash
npx wrangler secret put GITHUB_TOKEN
npx wrangler secret put LINK_SECRET
npx wrangler secret put HASH_SALT
```

- `GITHUB_TOKEN`: the fine-grained token above. Without it, uploads are still stored and the reply has an empty `issueUrl`.
- `LINK_SECRET`: any long random string (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). It signs the time-limited download links in issues.
- `HASH_SALT`: another random string; client IPs are only stored as salted hashes for rate limiting.
- Optional `DIAG_TOKEN`: if set, `POST /api/diagnostics` needs `Authorization: Bearer <DIAG_TOKEN>`. It ships inside the app, so it only stops casual abuse.

From a script, pipe the value in: `printf '%s' "$GITHUB_TOKEN" | npx wrangler secret put GITHUB_TOKEN`.

#### Profile reports go to a private repository

Profile reports contain what the reported reader wrote, so they never go to the public repository. Create a
**private** repository only you can see (for example `ilynthn/megulit-reports`), then:

```bash
npx wrangler secret put REPORT_REPO     # owner/name of the private repository
npx wrangler secret put REPORT_TOKEN    # optional: a fine-grained token for that repository only
```

- `REPORT_TOKEN`: fine-grained token, repository access = only the private reports repository, permission
  **Issues: Read and write** (Metadata read-only comes with it). Without it the relay uses `GITHUB_TOKEN`, which then
  must include the private repository as well.
- Without `REPORT_REPO` no issue is opened at all (the relay never falls back to `GITHUB_REPO`); reports still hide the
  profile and wait in `moderation_queue` with kind `profile`.

### 4. Custom domain and deploy

In `wrangler.toml`, replace `relay.example.com` in

```toml
routes = [
  { pattern = "relay.example.com", custom_domain = true }
]
```

with the real host (`RELAY_HOST`). With `custom_domain = true` Cloudflare creates the DNS record and certificate on
deploy; the zone must be on the same account. Then:

```bash
npx wrangler deploy
curl https://relay.megulit.example/api/health
```

The last command should print `{"ok":true,"service":"megulit-relay"}`.

Create the `diagnostics` label in the GitHub repo once (Issues → Labels), or let the first issue create it (GitHub
creates unknown labels when the token can write issues).

### 5. Point the app at the relay

The client reads one address for all three features: `services/relay-config.cjs` → `relayBase(root)`.

- For a release: set `DEFAULT_RELAY_BASE = 'https://relay.megulit.example'` in `services/relay-config.cjs`.
- For testing without a release: Settings → 联网服务 → 联网服务地址, or the `MEGULIT_RELAY_BASE` environment variable.

## Local testing

```bash
npx wrangler d1 migrations apply megulit-relay --local
npx wrangler dev
```

Put local-only secrets in `relay/.dev.vars` (git-ignored), e.g. `LINK_SECRET=dev`. Then set `MEGULIT_RELAY_BASE=http://127.0.0.1:8787`
before starting MeguLit. The handler logic is also covered by `node --test validation/relay.test.cjs` from the repo root,
which runs the Worker against an in-memory SQLite stand-in for D1.

## API

All JSON replies have `cache-control: no-store`. Errors are `{"ok":false,"error":"CODE"}` with 400 (validation),
401, 404, 405, 410 (expired link), 413 (too large) or 429 (rate limited).

### Leaderboard

```
POST /api/leaderboard
{"version":1,"id":"<uuid v4>","name":"めぐみん","keys":{"week":"2026-W46","month":"2026-11"},
 "stats":{"week":{"characters":0,"seconds":0,"words":0,"streak":0,"reviews":0,"kana":0,"grammar":0,"anki":0,"practice":0,"studySeconds":0},"month":{...},"all":{...}},
 "games":[{"title":"ATRI","characters":120000,"seconds":36000}]}          → {"ok":true}
GET /api/leaderboard?period=week|month|all&metric=characters|seconds|words|streak|reviews|kana|study[&key=2026-W46][&me=<sha256 of id>]
                                                                        → {"entries":[{"rank","name","value","me"}],"total","me":{"rank","value"}|null}
GET /api/leaderboard?metric=games                                       → {"games":[{"title","readers","top":{"name","value"}}]}
GET /api/leaderboard?metric=games&game=ATRI                             → {"entries":[...],"total","me"}
DELETE /api/leaderboard?id=<uuid>                                       → {"ok":true}
```

`grammar`, `anki`, `practice` and `studySeconds` are optional (older clients send only `kana`, which then is their whole
`study`). `metric=study` entries also carry `"detail":{"kana","grammar","anki","practice","studySeconds"}` for the
hover card.

- Only `sha256(id)` is stored. Replies never contain ids or hashes, only names and numbers.
- Nicknames: 2–16 characters after NFKC, no links, quotes, control or zero-width characters, and a block list (same rules as the client).
- Period keys must match the server's current week/month within ±14 hours. Values above realistic caps (`CAPS` in `src/validate.js`) are rejected.
- Sending a POST without `games` removes the user's per-game rows (the user turned 公开读过的游戏 off).

#### 文库与阅读榜的联调

v1 的个人周榜、月榜和总榜共用 `stats`。客户端把文库实测的字数和有效阅读秒数加到游戏汇总中，同一自然日内读书和玩游戏只计一个连续阅读日。扫描版 PDF 有阅读时长时也能计入；字数取自实际采集到的文本。早期只保存进度或估算字数的记录留在本机。书名、原文和进度不会随文库贡献发送。`games` 仍按用户的游戏公开设置生成。这个接入复用现有 Worker 和 D1 表。

创建者可用 `node --test --test-name-pattern="measured book" validation/relay.test.cjs` 在隔离数据库验证客户端提交、服务端入榜和排名查询。发布前可在预发布环境用测试账号对照「我的数据」与同一周期的榜单返回值。

如需开放按书籍的社区榜，请先确定书籍公开授权和作品标识（同名游戏与书籍、不同卷、双语版的归属）。建议单独征得公开书名的同意，再扩展 Worker 的提交与查询、D1 迁移及撤回共享时的清理。现有“公开游戏”授权仅覆盖游戏。

### Shared adaptation

```
POST /api/adaptation        {"version":1,"records":[<megulit.adaptation v1>, ...]}   (≤ 50, ≤ 16 KB each) → {"ok":true,"accepted","rejected"}
POST /api/adaptation/query  {"version":1,"keys":["<64 hex>", ...]}                   (≤ 50)             → {"records":[...]}
GET  /api/adaptation?fp=<64 hex>,<64 hex>                                                                → {"records":[...]}
```

Records are keyed by `record.key` (64 hex). A later upload for the same key replaces the stored record and counts a report.
Records that look like they carry a Windows path or user folder are rejected.

### Diagnostics

```
POST /api/diagnostics   multipart/form-data
  meta     JSON  {"schema":1,"version":"1.2.8d","game":{"id","title","engine"},"os","size","sha256","createdAt","note"}
  package  zip   ≤ 20 MB   (the part may also be named "file")
→ 201 {"ok":true,"id":"<uuid>","issueUrl":"https://github.com/ilynthn/MeguLit/issues/<n>"}
```

The zip must start with `PK`; when `meta.sha256` is given it must match. The issue (label `diagnostics`) lists the meta
and a link `GET /api/diagnostics/download/<id>?exp=&sig=` signed with `LINK_SECRET`, valid for `LINK_DAYS` (30) days.
Issues on a public repo are public, so anyone with the issue can download the package until the link expires.

### Avatars

```
POST   /api/leaderboard/avatar?id=<uuid>   body: still WebP, square, 32–256 px, ≤ 64 KB, content-type image/webp
                                            → {"ok":true,"status":"approved"|"rejected","reason","avatar":"<32 hex>"|null}
GET    /api/leaderboard/avatar?id=<uuid>   → {"status":"none"|"pending"|"approved"|"rejected"|"hidden","reason","avatar"}
DELETE /api/leaderboard/avatar?id=<uuid>   → {"ok":true}
GET    /api/avatar/<avatar id>              → image/webp, only while approved (404 for pending / rejected / hidden)
POST   /api/avatar/<avatar id>/report[?id=<uuid>]   → {"ok":true,"hidden":bool}
```

With `authorization: Bearer <account token>` the account is the identity instead of the install id (one row and one
avatar across PCs). The user must have joined the leaderboard first (403 `NOT_JOINED`). Leaderboard rows carry
`avatar` (the approved id or null); avatar ids are random per upload and say nothing about the user.

### Profile banners (1.4.32)

```
POST   /api/leaderboard/banner?id=<uuid>   body: still WebP, 3:1, 480–960 px wide, ≤ 160 KB, content-type image/webp
                                            → {"ok":true,"status":"approved"|"rejected","reason","banner":"<32 hex>"|null}
GET    /api/leaderboard/banner?id=<uuid>   → {"banner":"<32 hex>"|null}
DELETE /api/leaderboard/banner?id=<uuid>   → {"ok":true}
GET    /api/banner/<banner id>              → image/webp, only while the row in `banners` exists
```

Same identity, `NOT_JOINED` rule and hourly limit (5 uploads, bucket `banner`) as the avatar. The bytes go through the
same vision check first; a refused picture is not stored and the previous banner stays (no appeal). The app crops and
encodes 960×320 WebP. Profile cards (`GET /api/profile/:pid`) carry `banner`. Leaving the leaderboard or deleting the
account removes it. To take one user's banner down by hand:

```
npx wrangler d1 execute megulit-relay --remote --command "DELETE FROM banners WHERE id_hash=(SELECT id_hash FROM profiles WHERE pid='<pid>')"
```

(the R2 object under `banners/` can then be deleted with `npx wrangler r2 object delete`; it is never served without
its row).

### Appeals (the check got it wrong)

A rejected picture is kept privately in R2 (never served by `/api/avatar/:id`). In Settings › 联网服务 its owner can
press 「判断错了？提交人工复核」 once per picture:

```
POST /api/leaderboard/avatar/appeal?id=<uuid>   body {"version":"1.2.9"}   → {"ok":true,"issueUrl":"https://github.com/.../issues/<n>"}
GET  /api/avatar/<avatar id>/review?exp=&sig=                             → image/webp, private, for the reviewer only
```

The relay opens an issue labelled `avatar-appeal` (create the label once, or let the first issue create it) with the
verdict, the model's raw answer, the app version, a review link signed with `LINK_SECRET` that expires after 72 hours
(linked, not embedded, so nothing shows inline on the public issue), and the two `wrangler d1 execute` commands to
approve or keep the rejection. It also adds a `moderation_queue` row of kind `appeal`. Approving makes the picture
public right away; the user's Settings page picks it up on the next visit. Rejected pictures nobody appealed are
deleted by the weekly cron after 30 days (status `expired`). Appeals: 3 per day per user.

### Moderation queue

Avatars reported by `REPORT_THRESHOLD` different people are hidden and queued. Review from the CLI:

```bash
npx wrangler d1 execute megulit-relay --remote --command "SELECT id,subject,reason,datetime(created_at,'unixepoch') FROM moderation_queue WHERE resolved_at=0"
```

Look at the picture with `npx wrangler r2 object get megulit-diagnostics/avatars/<subject>.webp --file a.webp --remote`. Then either restore it:

```bash
npx wrangler d1 execute megulit-relay --remote --command "UPDATE avatars SET status='approved',reason='' WHERE avatar_id='<subject>'; DELETE FROM avatar_reports WHERE avatar_id='<subject>'; UPDATE moderation_queue SET resolved_at=unixepoch() WHERE subject='<subject>'"
```

or reject it for good: `UPDATE avatars SET status='rejected',reason='REVIEWED' WHERE avatar_id='<subject>'` plus the
same `moderation_queue` update, and delete the R2 object.

### Weekly hot words

Each leaderboard POST may carry `"hot":{"week":"2026-W46","terms":[{"term":"仕方ない","count":3}]}` (≤ 100 terms,
1–40 characters with kana or kanji, count 1–1000): this week's lookups of a joined user, term and count only. Weeks
start Monday 00:00 UTC+8. Settlement keeps terms looked up by at least `HOT_MIN_USERS` different people, drops terms on
the name block list, sorts each of 词汇 / 短语 / 短句 (`classifyTerm` in `src/validate.js`) by people then lookups, keeps
50, adds the AI guess for the top 10, freezes them in `hot_awards` and deletes that week's raw rows.

```
GET /api/hotwords?category=word|phrase|sentence[&week=2026-W46]
→ {"week","weeks":[last 26 settled],"settled":true,"participants","awards":[{"rank","term","users","lookups","reason","ai"}]}
```

`reason` is filled for ranks 1–10 only; `ai` is true when it is the model's guess (the page labels it "AI 推测").

### Public profiles, follows and 同好

All of these need a signed-in account (`Authorization: Bearer mgl_…`) except reading a public card. A profile belongs to
the account's leaderboard row, so the reader must have joined the leaderboard. Profiles are **private by default**:
only a public, unreported profile gets a `pid` on the board, can be opened, followed or suggested. "Reading lately"
comes only from readers who share game titles (`leaderboard_games.last_at`, sent by the app with each shared game).

```
GET    /api/profile                       → {joined, pid, public, hidden, bio, favorites:[{title,vndb}]}
PUT    /api/profile  {bio, favorites, public}   bio: one line ≤60 chars, nickname filter (BIO_LENGTH/BIO_INVALID/BIO_BLOCKED);
                                                favorites ≤5 [{title, vndb:'v123'|''}]; NOT_JOINED (409) without a board row
GET    /api/profile/<pid>                 → {name, avatar, bio, favorites, recent:[{title,last}], followers, following, me}
                                            404 for private, reported or unknown pids alike
POST   /api/follow/<pid>   DELETE /api/follow/<pid>   (cannot follow yourself; at most 500; unfollow works after they go private)
GET    /api/following                     → {following:[{pid, name, public, avatar, recent (≤3)}]}, newest reading first
GET    /api/kindred                       → {kindred:[{pid, name, avatar, shared:[titles], count, following}]}, ≤20, most overlap first
POST   /api/profile/<pid>/report {kind, reason?}   kind: discrimination | nudity | racism | harassment | spam | other
POST   /api/profile/appeal {reason?}       the owner of a hidden profile objects (異議あり！), once per hiding → issue in REPORT_REPO
```

Board rows (`GET /api/leaderboard`) now carry `pid` (or `null`). Leaving the leaderboard or deleting the account
removes the profile, favourites, every follow in both directions and the reader's own reports.

### Profile reports

A report hides the profile at once (`profiles.hidden=1`, private everywhere; the owner sees why in Settings and cannot
undo it), adds a `moderation_queue` row of kind `profile` and, with `REPORT_REPO` set, opens an issue labelled
`profile-report` in that private repository: kind, reason (optional), nickname, signature, favourites, a 72-hour private
link to the picture, and the two commands to restore or clear it. One report per reader and profile; 3 reports a day.

The owner sees the hiding in Settings › 个人主页 and can press 「一斤鸭梨！」 (Japanese UI: 「異議あり！」, English: Objection!; tooltip 驳回举报) once per hiding, with an optional
statement. That opens a second issue labelled `profile-appeal` in the same private repository (every report on the
profile, the statement, and the command that shows it again) plus a `moderation_queue` row of kind `profile-appeal`.
The profile stays hidden until you decide; a new report after a restore allows a new objection. 3 objections a day.

```bash
npx wrangler d1 execute megulit-relay --remote --command "SELECT r.kind,r.reason,p.pid,datetime(r.created_at,'unixepoch') FROM profile_reports r JOIN profiles p ON p.id_hash=r.target WHERE p.hidden=1"
```

### 交流 board (#117, `src/forum.js`, `src/forum-social.js`, migrations `0010_forum.sql`, `0050_forum_social.sql`)

Anyone can read; writing needs a signed-in account (Bearer token). Shown name = the leaderboard nickname, else `#` and
four hex characters of the account hash (never the e-mail).

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/forum?game=&engine=&tag=&mine=1&page=` | 20 per page, most recently active first; `tag` ∈ question / hook / guide / share / other. Also `work=<id>`, `sort=new\|hot`, `follow=1` (followed works and people), `saved=1`, `q=` (up to 40 characters, looked for in the 500 most recently active posts; a spoiler is found by its work, not by its words), `adult=1`; pages end at 50. `probe=1` only says which version answers and reads nothing |
| GET | `/api/forum/:id?adult=1` | the post and up to 200 replies (deleted replies keep only `{id,deleted,created}`; `floor` counts them too) |
| POST | `/api/forum` | `{title? 2–60, body 1–4000, tag, game?, engine?, work?: {type, id}, progress?: {unit, value}, spoiler?, rating?: all\|adult, quotes?: [line]}` |
| POST | `/api/forum/:id/replies` | `{body 1–2000, replyTo?: <reply id>, mention?: <post or reply id>, spoiler?, rating?, quotes?}` |
| PATCH | `/api/forum/:id`, `/api/forum/:id/replies/:rid` | the author; any of those fields except pictures, `replyTo` and `mention` |
| PUT, DELETE | `/api/forum/:id/marks/:kind`, `/api/forum/:id/replies/:rid/marks/:kind` | `kind` ∈ like / learned / save; answers the counts |
| PUT, DELETE | `/api/works/:id/follow` | |
| GET | `/api/notices?page=&adult=1`, `/api/notices?count=1` | replies to your posts and floors, and mentions, of the last 60 days; `count=1` answers only the unread number |
| POST | `/api/notices/read` | `{ids?}`, all of them without `ids` |
| GET, PUT, DELETE | `/api/forum/hides?post=<id>` or `?person=<a post or reply of theirs>` | GET lists what is hidden |
| POST | `/api/forum/:id/report`, `/api/forum/:id/replies/:rid/report` | `{kind, reason?}`, `kind` as for profiles, or spoiler / adult |
| DELETE | `/api/forum/:id`, `/api/forum/:id/replies/:rid` | the author, or the maintainer with header `x-megulit-admin: $ADMIN_TOKEN` |

Checks, in order: limits (`forum-post` 5/h and `forum-reply` 30/h per account, `forum-day` 60/day per account,
`forum-ip` 40/h per IP), lengths, a local filter (invisible characters, the short list of `src/forum-words.js`), then Workers AI (`FORUM_MODEL`, default Qwen 3) answering SAFE / ADULT / ABUSE / SPAM. A named
reason is returned as `422 MODERATION_ADULT|ABUSE|SPAM`; if the model is missing, errors
or gives no clear answer, text with a whole word of the nickname list waits (`503 MODERATION_UNAVAILABLE`) and the rest goes out.
Deleting blanks the text in D1 (`deleted` 1 = author, 2 = maintainer); deleting the account blanks everything it wrote and removes its
marks, follows, notices, hides and reports.

- **Work ids**: `v17` is a VNDB work, `b876` a Bangumi subject; `type` ∈ game / novel / comic / video. Progress: `unit` ∈ percent /
  chapter / episode / volume, or done.
- **Versions**: an app that knows all this sends `x-megulit-forum: 2`. Without it the answers are the old ones: a post without a title
  gets the first 60 characters of its text, a spoiler reads "有剧透，更新后可看", an adult topic is absent (404).
- **Adult topics** need `adult=1` (the app's 显示成人向) to be listed or opened. They have their own AI prompt: talking about adult works
  passes, explicit text and anything sexual about minors does not, and with the AI silent they wait.
- **Quotes**: at most 3 lines, 120 characters together, read by the AI apart from the text (`422 QUOTE_ADULT|ABUSE|SPAM`, `400 QUOTE_BLOCKED`).
- **Lists** that are the same for everybody are kept 60 s in the Cache API. Search words are not stored, not logged and not part of a key.
- **Limits**: a search counts against `forum-search` (20/min per account) or, signed out, `forum-search-guest` (5/min per address). These, and
  the overall `user` and `ip-shared` limits of every signed-in request, use the `RL_*` bindings of `wrangler.toml`; without a binding each
  request writes a D1 row.

Rollout: migration first, then the code. The code of `0050` reads columns that do not exist before it, so deployed the other way round every
list answers 500 until the migration has run:

```bash
npx wrangler d1 migrations apply megulit-relay --remote
npx wrangler deploy
```

Reports: at `REPORT_THRESHOLD` (3) different accounts the post or reply is hidden (`deleted` 3, text and pictures kept) and waits in
`moderation_queue` with kind `forum`. Remove it with the maintainer delete below. Nothing wrong with the post: show it again (the same
people cannot report it a second time, so it takes three others to hide it again):

```bash
npx wrangler d1 execute megulit-relay --remote --command "UPDATE forum_posts SET deleted=0 WHERE id='<id>' AND deleted=3; UPDATE forum_replies SET deleted=0 WHERE id='<id>' AND deleted=3; UPDATE forum_reports SET settled=1 WHERE target='<id>'; UPDATE moderation_queue SET resolved_at=unixepoch() WHERE kind='forum' AND subject='<id>'"
```

Maintainer delete (set the key once with `npx wrangler secret put ADMIN_TOKEN`; without it LINK_SECRET is accepted):

```
curl -X DELETE https://api.megulit.com/api/forum/<id> -H "x-megulit-admin: $ADMIN_TOKEN"
```

## Rate limits

Fixed windows in D1 (`RATE` in `src/worker.js`): 120 requests/min per IP overall; leaderboard writes 6 per 10 min per IP
and 20 per hour per install id; leaderboard reads 60/min; adaptation writes 30/hour, reads 120/hour; diagnostics uploads
5/hour and downloads 30/hour per IP; avatar uploads 5/hour per user, avatar reads 600/min, reports 20/hour, hot
words 60/min per IP; profile saves 30/hour, profile and follow reads 120/min, follow changes 60/hour per account;
profile reports and objections 3/day each per account; 交流 edits 30/hour, marks, follows and hides 60/min, searches 20/min,
reports 10/day, per account.

## E562 adapter packs and desensitized probes

Endpoints (`src/adapters.js`, tables in `migrations/0016_adapters.sql`, probe bundles in R2 under `probes/`):

| Method | Path | Who |
|---|---|---|
| GET | `/api/adapters/feed?app=&format=` | the app (packs on offer, withdrawn versions, open probe requests; cached 5 min) |
| GET | `/api/adapters/pack/:id/:version` | the app (the signed pack as published) |
| POST | `/api/adapters/report` | the app (before/after line and pairing counts, anonymous game key) |
| POST | `/api/probe` | the app (one ≤ 512 KiB chunk of a desensitized bundle; the completed bundle is verified and queued for Seed evidence review) |
| GET | `/api/probe/has?id=<identity>[&seen=1]` | the app before an automatic upload: `{state:none\|partial\|complete\|failed, items}` (one row read; `seen=1` bumps the reporter count once per app and game) |
| GET | `/api/probe/download/:id?exp=&sig=` | historical signed link |
| POST | `/api/adapters/publish`, `/withdraw`, `/probe-request`; GET `/api/adapters/reports` | maintainer, `Authorization: Bearer $ADAPTER_ADMIN_TOKEN` |

The app uploads automatically through `services/probe-auto.cjs`. The relay deduplicates quality updates by probe identity and persists the bundle receipt and the Seed review item in one D1 batch. A failure before commit returns an error so the app can retry. Exact retries and repeated evidence leave the queue item unchanged. Monitor drafts in Dashboard ? ??????????? ? ????, or use the authenticated `GET /api/seed-admin/items?source=probe&state=pending`.

Drafts contain the probe stage, engine evidence, typed fingerprints, probe app version and missing evidence. Older untyped keys can be a title hash. Work identity, complete EXE hash, game build version and Cardinal evidence stay unknown until supplied. Drafts use separate review keys and are ineligible for automatic EXE retests or distribution. A bundle without probe identity enters the evidence backlog.

Read the Markdown for an identity-less upload with authenticated `GET /api/seed-admin/probe-backlog?item=<review-item-id>`. For a legacy relay that still opens GitHub issues, the signed event receiver can invoke `node tools/github-issue-event.mjs <private-queue-directory> <issue-number>`. It re-reads GitHub, checks the official relay receipt, and commits pending drafts or Markdown to a local review queue before closing. Deliver only the numeric issue identifier to this command. The local SQLite queue is separate from hosted D1.

For legacy issue events, migration `0030_probe_issue_disposition.sql` stores the result before closure. A repository GitHub `issues` webhook targets `POST /api/probe/issue-webhook` with the shared `ADAPTER_PROBE_WEBHOOK_SECRET`. The existing `GITHUB_TOKEN` needs Issues write access. Set `ADAPTER_PROBE_ISSUE_AUTHOR` to the account that created the original relay issues if it differs from the default `ilynthn` on `ilynthn/MeguLit`. The relay accepts opened, labeled and reopened events and rechecks the live issue before closing. A matching historical bundle in local relay storage can supply the evidence. Otherwise the disposition stores Markdown, available by issue number through authenticated `GET /api/seed-admin/probe-backlog?issue=<number>`. Redeliver a failed issue event to retry its pending closure. A new upload referencing a legacy issue retries that issue directly. Failed deliveries before a disposition commits return a server error for redelivery. Ordinary issues and the historical issue backlog need no scan.

The relay stores packs but cannot sign them: apps only load packs signed with a key in `services/adapter-pack-keys.json`.

### Exact game request resolution

The same GitHub issues webhook handles `game-request` from both forms. Set `GAME_REQUEST_ISSUE_AUTHOR` if the relay creates these issues under a different login from the repository default. The exact input is `v123 | kirikiri | ja | <full EXE SHA-256> | <script SHA-256>`. The language field describes the build's source text. Title-only requests stay open for identification.

An authenticated producer or maintainer binds verified work/build identity through `POST /api/seed-admin/game-request-evidence` with `{selector, kind, ref}`. References are the current trusted release hash for `available`, the review item ID for `skeleton`, or the adapter-probe issue number as a string for `backlog`. A probe identity or head fingerprint alone carries no work or locale binding. Register only after verifying the full tuple against the source record.

`seed-all` can record a `generating` job with an explicit verified `--request-selector` and `--request-relay`, using `ADAPTER_ADMIN_TOKEN` from the environment. The generator compares the selector with the library's VNDB ID, explicit source language, engine, computed full EXE hash and indexed script digest. The relay stores a six-hour generation lease by job UUID and the generator ends it on exit. Trusted producers may use the same API and send `ended: true` to end their binding.

The relay persists the exact match before asking GitHub to close. The authenticated `GET /api/seed-admin/game-request-evidence?issue=<number>` returns the resolution kind, source reference and recorded closure time. Evidence registration wakes every matching pending job. Redelivery of a failed registration or issue event retries the same durable record. Existing issues enter this flow only through a verified event or delivery replay.

### Issue trackers (one open issue per kind)

Migration `0041_issue_trackers.sql`, code `src/issue-trackers.js`. Adapter probes, game requests, diagnostics packages and new Yui failure types each still get a detail issue (key, download link, SHA-256 and counts stay there), but the relay lists it as one checkbox line in the open tracker of its kind and then comments 「已登记到汇总 #N」 and closes the detail issue (`not_planned`):

| Kind | Tracker title | Labels | Body marker |
|---|---|---|---|
| probe upload | `[适配探针] 汇总` | `adapter-probe` | `<!-- tracker:adapter-probe -->` |
| game request (both forms) | `[想玩] 汇总` | `game-request` | `<!-- tracker:game-request -->` |
| diagnostics package | `[诊断] 汇总` | `diagnostics` | `<!-- tracker:diagnostics -->` |
| Yui failure type | `[Yui] 汇总` | `yui-report`, `diagnostics` | `<!-- tracker:yui-report -->` |

The tracker is the oldest open issue with those labels whose body holds the marker; with none open the relay opens one and pins it (a failed pin is ignored). Lines: `- [ ] <name> · <date> · 详情和下载 #<n>`; probes go under the `###` section of their reason (a new reason gets a new section); a newer probe of the same game joins its earlier line. Game requests use `- [ ] <game>（N 人：#a #b）`: the same game (name compared after NFKC, case and spaces folded) joins its line and N goes up. Joining a ticked line unticks it. Section and title counts are recomputed on every write. A game request resolved through the evidence API ticks its line instead of closing the (already closed) issue. Website feedback and avatar or profile reports keep their own open issues.

GitHub has no atomic append, so the entries are queued in D1 and the body is rewritten by one worker at a time under a D1 lease per tracker (`issue_tracker_locks`): read, add every pending line, PATCH, read again and check every line is there (a maintainer edit landing in between makes the round run again on the fresh body). A worker that finds the lease taken leaves its row to the holder, who looks again after letting go; the 30-minute cron retries whatever failed (the detail issue stays open until then). Right before each PATCH the body is read once more and the round is rebuilt when anyone (a maintainer ticking a box) wrote since; GitHub has no conditional write for an issue body, so only the time of that one request stays open to a lost edit. A tick goes to the tracker its line was written to, even when that tracker has been closed since. A probe detail issue carries an entry marker (<!-- tracker-entry:<id> -->): when GitHub created it but the answer was lost, the retry finds it instead of opening a second one. A bundle listed through a probe detail issue is not deleted when a better probe of the same game replaces it, so the advertised download keeps working until the link expires. A game request already resolved by the opened webhook before its tracker entry existed is listed ticked. The webhook ignores the new probe detail issues: their body does not start with the legacy probe intro, and the Seed drafts are queued by the upload itself.

Rollout: apply the migration before deploying the code (`npx wrangler d1 migrations apply megulit-relay --remote`, then `npx wrangler deploy`). Code deployed without the table keeps working the old way (detail issues simply stay open) and logs `issue tracker` errors.

Deploy (once):

```bash
cd relay
npx wrangler d1 migrations apply megulit-relay --remote
npx wrangler secret put ADAPTER_ADMIN_TOKEN
npx wrangler deploy
```

Create the GitHub label `adapter-probe` in the repository (issues are opened with it). Maintainer tool: `node tools/adapter-pack.cjs`
(docs/ADAPTER-PACKS.md).
