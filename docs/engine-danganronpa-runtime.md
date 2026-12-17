# Spike Chunsoft PC dialogue

## Public WAD dialogue placement

The x86 version profiles for ダンガンロンパ 希望の学園と絶望の高校生（弹丸论破 希望的学园和绝望的高中生） and スーパーダンガンロンパ2 さよなら絶望学園（超级弹丸论破2 再见绝望学园） set `draw.engineTable.dialogue` to 1 or 2, `draw.roles`, `draw.sourceHide` bit 1 and `page.engineRows`. V3 and unrecognised versions have no dialogue table.

* Before attaching, HookNative publishes the version table. If the library lookup is still pending, the bound window's executable hash selects the bundled table without a sentence grant. MeguLitHook32 checks the executable hash and the dialogue call sites. The existing selected source supplies the reader's text. While the reader owns placement, `core/spike-draw.cjs` sends the current line's UTF-16 FNV-1a tag, excluding blanks and line breaks. A line needs at least one hiragana or katakana character to receive a grant. The game keeps pure kanji, punctuation and non-Japanese opening lines visible: for those the reader writes `keep=<tag>` in place of `tag=<tag>`, so every sentence it holds gets an answer.
* The grant follows the reader owning the text (`enabled`: bound, cover on, 隐藏游戏原文 on), not the controller's plan. These games' only source is the generic `WideCharToMultiByte` stream, which cannot write back, so `HookControl` never leaves its `read` plan (`hookProfile` stays `read`). The user's read mode is `hookHide` off. Until 2026-12-17 the grant also required a non-`read` plan, so the app never wrote a tag and the original stayed on screen; the earlier checks forced `embed` or wrote a diagnostic grant by hand.
* Every `WideCharToMultiByte` call site is a stream. File names and rows of the shown line with their colour codes change in the other streams and pass for menu labels. While the adapter reports a granted page as visible, `leaveCheck` in `core/hook-native.cjs` decides nothing; after the game clears the page it works as for any game.
* `DanganronpaDraw.h` tracks the LIN 02 row reset, both dialogue printing paths and their allocated glyphs. Only matching dialogue slots return zero opacity during the main pass. The game keeps its original text, advance, fade update and other sprites. A slot reassignment, mismatched line or withdrawn grant ends the hide.
* Returning from the controls menu can replay a line without a new LIN 02. The dialogue printer must return to the same first pen with the same script tag. Only its newly allocated sprites belong to the replay.
* DRAWRUN reports carry positions in the 960×544 canvas in chunks of up to 16 cells. Multi-part pages repeat after 500 ms to recover from missing chunks. The reader ignores an identical completed report.
* The reader learns a sentence from the text stream a few frames after the game starts printing it. While `srcHide=1`, a new page therefore stays undrawn until the control file answers for it (`Gate` in `DanganronpaDraw.h`), the first page of a run included: its `tag=` keeps it undrawn and starts the DRAWRUN reports; its `keep=`, or any answer newer than the page that is not its tag, releases it to the game. An unanswered page re-reads the file at every frame for one second and is then drawn by the game; after such a page the next one is not held until the reader answers again, so a skip or a reader without a text stream costs one wait and nothing after it. An answered page re-reads the file every 250 ms. A held page sends no DRAWRUN.
* The adapter maps the canvas to the PC port's 16:9 picture. The reader fits the original cells to the new client on resize, including during typing. A pen at (36,422) lands at (72,838) in 1920×1080 and (36,509) in 960×720. Closing a partially printed page retires the whole sentence and its translation.
* The advance icon sits at the right edge. These versions set `placement.translationButtonRows` to 0 so a two-line page can use the space below its last row for the translation without moving it up over the speaker name.

Offline checks use `validation/danganronpa-draw.test.cjs` and `native/megulithook/selftest/run-danganronpa-draw.cmd`. The latter optionally takes the two local executable paths in series order for read-only layout checks. A diagnostic grant for a measured line can verify opacity and geometry independently of stream selection. Japanese end-to-end acceptance still requires live dialogue, choices, nameplates and trial text in windowed and fullscreen modes.

2026-12-17 hidden-desktop run (DR1 `3bce4541…`, a test copy whose first eight opening lines were replaced with Japanese text, HookBridge + MeguLitHook32 of 1.4.46, `HookNative` + `HookControl` + `OverlayPlacement`): stream auto-selected, plan `read`, every line with kana granted, hidden and placed at (72,838) in 1920×1080; a line left on screen for 28 s stayed hidden; `……` and a Chinese line stayed with the game. Measured with that hook: the grant reached the game about 0.25 s after a page began (the 250 ms poll after the first miss), so the game drew the first seven or eight glyphs of each line before the hide started.

