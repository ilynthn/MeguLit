# Unity KEMCO message components

## Current path (uncalibrated games, hide and draw in place)

A Unity Mono game built on KEMCO's own message component now works from its first line in learning mode, with no seed,
no calibration record and no owner switch. The sections after this one record the earlier read-only, exact-assembly stage
and are kept as history; where they say "exact SHA", "hidden=0" or "never hides", this section replaces them.

Recognition, by shape and never by hash:

- `core/profiles/engines/kemco.cjs` reads `<exe>_Data/Managed/Assembly-CSharp.dll` (at most 16 MB) and requires the component's
  names in the metadata string heap, each followed by NUL (the heap shares suffixes, so a name is matched by its end):
  `MainScene Message messageSprite parentObject LastMes nameMessage dialogList waitArray CurrentFrame rubyArray fontSprite`
- `core/profiles/index.cjs` `unityComponent(exe)` adds the layer `engine-kemco-uncalibrated` (`draw.kemcoSprites:true`) only when
  the game has no seed, no seed version and no relay diff, like every engine's uncalibrated layer. A calibration measured over it and
  verified on this PC stays over it (`core/auto-profile.cjs` baseOf). It is not a scenario framework
  (`unityFramework` stays empty), so the scripts stay with the Unity readers.
- `core/text-paths-launch.cjs` starts the Unity Mono plugin path when that profile has `draw.kemcoSprites`, the same way
  `hide.legacyUnityDialogue` does for the 07th TextArea.
- The plugin (`native/unitytext/MeguLitUnityText.Kemco.cs`) checks the real fields and types again before reading anything:
  MainScene.message/nameMessage (Message), dialogList (List<GameObject>), Message.messageSprite (List<List<GameObject>>),
  parentObject, waitArray, CurrentFrame, LastMes, rubyArray of the nested Message.Ruby with fontSprite (List<TextMesh>), Button.Text and
  Button.Enabled, and the instance method Message.Mes(string,bool):string. Status `kemco-sprites schema=message|unsupported`.
  The Assembly-CSharp SHA-256 still travels in the source wire as identity, but any 64-hex value is accepted
  (`core/unity-kemco-source.cjs`): a translated or later build of the same component is the same component.

Positions: each glyph root's Renderer bounds through the camera that renders it, one rectangle per Unicode scalar, rows in
messageSprite order. Shadows (the child clone) and ruby are excluded from the body.
The game's camera is orthographic with a negative near plane (near -10000, far 10000) and the glyphs sit at depth -520, so a
glyph counts as drawn when its depth lies between that camera's own clip planes (`KemcoDepth`), not when it is above zero.

Typewriter: the game's own progress. Message.FixedUpdate activates glyph i when `waitArray[i] <= CurrentFrame`; the plugin
publishes the active prefix and sends the full page as source as soon as `LastMes` (trailing LF removed) equals all of the page's
glyphs, so the reader has the whole sentence while the game is still revealing it.

Hiding: in LateUpdate, while MeguLit hides, every body glyph, its shadow, its ruby TextMeshes, the name glyphs and the enabled
choices' Text get vertex alpha 0 through `TextMesh.color`. The original colours are kept per instance and given back when hiding
ends, the page changes, the socket drops or the plugin is destroyed. Renderers stay enabled because Message.FixedUpdate lays the
next glyph out from `Renderer.bounds.size`; disabling them would collapse the layout. The game fades through the material colour,
never through `TextMesh.color` after creation, so the two do not fight. Layers were not used: the main camera renders Everything.
A colour the game sets while its text is held becomes the one to give back; one it set after the last held frame is left alone.
Held text also has its blue one step (1/255) off, so an alpha 0 the game sets itself is told from ours and is not made visible again.

Cost: the glyphs are read anew (`KemcoSee`) only when something moved. Each frame otherwise compares `KemcoSign`, a sum over the
page objects, the boxes, states and alphas of the texts last read, and the cameras; it allocates no arrays or strings.

