<a id="en"></a>

# User guide

[MeguLit](../README.md) · [简体中文](guide-zh.md) · [English](guide-en.md) · [日本語](guide-ja.md) · [Releases](https://github.com/ilynthn/MeguLit/releases)

Keep MeguLit open while you play a Japanese visual novel. It reads the line on screen straight out of the game, without screenshots or OCR, and puts furigana and a translation beside it. Click any word you don't know on the game screen and its reading and meaning come up; clicking never advances the story. If the game has a translation patch installed, MeguLit uses that translation.

Ask the AI about a sentence that doesn't make sense, replay a voiced line, and turn the words you looked up into Anki cards with a screenshot and the original voice clip. If you're starting from zero, there are kana and grammar lessons too.

It is also a manager for your galgames, otome games, manga and novels: games on the PC and in Steam go into the library on their own, and the novels and manga you import sit in the same library. The community page brings daily news on games, novels, manga, anime and drama.

## Features

**Home**: switch between games, novels and manga, search, one featured title at a time, rows by genre, and suggestions based on what you have played

<img src="images/readme/home.webp" width="100%" alt="Home">

**Library**: games, otome, novels and manga in one place; switch type at the top left. It scans folders and Steam and finds the Japanese original EXE. Series are grouped into collections; filter by status, length, genre and theme, release date, brand, engine, adaptation and whether Chinese is available, and save a filter as a collection

<table>
<tr>
<td width="50%"><img src="images/readme/library.webp" alt="Library: recent titles, then everything"></td>
<td width="50%"><img src="images/readme/library-filters.webp" alt="Library filters"></td>
</tr>
</table>

**Launching a game** — Select an installed title in the library and click **Launch**. If you have multiple versions, you can choose the Japanese executable on the title’s details page.

**Title page**: synopsis and ratings, an activity log with the words and lines saved each day, your review and notes, reading history, progress and the game profile; launch and switch to Japanese from here

<img src="images/readme/game-detail.webp" width="100%" alt="Game detail">

**Novels and manga**: choose Novels or Manga at the top left of the library. What you are reading lies open at the top; click it to continue. EPUB, PDF, TXT and ZIP / CBZ / CBR / RAR / 7Z manga open directly, archives without unpacking

<img src="images/readme/bookshelf.webp" width="100%" alt="Novels in the library">

**Novel and manga readers**: click a word to look it up, drag to translate. Web novels are paired with a Chinese line under each Japanese paragraph (your own TXT / EPUB / DOCX, or your translation API). Book, scroll and document modes, 10 reading themes. Text inside manga pages can be clicked too, once the recognition component is installed

<table>
<tr>
<td><img src="images/readme/novel-reader.webp" alt="Novel reader: a two-page spread with furigana and the lookup card"></td>
</tr>
<tr>
<td><img src="images/readme/comic.webp" alt="Manga reader: clicking a word in a caption"></td>
</tr>
</table>

<sub>Manga: Give My Regards to Black Jack SHUHO SATO</sub>

**Reading layer and Alt+T**: furigana (the game's own ruby first), click-to-look-up (colloquial and dialect forms too), translated choices, per-speaker colours, drawn in place or floating over the game. <kbd>Alt</kbd> + <kbd>T</kbd> opens the in-game panel; its Appearance page shows live thumbnails of each panel

<table>
<tr>
<td width="50%"><img src="images/readme/native.webp" alt="The game's own text in CLANNAD"></td>
<td width="50%"><img src="images/readme/reader.webp" alt="Reading layer on CLANNAD: furigana, translation and the lookup card"></td>
</tr>
<tr>
<td colspan="2"><img src="images/readme/altt.webp" alt="Alt+T panel"></td>
</tr>
</table>

**Learning**: Anki review with Anki's own scheduler, kana (including yoon and special sounds), grammar N5–N0 with examples from lines you have read, word lists, statistics

<table>
<tr>
<td colspan="2"><img src="images/readme/learning-words.webp" alt="Words: saved words, with the reading, meaning and source line"></td>
</tr>
<tr>
<td width="50%"><img src="images/readme/learning-kana.webp" alt="Kana"></td>
<td width="50%"><img src="images/readme/learning-grammar.webp" alt="Grammar"></td>
</tr>
</table>

**Profile and level**: a profile card with your banner, avatar, level, stats and favourite games, edited in place; others' public cards can be viewed. One level track across Home, Learning, Grammar and the profile; Growth on your profile shows where today's experience came from and each activity's daily cap

<img src="images/readme/level.webp" width="100%" alt="Growth on the profile page: level, learning calendar and level history">

**Community**: opens on Today, with news, anime airing today and new releases; pick games, novels, manga, anime, Japanese drama, US series or films, and anything about works in your library comes first (matched on this PC only). Articles open with click-to-look-up and a translation. Then reading and work charts, words of the day and of the week, discussion and adaptation requests. Posts can carry a line you saved and the work it is from, every work has its own Discussion tab, talk about later parts stays folded, and a bell in the title bar lights up when someone replies

<img src="images/readme/community.webp" width="100%" alt="Community: weekly hot words">

**Tutorial center, Tools and Settings**: the tutorial center (grouped topics with a demo, steps and a "Show me" tour on the real page) and a "?" on every page; Tools grouped by purpose, each card saying what it changes and whether it can be undone; Settings in six groups with pinyin search and live previews, in dark and light themes

<table>
<tr>
<td width="50%"><img src="images/readme/tutorial.webp" alt="Tutorial center"></td>
<td width="50%"><img src="images/readme/tools.webp" alt="Tools"></td>
</tr>
<tr>
<td width="50%"><img src="images/readme/settings-dark.webp" alt="Settings, dark theme"></td>
<td width="50%"><img src="images/readme/settings-light.webp" alt="Settings, light theme"></td>
</tr>
</table>

Also: the **Torch monument (传火碑)**, a 3D page with the names of players who shared calibrations, and a web profile that syncs favourites, word lists and progress.

## Install

1. Download and open the Windows installer from [Releases](https://github.com/ilynthn/MeguLit/releases/latest). If MeguLit is already installed, open the app to update it
2. Choose an install folder and shortcuts, then click *Install* to download the runtime components (about 565 MB, including the furigana dictionaries and AivisSpeech voice engine). Setup installs the Microsoft Visual C++ x64 Runtime if needed
3. Choose your game folder, pick a game and press *Launch*. Play in **windowed mode**. Press <kbd>Alt</kbd> + <kbd>T</kbd> for the menu

The game's story text must be the original Japanese. Needs Windows 11 / 10 x64 and the WebView2 Runtime. MeguLit updates itself; only program files are replaced.

## The Seed and the QQ group

**The Seed** is one small data diff per game and release (no code, no paths or personal data). MeguLit recognises the game and uses the tuned settings; calibrations are shared and hot-updated. More than a hundred games are in [`The Seed/`](../The%20Seed); see [the Chinese section](guide-zh.md#zh-seed) for the full story.

QQ group: **1131267542** ([join on the web](https://qm.qq.com/q/C95LXYb5Sg)), also reachable from the title bar.

## FAQ

- **Translations cut off, or text on the desktop in fullscreen?** Play in **windowed mode**. In exclusive fullscreen the overlay cannot stay on top of the game.
- **Garbled text?** The story must be in Japanese. Otherwise re-pick the text stream from <kbd>Alt</kbd> + <kbd>T</kbd>.
- **Does an update delete my data?** No. Only program files are replaced.
- **Update failed, or still the old version after restarting?** Usually an antivirus (Windows Security, or third-party ones) blocked or quarantined a MeguLit file. Quit MeguLit from the tray, restore the file from the antivirus quarantine / protection history, and add the MeguLit folder (the one containing `MeguLit.exe`) to its exclusions. Then open MeguLit and check for updates again. If it still fails, download the full package from [Releases](https://github.com/ilynthn/MeguLit/releases/latest), extract all of it, quit MeguLit, and copy everything inside the extracted `MeguLit` folder into your install folder, replacing the existing files. Your library, history, settings and downloaded runtime components are kept. If it keeps failing, open an [issue](https://github.com/ilynthn/MeguLit/issues) with the threat name shown by the antivirus and `logs\update.log`; remove the file paths and your Windows user name from the log first (replace them with `***`).

## Repository layout

- `desktop/`: the Tauri desktop host (Rust); starts the local service and manages windows
- `services/`, `core/`: the local service and core logic: game detection, hooks, readings, translation, lookup, Anki, settings
- `web/`: the main UI; `web/reader/` is the reader overlay drawn over the game
- `native/`: the C++ hook DLLs injected into games and the C# helpers
- `engine/`: offline script readers in Rust
- `The Seed/`: per-game, per-release adaptation data (configuration only)
- `setup/`: the installer
- `relay/`: the online service (Cloudflare Worker)
- `site/`: the website and download mirror
- `tools/`: build, release, adaptation and maintenance tools
- `validation/`: tests
- `docs/`: design notes and session notes, starting at [docs/README.md](README.md)
- `vendor/`: adapted LunaHook source and the old app, kept for reference
- `.github/`: CI and signing workflows

GPL-3.0-or-later · [LICENSE](../LICENSE) · [THIRD-PARTY.md](../THIRD-PARTY.md)