2026-12-18, same copy and chain with the hook rebuilt from this tree (`Gate`): the reader's answer reaches the control file 55 to 82 ms after the player advances (440 ms once, while the whole machine stalled for 1.5 s), and the page is undrawn for that time. Seven lines with kana: the first report of each carries one or two cells, seven for the first line of the run, whose stream selection took about 0.23 s. 354 frames at 8 to 10 per second, from before the first line through the lines after the seventh: none shows dialogue the reader hides; `……` and the Chinese lines appear with the game's typewriter. The first line stayed hidden for 21 s. The frames are 0.1 s apart, so a single drawn frame would not show in them; that case rests on the offline check of the first frame. The reader's own picture, nameplate dialogue, choices, trials and fullscreen were not part of these runs.

## Private DR1 PC source candidate

This is an ordinary LunaHook UTF-16 source stream, named `DanganronpaPcText`, with no embedding flags. It adds no DRAWRUN/CHARS geometry, role classification or replacement path. The exact PC LIN `0x02` handler's complete source reaches the existing HookBridge output handler, HookNative and Reader. It is not a PSP hook or the unrelated Chunsoft company hook

Default `draw.spikechunsoftInput` is false, version scoped. Public versions keep this private stream off. The native engine is registered in the x86 engine collection, but installs no text hook unless the control file explicitly says `spikechunsoftInput=1`, the executable is exact, and the three Japanese resource files have their exact hashes. A connected session must start with its private grant already prepared. Root's glue flushes the control file before bridge startup. After withdrawal, restart the game to obtain a new private grant

## Exact private entry

Engine: `spikechunsoft`; capability: `diagnostic-input`; draw: `{spikechunsoftInput:true}`

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| DR1_us.exe | 3459728 | 9debd9f6aed2339e540aa9526ea3f16f38ad91c19ad9a842a5b0b2fab21303e3 |
| dr1_data_jp.wad | 1283334650 | 338d0c440b9f576070d4fbd33390c837475a18062ea0ac536684c851126d3b03 |
| dr1_data_keyboard_jp.wad | 90245979 | db3d0394e821a885e6a73bc71d156674503b5017e7021286bf071b0cf6942c99 |
| drlanguage.txt | 8 | be4ee906d3efecfc34a94a6cd378633a67f7f35d5abbc3f498715ac5dcbee54f |

Measured source helper RVA `0x50c00`, permitted return RVA `0x48d3d`, opcode dispatcher `0x4e169`, opcode handler table `0x2953a8`. The callback checks current opcode `0x7002`, consumed big-endian text ID, and equality between argument zero and the script state's indexed text pointer. Only measured CLT colour tags and a leading BOM are removed; line breaks remain. Bad pointers, oversized strings, invalid UTF-16 and unexpected CLT grammar are dropped whole. Source text and game arguments are never rewritten. In-memory verification handles relocation of the dispatch table operand

## Root integration

No shared HookNative, Reader, bridge or owner API file is overwritten by this branch

`tools/engine-sigs/danganronpa-root-glue.cjs` exports pure transforms `hookSource(currentHookNativeText)` and `ownerSource(currentOwnerApiText)`. Root should apply them to its own current files, inspect the diff, then run the replay. Anchors must be unique; repeated application fails. The incremental changes are:

- Add `spikechunsoftInput` to owner API's accepted draw key set; its existing engine-specific Input/diagnostic capability checks remain in force
- Handle the reserved ordinary hook source with `danganronpa-pc-source.receive` before normal `sourcePage`; unrelated Luna streams retain their current path
- Gate source, deferred delivery and final emission on the opaque grant, exact bound process/birth, profile, and source receipt. Origin strings alone grant nothing
- Flush the explicit input control before starting HookBridge, and retain that transport when only this input flag is enabled
- On owner revocation, clear only the source belonging to this engine. Preserve a later unrelated Luna source

Root's real owner API and HookNative were tested through these in-memory transforms, with no shared source writes. The actual source hashes are in `root-owner-replay.json`. Stop/retry/nativeRuby/Artemis/Unity logic is preserved by the incremental transform. Root remains the only deployment owner and must rebuild its unified DLL after merging

## Automated evidence

Evidence directory: `H:/MeguLit-Work/night-1423/dangan-runtime`

- Exact installed DR1 binary: unique dispatcher and helper signatures; DR2/V3 are negative controls
- Private x86 DLL compiled in this task's own native tree; root must compile the final merged DLL
- Native callback selftest uses LunaHook's actual hook_context/HookParam/TextBuffer types and a relocated, non-executing copy of the actual EXE image. It tests opt-in/off, wrong caller/opcode/pointer, bounds, UTF-16 and withdrawal
- Actual JP WAD entry `Dr1/data/us/script/e00_001_000.lin`, 11916 bytes, SHA `d1a05e2c35b67d3882ef328f33260f883a5e7c96c53c1dbe3e530526fc52c79e`: four verified text references at file offsets 113, 129, 197 and 211 drive the production callback. This is a static-resource replay, not a game runtime tape
- The four callback outputs pass through the real compiled HookBridge OnOutput handler to standard hookSource JSON, then root's actual opaque API and transformed HookNative into the actual Reader service/immersion model. History, revoked input and missing authority are refused; withdrawal clears the private source
- Actual deployed test Reader webpage in headless Edge: four complete Japanese DOM sources, standard translation requests, explicit substitute translation visible, clear event removes the source, no page exceptions. Source checkout bootstrap failed because generated local-font.js is absent; the deployed resource closure was used explicitly. No dummy script replaces it