Start: `core/text-paths-launch.cjs` asks the profile the game will run with (`launchProfile`), so a player's own
`draw.kemcoSprites:false` for this game starts it from its own folder.

Only what the reader can draw is hidden, decided each frame (`KemcoLook`) and told to the reader in the same step; the rest stays,
or goes back to, the game's:

- the body: every shown glyph has a box (none half outside the window, one camera, no gap in the reveal) and the line goes out as
  source (`LastMes` equals the page). Spaces draw nothing, may have no size or reach out of the window, and get no box; the
  reader matches its line without them.
- the name plate: complete, with a box per character.
- the choices, all or none: each needs a box per character and at most 200 of them, because one record left to the game takes
  the whole set back in the reader (`core/web-ui-text.cjs`).

A body or name plate under a choice's button is the game's too: the game draws its text below the button, the reader could only
draw over it (`KemcoUnder`). So is everything while another scene is the active one (`KemcoOnTop`): the log, chart, save and option
screens are scenes of their own, loaded over MainScene, which `SceneBase.Start` makes active.

Turning a page takes the game a frame or two in which nothing can be read (LastMes is new, the glyphs are old or not laid out).
What was hidden stays hidden for up to 0.1 s (`KemcoTurn`), so neither line flashes; only a page that stays unreadable goes back.

`validation/unity-kemco-hide.test.cjs` replays this with the real plugin source: hiding, page turns, hide off, a dropped connection.

Name and choices: `KemcoSpriteSnapshot.Role` sends them as role records (`role=name id=Kname:0`, `role=choice id=Kchoice:N`, all
on one line per set) with per-character rectangles. Choice text is split by the font's `CharacterInfo.advance`. They reach the
reader through `core/web-ui-text.cjs`, which accepts Unity records only under `draw.kemcoSprites`; choices go to the reader's
choice layer, the game's own buttons keep the click.

While the component is on screen (`core/hook-native.cjs`):

- From its first valid record (`UnityKemcoSource.present`) no generic stream is selected as the line: the bridge profile gets
  `autoSelectSkip '^'`, which also drops a stream selected before. The load screen and its confirmation are plain TextMesh
  too, and the generic `TextMesh.set_text` hook would otherwise read and blank them. A stream picked by hand stays.
- The "left the dialogue" check (12 s without stream text plus menu-like labels) does not run while the component still
  reports an accepted page (`UnityKemcoSource.shows`): a line waiting for the player sends no stream text at all.
- The generic hook's heartbeat, which says `hookActive:false` while no stream is selected, does not retire the component's line.
- The script strings the generic hook still sees are not searched for choices (`auxText`): 「りかこ」 and a piece of the line passed
  for a two-option choice.
- `page.engineRows` puts every character on the game's own box, and `input.choicesToGame` hands a press on a choice's words to the
  game's hidden button below them.
- `page.rowsAsTyped` (also on for uncalibrated TyranoScript and RPG Maker): while the game types, its record holds only the shown
  characters, so the page row is a prefix of the reader's sentence. That row is the sentence's: the characters already up are drawn on
  their own boxes from the first one, never in the reader's own box, and the translation waits for the last row.
- A choice's record carries its button as `box` (the renderer's bounds, cut to the window; the text's box when no button is round it).
  The choice overlay keeps the translation in it, right under the text, all choices at one size; `draw.placedRubyFit` keeps the
  readings off the characters.

Not covered: IL2CPP builds of the component, and a KEMCO game whose Assembly-CSharp lacks any of the names above (it keeps the
ordinary Unity path).

## History: static boundary

This task uses an existing Raging Loop deployment, never executes the game, and does not modify its files
The first change retires published TMP/uGUI pages when their component/text vanishes
The second adds an independently requested, read-only KEMCO sprite observer for the exact original assembly below
It does not implement KEMCO TextMesh replacement and does not resolve or certify the user's Raging Loop symptoms

