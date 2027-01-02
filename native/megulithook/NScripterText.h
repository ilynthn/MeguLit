// SPDX-License-Identifier: GPL-3.0-or-later
// NScripter (the original nscr.exe builds): the dialogue stream read where the interpreter shows one piece of a text line,
// and the line left undrawn at its source when MeguLit asks for it (docs/engine-nscripter-embed.md).
//
// Nothing is hooked until this process's control file (%TEMP%\MeguLit\draw\<pid>.txt, core/engine-draw.cjs) says
// nscripterRoles=1..7 or the legacy nscripterText=1 (off in the kernel). The routines are found by
// structure (NScripterTextSig.h); a build whose text routine is not found exactly once is left alone.
//
// Hooks, once asked for:
//    nscripterPlaced=1 (draw.engineBody, for a game nobody calibrated): a piece is left undrawn only when its place on the game's
//    canvas can be read, and each character left out is reported at its own cell (NScripterBody.h); vertical text, a piece with a
//    character the reader cannot draw and a build whose pen was not found stay the game's.
//  - the text routine's entry: the stream "NScripter" (scenario role, writable). Its text is the piece without the commands
//    of a text line (@ \ !w #rrggbb ...) and without ruby readings.
//  - the bridge's answer for a piece. Blanks (hide the original): the routine's glyph draws get a TextOutA that draws
//    nothing, for this piece only. The piece itself is left as it is, so click waits, page breaks, text speed and the log
//    (lookback, getlog) work on the game's own text. Any other answer (the line unchanged: a fast-forward, a label, the
//    user showing the game's text; or a translation) leaves the piece to the game, drawn as it is: the piece is never
//    rewritten, so no build's code page and no length can break its click waits or page breaks.
//  - the ruby routine, when the text routine calls it for a hidden piece: its one TextOutA draws nothing either. The
//    lookback calls the same routine from elsewhere and is never touched.
//  - the choices of select / selgosub / selnum, when the build's choice routines are found too: while the reader hides the
//    game's text (nscripterHide=1), the choice routine draws blanks of the same length (its hit areas are counted in
//    characters, so they stay) and each option is reported with its place on the game's canvas as a row of the engine-neutral
//    channel, "ToMe_ENGINE_TEXT engine=nscripter ev=text role=choice id=s<menu>.<index> x= y= size= canvas=WxH hidden= text=",
//    and "ev=gone" for each when the routine returns (core/engine-text-rows.cjs draws them). An option the game drew itself is
//    reported hidden=0 and never drawn a second time. The right-click menu runs the same routine, also from within a choice: its
//    entries are the game's own, and each run is kept by itself until it returns.
// Switched off again (key gone, control file gone), the hooks stay and pass everything through. What was left out of the page on
// screen is given back within a quarter second (NScripterGive.h), in every game whose pen is found. The host gone removes every
// hook (main.cc): the page is given back the same way, the next host gets the hooks again, and what it never heard of stays given
// back until the page turns.
#pragma once
#include "ControlWait.h"
#include "NScripterTextSig.h"
#ifndef _WIN64
#include "NScripterLog.h"
#include "NScripterWindow.h"
#include "NScripterGive.h"
#include "NScripterBody.h"
#endif
namespace NScripterText
{
#ifdef _WIN64
  inline void Arm() {}
#else
  constexpr size_t MaxPiece = 3000; // the routine copies a piece into 3000 bytes of its own
  inline NScripterTextSig::Found F;
  inline uint32_t Base = 0;
  inline uint32_t Rva(uint32_t va) { return va ? va - Base : 0; } // 0 stays 0: this build has no such routine or flag
  inline volatile LONG Started = 0, On = 0, LogRead = 0, ChoiceOn = 0, Hidden = 0, RubyHidden = 0, SourceHide = 0, PlacedOnly = 0;
  inline volatile bool Placed = false; // this piece's place was reported
  inline long NotDrawn = 0;
  inline DWORD Said = 0;
  inline NScripterTextSig::Choice C;
  inline NScripterWindow::Flags W;     // whether the game's text window is on screen
  inline bool HasChoice = false;
  constexpr int MaxOptions = 16, MaxOption = 120; // bytes of one option; a longer menu is left to the game
  struct Menu
  {
    bool open; int n; long id;
    const char *texts[MaxOptions]; char blank[MaxOptions][MaxOption + 2];
    struct Row { bool shown, blanked; NScripterTextSig::Box box; int w, h; } rows[MaxOptions];
  };
  // The routine runs again inside itself: a right click on a choice opens the game's menu from its waiting loop. Every run has its own
  // options and its own return address, found again by where that address stood on the stack
  struct Run { uintptr_t slot, back; Menu menu; };
  constexpr int MaxRuns = 8;
  inline Run Runs[MaxRuns]; inline int RunCount = 0; // the game's thread only
  inline volatile LONG Offered = 0;    // options the reader draws
  inline long MenuSeq = 0;
  inline const char *ChoiceWhy = "";

