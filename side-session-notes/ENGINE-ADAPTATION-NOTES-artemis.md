# Artemis bounded input observations

- A UTF-8 classifier is not a drawing signature, the current short prefix matches eight sites across six `.pdata` functions in each local Amakano 3 EXE
- The formal EXE-only sample does not supply a script schema, even when its code sites match the trial
- `getTextBlockFloat` returns the selected language/float row, use its actual result rather than concatenating every string in an AST
- Name input can take normal text, novel inline or image-only branches, so input identity alone does not prove visible name glyphs
- `select_message` creates normal and hidden hover layers for the same choice, keep their identity and variant distinct
- Parent offsets, font extents and configured window coordinates do not prove transformed glyph positions or clipping
- Ruby source markup is useful as an input reading, the game's display setting and actual rendering remain separate evidence
- Observation wrappers must restore nested context, retain nil return slots and error identity, and retire held snapshots on permission/session changes
- The observer remains unregistered until there is a verified nonblocking owned transport and runtime installation contract

This tracked note is an addition for the root owner to reconcile into the complete shared `E:/Apps/MeguLit-Git/ENGINE-ADAPTATION-NOTES.md`
It does not replace or force-add that ignored historical file

# Artemis IET text window state (2026-12-06)

ピオフィオーレの晩鐘 -Ricordo-（晚钟物语）, `Ricordo.exe` 7a33f61c…, 32-bit, MSVC

- Symptom: the reader kept its last line over the notice, the logos and the title after a soft reset (the engine's T key), and under the full-screen PALETTE MENU
- Cause: `EmbedArtemis` reports printed text only; nothing reported the text window. The screen probe (`dialogScene`) is not asked on a T key
- The scripts already say it. `system/adv_gptran.lua` `POSZ_MAIN_WIN = 900` is the window's top-level layer, 910 the name plate
  - menu, save/load, hide window: `[lyprop id=900 visible=0]` / `visible=1` (`AD_AdvMainWinVisibleSet`)
  - window closed: `[lydel id=900]`; opened: `[chgmsg id=900.1 layered=1]` then `[lyprop id=900 visible=1]`
  - reset, and every load: the engine's boot routine (reads `ini.Boot`) runs again with all layers gone
- Engine side (static, then confirmed live): each tag has its own handler `thiscall(this, tag*, x)`, registered as `tags["lyprop"] = bind(&handler, this)`
  - `push offset "lyprop" / lea ecx,[name] / call std::string(const char*) / … / mov edx, offset handler / … / call bind`
  - handlers in this build: lyprop 0x563D80, lydel 0x562B00, chgmsg 0x55CBA0, reset 0x5547A0; boot routine 0x547850, called by the reset handler and by the key path
  - a tag's attributes are a `std::map<std::string,std::string>` at tag+0x1c; `operator[]` (0x57D3C0) would insert, so the hook walks the tree itself and never calls the engine
- Measured live: between two lines the window is really gone for 81–88 ms (`lydel id=900` → `lyprop id=900 visible=1`), every time the speaker changes. A load replays the scene: window closed and opened several times within 0.5 s around a boot
- Fix: `native/megulithook/ArtemisTags.h` reports top-level layer facts (`ToMe_ARTEMIS_LAYER ev=visible|del|msg|boot`), `core/artemis-dialog-layer.cjs` turns the declared layer's state into `hookDialog` (away only after 300 ms), key `source.artemisDialogLayer` (version layer, default null)
- Result live: T → reader gone 0.31 s later, stays away to the title; menu → gone 0.32 s after opening, back 0.24 s after closing; six lines clicked through → never hidden
- Not this fix: on the Load screen the save slot's summary still becomes a reader line and sits on the 是 / 否 buttons (the window layer does not exist there, but a new line shows the reader on its own)
- Dead end: the Lua observer (`core/artemis-observer.cjs`) answers `unsupported / ARTEMIS_EXE` for this EXE by design: it accepts three pinned EXE + Lua sets and runs only in an owner-test shadow copy. Not the same cause, left as it is