## Exact local identities

- ragingloop.exe: 639488 bytes, SHA-256 85a50ee88e05e28d8767913b06ee4af4b09b91073972320331e8d2a472313a1d
- Original backup Assembly-CSharp.dll: 361472 bytes, SHA-256 c4d74235dc06d19630d8b826e49bd3d047c09bc03e8d8badeb0d60dd71dd7314
- Installed patched Assembly-CSharp.dll: 353792 bytes, SHA-256 0248f91418cc84385e2085ec4c5796cea7c80bdf23e506caaa4bc80a51d3ed09
- Parent's existing resources receipt reports Unity 2018.3.10f1, 112 TextAssets per resource, 34 message scripts and 39850 original versus 39834 patched parsed lines
- Those totals are offline counts, not story-route order, paired coverage or runtime acceptance

## Managed control-flow evidence

Read through Mono.Cecil metadata/IL only, without loading or calling game methods
The following offsets refer to methods in the exact original Assembly-CSharp.dll

- MainScene.Operate IL_034f/0365 loads MainScene.message then calls Message.Mes, while IL_038a loads a separate MainScene.nameMessage before calling the same method with charaName
- MainScene.SelectButton takes (count, strings, limited): ordinary choices use strings[i]; limited choices use strings[2*i] as display text and strings[2*i+1] as the condition
- MainScene.Program removes the # command marker, finds the outer parentheses and String.Split(','); it does not parse Python, JSON or general quoted CSV
- Choice objects are retained in MainScene.dialogList as concrete Button GameObjects, and their Button.Text GameObject is separate from the clickable sprite
- A locked choice can destroy Button.Text and set Button.Enabled=false before its fade; do not report it as a visible clickable option based on script presence
- Message.Mes IL_002c stores MessageText, IL_004c..0063 destroys old parentObject, IL_006e stores a new parent, IL_009a clears messageSprite, IL_00a5 clears rubyArray, then creates each character and finally IL_05a2 stores LastMes
- Message.Mes IL_0416..0427 calls Game.NewText for one character and stores the root GameObject; IL_04cc..04d9 appends that exact root into the row's messageSprite list
- Message.Mes(string,bool) returns string, not void: IL_059c..05a2 stores the builder string in LastMes, then IL_05a7..05ad returns the same builder string
- Game.NewText IL_00ee obtains a legacy UnityEngine.TextMesh, IL_0105/0111 sets its text, IL_018f clones the TextMesh, IL_01a1 parents the clone and IL_01ac makes it black as an offset shadow
- Therefore a general FindObjectsOfType<TextMesh> scan duplicates each body glyph and mixes text roles; read the exact root list, never concatenate descendants
- Message.Script IL_0351..035d separately retains ruby TextMeshes in Ruby.fontSprite; the child shadow and ruby cannot be treated as body characters
- Message.Type only declares none=0/MainText=1, insufficient by itself to distinguish a name from a choice or menu

## Existing producer gap

MeguLitUnityText.Scan only enumerates TMP_Text and UnityEngine.UI.Text
Its existing generic component scoring and setters cannot discover this per-character Message/TextMesh family
The Luna Unity hook list does contain TextMesh.set_text, but that sees individual characters and their shadow copies, not a full ordered Message page
Fixing offline #Select parsing or increasing TextAsset counts alone cannot provide the runtime body, role and clear lifecycle

The read-only observer pins the original assembly's exact length and SHA-256, then its field types and Message.Mes(string,bool) method
It reads MainScene.message/nameMessage and dialogList/Button.Text through explicit references, preserves row order, excludes child shadows and ruby, and uses parentObject identity as the page generation
It does not accept the installed patched assembly or a different release merely because its classes have the same names
No seed, allowlist entry, hide or embed capability is added

## Read-only opt-in contract