  // ---- the page on screen that was left out ----
  inline SRWLOCK PageLock = SRWLOCK_INIT;
  inline NScripterGive::Page Page;     // under PageLock
  inline HWND PageWindow = nullptr;    // under PageLock
  inline COLORREF Ink = RGB(255, 255, 255), Inks[MaxPiece / 2]; // the game's thread only
  inline NScripterBody::Line Line;     // under PageLock: the piece that is being drawn
  inline long Pieces = 0, Told = 0;    // under PageLock: Told = the last piece of this page the reader heard of
  inline int Orphans = 0;              // under PageLock: the first marks of the page, left out for a host that is gone
  inline void Say(const char *record) { Msg::Log("%s", record); }
  inline int Int(uint32_t a) { return *(volatile const int *)(uintptr_t)a; }
  inline volatile LONG Raised = 0;     // this piece stands at the bottom of its rows (Found::raise)
  inline void Raise(hook_context *, HookParam *, TextBuffer *, uintptr_t *) { InterlockedExchange(&Raised, 1); }
  inline bool Place(int *x, int *y)
  {
    const auto &p = F.pen;
    __try
    {
      *x = Int(p.col) * Int(p.pitchX) + Int(p.originX);
      *y = Int(p.row) * Int(p.pitchY) + Int(p.originY);
      if (InterlockedCompareExchange(&Raised, 0, 0)) *y += Int(p.pitchY) - Int(p.fontH);
      return true;
    }
    __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
  }
  // the interpreter puts column and row back to 0 when it clears the text
  inline bool PageStart()
  {
    __try { return !Int(F.pen.col) && !Int(F.pen.row); }
    __except (EXCEPTION_EXECUTE_HANDLER) { return true; }
  }
  // the game took its text window away: a menu, its backlog, save and load, a picture effect, the player hiding it
  inline bool Lookback()
  {
    __try { return W.lookback && Int(W.lookback); }
    __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
  }
  // The right-click menu and the pages it opens: only for the games whose page MeguLit places from here
  inline bool Menus()
  {
    __try { return W.menu && InterlockedCompareExchange(&PlacedOnly, 0, 0) && Int(W.menu); }
    __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
  }
  // a screen of the interpreter's own, which says itself that it runs
  inline bool Own() { return Lookback() || Menus(); }
  inline bool Away()
  {
    __try { return Own() || (W.shown && !Int(W.shown)) || (W.hidden && Int(W.hidden)); }
    __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
  }
  // The page MeguLit draws leaves with the window and comes back with it (ToMe_DRAWRUN window=0|1, core/engine-body.cjs). Away is said
  // for a page the reader has, whose window stood, and on the second look: the game takes the window down and puts it up again within
  // one picture change. The built-in backlog and the menu say themselves that they run: the page leaves at the first look.
  // 2027-01-02 (ほたるゆき（萤雪）): before another picture the game clears its page first, then takes the window down. The reader keeps a cleared page for
  // the next one a moment, so the old page stood on the bare picture: window=2 says that its window went too. Once for a cleared page.
  inline bool Stood = false, WindowSaid = true, Left = false; inline int Looks = 0; // under PageLock
  inline void Follow(bool away)
  {
    if (!away) { Stood = true; Looks = 0; }
    const bool cleared = away && Left && !Told && !InterlockedCompareExchange(&Offered, 0, 0); // options standing leave by window=0
    if (cleared && Stood && Looks) { Left = false; Say("ToMe_DRAWRUN engine=nscripter window=2"); }
    const bool say = away ? WindowSaid && Stood && (Told || InterlockedCompareExchange(&Offered, 0, 0)) && (++Looks > 1 || Own()) : !WindowSaid;
    if (cleared && Left) Looks++;
    if (!say) return;
    WindowSaid = !away;
    Say(away ? "ToMe_DRAWRUN engine=nscripter window=0" : "ToMe_DRAWRUN engine=nscripter window=1");
  }
  // The options on screen leave for the built-in backlog and the menu too, and come back with its end. Not with the window: on many choices the game
  // has none up. (The game's thread stands in their loop meanwhile, so the options are kept here for the watcher.)
  inline long OptionsOf = 0; inline unsigned OptionRows = 0; inline bool OptionsAway = false; // under PageLock: a menu and its rows (bits)
  inline void FollowOptions(bool away)
  {
    if (!OptionRows || away == OptionsAway) return;
    OptionsAway = away;
    for (int i = 0; i < MaxOptions; i++)
      if (OptionRows >> i & 1) { char s[80]; sprintf_s(s, "ToMe_ENGINE_TEXT engine=nscripter ev=show id=s%ld.%d value=%d", OptionsOf % 100000, i, away ? 0 : 1); Say(s); }
  }
  inline void OptionShown(long menu, int i, bool shown)
  {
    AcquireSRWLockExclusive(&PageLock);
    if (OptionsOf != menu && shown) { OptionsOf = menu; OptionRows = 0; OptionsAway = false; }
    if (OptionsOf == menu) OptionRows = shown ? OptionRows | 1u << i : OptionRows & ~(1u << i);
    ReleaseSRWLockExclusive(&PageLock);
  }
  // under PageLock: the piece in full, for the reader
  inline void TellWhole() { if (InterlockedCompareExchange(&PlacedOnly, 0, 0) && Line.Whole(Say)) Told = Line.id; }
  // under PageLock: the page was cleared
  inline void PageGone()
  {
    TellWhole();
    if (Told) { char s[64]; sprintf_s(s, "ToMe_DRAWRUN engine=nscripter cleared=%ld", Told); Say(s); Left = true; Looks = 0; }
    Told = 0; Orphans = 0; Line.next = 0;
    Page.Drop();
  }
  // 2027-01-02 the font of the dialogue, before its first character. The font probe counts what GDI draws, and a hidden character is not drawn: it
  // knew the title menu's weight, or nothing, until the game drew its backlog, and the reader's letters turned bold in the middle of a game
  inline void TellFont(HDC dc)
  {
    static wchar_t face[LF_FACESIZE + 1] = {}; static LONG weight = 0, height = 0; // what was said, under PageLock
    LOGFONTA lf = {}; wchar_t now[LF_FACESIZE + 1] = {};
    // the face Windows took, not the one the script names: that one may not be on this PC (S03), or be no name at all (S04: "/")
    if (!GetObjectA(GetCurrentObject(dc, OBJ_FONT), sizeof lf, &lf) || GetTextFaceW(dc, LF_FACESIZE, now) <= 0 || !now[0]) return;
    if (lf.lfWeight == weight && lf.lfHeight == height && !wcscmp(now, face)) return;
    wcscpy_s(face, now); weight = lf.lfWeight; height = lf.lfHeight;
    char s[300];
    sprintf_s(s, "ToMe_DRAWRUN engine=nscripter font=%ld size=%ld face=%s", weight ? weight : 400, labs(height), NScripterBody::Utf8(face, (int)wcslen(face)).c_str());
    Say(s);
  }
  // one character of a hidden piece the game would have drawn now, at the pen
  inline void Keep(HDC dc, LPCSTR text, int n)
  {
    if (!Placed || !text) return;
    int x, y;
    if (!Place(&x, &y)) return;
    AcquireSRWLockExclusive(&PageLock);
    Page.Font(dc);
    if (InterlockedCompareExchange(&PlacedOnly, 0, 0)) TellFont(dc);
    const int i = Line.Draw(text, n, x, y);
    Page.Add(text, n, x, y, i >= 0 ? Line.chars[i].ink : Ink);
    if (i >= 0 && InterlockedCompareExchange(&PlacedOnly, 0, 0))
    {
      Line.Type(i, Say);
      Told = Line.id; Left = false;
      if (Line.Done()) TellWhole();
    }
    ReleaseSRWLockExclusive(&PageLock);
  }
  // the watcher, between two pieces: a cleared page leaves the reader at once, not with the next piece. A page of one character at the
  // first cell looks the same until the pen has moved on: it has to stay so for a while
  inline void Turned()
  {
    static DWORD still = 0; // since when it looks cleared
    AcquireSRWLockExclusive(&PageLock);
    int last = Page.count - 1, x = 0, y = 0;
    while (last >= 0 && Page.marks[last].id) last--;
    if (last < 0 || !F.pen.pitchX || !PageStart() || !Place(&x, &y)) still = 0;
    else if (Page.marks[last].x != x || Page.marks[last].y != y || (still && (int)(GetTickCount() - still) > 250)) { still = 0; PageGone(); }
    else if (!still) still = GetTickCount() | 1;
    // Going away the options leave first, coming back the page does: while options stand the reader keeps its window up for them, and it
    // puts the line back up when they go. A choice under the backlog left its line over the backlog's page.
    const bool own = Own();
    if (own) FollowOptions(true);
    if (F.pen.pitchX) Follow(Away());
    if (!own) FollowOptions(false);
    ReleaseSRWLockExclusive(&PageLock);
  }

