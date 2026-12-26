// SPDX-License-Identifier: GPL-3.0-or-later
// YU-RIS message write-back at the script instruction that ends a message (docs/engine-yuris-embed.md).
// The original message stays available to the reader. A hide answer blanks its glyphs while the rasterizer
// is available; otherwise WORD supplies spaces with the engine's matching size codes.
// Each role needs its own grant in MeguLit's control file. The watcher checks it every 2 s.
// Only yurisMessage=1 permits blanking dialogue. Switched off again, the hook stays in
// place and passes every message through untouched. Builds whose two handlers are not found exactly once are left alone.
#pragma once
#include "ControlWait.h"
#include <windows.h>
#include <cstdio>
#include <cstring>
#include <string>
#include "YurisMessageSig.h"
#include "YurisMessageHide.h"
#include "YurisNamePlate.h"
#include "YurisBacklog.h"
#include "YurisLogRows.h"
#include "YurisChoices.h"
#include "YurisBody.h"
#include "YurisRedraw.h"
namespace YurisMessage {
static YurisMessageSig::Hit Sig;
static uintptr_t ReturnAt = 0;
static void *Append = nullptr; // WORD's prologue + a jump to its tail: appends [lenGlobal] bytes at resource + [offGlobal]
static volatile LONG Armed = 0, Hooked = 0, On = 0;
static UINT Codepage = 0;
static void (*Clean)(TextBuffer *, HookParam *) = nullptr;
static char Answer[0x2000];
// the hide at the rasterizer: the message whose runs are drawn blank, and the glyph loop hook that does it (YurisDraw.h)
static volatile LONG Hiding = 0;
static volatile LONG *DrawInstalled = nullptr, *DrawWanted = nullptr;
static const unsigned char **DrawFrame = nullptr; // the caller's stack at the character asked about (YurisDraw.h Frame)
static SRWLOCK HideLock = SRWLOCK_INIT;
static std::string HideShown; static std::vector<std::string> HideReadings; static bool HideMarks = false;
// a name plate that is a picture (YurisNamePlate.h): this build's data, the hook at its CG instruction, and the current line's state
static YurisNamePlate::Config Plate; static uintptr_t HandlerTable = 0, CodeVa = 0, CodeEnd = 0, CgAt = 0; static volatile LONG CgHooked = 0;
static volatile LONG Covered = 0, Placed = 0; static std::string CoverName, PlateRow; // the line is hidden or written back; the name it starts with
static YurisMessageHide::Runs HideRuns; static YurisMessageHide::NameRuns HideName;
// the game's backlog page (YurisBacklog.h): this build's two labels, and whether the page is up
static YurisBacklog::Config Log; static volatile LONG LogOpen = 0;
static YurisLogRows::Page Page;
static YurisChoices::Buttons Choices;
enum Grants { Body = 1, Backlog = 2, HideLog = 4, Name = 8, Choice = 16, Keep = 32, Place = 64 };
// where the hidden message's characters are (YurisBody.h): this build's CG arguments, the layer's two fields, the open record
static YurisBody::Config BodyTable; static YurisBody::Page BodyPage; static int LayerX = 0, LayerY = 0; static volatile LONG BodyReady = 0, BodyOff = 0;
static SRWLOCK BodyLock = SRWLOCK_INIT;
// a character was once on the canvas: the places are read right in this build; the message now open has one outside it
static bool BodySeen = false, BodyAway = false;
// the message on screen is one the uncalibrated layer handles: its characters are kept while they are drawn, blank or not (YurisRedraw.h)
static volatile LONG Followed = 0, Leaving = 0;
static volatile LONG Roles = Body, CgOperation = -1;

// The message stream owns the dialogue while it is switched on: the register streams of the same text stay quiet.
static bool Owns() { return On != 0 && Hooked != 0 && (Roles & Body); }

struct Context { char *text, *sizes; int *length, *count; };
static bool Read(Context *c) {
  char *ctx = *(char **)(uintptr_t)Sig.ctxGlobal;
  if (!ctx) return false;
  c->text = *(char **)(ctx + Sig.textOff); c->sizes = *(char **)(ctx + Sig.sizesOff);
  c->length = (int *)(ctx + Sig.lenOff); c->count = (int *)(ctx + Sig.countOff);
  return c->text && c->sizes && *c->length > 0 && *c->length < 0x1ffe && *c->count > 0 && *c->count < 0x1ffe;
}
// the hide: the message stays as the script wrote it, its runs are blanked at the rasterizer
static void HideMessage(const Context &c, bool marks) {
  std::vector<std::string> readings; std::string shown = YurisMessageHide::Shown(std::string(c.text, *c.length), Codepage == CP_UTF8, &readings);
  AcquireSRWLockExclusive(&HideLock);
  HideShown.swap(shown); HideReadings.swap(readings); HideMarks = marks; HideRuns.Reset();
  HideName.Begin((Roles & Place) && BodyReady ? YurisMessageHide::Speaker(HideShown, Codepage == CP_UTF8) : std::string()); // the reader places the body only: the name is left to the game
  ReleaseSRWLockExclusive(&HideLock);
  InterlockedExchange(&Hiding, 1);
  CoverName = YurisNamePlate::NameOf(std::string(c.text, *c.length), Codepage == CP_UTF8); InterlockedExchange(&Covered, 1);
}
static void Embed(hook_context *, TextBuffer buffer, HookParam *);
static void LeaveBody(const char *why);
static void Text(hook_context *, HookParam *, TextBuffer *buffer, uintptr_t *) {
  Context c;
  if (!On && Followed) { InterlockedExchange(&Followed, 0); YurisRedraw::Begin(); } // switched off: this message is not the one that was kept
  if ((!On && !Placed && !Choices.Active()) || !Read(&c)) return;
  Choices.Close();
  /* the labels come from a table nobody checked against this game (draw.yurisBody): a page left without its .END (a jump to that
     line, a load) is over when the script ends a message */
  if ((Roles & Place) && LogOpen && !Page.Active()) { InterlockedExchange(&LogOpen, 0); Msg::Log("%s", YurisBacklog::Line(YurisBacklog::Close)); }
  if (BodyAway && !BodySeen) LeaveBody("no character of a whole message on the canvas");
  BodyAway = false; InterlockedExchange(&Followed, 0); YurisRedraw::Begin();
  InterlockedExchange(&Hiding, 0); // a new message: the one before it is over, this one is hidden only when the host answers so
  AcquireSRWLockExclusive(&BodyLock); BodyPage.Begin(); ReleaseSRWLockExclusive(&BodyLock);
  InterlockedExchange(&Covered, 0); if (InterlockedExchange(&Placed, 0)) Msg::Log("%s", YurisNamePlate::Gone);
  PlateRow.clear();
  if (!On) return; // an old plate or button has left after the user switched the role off
  if (Roles & Name) CoverName = YurisNamePlate::NameOf(std::string(c.text, *c.length), Codepage == CP_UTF8);
  if (Roles & Body) buffer->from(c.text, *c.length);
  /* draw.yurisBody: while MeguLit hides the game's text (no yurisKeep) the message is hidden from here, before any answer. The
     host cannot answer the line that makes it choose this stream, and the reader draws every hidden character at the place
     the glyph loop reports (YurisBody.h), so the first line is not shown twice. A line the host is asked for and does not blank
     comes back (GiveBack), before the engine draws it */
  if ((Roles & Place) && (Roles & Body) && BodyReady && DrawInstalled && *DrawInstalled) {
    bool keep = (Roles & Keep) != 0;
    HideMessage(c, false); InterlockedExchange(&Followed, 1);
    if (keep) { InterlockedExchange(&Hiding, 0); InterlockedExchange(&Covered, 0); } // drawn as it is, known all the same: it can be hidden while it stays
  }
}
static size_t RunLength(const unsigned char *ch) {
  size_t n = 0;
  __try { n = strnlen((const char *)ch, 1024); } __except (EXCEPTION_EXECUTE_HANDLER) { n = 0; }
  return n;
}
static std::string RunAt(const unsigned char *ch) {
  size_t n = RunLength(ch);
  return n < 1024 ? std::string((const char *)ch, n) : std::string();
}
// The game's own text comes back for this message: it was hidden ahead of the host's answer and the host does not take it.
static void GiveBack() { InterlockedExchange(&Hiding, 0); InterlockedExchange(&Covered, 0); InterlockedExchange(&Followed, 0); }
// The host was asked for this line and gave no blank for it (a line it filters, a label): texthook.cc. An answer that is only late takes
// nothing back: the host still draws the line at the places reported here, and the game's own characters would stand under it
static void Refused(HookParam *hp, bool late) { if (hp && hp->embed_fun == Embed && !late) GiveBack(); }
// This build does not keep the positions where they are read: none are reported and nothing is hidden for the rest of the process.
// The host takes the game off this layer (core/yuris-draw.cjs).
static void LeaveBody(const char *why) {
  InterlockedExchange(&BodyReady, 0); GiveBack();
  if (InterlockedExchange(&BodyOff, 1)) return;
  Msg::Log("YURIS_MESSAGE body off: %s", why);
  Msg::Log("ToMe_DRAWRUN engine=yuris body=off");
}
// One character of the message at its place on the canvas, for the record the host reads
static void Report(std::uintptr_t node, const unsigned char *ch, bool utf8, long x, long y, long sx, long sy, long ink, bool last) {
  std::string text = utf8 ? std::string((const char *)ch, YurisMessageHide::Step(ch[0], utf8)) : YurisNamePlate::Utf8(std::string((const char *)ch, YurisMessageHide::Step(ch[0], utf8)), 932);
  if (text.empty() || text.size() > 4 || (unsigned char)text[0] < 0x20) text = " ";
  AcquireSRWLockExclusive(&BodyLock);
  if (!BodyPage.Fits(node, sx, sy, ink)) { Msg::Log("%s", BodyPage.Line(BodyTable).c_str()); BodyPage.Drop(); }
  BodyPage.Add(node, sx, sy, x, y, text.c_str(), ink);
  if (last) { Msg::Log("%s", BodyPage.Line(BodyTable).c_str()); BodyPage.Drop(); } // the run ends here: nothing waits for a next character
  ReleaseSRWLockExclusive(&BodyLock);
}
// One character of the message at the glyph loop: the layer's origin on the canvas + the pen inside the layer. It is kept with its
// call, and told when it is drawn blank. False = the character has no believable place
static bool PlaceGlyph(const unsigned char *ch, bool utf8, const unsigned char *blank, bool hidden) {
  const YurisBody::PenAt pen = YurisBody::Pen;
  long x = 0, y = 0;
  if (!pen.ok) { LeaveBody("no font cell and layer beside the pen"); return false; }
  if (!YurisBody::LayerOf(pen.node, LayerX, LayerY, &x, &y)) { LeaveBody("the pen's layer does not hold an X / Y"); return false; }
  /* a line that slides in is drawn into a layer still outside the picture: such a character is reported as it is, the reader gives
     that line its ordinary place (core/yuris-draw.cjs) and the layer goes on. Only a build where not one character has ever been on
     the canvas is read wrong (Text) */
  if (YurisBody::OnCanvas(BodyTable, x + pen.x, y + pen.y, pen.sx, pen.sy)) BodySeen = true; else BodyAway = true;
  size_t step = YurisMessageHide::Step(ch[0], utf8);
  if (DrawFrame && *DrawFrame) YurisRedraw::Add((const std::uint32_t *)(*DrawFrame - 36), (const std::uint32_t *)*DrawFrame, ch, step, blank, (std::uint32_t)pen.node, x + pen.x, y + pen.y, pen.sx, pen.sy, pen.ink);
  if (hidden) Report(pen.node, ch, utf8, x + pen.x, y + pen.y, pen.sx, pen.sy, pen.ink, !ch[step]);
  return true;
}
// The message went blank again while it stood there (YurisRedraw.h): its places are told from its first character
static void Again(const std::vector<YurisRedraw::Call> &calls) {
  AcquireSRWLockExclusive(&BodyLock); BodyPage.Drop(); BodyPage.count = 0; ReleaseSRWLockExclusive(&BodyLock);
  for (size_t i = 0; i < calls.size(); i++) { const auto &c = calls[i]; Report(c.node, c.text, Codepage == CP_UTF8, c.x, c.y, c.sx, c.sy, c.ink, i + 1 == calls.size()); }
}
// what the message on screen is to look like now: the game's own characters while the hide is off, or MeguLit is on its way out
static void Follow() {
  bool show = !On || (Roles & Keep) || !(Roles & Body) || !(Roles & Place) || BodyOff || Leaving;
  if (Followed) InterlockedExchange(&Hiding, show ? 0 : 1);
  YurisRedraw::Want(show);
}
static void BeforeDetach() {
  if (!Armed) return;
  InterlockedExchange(&Leaving, 1); InterlockedExchange(&Hiding, 0);
  YurisRedraw::Leave(400);
}
// Called by the glyph loop hook for every character the engine is about to rasterize: what to draw instead, or null
static const unsigned char *__cdecl Glyph(const unsigned char *ch) {
  const bool keep = (Roles & Keep) != 0;
  if (!On || (keep && (!Followed || LogOpen))) return nullptr;
  if (LogOpen) return Page.Glyph(ch); // never use the dialogue's text to decide what to hide here
  if ((Roles & Choice) && Choices.Active()) return keep ? nullptr : Choices.Glyph(ch);
  if ((!Hiding && !Followed) || !(Roles & Body)) { HideRuns.Reset(); return nullptr; }
  bool utf8 = Codepage == CP_UTF8;
  AcquireSRWLockShared(&HideLock);
  bool hidden = HideRuns.Hidden(ch, utf8, HideShown, HideReadings, RunAt, [&](const std::string &run) { return HideName.Keeps(run, YurisBody::Pen.node, utf8); }), marks = HideMarks;
  ReleaseSRWLockShared(&HideLock);
  if (!hidden) return nullptr;
  const unsigned char *blank = YurisMessageHide::Instead(ch, utf8, marks);
  // what the layer already shows decides, not the switch: the rest of a line follows its beginning until the whole is drawn again (YurisRedraw.h)
  const bool shown = Followed && YurisRedraw::Ready() ? YurisRedraw::Shown : !Hiding;
  if (BodyReady && (Roles & Place) && !PlaceGlyph(ch, utf8, blank, !shown)) return nullptr;
  return shown ? nullptr : blank;
}
// A hide with the same byte widths fits the original text and size table in full.
// For a differently shaped reply keep WORD's existing limit, stopping on a character boundary.
static size_t Fit(const char *text, size_t size, const Context &c) {
  const size_t limit = 0x1000;
  if (size <= limit) return size;
  size_t at = 0, prefix = 0;
  bool sameShape = size == (size_t)*c.length;
  while (at < size) {
    size_t step = YurisMessageHide::Step((unsigned char)text[at], Codepage == CP_UTF8);
    if (sameShape && step != YurisMessageHide::Step((unsigned char)c.text[at], Codepage == CP_UTF8)) sameShape = false;
    if (at + step <= limit) prefix = at + step;
    else if (!sameShape) break;
    at += step;
  }
  return sameShape && at == size ? size : prefix;
}
static int CallAppend() {
  int result = -1;
  __try { result = ((int(__cdecl *)())Append)(); } __except (EXCEPTION_EXECUTE_HANDLER) { result = -2; }
  return result;
}
static void Embed(hook_context *, TextBuffer buffer, HookParam *) {
  Context c;
  if (!On || (Roles & Keep) || !(Roles & Body) || !Append || ((Roles & Place) && BodyOff)) return;
  bool marks = false;
  if (!buffer.size || !Read(&c) || !YurisMessageHide::OnlyBlank((const char *)buffer.data, buffer.size, Codepage == CP_UTF8, &marks, std::string_view(c.text, *c.length))) { GiveBack(); return; }
  if (DrawInstalled && *DrawInstalled) {
    HideMessage(c, marks);
    static LONG hides = 0;
    LONG k = InterlockedIncrement(&hides);
    if (k <= 4 || k % 200 == 0) Msg::Log("YURIS_MESSAGE hide #%ld bytes=%d marks=%d (runs blanked at the rasterizer, message kept)", k, *c.length, (int)marks);
    return;
  }
  // Without the rasterizer, WORD may rebuild only blank text. Diagnostic marks require the rasterizer.
  size_t n = marks ? 1 : Fit((const char *)buffer.data, buffer.size, c);
  if (!n) return;
  if (marks) Answer[0] = ' ';
  else memcpy(Answer, buffer.data, n);
  Answer[n] = 0;
  // entries before the first character are attribute changes that apply to the whole message: they stay
  int keep = 0, was = *c.count, bytes = *c.length;
  while (keep < was && c.sizes[keep] != '1' && c.sizes[keep] != '2') keep++;
  std::uint32_t *lenGlobal = (std::uint32_t *)(uintptr_t)Sig.lenGlobal, *offGlobal = (std::uint32_t *)(uintptr_t)Sig.offGlobal;
  char *resource = *(char **)(*(char **)(uintptr_t)Sig.scriptGlobal + Sig.resOff);
  std::uint32_t savedLen = *lenGlobal, savedOff = *offGlobal;
  /* the script reads the text and the size codes up to a terminator, and RETURNCODE puts its E where WORD left the terminator
     without writing another: what the old message left behind its terminators is cleared, or after a shorter answer the
     script reads the old codes past the E and draws characters that have no size (女装山脈: フォントサイズが不正です) */
  memset(c.sizes + keep, 0, (size_t)(was - keep) + 1); memset(c.text, 0, (size_t)bytes + 1);
  *c.length = 0; *c.count = keep;
  *lenGlobal = (std::uint32_t)n; *offGlobal = (std::uint32_t)((uintptr_t)Answer - (uintptr_t)resource);
  int result = CallAppend();
  *lenGlobal = savedLen; *offGlobal = savedOff;
  if (result == 0) { CoverName = YurisNamePlate::NameOf(std::string(Answer, n), Codepage == CP_UTF8); InterlockedExchange(&Covered, 1); }
  static LONG count = 0;
  LONG k = InterlockedIncrement(&count);
  if (result != 0 || k <= 4 || k % 200 == 0)
    Msg::Log("YURIS_MESSAGE #%ld bytes=%d->%u chars=%d->%d kept=%d result=%d", k, bytes, (unsigned)n, was, *c.count, keep, result);
}
// ---- the options of a choice, read where the script hands them over (GOSUB #="ES.SEL.SET" PSTR1=… PSTR2=…) ----
// YURISChoice remains a read-only list. Independent placement uses the subsequent button draws.
static YurisCallSig::Hit Call; static uintptr_t CallAt = 0; static volatile LONG CallHooked = 0;
static size_t ChoiceUnsafe(char *out, size_t cap) {
  const unsigned char *types = (const unsigned char *)(uintptr_t)Call.typeTable; const char *const *values = (const char *const *)(uintptr_t)Call.valueTable;
  // a value index is a byte; the value table ends where the type table begins when they are neighbours
  size_t limit = Call.typeTable > Call.valueTable && (Call.typeTable - Call.valueTable) / 4 < 256 ? (Call.typeTable - Call.valueTable) / 4 : 256;
  unsigned label = types[0];
  if (!label || label >= limit || !values[label] || _stricmp(values[label], "es.sel.set")) return 0;
  size_t n = 0;
  for (int k = 1; k <= Call.params; k++) {
    unsigned at = types[2 * Call.params + k];
    if (!at || at >= limit || !values[at] || !values[at][0]) continue;
    size_t len = strnlen(values[at], 512);
    if (n + len + 2 > cap) break;
    if (n) out[n++] = '\n';
    memcpy(out + n, values[at], len); n += len;
  }
  return n;
}
// Only resolved calls in this version can update the active page or its buttons.
static void RoleCallUnsafe() {
  const unsigned char *types = (const unsigned char *)(uintptr_t)Call.typeTable; const char *const *values = (const char *const *)(uintptr_t)Call.valueTable;
  size_t limit = Call.typeTable > Call.valueTable && (Call.typeTable - Call.valueTable) / 4 < 256 ? (Call.typeTable - Call.valueTable) / 4 : 256;
  unsigned label = types[0];
  if (!label || label >= limit || !values[label]) return;
  YurisBacklog::Event e = YurisBacklog::At(Log, values[label]);
  if (e == YurisBacklog::None) {
    if (!LogOpen && (Log.choices || Choices.Active()))
      Choices.Call(Log, {types, values, (const std::int64_t *)(uintptr_t)Call.intTable, limit}, Call.params, values[label],
                   Codepage ? Codepage : 932, On && (Roles & Choice) && !(Roles & Keep) && Call.intTable && DrawInstalled && *DrawInstalled);
    if (LogOpen && Page.Active())
      Page.Call({types, values, (const std::int64_t *)(uintptr_t)Call.intTable, limit}, Call.params, values[label], (Roles & HideLog) != 0);
    return;
  }
  bool open = e == YurisBacklog::Open || e == YurisBacklog::PageUp;
  // another page's .LOOP runs every frame: said when the state changes
  if ((e == YurisBacklog::PageUp || e == YurisBacklog::PageDown) && (LogOpen != 0) == open) return;
  Page.Close();
  if (On && e == YurisBacklog::Open && (Roles & HideLog) && Call.intTable && CgHooked && CgOperation == Log.cg && DrawInstalled && *DrawInstalled)
    Page.Open(Log, Codepage ? Codepage : 932); // Yuris::codepagechecker returns 0 for a Japanese build
  if ((InterlockedExchange(&LogOpen, open ? 1 : 0) != 0) != open) {
    // The backdrop retains its original CGs. Resume the same rows when ERIS uncovers it.
    if (Placed && !PlateRow.empty()) Msg::Log("%s", open ? YurisNamePlate::Gone : PlateRow.c_str());
    Choices.Visible(!open);
  }
  Msg::Log("%s", YurisBacklog::Line(e));
}
static void ChoiceText(hook_context *, HookParam *, TextBuffer *buffer, uintptr_t *split) {
  YurisRedraw::Sync(); // between two instructions of the script: a hide switched meanwhile takes effect here too
  if (!On && !Choices.Active()) return;
  if (Log.on || Log.pages || Log.choices || Choices.Active()) { __try { RoleCallUnsafe(); } __except (EXCEPTION_EXECUTE_HANDLER) {} }
  if (!On || !(Roles & Body) || LogOpen) return;
  static char options[0x1800]; size_t n = 0;
  __try { n = ChoiceUnsafe(options, sizeof options); } __except (EXCEPTION_EXECUTE_HANDLER) { n = 0; }
  if (!n) return;
  *split = 3;
  buffer->from(options, n);
}
// ---- the name plate picture and backlog layers, at CG after argument evaluation ----
static void CgUnsafe() {
  unsigned char *types = (unsigned char *)(uintptr_t)Call.typeTable; const char *const *values = (const char *const *)(uintptr_t)Call.valueTable;
  size_t limit = Call.typeTable > Call.valueTable && (Call.typeTable - Call.valueTable) / 4 < 256 ? (Call.typeTable - Call.valueTable) / 4 : 256;
  if (LogOpen) {
    Page.Cg({types, values, (const std::int64_t *)(uintptr_t)Call.intTable, limit});
    return;
  }
  std::string file;
  if (!YurisNamePlate::Take(Plate, types, values, limit, &file, false)) return;
  if (Plate.separate && (CoverName.empty() || CoverName != YurisNamePlate::FileName(file.c_str()))) return;
  std::string name = CoverName.empty() ? YurisNamePlate::FileName(file.c_str()) : CoverName;
  std::string row = YurisNamePlate::Row(Plate, YurisNamePlate::Utf8(name, Codepage ? Codepage : 932));
  if (row.empty()) return;
  PlateRow = row;
  types[Plate.file] = 0;
  InterlockedExchange(&Placed, 1);
  Msg::Log("%s", row.c_str());
}
static void CgText(hook_context *, HookParam *, TextBuffer *, uintptr_t *) {
  if (!On || !Call.typeTable) return;
  if (LogOpen) {
    if (!Page.Active()) return;
  } else {
    if (!Plate.on || (Roles & Keep) || (CgHooked && CgOperation != (LONG)Plate.op)) return;
    if (Plate.separate ? !(Roles & Name) : !(Roles & Body) || !Covered) return;
  }
  __try { CgUnsafe(); } __except (EXCEPTION_EXECUTE_HANDLER) {}
}
// The callable copy of WORD's append: the prologue bytes, then a jump to the tail (the argument evaluation in between is skipped).
static void *MakeAppend(uintptr_t wordEntry, uintptr_t wordTail, int prologue) {
  auto thunk = (unsigned char *)VirtualAlloc(nullptr, 64, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE);
  if (!thunk) return nullptr;
  memcpy(thunk, (void *)wordEntry, prologue);
  thunk[prologue] = 0xe9;
  std::int32_t rel = (std::int32_t)(wordTail - ((uintptr_t)thunk + prologue + 5));
  memcpy(thunk + prologue + 1, &rel, 4);
  DWORD old; VirtualProtect(thunk, 64, PAGE_EXECUTE_READ, &old);
  FlushInstructionCache(GetCurrentProcess(), thunk, 64);
  return thunk;
}
static bool FindInImage(uintptr_t base) {
  auto dos = (IMAGE_DOS_HEADER *)base; auto nt = (IMAGE_NT_HEADERS *)(base + dos->e_lfanew); auto sec = IMAGE_FIRST_SECTION(nt);
  for (int i = 0; i < nt->FileHeader.NumberOfSections; i++, sec++) {
    if (!(sec->Characteristics & IMAGE_SCN_MEM_EXECUTE) || sec->Misc.VirtualSize < 0x1000) continue;
    uintptr_t va = base + sec->VirtualAddress; int words = 0, returns = 0;
    if (YurisMessageSig::Find((const unsigned char *)va, sec->Misc.VirtualSize, (std::uint32_t)va, &Sig, &words, &returns)) {
      ReturnAt = va + Sig.returnEntry; CodeVa = va; CodeEnd = va + sec->Misc.VirtualSize;
      // the handler table: where the engine stores WORD's handler (mov dword [table + 4 * op], handler)
      for (uintptr_t p = va; p + 10 <= CodeEnd && !HandlerTable; p++)
        if (*(unsigned char *)p == 0xc7 && *(unsigned char *)(p + 1) == 0x05 && *(std::uint32_t *)(p + 6) == (std::uint32_t)(va + Sig.wordEntry))
          HandlerTable = *(std::uint32_t *)(p + 2) - 4 * Sig.op;
      Append = MakeAppend(va + Sig.wordEntry, va + Sig.wordTail, Sig.prologue);
      int calls = 0;
      if (YurisCallSig::Find((const unsigned char *)va, sec->Misc.VirtualSize, (std::uint32_t)va, &Call, &calls)) CallAt = va + Call.after;
      else Msg::Log("YURIS_MESSAGE choices off: %d handlers read the argument tables (want 2)", calls);
      return Append != nullptr;
    }
    Msg::Log("YURIS_MESSAGE off: %d WORD and %d RETURNCODE handlers (want 1 and 1)", words, returns);
  }
  return false;
}
// The real transport is UTF-16LE; only its complete first ASCII `#cfg` line can switch the hook on.
static bool ParseControl(const unsigned char *raw, size_t bytes, int *grants = nullptr) {
  if (bytes < 2) return false;
  size_t at = 0;
  if (raw[0] == 0xff && raw[1] == 0xfe) at = 2; else if (raw[1]) return false;
  std::string line; bool complete = false;
  for (; at + 2 <= bytes; at += 2) {
    unsigned ch = raw[at], high = raw[at + 1];
    if (high) return false;
    if (ch == '\n') { complete = true; break; }
    if (ch == '\r') { complete = at + 4 <= bytes && raw[at + 2] == '\n' && !raw[at + 3]; break; }
    if (ch < 0x20 || ch > 0x7e) return false;
    line += (char)ch;
  }
  if (!complete || line.compare(0, 5, "#cfg ")) return false;
  int names = 0, choices = 0; bool name = false, choice = false, keep = false;
  int keys = 0, logs = 0, hides = 0, places = 0; bool on = false, log = false, hide = false, place = false;
  for (size_t begin = 5; begin < line.size();) {
    while (begin < line.size() && line[begin] == ' ') begin++;
    size_t end = line.find(' ', begin); if (end == std::string::npos) end = line.size();
    std::string token = line.substr(begin, end - begin);
    if (!token.compare(0, 10, "yurisName=")) { names++; name = token == "yurisName=1"; }
    if (!token.compare(0, 12, "yurisChoice=")) { choices++; choice = token == "yurisChoice=1"; }
    if (!token.compare(0, 10, "yurisKeep=")) keep = true;
    if (!token.compare(0, 13, "yurisMessage=")) { keys++; on = token == "yurisMessage=1"; }
    if (!token.compare(0, 13, "yurisBacklog=")) { logs++; log = token == "yurisBacklog=1"; }
    if (!token.compare(0, 13, "yurisLogHide=")) { hides++; hide = token == "yurisLogHide=1"; }
    if (!token.compare(0, 10, "yurisBody=")) { places++; place = token == "yurisBody=1"; }
    begin = end;
  }
  int active = keys == 1 && on ? Body : 0;
  if (active && places == 1 && place) active |= Place; // the places of what the hide blanks: only with the hide
  if (logs == 1 && log) active |= Backlog | (hides == 1 && hide ? HideLog : 0);
  if (names == 1 && name) active |= Name;
  if (choices == 1 && choice) active |= Choice;
  if (active && keep) active = (active & ~HideLog) | Keep;
  if (grants) *grants = active;
  return active != 0;
}
// the version's name plate data: the line "#table yuris ..." anywhere after the first (UTF-16LE, ASCII only)
static YurisNamePlate::Config ParseTable(const unsigned char *raw, size_t bytes) {
  YurisNamePlate::Config c; std::string line; size_t at = bytes >= 2 && raw[0] == 0xff && raw[1] == 0xfe ? 2 : 0;
  for (; at + 2 <= bytes; at += 2) {
    unsigned ch = raw[at], high = raw[at + 1];
    if (high || ch == '\n' || ch == '\r') { if (!high && YurisNamePlate::Parse(line, &c)) return c; line.clear(); continue; }
    if (ch < 0x20 || ch > 0x7e) { line.clear(); continue; }
    line += (char)ch;
  }
  return c;
}
static bool Asked() {
  wchar_t tmp[MAX_PATH]; DWORD n = GetTempPathW(MAX_PATH, tmp); if (!n || n >= MAX_PATH) return false;
  wchar_t path[MAX_PATH + 64]; swprintf_s(path, L"%sMeguLit\\draw\\%lu.txt", tmp, GetCurrentProcessId());
  HANDLE h = CreateFileW(path, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, 0, nullptr);
  if (h == INVALID_HANDLE_VALUE) return false;
  unsigned char raw[2048]; DWORD got = 0; bool ok = ReadFile(h, raw, sizeof raw, &got, nullptr) != FALSE; CloseHandle(h);
  int grants = 0;
  if (!ok || !ParseControl(raw, got, &grants)) return false;
  YurisNamePlate::Config next = ParseTable(raw, got);
  if (memcmp(&next, &Plate, sizeof next)) Plate = next; // the script thread reads it: written only when it changes
  YurisBacklog::Config log = YurisBacklog::FromControl(raw, got);
  YurisBody::Config body = YurisBody::FromControl(raw, got);
  if (!body.on) grants &= ~Place;
  if (memcmp(&body, &BodyTable, sizeof body)) { InterlockedExchange(&BodyReady, 0); BodyTable = body; }
  if (!next.on || !next.separate) grants &= ~Name;
  if (!log.choices) grants &= ~Choice;
  if (!log.rows) grants &= ~(Backlog | HideLog);
  if (!(grants & (Body | Backlog | Name | Choice))) return false;
  InterlockedExchange(&Roles, grants);
  if (memcmp(&log, &Log, sizeof log)) Log = log; // the script thread reads it: written only when it changes
  return true;
}
static bool Install() {
  if (Hooked) return true;
  static bool failed = false;
  if (failed) return false;
  HookParam hp;
  hp.address = ReturnAt;
  hp.type = USING_STRING | NO_CONTEXT | EMBED_ABLE;
  if (Codepage != CP_UTF8) hp.type |= EMBED_DYNA_SJIS;
  hp.codepage = Codepage;
  hp.embed_hook_font = F_TextOutA; // every YU-RIS glyph is drawn with TextOutA (the builds import no other text call)
  hp.text_fun = Text;
  hp.filter_fun = Clean;
  hp.embed_fun = Embed;
  MeguLitEmbedRefused = Refused;
  if (!NewHook(hp, "EmbedYURISMessage")) { failed = true; Msg::Log("YURIS_MESSAGE off: hook failed at %p", (void *)ReturnAt); return false; }
  InterlockedExchange(&Hooked, 1);
  Msg::Log("YURIS_MESSAGE on: RETURNCODE %p WORD op=%u tail=+%x ctx=%x text=+%x len=+%x sizes=+%x count=+%x", (void *)ReturnAt, (unsigned)Sig.op,
           (unsigned)(Sig.wordTail - Sig.wordEntry), (unsigned)Sig.ctxGlobal, Sig.textOff, Sig.lenOff, Sig.sizesOff, Sig.countOff);
  if (CallAt && !CallHooked) {
    HookParam choice;
    choice.address = CallAt;
    choice.type = USING_STRING | USING_SPLIT | NO_CONTEXT;
    choice.codepage = Codepage;
    choice.text_fun = ChoiceText;
    if (NewHook(choice, "YURISChoice")) {
      InterlockedExchange(&CallHooked, 1);
      Msg::Log("YURIS_MESSAGE choices on: GOSUB op=%u at %p types=%x values=%x params=%d", (unsigned)Call.op, (void *)CallAt, (unsigned)Call.typeTable, (unsigned)Call.valueTable, Call.params);
    }
  }
  return true;
}
static void InstallPlate() {
  static bool failed = false;
  if (CgHooked || failed || !HandlerTable || !Call.typeTable) return;
  bool name = Plate.on && (Roles & (Plate.separate ? Name : Body));
  bool rows = (Roles & Backlog) && Log.rows && Call.intTable;
  if (!name && !rows) return;
  unsigned op = name ? Plate.op : (unsigned)Log.cg;
  uintptr_t handler = 0;
  __try { handler = *(std::uint32_t *)(HandlerTable + 4 * op); } __except (EXCEPTION_EXECUTE_HANDLER) { handler = 0; }
  int after = handler >= CodeVa && handler + 0x40 <= CodeEnd ? YurisNamePlate::AfterEval((const unsigned char *)handler, 0x40, op) : -1;
  if (after < 0) { failed = true; Msg::Log("YURIS_MESSAGE CG off: instruction %u has no handler with its argument evaluation (%p)", op, (void *)handler); return; }
  HookParam hp;
  hp.address = handler + after;
  hp.type = USING_STRING | NO_CONTEXT;
  hp.codepage = Codepage;
  hp.text_fun = CgText;
  if (!NewHook(hp, "YURISNamePlate")) { failed = true; Msg::Log("YURIS_MESSAGE name plate off: hook failed at %p", (void *)hp.address); return; }
  InterlockedExchange(&CgOperation, (LONG)op);
  InterlockedExchange(&CgHooked, 1);
  if (name) Msg::Log("YURIS_MESSAGE name plate on: CG op=%u at %p layer=%s file=%u at %d,%d size=%d canvas=%dx%d", Plate.op, (void *)hp.address, Plate.layer, Plate.file, Plate.x, Plate.y, Plate.size, Plate.w, Plate.h);
}
// draw.yurisBody: the two fields of the layer object CG writes its X / Y to, read once from this build's CG handler
static void InstallBody() {
  static unsigned failedFor = ~0u;
  if (BodyReady || BodyOff || !(Roles & Place) || !BodyTable.on || !HandlerTable || !Call.typeTable || failedFor == BodyTable.cg) return;
  uintptr_t handler = 0;
  __try { handler = *(std::uint32_t *)(HandlerTable + 4 * BodyTable.cg); } __except (EXCEPTION_EXECUTE_HANDLER) { handler = 0; }
  int x = 0, y = 0; bool found = false;
  if (handler >= CodeVa && handler < CodeEnd) {
    size_t size = CodeEnd - handler < 0x1000 ? CodeEnd - handler : 0x1000;
    __try { found = YurisBody::Fields((const unsigned char *)handler, size, (std::uint32_t)Call.typeTable, BodyTable, &x, &y); } __except (EXCEPTION_EXECUTE_HANDLER) { found = false; }
  }
  if (!found) { failedFor = BodyTable.cg; Msg::Log("YURIS_MESSAGE CG instruction %u at %p", BodyTable.cg, (void *)handler); LeaveBody("CG does not show where a layer keeps its X / Y"); return; }
  LayerX = x; LayerY = y;
  InterlockedExchange(&BodyReady, 1);
  Msg::Log("YURIS_MESSAGE body on: CG op=%u layer x=+%x y=+%x canvas=%dx%d", BodyTable.cg, (unsigned)x, (unsigned)y, BodyTable.w, BodyTable.h);
}
static DWORD WINAPI Watch(void *) {
  for (;;) {
    bool asked = Asked();
    if (asked && DrawWanted) InterlockedExchange(DrawWanted, 1); // the glyph loop hook goes in with it, for the hide
    InterlockedExchange(&On, asked && Install() ? 1 : 0);
    if (On) { InstallPlate(); InstallBody(); }
    if (!asked) { InterlockedExchange(&Hiding, 0); InterlockedExchange(&LogOpen, 0); }
    Follow();
    ControlWait::Pause(BodyReady ? 200 : 2000); // the hide switched off or on again shows at once where the message can be drawn again
  }
}
// called from Yuris::attach_function; never fails the engine
static void Arm(uintptr_t imageBase, UINT codepage, void (*clean)(TextBuffer *, HookParam *), volatile LONG *drawInstalled, volatile LONG *drawWanted, const unsigned char **drawFrame = nullptr, uintptr_t drawCall = 0, int drawSlot = -1) {
  /* Engine detection runs again when a new bridge connects to this process (enginecontrol.cpp MeguLitRehijack): the old connection took
     every hook out with it. Without this the watcher took them for present: no message came any more, and the glyphs of the last hidden
     message went on being blanked in later ones (euphoria, after the bridge was restarted). The watcher puts them in again */
  if (InterlockedExchange(&Armed, 1)) {
    GiveBack(); InterlockedExchange(&LogOpen, 0); InterlockedExchange(&Leaving, 0); YurisRedraw::Forget();
    InterlockedExchange(&CallHooked, 0); InterlockedExchange(&CgHooked, 0); InterlockedExchange(&Hooked, 0);
    return;
  }
  Codepage = codepage; Clean = clean; DrawInstalled = drawInstalled; DrawWanted = drawWanted; DrawFrame = drawFrame;
  bool found = false;
  __try { found = FindInImage(imageBase); } __except (EXCEPTION_EXECUTE_HANDLER) { found = false; }
  if (!found) return;
  bool again = false;
  __try { again = drawCall >= CodeVa && drawCall < CodeEnd && YurisRedraw::Find((const unsigned char *)CodeVa, CodeEnd - CodeVa, CodeVa, drawCall, drawSlot); } __except (EXCEPTION_EXECUTE_HANDLER) { again = false; }
  YurisRedraw::Hidden = Again;
  if (again) Msg::Log("YURIS_MESSAGE redraw on: blitter %p font=%x layer pixels=+%x size=+%x", (void *)YurisRedraw::Blitter, YurisRedraw::Font, (unsigned)YurisRedraw::Fields.pixels, (unsigned)YurisRedraw::Fields.width);
  else Msg::Log("YURIS_MESSAGE redraw off: the text comes back with the next message");
  HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr); if (t) CloseHandle(t);
}
}