UnityTextPath.drawConfig({kemcoSprites:true}) appends the exact token kemcoSprites=1 to DRAW
False, missing or non-boolean values retain the previous DRAW wire bytes
The Mono plugin defaults off and accepts only one exact token; missing, malformed or duplicate tokens turn this observer off
The new branch independently checks an exact roles=1 token for names and choices; the observer flag alone does not grant those roles
The profile default and HookNative provider wiring are separately owned integration work, not part of this candidate
IL2CPP support is not added

The observer samples at most ten times per second after frame completion
It requires one active MainScene, at most 32 rows, 256 roots per row and 2048 roots in total
Each body root must have the exact parent reference, a unique nonzero instance id, and one valid Unicode scalar in its own TextMesh
Only an ordered visible prefix is reportable: an invisible suffix may be the game's typewriter, but visible text after a gap rejects the page
Empty rows do not certify an intentional blank line
The exact fields are resolved once per plugin lifetime after assembly identification; an unsupported assembly stays unsupported
File hashing reads exactly 361472 bytes plus an EOF check, not an unbounded stream

Geometry comes from the root Renderer bounds projected through the only enabled, screen-target camera whose culling mask includes that root
No-camera, multiple-camera, unknown material colour, behind-camera, nonfinite bounds, viewport cropping and partial screen cropping cannot supply a complete rectangle
Zero-alpha TextMesh/shared material, disabled renderers, inactive objects and completely parked bounds are not observed as visible
Reading sharedMaterial avoids instantiating a material
This is renderer/camera metadata, not a pixel-occlusion or shader-ink proof
Bounds can include unused glyph space; no claim is made about cover objects, postprocessing, arbitrary shaders or actual native mouse hit testing

Names are read from the distinct nameMessage object, not guessed from the body text
Choices come only from retained enabled Button components and their own Text GameObjects, capped at 16 after a bounded 32-item dialog list
Their text bounding boxes are observations, not proof that a pointer click would succeed or that all offered choices were captured
Choice collection finishes its identity/count checks before publishing any of the new set

All records use the existing ToMe_CHARS protocol with hidden=0
This observer never sets text, alpha, renderer enabled state, input, saves or game files
The geometry observer does not manufacture hookSource
The companion bounded source proposal below needs separately reviewed HookNative wiring before it can claim current-source ownership
Complete text/translation pairing, DOM acknowledgement and any hide operation remain outside this candidate

Every received DRAW request advances this observer's permission epoch, even an off request followed immediately by on
Sending a fresh observation checks that epoch under the same lock as control updates
Old page identities are retired before a new epoch, changed parent, invalid snapshot, disconnect or destruction
Reset records are best-effort ordered socket messages, not a reader acknowledgement
An observation already queued before revocation can remain in transport; this is not an immediate remote-stop acknowledgement
Already published geometry is deduplicated, and the same sentence on a different parent gets a fresh line id

## Evidence package and remaining gate

1. Identity: exact original SHA/length plus runtime field/method schema checks
2. Input/layout evidence: the managed IL locations above, independent body/name/button references, and explicit shadow/ruby exclusion
3. Producer: bounded read-only KemcoRead/KemcoBox and KemcoSpriteSnapshot, with no renderer mutation
4. Replay: actual helper compiled into a small console; synthetic row, scalar, clipping, prefix, duplicate, budget, page retirement, role and permission cases; real protocol parser checks its wire output
5. Default-off: strict optional control token; old wire retained without true opt-in; no automatic seed or native hook allowance
6. Runtime acceptance: incomplete, no Raging Loop process was started in this task

