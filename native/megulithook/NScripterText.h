// SPDX-License-Identifier: GPL-3.0-or-later
// NScripter (the original nscr.exe builds): the dialogue stream read where the interpreter shows one piece of a text line,
// and the line left undrawn at its source when MeguLit asks for it (docs/engine-nscripter-embed.md).
//
// Nothing is hooked until this process's control file (%TEMP%\MeguLit\draw\<pid>.txt, core/engine-draw.cjs) says
// nscripterRoles=1..7 or the legacy nscripterText=1 (off in the kernel). The routines are found by
// structure (NScripterTextSig.h); a build whose text routine is not found exactly once is left alone.
//
// Hooks, once asked for:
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
//    reported hidden=0 and never drawn a second time.
// Switched off again (key gone, control file gone), the hooks stay and pass everything through.
#pragma once
#include "NScripterTextSig.h"
#ifndef _WIN64
#include "NScripterLog.h"
#endif
namespace NScripterText
{
#ifdef _WIN64
  inline void Arm() {}
#else
  constexpr size_t MaxPiece = 3000; // the routine copies a piece into 3000 bytes of its own
  inline NScripterTextSig::Found F;
  inline uint32_t Base = 0;
  inline volatile LONG Started = 0, On = 0, LogRead = 0, ChoiceOn = 0, Hidden = 0, RubyHidden = 0, SourceHide = 0;
  inline long NotDrawn = 0;
  inline DWORD Said = 0;
  inline NScripterTextSig::Choice C;
  inline bool HasChoice = false;
  constexpr int MaxOptions = 16, MaxOption = 120; // bytes of one option; a longer menu is left to the game
  struct Menu
  {
    bool open; int n; long id;
    const char *texts[MaxOptions]; char blank[MaxOptions][MaxOption + 2];
    struct Row { bool shown, blanked; NScripterTextSig::Box box; int w, h; } rows[MaxOptions];
  };
  inline Menu M = {};
  inline uintptr_t SelectReturn = 0;
  inline long MenuSeq = 0;
  inline const char *ChoiceWhy = "";

  inline BOOL WINAPI NoTextOut(HDC, int, int, LPCSTR, int) { return TRUE; }