  // the TextOutA the glyph draws of a hidden piece get
  inline BOOL WINAPI NoTextOut(HDC dc, int, int, LPCSTR text, int n) { Keep(dc, text, n); return TRUE; }

  // the piece at the text routine's entry, copied: on the stack after the return address, in ecx in a link-time optimized build
  inline size_t PieceOf(hook_context *s, uint8_t (&copy)[MaxPiece])
  {
    __try
    {
      auto piece = (const char *)(F.pieceInEcx ? s->ecx : s->stack[1]);
      const size_t n = piece ? strnlen(piece, MaxPiece) : 0;
      if (!n || n >= MaxPiece) return 0;
      memcpy(copy, piece, n);
      return n;
    }
    __except (EXCEPTION_EXECUTE_HANDLER) { return 0; }
  }
  // Where this piece starts on the game's canvas, before its text goes out (core/hook-native.cjs makes it the reader's place
  // for the line: nscripter_adv_v1, canvas pixels with the canvas size). Horizontal text only; anything implausible says nothing.
  inline long PosLine = 0;
  inline int CanvasHeight(int w, int h)
  {
    HWND window = GetActiveWindow();
    RECT client;
    if (!window || !GetMenu(window) || !GetClientRect(window, &client)) return h;
    return NScripterTextSig::VisibleHeight(w, h, client.right, client.bottom, GetSystemMetrics(SM_CYMENU));
  }
  inline bool Position(long chars, const uint8_t *piece, size_t n)
  {
    const auto &p = F.pen;
    if (!p.pitchX) return false;
    __try
    {
      if (p.tate && Int(p.tate)) return false;
      if (F.grow && Int(F.grow) && InterlockedCompareExchange(&PlacedOnly, 0, 0)) return false; // rows of another height: the game keeps its text
      const int w = Int(p.canvasW), h = CanvasHeight(w, Int(p.canvasH)), px = Int(p.pitchX), py = Int(p.pitchY), size = Int(p.fontH);
      const int x = Int(p.col) * px + Int(p.originX), y = Int(p.row) * py + Int(p.originY);
      if (w < 320 || w > 8192 || h < 240 || h > 8192 || px <= 0 || py <= 0 || size <= 0 || size > 256 || x < 0 || y < 0 || x >= w || y >= h) return false;
      const long right = x + chars * px;
      Msg::Log("ToMe_NSCRIPTER_POS line=%ld x0=%d y0=%d x1=%ld y1=%d size=%d n=%ld canvas=%dx%d", ++PosLine, x, y, right < w ? right : (long)w, y + py, size, chars, w, h);
      HWND window = GetActiveWindow();
      if (!window) window = NScripterGive::WindowOfThread();
      NScripterTextSig::Tok tok[1024];
      const int tokens = NScripterTextSig::Tokens(piece, n, tok, 1024, F.command);
      NScripterGive::Inks(piece, tok, tokens, &Ink, Inks, MaxPiece / 2);
      AcquireSRWLockExclusive(&PageLock);
      Page.w = w; Page.h = Int(p.canvasH); Page.cell = size;
      PageWindow = window;
      const bool readable = Line.Begin(++Pieces, piece, tok, tokens, Inks, {w, h, size, px});
      ReleaseSRWLockExclusive(&PageLock);
      return readable || !InterlockedCompareExchange(&PlacedOnly, 0, 0);
    }
    __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
  }
  inline void Count(long chars)
  {
    NotDrawn += chars;
    const DWORD now = GetTickCount();
    if (!Said || now - Said >= 1000) { Said = now ? now : 1; Msg::Log("ToMe_NSCRIPTER hidden pieces: about %ld characters not drawn", NotDrawn); }
  }
  // the piece may be left undrawn: the reader has its place, or the profile lets it go without one (a calibrated game, whose
  // place is the player's or the seed's)
  inline bool MayHide() { return (Placed && host_connected) || !InterlockedCompareExchange(&PlacedOnly, 0, 0); }
  // entry of show(this, piece, noWait)
  inline void Show(hook_context *s, HookParam *, TextBuffer *buffer, uintptr_t *role)
  {
    InterlockedExchange(&Hidden, 0);
    Placed = false;
    const bool body = InterlockedCompareExchange(&On, 0, 0) != 0;
    if (!body && !InterlockedCompareExchange(&LogRead, 0, 0)) return;
    uint8_t piece[MaxPiece], text[MaxPiece];
    const size_t n = PieceOf(s, piece);
    if (!n) return;
    const size_t t = NScripterTextSig::TextOf(piece, n, text, sizeof text, F.command);
    if (!t || NScripterTextSig::Blank(text, t)) return;
    // the reader is hiding: this piece is not drawn, whatever stream the bridge has selected yet (the first piece of a process makes
    // the stream and is never waited for); a translation the bridge writes back is drawn again (Answer)
    // History on its own still needs a real scenario stream. Only the
    // dialogue grant may withdraw the glyphs and ask for placement.
    if (body)
    {
      AcquireSRWLockExclusive(&PageLock);
      TellWhole(); // the piece before, when the game went on without its last characters
      if (F.pen.pitchX && PageStart()) PageGone();
      Follow(false); Stood = false; // a piece is shown: the game puts its window up for it now
      ReleaseSRWLockExclusive(&PageLock);
      InterlockedExchange(&Raised, 0);
      Placed = Position((long)(t / 2), piece, n);
      if (InterlockedCompareExchange(&SourceHide, 0, 0) && MayHide()) { InterlockedExchange(&Hidden, 1); Count((long)(t / 2)); }
    }
    buffer->from(std::string((const char *)text, t));
    *role = Engine::ScenarioRole;
  }
  inline void Answer(hook_context *s, TextBuffer buffer, HookParam *)
  {
    if (!InterlockedCompareExchange(&On, 0, 0)) return;
    // An in-flight blank reply must not re-enable hiding after the user
    // showed the original or started measuring it.
    if (!InterlockedCompareExchange(&SourceHide, 0, 0))
    {
      InterlockedExchange(&Hidden, 0);
      return;
    }
    uint8_t piece[MaxPiece];
    const size_t n = PieceOf(s, piece);
    if (!n) return;
    if (NScripterTextSig::Blank(buffer.data, buffer.size) && MayHide())
    {
      if (!InterlockedExchange(&Hidden, 1)) Count((long)(n / 2));
      return;
    }
    // anything but blanks: the bridge leaves this line to the game (or asks it to draw a translation, which this hook does not
    // write): the game draws its own piece, also when the reader had asked for every piece to be hidden
    InterlockedExchange(&Hidden, 0);
  }
  // at one of the text routine's uses of TextOutA. Right after `mov r32,[TextOutA]`: the register the glyph draws call through;
  // at a direct `call [TextOutA]`: [esp] hdc, x, y, string, length
  template <int I> inline void Glyph(hook_context *s, HookParam *, TextBuffer *, uintptr_t *)
  {
    if (!InterlockedCompareExchange(&Hidden, 0, 0)) return;
    const uintptr_t stub = (uintptr_t)&NoTextOut;
    switch (F.draw[I].reg)
    {
    case -1: Keep((HDC)s->stack[0], (LPCSTR)s->stack[3], (int)s->stack[4]); s->stack[4] = 0; break;
    case 0: s->eax = stub; break;
    case 1: s->ecx = stub; break;
    case 2: s->edx = stub; break;
    case 3: s->ebx = stub; break;
    case 5: s->ebp = stub; break;
    case 6: s->esi = stub; break;
    case 7: s->edi = stub; break;
    }
  }
  // entry of the ruby routine: hidden only when the text routine calls it for a hidden piece
  inline void Ruby(hook_context *s, HookParam *, TextBuffer *, uintptr_t *)
  {
    const uintptr_t from = s->stack[0];
    InterlockedExchange(&RubyHidden, InterlockedCompareExchange(&Hidden, 0, 0) && from >= F.show && from < F.end);
  }
  // at the ruby routine's `call [TextOutA]`: [esp] hdc, x, y, string, length
  inline void RubyGlyph(hook_context *s, HookParam *, TextBuffer *, uintptr_t *)
  {
    if (InterlockedCompareExchange(&RubyHidden, 0, 0)) s->stack[4] = 0;
  }