Existing Tsuki/Higurashi recordings remain separate real-recording regressions, not KEMCO healthy baselines
The Mono plugin compiles using real Unity 5 and BepInEx 5.4.23.6 reference assemblies
The first observer candidate incorrectly required a void Mes return; a follow-up corrects it to the actual string return after a fresh metadata-only audit of every field/type gate
The actual method predicate is compiled in the console harness with a matching string-return neutral class and void/static/wrong-parameter negative classes
The initial six related suites pass 31/31 without skips; the added source/opt-in suites are described below
These are local pure/console/socket tests, not game or GUI tests
The helper's synthetic visibility boxes do not certify the actual Unity camera/material implementation
Before live work the current plugin must be supplied in the on-demand runtime pack and a fresh shadow, original assembly selected, actual audio snapshot guard completed, and a game slot acquired
Then verify at least ten actual full lines, source ownership, name/choice separation, ruby, point lookup, translated choices and no stale page after close/menu
No such live check or source-arbitration acceptance is recorded here

## Bounded complete-source proposal

KemcoSpriteSnapshot distinguishes a visible prefix from a complete root list
A complete source additionally requires the exact string field LastMes to equal the observed root text after removing only its trailing LF characters
No general whitespace removal, language guessing, ruby guessing or two-character prefix match supplies this proof
An incomplete/mismatching page sends pending; a missing body/single-main context sends gone

The source transport is separately negotiated with KEMCO followed by a 128-bit random lowercase hexadecimal scope
Only explicit kemcoSprites permission permits it; DRAW off clears the remote scope
The local UnityTextPath rotates scope on permission/config changes and reconnect, and clears ownership on stop/disconnect
An ordinary source WANT does not resend DRAW and thereby invalidate its own observer permission epoch
Default-off control bytes remain unchanged

The versioned wire has eight tab-separated fields after ToMe_UNITY kemco2: scope, positive sequence, signed nonzero page for full, state, fixed original-assembly SHA, actual process id, exact UTC start ticks and canonical base64 UTF-8 text
No pickle, executable code, remote command or new hide request is carried
The Mono sender binds it to the current permission epoch and the already verified exact assembly/schema
Awake captures its own Process.GetCurrentProcess().Id and StartTime.ToUniversalTime().Ticks; missing identity makes the source sender inert
This is the same start-time representation used by GalWindowBridge.cs Bind/process-status and HookNative.configure/start, not file time or a JavaScript floating-point timestamp
Ticks remain an exact canonical decimal string in Node
The first valid actual peer identity is fixed within a scope and cannot change without new negotiation
It is never guessed from whichever HookNative target happened to exist when attach ran
This is the plugin's own identity assertion over the existing loopback transport, not process attestation against a malicious local client
Source bytes are limited to 8223, non-newline scalars to 2048 and row separators to 31
Source messages are bounded to 12000 characters before parsing; unknown state, bad identity, invalid UTF-8, extra fields, aliases and invalid budgets cannot grant ownership
Out-of-order sequences and old scopes cannot revive an old page

UnityKemcoSource uses a monotonic timer-free 500ms lease, refreshed by a complete, identical current-page heartbeat
This measures age since receipt in Node, not a proven maximum sender sample age
Buffered IPC packets can contain older snapshots; a request/challenge and bounded response-age protocol would be needed for that stronger claim
Pending/gone messages on the same ordered transport revoke the lease when processed, but no hard real-time or fresh-pixel guarantee is claimed
Pending, gone, off, reconnect, changed page or expired heartbeat remove the previous authority
The callback receives a private Symbol authority which survives internal object spread but not JSON serialization
An owned callback with a revoked token stays rejected even after ordinary native input has been restored
Only current owned proposals enter while pending; other native sources are suppressed only if onSource returns strict true
Undefined, false or an exception does not grant a lease
Scope regeneration clears authority and the old scope before calling the random generator; a generation exception cannot reactivate an old packet
The transport records unavailable negotiation as a fixed status and keeps the original source path available
The callback must establish actual current HookNative source acceptance, rather than assuming a call to source succeeded through its existing filters
That acknowledgement concerns backend current text only, not visible DOM, translated text or native pixels

Required shared integration, owned by the coordinating task:

