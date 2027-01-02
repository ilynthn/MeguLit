// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-21 (owner: 「做引擎适配差分和游戏差分，每个游戏都不要互相影响」) the kernel layer of the game profile.
   Every place where MeguLitHook behaves differently per engine or per game reads one of these keys (core/profiles/index.cjs
   profileFor). A value here is the kernel's own behaviour for every game; null means "the kernel decides as before".
   An engine file (engines/<id>.cjs) or a game file (games/<gameKey>.cjs) may only set keys that exist here: a new branch in
   the kernel first adds its key here with the old behaviour as default, then the one engine or game that needs it sets it.
   Arrays replace, they never merge: a game that sets choice.filters owns the whole list. */
module.exports={
 // Engines that poll a mouse device need the physical wheel over the game beside a lookup card.
 /* 2026-12-22 (Tokyo Pandora Gate (RPG Maker MV), 塩味の夢の中（在咸味的梦中） (TyranoScript), games nobody calibrated: a click on an
    option MeguLit drew over the game's hidden one did nothing) true = the options MeguLit draws in place of the game's hidden ones,
    with their furigana and translation, hand a press only on them, and its release, to the game's window (web/reader/modules/
    interaction.js toGame, native/ReaderPointerGate.cs PassedOn). 2026-12-26 (maintainer): the kernel does so in every game, or a press on
    a reading or a translation over an option did nothing; what a click on an option's own text does is the player's switch
    (choiceTextToGame, core/game-style.js). false = such a press is MeguLit's (#133) */
 input:{keepPhysicalWheelOutsideLookup:false,choicesToGame:true},
 diagnostics:{
  gpuDrawProbe:true,
 },
 // Automatic Japanese line-height offsets from the reader's 1.95 em baseline.
 layout:{
  defaultLineOffset:-.55,
  defaultRubyLineOffset:-.45,
 },
 source:{
  ocrDialogue:true,
  /* 2026-12-07 (素晴らしき日々 ～不連続存在～: the opening quotes 「6.41 世界の意義は世界の外になければならない、…」 are pictures shown while the
     dialogue box is away; since the capture budget (#1562) a scene that hides the dialogue box stops every capture, so the art scan never
     read them and they had no reader line). true = each settled page of such a scene (the scene change, then each click on it) gets one
     OCR art scan, read like any OCR line (core/gal-native.cjs visualEvent, native/CaptureSchedule.cs mode 5). false = the kernel: no
     capture while a scene hides the dialogue box */
  ocrScenePages:false,
  scriptSemantics:false,
  /* KiriKiri: the message layer's own report of what it drew up to each click wait is the line; a text stream that hands over a whole
     script row is cut there (core/drawn-pieces.cjs). false = the kernel: the stream's row is the line */
  drawnPieces:false,
  /* 2026-12-23 (Ren'Py and Unity games nobody calibrated): the sentence the engine laid out is the line, the text streams are only
     read until the engine reported one (core/engine-lines.cjs). false = the kernel: the selected stream is the line */
  engineLines:false,
  /* 2026-12-25 (Ren'Py, started again): with engineLines, the text streams wait for the engine's first sentence as well. false = the kernel:
     they are read until the engine reported one */
  engineLinesFirst:false,
  /* 2026-12-22 (塩味の夢の中, TyranoScript on NW.js, never calibrated: the web path hid the dialogue, no generic hook stream said it, and the
     reader stayed empty) a web engine's own page (core/text-paths-web.cjs: TyranoScript's message layer, RPG Maker MV/MZ's
     Window_Message) is the line: the path is prepared at launch without the owner switch, every finished sentence it reads is the
     reader's line (core/rpgm-source.cjs), and while it reads, other sources wait and the generic hook's idle heartbeat does not retire
     the line. false = the kernel: the web path only with preferences.ownTextOutput, the line comes from the hook */
  textPath:false,
  // Use the matched instruction's name, options, voice and ruby in the reader.
  scriptReading:false,
  /* 2026-12-05 (ライムライト・レモネードジャム（聚光灯下的青柠恋曲）: 「お？　おかえり」→→走る／道／靴（男）【遅い】) sound captions that open with two
     arrows and end in 【…】 are no line, alone or glued to one (core/line-once.js stripStageNotes, core/language-tracks.cjs
     soundCaption); false = the kernel: only ■-style stage notes */
  arrowSoundCaptions:false,
  scriptSpeakerCommentPrefix:'',
  // Carry authored keyword colours from a dialogue printer that supplies Unity rich text.
  inlineColors:false,
  speakerColors:false,
  formLabels:false,
  /* A Unity text box line the bound script holds only as a speaker name is the name box sent in the same batch, not text. */
  scriptNameLines:false,
  /* A Unity text box whose whole text is one line of the bound script is that line: its indented or bracketed second row is not a new paragraph. */
  scriptWholeBox:false,
  /* Utage text tags in the hook text (<dash=2> is a two-character dash, <speed>, <em> … only steer display): read by core/utage-text.cjs. */
  utageMarkup:false,
  /* Artemis64x: retain a quoted message split across one callback batch; only a measured version opts in. */
  artemisQuoteSpans:false,
  // EmbedBGI can finish a spoken line in several callbacks within the same flush.
  bgiQuoteSpans:false,
  artemisIetPages:false,
  /* 2026-12-08 emulators (yuzu family, PPSSPP, Vita3K, PCSX2): in hide mode the hook writes the blanked line into the game's own string
     in the emulated machine (native/megulithook/GuestText.h). Not yet seen in the full MeguLit on a real game, so off: an emulator
     stream is read-only, exactly as before. true = the bridge lets the emulator streams it selects write back. */
  emulatorGuestWrite:false,
  /* 2026-12-18 a Unity title on yuzu/Eden that the hook's table has no row for and whose diff names no method of its own: the hook
     finds the Unity UI text setters (native/megulithook/UnityTextSetters.h) in the IL2CPP runtime's records and reads them (the control
     file's #yuzuunity line, YuzuEngine.cpp). Off here; the Switch layer (core/profiles/engines/yuzu.cjs) turns it on */
  yuzuUnitySetters:false,
  /* 2026-12-18 (ときめきメモリアル Girl's Side 4th Heart（心跳回忆 GS4）, on Eden: a debug console, a Unity text the game fills with its
     middleware's log, held Japanese lines and was selected before the first dialogue) RegExp sources on a line: a stream (one text
     component at one caller) that ever shows a line they match is a log console, never selected and never sent to the reader
     (native/HookBridge.cs LogStream). [] = the kernel: no stream is taken for a log */
  logStreamLines:[],
  /* 2026-12-06 (ピオフィオーレの晩鐘 -Ricordo-, IET: the last line stayed over the title after a soft reset, under the full-screen menu
     and over the logos) the id of the top-level layer the game's own scripts keep the text window in (this game: POSZ_MAIN_WIN = 900).
     The hook reports what the script tags did to a layer (native/megulithook/ArtemisTags.h); with the id declared, the reader's line
     leaves and comes back with that layer (core/artemis-dialog-layer.cjs). null = the kernel: the layer facts are ignored */
  artemisDialogLayer:null,
  /* #1143 HookBridge streams (RegExp sources on the stream name, e.g. '^YU-RIS2?$') never auto-selected as the dialogue stream; their
     text stays auxiliary (choice candidates) even before a dialogue stream is chosen. [] = the kernel: any stream may be taken */
  autoSelectSkip:[],
  /* 2026-12-06 (#1872 WHITE ALBUM2（白色相簿2）, first run on a PC: the bridge selected the read-only Leaf stream and, in the same click,
     its writable EmbedLeaf stream; the writable stream's history still ended with the sentence before and was sent as the line on
     screen, so the reader stayed on 「あ…」 over 「とうとう、降ってきた。」) false = a stream's history is not sent as the line on screen
     right after a live line of the same click (native/HookBridge.cs HistoryCurrent). null = the kernel: the history is sent whenever
     the newly selected stream has not spoken yet */
  historyAfterLive:null,
  /* 2026-12-22 (TRUE REMEMBRANCE: the stream picked on another thread handed over the sound file name 「水滴」 as it was chosen): a menu,
     file or resource name is refused also from a stream's history and when the stream was chosen on that very text
     (native/HookBridge.cs UnshownLabel). false = the kernel: only a live text of a stream already selected is checked */
  labelRecheck:false,
  /* 2026-12-23 (モノクローム・エンパイア, YU-RIS, on its title page: a read-only string stream handed over 149 characters the script
     had only loaded — file names, place names, the name-entry prompts — and the reader showed them with a translation, down past
     the game window) true = a line of a text stream that cannot write back is shown, and translated, only once a layer says the
     game is drawing it: the glyph layer rasterised characters of it, an engine or the GPU layer reported its draw, or the page
     locator found it on the window (core/drawn-proof.cjs). A line no layer saw is not shown; the reader steps aside until the
     next line that is. false = the kernel: every line of the selected stream is shown */
  drawnOnly:false,
  /* 2026-12-22 (TRUE REMEMBRANCE: 「…尋ね／る。」 came back as two rows): a Japanese row the game's box wrapped is joined before it goes to
     the translator (core/translation-format.cjs joinWraps). false = the kernel: the line goes out with its breaks */
  joinWraps:false,
  /* 2026-12-24 (a RealLive game nobody calibrated: 「灰色の雲に覆われている空が、…」 came as 「てい」「空が、目の」「た。」, so no line was the
     one the engine's layout reported and the box stayed empty) true = the text stream hands over each character as the game types it,
     so the bridge waits its usual rest for the whole line, also where it would cut that short (native/HookBridge.cs ReaderFlushDelay).
     false = the kernel */
  typedStream:false,
  /* 2026-12-25: [漢字*よみ] in the hook text is a word with its reading, not five characters of the line (core/source-ruby.cjs, HookBridge
     BracketRubyBase). false = the kernel: the text stays as it came */
  bracketRuby:false,
  /* 2026-12-25: └┐ and └──┐ inside a line are the pieces some fonts draw a long wave dash from; read as that many ～ (never a table in
     a game's dialogue). false = the kernel */
  boxLineWave:false,
  /* 2026-12-06 (#1872 WHITE ALBUM2（白色相簿2）: the opening monologue is eight cards inside the video mv01, no script line carries
     them) subtitle tracks of videos whose text is part of the picture: [{cue, skip?, lines:[{start, end, ja, zh?}]}]. cue = the
     script string that plays the video, as the hook reports it; start / end = milliseconds from the video's first frame; ja = the
     line exactly as drawn; zh = an official or patch translation when one exists (left out: the reader's translator translates
     ja); skip:'input' = the player's click or key skips this video, so the track ends with it. While a track runs the reader
     shows its lines by the clock and the picture is not read (core/movie-track.cjs). [] = the kernel: such text is whatever the
     art scan reads. A source of text, not a draw permission: it lives under source */
  movieTracks:[],
  /* 2026-11-27 (ファタモルガーナの館) HookBridge streams (RegExp sources on the stream name, e.g. '^Krkr2wcs$') that, once selected, are never
     left for another stream with more dialogue lines (a fresh session left Krkr2wcs in the prologue and the page hide never ran).
     [] = the kernel: the selected stream may be left */
  keepStream:[],
  // A framework can route declared UI text separately from dialogue.
  uiTextRoute:null,
  /* 2026-11-27 (アイキス3 sexy, NeXAS: the hook text carries the engine's display codes, 「…ありました。@t0650ありましたね……？」@k; the
     glyph hide walked the raw string, lost its place at @t0650 and the rest of the line showed) RegExp sources removed from the
     selected stream's line before anything uses it (native/HookBridge.cs StripCodes: glyph hide, reader, translation); a pattern
     with a capture group keeps the group (ruby base). [] = the kernel: the line as the hook gives it */
  stripCodes:[],
  /* 2027-01-01 (うたわれるもの 散りゆくものへの子守唄（受赞颂者 致逝者的摇篮曲）: 「グアッ!!?」 was read as 「グアッЩ」): the engine keeps several marks in
     one cell of its font under a letter Japanese text never uses. {letter: what the cell shows}: the reader gets those marks, side by side in
     the cell (core/glyph-letters.cjs). null = the kernel: the text as the hook gives it */
  glyphLetters:null,
  /* 2026-11-27 (ハミダシクリエイティブ, Artemis2) HookBridge streams (RegExp sources on the stream name) that are the engine's per-glyph
     layout call (one glyph or one ruby base per call, the line joined afterwards): every short piece is blanked while the line is hidden.
     [] = the kernel: a short piece follows the label rule (kanji / katakana pieces go back unchanged) */
  embedGlyphPieces:[],
  /* 2026-11-28 (アオイトリ, CMVS: one context of the dialogue hook sends only the glyphs drawn for the first time, its sibling the whole
     line 1-10 ms before or after it) HookBridge watches same-hook siblings for a first-glyph context: an all-new early line of the
     selected stream waits up to 60 ms for the sibling's line, the whole-line sibling takes the selection in either order
     (native/HookBridge.cs FirstGlyphLine), and a short quoted first line (『ねえ』) can be auto-selected.
     false = the kernel: lines are handled at once, no sibling is preferred, the first line needs four kana or kanji */
  firstGlyphSiblings:false,
  /* 2026-12-23 (euphoria, no seed: the opening line 「――…………………。」 has no kana, its stream was chosen at the second line and the
     first stayed the game's): with no stream chosen yet, a line of a stream that writes back chooses it when it ends as a sentence
     and holds no Latin letter, digit or sign, whatever else it is made of (HookBridge FirstSentence). false = a first line needs kana. */
  firstSentence:false,
  /* 2026-12-14 (沙耶の唄 with its Japanese files back: the bridge picked the stream that carries only the font name 「ＭＳ Ｐゴシック」)
     true = a stream whose thread samples are two different lines of the running script takes the selection from one that never
     gave a script line (core/hook-native.cjs scriptStreamPick); a stream the player chose stays.
     false = the kernel: the bridge's own pick stands */
  scriptStreamPick:false,
  siglusDbsNameColumn:null,
  /* 2026-11-27 MeguLit-Adapter: how this game's built-in version layer is found. 'exe' = the kernel as before: only the exe's
     SHA-256 (The Seed versions/<sha>.json). 'prints' = when the exe hash misses (no-DVD, update, a Chinese patch's renamed exe), the
     version whose recorded prints (game.json ext.versionPrints: exe head, PE version, script-source print, main pack print) match
     this copy is taken as a candidate: applied low (under this PC's calibration, like a skeleton seed) so the self-check gate decides */
  versionMatch:'exe',
 },
 placement:{
  /* where the first line of a page is anchored: null = kernel (glyph records, then the text box); 'glyph' | 'box' | 'page' */
  firstLineAnchor:null,
  /* Dialogue body in reference canvas pixels. It follows the aspect-preserving game viewport. */
  dialogueArea:null,
  // In a fixed reference area, scale the text to the game image and fit translations above the area's bottom.
  fitDialogueArea:false,
  // Use both authored text layers and prefer existing dialogue write-back over a trial glyph line.
  messageWindow:false,
  scriptLayout:false, // Use the text window authored for the active script record.
  /* 2026-12-23 a line without a scripted window stands where the engine's own text layer that holds it stands, in that layer's
     character size (core/engine-body-row.cjs; an engine whose hook probes its layers). false = the kernel: the default box */
  engineBody:false,
  /* Native name box in reference canvas pixels, reserved when a translation goes above the Japanese. */
  speakerArea:null,
  /* The game's own small buttons under its text, in reference canvas pixels: a row of the translation at their height ends before them. */
  buttonArea:null,
  /* 2026-12-18 cover mode (the user turns it on in Alt+T; the program never does): a reader frame over the game's dialogue box, with
     the reader's own text in it. coverFrameLook is only this game's default look; the user's pick in Alt+T wins. 'blend' = the box's
     own picture taken while it was empty (an opaque box), 'blur' = the game picture under the frame blurred (no box, or a translucent
     gradient bar), 'panel' = MeguLit's glass in the box's shape and colour, 'paper' = milky paper with ink text (2026-12-22; the user-facing name
     of cover mode is now 悬浮框, the keys keep their names). null = the kernel's default ('panel').
     coverFrameArea = the box in reference canvas pixels (null = dialogueArea, else the reader's text box); coverFrameRadius = its
     corner radius in the same pixels (null = the kernel's). None of the three changes anything while cover mode is off. */
  coverFrameLook:null,
  coverFrameArea:null,
  coverFrameRadius:null,
  /* extra pixels (game client) added to the Japanese line's top, after the kernel placed it */
  lineOffsetY:0,
  /* while the glyph layer blanks the selected writable stream, a line not yet seen hidden is drawn by the reader (false = the
     kernel: the game draws it itself until a hidden glyph comes back) */
  drawWhileBlanking:false,
  /* Keep the Japanese origin measured by the game. Otherwise an anchored Japanese
     line itself can move up to clear the game UI. Translation never moves the source. */
  translationGrowsDown:false,
  /* Legacy profile field. Every translation placement now uses translationButtonRows. */
  bottomReserveLines:1.3,
  /* Unavailable rows above the client bottom, in game glyphs or the reader's Japanese size.
     0 uses the full client. CHAOS;CHILD declares 2 for AUTO/SKIP. */
  translationButtonRows:1.5,
  /* a hidden line the reader cannot pair is drawn from its placement (text-place.js orphan path; drawn in the reader's colour, never a
     line the engine-placed path drew); false = never drawn there (ファタモルガーナの館: its options are drawn by the game, #choiceframe) */
  orphanDraw:true,
  /* Scroll under the Japanese while one whole row fits, otherwise above. With auto-shrink on,
     false enables the engine's compact layout trials (55 % Japanese-size floor, tighter pitch,
     wider measure) before scrolling. Both settings keep the translation in the game client. */
  translationAbove:true,
  /* 2026-12-24 (レイジングループ（人狼村之谜）: under a box of three rows and a button bar the translation had half a sentence right of the last
     row, on the game's page mark) a line alone on the screen whose translation has no whole row under it: above it first, over the name;
     right of its last row only for one that shows whole there. false = the kernel: right of the last row first, as many rows as fit
     (web/reader/modules/text-place.js clipAt) */
  translationAboveFirst:false,
  /* the user's 译文换行宽度 (% of the game client) in the reader's own box (game-fit.js): false = the kernel: the translation never runs
     past the box's right edge (2026-12-06, たいせつなきみのために、ぼくにできるいちばんのこと: it ran onto the game's menu right of the box);
     true = it may run on to the client's right edge, past a box narrower than the game's text rows (ピオフィオーレの晩鐘 -Ricordo-, #1888) */
  translationPastBox:false,
  /* 2026-12-23 (モノクローム・エンパイア: a text of fourteen rows ran from the reader's own box down over the desktop and the taskbar)
     true = a line whose Japanese alone does not end inside the game client stays where it is and becomes one scroll surface inside
     the client: the rows that fit, a fade at the lower edge, the rest on the wheel (web/reader/modules/game-fit.js). false = the
     kernel: only the translation gives way, the Japanese wraps downwards as far as it goes */
  insideClient:false,
  /* 2026-12-23 (旧夜今宵譚 -Trace tag-, RPG Maker MZ on NW.js: every line stood a title bar too high) a web page shorter than its window's
     client stands at the client's bottom: NW.js draws the title bar inside the client (core/text-paths-web.cjs pageTop). false = the
     page's own pixels are taken for the client's. */
  webPageBottom:false,
  /* 2026-12-23 a game whose lines come with their text but with no place on the screen (no engine draw record, no GPU page, no
     glyph position): the reader drew such a line in a box of its own, not where the game's text was.
     true = calibrate, then hide (core/layout-learn.cjs, core/layout-calibrate.cjs): the game draws its first lines itself; each is
     read off the settled picture (rows, ink, the gaps between the glyphs) and fitted to the line's known characters. Once the
     lines agree on the layout the hide comes on and every line is laid out from it, character by character, where the game
     would draw it; a line whose row breaks are not certain is not laid out. The game's text shows again for one line only when the
     window's size or the game's font changed, or several lines in a row could not be laid out.
     The layout is kept on this PC beside the calibration (data/config/auto-profiles/<exe key>.layout.json), never uploaded.
     false = the kernel: the hide is on from the first line and the reader places the line as before */
  calibrateThenHide:false,
  /* 2026-12-31 (PSP games in PPSSPP: the reader showed nothing for the first twenty lines) while the game still draws the line itself and nobody
     knows where that line stands (its layout is being learned, or was given up on), true = the reader shows the line at the far edge of the
     game's picture, away from the game's text; false = the reader is not shown until the layout is known */
  learnAside:false,
  /* 2027-01-02 (grey letters on a pale box: the layout was not learned, and the reader was nowhere for the whole run) the same after this many
     lines whose place is still not known, or once the learning was given up; 0 = the kernel: never */
  learnAsideAfter:0,
  /* false = the learning does not ask how the glyph layer's characters are kept (core/layout-learn.cjs redraws): an emulator's process
     rasterises its own menus there, never the game's text. true = the kernel */
  learnGlyphs:true,
  /* One program runs many games (an emulator): the layout is learned and kept for the text stream the lines come from, not for the program. */
  layoutPerStream:false,
  /* A line placed from the learned layout: true = its letters' middle is on the middle of the game's, a line the game keeps on one row is not broken
     at the reader box's width, and it moves up only by what one row of the translation needs under it; false = the reader's usual anchoring. */
  lineOnItsPlace:false,
  /* a line the engine gave no places for is drawn at the size of the lines that had them (web/reader/modules/text-place.js), and drawn at all
     when its original is hidden (core/overlay-placement.cjs lineCame); false = the reader's own size */
  unplacedKeepsSize:false,
  /* 2027-01-01 (#3031): a sentence the graphics layer placed keeps the game's own distance between its rows, and rows that stand where the game has
     its own are not moved up for the translation (web/reader/modules/text-place.js anchorFrom). false = the kernel: the reader's row pitch, as 1.4.49 */
  gameRowPitch:false,
 },
 page:{
  // Paint a complete source box in one frame when the game already delivered the whole sentence.
  revealWholeLine:false,
  // Observe recovery after input only on engines with no dialogue visibility event.
  probeDialogRecovery:false,
  // Verify a return from a hidden scene against the original content area.
  sceneAspectReturn:false,
  // The game's own page the player opened over the line (backlog, settings) is seen on the picture after the input that opens one, and the
  // line goes away under it, for engines that do not say when their pages are up. false = only a whole new scene or a hidden text window
  // after a click hides the line.
  coveredByPage:false,
  // Let the engine recognize backlog pages replayed on a secondary text stream.
  sideBacklog:false,
  // With the BGI side-stream observer, retire a stale dialogue after a script-confirmed native skip.
  clearSkippedLine:false,
  /* 2026-11-29 (Ciel, 群友: 上一句不刷走) the text stream's own page rules (core/page-text.cjs: a page drawn again, a sentence continued after a
     comma) may keep earlier lines on the reader's page; false = this engine's text box holds one sentence and clears it at each click,
     whatever its stream resends (an engine declaration; a player's ADV pick, page.presentation, does not touch it). true = the engine
     declares a text page (NVL: CHAOS;CHILD's seed; its box keeps every click's line until the page is turned), its page rules hold from the first
     line. null = the kernel: an engine that declares nothing is taken for a page stream only once it sends a page again (dcc4bf37) */
  textPages:null,
  /* KiriKiri: a message layer cleared by the game (KAG [cm], MessageLayer.clear) after its line was reported takes that line off the
     placement (the reader never redraws a line the game has cleared); false = kernel: nothing is said at a clear */
  reportClear:false,
  /* 2026-12-23 KiriKiri KAG3: a question goes straight into its options ([link]) or the script stops ([s]) with no click wait after the
     sentence, so its end was reported only when the page was cleared: the game drew it invisible, the reader had no place for it, and
     it stood in neither until an option was picked. true = the sentence is reported when its options begin or the script stops, and the
     options' places with it (core/overlay-placement.cjs optionRow). false = the kernel: a sentence ends at a click wait or a clear */
  lineWithoutWait:false,
  /* 2026-12-23 KiriKiri: while the script has stopped ([s]) and the message layers get no character (a settings page, the title), what the
     game draws is not a line of the story: not read, not hidden. A question and its options already up stay. false = the kernel */
  scriptWindow:false,
  /* 2026-12-23 (塩味の夢の中（在咸味的梦中）, TyranoScript) an engine that reports its line hidden while it is typed, before the text
     arrives as a source: the first characters drawn keep the reader up over the clear before them (Immersion.lineDrawn) and have the
     game's colour (text-position.js lineColorAhead). Any engine whose hookCharRects come while it types can turn it on.
     false = the kernel: the reader comes back with the source, in the reader's own colour until then */
  lineAhead:false,
  /* the lines of one page (an engine that reports each line with its boxes: KiriKiri ToMe_CHARS) are drawn together, each on its own
     row: a line goes on the page when the game has not cleared it since (page.reportClear) and it starts below the page's rows; false
     (core/overlay-placement.cjs rows). true = every line goes through the page (ファタモルガーナの館); null = only when a line has stacked
     under one still on screen; false (the kernel default: a game's fix never changes another game) = never */
  engineRows:false,
  /* 2026-12-22 (TRUE REMEMBRANCE, KAG [l] inside a row): a line whose first character sits on the page's last row, right of that row's
     end, goes on the same page (the game went on in that row after a click wait). false = the kernel: only a line that starts below
     the page's rows goes on the page */
  rowContinues:false,
  /* 2026-12-31 (銀色、遥か（银色，遥远）) the engine's script prints the rows of one message as separate texts and waits for a click only after the last: a text
     put on the row below with no click and no pause in between goes on with the line (core/engine-body.cjs below). false = the kernel: a finished
     sentence on a row of its own is a line of its own (BGI, Majiro: the poster's row, then the post) */
  breakRunsOn:false,
  /* 2026-12-23 (素晴らしき日々: every line stood there whole and bare for a moment, went away and was typed again) on a page of engine
     rows the newest line waits for its source, at most 0.4 s, and comes in with the reader's typewriter and furigana. false = the kernel:
     it is drawn bare as soon as the engine reports its places */
  newestWaits:false,
  /* 2026-12-26 (a full-screen page on an engine of its own, its lines placed by the graphics layer): the script or the database says that the
     game writes whole pages, so its lines are stacked in the text box (island-page.js, engine 'nvl'); that is for a game that reports no places.
     true = once a line of the game came with its places, the lines stand there. false = the kernel: the stack, whatever is reported */
  placesOverFlow:false,
  /* 2026-12-22 on a page of engine rows (engineRows) the translation of a line keeps off the page's other lines, and when the page is
     full it takes the strip down to the dialogue box's bottom before it shrinks. false = the kernel: only the line's own rows count,
     the translation stays inside the band above the game's buttons */
  engineRowsFit:false,
  /* 2026-12-23 (装甲悪鬼村正: two paragraphs come within one step) a line of the page that stopped being the reader's own before its readings
     were there gets them on its place. false = the kernel: it stays as it was when it was left */
  oldLineRuby:false,
  /* 2026-12-25 (a cloud run, NeXAS: a full-screen page, each speaker in a colour of their own, the lines already read half as bright): an earlier
     line on a page of engine rows is painted in the colour and outline its own record named, as dark as the game shows it (core/glyph-look.cjs
     measures that once). false = the kernel: the whole page takes the look of the newest line */
  lineColors:false,
  /* 2026-12-23 (レイジングループ（人狼村之谜）: a sentence came out in the reader's own layout, smaller, and jumped to its place when it was typed
     out; a TyranoScript one started typing again when its text arrived) the engine reports its row while it types it, each character
     with its box: the reader draws exactly those characters on those boxes from the first one on, whether the sentence's text came
     before the row was typed out or after, its own typewriter stays out, and the translation comes when the last row is there.
     false = the kernel: a row that is only part of the reader's sentence is not taken for it, and the reader types the sentence itself */
  rowsAsTyped:false,
  /* 2026-12-25 with rowsAsTyped, rows that come under the reader's sentence before their text does. true = the engine adds the second half
     of the same sentence by itself (BGI: サクラノ詩（樱之诗）, about half a second later): the translation stays on the screen, under the new
     row, until the whole sentence's comes. false = they are the next sentence (N2System): the translation on screen leaves at once */
  halfAddedBelow:false,
  /* 2026-12-22 (TRUE REMEMBRANCE: Alt+H off, a line, Alt+H on left the reader blank) a page that is not up leaves the line to what the
     engine reported for it (web/reader/modules/text-place.js gameDrawn), and a page with places of its own ends the line model's
     "broken copy" verdict; a line that is on such a page is not drawn from its placement as well (Alt+H off and on drew it twice).
     false = the kernel: a page that is not up keeps the last verdict, the broken-copy verdict stays */
  pageVerdict:false,
  /* the game draws one line over several frames (fade, wipe, per-character effects): null = kernel heuristics; true = every
     repaint of the same line is one line (never a new line, never a skip); false = frames are not effects */
  effectFrames:null,
  /* the game is laid out as a flow page (several sentences per page, the reader lays them out from the text box): null = kernel
     (script guess, overruled by an engine page DLL); true / false = always / never */
  flowPage:null,
  presentation:null,
  /* ms a hook line waits for its place on the page before it is dropped: null = kernel (OCR 5000, engines 1500) */
  holdMs:null,
  // A message layer may replay its page through the hook after a separate dialogue line has already been drawn.
  filterHookRedraws:false,
  // A just-hidden script successor can recur after loading the previous line.
  recoverScriptAdvance:false,
  hookAnnotationPatterns:[],
  ocrNotice:null,/* Confirmed image text, identified by separate OCR fragments in this build. */
  /* a page line takes the held hook line its drawn text shows (equal, inside, or an effect frame's shuffled characters), a clean
     drawn line holding the hook piece and more is the line itself; false = the kernel: the first held hook line, by order */
  pairByDrawn:false,
  /* a hook line no page line took within holdMs is delivered from the hook text unless the reader already has it; false = the
     kernel: dropped while the page is up ("drawn nowhere on the page, dropped") */
  keepHeld:false,
  /* #1143 a live line that is a merged fast-forward text (core/hook-native.cjs lastOfMerged) over twice this many characters, which neither the
     script nor a speaker change could cut, keeps its last sentences up to this many characters; null = the kernel: such a text stays whole */
  skipMergedTail:null,
 },
 choice:{
  /* the engine writes the options on the dialogue stream, numbered: 「１．苦手だ、こいつ」「２．なんとなく心地良い」. Two or more in order are the
     question's options and no line: the game draws them itself (native/HookBridge.cs NumberedList). false = the kernel: lines */
  numbered:false,
  /* engine-draw: frame pictures (RegExp sources on the KAG message layer's frameGraphic) of the game's choice page: its text is drawn by
     the game (not hidden) and reported as choices; [] = the kernel: no such page */
  pageFrames:[],
  /* RegExp sources (flags 'u'); a choice candidate whose text matches one of them is never offered as an option */
  filters:[],
  /* an interleaved effect frame is told by content characters only (ellipses and punctuation repeat in any option); false = the
     kernel: every character counts */
  contentInterleave:false,
  /* candidates that are a text effect's interleaved frame, or a piece of a line already read, are no options (9b3ff9b1, ファタ r30);
     false = the kernel: only choice.filters apply */
  dropEffectFrames:false,
  /* 2026-11-27 (ISLAND, CatSystem2) source texts shaped as select command records 「<index> <label> <text>」 (core/select-records.cjs)
     are the options of a choice: collected per command and offered to the choice detector, never delivered as dialogue.
     false = the kernel: such a text is a line like any other */
  selectRecords:false,
  /* 2026-11-27 (アイキス3 sexy, NeXAS: OCR read the yellow outlined options at half their characters, no option reached the 60 %
     match) the choice locate also takes a row that is plainly one option's (45 % of it, 70 % of the row, twice what the row shares
     with any other option; native/PageLocator.cs LooseChoices); false = the kernel: the 60 % match and the neighbour row only */
  ocrLoose:false,
  /* 2026-12-05 (ライムライト・レモネードジャム（聚光灯下的青柠恋曲）, KiriKiri Z + TextRender: the option buttons reach no hook of their own;
     TextRender's side copy of the page gets their labels glued after the last line, 「…どちらとも、余裕はなさそうだけど……。陽見さん莉々子
     陽見さん莉々子」). With the script model, a side text that holds, after the current script line, every label of the choice group the
     script puts right after that line is that choice screen: its options go to the choice layer (core/script-line-sync.cjs
     optionsAfter). false = the kernel: options are only what the choice detector splits out of side texts */
  scriptOptionsAfterLine:false,
  /* 2027-01-02 (KiriKiri games whose options are buttons of a plugin, each on a layer of its own: no line and no usable text of theirs is ever
     reported) the message layer was cleared, the script puts a choice right after that line, no line followed and the engine reports no option
     itself: that choice is up, and its options are looked for on the picture (core/krkr-choice-page.cjs). false = the kernel: a clear only ends the line */
  afterClear:false,
 },
 hide:{
  /* KiriKiri: text drawn hidden is drawn after all when the hiding stops (Alt+H, reading layer gone), on the sentence already on
     screen, and taken back when it starts again. false = the kernel: the game shows its text from the next sentence on */
  giveBack:false,
  /* 2026-12-23 KiriKiri 2: texts that arrive while the engine side has a line open are that line, however slowly the game draws it.
     false = the kernel: only the texts of engineTrial.clickMs belong together, a slower line counts as several nobody hid */
  engineOpenLine:false,
  /* 2027-01-02 KiriKiri TextRender (千恋＊万花): the trial of engineTrial failed on a line the engine side had no time to confirm (the sample sentence of
     the settings page, a line still fading in after a load); when the engine side then reports that it laid out a blank line, the next line is a
     trial again (three times at most). false = the kernel: one miss, and every line of the run is written back blank and has no place */
  engineRetrial:false,
  /* KiriKiri: while the engine side draws the line invisible itself, the font layer is not armed for the same line. The blanks it serves
     stay in the engine's glyph cache, and the backlog the player opens later has holes where they were. The font layer comes back
     when the engine side stops hiding or was not confirmed. A GPU page that is not up is no news about the engine's lines either. false = the kernel: both layers hide the line */
  engineAlone:false,
  /* 2026-12-23 (Ren'Py: LunaHook's stream is the Python string the script itself goes on using; written back blank, the sentence
     came back as spaces after a rollback and stood blank in the save): the engine side is the only one that hides, a stream is never
     written back. A line the engine side cannot hide stays the game's. false = the kernel: a stream whose lines the engine side did not
     confirm hidden is written back blank (native/HookBridge.cs EngineAllOk) */
  engineOnly:false,
  /* 2026-12-22 (TRUE REMEMBRANCE live): while the reading layer is away and has no line at all (before the first one, after a page was
     retired), the game's text stays hidden: a title screen's marker went, 1.6 s of "lost" samples passed and the game drew the first
     line itself. false = the kernel: a layer away with no line gives the text back to the game like any other absence */
  awayWithoutLine:false,
  /* 2026-12-23 (TyranoScript: a new sentence showed the game's own text for one or two frames) a web page's hide mark stays where the
     dialogue is drawn while the original is hidden, also while the message is empty between two sentences, so the next sentence is
     hidden from its first character (core/text-paths-web.cjs standing). false = the mark comes off with the text and is set again
     by the scan after the next sentence appeared. */
  webMarkStays:false,
  /* 2026-12-23 (RPG Maker MV/MZ: Alt+H off and on again left the sentence on the page as the game's own text, under MeguLit's) the
     sentence on the page is hidden again when the original is hidden again: the page's picture without its glyphs is kept while
     the original is shown and put back (core/text-paths-rpgm.cjs rehide). false = a page that is shown stays shown until the next. */
  webRehide:false,
  /* 2026-12-22 (TRUE REMEMBRANCE live, two launches in five): the engine-side hide event is brought back in line with what the bridge
     wants at every sample, so a give-way switched off and on inside one sample does not leave the game drawing its own text.
     false = the kernel: the event is set or cleared only when the wanted state changes */
  engineResync:false,
  /* 2026-12-25 (an OpenGL game whose lines are read where it converts them, WideCharToMultiByte): the stream is never written back, but its
     line tells the GPU layer what to look for among the game's draws (native/GpuHideLayer.cs). false = the kernel: a line read from a
     string conversion leaves the game's own text on the screen */
  gpuByConvertedText:false,
  /* 2026-12-25 (a D3D11 game that fills one index buffer at start and draws every batch of glyphs through it): the GPU layer reads an index
     buffer it never saw written, once, so those draws can be matched with the line. false = the kernel: such draws are not looked at */
  gpuIndexRead:false,
  /* 2026-12-25 (the same game: the name plate comes from the text's glyph sheet in a draw call of its own; while a line typed out, name +
     characters so far added up to the line's length, and the name was hidden and taken for the text's start): the GPU layer tells draw
     calls apart (native/gpuhide/GlyphQuads.h, drawBatches). false = the kernel: every glyph of a frame counts alike */
  gpuDrawBatches:false,
  /* 2026-12-25 (a line left standing for over a minute showed the game's text again under MeguLit's): the bridge pushes the line on the
     screen again while it is still to be hidden. false = the kernel: the GPU layer lets go 60 s after the line came */
  gpuHoldLine:false,
  /* 2026-12-25: the reader's line goes while the game's text box is away: its glyphs, drawn every frame so far, are not drawn any more,
     or the game blurs its own picture with the text in it under a menu (native/gpuhide/GlyphQuads.h, followText). false = the kernel */
  gpuFollowText:false,
  /* 2026-12-25: where the GPU layer found the line's glyphs is kept for this exe on this PC (core/engine-learned.cjs), and the next start of
     the game hides its first sentence with it. false = the kernel: it learns on the first sentence of every start */
  gpuRemember:false,
  /* 2027-01-01: a place kept from an earlier start is used before the first sentence's text has come (it comes a moment after the game began to
     draw it): what stands there is kept out for 0.6 s at most, three times a start. false = the kernel: hidden from the first text on */
  gpuHoldKnown:false,
  /* 2027-01-01 (dark letters in a light box were drawn white): the colour the game gives its letters with the draw goes to the reader with the
     line's place. false = the kernel: the GPU layer names no colour */
  gpuInk:false,
  /* 2026-12-25 (an OpenGL novel that draws its whole page again on every frame, all sentences in one draw call, each new one at the page's
     end): the GPU layer finds every sentence on the characters that came up for it, counts 、っ。 and dashes as its letters however small
     their quads are, tells the reader the sentences of the page, and leaves on the screen what no sentence fits
     (native/gpuhide/GlyphPageAdds.h). false = the kernel: a frame's glyphs are counted against one line */
  gpuPageAdds:false,
  /* 2026-12-25 (the same game draws its text into one picture, that one into a second, and only the last into the window): the GPU layer
     follows OpenGL's pictures into the window, so the characters have a place in it. false = the kernel: only a picture as large as the
     window has one */
  gpuTargetMap:false,
  /* 2026-12-25: a short line written with ‥ (水‥‥) is hidden as one written with … is. false = the kernel: it counts as a label */
  twoDotLine:false,
  /* 2026-12-25: a game MeguLit starts waits at its first window, at most 4 seconds, until the hooks are in, so a game that opens on its
     first line shows it hidden and annotated (core/start-hold.cjs). false = the kernel: the hooks join while the game runs */
  startHold:false,
  // A dedicated script reader can leave dialogue rendering to the existing Unity TMP setter.
  textTarget:null,
  legacyUnityDialogue:false,
  /* the game's text effect cannot be hidden line by line: start this game in read mode (the original stays, MeguLit shows
     the translation), like the per-exe memory of services/text-effects.cjs */
  textEffectsRead:false,
  /* show the original first and check it before hiding: null = kernel (skipped while a KiriKiri page DLL hides the text itself) */
  preflight:null,
  /* the game itself draws the current line invisible, calibration waits for the next line: null = kernel (KiriKiri page DLL) */
  drawsHidden:null,
  /* the hide is a switch on the game's own text object, read every frame: pausing it puts the line that is on screen back in the
     original at once, and switching it on again takes that line away (07th Unity TMP text target, 2026-12-03 ひぐらしのなく頃に奉
     綿流し編). A calibration the user starts then measures the current line; false = the kernel: a hidden line was never drawn in
     the original, so the calibration waits for the next line */
  pauseShowsLine:false,
  /* the engine side hides the text itself (KiriKiri / Ren'Py page DLL) and HookBridge passes lines unchanged once one line was
     confirmed hidden (native/HookBridge.cs EngineAllOk, sent as MEGULIT_PROFILE / {type:'profile'}). null = kernel rule:
     enabled (trial on), unconfirmedLines 2 (lines in a row without a hidden confirmation end the proof), clickMs 400 (texts of
     one click), skipAside true (scene labels and name plates pass without starting a trial) */
  engineTrial:{enabled:null,unconfirmedLines:null,clickMs:null,skipAside:null},
  /* 2026-12-06 (WHITE ALBUM2（白色相簿2）, Leaf: the first line after binding showed the game's Japanese under MeguLit's own) a
     game that asks Windows for any glyph gets one dialogue line passed back unchanged, to see whether the font layer can blank
     it (native/HookBridge.cs GlyphAllOk). WA2 draws its text from its own font sheets (fnt.pak); the only GDI glyphs are the
     window's menu bar, so the trial line can never be blanked and stays on screen. false = this game's text never goes through
     Windows glyph calls: no trial, a writable stream is written back hidden from its first line. null = the kernel: one trial
     line once GDI glyphs were seen */
  glyphTrial:null,
  /* 2026-11-27 (アイキス3 sexy, NeXAS: the options are drawn in the dialogue font right after the line that names them and
     were blanked with it) the glyph hide stops hiding glyphs that come after the whole line was drawn and do not start it
     again (native/fontprobe/GlyphMatch.h AfterLineNew); false = the kernel: a character hidden in the line stays hidden until
     the next line */
  glyphAfterLine:false,
  /* 2026-12-15 (engine embed, native/megulithook/MeguLitBlankMerge.h) a LunaHook write-back stream that writes its line straight into the
     engine's string gets the hidden line put back into that string as the hook read it before its own filter: codes the filter took out
     (waits, voice, colour, ruby layout) stay, ruby readings the filter took out are blanked, and nothing is merged unless the hook's filter
     on the result gives the hidden line again. false = the kernel: the filtered line goes back blank */
  rawBlank:false,
  /* 2026-12-16 (どすこい！女雪相撲 体験版, Liar-soft CodeX) an engine that keeps every glyph it has rasterised: the per-line glyph hide
     leaves a glyph first drawn before it visible in every later line. The dialogue font's pixel size here makes the font DLL serve every
     GetGlyphOutline glyph of that size blank while replacement is on (native/fontprobe/FontProbe.cpp FONTBLANK), so the engine only
     ever caches blank dialogue glyphs; other sizes keep their pixels. Turning replacement off does not bring back glyphs the engine
     already cached. null = the kernel: only the pushed line is hidden */
  glyphFontBlank:null,
  /* Recheck GPU dialogue coordinates against traced glyphs after the row finishes drawing (CMVS). */
  gpuBodyRecheck:false,
  /* 2026-11-29 (群友: 人名也会被隐藏, 很多游戏都这样; owner: 分引擎) where this engine's speaker name comes from, so the hide layers keep
     the game's own name plate: 'stream' a hook stream of its own (never written back), 'script' a script command, 'font' a name plate
     drawn by its own text calls in its own font, 'inline' at the start of the hooked line itself (with nameBrackets). null = not
     declared. The default dialogue hide never requests a separate reader plate (core/name-plate.cjs). */
  nameChannel:null,
  /* with nameChannel 'inline': the brackets the hooked line starts its speaker with ('【】': 【隼人】「…」, or '［］'; the pairs the reader
     splits a speaker by, core/hook-native.cjs splitSpeaker); the GDI hide of the hook DLL leaves that name to the game's plate
     (native/megulithook/MeguLitGdiHide.h Brackets / Split, via HookBridge). null = none */
  nameBrackets:null,
  /* 2026-12-08 (女装山脈（女装山脉）, YU-RIS message stream: after Ctrl was let go, the line the game stopped on stayed in the game's own
     text under MeguLit's until the next line) streams (RegExp on the stream name) whose hide answer never writes into the game's own
     string (the engine blanks at its rasterizer or leaves the draw out): while the game skips, their lines are still answered hidden,
     at once and never waiting on an embedded translation, so the line the game stops on is hidden already (native/HookBridge.cs
     SkipKeepsHidden). [] = the kernel (E422 / E320): a skip burst's lines go back unchanged and the game draws them */
  skipHidden:[],
 },
 /* self-check thresholds of the auto-profile layer (feat/auto-profile): a window of lines whose hide/drop/repeat/pairing
    rates decide a fallback */
 /* 2026-11-21 library scan (core/library.cjs steamParts): one work installed in parts (a program of the same name in the install root
    and in part folders, BALDR SKY Dive1): { '.': root label, '<folder>': part label }; null = the kernel names a part after its
    folder and the root after the game's title */
 library:{partLabels:null},
 selfCheck:{window:20,minLines:8,hideVisible:0.25,dropRate:0.15,repeatRate:0.1,choiceMismatch:1,positionPx:96,pairRate:0.8},
 /* what this PC's calibration measured (auto layer): null = not calibrated, the kernel decides */
 calibrate:{
  positionSource:null,/* 'engine' | 'glyph' | 'ocr' */
  textBox:null,/* {x,y,w,h} client px */
  hideMethod:null,/* 'engine' | 'glyph' | 'gpu' | 'read' */
 },
 /* how the game window's own picture is read */
 capture:{
  /* a calibration the user starts (GameStyleProbe, captureMode 'window'): 'dc' = the window DC (BitBlt), as always; 'wgc' =
     Windows.Graphics.Capture first, for windows whose DC keeps the picture of its first read (2026-12-03 魔法少女ノ魔女裁判, Unity) */
  manualWindowPicture:'dc',
  // WGC samples the game surface while the original is visible. It never needs the reader or the hide to step aside.
  automaticWindowPicture:'dc',
  /* the automatic calibration of a new work (新作品自动校准) through automaticWindowPicture. false = no automatic calibration for
     this window; the first line is hidden like every other. A calibration the user starts is not affected */
  automaticRead:true,
 },
 /* engine-draw (docs/engine-draw-protocol.md): the engine layer reads what it draws from inside the engine */
 draw:{
  /* Known rows of picture text, matched by the art reader. */
  artRows:[],
  artPages:[],
  // Fit catalog readings and translations inside the left or right page of an open book.
  catalogFacingPages:false,
  /* report each drawn run with its role (name / choice / button / menu / system); false = the kernel: names are not
     reported, link and choice text goes with the dialogue */
  roles:false,
  /* Version-pinned diagnostic raw input only; does not grant roles, hide or embedding. */
  advhdInput:false,
  cmvsInput:false,
  /* 2026-12-08 (owner: 「对话框里不要出现任何游戏原文」; Softpal ADV, native/megulithook/PalMessage.h) the call of the host text
     routine that draws the speaker's name is handed blanks while the dialogue line is hidden, and the name is said with its place
     so the reader draws it there (core/engine-text-rows.cjs). Only where the build's script function table is recognised.
     false = the kernel: only the dialogue stream is written back, the name is drawn by the game */
  softpalMessage:false,
  /* 2026-12-23 (AliceSoft System 3.x and System4): the characters of the message window are reported with the boxes the engine
     gave them, and not shown while MeguLit hides the game's text (native/megulithook/
     AliceDraw.h; the library calls come from the game's own .ain, core/alice-draw.cjs). Buttons, menus, battle text and the backlog
     are other parts and stay the game's. false = the kernel: the generic text hooks and nothing placed */
  aliceText:false,
  /* 2026-12-08 (owner: 「对话框里不要出现任何游戏原文」; CMVS, native/megulithook/CmvsMessage.h) the script command that draws the
     speaker's name row into the message window (0x2154) is handed blanks while the dialogue line is hidden, and the row is said
     with its place so the reader draws the name there (core/engine-text-rows.cjs). Only where the build's command table is
     recognised. false = the kernel: only the dialogue stream is written back, the name is drawn by the game */
  cmvsMessage:false, // legacy combined name and choice permission
  cmvsName:false,
  cmvsChoice:false,
  cmvsBacklog:false, // a script's measured text object in the game's history page
  /* with cmvsMessage: the script text object (0-11) this game's choice routine draws its option labels on; those rows are handed
     blanks the same way and go to the reader's choice layer. null = none: the labels are drawn by the game */
  cmvsChoiceText:null,
  /* 2026-12-08 (owner: 「对话框里不要出现任何游戏原文」; old Majiro, native/megulithook/MajiroMessage.h) while the dialogue is hidden,
     the characters the interpreter's proc opcode draws (speaker, bracket, line) are handed to the engine's string draw as blanks,
     before its glyph cache. Only where the build's opcode table is recognised. false = the kernel: the GDI layer hides what
     reaches TextOutA, a character the engine already cached stays on the page */
  majiroMessage:false,
  // Old Majiro script events + measured surfaces in the version table.
  majiroName:false,
  majiroChoice:false,
  majiroBacklog:false,
  fvpInput:false,
  minoriInput:false,
  spikechunsoftInput:false,
  kemcoSprites:false,
  /* 2026-12-01 (星空鉄道とシロの旅, Unity IL2CPP 32-bit): the uGUI dialogue stream the bridge switches on is hidden at its
     CanvasRenderer (alpha 0, or culled where the build stripped the alpha calls; the companion plate uses unityNameHide)
     instead of having its text written back, and gets its own value back when switched off (native/megulithook/Il2cppUiHide.h, control file '#cfg ... unityUiHide=1'); false = the kernel:
     the write-back as before */
  unityUiHide:false,
  /* 2026-12-23 (Unity, a game nobody calibrated): the hook finds the dialogue component of the scene (a component of the message window's
     framework, else the text of the stream MeguLit reads), reports each character it laid out with its place on screen
     (ToMe_UNITYLINE, core/unity-lines.cjs) and covers that component while the original is hidden; the game's string is never
     rewritten (native/megulithook/UnityLines.h, control file '#cfg ... unityLines=1' reports, '=2' also hides). false = the kernel:
     the write-back, or unityUiHide */
  unityLines:false,
  /* 2026-12-23 (RPG Maker XP, VX and VX Ace, a game nobody calibrated): a Ruby script in the game's own interpreter (RGSSEval, native/
     megulithook/RgssLines.h and RgssPage.rb.h, control file '#cfg ... rgssLines=1') follows the message window's bitmap: the characters
     drawn into it with their places, and the bitmap without them while the original is hidden. false = the kernel: text streams only */
  rgssLines:false,
  /* 2026-12-08 (Unity, every framework): the name plate of the message window whose dialogue line the bridge has written back
     draws nothing (TextMeshPro: its own alpha; uGUI: its CanvasRenderer) and gets its value back when the hide is switched off or
     the game draws a line the bridge left alone (native/megulithook/Il2cppUiHide.h Written, control file '#cfg ... unityNameHide=1';
     which component is the name plate: native/megulithook/UnityRoles.h). Only while the user's 名字牌也换成 MeguLit 的字 is on
     (core/name-plate.cjs turns it off otherwise). false = the kernel: the game's name plate stays as the game draws it */
  unityNameHide:false,
  // The emulator's user layer is shared by all its games. Only the named
  // titles and the layouts confirmed at runtime can use these switches.
  yuzuTextTitles:[],
  yuzuNameTitles:[],
  yuzuChoiceTitles:[],
  /* A Unity title on yuzu/Eden whose dialogue goes through a method of its own: "<title ID>:<namespace>.<class>.<method>@<x register of the string>[/center]"
     (/center: x0 is the TextMeshPro component the line goes into; its horizontal alignment says whether the line is centred)
     (native/megulithook/GuestIl2cpp.h finds the method by these names in the IL2CPP runtime; the control file's #yuzumethod lines).
     The title's own seed sets it. [] = the kernel: no method of a game's own is hooked */
  yuzuGuestMethods:[],
  unityChoiceHide:false,
  unityBacklog:false,
  /* 2026-12-15 (XUnity.AutoTranslator component families, docs/engine-unity-embed.md「组件族」) text components the Unity Mono
     plugin also looks at besides TextMeshPro and uGUI: 'ngui' (UILabel), 'fairygui' (FairyGUI.TextField), 'imgui' (GUI.Label,
     needs BepInEx's Harmony), 'utage' (Utage.UguiNovelText's own glyph layout); not UnityEngine.TextMesh, which has no mesh to
     read glyph boxes from. The line the hook read is found among them, drawn transparent (an IMGUI label is drawn with empty
     content for that call) and its glyph boxes go to the reader; the game's text is never written. 'fairygui' also reads
     FairyGUI.TextField.set_text (native/megulithook/UnityEngine.cpp); with 'ngui' the bridge only reads UILabel.set_text.
     Mono only. [] = the kernel: TextMeshPro and uGUI only, as before */
  unityComponents:[],
  /* 2026-12-08 (owner: nothing of the game's own text in the dialogue box): the engine layer hides the speaker's name plate
     text too and reports it as role=name hidden=1; the reader draws the name at its place (look-ups, the game's colour).
     KiriKiri: native/krkrtext/script.inc, control file '#hidename'. false = the kernel: the game keeps drawing the name */
  hideNames:false,
  // TextRender layers made entirely of KAG link labels, with one hit region per glyph.
  krkrLinkHide:false,
  // ExtendedHistoryLayer only. The legacy backlogSignal permission alone never changes opacity.
  krkrBacklog:false,
  /* 2026-12-08 the backlog channel (docs/hide-layers.md「Backlog channel」): the engine layer says when the game's own backlog page is up
     (ToMe_ENGINE_LOG ev=open / close) so the reader's line goes away under it. KiriKiri: KAG's historyShowing, control file '#backlog'.
     false = the kernel: no signal, the text LOG guess alone */
  backlogSignal:false,
  /* KiriKiri reports the bold flag of its dialogue font with the face: the reader takes the weight too. A pre-rendered font has its own
     glyphs and is left out. NScripter: the font of the dialogue that is left undrawn (ToMe_DRAWRUN font=), face and weight.
     false = the kernel: only the face, and of NScripter what the font probe counts */
  engineWeight:false,
  /* 2026-12-25 how the game paints its letters (their outline, shadow and weight, and the colour where the engine names none), looked at
     once on the picture of the game: the first line stays the game's own as long as it stands, and the reader writes from the next one on
     (core/glyph-look.cjs). For games whose engine reports where the characters stand. false = the kernel: only what the engine reports, and the player's own outline */
  lookFromPicture:false,
  /* 2026-12-22 (TRUE REMEMBRANCE: 20 px text on 28 px rows): on the game's own places a reading that does not fit above its row takes the
     room the game left between the two rows, over the player's ruby offsets for that row: it is set flatter, and smaller (down to 8 px)
     only past that. The other readings of the sentence keep the player's size.
     false = the kernel: the reading keeps its size and the player's offsets, unless its letters would stand in those of a row the page tells above it */
  placedRubyFit:false,
  /* 2026-12-23 (a Unity game with black text on light paper: MeguLit's line was white): the colour reported with a line is the text
     component's own, so a colour near black is the text. false = the kernel: near black over a light text setting is taken for an
     outline or a field nobody set, and the player's text colour stays */
  inkIsText:false,
  /* 2026-12-25 (an AdvHD game with a proportional font: 21 px text, a sentence of kana was drawn at 16, one of kanji at 23): the size the
     engine side reports with its own text (draw.engineBody, `size=`) is the font's, and every line is drawn at it.
     false = the kernel: the size is the usual width of the line's full-width characters */
  bodySizeIsFont:false,
  /* 2026-12-25: MeguLitHook may change the program's own import of GetGlyphOutline to find the typed text of a game nobody knows
     (native/megulithook/GdiGlyphBody.h). Set by profileFor alone, for a game without a seed, a calibration that hides or an engine
     file, and asked for only once the exe hash step is done (core/hook-native.cjs engineDrawProfile). false = not one hook */
  glyphWatch:false,
  /* 2026-12-25 (after a restart the first three sentences stood in the face another game had left in the settings: the font probe names a face
     only once some characters were drawn with it): the probed face is kept for this exe on this PC (core/engine-learned.cjs) and the next
     start of the game has it from its first sentence; and a face this PC does not have gives way to the one Windows draws the game in.
     2026-12-26: so in every game, calibrated or not (智代アフター（智代后日谈） has a seed, and its first sentences were in another face too) */
  fontRemember:true,
  /* 2026-12-26 (white letters on cream paper: the reading and the translation could hardly be read, their outline a thin grey): what the outline of a
     sentence looks like when nothing said how the game draws it (no draw call, no look of the page, no measured picture): a solid one, near
     black round light letters and white round dark ones, .05 em wide for the Japanese, the readings and the translation alike. An outline or a
     shadow that was told, and an outline the player set, stay. false = the kernel: the settings' outline, one pixel at 1280 wide and thinner for
     the readings */
  plainOutline:false,
  /* 2027-01-02 (うたわれるもの 散りゆく者への子守唄（传颂之物 致逝者的摇篮曲）: dark letters on a pale box, and every sentence began in the reader's own white for the
     0.2 to 0.6 s until its colour was read): until the game's colour of a sentence is told it stands in the one told of the sentence before it, of the
     same read state; its own replaces it, and nothing is learned from the one it waited in. false = the kernel: the colours of the settings */
  colorStays:false,
  /* 2026-12-24 (塩味の夢の中: pink letters with a pale shadow were set with a black outline): the page tells the outline and the shadows
     of its own letters and the reader draws the same. false = the kernel: the reader's own outline and glow */
  webLook:false,
  /* KiriKiri: the engine layer goes in also when no .xp3 sits next to the program: an archive appended to the program itself or a plain
     data folder with startup.tjs (native/HookBridge.cs KrkrPackage). false = the kernel: only with .xp3 archives next to the program */
  krkrAnyPackage:false,
  /* KiriKiri 2 before TJS2 2.25 (stdcall engine interface): the engine layer goes on through MeguLitKrkr32Std.dll, built from the
     same source. false = the kernel: such an engine is left to the text streams */
  krkrStdcall:false,
  /* 2026-12-23 KiriKiri: a script may give the message layer a whole string at once ([emb], a name macro). Each of its characters gets a box
     of its own, and the sentence's font size goes with its boxes. false = the kernel: one box for the string, and a sentence with such a
     string has no place; the size is read off the boxes */
  krkrStrings:false,
  /* 2026-12-23 KiriKiri: a row that another message layer gets right above the sentence, with no click wait in between, is its name plate,
     however tall that layer is; it stays the game's own like every name plate (draw.hideNames hides it with them).
     false = the kernel: only a layer under a fifth of the screen's height is a name plate */
  krkrNameLayers:false,
  /* 2026-12-31 KiriKiri Z with TextRender (千恋＊万花（千恋万花）: the reading of the first row lay on the name plate right over it): the lower edge of
     the name the game draws goes with the sentence, and a reading that would reach it takes the room below. false = the kernel: nothing is said */
  krkrNameEdge:false,
  /* 2026-12-23 the fill the engine's draw call used is the text's colour even when it is black over a light text setting.
     false = the kernel: near black over a light setting is taken for an outline or an unset field */
  ownFill:false,
  /* 2026-12-08 (owner: 「对话框里不要出现任何游戏原文」; web engines) while the original is hidden, the web engine layers hide the
     speaker's name and the choices too (TyranoScript's name area and glink buttons, RPG Maker MV/MZ's name box and choice
     list) and report their characters' boxes; the reader draws them in place (core/web-ui-text.cjs). The click areas stay the
     game's own. false = the kernel: names and choices stay the game's, annotated beside */
  webUiHide:false,
  // Independent permissions for web engines. webUiHide remains the combined legacy grant.
  webNameHide:false,
  webChoiceHide:false,
  rpgmBacklog:false,
  /* 2026-12-22 (Tokyo Pandora Gate, a game nobody calibrated: the title menu and a plugin's save screen annotated over the game's
     own words, out of place) with draw.roles, RPG Maker MV/MZ's page reads the message window and, as granted above, the name
     box and the choices; true = no other window (title, menus, help, a plugin's scenes) is reported, they stay the game's.
     false = the kernel: draw.roles reports every window */
  rpgmMessageOnly:false,
  /* 2026-12-23 (Tokyo Pandora Gate, a game nobody calibrated: of four options drawn in place, 「第二監獄島」 stood at 32 px and the
     three with kana at 20 px) RPG Maker's page says the font size of a name box's and an option's glyphs with their record (em), as
     the DOM engines' page does; the reader draws them at that size. false = the kernel: no size is said, and the reader takes the
     middle one of the glyph widths, which a font with narrow kana makes smaller than the font */
  rpgmUiSize:false,
  tyranoBacklog:false,
  /* 2026-12-08 (YU-RIS, every build whose WORD and RETURNCODE handlers are found: 0.450 / 0.474 / 0.500 seen): the dialogue is read
     and written back where the script ends a message (the RETURNCODE instruction), and the engine's own WORD code rebuilds the
     message from MeguLit's answer, so the answer may have any length and the dialogue box, the name split off the message and the
     backlog never hold the original (native/megulithook/YurisMessage.h, control file '#cfg ... yurisMessage=1', stream
     EmbedYURISMessage; docs/engine-yuris-embed.md); false = the kernel: the register streams (YU-RIS6 / EmbedYURIS6) as before */
  yurisMessage:false,
  /* 2026-12-23 (a YU-RIS game nobody calibrated: euphoria's line stood 25-30 px right of the game's, 女装山脈 likewise) with
     draw.yurisMessage, the glyph loop also reports where it puts each character it draws blank: the layer's origin on the canvas
     + the pen inside the layer (native/megulithook/YurisBody.h, control file '... yurisBody=1' and the table's cg / cgX / cgY /
     canvas, read from the game's own ysbin by core/yuris-draw.cjs). The reader draws the line at those places from the first
     line; false = the kernel: the line is placed by calibration or the glyph search */
  yurisBody:false,
  /* 2026-12-23 (CatSystem2 games nobody calibrated: the script stream reads a line one or two lines before it is on screen, and the
     first one stayed visible) the line is read, and handed over blank, where the message window's text plane is given it; the plane is
     given its original again at once when the hide goes (native/megulithook/CS2Plane.h, control file '#cfg ... cs2Plane=1', stream
     EmbedCS2Plane; docs/engine-catsystem2-embed.md); false = the kernel: the script stream (EmbedCS2) as before */
  cs2Plane:false,
  // ERIS picture name plate and SET button labels each need a known version layout.
  yurisName:false,yurisChoice:false,
  // ERIS log layers only, with the version's canvas, layer and label table. Does not grant dialogue write-back.
  yurisBacklog:false,
  realliveBacklog:false,
  /* 2026-12-08 (NScripter, the original nscr.exe builds: うみねこのなく頃に（海猫鸣泣之时）, ほたるゆき -SnowSky Edition-): the dialogue is
     read where the interpreter shows one piece of a text line, and a line MeguLit hides is not drawn at that source: the
     routine's glyph draws get a TextOutA that draws nothing, while the piece, its click waits and the log stay the game's own
     (native/megulithook/NScripterText.h, control file '#cfg ... nscripterText=1'; the routine is found by its structure, a
     build without it is left alone). false = the kernel: the generic text hooks and the Windows glyph hide as before */
  nscripterText:false, // legacy grant for both the dialogue and standard select menus
  nscripterBody:false,
  nscripterChoice:false,
  nscripterBacklog:false, // a measured logsp sprite, independent of dialogue and choices
  /* 2026-12-23 (Nitroplus N2System: 装甲悪鬼村正（装甲恶鬼村正）): the sentence, every character's place and the hide come from the
     engine's own text blocks: the layout it keeps for a block (one record a character), the block's sprite as the script turned
     and moved it (a vertical page is a block laid out as rows and turned a quarter), and the block left out of the composed frame
     while MeguLit hides it (native/megulithook/N2Text.h, control file '#cfg ... n2systemText=1'; the routines are found by their
     structure, a build without them is left alone and runs as before). false = the kernel: the generic text hooks and the
     Windows glyph hide */
  n2systemText:false,
  /* draw.embed / draw.embedTranslation (the game drew MeguLit's ruby and Chinese) are gone: the game never draws MeguLit's text
     (owner 2026-12-10). A diff that still carries them has them dropped by core/profiles/domains.cjs clean() */
  /* 2026-12-08 / 12-10 (owner: 「对话框里不要出现任何游戏原文」, 「游戏永远不画 MeguLit 的字」; Ren'Py, native/MeguLitRenpy.py) while the
     game's text is hidden, the speaker's name, the menu captions and the history screen are hidden too (drawn at alpha 0, their
     text untouched) and reported with a box per character, so the reader draws them in place. false = only the dialogue line
     is hidden; names, captions and history are the game's own */
  embedAll:false,
  renpyNameHide:false,
  renpyChoiceHide:false,
  renpyBacklog:false,
  /* 2026-12-08 (owner: 对话框里不要任何游戏原文; SiglusEngine first, docs/engine-siglus-embed.md) the roles whose original the engine
     layer leaves undrawn at the engine's own glyph function while MeguLit hides the game's text, a bit each: 1 line, 2 name,
     4 choice, 8 system (the backlog page). The layout the engine did stays the original's (pen positions, wrapping, its own
     strings and backlog); only the glyphs are pushed blank, so no write-back reply can come late. 0 = the kernel: nothing is
     left out there (control file '#cfg ... srcHide=<n>', native/megulithook/SiglusDraw.h) */
  sourceHide:0,
  /* 2026-12-23 (SiglusEngine, BGI, Majiro, MAGES: a game nobody calibrated had its line hidden, but the reader had to find the place
     by a calibration) with the line bit of sourceHide, the engine layer also reports where its own layout put every character of the
     dialogue it leaves undrawn (control file '#cfg ... srcHide=<n> body=1'), and the reader draws the line there from the first one
     on (core/engine-body.cjs). NScripter takes it with nscripterBody (control file 'nscripterPlaced=1'): a piece whose place cannot be
     read (vertical text, a build whose pen was not found) stays the game's. false = the kernel: the dialogue is placed by calibration or the glyph search */
  engineBody:false,
  /* 2026-12-08 (RealLive, docs/engine-reallive-embed.md) the engine layer says when it left the dialogue undrawn
     ('MeguLit_SRCHIDE hit', native/megulithook/RealliveDraw.h) and HookBridge makes that stream hide-only. Such an engine's
     dialogue stream is read-only until then, so its sourceHide mask is also sent while the hide probe runs (隐藏游戏原文 on,
     the selected stream cannot write back yet): the first line left undrawn is the proof. false = the kernel: the mask is
     sent only once the reader hides (a stream that writes back, SiglusEngine) */
  sourceHideProbe:false,
  /* the version layer's address table for an engine DLL that finds its draw functions by signature (MAGES: {engine:'mages',
     drawDialogue, drawGlyph, commit, clear, pages, stride, ...} module offsets); the DLL hooks only when the signature agrees.
     It also tells the kernel how to read the records (charset, canvas). null = the signature alone */
  engineTable:null,
  /* native engines whose message / name / choice sprites share one layout (BGI): which call chain is which role, one entry
     "<rva>,<rva>,...=<role>" per chain (the via= of the engine's DRAWRUN rows, a prefix is enough); [] = the kernel: no role */
  viaRoles:[],
  /* 2026-12-08 (owner: 「对话框里不要出现任何游戏原文」; Artemis) text layers beside the dialogue line that have a role. "auto" = the
     layers the engine layer reads out of this game's own scripts (core/artemis-layer-roles.cjs; none when they are built another
     way); or one entry "<layer ids>=<role>" per layer: ids as the game's scripts name them ([chgmsg id=…]; * = one segment of an
     id, ** alone = every layer), role name | choice | probe. While the reader hides the game's text the engine lays out blanks in
     a name or choice layer and the reader draws that text at the layer's own place (native/megulithook/ArtemisTags.h,
     core/engine-text-rows.cjs); probe only reports what a layer holds, to find a game's layers when it is adapted. [] = the
     kernel: only the dialogue stream is written back, names and choices are drawn by the game */
  layerRoles:[],
  artemisBacklog:false,
  /* 2026-12-23 (Artemis, a game nobody calibrated): the dialogue layer the bridge blanks is drawn with alpha 0 instead (native/megulithook/
     ArtemisBody.h, control line '#layerhide'), so the engine keeps its words and the sentence on screen comes back at once when the
     hide ends. false = the kernel: the layout call gets blanks and the line comes back with the next one */
  artemisLayerHide:false,
  /* 2026-12-24 (Artemis, a game nobody calibrated; needs artemisLayerHide): the characters of the dialogue layer and their places are
     read off the engine's own rows and reported, and the layer is hidden as soon as they were (native/megulithook/ArtemisLines.h,
     control line '#layerlines'). false = the kernel: the text streams are the line */
  artemisLines:false,
 },
 /* 2026-11-21 (owner: 英文学习模式 + 多语言译文) settings that depend on the language of the game's text, one block per BCP 47 tag
    ('ja', 'en', 'zh-Hans'): {annotation:'ruby'|'ipa'|'pinyin'|'none', pairing:'script'|'patch'|'machine'|'none', dictionary:<id>,
    fontFallback:[font names]}. The client takes the block of the source language it reads (Profiles.forLang), else the
    language-free settings around it. Empty = the kernel as before (Japanese: ruby, the script's pairing). */
 lang:{},
 safeMode:{
  /* reader redraws per second while the game is in a page effect; null = kernel default */
  redrawRate:null,
  /* core counts the first 20 lines broken by the text effect (hook-text / placement fallback, shuffled page draw, effect frame of
     the line) and switches read mode over 30 % (hookTextEffects); false = the kernel: only the reader's own pairing count */
  effectJudge:false,
 },
 /* 2026-11-21 Cardinal (core/cardinal/, services/cardinal.cjs, docs/cardinal.md): after a session, a calibration or a self-check this
    PC replays the session's last lines through a hidden reader and scores what the player saw. Here so a signed diff can retune the
    rules per game (hot update): rev is the record's cardinalRev (raise it with any change of the rules below); lines = the last N
    dialogue lines replayed; maxGapMs / sampleMs = the replay clock (gaps longer than maxGapMs shortened, the page measured every
     sampleMs); minIntervalMin = at most one run per exe in that time (a session's end always runs); maxLagMs bounds step/sample lateness
     P95 and every sampler gap beyond sampleMs. Missing/invalid monotonic timing, failed probes, fewer than four probes or a DOM sample
     count/clock mismatch stays on this PC and is never uploaded */
 cardinal:{
  rev:8,lines:60,maxGapMs:1500,sampleMs:90,minIntervalMin:30,maxLagMs:80,
  /* the total = applicable-score weighted mean, capped by visible expected dialogue coverage */
  weights:{row:3,stable:1,clean:2,clear:1,choice:1,pair:1,leak:2},
  /* core/cardinal/checks.cjs T0: a line is settled settleMs after it became the reader's line, the row counts as shown in shownRate of
     its settled samples; stablePx: the Japanese row may move this much; cnOverlapPx: the Chinese may reach this far over the Japanese;
     lineMs: a line counts once shown that long; burstMs: lines closer than this are a skip burst; calibGapMs / calibWatchMs: the
     Japanese may be gone at most calibGapMs within calibWatchMs of a calibration; choiceMs: options visible within this; staleChars:
     an earlier line's row of at least this many characters left on the page is stale; preflightMs: the kernel's preflight (the original
     shown once and checked before the hide) may keep the hide off this long without counting as a leak */
  thresholds:{settleMs:300,shownRate:0.9,stablePx:0,cnOverlapPx:2,lineMs:700,burstMs:300,calibGapMs:1000,calibWatchMs:2500,choiceMs:3000,staleChars:4,preflightMs:1500},
 },
};
// Local Alt+T appearance, owned by GameStyleSync. Keep personal preferences out of engine and Seed diffs.
Object.defineProperty(module.exports,'localCapsule',{value:Object.freeze({
 capsuleSize:'m',capsuleOpacity:.6,capsuleExpand:'hover'
})});

// Local text preferences travel with the work's style, never with a shared engine/game diff.
// Keep them out of the enumerable tree cloned by profileFor and exported to The Seed.
Object.defineProperty(module.exports,'localTextLayers',{value:Object.freeze({
 translationBlurRadius:7,translationOpacity:1,japaneseOpacity:1,nameOpacity:1,rubyOpacity:1,
 choiceJpOpacity:1,choiceRubyOpacity:1,choiceCnOpacity:1,menuJpOpacity:1,menuRubyOpacity:1,menuCnOpacity:1
})});
