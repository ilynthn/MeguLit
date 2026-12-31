<div align="center">

[简体中文](README.md) &nbsp;·&nbsp; English &nbsp;·&nbsp; [日本語](README.ja.md)

<img src="docs/assets/logo.webp" width="320" alt="MeguLit">

<h3>Manage your visual novels, otome games, manga and novels, and learn Japanese from them</h3>

**[Get MeguLit](https://github.com/ilynthn/MeguLit/releases/latest)** &nbsp;·&nbsp; **[Website](https://megulit.com)** &nbsp;·&nbsp; [User guide](docs/guide-en.md) &nbsp;·&nbsp; [Report a problem](https://github.com/ilynthn/MeguLit/issues)

[![Version](https://img.shields.io/github/v/release/ilynthn/MeguLit?style=flat-square&label=version&color=e0a84b)](https://github.com/ilynthn/MeguLit/releases/latest)
[![Platform](https://img.shields.io/badge/Windows%2010%20%2F%2011-x64-3b2124?style=flat-square)](#install)
[![License](https://img.shields.io/badge/license-GPL--3.0--or--later-8b1e2d?style=flat-square)](LICENSE)

<picture>
<source media="(prefers-color-scheme: light)" srcset="docs/images/readme/library-light.webp">
<img src="docs/images/readme/library.webp" width="100%" alt="The MeguLit library: a row of recent titles, then everything you have">
</picture>

</div>

Everything you play and read sits in one library that remembers where you stopped and how long you spent. When you play a Japanese original, furigana, a translation, word lookup and voice appear on the game screen itself, and one click turns a line into an Anki card. Novels and manga open here too, with the same lookup.

The interface is available in English, Chinese and Japanese. The screenshots below show it in Chinese.

## One library for all of it

Pick your game folder and the games on your PC and in Steam add themselves. Drag in novels and manga to import them. EPUB, PDF, TXT and the usual manga archives open directly.

Visual novels, otome games, novels and manga each get their own page. The novels page keeps the ones you are reading lying open, and a click takes you back to your page.

<img src="docs/images/readme/bookshelf.webp" width="100%" alt="Novels in the library: two you are reading lie open, the rest are below">

Open a title to see which days you read it and which words and lines you saved on each. Your review and notes go here as well.

<img src="docs/images/readme/game-detail.webp" width="100%" alt="The CLANNAD page, listing words and lines saved that day">

## Open something and start learning

MeguLit reads the line the game is showing and draws it again in the same place, with furigana on top and a translation underneath. Click a word for its reading and meaning. The story does not advance when you do. If the game has a translation patch installed, MeguLit shows that translation.

Voiced lines play the original recording. Unvoiced ones are read aloud with speech synthesis.

<img src="docs/images/readme/reader.webp" width="100%" alt="The CLANNAD text box with furigana, a translation and the lookup card for 側">

Novels get the same furigana and lookup. Drag across a passage to translate it.

<img src="docs/images/readme/novel-reader.webp" width="100%" alt="A novel open as a two-page spread, looking up 望遠鏡">

You can click the text inside manga pages as well. The first time, the app walks you through installing the recognition component.

<img src="docs/images/readme/comic.webp" width="100%" alt="Clicking 卒業 in a manga caption, with the lookup card beside it">

<sub>Manga: Give My Regards to Black Jack SHUHO SATO</sub>

Words you look up stay on the Words page next to the line you met them in. An Anki card made from one carries the screenshot and the original voice clip. If you are starting from zero, there are kana lessons and a grammar course that begins at N5.

<img src="docs/images/readme/learning-words.webp" width="100%" alt="The Words page: saved words on the left, the reading, meaning and source line on the right">

<a id="install"></a>

## Install

1. Get the installer for your system from [Releases](https://github.com/ilynthn/MeguLit/releases/latest).
2. Install the runtime components when asked. They are about 565 MB to download and take about 1.8 GB of disk space. Choose your game folder and let the scan finish.
3. Open a title in the library and click **Launch**. Play in **windowed mode** and press <kbd>Alt</kbd> + <kbd>T</kbd> to change the font, translation and position.

MeguLit runs on Windows 10 and 11, x64, and needs WebView2. The installer adds the Visual C++ runtime if it is missing. On a Mac, read the [install notes](tools/macos/MeguLit-macOS-Install.md) and the [Wine limits](docs/macos-wine.md) first, then pick the package for your chip when the release has one.

## Which games work

To learn Japanese you need a version whose **story text is in Japanese**. Translated menus are fine.

Common engines are supported, including KiriKiri, YU-RIS, Artemis, BGI, Siglus, Ren'Py and Unity. Results differ between titles and editions on the same engine, so look up a specific game in [The Seed](The%20Seed). If MeguLit can't read a game, [tell us](https://github.com/ilynthn/MeguLit/issues) its name and edition.

## Documentation

The [user guide](docs/guide-en.md) covers each page, and the [FAQ](docs/guide-en.md#faq) covers what usually goes wrong. For changes, see the [latest release notes](docs/release-notes.md) and the [release history](docs/release-history.md).

## Contributing

Read the [contribution rules](AGENTS.md) first, then the [repository layout](docs/guide-en.md#repository-layout) and [architecture notes](docs/architecture.md). Bug reports, support for one more game and a better translation of one string are all welcome.

MeguLit is free and released under [GPL-3.0-or-later](LICENSE) with a few [additional terms](ADDITIONAL_TERMS.md). If you like it, you can [support it](docs/support.md).

## Credits

[LunaHook](https://github.com/HIllya51/LunaHook) for text hooking, [JMdict / EDRDG](https://www.edrdg.org/jmdict/j_jmdict.html) for the dictionary, [SudachiDict](https://github.com/WorksApplications/SudachiDict) for word segmentation, [KanjiVG](https://kanjivg.tagaini.net/) for stroke order (© Ulrich Apel, CC BY-SA 3.0), [AivisSpeech](https://aivis-project.com/) for speech, [Tauri](https://tauri.app/), and [Anki](https://apps.ankiweb.net/) with AnkiConnect. The rest are in the [full credits](README.md#致谢) and [THIRD-PARTY.md](THIRD-PARTY.md).

<sub>Free code signing provided by <a href="https://about.signpath.io">SignPath.io</a>, certificate by <a href="https://signpath.org">SignPath Foundation</a> · <a href="docs/CODE-SIGNING.md">Code signing policy</a></sub>