  inline std::string Utf8(const char *text, int bytes)
  {
    const int n = MultiByteToWideChar(932, MB_ERR_INVALID_CHARS, text, bytes, nullptr, 0);
    if (n <= 0) return {};
    std::wstring w(n, L'\0');
    MultiByteToWideChar(932, 0, text, bytes, &w[0], n);
    const int m = WideCharToMultiByte(CP_UTF8, 0, w.data(), n, nullptr, 0, nullptr, nullptr);
    std::string out(m, '\0');
    if (m) WideCharToMultiByte(CP_UTF8, 0, w.data(), n, &out[0], m, nullptr, nullptr);
    return out;
  }
  inline NScripterLog::Sites LogSites = {};
  // A single grant snapshot avoids pairing the previous page's permission
  // with a new sprite number. Zero disables observation. Sprites are 0..999.
  constexpr LONG LogHide = 0x400;
  inline volatile LONG LogGrant = 0;
  inline int LogId = -1, LogRows = 0;
  inline bool LogShown = false;
  inline NScripterLog::Page LogPage = {};
  inline void LogVisibility(bool show)
  {
    if (LogShown == show) return;
    LogShown = show;
    Msg::Log(show ? "ToMe_ENGINE_LOG engine=nscripter ev=open" : "ToMe_ENGINE_LOG engine=nscripter ev=close");
    for (int i = 0; i < LogRows; i++)
      Msg::Log("ToMe_ENGINE_TEXT engine=nscripter ev=show id=b%d.%d value=%d", LogId, i, show ? 1 : 0);
  }
  inline void DropLogRows()
  {
    for (int i = 0; i < LogRows; i++)
      Msg::Log("ToMe_ENGINE_TEXT engine=nscripter ev=gone id=b%d.%d", LogId, i);
    LogRows = 0;
  }
  inline void LogClear(hook_context *s, HookParam *, TextBuffer *, uintptr_t *)
  {
    if (LogId < 0 || ((int)s->eax != LogId && (int)s->eax != -1)) return;
    DropLogRows();
    LogVisibility(false);
    LogId = -1;
  }
  inline void LogShow(hook_context *s, HookParam *, TextBuffer *, uintptr_t *)
  {
    if (LogId >= 0 && (int)s->esi == LogId) LogVisibility(s->eax != 0);
  }
  inline void LogDraw(hook_context *s, HookParam *, TextBuffer *, uintptr_t *)
  {
    if (s->stack[0] != LogSites.caller) return;
    const LONG grant = InterlockedCompareExchange(&LogGrant, 0, 0);
    const int id = (int)s->stack[2];
    if (id < 0 || id >= 1000 || (id != LogId && id + 1 != (grant & ~LogHide))) return;
    // A new page replaces the previous sprite without a csp in between.
    // Report its lifetime even on pages left entirely to the interpreter.
    DropLogRows();
    LogId = id;
    LogVisibility(true);
    if (grant != ((id + 1) | LogHide)) return;
    const auto &p = F.pen;
    const auto &l = LogSites;
    const char *text = (const char *)s->stack[1];
    if (!text || Int(p.tate)) return;
    const int w = Int(p.canvasW), h = CanvasHeight(w, Int(p.canvasH));
    NScripterLog::Grid g = {Int(l.x + id * 4), Int(l.y + id * 4), Int(p.pitchX), Int(p.pitchY),
                                 Int(l.fontW), Int(p.fontH), Int(l.cols), Int(l.lines), w, h};
    if (*(const uint8_t *)(uintptr_t)l.noWrapRules != 1)
    {
      g.noStart = (const char *)(uintptr_t)l.noStart;
      g.noEnd = (const char *)(uintptr_t)l.noEnd;
    }
    if (!NScripterLog::Layout(g, text, (int)strnlen(text, NScripterLog::MaxBytes + 1), LogPage)) return;
    std::string labels[NScripterLog::MaxRows];
    for (int i = 0; i < LogPage.count; i++)
    {
      const auto &r = LogPage.rows[i];
      labels[i] = Utf8(text + r.start, r.bytes);
      if (labels[i].empty()) return;
    }
    if (grant != InterlockedCompareExchange(&LogGrant, 0, 0)) return;
    for (int i = 0; i < LogPage.count; i++)
      Msg::Log("ToMe_ENGINE_TEXT engine=nscripter ev=text role=log id=b%d.%d x=%d y=%d size=%d canvas=%dx%d hidden=1 text=%s",
               id, i, g.x, LogPage.rows[i].y, g.pitchX, w, h, labels[i].c_str());
    LogRows = LogPage.count;
    s->stack[1] = (uintptr_t)LogPage.blank;
  }
  static void SelectLeave();
  inline bool OptionAt(const char **texts, int i, const char **text, size_t *len)
  {
    __try
    {
      *text = texts[i];
      *len = *text ? strnlen(*text, MaxOption + 1) : 0;
      return *len != 0;
    }
    __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
  }
  // whether select was called for a choice of the script (NScripterTextSig::ScriptCall) and not for the right-click menu
  inline bool ForScript(uintptr_t back)
  {
    if (!F.pen.pitchX) return !RunCount; // this build's cursor is not known: a menu inside a choice is still told apart
    __try { return NScripterTextSig::ScriptCall((const uint8_t *)back, F.pen); }
    __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
  }
  // the options of one run leave the screen
  inline void EndRun(const Menu &m)
  {
    if (!m.open) return;
    for (int i = 0; i < m.n; i++) if (m.rows[i].shown) Msg::Log("ToMe_ENGINE_TEXT engine=nscripter ev=gone id=s%ld.%d", m.id % 100000, i);
    InterlockedExchange(&Offered, 0);
    AcquireSRWLockExclusive(&PageLock);
    Page.DropMenu(m.id);
    if (OptionsOf == m.id) OptionRows = 0;
    ReleaseSRWLockExclusive(&PageLock);
  }
  // false: these options are left to the game
  inline bool Options(hook_context *s, Menu &m)
  {
    m = {};
    if (!InterlockedCompareExchange(&ChoiceOn, 0, 0) || !ForScript(s->stack[0])) return false;
    const int own = C.registers ? 1 : 0;
    const int n = (int)s->stack[1 + own];
    auto texts = (const char **)s->stack[4 + own];
    if (n < 1 || n > MaxOptions || !texts) return false;
    for (int i = 0; i < n; i++)
    {
      const char *text = nullptr; size_t len = 0;
      if (!OptionAt(texts, i, &text, &len)) return false;
      if (!len || len > MaxOption || (len & 1)) return false; // an option is two-byte characters; anything else is left to the game
      if (!NScripterTextSig::WholeCells(text, len)) return false;
      m.texts[i] = text;
      for (size_t k = 0; k < len; k += 2) { m.blank[i][k] = (char)0x81; m.blank[i][k + 1] = (char)0x40; }
      m.blank[i][len] = 0;
    }
    m.n = n;
    m.id = ++MenuSeq;
    return m.open = true;
  }
  // entry of select(this, count, x, y, texts): [esp] return address, [esp+4] count, [esp+16] the options; a link-time
  // optimized build has this on the stack too, before them
  inline void SelectEnter(hook_context *s, HookParam *, TextBuffer *, uintptr_t *)
  {
    const uintptr_t slot = (uintptr_t)&s->stack[0];
    // a run whose place on the stack is free again never returned (the game threw its way out)
    while (RunCount && Runs[RunCount - 1].slot <= slot) EndRun(Runs[--RunCount].menu);
    if (RunCount == MaxRuns) return;
    Run &run = Runs[RunCount];
    // the game's own menu inside a choice is followed too, so that its cells are not looked for among the options of that choice
    if (!Options(s, run.menu) && !RunCount) return;
    run.slot = slot;
    run.back = s->stack[0];
    RunCount++;
    s->stack[0] = (uintptr_t)&SelectLeave;
  }
  inline bool CellOf(hook_context *s, int *x, int *y)
  {
    __try
    {
      *x = *(const int *)s->stack[2];
      *y = *(const int *)(C.registers ? s->ecx : s->stack[3]);
      return true;
    }
    __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
  }
  inline void KeepOption(long menu, int i, const char *text, int bytes, const NScripterTextSig::Box &b, int w)
  {
    HWND window = NScripterGive::WindowOfThread();
    AcquireSRWLockExclusive(&PageLock);
    if (!Page.w && F.pen.fontH) { Page.w = w; Page.h = Int(C.screenH); Page.cell = Int(F.pen.fontH); PageWindow = window; } // a menu before any text
    bool has = false;
    for (int k = 0; k < Page.count && !has; k++) has = Page.marks[k].id == i + 1 && Page.marks[k].menu == menu;
    if (!has) for (int k = 0; k + 1 < bytes; k += 2) Page.Add(text + k, 2, b.x + b.w * k / bytes, b.y, RGB(255, 255, 255), i + 1, menu);
    ReleaseSRWLockExclusive(&PageLock);
  }
  // entry of cell(this, text, int *x, int *y, colour), called by select for an option (first draw and every highlight)
  inline void CellEnter(hook_context *s, HookParam *, TextBuffer *, uintptr_t *)
  {
    if (!RunCount || !Runs[RunCount - 1].menu.open) return;
    Menu &M = Runs[RunCount - 1].menu;
    const uintptr_t from = s->stack[0];
    if (from < C.select || from >= C.selectEnd) return;
    const char *text = (const char *)s->stack[1];
    int i = 0;
    while (i < M.n && M.texts[i] != text) i++;
    if (i == M.n) return;
    const bool hide = InterlockedCompareExchange(&ChoiceOn, 0, 0) && InterlockedCompareExchange(&SourceHide, 0, 0);
    auto &row = M.rows[i];
    const int w = Int(C.canvasW), h = CanvasHeight(w, Int(C.screenH));
    const int bytes = (int)strlen(text);
    int cx = 0, cy = 0;
    if (!CellOf(s, &cx, &cy)) return;
    const auto b = NScripterTextSig::OptionBox(cx, cy, bytes, Int(C.pitchX), Int(C.originX), Int(C.pitchY), Int(C.originY));
    // Never blank a label the reader cannot place. A bad label must not
    // change the draw decision for the other labels on a highlight redraw.
    if (!NScripterTextSig::Fits(b, w, h))
    {
      if (row.shown) Msg::Log("ToMe_ENGINE_TEXT engine=nscripter ev=gone id=s%ld.%d", M.id % 100000, i);
      row = {};
      OptionShown(M.id, i, false);
      return;
    }
    if (!row.shown || row.blanked != hide || row.w != w || row.h != h ||
        b.x != row.box.x || b.y != row.box.y || b.w != row.box.w || b.h != row.box.h)
    {
      const auto label = Utf8(text, bytes);
      if (label.empty()) return;
      row = {true, hide, b, w, h};
      // one character a cell: the row's size is the grid's horizontal pitch, so the reader's boxes cover the option's cells
      Msg::Log("ToMe_ENGINE_TEXT engine=nscripter ev=text role=choice id=s%ld.%d x=%d y=%d size=%d canvas=%dx%d hidden=%d text=%s", M.id % 100000, i, b.x, b.y, b.w / (bytes / 2), w, h, hide ? 1 : 0, label.c_str());
      OptionShown(M.id, i, true);
    }
    if (hide) { InterlockedExchange(&Offered, 1); KeepOption(M.id, i, text, bytes, b, w); s->stack[1] = (uintptr_t)M.blank[i]; }
  }
  // select returned (through SelectLeave) and took its arguments off the stack, which is at `top` now. -> where its caller goes on.
  // It is the outermost run below `top`; one inside it that never returned ends with it
  inline uintptr_t __cdecl SelectLeft(uintptr_t top)
  {
    uintptr_t back = 0;
    while (RunCount && Runs[RunCount - 1].slot < top) { back = Runs[--RunCount].back; EndRun(Runs[RunCount].menu); }
    return back;
  }
  static __declspec(naked) void SelectLeave()
  {
    __asm {
      push eax // room for the address
      pushfd
      pushad
      lea eax, [esp + 40]
      push eax
      call SelectLeft
      add esp, 4
      mov [esp + 36], eax
      popad
      popfd
      ret
    }
  }