  inline size_t PieceOf(hook_context *s, const uint8_t **piece)
  {
    *piece = (const uint8_t *)s->stack[1];
    if (!*piece) return 0;
    const size_t n = strnlen((const char *)*piece, MaxPiece);
    return n < MaxPiece ? n : 0;
  }
  // Where this piece starts on the game's canvas, before its text goes out (core/hook-native.cjs makes it the reader's place
  // for the line: nscripter_adv_v1, canvas pixels with the canvas size). Horizontal text only; anything implausible says nothing.
  inline long PosLine = 0;
  inline int Int(uint32_t a) { return *(volatile const int *)(uintptr_t)a; }
  inline int CanvasHeight(int w, int h)
  {
    HWND window = GetActiveWindow();
    RECT client;
    if (!window || !GetMenu(window) || !GetClientRect(window, &client)) return h;
    return NScripterTextSig::VisibleHeight(w, h, client.right, client.bottom, GetSystemMetrics(SM_CYMENU));
  }
  inline void Position(long chars)
  {
    const auto &p = F.pen;
    if (!p.tate) return;
    __try
    {
      if (Int(p.tate)) return;
      const int w = Int(p.canvasW), h = CanvasHeight(w, Int(p.canvasW + 4)), px = Int(p.pitchX), py = Int(p.pitchY), size = Int(p.fontH);
      const int x = Int(p.col) * px + Int(p.originX), y = Int(p.row) * py + Int(p.originY);
      if (w < 320 || w > 8192 || h < 240 || h > 8192 || px <= 0 || py <= 0 || size <= 0 || size > 256 || x < 0 || y < 0 || x >= w || y >= h) return;
      const long right = x + chars * px;
      Msg::Log("ToMe_NSCRIPTER_POS line=%ld x0=%d y0=%d x1=%ld y1=%d size=%d n=%ld canvas=%dx%d", ++PosLine, x, y, right < w ? right : (long)w, y + py, size, chars, w, h);
    }
    __except (EXCEPTION_EXECUTE_HANDLER) {}
  }
  inline void Count(long chars)
  {
    NotDrawn += chars;
    const DWORD now = GetTickCount();
    if (!Said || now - Said >= 1000) { Said = now ? now : 1; Msg::Log("ToMe_NSCRIPTER hidden pieces: about %ld characters not drawn", NotDrawn); }
  }
  // entry of show(this, piece, noWait): [esp] return address, [esp+4] piece
  inline void Show(hook_context *s, HookParam *, TextBuffer *buffer, uintptr_t *role)
  {
    InterlockedExchange(&Hidden, 0);
    const bool body = InterlockedCompareExchange(&On, 0, 0) != 0;
    if (!body && !InterlockedCompareExchange(&LogRead, 0, 0)) return;
    const uint8_t *piece;
    const size_t n = PieceOf(s, &piece);
    if (!n) return;
    uint8_t text[MaxPiece];
    const size_t t = NScripterTextSig::TextOf(piece, n, text, sizeof text);
    if (!t || NScripterTextSig::Blank(text, t)) return;
    // the reader is hiding: this piece is not drawn, whatever stream the bridge has selected yet (the first piece of a process makes
    // the stream and is never waited for); a translation the bridge writes back is drawn again (Answer)
    // History on its own still needs a real scenario stream. Only the
    // dialogue grant may withdraw the glyphs and ask for placement.
    if (body)
    {
      if (InterlockedCompareExchange(&SourceHide, 0, 0)) { InterlockedExchange(&Hidden, 1); Count((long)(t / 2)); }
      Position((long)(t / 2));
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
    const uint8_t *piece;
    const size_t n = PieceOf(s, &piece);
    if (!n) return;
    if (NScripterTextSig::Blank(buffer.data, buffer.size))
    {
      if (!InterlockedExchange(&Hidden, 1)) Count((long)(n / 2));
      return;
    }
    // anything but blanks: the bridge leaves this line to the game (or asks it to draw a translation, which this hook does not
    // write): the game draws its own piece, also when the reader had asked for every piece to be hidden
    InterlockedExchange(&Hidden, 0);
  }
  // right after `mov r32,[TextOutA]` in the text routine: the register the glyph draws call through
  inline void Glyph(hook_context *s, HookParam *, TextBuffer *, uintptr_t *)
  {
    if (!InterlockedCompareExchange(&Hidden, 0, 0) || !InterlockedCompareExchange(&On, 0, 0)) return;
    const uintptr_t stub = (uintptr_t)&NoTextOut;
    switch (F.glyphReg)
    {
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
    InterlockedExchange(&RubyHidden, InterlockedCompareExchange(&Hidden, 0, 0) && InterlockedCompareExchange(&On, 0, 0) && from >= F.show && from < F.end);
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
    const int w = Int(p.canvasW), h = CanvasHeight(w, Int(p.canvasW + 4));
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
  // entry of select(this, count, x, y, texts): [esp] return address, [esp+4] count, [esp+16] the options
  inline void SelectEnter(hook_context *s, HookParam *, TextBuffer *, uintptr_t *)
  {
    M.open = false;
    if (!InterlockedCompareExchange(&ChoiceOn, 0, 0)) return;
    const int n = (int)s->stack[1];
    auto texts = (const char **)s->stack[4];
    if (n < 1 || n > MaxOptions || !texts) return;
    Menu m = {};
    for (int i = 0; i < n; i++)
    {
      const size_t len = texts[i] ? strnlen(texts[i], MaxOption + 1) : 0;
      if (!len || len > MaxOption || (len & 1)) return; // an option is two-byte characters; anything else is left to the game
      if (!NScripterTextSig::WholeCells(texts[i], len)) return;
      m.texts[i] = texts[i];
      for (size_t k = 0; k < len; k += 2) { m.blank[i][k] = (char)0x81; m.blank[i][k + 1] = (char)0x40; }
      m.blank[i][len] = 0;
    }
    m.open = true;
    m.n = n;
    m.id = ++MenuSeq;
    M = m;
    SelectReturn = s->stack[0];
    s->stack[0] = (uintptr_t)&SelectLeave;
  }
  // entry of cell(this, text, int *x, int *y, colour), called by select for an option (first draw and every highlight)
  inline void CellEnter(hook_context *s, HookParam *, TextBuffer *, uintptr_t *)
  {
    if (!M.open) return;
    const uintptr_t from = s->stack[0];
    if (from < C.select || from >= C.selectEnd) return;
    const char *text = (const char *)s->stack[1];
    int i = 0;
    while (i < M.n && M.texts[i] != text) i++;
    if (i == M.n) return;
    const bool hide = InterlockedCompareExchange(&ChoiceOn, 0, 0) && InterlockedCompareExchange(&SourceHide, 0, 0);
    auto &row = M.rows[i];
    const int w = Int(C.screenH - 4), h = CanvasHeight(w, Int(C.screenH));
    const int bytes = (int)strlen(text);
    const auto b = NScripterTextSig::OptionBox(*(const int *)s->stack[2], *(const int *)s->stack[3], bytes, Int(C.pitchX), Int(C.originX), Int(C.pitchY), Int(C.originY));
    // Never blank a label the reader cannot place. A bad label must not
    // change the draw decision for the other labels on a highlight redraw.
    if (!NScripterTextSig::Fits(b, w, h))
    {
      if (row.shown) Msg::Log("ToMe_ENGINE_TEXT engine=nscripter ev=gone id=s%ld.%d", M.id % 100000, i);
      row = {};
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
    }
    if (hide) s->stack[1] = (uintptr_t)M.blank[i];
  }
  // select returned (through SelectLeave): the options are gone
  inline void __cdecl SelectLeft()
  {
    if (M.open) for (int i = 0; i < M.n; i++) if (M.rows[i].shown) Msg::Log("ToMe_ENGINE_TEXT engine=nscripter ev=gone id=s%ld.%d", M.id % 100000, i);
    M.open = false;
  }
  static __declspec(naked) void SelectLeave()
  {
    __asm {
      pushfd
      pushad
      call SelectLeft
      popad
      popfd
      jmp dword ptr [SelectReturn]
    }
  }

  inline bool ReadControl(bool *on, NScripterTextSig::Pin *pin, bool *hide, unsigned *roles)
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
    return ok && NScripterTextSig::Control(bytes, got, on, pin, hide, roles);
  }
  inline bool Install()
  {
    if (F.glyphReg < 0 || F.glyphReg == 4) return false;
    HookParam show;
    show.address = F.show;
    show.type = USING_STRING | EMBED_ABLE | NO_CONTEXT;
    show.text_fun = Show;
    show.embed_fun = Answer;
    HookParam glyph;
    glyph.address = F.glyph;
    glyph.type = USING_STRING | NO_CONTEXT;
    glyph.text_fun = Glyph;
    HookParam ruby = glyph, rubyGlyph = glyph;
    ruby.address = F.ruby;
    ruby.text_fun = Ruby;
    rubyGlyph.address = F.rubyGlyph;
    rubyGlyph.text_fun = RubyGlyph;
    // the draw hooks first: the stream never answers for a piece whose draws could not be left out
    if (!(NewHook(glyph, "NScripterGlyph") && NewHook(ruby, "NScripterRuby") && NewHook(rubyGlyph, "NScripterRubyGlyph") && NewHook(show, "NScripter"))) return false;
    if (HasChoice)
    {
      HookParam cell = glyph, select = glyph;
      cell.address = C.cell;
      cell.text_fun = CellEnter;
      select.address = C.select;
      select.text_fun = SelectEnter;
      // the cell hook first: a menu is only opened when its options can be blanked and placed
      HasChoice = NewHook(cell, "NScripterCell") && NewHook(select, "NScripterSelect");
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
  inline DWORD WINAPI Watch(void *)
  {
    bool installed = false, failed = false, differs = false, logInstalled = false, logTried = false;
    for (;;)
    {
      bool on = false, hide = false;
      NScripterTextSig::Pin pin;
      unsigned roles = 0;
      bool want = ReadControl(&on, &pin, &hide, &roles) && on;
      if (want && !NScripterTextSig::Agrees(pin, F, Base))
      {
        if (!differs) Msg::Log("ToMe_NSCRIPTER off: the version table differs from this build (show=%x glyph=%x ruby=%x rubyGlyph=%x)", F.show - Base, F.glyph - Base, F.ruby - Base, F.rubyGlyph - Base);
        differs = true;
        want = false;
      }
      if (want && !installed && !failed)
      {
        installed = Install();
        failed = !installed;
        Msg::Log(installed ? "ToMe_NSCRIPTER on: show=%x glyph=%x reg=%d ruby=%x rubyGlyph=%x" : "ToMe_NSCRIPTER off: hooks not installed (show=%x glyph=%x reg=%d ruby=%x rubyGlyph=%x)", F.show - Base, F.glyph - Base, F.glyphReg, F.ruby - Base, F.rubyGlyph - Base);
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
      InterlockedExchange(&On, body);
      InterlockedExchange(&ChoiceOn, want && installed && (roles & NScripterTextSig::Options));
      InterlockedExchange(&SourceHide, want && installed && hide);
      if (!body || !hide) { InterlockedExchange(&Hidden, 0); InterlockedExchange(&RubyHidden, 0); }
      Sleep(250); // the user's hide switch reaches the game within a quarter second
    }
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
      if (!NScripterTextSig::Find(windows, count, slots, nslots, &F, why)) return false;
      LogSites = NScripterLog::Find(windows, count, Base, nt->OptionalHeader.SizeOfImage, F);
      const char *choice = nullptr;
      HasChoice = NScripterTextSig::FindChoice(windows, count, &C, &choice);
      ChoiceWhy = HasChoice ? "" : choice ? choice : "";
      return true;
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
    if (InterlockedExchange(&Started, 1)) return;
    const char *why = nullptr;
    if (!Scan(&why))
    {
      // only a game that ships an NScripter script is told why its build is not read here
      if (why && (Util::CheckFile(L"nscript.dat") || Util::CheckFile(L"0.txt") || Util::CheckFile(L"00.txt") || Util::CheckFile(L"nscr_sec.dat")))
        Msg::Log("ToMe_NSCRIPTER off: %s", why);
      return;
    }
    Msg::Log("ToMe_NSCRIPTER found: show=%x glyph=%x reg=%d ruby=%x rubyGlyph=%x", F.show - Base, F.glyph - Base, F.glyphReg, F.ruby - Base, F.rubyGlyph - Base);
    if (HasChoice) Msg::Log("ToMe_NSCRIPTER choices found: cell=%x select=%x-%x", C.cell - Base, C.select - Base, C.selectEnd - Base);
    else Msg::Log("ToMe_NSCRIPTER choices off: %s", ChoiceWhy);
    if (F.pen.tate) Msg::Log("ToMe_NSCRIPTER pen: col=%x row=%x pitch=%x,%x origin=%x,%x canvas=%x font=%x vertical=%x", F.pen.col - Base, F.pen.row - Base, F.pen.pitchX - Base, F.pen.pitchY - Base, F.pen.originX - Base, F.pen.originY - Base, F.pen.canvasW - Base, F.pen.fontH - Base, F.pen.tate - Base);
    else Msg::Log("ToMe_NSCRIPTER pen: not found (lines are read and hidden without their place)");
    HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr);
    if (t) CloseHandle(t);
  }
#endif
}