- attachTextPath installs a callback bound to the same currently attached path and compares message.unityOwner to the current target's pid/started; a late old game's callback must return false
- source calls shouldBlock(textPath,message,target) before UnityBox or deferred-source processing; only matching actual owner authority can suppress ordinary body input
- the shared gate also rejects a private tagged callback after moving to a different engine or removing the text path, rather than accidentally treating it as ordinary input
- the callback returns true only after this proposal increases the actual hookSequence and the resulting origin/text match; an old same-text state or an asynchronous/filtered path without a definite receipt stays unsupported
- UI/name/choice metadata continues through charRects and does not pass through this body-source gate

No integration is inferred from the pure helper tests
The source helper tests use explicit synthetic acceptance callbacks and disclose that boundary
The actual Mono complete-source predicate, scope/epoch guard and encoder are compiled with the production snapshot helper into a tiny console
Its output is consumed by the production Node source parser, including complete/prefix/mismatch/absence/revoke/budget cases
The fixture's reflected LastMes holder is a neutral stand-in, not a running Unity object
No source lease or callback is permission to hide the game

The actual process-capture method is also run in the private console harness and compared with that same console's own pid/start ticks
No game process was inspected or started by this check

## Small existing-plugin correction

A previously published TMP/uGUI page is now retired with one existing ToMe_CHARS empty hidden=0 record using that exact old line id
Retirement happens on current-component replacement/disappearance, no remaining glyphs, or plugin destruction
The local publication flag is separate from the geometry dedup key, because embedding can invalidate that key while an old page is still published
Resetting lastText after the clear lets the same sentence on a newly observed page acquire a new line id
Core OverlayPlacement already interprets this record as textPlace gone, preserving the anchor rather than drawing old text again
Socket delivery on teardown is best effort; enqueueing a clear is not proof the reader observed it

Validation: actual production ClearPublished method compiled into a tiny console harness, then its real wire output parsed by core/text-paths and replayed through core/overlay-placement
Existing Tsuki/Higurashi recordings and Unity embedding/control tests are also preserved
Full Mono plugin compiles against existing Unity 5 reference assemblies and real BepInEx 5.4.23.6 references; this compile is not Unity execution
No driver, COM, GUI, game, hidden desktop, translation UI or native input was executed
Hidden ten-line lookup/translation/residual checks remain incomplete, as do healthy Cardinal and all Unity IL2CPP acceptance

## Shared source integration check

The launch attachment accepts a proposal only for its current Unity session and exact process ID plus UTC start ticks. A newly increased hook sequence, matching source origin and exact accepted text confirm synchronous source delivery. This receipt does not confirm a visible reader or authorize hiding.

The private source authority now reaches deliverSource and emitSource. An older skip-burst callback cannot overwrite an accepted full body while its lease is active, and an origin string alone grants no authority. Tagged KEMCO proposals are rejected before entering existing NVL page queues; their current adapters do not carry this private authority through asynchronous page pairing. Ordinary page, name and choice routes retain their existing behavior.

The staged merge retains the existing asynchronous Unity stop contract and stopped/disposed guards. The merged full Mono plugin compiled against the monolithic Unity 5 API and BepInEx 5.4.23.6. Two timing failures were first reproduced against the exact pre-fix source and then checked after the fix; the independent targeted checks passed 8/8. No Raging Loop game, visible reader, translation display or hiding acceptance is implied. The flag remains off by default and no game seed enables it.

## Alt opens the game's log

Alt+H, Alt+M and Alt+T also open the backlog in レイジングループ（人狼村之谜）. This is the game's own binding, not a key MeguLit lets through: `KeyInput.L1` tests `KeyCode.LeftAlt` (308) and `KeyCode.RightAlt` (307) next to pad button 354, and `MainScene.SceneStart` sets `KeyInput.ShortcutL1` to its LOG button, so Alt alone opens the log. The hotkeys can be changed in MeguLit's settings.