  inline bool ReadControl(bool *on, NScripterTextSig::Pin *pin, bool *hide, unsigned *roles, bool *placed)
  {
    wchar_t tmp[MAX_PATH], file[MAX_PATH + 64];
    const DWORD n = GetTempPathW(MAX_PATH, tmp);
    if (!n || n >= MAX_PATH) return false;
    swprintf_s(file, L"%sMeguLit\\draw\\%lu.txt", tmp, GetCurrentProcessId());
    HANDLE h = CreateFileW(file, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, 0, nullptr);
    if (h == INVALID_HANDLE_VALUE) return false;
    static uint8_t bytes[8192]; // the #cfg line and the #table lines come first; the replacement entries after them are not read
    DWORD got = 0;
    const bool ok = ReadFile(h, bytes, sizeof bytes, &got, nullptr) != FALSE;
    CloseHandle(h);
    return ok && NScripterTextSig::Control(bytes, got, on, pin, hide, roles, placed);
  }
  inline bool Install()
  {
    HookParam show;
    show.address = F.show;
    show.type = USING_STRING | EMBED_ABLE | NO_CONTEXT;
    show.text_fun = Show;
    show.embed_fun = Answer;
    HookParam glyph;
    glyph.type = USING_STRING | NO_CONTEXT;
    static decltype(glyph.text_fun) const at[NScripterTextSig::MaxDraws] = {Glyph<0>, Glyph<1>, Glyph<2>, Glyph<3>, Glyph<4>, Glyph<5>, Glyph<6>, Glyph<7>};
    // all or none: a hook that stayed alone would leave a build half taken over
    uint64_t in[NScripterTextSig::MaxDraws + 4]; int count = 0;
    auto hook = [&](HookParam &p, const char *name) { if (!NewHook(p, name)) return false; in[count++] = p.address; return true; };
    auto undo = [&] { while (count) RemoveHook(in[--count], 0); return false; };
    HookParam ruby = glyph, rubyGlyph = glyph;
    ruby.address = F.ruby;
    ruby.text_fun = Ruby;
    rubyGlyph.address = F.rubyGlyph;
    rubyGlyph.text_fun = RubyGlyph;
    // the draw hooks first: the stream never answers for a piece whose draws could not be left out
    for (int i = 0; i < F.draws; i++)
    {
      glyph.address = F.draw[i].at;
      glyph.text_fun = at[i];
      if (!hook(glyph, "NScripterGlyph")) return undo();
    }
    if (F.ruby && !(hook(ruby, "NScripterRuby") && hook(rubyGlyph, "NScripterRubyGlyph"))) return undo();
    HookParam raise = glyph;
    raise.address = F.raise;
    raise.text_fun = Raise;
    if (F.raise && !hook(raise, "NScripterRaise")) return undo();
    if (!hook(show, "NScripter")) return undo();
    if (HasChoice)
    {
      HookParam cell = glyph, select = glyph;
      cell.address = C.cell;
      cell.text_fun = CellEnter;
      select.address = C.select;
      select.text_fun = SelectEnter;
      // the cell hook first: a menu is only opened when its options can be blanked and placed
      const bool one = NewHook(cell, "NScripterCell");
      HasChoice = one && NewHook(select, "NScripterSelect");
      if (one && !HasChoice) RemoveHook(cell.address, 0);
      if (!HasChoice) Msg::Log("ToMe_NSCRIPTER choices off: hooks not installed");
    }
    return true;
  }
  inline bool InstallLog()
  {
    HookParam clear;
    clear.address = LogSites.clear;
    clear.type = USING_STRING | NO_CONTEXT;
    clear.text_fun = LogClear;
    HookParam visible = clear, draw = clear;
    visible.address = LogSites.visibility;
    visible.text_fun = LogShow;
    draw.address = LogSites.draw;
    draw.text_fun = LogDraw;
    return NewHook(clear, "NScripterCsp") && NewHook(visible, "NScripterVsp") && NewHook(draw, "NScripterLogsp");
  }
  // the drawing thread: `back` = the game's text is to be seen
  inline bool GiveBack(bool back)
  {
    static bool given = false;
    static NScripterGive::Seen seen;
    static NScripterGive::Page page;
    static NScripterGive::Pen pen;
    pen.smooth = PlacedOnly != 0;
    static int drawn = 0, painted = 0;
    RECT client;
    AcquireSRWLockShared(&PageLock);
    HWND window = PageWindow;
    page.Take(Page);
    ReleaseSRWLockShared(&PageLock);
    // without PageLock: the game takes it for every character, and would stand still as long as GDI does
    if (window && GetClientRect(window, &client)) NScripterGive::MakeReady(page, window, client.right, client.bottom, pen);
    AcquireSRWLockShared(&PageLock);
    window = PageWindow;
    // the page was turned since: nothing of it is on screen any more
    const int marks = back ? Page.count : Orphans < Page.count ? Orphans : Page.count;
    const int count = window && marks && !Away() && (!PageStart() || Page.marks[Page.count - 1].id) ? marks : 0;
    if (count && GetClientRect(window, &client))
      if (HDC dc = GetDC(window))
      {
        if (!given || drawn != count || NScripterGive::Gone(dc, seen))
        {
          NScripterGive::Draw(Page, count, dc, client.right, client.bottom, pen);
          NScripterGive::Look(Page, count, dc, client.right, client.bottom, &seen);
          if (!given) { painted = 0; Msg::Log("ToMe_NSCRIPTER gave the page back: %d characters", count); }
          painted++;
        }
        ReleaseDC(window, dc);
      }
    ReleaseSRWLockShared(&PageLock);
    // hidden again: the game's window paints itself without what was drawn here
    if (!count && given && window) InvalidateRect(window, nullptr, FALSE);
    if (!count && given) Msg::Log("ToMe_NSCRIPTER the page is the game's again: painted %d times", painted);
    given = count != 0;
    drawn = count;
    return given;
  }
  // Drawing on the window has its own thread: the first TextOut of a font can stand for seconds in GDI, and the hide switch must
  // reach the game meanwhile (a line shown then stayed the game's). It also gets that first use over while the page is still hidden
  // (MakeReady). While the page is given back it is looked after every frame:
  // a game with an animated cursor paints its whole window several times a second, and the text would blink
  inline volatile LONG Back = 0; // the game's text is to be seen
  inline void Tend(bool back)
  {
    const bool given = GiveBack(back);
    Sleep(given ? 10 : 50);
    Turned();
  }
  inline DWORD WINAPI Paint(void *) { for (;;) Tend(InterlockedCompareExchange(&Back, 0, 0) != 0); }
  inline volatile LONG Again = 0; // a new host after the last one removed every hook (main.cc)
  inline DWORD WINAPI Watch(void *)
  {
    bool ready = false, installed = false, failed = false, differs = false, logInstalled = false, logTried = false;
    for (;;)
    {
      bool on = false, hide = false, placed = false;
      NScripterTextSig::Pin pin;
      unsigned roles = 0;
      bool want = ReadControl(&on, &pin, &hide, &roles, &placed) && on;
      if (InterlockedExchange(&Again, 0))
      {
        installed = failed = logInstalled = logTried = ready = false;
        AcquireSRWLockExclusive(&PageLock);
        Orphans = Page.count; Told = 0; WindowSaid = true; Stood = false; Left = false;
        ReleaseSRWLockExclusive(&PageLock);
      }
      if (!host_connected) want = ready = false;
      else if (!ready && F.pen.pitchX) { ready = true; Say("ToMe_DRAWRUN engine=nscripter ready"); } // the reader measures nothing before the hide
      if (want && !NScripterTextSig::Agrees(pin, F, Base))
      {
        if (!differs) Msg::Log("ToMe_NSCRIPTER off: the version table differs from this build (show=%x glyph=%x ruby=%x rubyGlyph=%x)", F.show - Base, F.glyph - Base, Rva(F.ruby), Rva(F.rubyGlyph));
        differs = true;
        want = false;
      }
      if (want && !installed && !failed)
      {
        installed = Install();
        failed = !installed;
        Msg::Log(installed ? "ToMe_NSCRIPTER on: show=%x glyph=%x reg=%d ruby=%x rubyGlyph=%x" : "ToMe_NSCRIPTER off: hooks not installed (show=%x glyph=%x reg=%d ruby=%x rubyGlyph=%x)", F.show - Base, F.glyph - Base, F.glyphReg, Rva(F.ruby), Rva(F.rubyGlyph));
      }
      const bool observe = want && installed && pin.logSprite >= 0 && LogSites.draw;
      if (observe && !logTried)
      {
        logTried = true;
        logInstalled = InstallLog();
        if (!logInstalled) Msg::Log("ToMe_NSCRIPTER logsp off: sprite hooks not installed");
      }
      const LONG log = hide && (roles & NScripterTextSig::Backlog) ? LogHide : 0;
      InterlockedExchange(&LogGrant, observe && logInstalled ? ((pin.logSprite + 1) | log) : 0);
      const bool body = want && installed && (roles & NScripterTextSig::Body);
      InterlockedExchange(&LogRead, observe && logInstalled && (roles & NScripterTextSig::Backlog));
      if (want) InterlockedExchange(&PlacedOnly, placed); // the page kept is still given back when the control file goes
      InterlockedExchange(&On, body);
      InterlockedExchange(&ChoiceOn, want && installed && (roles & NScripterTextSig::Options));
      InterlockedExchange(&SourceHide, want && installed && hide);
      // A piece already on its way whose characters are kept stays the reader's to its end: they are given back one by one. Drawn by
      // the game from here on, the rest of it would stand in the game's picture until the page turns, also when the hide is on again
      if ((!body || !hide) && !Placed) { InterlockedExchange(&Hidden, 0); InterlockedExchange(&RubyHidden, 0); }
      InterlockedExchange(&Back, !(want && installed && hide));
      ControlWait::Pause(250);
    }
  }
  inline void Start()
  {
    for (auto run : {Watch, Paint})
      if (HANDLE t = CreateThread(nullptr, 0, run, nullptr, 0, nullptr)) CloseHandle(t);
  }
  inline bool Look(const NScripterTextSig::Window *windows, int count, NScripterTextSig::Window *data, int parts, uint32_t *slots, int nslots,
                   const uint8_t *reloc, size_t relocSize, uint32_t size, const char **why)
  {
    const NScripterTextSig::Unmoved u(windows, count, Base, reloc, relocSize);
    for (int i = 0; i < nslots; i++) slots[i] -= u.delta;
    for (int i = 0; i < parts; i++) data[i].va -= u.delta;
    if (!NScripterTextSig::Find(u.code, u.n, slots, nslots, &F, why)) return false;
    LogSites = NScripterLog::Find(u.code, u.n, Base - u.delta, size, F);
    W = NScripterWindow::Find(u.code, u.n, data, parts);
    const char *choice = nullptr;
    HasChoice = NScripterTextSig::FindChoice(u.code, u.n, &C, &choice);
    ChoiceWhy = HasChoice ? "" : choice ? choice : "";
    if (HasChoice) W.menu = NScripterWindow::Menu(u.code, u.n, C.select);
    u.Back(F.show, F.end, F.glyph, F.ruby, F.rubyGlyph, F.raise, F.grow);
    for (int i = 0; i < F.draws; i++) u.Back(F.draw[i].at);
    auto &p = F.pen;
    u.Back(p.tate, p.col, p.row, p.pitchX, p.originX, p.pitchY, p.originY, p.canvasW, p.canvasH, p.fontH);
    u.Back(C.cell, C.select, C.selectEnd, C.pitchX, C.originX, C.pitchY, C.originY, C.canvasW, C.screenH);
    auto &l = LogSites;
    u.Back(l.draw, l.caller, l.clear, l.visibility, l.x, l.y, l.cols, l.lines, l.fontW, l.noStart, l.noEnd, l.noWrapRules);
    u.Back(W.shown, W.hidden, W.lookback, W.menu);
    return true;
  }
  inline bool Scan(const char **why)
  {
    __try
    {
      auto dos = (IMAGE_DOS_HEADER *)processStartAddress;
      if (dos->e_magic != IMAGE_DOS_SIGNATURE) return false;
      auto nt = (IMAGE_NT_HEADERS32 *)(processStartAddress + dos->e_lfanew);
      if (nt->Signature != IMAGE_NT_SIGNATURE || nt->FileHeader.Machine != IMAGE_FILE_MACHINE_I386) return false;
      Base = (uint32_t)processStartAddress;
      NScripterTextSig::Window windows[16];
      int count = 0;
      auto sec = IMAGE_FIRST_SECTION(nt);
      for (int i = 0; i < nt->FileHeader.NumberOfSections && count < 16; i++)
        if ((sec[i].Characteristics & IMAGE_SCN_MEM_EXECUTE) && sec[i].Misc.VirtualSize)
          windows[count++] = {Base + sec[i].VirtualAddress, (const uint8_t *)(Base + sec[i].VirtualAddress), sec[i].Misc.VirtualSize};
      uint32_t slots[8];
      int nslots = 0;
      const auto &dir = nt->OptionalHeader.DataDirectory[IMAGE_DIRECTORY_ENTRY_IMPORT];
      if (dir.VirtualAddress)
        for (auto imp = (IMAGE_IMPORT_DESCRIPTOR *)(Base + dir.VirtualAddress); imp->Name && nslots < 8; imp++)
        {
          if (!imp->OriginalFirstThunk) continue;
          auto names = (IMAGE_THUNK_DATA32 *)(Base + imp->OriginalFirstThunk);
          for (int i = 0; names[i].u1.AddressOfData && nslots < 8; i++)
            if (!(names[i].u1.Ordinal & IMAGE_ORDINAL_FLAG32) && !strcmp(((IMAGE_IMPORT_BY_NAME *)(Base + names[i].u1.AddressOfData))->Name, "TextOutA"))
              slots[nslots++] = Base + imp->FirstThunk + i * 4;
        }
      if (!nslots) { *why = "no TextOutA import"; return false; }
      NScripterTextSig::Window data[16]; int parts = 0;
      for (int i = 0; i < nt->FileHeader.NumberOfSections && parts < 16; i++)
        if (!(sec[i].Characteristics & IMAGE_SCN_MEM_EXECUTE) && (sec[i].Characteristics & IMAGE_SCN_MEM_READ) && sec[i].SizeOfRawData && sec[i].Misc.VirtualSize)
          data[parts++] = {Base + sec[i].VirtualAddress, (const uint8_t *)(Base + sec[i].VirtualAddress), sec[i].Misc.VirtualSize < sec[i].SizeOfRawData ? sec[i].Misc.VirtualSize : sec[i].SizeOfRawData};
      const auto &moves = nt->OptionalHeader.DataDirectory[IMAGE_DIRECTORY_ENTRY_BASERELOC];
      return Look(windows, count, data, parts, slots, nslots, moves.VirtualAddress ? (const uint8_t *)(Base + moves.VirtualAddress) : nullptr, moves.Size,
                  nt->OptionalHeader.SizeOfImage, why);
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
      *why = "image unreadable";
      return false;
    }
  }
  // enginecontrol.cpp checkengine, for every game: a game without this text routine costs one pass over its code
  inline void Arm()
  {
    if (InterlockedExchange(&Started, 1)) { InterlockedExchange(&Again, 1); return; }
    const char *why = nullptr;
    if (!Scan(&why))
    {
      // only a game that ships an NScripter script is told why its build is not read here
      if (why && (Util::CheckFile(L"nscript.dat") || Util::CheckFile(L"0.txt") || Util::CheckFile(L"00.txt") || Util::CheckFile(L"nscr_sec.dat")))
        Msg::Log("ToMe_NSCRIPTER off: %s", why);
      return;
    }
    Msg::Log("ToMe_NSCRIPTER found: show=%x glyph=%x reg=%d ruby=%x rubyGlyph=%x", F.show - Base, F.glyph - Base, F.glyphReg, Rva(F.ruby), Rva(F.rubyGlyph));
    if (HasChoice) Msg::Log("ToMe_NSCRIPTER choices found: cell=%x select=%x-%x", C.cell - Base, C.select - Base, C.selectEnd - Base);
    else Msg::Log("ToMe_NSCRIPTER choices off: %s", ChoiceWhy);
    if (F.pen.pitchX) Msg::Log("ToMe_NSCRIPTER pen: col=%x row=%x pitch=%x,%x origin=%x,%x canvas=%x,%x font=%x vertical=%x", F.pen.col - Base, F.pen.row - Base, F.pen.pitchX - Base, F.pen.pitchY - Base, F.pen.originX - Base, F.pen.originY - Base, F.pen.canvasW - Base, F.pen.canvasH - Base, F.pen.fontH - Base, Rva(F.pen.tate));
    else Msg::Log("ToMe_NSCRIPTER pen: not found (lines are read and hidden without their place)");
    Msg::Log(W.shown ? "ToMe_NSCRIPTER window: shown=%x hidden=%x lookback=%x menu=%x base=%x" : "ToMe_NSCRIPTER window: not found (the page stays over menus)", W.shown - Base, Rva(W.hidden), Rva(W.lookback), Rva(W.menu), Base);
    Start();
  }
#endif
}