No game has been started for these proofs. No final gameplay, translation quality, clickable dictionary card or in-game geometry/hiding acceptance is claimed

## Coverage and owner checklist

| Capability | This candidate |
| --- | --- |
| DR1 exact PC complete source | Implemented; runtime game delivery awaits owner |
| Speaker name | Missing; speaker byte is not promoted to a name |
| Choice/menu roles | Missing; LIN text input alone does not classify them |
| Native coordinates/ruby | Missing |
| Hide/embed/writeback | Missing; original rendering is retained |
| DR2 | Not enabled; its second text branch is still unclassified |
| V3 | Excluded; separate x64/WRD family and encrypted code |

After root integrates/deploys and enables only the exact private entry: launch DR1 Japanese, start a new game and advance at least ten lines. Confirm `DanganronpaPcText` appears and Japanese follows in Reader; test translation and word lookup, then open/close a game menu and return. Report stale text, skipped lines, mixed choices/names, layout and lookup issues individually. Toggle off to confirm no further private text arrives. Send hook-diagnostics.log and hook-events.log plus the DLL/EXE receipt if it fails. Do not mark the game ready before root's actual DLL and private metadata are in place

## Source audit, in order

No external GPL implementation is copied into the new adapter. Existing MeguLit runtime APIs are reused, and the PC addresses/fields are measured from the local executable

1. LunaTranslator/LunaHook: preserved build tree revision `f72381db9d8b63e9192221b01cbad1cb90c4048a`, and current upstream revision `7772ec7bb186bd3773bb534dcbc8655a4a364150`, GPL-3.0. `src/NativeImpl/LunaHook/LunaHook/engine64/Chunsoft.cpp` targets かまいたちの夜×3; `emulators/ppsspp_1.cpp` contains Danganronpa PSP hooks. Neither supplies this PC path. Current tree/file receipt: `luna-current-source-audit.json`
2. Dangetsu/vnr revision `d2b9bad6af9577f639ce47171d506c9fbf401984`, GPL-3.0, `Frameworks/Sakura/cpp/plugins/vnrhook/src/engine/engine.cc` and `match.cc`: no Danganronpa/DR1_us/DR2_us match in the inspected engine implementation/registration files
3. Artikash/Textractor revision `df5b830d1757a66aa162f8081e99d42c9bd50488`, GPL-3.0, `texthook/engine/engine.cc` and `match32.cc`: no same-game PC match in those inspected files

Earlier MeguLit candidate `c4e1e72e` supplies measured executable excerpts and the input-chain evidence. Its unregistered diagnostic logger and adapted GPL LIN parser are not imported. Existing MeguLit `spike-wad.cjs` is reused unchanged for read-only resource extraction. New production code is the exact PC source adapter and its private receipt gate; no old runtime logic is removed or demoted

## PC 发行包的日文文本检测

详情页与后续的数据补齐工具共用 `services/game-language.cjs` 导出的同步函数 `japaneseData(dir)`。传入当前发行版目录，界面也可以读取 `cn_version_guide` 返回的 `japaneseData`。不执行下载，不返回本机路径或台词

- `edition` 为 `dr1-pc-wad` 或 `dr2-pc-wad`，由 AGAR 目录里的 Dr1、Dr2 剧本路径决定。没有识别到剧情组或两作混放时返回 `null`
- `languages` 由各组 LIN 正文抽样推断。配音、键位资源、程序名、目录里的语言代码及 drlanguage.txt 均不能证明日文剧情存在
- `status` 为 `available`、`missing` 或 `unknown`。有日文剧情时为 available。只有未分类的剧本、日文包损坏或日文目录无法读出语言时不推荐补包。额外的未分类辅助组不影响已识别的中英文剧情。抽样不能证明每一章的语言
- 仅 missing 给出 `missingPackages` 和 `remedies`。前者是缺失的日文剧情资源对应的标准包名（dr1_data_jp.wad 或 dr2_data_jp.wad），同名空壳不能满足要求。后者按安装来源列出可选方式。Steam 安装清单与当前目录匹配时，首选 steam-language，即在 Steam 游戏属性中将语言改为日本語，由 Steam 下载 `*_jp.wad`。单独的 appid 或作品资料不能触发这项建议。非 Steam 中文包另说明启动器的配音选项。`japanese-edition` 表示日文版，`japanese-text-patch` 表示适配当前发行版的日文文本补丁。它们不表示已找到可用的下载源
- 这是剧情文本可用性判断。上面的私测钩子另有精确版本及键位包要求，本接口不会启用它
