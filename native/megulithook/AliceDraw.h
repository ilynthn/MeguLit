// SPDX-License-Identifier: GPL-3.0-or-later
// engine-draw, AliceSoft System4 with its libraries inside the exe (docs/engine-alicesoft-draw.md; template: NitroDraw.h).
// The message window of these games is drawn by the script itself, one part (a sprite of the parts library) a character.
// The script hands each piece of a message to the log library first. So, with the two library routines hooked
// (AliceDrawSig.h: found by the library's name, the function numbers from the game's own .ain):
//   - a piece given to the log library is remembered;
//   - a part whose text continues that piece is a character of the message. Where the engine put it is asked from the
//     engine (upper-left corner, width, height) and reported;
//   - while MeguLit hides the game's text (aliceHide=1) or is to have its first line (aliceHold=1), such a part is kept at alpha 0, and the script is answered the
//     alpha it asked for, so its fades and waits run as before. Nothing else is touched: buttons, menus, battle text and
//     the backlog are parts whose text is not the message's.
// Records (the watcher thread writes them; the game's thread only fills a queue):
//   ToMe_DRAWRUN engine=alicesoft ev=msg m=<piece> win=<window> text=<the piece>
//   ToMe_DRAWRUN engine=alicesoft ev=g m=<piece> hid=<0|1> g=<part>:<index>:<chars>:<x>:<y>:<w>:<h>,... text=<their characters>
//   ToMe_DRAWRUN engine=alicesoft ev=gone ids=<part>,...
//   ToMe_DRAWRUN engine=alicesoft ev=hid v=<0|1>          the parts on screen were hidden / given back
//   ToMe_DRAWRUN engine=alicesoft ev=reset                nothing is observed any more
// The games of 2004 to 2006 (Rance VI, Sengoku Rance) carry the libraries as DLLs and draw text into a sprite
// (SACT2.dll, SACTDX.dll SP_TextDraw). The same idea with their own calls (namespace Sact below): a piece given to MsgLogManager is
// remembered, a string drawn into a sprite that continues it is the message's, its place is the sprite's place plus the
// sprite's text pen, and while MeguLit hides the game's text SP_TextDraw is given blanks of the same length. What was already drawn into a sprite cannot be taken back, so a string of the message is held
// back from the first one on (aliceHold=1: the user wants the game's text hidden, MeguLit has no line yet), with what the
// call was given. MeguLit has the line: it stays held. It does not come within a moment, or the user switches hiding off:
// the held strings are drawn into their sprites as the game asked. A library that cannot draw from what was kept shows that
// on the first string: the game's own call is made then and there, and nothing is held any more. Switching it on again
// applies from the next string on. A game of these without MsgLogManager is told its messages as the next kind is.
// The games of 2007 to 2010 (StoatSpriteEngine.dll) give each character of the message a sprite: the parts again, as functions
// the DLL exports by name (namespace Stoat). They have no log library; the message is what the script machine's message
// instruction carries, which LunaHook's own System42 hook reads on the game's thread (MeguLitVmMessage, texthook.cc).
// Opt-in: nothing is hooked until the control file %TEMP%\MeguLit\draw\<pid>.txt says aliceText=1 and names the libraries.
#pragma once
#include "ControlWait.h"
#ifndef _WIN64
#include <windows.h>
#include <tlhelp32.h>
#include <cstdio>
#include <cstring>
#include <cmath>
#include "MinHook.h"
#include "ModuleReturn.h"
#include "AliceDrawSig.h"
extern void (*MeguLitVmMessage)(const char *text, size_t size);   // texthook.cc
extern volatile LONG MeguLitVmHooked;                          // texthook.cc
void RemoveHook(uint64_t addr, int maxOffset);                 // main.cc
extern bool host_connected;   // main.cc: the host's pipe is open

namespace AliceDraw
{
  using namespace AliceDrawSig;
  typedef bool(__cdecl *Call)(int, void **, void *);
  struct Hooked { Lib lib; uint32_t at; Call orig; };
  static Hooked H[2] = {};
  static volatile LONG Armed = 0, Installed = 0, On = 0, Hide = 0, Hold = 0, Trace = 0;
  static bool Failed = false;
  static uint32_t Base = 0;
  static CRITICAL_SECTION Lock;

  // ---- the records ----
  struct Ev { char kind; bool hid; unsigned m; /* 'c': the drawing routine */ int id, index, chars; long x, y, w, h; int color; /* 'g', 'c': 0x1rrggbb, 0 not known */ int len; uint8_t text[MaxPiece]; };
  enum { MaxEv = 512 };
  static Ev Evs[MaxEv]; static int NEv = 0; // under Lock
  // A game that skips draws and clears many pages between two rounds of the watcher. A character that went before it was told
  // is not told at all, so what waits stays about one page. Should it fill up all the same, everything starts over from here:
  // dropping the newest would lose the word that an older character is gone, and MeguLit would show it for good
  static uint8_t ToldIds[8192]; // a bit an id (its low 16 bits): MeguLit has been told of such a character
  static bool IsTold(int id) { return ToldIds[(id & 0xffff) >> 3] >> (id & 7) & 1; }
  static void Put(const Ev &e)
  {
    EnterCriticalSection(&Lock);
    if (e.kind == 'x') for (int i = NEv - 1; i >= 0; i--) if ((Evs[i].kind == 'g' || Evs[i].kind == 'c') && Evs[i].id == e.id)
      memmove(Evs + i, Evs + i + 1, sizeof(Ev) * (size_t)(--NEv - i));
    if (NEv == MaxEv) { NEv = 0; Evs[NEv++].kind = 'r'; }
    if (e.kind != 'x' || IsTold(e.id)) Evs[NEv++] = e;
    LeaveCriticalSection(&Lock);
  }
  // whether the observer reads this game: said once, and again to every MeguLit that comes later (learning mode switched on again,
  // MeguLit started again while the game runs), which has heard nothing yet
  static char Answer[256] = {};
  template <typename... A> static void State(const char *format, A... args)
  {
    _snprintf_s(Answer, sizeof Answer, _TRUNCATE, format, args...);
    Msg::Log("%s", Answer);
  }
  static void PutSimple(char kind, int id = 0) { Ev e = {}; e.kind = kind; e.id = id; Put(e); }
  static int Utf8(const uint8_t *text, int len, char *out, int room)
  {
    wchar_t w[MaxPiece + 1];
    const int n = MultiByteToWideChar(932, 0, (const char *)text, len, w, MaxPiece);
    if (n <= 0) return 0;
    for (int i = 0; i < n; i++) if (w[i] < 0x20) w[i] = L' ';
    const int m = WideCharToMultiByte(CP_UTF8, 0, w, n, out, room - 1, nullptr, nullptr);
    out[m > 0 ? m : 0] = 0;
    return m > 0 ? m : 0;
  }
  static Ev Out[MaxEv];
  static void Drain()
  {
    EnterCriticalSection(&Lock);
    const int n = NEv;
    memcpy(Out, Evs, sizeof(Ev) * (size_t)n); NEv = 0;
    for (int i = 0; i < n; i++) if (Out[i].kind == 'g' || Out[i].kind == 'c') ToldIds[(Out[i].id & 0xffff) >> 3] |= (uint8_t)(1 << (Out[i].id & 7));
    LeaveCriticalSection(&Lock);
    char text[MaxPiece * 3 + 8];
    for (int i = 0; i < n;)
    {
      const Ev &e = Out[i];
      if (e.kind == 'm')
      {
        // a record carries at most ~110 characters; a longer piece is still drawn and placed character by character
        Utf8(e.text, e.len > 220 ? 220 : e.len, text, sizeof text);
        Msg::Log("ToMe_DRAWRUN engine=alicesoft ev=msg m=%u win=%d text=%s", e.m, e.id, text);
        i++;
      }
      else if (e.kind == 'g')
      {
        char cells[360]; int used = 0, t = 0, k = i;
        for (; k < n && k - i < 8 && Out[k].kind == 'g' && Out[k].m == e.m && Out[k].hid == e.hid && Out[k].color == e.color; k++)
        {
          const Ev &g = Out[k];
          used += sprintf_s(cells + used, sizeof cells - used, "%s%d:%d:%d:%ld:%ld:%ld:%ld", k > i ? "," : "", g.id, g.index, g.chars, g.x, g.y, g.w, g.h);
          t += Utf8(g.text, g.len, text + t, (int)sizeof text - t);
        }
        char color[12] = ""; if (e.color) sprintf_s(color, " c=%06x", e.color & 0xffffff);
        Msg::Log("ToMe_DRAWRUN engine=alicesoft ev=g m=%u hid=%d g=%s%s text=%s", e.m, e.hid ? 1 : 0, cells, color, text);
        i = k;
      }
      else if (e.kind == 'x')
      {
        char ids[400]; int used = 0, k = i;
        for (; k < n && k - i < 32 && Out[k].kind == 'x'; k++) used += sprintf_s(ids + used, sizeof ids - used, "%s%d", k > i ? "," : "", Out[k].id);
        Msg::Log("ToMe_DRAWRUN engine=alicesoft ev=gone ids=%s", ids);
        i = k;
      }
      else if (e.kind == 'c')
      {
        char cells[360]; int used = 0, t = 0, k = i;
        for (; k < n && k - i < 8 && Out[k].kind == 'c' && Out[k].hid == e.hid && Out[k].m == e.m && Out[k].index == e.index && Out[k].chars == e.chars && Out[k].color == e.color; k++)
        {
          const Ev &g = Out[k];
          used += sprintf_s(cells + used, sizeof cells - used, "%s%d:%ld:%ld:%ld:%ld", k > i ? "," : "", g.id, g.x, g.y, g.w, g.h);
          t += Utf8(g.text, g.len, text + t, (int)sizeof text - t);
        }
        char color[12] = ""; if (e.color) sprintf_s(color, " c=%06x", e.color & 0xffffff);
        Msg::Log("ToMe_DRAWRUN engine=alicesoft ev=c hid=%d s=%08x sw=%d sh=%d g=%s%s text=%s", e.hid ? 1 : 0, e.m, e.index, e.chars, cells, color, text);
        i = k;
      }
      else if (e.kind == 'q')
      {
        if (!e.index) Msg::Log("ToMe_DRAWRUN engine=alicesoft ev=opt i=0 n=0");
        else
        {
          char color[12] = ""; if (e.color) sprintf_s(color, " c=%06x", e.color & 0xffffff);
          Utf8(e.text, e.len, text, sizeof text); Msg::Log("ToMe_DRAWRUN engine=alicesoft ev=opt i=%d n=%d at=%ld:%ld:%ld:%ld%s text=%s", e.id, e.index, e.x, e.y, e.w, e.h, color, text);
        }
        i++;
      }
      else if (e.kind == 'k')
      {
        if (!e.index) Msg::Log("ToMe_DRAWRUN engine=alicesoft ev=btn i=0 n=0");
        else Msg::Log("ToMe_DRAWRUN engine=alicesoft ev=btn i=%d n=%d at=%ld:%ld:%ld:%ld", e.id, e.index, e.x, e.y, e.w, e.h);
        i++;
      }
      else if (e.kind == 'w') { Msg::Log("ToMe_DRAWRUN engine=alicesoft ev=shut"); i++; }
      else if (e.kind == 'h') { Msg::Log("ToMe_DRAWRUN engine=alicesoft ev=hid v=%d", e.id); i++; }
      else if (e.kind == 'o') { State("ToMe_DRAWRUN engine=alicesoft on: the script machine's message"); i++; }
      else if (e.kind == 'v') { Msg::Log("ToMe_DRAWRUN engine=alicesoft ev=view w=%ld h=%ld", e.w, e.h); i++; }
      else if (e.kind == 'b') { Msg::Log("ToMe_ALICE a kept string could not be drawn, the game's text stays"); i++; }
      else if (e.kind == 'r') { Msg::Log("ToMe_DRAWRUN engine=alicesoft ev=reset"); i++; }
      else if (e.kind == 't')
      {
        Utf8(e.text, e.len, text, sizeof text);
        Msg::Log("ToMe_ALICE text part=%d state=%d bound=%d text=%s", e.id, e.index, e.chars, text);
        i++;
      }
      else i++;
    }
  }

  // ---- the game's choices ----
  // A drawn text that is a caption of the game's script stays the game's and is told with its place for as long as it is on the
  // screen, all of them at once: MeguLit adds readings and the translation beside it, and the mouse stays with the game
  namespace Options
  {
    struct Opt { uintptr_t id; int state; bool up; DWORD seen; long dx, dy, x, y, w, h; int color /* as Ev */, len; char text[MaxCaption]; };
    enum { MaxOpts = 64, MaxTold = 24 };
    static Opt O[MaxOpts]; static int N = 0;
    static uint32_t Last = 0, Told = 0; static DWORD At = 0;
    static bool Due() { if ((!N && !Told) || GetTickCount() - At < 100) return false; At = GetTickCount(); return true; }
    static void Drop(uintptr_t id) { for (int i = N - 1; i >= 0; i--) if (O[i].id == id) O[i] = O[--N]; }
    static void Drop(uintptr_t id, long dy) { for (int i = N - 1; i >= 0; i--) if (O[i].id == id && O[i].dy == dy) O[i] = O[--N]; }
    // a text at `dy` in `id`: the one that stood there is replaced
    static Opt *Add(uintptr_t id, long dy, const char *text, int len)
    {
      int i = 0;
      while (i < N && !(O[i].id == id && O[i].dy == dy)) i++;
      if (i == MaxOpts) return nullptr;
      if (i == N) N++;
      Opt &o = O[i]; o = Opt{}; o.id = id; o.dy = dy; o.len = len; memcpy(o.text, text, (size_t)len);
      return &o;
    }
    // the texts of `from` are now in `to` as well, in place of what stood there
    static void Copy(uintptr_t to, uintptr_t from)
    {
      if (to == from) return;
      Drop(to);
      for (int i = 0, n = N; i < n && N < MaxOpts; i++) if (O[i].id == from) { O[N] = O[i]; O[N++].id = to; }
    }
    // what is up now, once two looks agree (a menu that slides or fades in is told where it comes to rest)
    static void Tell()
    {
      const Opt *up[MaxTold]; int n = 0; uint32_t sum = 0;
      for (int i = 0; i < N && n < MaxTold; i++)
      {
        const Opt &o = O[i];
        if (!o.up || o.w <= 0 || o.h <= 0) continue;
        bool twice = false;   // a text and its shadow, or the same one for each state of a button
        for (int k = 0; k < n && !twice; k++) twice = up[k]->len == o.len && !memcmp(up[k]->text, o.text, (size_t)o.len) && labs(up[k]->x - o.x) <= 6 && labs(up[k]->y - o.y) <= 6;
        if (twice) continue;
        const long at[4] = {o.x, o.y, o.w, o.h};
        sum = (sum * 31 + CaptionHash((const uint8_t *)o.text, o.len)) * 31 + CaptionHash((const uint8_t *)at, sizeof at);
        up[n++] = &o;
      }
      if (n && !sum) sum = 1;
      const bool rest = sum == Last; Last = sum;
      if (!rest || sum == Told) return;
      Told = sum;
      if (!n) { PutSimple('q'); return; }
      for (int i = 0; i < n; i++)
      {
        Ev e = {}; e.kind = 'q'; e.id = i; e.index = n; e.x = up[i]->x; e.y = up[i]->y; e.w = up[i]->w; e.h = up[i]->h; e.color = up[i]->color; e.len = up[i]->len; memcpy(e.text, up[i]->text, (size_t)e.len);
        Put(e);
      }
    }
    static void Again() { Told = 0; }   // a new reader has heard of none
  }

  // ---- the game's thread ----
  struct Part { int id, state, index, chars, want, color; unsigned m; long x, y, w, h; bool seen, reported, hidden, shown, covered; int len; uint8_t text[16]; };
  enum { MaxParts = 512 };
  static Part P[MaxParts]; static int NP = 0;
  static Queue Q = {};
  static DWORD Ticked = 0, Looked = 0; static LONG Applied = 0;
  // the parts are held from the first one on, before MeguLit has a line. HeldLate: it did not take one within a moment after the last
  // part, they were given back, and nothing is held until it does
  enum { PartsHeldFor = 1500 };
  static DWORD PartsHeldAt = 0; static bool HeldLate = false;
  static Part *Find(int id) { for (int i = 0; i < NP; i++) if (P[i].id == id) return &P[i]; return nullptr; }
  static void Drop(Part *p) { *p = P[--NP]; }
  // the library's string argument: an object whose first virtual function returns its bytes
  static const char *Str(void *object)
  {
    if (!object) return nullptr;
    typedef const char *(__thiscall *Get)(void *);
    return ((Get)(*(void ***)object)[0])(object);
  }
  static int AskInt(int role, int a, int b)
  {
    const Hooked &h = H[K_PARTS];
    void *argv[4] = {(void *)(intptr_t)a, (void *)(intptr_t)b, nullptr, nullptr};
    union { int i; float f; } r; r.i = 0;
    h.orig(h.lib.fn[role], argv, &r);
    return h.lib.real[role] ? (int)(r.f + (r.f < 0 ? -0.5f : 0.5f)) : r.i;
  }
  static void SetAlpha(int id, int alpha)
  {
    const Hooked &h = H[K_PARTS];
    void *argv[4] = {(void *)(intptr_t)id, (void *)(intptr_t)alpha, nullptr, nullptr};
    int r = 0;
    h.orig(h.lib.fn[R_ALPHA], argv, &r);
  }
  // the colour the script gave a part's text: with the whole font (part, type, size, r, g, b, ...) or by itself (part, r, g, b);
  // the last argument is the state of a button, 1 is the one at rest
  struct PartInk { int id, color; };
  static PartInk Inks[4096];
  static int InkOf(int id) { const PartInk &k = Inks[id & 4095]; return k.id == id ? k.color : 0; }
  static void NoteInk(int fn, void **argv)
  {
    __try
    {
      const Lib &l = H[K_PARTS].lib;
      const bool font = fn == l.fn[R_FONT]; if (!font && fn != l.fn[R_INK]) return;
      const int id = (int)(intptr_t)argv[0], from = font ? 3 : 1; if ((int)(intptr_t)argv[font ? 11 : 4] != 1) return;
      const int color = 1 << 24 | ((int)(intptr_t)argv[from] & 255) << 16 | ((int)(intptr_t)argv[from + 1] & 255) << 8 | ((int)(intptr_t)argv[from + 2] & 255);
      if (InkOf(id) == color) return;
      Inks[id & 4095] = PartInk{id, color};
      if (Part *p = Find(id)) { p->color = color; p->reported = false; }
    }
    __except (EXCEPTION_EXECUTE_HANDLER) {}
  }
  // The message window put away with its text (ランス03（兰斯03）: at a change of scene). The library has no word for it, and an emptied
  // window alone says nothing: every turn of a page begins so, and MeguLit keeps the old page the moment until the next one comes. What
  // is left out then is the picture the text stood on: a part hung on the same parent, with the whole text inside it
  static struct { bool any; int parent; long x, y, r, b; } Page = {};
  static bool Shut = false;
  static void Closed() { if (Shut && !NP) { Shut = false; Page = {}; PutSimple('w'); } }
  static void InPage(const Part &p)
  {
    if (!Page.any) Page = {true, H[K_PARTS].lib.fn[R_PARENT] >= 0 ? AskInt(R_PARENT, p.id, 0) : 0, p.x, p.y, p.x + p.w, p.y + p.h};
    if (p.x < Page.x) Page.x = p.x;
    if (p.y < Page.y) Page.y = p.y;
    if (p.x + p.w > Page.r) Page.r = p.x + p.w;
    if (p.y + p.h > Page.b) Page.b = p.y + p.h;
  }
  static void NoteShow(int id, bool show)
  {
    if (!Page.any || Page.parent <= 0 || Find(id) || AskInt(R_PARENT, id, 0) != Page.parent) return;
    const long x = AskInt(R_X, id, 1), y = AskInt(R_Y, id, 1);
    if (x > Page.x || y > Page.y || x + AskInt(R_W, id, 1) < Page.r || y + AskInt(R_H, id, 1) < Page.b) return;
    if (show) Shut = false;
    else if (H[K_PARTS].lib.fn[R_SHOW] < 0 || AskInt(R_SHOW, id, 0)) { Shut = true; Closed(); }
  }
  static void Report(const Part &p)
  {
    InPage(p);
    Ev e = {}; e.kind = 'g'; e.hid = p.hidden; e.m = p.m; e.id = p.id; e.index = p.index; e.chars = p.chars;
    e.x = p.x; e.y = p.y; e.w = p.w; e.h = p.h; e.color = p.color; e.len = p.len; memcpy(e.text, p.text, (size_t)p.len);
    Put(e);
  }
  // where the engine has the part now; a part is reported once two looks a clock tick apart agree (the script sets the text
  // first and the place after it), and again when it moved. false: the engine has no such part any more. Back to the title the script
  // starts over and its parts go without a release: the sentence was still told as standing, and MeguLit drew it over the title
  static bool Look(Part &p)
  {
    const long x = AskInt(R_X, p.id, p.state), y = AskInt(R_Y, p.id, p.state), w = AskInt(R_W, p.id, p.state), h = AskInt(R_H, p.id, p.state);
    if (p.seen && p.w > 0 && p.h > 0 && w <= 0 && h <= 0) return false;
    const bool same = p.seen && x == p.x && y == p.y && w == p.w && h == p.h;
    p.x = x; p.y = y; p.w = w; p.h = h; p.seen = true;
    if (same && !p.reported && w > 0 && h > 0) { p.reported = true; Report(p); }
    else if (!same && p.reported) p.reported = false;
    return true;
  }
  // The game writes its parts into a saved game, and into the scenes its back scene screen shows again (ランス03（兰斯03）: one a page):
  // with the alpha the script asked for. What is loaded from there is not a part known here, so nothing would ever give it its text back
  static bool Writes(const Lib &l, int fn) { return fn == l.fn[R_SAVE] || fn == l.fn[R_SAVEPART] || fn == l.fn[R_SAVEBACK] || fn == l.fn[R_SAVEONE]; }
  static void Lift(bool on) { for (int i = 0; i < NP; i++) if (P[i].hidden) SetAlpha(P[i].id, on ? P[i].want : 0); }
  static void GiveBack()
  {
    for (int i = 0; i < NP; i++) if (P[i].hidden) SetAlpha(P[i].id, P[i].want);
    NP = 0; Q = Queue{}; Applied = 0; HeldLate = false; Shut = false; Page = {};
    PutSimple('r');
  }
  // a part is on the screen while it and every part it hangs on are shown and not faded out
  static bool OnScreen(int id)
  {
    const int *fn = H[K_PARTS].lib.fn;
    for (int depth = 0; id > 0 && depth < 8; depth++)
    {
      if (AskInt(R_GETALPHA, id, 0) < 128 || (fn[R_SHOW] >= 0 && !AskInt(R_SHOW, id, 0))) return false;
      if (fn[R_PARENT] < 0) break;
      id = AskInt(R_PARENT, id, 0);
    }
    return true;
  }
  static void (*LookLoose)() = nullptr;   // a game with a sprite a character finds its choices itself (Stoat below)
  static void LookOptions()
  {
    if (LookLoose) { LookLoose(); return; }
    if (!Options::Due()) return;
    for (int i = 0; i < Options::N; i++)
    {
      Options::Opt &o = Options::O[i]; const int id = (int)o.id;
      o.up = OnScreen(id); o.color = InkOf(id);
      if (o.up) { o.x = AskInt(R_X, id, o.state); o.y = AskInt(R_Y, id, o.state); o.w = AskInt(R_W, id, o.state); o.h = AskInt(R_H, id, o.state); }
    }
    Options::Tell();
  }
  // every text the parts get, also while nobody reads: a choice that is up when learning mode is switched on is told then
  static void NoteOption(int fn, void **argv)
  {
    __try
    {
      const Lib &l = H[K_PARTS].lib; const int id = (int)(intptr_t)argv[0];
      if (fn == l.fn[R_RELEASE]) { Options::Drop((uintptr_t)id); return; }
      if (fn != l.fn[R_TEXT]) return;
      const char *s = Str(argv[1]); const int len = s ? (int)strnlen(s, MaxCaption + 1) : 0, state = (int)(intptr_t)argv[2];
      for (int i = 0; i < Options::N; i++) if (Options::O[i].id == (uintptr_t)id && Options::O[i].state != state) return;
      if (!IsCaption(s, len)) { Options::Drop((uintptr_t)id); return; }
      if (Options::Opt *o = Options::Add((uintptr_t)id, 0, s, len)) o->state = state;
    }
    __except (EXCEPTION_EXECUTE_HANDLER) {}
  }
  static void Tick()
  {
    // GetTickCount moves in steps of 15 or 16 ms: any step is the next look (asking for 16 skipped every step of 15)
    const DWORD now = GetTickCount();
    if (now - Ticked < 10) return;
    Ticked = now;
    if (Hide) HeldLate = false;
    else if (Applied && Hold && NP && now - PartsHeldAt >= PartsHeldFor) HeldLate = true;
    const LONG hide = Hide || (Hold && !HeldLate);
    if (hide != Applied)
    {
      Applied = hide; PartsHeldAt = now;
      for (int i = 0; i < NP; i++) { P[i].hidden = hide != 0; SetAlpha(P[i].id, hide ? 0 : P[i].want); }
      PutSimple('h', hide ? 1 : 0);
    }
    const bool all = now - Looked >= 250;
    if (all) Looked = now;
    for (int i = 0; i < NP;)
    {
      if (P[i].covered || (!all && P[i].reported) || Look(P[i])) i++;
      else { PutSimple('x', P[i].id); Drop(&P[i]); }
    }
    Closed();
    LookOptions();
  }
  // The back scene screen shows an older page in the message's own place; the sentence that waits behind it is off the screen until it closes
  static void Behind(bool on)
  {
    for (int i = 0; i < NP; i++)
    {
      Part &p = P[i];
      if (p.covered == on) continue;
      if (p.reported) PutSimple('x', p.id);
      p.covered = on; p.seen = p.reported = false;
    }
  }
  // before the library's own routine; true: the call is answered here and the routine is not run
  static bool Before(int kind, int fn, void **argv)
  {
    const Lib &l = H[kind].lib;
    if (kind == K_LOG)
    {
      if (fn != l.fn[R_ADD]) return false;
      const char *s = Str(argv[0]);
      const int len = s ? (int)strnlen(s, MaxPiece) : 0;
      if (!len) return false;
      Ev e = {}; e.kind = 'm'; e.id = (int)(intptr_t)argv[1]; e.len = len; memcpy(e.text, s, (size_t)len);
      e.m = Push(Q, (const uint8_t *)s, len, e.id);
      Put(e);
      return false;
    }
    Tick();
    if (fn == l.fn[R_ALPHA])
    {
      Part *p = Find((int)(intptr_t)argv[0]);
      if (!p) return false;
      p->want = (int)(intptr_t)argv[1];
      return p->hidden;
    }
    if (fn == l.fn[R_RELEASE])
    {
      Part *p = Find((int)(intptr_t)argv[0]);
      if (p) { PutSimple('x', p->id); Drop(p); Closed(); }
    }
    if (fn == l.fn[R_BACK] || fn == l.fn[R_BACKEND]) Behind(fn == l.fn[R_BACK]);
    if (fn == l.fn[R_SETSHOW]) NoteShow((int)(intptr_t)argv[0], *(const uint8_t *)&argv[1] != 0);
    return false;
  }
  // The log of a game with a sprite a character (cloud sample S49) opened over the message: its first character that was the last
  // row's too was taken for the message begun again, one character too many, and the line lost its place at the next Alt+H.
  // The message's own first sprite still stands, so that is the log's
  static int Setting = 0;   // the sprite whose text is set now
  static bool Standing(unsigned m) { for (int i = 0; i < NP; i++) if (P[i].m == m && !P[i].index && P[i].id != Setting) return true; return false; }
  // part `id` shows characters of message m from now on
  static void Own(int id, int state, unsigned m, int index, const char *s, int len)
  {
    Part *p = Find(id);
    if (!p)
    {
      if (NP == MaxParts) return;
      if (!NP) { Shut = false; Page = {}; }
      p = &P[NP++]; *p = Part{}; p->id = id; p->want = AskInt(R_GETALPHA, id, 0); p->color = InkOf(id);
    }
    p->state = state; p->m = m; p->index = index; p->len = len; memcpy(p->text, s, (size_t)len);
    p->chars = 0;
    for (int i = 0; i < len;) { i += CharLen((const uint8_t *)s + i, len - i); p->chars++; }
    p->seen = p->reported = p->covered = false;
    if (Applied) { p->hidden = true; PartsHeldAt = GetTickCount(); SetAlpha(id, 0); }
  }
  static bool (*Restart)(unsigned seq) = nullptr;   // whether a message may not begin again by its characters (Take, standing)
  static void After(int kind, int fn, void **argv, void *ret)
  {
    if (kind != K_PARTS) return;
    const Lib &l = H[kind].lib;
    if (fn == l.fn[R_GETALPHA])
    {
      const Part *p = Find((int)(intptr_t)argv[0]);
      if (p && p->hidden) *(int *)ret = p->want;
      return;
    }
    if (fn != l.fn[R_TEXT]) return;
    const int id = (int)(intptr_t)argv[0];
    const char *s = Str(argv[1]);
    const int len = s ? (int)strnlen(s, 17) : 0;
    Part *p = Find(id);
    unsigned m = 0; int index = 0;
    Setting = id;
    const bool mine = len > 0 && len <= 16 && Take(Q, (const uint8_t *)s, len, &m, &index, 0, Restart ? Restart : LookLoose ? Standing : nullptr);
    if (Trace && len)
    {
      Ev e = {}; e.kind = 't'; e.id = id; e.index = (int)(intptr_t)argv[2]; e.chars = mine; e.len = len > 16 ? 16 : len; memcpy(e.text, s, (size_t)e.len);
      Put(e);
    }
    if (!mine)
    {
      // the part shows something else now: it is the game's again
      if (p) { if (p->hidden) SetAlpha(id, p->want); PutSimple('x', id); Drop(p); }
      return;
    }
    Options::Drop((uintptr_t)id);   // a character of the message that is a caption too
    Own(id, (int)(intptr_t)argv[2], m, index, s, len);
  }
  static bool BeforeSafe(int kind, int fn, void **argv)
  {
    __try { return Before(kind, fn, argv); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
  }
  static void AfterSafe(int kind, int fn, void **argv, void *ret)
  {
    __try { After(kind, fn, argv, ret); } __except (EXCEPTION_EXECUTE_HANDLER) {}
  }
  static void GiveBackSafe()
  {
    __try { GiveBack(); } __except (EXCEPTION_EXECUTE_HANDLER) { NP = 0; }
  }
  template <int K> static bool __cdecl Gate(int fn, void **argv, void *ret)
  {
    const Call orig = H[K].orig;
    if (K == K_PARTS) { NoteOption(fn, argv); NoteInk(fn, argv); }
    if (!On)
    {
      if (K == K_PARTS && (NP || Applied)) GiveBackSafe();
      return orig(fn, argv, ret);
    }
    if (BeforeSafe(K, fn, argv)) return true;
    const Lib &l = H[K].lib;
    const bool saves = K == K_PARTS && Applied && Writes(l, fn);
    if (saves) Lift(true);
    const bool r = orig(fn, argv, ret);
    if (saves) Lift(false);
    AfterSafe(K, fn, argv, ret);
    return r;
  }

  // ---- the games of 2007 to 2010: a sprite a character, through functions StoatSpriteEngine.dll exports ----
  // ---- what stands in front of the message (the sprite libraries that are DLLs) ----
  // A page the game opens over its message (its settings) leaves the message's sprites as they are and draws an opaque sprite
  // over them; a window the player hides has its sprites switched off. The library knows both. A library that does not
  // export all of this is not asked, and its message counts as visible
  namespace Covers
  {
    static int(__cdecl *Count)() = nullptr;
    static int(__cdecl *Using)(int) = nullptr, (__cdecl *Show)(int) = nullptr, (__cdecl *Z)(int) = nullptr, (__cdecl *Rate)(int) = nullptr, (__cdecl *Method)(int) = nullptr, (__cdecl *ExistAlpha)(int) = nullptr;
    static int(__cdecl *X)(int) = nullptr, (__cdecl *Y)(int) = nullptr, (__cdecl *W)(int) = nullptr, (__cdecl *H)(int) = nullptr;
    static int(__cdecl *AlphaAt)(int, int, int) = nullptr;
    struct Cover { int sp, z; long x, y, w, h; bool alpha; };
    static Cover Over[32]; static int N = 0;
    static DWORD At = 0;
    // the library's calls stay known when the game loads it again
    static void Load(HMODULE m, volatile LONG *returned)
    {
      const struct { const char *name; void **to; } calls[] = {
        {"SP_IsUsing", (void **)&Using}, {"SP_GetShow", (void **)&Show}, {"SP_GetZ", (void **)&Z}, {"SP_GetBlendRate", (void **)&Rate},
        {"SP_GetDrawMethod", (void **)&Method}, {"SP_ExistAlpha", (void **)&ExistAlpha}, {"SP_GetPosX", (void **)&X}, {"SP_GetPosY", (void **)&Y},
        {"SP_GetWidth", (void **)&W}, {"SP_GetHeight", (void **)&H}, {"SP_GetAMapValue", (void **)&AlphaAt}};
      bool all = true;
      for (const auto &c : calls) { all = (*c.to = (void *)GetProcAddress(m, c.name)) != nullptr && all; ModuleReturn::Follow(c.to, returned); }
      Count = all ? (int(__cdecl *)())GetProcAddress(m, "SP_Count") : nullptr;
      ModuleReturn::Follow((void **)&Count, returned);
    }
    static bool Due() { if (!Count || GetTickCount() - At < 100) return false; At = GetTickCount(); return true; }
    // the opaque sprites above `low` that are not the message's own
    template <typename Own> static void Collect(int low, Own own)
    {
      N = 0;
      for (int sp = 0, left = Count(); sp < 0x10000 && left > 0 && N < 32; sp++)
      {
        if (!Using(sp)) continue;
        left--;
        const int z = Z(sp);
        if (z <= low || own(sp) || !Show(sp) || Rate(sp) < 255 || Method(sp)) continue;
        Over[N++] = Cover{sp, z, X(sp), Y(sp), W(sp), H(sp), ExistAlpha(sp) != 0};
      }
    }
    // whether the point of the message's sprite is not on the screen; `shown`: the sprite was on it before (a script may draw
    // the text first and show the sprite after)
    static bool Hidden(int sp, long x, long y, bool &shown)
    {
      const bool show = Show(sp) != 0; shown = shown || show;
      if (shown && !show) return true;
      const int z = Z(sp);
      for (int k = 0; k < N; k++)
      {
        const Cover &c = Over[k]; const long dx = x - c.x, dy = y - c.y;
        if (c.z > z && dx >= 0 && dy >= 0 && dx < c.w && dy < c.h && (!c.alpha || AlphaAt(c.sp, dx, dy) >= 255)) return true;
      }
      return false;
    }
  }

  // ---- games without a log library: the message is what the script machine hands over ----
  static bool VmProven = false;   // a character of such a message was drawn by the calls that are watched: `on:` is told with it
  static void VmTell(const Piece &p)
  {
    Ev e = {}; e.kind = 'm'; e.id = p.win; e.m = p.seq; e.len = p.len; memcpy(e.text, p.text, (size_t)p.len);
    Put(e);
  }
  static void VmSaid(const char *text, size_t size)
  {
    if (!On || !size) return;
    if (Push(Q, (const uint8_t *)text, size > MaxPiece ? MaxPiece : (int)size, 0) && VmProven) VmTell(Q.q[Q.n - 1]);
  }
  static void VmProve(unsigned m)
  {
    VmProven = true; PutSimple('o');
    for (int i = 0; i < Q.n; i++) if (Q.q[i].seq >= m) VmTell(Q.q[i]);
  }

  namespace Stoat
  {
    typedef int(__cdecl *F0)();
    typedef int(__cdecl *F1)(int);
    typedef int(__cdecl *F2)(int, int);
    typedef int(__cdecl *FT)(int, void *);
    static F0 Frame = nullptr, DeleteAll = nullptr;
    static F1 Rate = nullptr, Delete = nullptr, PosX = nullptr, PosY = nullptr, Width = nullptr, Height = nullptr;
    static F2 SetRate = nullptr;
    static FT SetText = nullptr;
    typedef int(__cdecl *F3)(int, int, int);
    static F3 SetDash = nullptr;
    static volatile LONG Ready = 0, Returned = 0;   // Returned: the library was loaded again, no sprite of before is in it
    static int Tries = 0;
    // the parts library's routine, with the roles as its function numbers
    static bool __cdecl Named(int role, void **argv, void *ret)
    {
      const int sp = (int)(intptr_t)argv[0];
      int r = 0;
      switch (role)
      {
      case R_ALPHA: r = SetRate(sp, (int)(intptr_t)argv[1]); break;
      case R_GETALPHA: r = Rate(sp); break;
      case R_X: r = PosX(sp); break;
      case R_Y: r = PosY(sp); break;
      case R_W: r = Width(sp); break;
      case R_H: r = Height(sp); break;
      }
      *(int *)ret = r;
      return true;
    }
    // the characters that are not the message's, in the order the game set them: a caption is a row of them, whole. Where they
    // stand is set after the text, so the rows are put together when they are looked at
    struct Loose { int sp, len /* 0: a line drawn for dashes */; char text[4]; };
    enum { MaxLoose = 384 };
    static Loose L[MaxLoose]; static int NL = 0;
    static void Unloose(int sp) { for (int i = 0; i < NL; i++) if (L[i].sp == sp) { memmove(L + i, L + i + 1, sizeof(Loose) * (size_t)(--NL - i)); return; } }
    static void Loosen(int sp, void *text)
    {
      __try
      {
        Unloose(sp);
        const char *s = Str(text); const int len = s ? (int)strnlen(s, 5) : 0;
        if (len < 1 || len > 4) return;
        if (NL == MaxLoose) memmove(L, L + 1, sizeof(Loose) * (size_t)--NL);
        L[NL].sp = sp; L[NL].len = len; memcpy(L[NL++].text, s, (size_t)len);
      }
      __except (EXCEPTION_EXECUTE_HANDLER) {}
    }
    static void LookRows()
    {
      if ((!NL && !Options::Told) || GetTickCount() - Options::At < 100) return;
      Options::At = GetTickCount(); Options::N = 0;
      for (int i = 0; i < NL;)
      {
        const int first = L[i].sp; char row[MaxCaption]; int n = 0;
        const long x = PosX(first), y = PosY(first), h = Height(first); long right = x;
        for (; i < NL && n + L[i].len <= MaxCaption; i++)
        {
          if (!L[i].len) break;
          const long at = PosX(L[i].sp);
          if (labs(PosY(L[i].sp) - y) > 2 || at + 2 < right || at - right > h) break;
          memcpy(row + n, L[i].text, (size_t)L[i].len); n += L[i].len; right = at + Width(L[i].sp);
        }
        if (!n) { i++; continue; }
        if (!IsCaption(row, n)) continue;
        Options::Opt *o = Options::Add((uintptr_t)first, 0, row, n); if (!o) return;
        bool shown = true;
        o->x = x; o->y = y; o->w = right - x; o->h = h;
        o->up = Rate(first) >= 128 && (!Covers::Count || !Covers::Hidden(first, x + Width(first) / 2, y + h / 2, shown));
      }
      Options::Tell();
    }
    // The page the player reads: the rows of it that have been drawn. A look back at the scene before (S49: BACK) deletes its
    // characters and draws another sentence, all at once and with no message of the script machine, and going on draws the page
    // again in the same way. A character alone does not tell the two apart, the whole page does: only then it is the message's
    static Piece Page[8]; static int Rows = 0;
    static bool Never(unsigned) { return true; }
    static bool Stands(int but)
    {
      for (int i = 0; i < NP; i++) if (P[i].id != but) for (int k = 0; k < Rows; k++) if (Page[k].seq == P[i].m) return true;
      return false;
    }
    static void NotePage(int sp)
    {
      const AliceDraw::Part *p = Find(sp);
      if (!p) return;
      if (!Stands(sp)) Rows = 0;
      for (int k = 0; k < Rows; k++) if (Page[k].seq == p->m) return;
      for (int i = 0; i < Q.n && Rows < 8; i++) if (Q.q[i].seq == p->m) { Page[Rows++] = Q.q[i]; return; }
    }
    static bool Beside(int left, int right)
    {
      const long h = Height(left), gap = PosX(right) - PosX(left) - Width(left);
      return labs(PosY(left) - PosY(right)) <= 2 && gap >= -2 && gap <= h;
    }
    // how many characters loose from `from` on are the whole page; own: they are taken
    static int Whole(int from, bool own)
    {
      int k = from;
      for (int r = 0; r < Rows; r++)
      {
        const Piece &p = Page[r];
        for (int cur = 0, index = 0; cur < p.len;)
        {
          int n = CharLen(p.text + cur, p.len - cur);
          if (Blank(p.text + cur, n)) { cur += n; continue; }
          while (k < NL && L[k].len && Blank((const uint8_t *)L[k].text, L[k].len)) k++;
          if (k == NL) return 0;
          if (L[k].len) { n = L[k].len; if (p.len - cur < n || memcmp(p.text + cur, L[k].text, (size_t)n)) return 0; }
          else
          {
            n = 0;
            while (n < 16 && p.len - cur - n >= 2 && p.text[cur + n] == 0x81 && p.text[cur + n + 1] == 0x5c) n += 2;
            if (!n) return 0;
          }
          if (own) Own(L[k].sp, 0, p.seq, index, (const char *)p.text + cur, n);
          for (int i = 0; i < n;) { i += CharLen(p.text + cur + i, n - i); index++; }
          cur += n; k++;
        }
      }
      return k - from;
    }
    static void LookPage()
    {
      if (!Rows || !NL || Stands(-1)) return;
      for (int i = 0; i < NL; i++)
      {
        const int n = Whole(i, false);
        if (!n || (i && Beside(L[i - 1].sp, L[i].sp)) || (i + n < NL && Beside(L[i + n - 1].sp, L[i + n].sp))) continue;
        Whole(i, true);
        memmove(L + i, L + i + n, sizeof(Loose) * (size_t)(NL - i - n)); NL -= n;
        return;
      }
    }
    // A saved game read back (S49): every sprite is deleted at once, then the sentence the save stands at is drawn, all of it at once
    // and with no message of the script machine: no page seen here. The log page clears the screen the same way, a look back at the
    // scene before does not (it deletes its characters one by one). What is written where the message stood is the sentence. In a
    // session that has shown none, it is the only thing written on the screen, and ends like a sentence.
    static bool Cleared = false; static unsigned Heard = 0; static uint32_t Stood = 0;
    static struct { bool known; long x, y, w, h; } MsgAt = {};
    static bool Ends(const uint8_t *s, int n)
    {
      if (n < 2 || s[n - 2] != 0x81) return false;
      switch (s[n - 1]) { case 0x42: case 0x48: case 0x49: case 0x63: case 0x64: case 0x6a: case 0x76: case 0x78: case 0xf4: return true; } // 。？！…‥）」』♪
      return false;
    }
    // the rows from L[i] on that stand below each other, as text; returns how many characters were taken
    struct Row { uint8_t text[MaxPiece]; int len; };
    static int Block(int i, Row *rows, int *count)
    {
      const long x = PosX(L[i].sp), h = Height(L[i].sp); long y = PosY(L[i].sp); int k = i; *count = 0;
      while (k < NL && *count < 8)
      {
        const long at = PosY(L[k].sp), left = PosX(L[k].sp);
        if (k > i && (at <= y + 2 || at - y > h * 5 / 2 || labs(left - x) > h * 2)) break;
        Row &r = rows[(*count)++]; r.len = 0; y = at;
        for (const int first = k; k < NL && (k == first || Beside(L[k - 1].sp, L[k].sp)); k++)
        {
          char dash[17]; const char *s = L[k].text; int n = L[k].len;
          if (!n)
          {
            for (long units = h > 0 ? (Width(L[k].sp) + h / 2) / h : 0; n < 16 && n / 2 < units; n += 2) { dash[n] = (char)0x81; dash[n + 1] = 0x5c; }
            s = dash;
          }
          if (r.len + n > MaxPiece) return 0;
          memcpy(r.text + r.len, s, (size_t)n); r.len += n;
        }
        if (!r.len) return 0;
      }
      return k - i;
    }
    static void LookLoaded()
    {
      for (int i = 0; Rows && i < NP; i++) if (P[i].m == Page[0].seq && !P[i].index) MsgAt = {true, PosX(P[i].id), PosY(P[i].id), Width(P[i].id), Height(P[i].id)};
      if (!Cleared) return;
      if (NP || Q.seq != Heard) { Cleared = false; return; }
      uint32_t stand = (uint32_t)NL;
      for (int i = 0; i < NL; i++) { const long at[3] = {L[i].sp, PosX(L[i].sp), PosY(L[i].sp)}; stand = stand * 31 + CaptionHash((const uint8_t *)at, sizeof at); }
      const bool rest = stand == Stood; Stood = stand;
      if (!NL || !rest) return;   // where they stand is set after the text
      static Row rows[8]; int count = 0, n = 0, i = 0;
      if (MsgAt.known)
      {
        for (; i < NL && !n; i++)
        {
          const long dx = PosX(L[i].sp) - MsgAt.x;
          if (labs(PosY(L[i].sp) - MsgAt.y) <= 2 && Height(L[i].sp) == MsgAt.h && (labs(dx) <= 2 || labs(dx - MsgAt.w) <= 2) && !(i && Beside(L[i - 1].sp, L[i].sp))) { n = Block(i, rows, &count); break; }
        }
      }
      else if ((n = Block(0, rows, &count)) != NL || !Ends(rows[count - 1].text, rows[count - 1].len) || (rows[0].text[0] == 0x81 && rows[0].text[1] == 0x79)) n = 0;
      if (!n || (count == 1 && IsCaption((const char *)rows[0].text, rows[0].len))) return;
      const unsigned first = Q.seq + 1;
      for (int r = 0; r < count; r++) VmSaid((const char *)rows[r].text, (size_t)rows[r].len);
      Rows = 0;
      for (int k = 0; k < Q.n; k++) if (Q.q[k].seq >= first)
      {
        Page[Rows++] = Q.q[k];
        Q.q[k].cur = Q.q[k].len; Q.q[k].first = 1;   // drawn: the next message's characters are looked for behind it
      }
      Cleared = false;
      LookPage();
      if (NP && !VmProven) VmProve(first);
    }
    static void LookPageSafe() { __try { LookPage(); LookLoaded(); } __except (EXCEPTION_EXECUTE_HANDLER) { Rows = 0; Cleared = false; } }
    static int __cdecl OnSetText(int sp, void *text)
    {
      const int r = SetText(sp, text);
      Loosen(sp, text);
      if (!On) return r;
      void *argv[4] = {(void *)(intptr_t)sp, text, nullptr, nullptr};
      int unused = r;
      AfterSafe(K_PARTS, R_TEXT, argv, &unused);
      const AliceDraw::Part *p = VmProven ? nullptr : Find(sp);
      if (p) VmProve(p->m);
      if (Find(sp)) { Unloose(sp); NotePage(sp); }
      return r;
    }
    // several dashes in a row are one sprite, a line of a width and a height: the text it stands for is the message's
    struct Line { virtual const char *Get() { return text; } char text[20]; };
    static int __cdecl OnSetDash(int sp, int width, int height)
    {
      const int r = SetDash(sp, width, height);
      Unloose(sp);
      if (NL == MaxLoose) memmove(L, L + 1, sizeof(Loose) * (size_t)--NL);
      L[NL] = Loose{}; L[NL++].sp = sp;
      if (!On) return r;
      Line line = {}; const int n = Dashes(Q);
      for (int i = 0; i < n; i += 2) { line.text[i] = (char)0x81; line.text[i + 1] = 0x5c; }
      void *argv[4] = {(void *)(intptr_t)sp, &line, nullptr, nullptr};
      int unused = r;
      AfterSafe(K_PARTS, R_TEXT, argv, &unused);
      const AliceDraw::Part *p = VmProven ? nullptr : Find(sp);
      if (p) VmProve(p->m);
      if (Find(sp)) { Unloose(sp); NotePage(sp); }
      return r;
    }
    // ---- the buttons beside the message ----
    // The script asks the library, for every button that is up, whether the pointer is in it. A sprite it asks that of is a
    // button for as long as it is shown; one with the message's characters in it is the window they stand in
    static F3 PtIn = nullptr, PtInRect = nullptr;
    namespace Keys
    {
      enum { MaxKeys = 32 };
      static int K[MaxKeys]; static int N = 0;
      static uint32_t Last = 0, Told = 0; static DWORD At = 0;
      static void Note(int sp) { for (int i = 0; i < N; i++) if (K[i] == sp) return; if (N < MaxKeys) K[N++] = sp; }
      static void Drop(int sp) { for (int i = 0; i < N; i++) if (K[i] == sp) { K[i] = K[--N]; return; } }
      static bool Up(int sp, long *at)
      {
        if (!Covers::Count || !Covers::Using(sp) || !Covers::Show(sp)) return false;
        at[0] = PosX(sp); at[1] = PosY(sp); at[2] = Width(sp); at[3] = Height(sp);
        if (at[2] <= 0 || at[3] <= 0) return false;
        for (int i = 0; i < NP; i++)
        {
          const long x = PosX(P[i].id) + Width(P[i].id) / 2 - at[0], y = PosY(P[i].id) + Height(P[i].id) / 2 - at[1];
          if (x >= 0 && y >= 0 && x < at[2] && y < at[3]) return false;
        }
        return true;
      }
      // told while a message is up, once two looks agree
      static void Look()
      {
        if (!NP || (!N && !Told) || GetTickCount() - At < 100) return;
        At = GetTickCount();
        long at[MaxKeys][4]; int n = 0; uint32_t sum = 0;
        for (int i = 0; i < N; i++) if (Up(K[i], at[n])) { sum += CaptionHash((const uint8_t *)at[n], sizeof at[n]) * 31 + 1; n++; }
        const bool rest = sum == Last; Last = sum;
        if (!rest || sum == Told) return;
        Told = sum;
        if (!n) { PutSimple('k'); return; }
        for (int i = 0; i < n; i++) { Ev e = {}; e.kind = 'k'; e.id = i; e.index = n; e.x = at[i][0]; e.y = at[i][1]; e.w = at[i][2]; e.h = at[i][3]; Put(e); }
      }
      static void LookSafe() { __try { Look(); } __except (EXCEPTION_EXECUTE_HANDLER) { N = 0; } }
      static void Again() { Told = 0; }   // a new reader has heard of none
    }
    static int __cdecl OnPtIn(int sp, int x, int y) { Keys::Note(sp); return PtIn(sp, x, y); }
    static int __cdecl OnPtInRect(int sp, int x, int y) { Keys::Note(sp); return PtInRect(sp, x, y); }
    static int __cdecl OnSetRate(int sp, int rate)
    {
      void *argv[4] = {(void *)(intptr_t)sp, (void *)(intptr_t)rate, nullptr, nullptr};
      return On && BeforeSafe(K_PARTS, R_ALPHA, argv) ? 1 : SetRate(sp, rate);
    }
    static int __cdecl OnRate(int sp)
    {
      int r = Rate(sp);
      void *argv[4] = {(void *)(intptr_t)sp, nullptr, nullptr, nullptr};
      if (On) AfterSafe(K_PARTS, R_GETALPHA, argv, &r);
      return r;
    }
    static int __cdecl OnDelete(int sp)
    {
      void *argv[4] = {(void *)(intptr_t)sp, nullptr, nullptr, nullptr};
      if (On) BeforeSafe(K_PARTS, R_RELEASE, argv);
      Unloose(sp); Keys::Drop(sp);
      return Delete(sp);
    }
    static void ForgetAll()
    {
      for (int i = 0; i < NP; i++) PutSimple('x', P[i].id);
      NP = 0; NL = 0; Keys::N = 0;
      Cleared = true; Heard = Q.seq; Stood = 0;
    }
    static int __cdecl OnDeleteAll() { ForgetAll(); return DeleteAll(); }
    static void CoverUp()
    {
      if ((!NP && !Options::N) || !Covers::Due()) return;
      int low = 0x7fffffff;
      for (int i = 0; i < NP; i++) { const int z = Covers::Z(P[i].id); if (z < low) low = z; }
      for (int i = 0; i < Options::N; i++) { const int z = Covers::Z((int)Options::O[i].id); if (z < low) low = z; }
      Covers::Collect(low, [](int sp) { return Find(sp) != nullptr; });
      for (int i = 0; i < NP; i++)
      {
        AliceDraw::Part &p = P[i];
        const bool covered = Covers::Hidden(p.id, PosX(p.id) + Width(p.id) / 2, PosY(p.id) + Height(p.id) / 2, p.shown);
        if (covered == p.covered) continue;
        p.covered = covered;
        if (p.reported) PutSimple('x', p.id);
        p.seen = p.reported = false;
      }
    }
    static void CoverUpSafe() { __try { CoverUp(); } __except (EXCEPTION_EXECUTE_HANDLER) { Covers::Count = nullptr; } }
    static int __cdecl OnFrame()
    {
      void *argv[4] = {};
      if (InterlockedExchange(&Returned, 0)) ForgetAll();
      if (On) LookPageSafe();
      if (On) CoverUpSafe();
      if (On) Keys::LookSafe();
      if (On) BeforeSafe(K_PARTS, -1, argv); else if (NP || Applied) GiveBackSafe();
      return Frame();
    }
    static bool Install(const Control &c)
    {
      if (Ready) return true;
      if (Failed) return false;
      // No message can come before LunaHook has found the script machine. Its other hook of this engine sits on
      // SP_SetTextSprite itself: inserted after ours it takes ours away, and without the script machine it is the game's only
      // text. So these gates come last, and that hook, whose text the message has anyway, leaves its place to them.
      if (!MeguLitVmHooked) return false;
      const char *name = c.lib[K_SPRITE].name;
      char file[48]; sprintf_s(file, "%s.dll", name);
      HMODULE m = GetModuleHandleA(file);
      if (!m) { if (++Tries >= 240) { Failed = true; State("ToMe_DRAWRUN engine=alicesoft off: %s is not loaded", file); } return false; }
      PosX = (F1)GetProcAddress(m, "SP_GetPosX"); PosY = (F1)GetProcAddress(m, "SP_GetPosY");
      Width = (F1)GetProcAddress(m, "SP_GetWidth"); Height = (F1)GetProcAddress(m, "SP_GetHeight");
      const struct { const char *name; void *gate; void **orig; } hooks[] = {
        {"SP_SetBlendRate", (void *)&OnSetRate, (void **)&SetRate}, {"SP_GetBlendRate", (void *)&OnRate, (void **)&Rate},
        {"SP_Delete", (void *)&OnDelete, (void **)&Delete}, {"SP_DeleteAll", (void *)&OnDeleteAll, (void **)&DeleteAll},
        {"Update", (void *)&OnFrame, (void **)&Frame}, {"SP_SetTextSprite", (void *)&OnSetText, (void **)&SetText}};
      bool ok = PosX && PosY && Width && Height;
      for (const auto &h : hooks) ok = ok && GetProcAddress(m, h.name);
      if (ok)
      {
        for (int r = 0; r < R_COUNT; r++) H[K_PARTS].lib.fn[r] = r;
        H[K_PARTS].orig = Named;
        RemoveHook((uintptr_t)GetProcAddress(m, "SP_SetTextSprite"), 0);
        for (const auto &h : hooks) { void *at = (void *)GetProcAddress(m, h.name); ok = ok && MH_CreateHook(at, h.gate, h.orig) == MH_OK && MH_EnableHook(at) == MH_OK; }
        // an older library may not have it
        void *dash = (void *)GetProcAddress(m, "SP_SetDashTextSprite");
        if (dash) ok = ok && MH_CreateHook(dash, (void *)&OnSetDash, (void **)&SetDash) == MH_OK && MH_EnableHook(dash) == MH_OK;
        // without these the buttons are not known, and the message is read all the same
        const struct { const char *name; void *gate; void **orig; } asks[] = {{"SP_IsPtIn", (void *)&OnPtIn, (void **)&PtIn}, {"SP_IsPtInRect", (void *)&OnPtInRect, (void **)&PtInRect}};
        for (const auto &h : asks) { void *at = (void *)GetProcAddress(m, h.name); if (at && MH_CreateHook(at, h.gate, h.orig) == MH_OK) MH_EnableHook(at); }
      }
      if (!ok) { Failed = true; State("ToMe_DRAWRUN engine=alicesoft off: %s does not export the sprite calls", file); return false; }
      for (void **at : {(void **)&PosX, (void **)&PosY, (void **)&Width, (void **)&Height}) ModuleReturn::Follow(at, &Returned);
      Covers::Load(m, &Returned);
      LookLoose = LookRows; Restart = Never;
      MeguLitVmMessage = VmSaid;
      InterlockedExchange(&Ready, 1);
      InterlockedExchange(&Installed, 1);
      // `on:` is told with the first character that is a message's: a game that draws its messages another way keeps its text streams
      Msg::Log("ToMe_ALICE sprites=%s waiting for a message", name);
      return true;
    }
  }

  // every module that came with the game (its exe and the DLLs under its folder) calls gdi32's <api> through <gate> from
  // now on; the number of import slots changed
  static LONG Import(const char *api, void *gate)
  {
    LONG patched = 0;
    wchar_t home[MAX_PATH]; const DWORD hn = GetModuleFileNameW(nullptr, home, MAX_PATH);
    if (!hn || hn >= MAX_PATH) return 0;
    wchar_t *slash = wcsrchr(home, L'\\'); if (!slash) return 0; slash[1] = 0;
    const size_t prefix = wcslen(home);
    HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPMODULE, 0);
    if (snap == INVALID_HANDLE_VALUE) return 0;
    MODULEENTRY32W me; me.dwSize = sizeof me;
    const void *real = (const void *)GetProcAddress(GetModuleHandleW(L"gdi32.dll"), api);
    for (BOOL ok = real ? Module32FirstW(snap, &me) : FALSE; ok; ok = Module32NextW(snap, &me))
    {
      if (_wcsnicmp(me.szExePath, home, prefix)) continue;
      __try
      {
        const uintptr_t base = (uintptr_t)me.modBaseAddr;
        auto dos = (IMAGE_DOS_HEADER *)base; auto nt = (IMAGE_NT_HEADERS32 *)(base + dos->e_lfanew);
        const auto &dir = nt->OptionalHeader.DataDirectory[IMAGE_DIRECTORY_ENTRY_IMPORT];
        if (!dir.VirtualAddress) continue;
        for (auto imp = (IMAGE_IMPORT_DESCRIPTOR *)(base + dir.VirtualAddress); imp->Name; imp++)
        {
          if (_stricmp((const char *)(base + imp->Name), "gdi32.dll")) continue;
          for (auto slot = (void **)(base + imp->FirstThunk); *slot; slot++)
          {
            if (*slot != real) continue;
            DWORD old;
            if (!VirtualProtect(slot, sizeof *slot, PAGE_READWRITE, &old)) continue;
            *slot = gate;
            VirtualProtect(slot, sizeof *slot, old, &old);
            patched++;
          }
        }
      }
      __except (EXCEPTION_EXECUTE_HANDLER) {}
    }
    CloseHandle(snap);
    return patched;
  }

  // ---- the games whose libraries are DLLs (2004 to 2006): text drawn into a sprite through GDI ----
  namespace Sact
  {
    typedef int(__cdecl *F1)(int);
    typedef int(__cdecl *F2)(int, void *);
    typedef int(__cdecl *F3)(int, void *, void *);
    static F3 TextDraw = nullptr;
    static F2 AddString = nullptr;
    static F3 SetTextPos = nullptr;
    static int(__cdecl *FrameUpdate)() = nullptr;
    static F1 TextClear = nullptr, Delete = nullptr, TextPosX = nullptr, TextPosY = nullptr, PosX = nullptr, PosY = nullptr;
    static volatile LONG Ready = 0, Returned = 0;   // as in Stoat
    static bool FromVm = false;   // no log library: VmSaid has the messages
    static int Tries = 0;
    struct Glyph { int sp, id; bool shown, covered; unsigned m; int index, color, len; long x, y, w, h; uint8_t text[4]; };
    enum { MaxGlyphs = 1024, MaxBound = 16 };
    static Glyph G[MaxGlyphs]; static int NG = 0, NextId = 0;
    static struct { int sp; unsigned m; } Bound[MaxBound]; static int NBound = 0;

    // ---- the message's strings as the game drew them, in its order (the game's thread). One that is held back or hidden went
    // in as blanks; one that is `shown` is on the game's screen, and is kept so that it can be taken off it again ----
    enum { Metrics = 13, MaxHeld = 512, HeldFor = 1500 };
    struct Held { int sp; bool shown; int part /* of the message: 1 yes, 0 no (its ruby), -1 drawn while MeguLit was away */; long x, y, end; int len; int tm[Metrics]; char text[MaxPiece + 1]; };
    static Held Back[MaxHeld]; static int NBack = 0;
    static DWORD HeldAt = 0; static bool Late = false;   // Late: MeguLit did not take a line in time, nothing is held until it does
    static bool Broken = false;                          // the library did not take a kept string: nothing is held or hidden any more
    // The sprites the message was drawn into. While MeguLit is away (closed, or 学习模式 off) what stands in them is still kept, so
    // that the line on the screen is told and hidden as soon as it is back, not from the next one on
    static int MsgSp[MaxBound]; static int NMsgSp = 0; static bool Away = false;
    static bool IsMsgSp(int sp) { for (int i = 0; i < NMsgSp; i++) if (MsgSp[i] == sp) return true; return false; }
    static void AddMsgSp(int sp) { if (IsMsgSp(sp)) return; if (NMsgSp == MaxBound) { memmove(MsgSp, MsgSp + 1, sizeof(int) * (MaxBound - 1)); NMsgSp--; } MsgSp[NMsgSp++] = sp; }
    static void DropMsgSp(int sp) { for (int i = NMsgSp - 1; i >= 0; i--) if (MsgSp[i] == sp) MsgSp[i] = MsgSp[--NMsgSp]; }
    static uint8_t Foreign[8192];                        // a bit a sprite: it has text in it that is not among the kept strings
    static bool HasForeign(int sp) { return Foreign[(sp & 0xffff) >> 3] >> (sp & 7) & 1; }
    static void SetForeign(int sp, bool on) { uint8_t &b = Foreign[(sp & 0xffff) >> 3]; const uint8_t bit = (uint8_t)(1 << (sp & 7)); b = on ? b | bit : b & ~bit; }
    static bool Any(bool shown) { for (int i = 0; i < NBack; i++) if (Back[i].shown == shown) return true; return false; }
    static void Forget(int sp, bool all)
    {
      for (int i = NG - 1; i >= 0; i--) if (all || G[i].sp == sp) { if (!G[i].covered) PutSimple('x', G[i].id); G[i] = G[--NG]; }
      for (int i = NBound - 1; i >= 0; i--) if (all || Bound[i].sp == sp) Bound[i] = Bound[--NBound];
      int kept = 0;
      for (int i = 0; i < NBack; i++) if (!all && Back[i].sp != sp) { if (kept != i) Back[kept] = Back[i]; kept++; }
      NBack = kept;
    }
    // the two objects SP_TextDraw is given: it asks the string for its bytes (first virtual function) and the font for its
    // values (fourth one, from index 0), and reads the 13 values at 0x00 to 0x30. Read out of both SACT2.dll seen (Rance VI,
    // Sengoku Rance): it asks nothing else of them. Another build that does is found out by DrawKept below
    struct Said1 { void **calls; const char *text; const char *__thiscall Text() { return text; } };
    struct Font1 { void **calls; int *values; int *__thiscall Values(int) { return values; } };
    static int *FontValues(void *font) { typedef int *(__thiscall *Get)(void *, int); return ((Get)(*(void ***)font)[3])(font, 0); }
    static int Ink(const int *v) { return 0x1000000 | (v[0] & 255) << 16 | (v[1] & 255) << 8 | (v[2] & 255); }
    static bool Keep(int sp, void *text, void *font, Held &h)
    {
      __try
      {
        const char *s = Str(text); const int len = s ? (int)strnlen(s, MaxPiece + 1) : 0;
        const int *v = FontValues(font);
        if (!len || len > MaxPiece || !v) return false;
        h.sp = sp; h.len = len; memcpy(h.text, s, (size_t)len); h.text[len] = 0; memcpy(h.tm, v, sizeof h.tm);
        h.x = TextPosX(sp); h.y = TextPosY(sp);
        return true;
      }
      __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
    }
    // the string as it was kept, or as many blanks, drawn at the sprite's pen; false: the library wanted more than was kept.
    // Blanks go in as the text itself: the library keeps the glyphs it has rasterised, so a character of an earlier line never
    // reaches GDI again
    static bool DrawKept(const Held &h, bool blank, int *result)
    {
      char blanks[MaxPiece + 1];
      if (blank) { Blanks((const uint8_t *)h.text, h.len, (uint8_t *)blanks); blanks[h.len] = 0; }
      const char *(__thiscall Said1::*text)() = &Said1::Text; int *(__thiscall Font1::*values)(int) = &Font1::Values;
      void *said[4] = {}, *font[4] = {};
      said[0] = *(void **)&text; font[3] = *(void **)&values;
      int tm[Metrics]; memcpy(tm, h.tm, sizeof tm);
      Said1 s = {said, blank ? blanks : h.text}; Font1 f = {font, tm};
      __try { *result = TextDraw(h.sp, &s, &f); return true; }
      __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
    }
    static void Break() { Broken = true; PutSimple('b'); }
    static bool Redraw(Held &h)
    {
      bool drawn = false; int result = 0;
      __try
      {
        const int x = TextPosX(h.sp), y = TextPosY(h.sp);
        __try { SetTextPos(h.sp, (void *)(intptr_t)h.x, (void *)(intptr_t)h.y); drawn = DrawKept(h, false, &result); }
        __finally { SetTextPos(h.sp, (void *)(intptr_t)x, (void *)(intptr_t)y); }
      }
      __except (EXCEPTION_EXECUTE_HANDLER) { drawn = false; }
      return drawn;
    }
    static void GiveBackHeld()
    {
      for (int i = 0; i < NBack; i++) if (!Back[i].shown) { if (!Redraw(Back[i]) && !Broken) Break(); Back[i].shown = true; }
      PutSimple('h', 0);
    }
    // MeguLit has the line while the game's text is on the screen (the user hides it again, or the line was drawn before
    // MeguLit had it): the text surfaces are emptied and the pens put back. Text that could not be brought back is not taken away
    static bool Empty(int sp)
    {
      __try { const int x = TextPosX(sp), y = TextPosY(sp); TextClear(sp); SetTextPos(sp, (void *)(intptr_t)x, (void *)(intptr_t)y); return true; }
      __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
    }
    static void HideShown()
    {
      for (int i = 0; i < NBound; i++) if (HasForeign(Bound[i].sp)) return;
      for (int i = 0; i < NBack; i++) if (HasForeign(Back[i].sp)) return;
      for (int i = 0; i < NBack; i++)
      {
        if (!Back[i].shown) continue;
        if (!Empty(Back[i].sp)) { Break(); return; }
        for (int j = i; j < NBack; j++) if (Back[j].sp == Back[i].sp) Back[j].shown = false;
      }
      PutSimple('h', 1);
    }
    // MeguLit is gone: the game gets its text back; what stands is kept for the next session (Resume)
    static void LetGo()
    {
      if (Any(false)) GiveBackHeld();
      if (Away) return;
      Away = true;
      if (Broken) { for (int i = 0; i < NBack; i++) SetForeign(Back[i].sp, true); NBack = 0; }
      if (!NG && !NBound && !NBack) return;
      NG = NBound = 0; Q = Queue{}; PutSimple('r');
    }
    static void CoverUp()
    {
      if ((!NG && !Options::N) || !Covers::Due()) return;
      int low = 0x7fffffff;
      for (int i = 0; i < NG; i++) if (!i || G[i].sp != G[i - 1].sp) { const int z = Covers::Z(G[i].sp); if (z < low) low = z; }
      for (int i = 0; i < Options::N; i++) { const int z = Covers::Z((int)Options::O[i].id); if (z < low) low = z; }
      Covers::Collect(low, [](int sp) { for (int i = 0; i < NBound; i++) if (Bound[i].sp == sp) return true; return false; });
      for (int i = 0; i < NG; i++)
      {
        Glyph &g = G[i];
        const bool covered = Covers::Hidden(g.sp, g.x + g.w / 2, g.y + g.h / 2, g.shown);
        if (covered == g.covered) continue;
        g.covered = covered;
        if (covered) { PutSimple('x', g.id); continue; }
        Ev e = {}; e.kind = 'g'; e.hid = NBack && !Any(true); e.m = g.m; e.id = g.id; e.index = g.index; e.chars = 1; e.color = g.color;
        e.x = g.x; e.y = g.y; e.w = g.w; e.h = g.h; e.len = g.len; memcpy(e.text, g.text, (size_t)g.len);
        Put(e);
      }
    }
    static void LookOptions()
    {
      if (!Options::Due()) return;
      for (int i = 0; i < Options::N; i++)
      {
        Options::Opt &o = Options::O[i]; const int sp = (int)o.id; bool shown = true;
        o.x = PosX(sp) + o.dx; o.y = PosY(sp) + o.dy;
        o.up = !Covers::Count || (Covers::Using(sp) && Covers::Rate(sp) >= 128 && !Covers::Hidden(sp, o.x + o.w / 2, o.y + o.h / 2, shown));
      }
      Options::Tell();
    }
    // a text that is not the message's; the scripts of 戦国ランス（战国兰斯） draw theirs a character at a time, so what stands in
    // a row so far is the text
    struct Row { int sp, len; long x, y, end; char text[MaxCaption + 2]; };
    static Row R = {-1};
    static int DrawOther(int sp, void *text, void *font)
    {
      Options::Opt *o = nullptr;
      __try
      {
        const char *s = Str(text); const int len = s ? (int)strnlen(s, MaxCaption + 1) : 0; const int *v = FontValues(font);
        if (v && len && len <= MaxCaption)
        {
          const long x = TextPosX(sp), y = TextPosY(sp);
          const bool goesOn = len <= 2 && R.sp == sp && R.y == y && labs(x - R.end) <= v[3] / 2 && R.len + len <= MaxCaption;
          if (!goesOn) { R.sp = sp; R.x = x; R.y = y; R.len = 0; }
          else Options::Drop((uintptr_t)sp, y);   // the row so far was a caption itself
          memcpy(R.text + R.len, s, (size_t)len); R.len += len;
          if (IsCaption(R.text, R.len) && (o = Options::Add((uintptr_t)sp, y, R.text, R.len)) != nullptr) { o->dx = R.x; o->h = v[3]; o->color = Ink(v); }
        }
        else R.sp = -1;
      }
      __except (EXCEPTION_EXECUTE_HANDLER) { o = nullptr; }
      SetForeign(sp, true);
      const int result = TextDraw(sp, text, font);
      if (R.sp == sp) R.end = TextPosX(sp);
      if (o) o->w = TextPosX(sp) - o->dx;
      return result;
    }
    static void CoverUpSafe() { __try { CoverUp(); LookOptions(); } __except (EXCEPTION_EXECUTE_HANDLER) { Covers::Count = nullptr; } }
    static void ResumeSafe();
    // the game draws a frame: held strings MeguLit did not take, or the user wants to see, go into their sprites now
    static int __cdecl OnFrame()
    {
      if (InterlockedExchange(&Returned, 0)) { Forget(0, true); NMsgSp = 0; memset(Foreign, 0, sizeof Foreign); }
      if (!On) LetGo(); else ResumeSafe();
      if (!On) {}
      else if (Hide) { Late = false; if (!Broken && Any(true)) HideShown(); }
      else if (Any(false) && (!Hold || GetTickCount() - HeldAt >= HeldFor)) { Late = Hold != 0; GiveBackHeld(); }
      if (On) CoverUpSafe();
      return FrameUpdate();
    }
    static int ScreenW = 0, ScreenH = 0;   // the game's picture, 0 not known
    // S48: the numbers on a character's card are drawn while the card still waits outside the picture. The script machine hands
    // them over like a message, but the message window is never there
    static bool Outside(int sp, int len, long size)
    {
      if (!ScreenW || !ScreenH) return false;
      const long x = PosX(sp) + TextPosX(sp), y = PosY(sp) + TextPosY(sp);
      return x >= ScreenW || y >= ScreenH || x + len * size / 2 <= 0 || y + size <= 0;
    }
    struct Run { bool mine, report; unsigned m; int index, len, color; long x0, y0, size; uint8_t text[MaxPiece]; };
    static void Bind(int sp, unsigned m) { AddMsgSp(sp); if (NBound < MaxBound) { Bound[NBound].sp = sp; Bound[NBound++].m = m; } }
    static void Begin(int sp, void *text, void *font, Run &r)
    {
      const char *s = Str(text);
      const int len = s ? (int)strnlen(s, MaxPiece + 1) : 0;
      if (!len || len > MaxPiece) return;
      int at = 0;
      while (at < NBound && Bound[at].sp != sp) at++;
      const int *v = FontValues(font); r.size = v ? v[3] : 0;   // sact_text_metrics_t of the games: red, green, blue, size, weight, face, ...
      r.color = v ? Ink(v) : 0;
      r.report = !Outside(sp, len, r.size) && Take(Q, (const uint8_t *)s, len, &r.m, &r.index, (unsigned)sp * 1000u + (unsigned)r.size);
      // anything else drawn into a sprite that holds the message (its ruby) is hidden with it, and not reported
      r.mine = r.report || at < NBound;
      if (!r.mine) return;
      if (r.report && at == NBound) Bind(sp, r.m);
      r.len = len; memcpy(r.text, s, (size_t)len);
      r.x0 = TextPosX(sp); r.y0 = TextPosY(sp);
    }
    static void End(int sp, const Run &r, bool hidden, long x1)
    {
      if (!r.report) return;
      const long left = PosX(sp), top = PosY(sp);
      long xs[MaxPiece], ws[MaxPiece]; int n = 0;
      long height = r.size;
      if (height <= 0) { int units = 0; for (int i = 0; i < r.len;) { const int c = CharLen(r.text + i, r.len - i); units += c; i += c; } height = x1 > r.x0 && units ? (x1 - r.x0) * 2 / units : 0; }
      if (height <= 0) return;
      Cells(r.text, r.len, r.x0, x1, height, xs, ws, MaxPiece, &n);
      for (int i = 0, at = 0; i < n; i++)
      {
        const int c = CharLen(r.text + at, r.len - at);
        if (NG == MaxGlyphs) break;
        Ev e = {}; e.kind = 'g'; e.hid = hidden; e.m = r.m; e.id = ++NextId; e.index = r.index + i; e.chars = 1; e.color = r.color;
        e.x = left + xs[i]; e.y = top + r.y0; e.w = ws[i]; e.h = height; e.len = c; memcpy(e.text, r.text + at, (size_t)c);
        if (!Blank(r.text + at, c))
        {
          Glyph &g = G[NG++]; g = Glyph{sp, e.id, false, false, e.m, e.index, e.color, c, e.x, e.y, e.w, e.h};
          memcpy(g.text, e.text, (size_t)c); Put(e);
        }
        at += c;
      }
    }
    static bool BeginSafe(int sp, void *text, void *font, Run &r) { __try { Begin(sp, text, font, r); } __except (EXCEPTION_EXECUTE_HANDLER) { r.mine = false; } return r.mine; }
    static void EndSafe(int sp, const Run &r, bool hidden) { __try { End(sp, r, hidden, TextPosX(sp)); } __except (EXCEPTION_EXECUTE_HANDLER) {} }
    // MeguLit is back while a message stands: its rows are told as a message each, where they were drawn
    static void Resume()
    {
      Away = false;
      int most = 0;
      for (int i = 0; i < NBack; i++) if (Back[i].tm[3] > most) most = Back[i].tm[3];
      const auto told = [&](const Held &h) { return h.part && !HasForeign(h.sp) && (h.part > 0 || h.tm[3] * 10 >= most * 7); };   // ruby is written small
      for (int i = 0; i < NBack; i++)
      {
        if (!told(Back[i])) continue;
        bool begun = false;   // in the row of an earlier string
        for (int j = 0; j < i && !begun; j++) begun = Back[j].sp == Back[i].sp && Back[j].y == Back[i].y && told(Back[j]);
        if (begun) continue;
        const auto row = [&](const Held &h) { return h.sp == Back[i].sp && h.y == Back[i].y && told(h); };
        uint8_t text[MaxPiece]; int len = 0;
        for (int j = i; j < NBack; j++) if (row(Back[j]) && len + Back[j].len <= MaxPiece) { memcpy(text + len, Back[j].text, (size_t)Back[j].len); len += Back[j].len; }
        if (FromVm && !VmProven) { VmProven = true; PutSimple('o'); for (int k = 0; k < Q.n; k++) VmTell(Q.q[k]); }
        // a message the script has said meanwhile stays the next one to be drawn
        Queue own = {}; own.seq = Q.seq; const unsigned m = Push(own, text, len, 0); Q.seq = own.seq; VmTell(own.q[0]);
        Bind(Back[i].sp, m);
        const int from = NG;
        for (int j = i; j < NBack; j++)
        {
          const Held &h = Back[j]; Run r = {}; if (!row(h)) continue;
          r.report = Take(own, (const uint8_t *)h.text, h.len, &r.m, &r.index, (unsigned)h.sp * 1000u + (unsigned)h.tm[3]);
          r.len = h.len; memcpy(r.text, h.text, (size_t)h.len); r.x0 = h.x; r.y0 = h.y; r.size = h.tm[3]; r.color = Ink(h.tm);
          End(h.sp, r, false, h.end);
        }
        for (int k = from; k < NG; k++) G[k].shown = true;
        if (Q.n < 2 && (!Q.n || Q.q[0].first)) Q = own;   // the game may draw the page again
      }
    }
    static void ResumeSafe() { if (Away) __try { Resume(); } __except (EXCEPTION_EXECUTE_HANDLER) { Away = false; } }
    static Run Now;
    static int __cdecl OnTextDraw(int sp, void *text, void *tm)
    {
      if (!On)
      {
        LetGo();
        if (!IsMsgSp(sp) || Broken || NBack == MaxHeld || !Keep(sp, text, tm, Back[NBack])) return DrawOther(sp, text, tm);
        const int at = NBack, result = TextDraw(sp, text, tm);
        Back[at].shown = true; Back[at].part = -1; Back[at].end = TextPosX(sp); NBack = at + 1;
        return result;
      }
      ResumeSafe();
      Now.mine = Now.report = false;
      if (!BeginSafe(sp, text, tm, Now)) return DrawOther(sp, text, tm);
      if (FromVm && !VmProven && Now.report) VmProve(Now.m);
      if (Hide) Late = false;
      const bool kept = !Broken && NBack < MaxHeld && Keep(sp, text, tm, Back[NBack]);
      bool hide = kept && (Hide || (Hold && !Late));
      int result = 0;
      if (hide)
      {
        // already this first time the library draws from what was kept: when it can, the same call brings the string back
        // later. When it cannot, the game's own call follows at once and the game keeps its text from here on
        hide = DrawKept(Back[NBack], true, &result);
        if (!hide) { SetTextPos(sp, (void *)(intptr_t)Back[NBack].x, (void *)(intptr_t)Back[NBack].y); Break(); }
      }
      if (!hide) result = TextDraw(sp, text, tm);
      else HeldAt = GetTickCount();
      if (kept && !Broken) { Held &h = Back[NBack++]; h.shown = !hide; h.part = Now.report; h.end = TextPosX(sp); }
      else SetForeign(sp, true);
      EndSafe(sp, Now, hide);
      return result;
    }
    static int __cdecl OnTextClear(int sp) { if (NG || NBound || NBack) Forget(sp, false); Options::Drop((uintptr_t)sp); if (R.sp == sp) R.sp = -1; SetForeign(sp, false); return TextClear(sp); }
    // 戦国ランス（战国兰斯）: a button is drawn once, copied to the sprite that is shown, and the first one deleted
    static int(__cdecl *TextCopy)(int, int) = nullptr;
    static int __cdecl OnTextCopy(int to, int from) { Options::Copy((uintptr_t)to, (uintptr_t)from); return TextCopy(to, from); }
    static int __cdecl OnDelete(int sp) { DropMsgSp(sp); if (NG || NBound || NBack) Forget(sp, false); Options::Drop((uintptr_t)sp); SetForeign(sp, false); return Delete(sp); }
    static void Said(void *text, int type)
    {
      const char *s = Str(text);
      const int len = s ? (int)strnlen(s, MaxPiece) : 0;
      if (!len) return;
      Ev e = {}; e.kind = 'm'; e.id = type; e.len = len; memcpy(e.text, s, (size_t)len);
      e.m = Push(Q, (const uint8_t *)s, len, type);
      Put(e);
    }
    static int __cdecl OnAddString(int type, void *text)
    {
      if (On) __try { Said(text, type); } __except (EXCEPTION_EXECUTE_HANDLER) {}
      return AddString(type, text);
    }
    static bool Hook(HMODULE m, const char *name, void *gate, void **orig)
    {
      void *at = (void *)GetProcAddress(m, name);
      return at && MH_CreateHook(at, gate, orig) == MH_OK && MH_EnableHook(at) == MH_OK;
    }
    // false while the DLLs are not loaded yet (looked for again); the libraries are named by the game's .ain
    static bool Install(const Control &c)
    {
      if (Ready) return true;
      if (Failed) return false;
      FromVm = !c.lib[K_SACTLOG].set;
      if (FromVm && !MeguLitVmHooked) return false;
      char file[48];
      sprintf_s(file, "%s.dll", c.lib[K_SACT].name); HMODULE sact = GetModuleHandleA(file);
      sprintf_s(file, "%s.dll", c.lib[K_SACTLOG].name); HMODULE log = FromVm ? sact : GetModuleHandleA(file);
      if (!sact || !log) { if (++Tries >= 240) { Failed = true; State("ToMe_DRAWRUN engine=alicesoft off: %s.dll or %s.dll is not loaded", c.lib[K_SACT].name, c.lib[K_SACTLOG].name); } return false; }
      TextPosX = (F1)GetProcAddress(sact, "SP_GetTextPosX"); TextPosY = (F1)GetProcAddress(sact, "SP_GetTextPosY");
      PosX = (F1)GetProcAddress(sact, "SP_GetPosX"); PosY = (F1)GetProcAddress(sact, "SP_GetPosY");
      SetTextPos = (F3)GetProcAddress(sact, "SP_SetTextPos");
      if (!TextPosX || !TextPosY || !PosX || !PosY || !SetTextPos || !GetProcAddress(sact, "Update") || !GetProcAddress(sact, "SP_TextDraw") || !GetProcAddress(sact, "SP_TextClear") || !GetProcAddress(sact, "SP_Delete") || (!FromVm && !GetProcAddress(log, "AddString")))
      { Failed = true; State("ToMe_DRAWRUN engine=alicesoft off: %s.dll does not export the text calls", c.lib[K_SACT].name); return false; }
      // the first routine SP_TextDraw calls: LunaHook's hook there gives every string the game draws, its menus too. The
      // messages alone come from the script machine, so that stream is taken away with it
      const uint8_t *every = (const uint8_t *)GetProcAddress(sact, "SP_TextDraw");
      { const uint8_t *const end = every + 0x100; while (every < end && *every != 0xe8) every++; every = every < end ? every + 5 + *(const int *)(every + 1) : nullptr; }
      if (!Hook(sact, "SP_TextClear", (void *)&OnTextClear, (void **)&TextClear) || !Hook(sact, "SP_Delete", (void *)&OnDelete, (void **)&Delete) ||
          !Hook(sact, "Update", (void *)&OnFrame, (void **)&FrameUpdate) || (!FromVm && !Hook(log, "AddString", (void *)&OnAddString, (void **)&AddString)) || !Hook(sact, "SP_TextDraw", (void *)&OnTextDraw, (void **)&TextDraw))
      { Failed = true; State("ToMe_DRAWRUN engine=alicesoft off: hook failed in %s.dll", c.lib[K_SACT].name); return false; }
      if (GetProcAddress(sact, "SP_TextCopy")) Hook(sact, "SP_TextCopy", (void *)&OnTextCopy, (void **)&TextCopy);
      for (void **at : {(void **)&TextPosX, (void **)&TextPosY, (void **)&PosX, (void **)&PosY, (void **)&SetTextPos}) ModuleReturn::Follow(at, &Returned);
      Covers::Load(sact, &Returned);
      InterlockedExchange(&Ready, 1);
      InterlockedExchange(&Installed, 1);
      if (FromVm)
      {
        MeguLitVmMessage = VmSaid;
        if (every) RemoveHook((uintptr_t)every, 0);
        Msg::Log("ToMe_ALICE sact=%s waiting for a message", c.lib[K_SACT].name);
        return true;
      }
      State("ToMe_DRAWRUN engine=alicesoft on: sact=%s log=%s", c.lib[K_SACT].name, c.lib[K_SACTLOG].name);
      return true;
    }
  }

  // ---- System 3.x (SYSTEM35.EXE, System39.exe): one TextOutA a character, into the game's own screen bitmap ----
  // The game keeps its whole screen in a DIB section, draws each character of a message or a menu into it with one
  // TextOutA, and shows the bitmap with BitBlt / StretchBlt. So each call is one character and where it stands on the
  // game's screen. The pixels under the character are kept from before the call and the pixels of it from after:
  //   - while they are still the ones it was drawn with, the character is on the screen; once they differ (the window was
  //     cleared, a picture was loaded over it) it is gone;
  //   - a message, a menu and the status lines are all drawn this way. Every character carries the engine routine that drew it
  //     (Site); MeguLit tells from the game's own script which blocks are dialogue and names their windows in the control file.
  //     Only characters of such a window are hidden, anything else stays the game's;
  //   - while MeguLit hides the game's text, the kept background is put under every such character for the length of the
  //     one blit that shows the bitmap, and the game's own pixels are put back right after. The bitmap the game works
  //     with is never left changed, so the user's switch works at once in both directions;
  //   - before MeguLit has its first line (aliceHold=1) the characters of a known window are out of sight already. No window known
  //     (the first start of a game): a character waits for a moment, until MeguLit has said whether it is dialogue. A routine whose
  //     characters came up that way (the title's menu) waits no more.
  namespace Gdi
  {
    struct Glyph { int id; HBITMAP bm; long x, y, w, h; size_t size; uint8_t *under, *ink; uint32_t site; bool in, away /* out of the blit that is going on */; int color /* as Ev */; DWORD at; int len; uint8_t text[2]; };
    struct Surf { uint8_t *bits; long w, h, stride; int bytes; bool up, known; };
    // Which way a bitmap's rows run. GetObject answers with a positive height for either kind, so it is learned from the
    // first character drawn into the bitmap: the rows that changed are where it is.
    struct Rows { HBITMAP bm; uint8_t *bits; bool up; };
    enum { MaxRows = 8 };
    static Rows Seen[MaxRows]; static int NSeen = 0;
    static void Learn(HBITMAP bm, uint8_t *bits, bool up)
    {
      if (NSeen == MaxRows) { memmove(Seen, Seen + 1, sizeof(Rows) * (MaxRows - 1)); NSeen--; }
      Seen[NSeen++] = {bm, bits, up};
    }
    enum { MaxGlyphs = 800 };
    static Glyph G[MaxGlyphs]; static int NG = 0, NextId = 0;
    static BOOL(WINAPI *RealTextOut)(HDC, int, int, LPCSTR, int) = nullptr;
    static BOOL(WINAPI *RealBitBlt)(HDC, int, int, int, int, HDC, int, int, DWORD) = nullptr;
    static BOOL(WINAPI *RealStretchBlt)(HDC, int, int, int, int, HDC, int, int, int, int, DWORD) = nullptr;
    static volatile LONG Ready = 0, Shown = 0, Told = 0;
    static HWND volatile Window = nullptr;
    static CRITICAL_SECTION Guard;
    static Win Wins[MaxWins]; static int NWin = 0;   // under Guard
    // the part of the game's bitmap its window shows (Rance 1: a 640x800 bitmap, a 640x400 window), from the blit that shows it.
    // Places are told in it, and MeguLit's windows come back in it. Not known yet (w 0): the whole bitmap
    static struct { HBITMAP bm; long x, y, w, h; } Part = {};   // under Guard
    // under Guard. LineAt: when the last character of a dialogue window came; Late: MeguLit took no line within a moment after it, and nothing
    // is held until it does. FreshAt: when the last character came while no window was known; Free: the routines that wait no more
    enum { HeldFor = 1500, FreshFor = 400, MaxFree = 32 };
    static DWORD LineAt = 0, FreshAt = 0; static bool Late = false, Waits = false;
    static uint32_t Free[MaxFree]; static int NFree = 0;
    static bool Away() { return Hide || (Hold && !Late); }
    static bool Fresh(const Glyph &g)
    {
      if (Hide || !Hold || NWin) return false;
      for (int i = 0; i < NFree; i++) if (Free[i] == g.site) return false;
      const DWORD now = GetTickCount();
      return now - FreshAt < FreshFor && now - g.at < HeldFor;
    }
    static bool Gone(const Glyph &g) { return g.in ? Away() : Fresh(g); }
    // the start of the function a return address lies in (push ebp; mov ebp, esp): a routine calls the text helper from several
    // places, and it is the same routine from each of them
    static uintptr_t Entry(uintptr_t at, uintptr_t low)
    {
      for (uintptr_t p = at - 3; p > low && at - p < 0x8000; p--)
        if (*(const uint8_t *)p == 0x55 && *(const uint8_t *)(p + 1) == 0x8b && *(const uint8_t *)(p + 2) == 0xec) return p;
      return at;
    }
    // which routine of the game draws: the functions above the text call. The two nearest belong to the shared
    // "draw these bytes" helpers (one call for each kind of character, one for each shadow); the three above them differ
    // between a message, a menu and a status line. Relative to their module, so the same in every run
#pragma optimize("y", off)   // the stack is read through the frame pointers
    static __declspec(noinline) uint32_t Site()
    {
      void *at[8];
      const USHORT n = CaptureStackBackTrace(1, 8, at, nullptr);
      uint32_t hash = 2166136261u;
      for (int i = 2; i < n && i < 5; i++)
      {
        HMODULE m = nullptr;
        if (!GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT, (LPCWSTR)at[i], &m)) break;
        const auto *nt = (const IMAGE_NT_HEADERS *)((const uint8_t *)m + ((const IMAGE_DOS_HEADER *)m)->e_lfanew);
        hash = (hash ^ (uint32_t)(Entry((uintptr_t)at[i], (uintptr_t)m + nt->OptionalHeader.BaseOfCode) - (uintptr_t)m)) * 16777619u;
      }
      return hash;
    }
#pragma optimize("", on)
    // glyph i belongs to a dialogue window: it stands in one, or goes on from the character before it that does (a longer row,
    // one more row than the window has shown so far)
    static bool Inside(int i)
    {
      const Glyph &g = G[i];
      for (int k = 0; k < NWin; k++)
      {
        const Win &w = Wins[k];
        if (w.site != g.site) continue;
        const long wx = w.x + (Part.bm == g.bm ? Part.x : 0), wy = w.y + (Part.bm == g.bm ? Part.y : 0);
        if (g.x + g.w / 2 >= wx && g.x + g.w / 2 < wx + w.w && g.y + g.h / 2 >= wy && g.y + g.h / 2 < wy + w.h) return true;
        if (!i || !G[i - 1].in || G[i - 1].site != g.site || G[i - 1].bm != g.bm) continue;
        const Glyph &p = G[i - 1];
        const long down = g.y - p.y, gap = g.x - (p.x + p.w);
        if ((labs(down) <= g.h / 2 && gap >= -g.w && gap <= 2 * g.w) || (down > g.h / 2 && down <= 2 * g.h && labs(g.x - wx) <= 2 * g.w)) return true;
        // blanks are not drawn: further on in a row, under a row of the same dialogue that reaches across them, it is still the
        // dialogue (the frame around ランス4（兰斯4）'s chapter title; core/alice-draw.cjs layout, 'beside')
        if (labs(down) > g.h / 2 || gap <= 0) continue;
        for (int j = i - 1; j >= 0; j--)
        {
          const Glyph &o = G[j];
          if (o.in && o.site == g.site && o.bm == g.bm && g.y - o.y > g.h / 2 && g.y - o.y <= 2 * g.h && o.x < g.x + g.w && g.x < o.x + o.w) return true;
        }
      }
      return false;
    }
    static void Report(const Glyph &g, long sw, long sh)
    {
      long ox = 0, oy = 0;
      if (Part.w && Part.bm == g.bm) { ox = Part.x; oy = Part.y; sw = Part.w; sh = Part.h; }
      Ev e = {}; e.kind = 'c'; e.hid = Away() && Shown && g.in; e.color = g.color; e.m = g.site; e.id = g.id; e.index = (int)sw; e.chars = (int)sh;
      e.x = g.x - ox; e.y = g.y - oy; e.w = g.w; e.h = g.h; e.len = g.len; memcpy(e.text, g.text, (size_t)g.len);
      AliceDraw::Put(e);
    }

    static bool Surface(HBITMAP bm, Surf &s)
    {
      DIBSECTION d;
      if (!bm || GetObjectA(bm, sizeof d, &d) != sizeof d || !d.dsBm.bmBits || d.dsBm.bmBitsPixel < 8) return false;
      s.bits = (uint8_t *)d.dsBm.bmBits; s.w = d.dsBm.bmWidth; s.h = d.dsBm.bmHeight; s.bytes = d.dsBm.bmBitsPixel / 8;
      s.stride = ((s.w * d.dsBm.bmBitsPixel + 31) & ~31) / 8; s.up = false; s.known = false;
      for (int i = 0; i < NSeen; i++) if (Seen[i].bm == bm && Seen[i].bits == s.bits) { s.up = Seen[i].up; s.known = true; }
      return s.w > 0 && s.h > 0;
    }
    enum Way { Keep, Put, Same };
    static bool Pixels(const Surf &s, const Glyph &g, uint8_t *store, Way way)
    {
      if (g.x < 0 || g.y < 0 || g.x + g.w > s.w || g.y + g.h > s.h) return false;
      const size_t line = (size_t)g.w * s.bytes;
      for (long r = 0; r < g.h; r++)
      {
        uint8_t *p = s.bits + (s.up ? s.h - 1 - (g.y + r) : g.y + r) * s.stride + g.x * s.bytes, *q = store + r * line;
        if (way == Keep) memcpy(q, p, line); else if (way == Put) memcpy(p, q, line); else if (memcmp(p, q, line)) return false;
      }
      return true;
    }
    static void Drop(int i, bool tell = true)
    {
      if (tell) PutSimple('x', G[i].id);
      HeapFree(GetProcessHeap(), 0, G[i].under);
      for (int k = i; k + 1 < NG; k++) G[k] = G[k + 1];   // the order they were drawn in is kept
      NG--;
    }
    static void Reset() { while (NG) Drop(NG - 1, false); PutSimple('r'); }
    // a character whose pixels are no longer the ones it was drawn with is gone
    static void Check(HBITMAP bm, const Surf &s)
    {
      for (int i = NG - 1; i >= 0; i--) if (G[i].bm == bm && !Pixels(s, G[i], G[i].ink, Same)) Drop(i);
    }
    // the colour a character came out in: the device's own, or, in a bitmap with a palette, what its first changed pixel stands for there
    static int Ink(HDC dc, const Surf &s, const Glyph &g)
    {
      if (s.bytes > 1) { const COLORREF c = GetTextColor(dc); return c >> 24 ? 0 : 1 << 24 | GetRValue(c) << 16 | GetGValue(c) << 8 | GetBValue(c); }
      for (size_t i = 0; i < g.size; i++) if (g.ink[i] != g.under[i])
      {
        RGBQUAD q; return GetDIBColorTable(dc, g.ink[i], 1, &q) == 1 ? 1 << 24 | q.rgbRed << 16 | q.rgbGreen << 8 | q.rgbBlue : 0;
      }
      return 0;
    }
    // the first character into a bitmap: drawn with both readings of its rows kept; false when the pixels do not say which
    static bool FirstChar(HDC dc, int x, int y, LPCSTR s, int n, HBITMAP bm, Surf &f, Glyph &g, BOOL &r)
    {
      uint8_t *both = (uint8_t *)HeapAlloc(GetProcessHeap(), 0, g.size * 4);
      if (!both) { r = RealTextOut(dc, x, y, s, n); return false; }
      Surf up = f, down = f; up.up = true; down.up = false;
      GdiFlush();
      Pixels(up, g, both, Keep); Pixels(down, g, both + g.size * 2, Keep);
      r = RealTextOut(dc, x, y, s, n);
      GdiFlush();
      Pixels(up, g, both + g.size, Keep); Pixels(down, g, both + g.size * 3, Keep);
      const bool a = memcmp(both, both + g.size, g.size) != 0, b = memcmp(both + g.size * 2, both + g.size * 3, g.size) != 0;
      if (a == b) { HeapFree(GetProcessHeap(), 0, both); return false; }
      if (b) memcpy(both, both + g.size * 2, g.size * 2);
      f.up = a; f.known = true; Learn(bm, f.bits, a);
      g.under = both; g.ink = both + g.size;
      return true;
    }
    static BOOL Char(HDC dc, int x, int y, LPCSTR s, int n, uint32_t site)
    {
      const uint8_t *t = (const uint8_t *)s;
      const int len = CharLen(t, n);
      HBITMAP bm = (HBITMAP)GetCurrentObject(dc, OBJ_BITMAP);
      Surf f; SIZE z; POINT o = {x, y};
      if ((len < n && t[len]) || Blank(t, len) || (GetTextAlign(dc) & 31) || !Surface(bm, f) || !GetTextExtentPoint32A(dc, s, len, &z) || !LPtoDP(dc, &o, 1))
        return RealTextOut(dc, x, y, s, n);
      Glyph g = {}; g.bm = bm;
      g.x = o.x < 0 ? 0 : o.x; g.y = o.y < 0 ? 0 : o.y;
      g.w = (o.x + z.cx > f.w ? f.w : o.x + z.cx) - g.x; g.h = (o.y + z.cy > f.h ? f.h : o.y + z.cy) - g.y;
      if (g.w <= 0 || g.h <= 0) return RealTextOut(dc, x, y, s, n);
      g.size = (size_t)g.w * g.h * f.bytes;
      BOOL r = FALSE;
      if (!f.known) { if (!FirstChar(dc, x, y, s, n, bm, f, g, r)) return r; }
      else
      {
        g.under = (uint8_t *)HeapAlloc(GetProcessHeap(), 0, g.size * 2);
        if (!g.under) return RealTextOut(dc, x, y, s, n);
        g.ink = g.under + g.size;
        GdiFlush();
        Check(bm, f);
        Pixels(f, g, g.under, Keep);
        r = RealTextOut(dc, x, y, s, n);
        GdiFlush();
        Pixels(f, g, g.ink, Keep);
        if (!memcmp(g.under, g.ink, g.size)) { HeapFree(GetProcessHeap(), 0, g.under); return r; }
      }
      // a character this one was drawn over (a shadow, a second stroke) changed with it
      for (int i = 0; i < NG; i++)
        if (G[i].bm == bm && G[i].x < g.x + g.w && g.x < G[i].x + G[i].w && G[i].y < g.y + g.h && g.y < G[i].y + G[i].h) Pixels(f, G[i], G[i].ink, Keep);
      if (NG == MaxGlyphs) Drop(0);
      g.color = Ink(dc, f, g); g.at = GetTickCount();
      g.id = ++NextId; g.site = site; g.len = len; memcpy(g.text, t, (size_t)len); G[NG++] = g;
      G[NG - 1].in = Inside(NG - 1);
      if (G[NG - 1].in) LineAt = g.at; else if (!NWin) FreshAt = g.at;
      Report(G[NG - 1], f.w, f.h);
      return r;
    }
#pragma optimize("y", off)
    static BOOL WINAPI OnTextOut(HDC dc, int x, int y, LPCSTR s, int n)
    {
      if (!Ready || !On || !s || n < 1 || n > 2 || GetObjectType(dc) != OBJ_MEMDC) return RealTextOut(dc, x, y, s, n);
      EnterCriticalSection(&Guard);
      const BOOL r = Char(dc, x, y, s, n, Site());
      LeaveCriticalSection(&Guard);
      return r;
    }
#pragma optimize("", on)
    // the blit draws w x h of the window from sw x sh of the bitmap: which part of the bitmap the whole window shows
    static void Follow(HBITMAP bm, const Surf &f, HWND win, int x, int y, int w, int h, int sx, int sy, int sw, int sh)
    {
      RECT c;
      if (!win || !GetClientRect(win, &c) || c.right < 1 || c.bottom < 1 || w < 1 || h < 1 || sw < 1 || sh < 1) return;
      const bool whole = x <= 0 && y <= 0 && x + w >= c.right && y + h >= c.bottom;
      if (!whole && Part.bm == bm) return;   // a piece of the window (or an effect's step): the whole one said it already
      const double kx = (double)sw / w, ky = (double)sh / h;
      const long px = (long)floor(sx - x * kx + 0.5), py = (long)floor(sy - y * ky + 0.5), pw = (long)(c.right * kx + 0.5), ph = (long)(c.bottom * ky + 0.5);
      if (px < 0 || py < 0 || px + pw > f.w || py + ph > f.h) return;
      if (Part.bm == bm && Part.x == px && Part.y == py && Part.w == pw && Part.h == ph) return;
      Part = {bm, px, py, pw, ph};
      for (int i = 0; i < NG; i++) if (G[i].bm == bm) { G[i].in = Inside(i); Report(G[i], f.w, f.h); }
    }
    // the blit that shows the game's bitmap in its window; true: the characters were covered and Uncover must follow
    static bool Cover(HDC to, HDC from, int x, int y, int w, int h, int sx, int sy, int sw, int sh)
    {
      if (!Ready || GetObjectType(from) != OBJ_MEMDC || GetObjectType(to) != OBJ_DC) return false;
      InterlockedExchange(&Shown, 1);
      EnterCriticalSection(&Guard);
      if (!On) { if (NG) Reset(); LeaveCriticalSection(&Guard); return false; }
      HBITMAP bm = (HBITMAP)GetCurrentObject(from, OBJ_BITMAP);
      Surf f;
      bool mine = false;
      for (int i = 0; i < NG && !mine; i++) mine = G[i].bm == bm;
      if (!mine || !Surface(bm, f) || !f.known) { LeaveCriticalSection(&Guard); return false; }
      const HWND win = WindowFromDC(to);
      if (win) Window = win;
      GdiFlush();
      Check(bm, f);
      Follow(bm, f, win, x, y, w, h, sx, sy, sw, sh);
      bool any = false;
      for (int i = NG - 1; i >= 0; i--) if (G[i].bm == bm)
      {
        G[i].away = Gone(G[i]);
        if (!G[i].away) continue;
        any = true; Waits |= !G[i].in;
        Pixels(f, G[i], G[i].under, Put);
      }
      if (!any) { LeaveCriticalSection(&Guard); return false; }
      return true;   // Guard stays held until Uncover
    }
    static void Uncover(HDC from)
    {
      HBITMAP bm = (HBITMAP)GetCurrentObject(from, OBJ_BITMAP);
      Surf f;
      GdiFlush();
      if (Surface(bm, f) && f.known) for (int i = 0; i < NG; i++) if (G[i].bm == bm && G[i].away) Pixels(f, G[i], G[i].ink, Put);
      LeaveCriticalSection(&Guard);
    }
    static BOOL WINAPI OnBitBlt(HDC to, int x, int y, int w, int h, HDC from, int sx, int sy, DWORD rop)
    {
      const bool covered = Cover(to, from, x, y, w, h, sx, sy, w, h);
      const BOOL r = RealBitBlt(to, x, y, w, h, from, sx, sy, rop);
      if (covered) Uncover(from);
      return r;
    }
    static BOOL WINAPI OnStretchBlt(HDC to, int x, int y, int w, int h, HDC from, int sx, int sy, int sw, int sh, DWORD rop)
    {
      const bool covered = Cover(to, from, x, y, w, h, sx, sy, sw, sh);
      const BOOL r = RealStretchBlt(to, x, y, w, h, from, sx, sy, sw, sh, rop);
      if (covered) Uncover(from);
      return r;
    }
    // the watcher thread: the user's switch or the dialogue windows changed. What is on screen is judged and reported again,
    // and the game shows its bitmap once more
    static void Tick(const Control &c)
    {
      if (!Ready) return;
      EnterCriticalSection(&Guard);
      const bool moved = NWin != c.wins || memcmp(Wins, c.win, sizeof(Win) * (size_t)c.wins);
      if (moved) { memcpy(Wins, c.win, sizeof Wins); NWin = c.wins; }
      const DWORD now = GetTickCount();
      if (!Hold) { Late = false; LineAt = 0; } else if (LineAt && now - LineAt >= HeldFor) Late = true;
      const LONG hide = Away();
      if (moved || hide != Told)
      {
        Told = hide;
        for (int i = 0; i < NG; i++)
        {
          Surf f;
          G[i].in = Inside(i);
          if (G[i].in) LineAt = now;
          if (Surface(G[i].bm, f)) Report(G[i], f.w, f.h);
          if (i % 100 == 99) Drain();
        }
        if (HWND w = Window) InvalidateRect(w, nullptr, FALSE);
      }
      // nobody claimed the characters that waited: they are the game's
      bool still = false;
      for (int i = 0; Waits && i < NG; i++) still |= !G[i].in && Fresh(G[i]);
      if (Waits && !still)
      {
        Waits = false;
        for (int i = 0; !NWin && i < NG && NFree < MaxFree; i++)
        {
          bool known = false;
          for (int k = 0; k < NFree; k++) known |= Free[k] == G[i].site;
          if (!known) Free[NFree++] = G[i].site;
        }
        if (HWND w = Window) InvalidateRect(w, nullptr, FALSE);
      }
      LeaveCriticalSection(&Guard);
    }
    static bool Install(const Control &)
    {
      if (Ready) return true;
      if (Failed) return false;
      HMODULE gdi = GetModuleHandleW(L"gdi32.dll");
      RealTextOut = (BOOL(WINAPI *)(HDC, int, int, LPCSTR, int))GetProcAddress(gdi, "TextOutA");
      RealBitBlt = (BOOL(WINAPI *)(HDC, int, int, int, int, HDC, int, int, DWORD))GetProcAddress(gdi, "BitBlt");
      RealStretchBlt = (BOOL(WINAPI *)(HDC, int, int, int, int, HDC, int, int, int, int, DWORD))GetProcAddress(gdi, "StretchBlt");
      InitializeCriticalSection(&Guard);
      const LONG text = RealTextOut ? Import("TextOutA", (void *)&OnTextOut) : 0;
      const LONG blit = (RealBitBlt ? Import("BitBlt", (void *)&OnBitBlt) : 0) + (RealStretchBlt ? Import("StretchBlt", (void *)&OnStretchBlt) : 0);
      if (!text || !blit) { Failed = true; State("ToMe_DRAWRUN engine=alicesoft off: the game does not draw its text through GDI (textout=%ld blit=%ld)", text, blit); return false; }
      InterlockedExchange(&Ready, 1);
      InterlockedExchange(&Installed, 1);
      State("ToMe_DRAWRUN engine=alicesoft on: gdi textout=%ld blit=%ld", text, blit);
      return true;
    }
  }

  // the exe's sections: the ones with code, and every one that is there in memory
  static void Segments(Seg *code, int mcode, int *ncode, Seg *all, int mall, int *nall)
  {
    const uint32_t base = (uint32_t)(uintptr_t)GetModuleHandleW(nullptr);
    auto dos = (IMAGE_DOS_HEADER *)(uintptr_t)base; auto nt = (IMAGE_NT_HEADERS32 *)(uintptr_t)(base + dos->e_lfanew);
    auto sec = IMAGE_FIRST_SECTION(nt);
    for (int i = 0; i < nt->FileHeader.NumberOfSections; i++)
    {
      if (!sec[i].Misc.VirtualSize) continue;
      const Seg s = {base + sec[i].VirtualAddress, (const uint8_t *)(uintptr_t)(base + sec[i].VirtualAddress), sec[i].Misc.VirtualSize};
      if ((sec[i].Characteristics & IMAGE_SCN_MEM_EXECUTE) && *ncode < mcode) code[(*ncode)++] = s;
      if (*nall < mall) all[(*nall)++] = s;
    }
  }
#include "AliceDrawView.h"

  // ---- the games of 2010 to 2012 (ランス・クエスト（兰斯任务）): a sprite a character again, through the CharSprite functions of the exe's
  // own sprite library. The script gives each character its text and font, then its place; the library does not tell the place
  // back, so it is kept here ----
  namespace Chars
  {
    typedef void(__cdecl *FChar)(int, void *, void *);
    typedef void(__cdecl *F3)(int, int, int);
    typedef void(__cdecl *F2)(int, int);
    typedef int(__cdecl *F1)(int);
    typedef int(__cdecl *F0)();
    typedef void(__cdecl *FText)(void *);
    typedef int(__cdecl *FWidth)(void *, int *);
    typedef int(__cdecl *FDescent)(int *);
    static FChar SetChar = nullptr; static F3 SetPos = nullptr; static F2 SetRate = nullptr, SetShow = nullptr;
    static F1 Rate = nullptr, Delete = nullptr, Drop = nullptr, Save = nullptr; static F0 Frame = nullptr, Clear = nullptr; static FText AddText = nullptr; static FWidth Width = nullptr; static FDescent Descent = nullptr;
    struct Place { long x, y, w, h; int left, top, color; };
    enum { MaxHandle = 4096 };
    static Place At[MaxHandle];
    static Place *Of(int id) { return id >= 0 && id < MaxHandle ? &At[id] : nullptr; }
    static bool __cdecl Named(int role, void **argv, void *ret)
    {
      const int id = (int)(intptr_t)argv[0]; const Place *p = Of(id);
      switch (role)
      {
      case R_ALPHA: SetRate(id, (int)(intptr_t)argv[1]); break;
      case R_GETALPHA: *(int *)ret = Rate(id); break;
      case R_X: *(int *)ret = p ? p->x + p->left : 0; break;
      case R_Y: *(int *)ret = p ? p->y + p->top : 0; break;
      case R_W: *(int *)ret = p ? p->w : 0; break;
      case R_H: *(int *)ret = p ? p->h : 0; break;
      }
      return true;
    }
    // The script asks how wide each character comes out before it places it. A font of the game's file is told by the height of
    // its line, the space above and below the characters included; the characters themselves are as high as a full-width one is wide, and
    // stand on the line the font's descent tells, asked while that font is the current one
    static uint8_t Wide[65536], Below[65536], Em[256];
    static uint16_t KeyOf(const uint8_t *s) { return (uint16_t)(CharLen(s, 2) == 2 ? s[0] << 8 | s[1] : s[0]); }
    static int __cdecl OnWidth(void *text, int *width)
    {
      const int r = Width(text, width);
      __try
      {
        const char *s = Str(text);
        if (s && *s && s[CharLen((const uint8_t *)s, 2)] == 0 && *width > 0 && *width < 256)
        {
          const uint16_t key = KeyOf((const uint8_t *)s); int below = 0; Descent(&below);
          Wide[key] = (uint8_t)*width; Below[key] = below > 0 && below < 128 ? (uint8_t)below : 0;
        }
      }
      __except (EXCEPTION_EXECUTE_HANDLER) {}
      return r;
    }
    // the font: the type, the size, the colour (an object of its own), the weight, the edge's width. The sprite is the character's
    // cell with the wider of the last two around it; what is told is the cell
    static void Measure(int id, void *text, void *font)
    {
      __try
      {
        Place *p = Of(id); const char *s = Str(text); if (!p || !s) return;
        typedef void *(__thiscall *Get)(void *, int);
        const Get member = ((Get)(*(void ***)font)[3]);
        const int size = *(int *)member(font, 1); void *ink = member(font, 2);
        const float bold = *(float *)member(font, 3), edge = *(float *)member(font, 4), wide = bold > edge ? bold : edge;
        const int around = wide > 0 && wide < 64 ? (int)ceilf(wide) : 0; if (size <= 0 || size > 255) return;
        const bool full = CharLen((const uint8_t *)s, 2) == 2; const int told = Wide[KeyOf((const uint8_t *)s)];
        if (full) Em[size] = (uint8_t)(told && told <= size ? told : size);
        const int em = Em[size] ? Em[size] : size;
        p->w = full ? em : told && told <= em ? told : em / 2; p->h = em; p->left = around;
        // a full-width character's square reaches an eighth of itself below the line it stands on
        const int below = Below[KeyOf((const uint8_t *)s)];
        p->top = around + size - em + (below ? em / 8 - below : 0);
        const Get part = ((Get)(*(void ***)ink)[3]);
        const int v[3] = {*(int *)part(ink, 0), *(int *)part(ink, 1), *(int *)part(ink, 2)};
        p->color = Sact::Ink(v);
      }
      __except (EXCEPTION_EXECUTE_HANDLER) {}
    }
    static void __cdecl OnSetChar(int id, void *text, void *font)
    {
      SetChar(id, text, font);
      Measure(id, text, font);
      if (!On) return;
      void *argv[4] = {(void *)(intptr_t)id, text, nullptr, nullptr}; int unused = 0;
      AfterSafe(K_PARTS, R_TEXT, argv, &unused);
      if (AliceDraw::Part *p = Find(id)) if (const Place *at = Of(id)) p->color = at->color;
    }
    static void __cdecl OnSetPos(int id, int x, int y) { if (Place *p = Of(id)) { p->x = x; p->y = y; } SetPos(id, x, y); }
    static void __cdecl OnSetRate(int id, int rate)
    {
      void *argv[4] = {(void *)(intptr_t)id, (void *)(intptr_t)rate, nullptr, nullptr};
      if (!On || !BeforeSafe(K_PARTS, R_ALPHA, argv)) SetRate(id, rate);
    }
    // the player puts the message window away, or a page of the game's does
    static void __cdecl OnSetShow(int id, int show)
    {
      if (AliceDraw::Part *p = On ? Find(id) : nullptr)
        if (p->covered != !(show & 255)) { p->covered = !(show & 255); if (p->reported) PutSimple('x', id); p->seen = p->reported = false; }
      SetShow(id, show);
    }
    static int __cdecl OnRate(int id)
    {
      int r = Rate(id);
      void *argv[4] = {(void *)(intptr_t)id, nullptr, nullptr, nullptr};
      if (On) AfterSafe(K_PARTS, R_GETALPHA, argv, &r);
      return r;
    }
    static int __cdecl OnDelete(int id)
    {
      void *argv[4] = {(void *)(intptr_t)id, nullptr, nullptr, nullptr};
      if (On) BeforeSafe(K_PARTS, R_RELEASE, argv);
      return Delete(id);
    }
    // the script's object of the character goes: a message shorter than the last leaves the rest of its sprites this way
    static int __cdecl OnDrop(int id)
    {
      void *argv[4] = {(void *)(intptr_t)id, nullptr, nullptr, nullptr};
      if (On) BeforeSafe(K_PARTS, R_RELEASE, argv);
      return Drop(id);
    }
    static int __cdecl OnClear()
    {
      for (int i = 0; i < NP; i++) PutSimple('x', P[i].id);
      NP = 0;
      return Clear();
    }
    static int __cdecl OnSave(int data)
    {
      Lift(true);
      const int r = Save(data);
      Lift(false);
      return r;
    }
    static void __cdecl OnAddText(void *text)
    {
      void *argv[4] = {text, nullptr, nullptr, nullptr};
      if (On) { const int fn = H[K_LOG].lib.fn[R_ADD]; BeforeSafe(K_LOG, fn, argv); }
      AddText(text);
    }
    static int __cdecl OnFrame()
    {
      void *argv[4] = {};
      if (On) BeforeSafe(K_PARTS, -1, argv); else if (NP || Applied) GiveBackSafe();
      return Frame();
    }
    static uint32_t Look(const Seg *code, int n, const Seg *all, int na, const char *name, uint32_t beside, uint32_t *where)
    {
      for (int i = 0; i < na; i++) if (const uint32_t at = FindNamed(code, n, all[i], name, beside, where)) return at;
      return 0;
    }
    static bool Install(const Control &c)
    {
      if (Installed) return true;
      if (Failed) return false;
      const struct { const char *name; void *gate; void **orig; } hooks[] = {
        {"CharSprite_SetChar", (void *)&OnSetChar, (void **)&SetChar}, {"CharSprite_SetPos", (void *)&OnSetPos, (void **)&SetPos},
        {"CharSprite_SetAlphaRate", (void *)&OnSetRate, (void **)&SetRate}, {"CharSprite_GetAlphaRate", (void *)&OnRate, (void **)&Rate},
        {"CharSprite_SetShow", (void *)&OnSetShow, (void **)&SetShow}, {"CharSprite_Release", (void *)&OnDelete, (void **)&Delete},
        {"CharSpriteManager_ReleaseHandle", (void *)&OnDrop, (void **)&Drop},
        {"SP_GetFontWidth", (void *)&OnWidth, (void **)&Width},
        {"CharSpriteManager_Clear", (void *)&OnClear, (void **)&Clear}, {"CharSpriteManager_Save", (void *)&OnSave, (void **)&Save},
        {"Update", (void *)&OnFrame, (void **)&Frame}, {"ADVLogList_AddText", (void *)&OnAddText, (void **)&AddText}};
      enum { Count = sizeof hooks / sizeof *hooks };
      uint32_t at[Count] = {}, first = 0; const char *missing = nullptr;
      __try
      {
        Seg code[8], all[16]; int n = 0, na = 0; Segments(code, 8, &n, all, 16, &na);
        for (int i = 0; i < Count && !missing; i++)
        {
          const bool own = i && i + 1 < Count;   // the last one is the log library's
          at[i] = Look(code, n, all, na, hooks[i].name, own ? first : 0, i ? nullptr : &first);
          if (!at[i]) missing = hooks[i].name;
        }
        if (!missing) Descent = (FDescent)(uintptr_t)Look(code, n, all, na, "SP_GetFontDescent", first, nullptr);
      }
      __except (EXCEPTION_EXECUTE_HANDLER) { missing = "image"; }
      if (!missing && !Descent) missing = "SP_GetFontDescent";
      for (int r = 0; r < R_COUNT; r++) H[K_PARTS].lib.fn[r] = H[K_LOG].lib.fn[r] = r;
      H[K_PARTS].orig = Named;
      for (int i = 0; i < Count && !missing; i++) if (MH_CreateHook((LPVOID)(uintptr_t)at[i], hooks[i].gate, hooks[i].orig) != MH_OK) missing = hooks[i].name;
      for (int i = 0; i < Count && !missing; i++) if (MH_EnableHook((LPVOID)(uintptr_t)at[i]) != MH_OK) missing = hooks[i].name;
      if (missing) { Failed = true; State("ToMe_DRAWRUN engine=alicesoft off: %s of %s was not found", missing, c.lib[K_CHARS].name); return false; }
      InterlockedExchange(&Installed, 1);
      State("ToMe_DRAWRUN engine=alicesoft on: chars=%s", c.lib[K_CHARS].name);
      return true;
    }
  }


  // ---- the watcher thread ----
  static bool Find(const Control &c, const char **why)
  {
    __try
    {
      const uint32_t base = (uint32_t)(uintptr_t)GetModuleHandleW(nullptr);
      auto dos = (IMAGE_DOS_HEADER *)(uintptr_t)base; auto nt = (IMAGE_NT_HEADERS32 *)(uintptr_t)(base + dos->e_lfanew);
      auto sec = IMAGE_FIRST_SECTION(nt);
      Seg code[8]; int n = 0;
      for (int i = 0; i < nt->FileHeader.NumberOfSections && n < 8; i++)
        if ((sec[i].Characteristics & IMAGE_SCN_MEM_EXECUTE) && sec[i].Misc.VirtualSize)
          code[n++] = {base + sec[i].VirtualAddress, (const uint8_t *)(uintptr_t)(base + sec[i].VirtualAddress), sec[i].Misc.VirtualSize};
      // the names are constants of the image: every section that is there in memory
      Base = base;
      for (int k = 0; k < 2; k++)
      {
        uint32_t at = 0;
        for (int i = 0; i < nt->FileHeader.NumberOfSections && !at; i++)
        {
          if (!sec[i].Misc.VirtualSize || (sec[i].Characteristics & IMAGE_SCN_MEM_EXECUTE)) continue;
          const Seg data = {base + sec[i].VirtualAddress, (const uint8_t *)(uintptr_t)(base + sec[i].VirtualAddress), sec[i].Misc.VirtualSize};
          at = FindCall(code, n, data, c.lib[k].name, c.lib[k].count);
        }
        if (!at) { *why = k == K_PARTS ? "the parts library's routine was not found" : "the log library's routine was not found"; return false; }
        H[k].lib = c.lib[k]; H[k].at = at;
      }
      return true;
    }
    __except (EXCEPTION_EXECUTE_HANDLER) { *why = "image unreadable"; return false; }
  }
  static bool Install(const Control &c)
  {
    if (Installed) return true;
    if (Failed) return false;
    const char *why = "";
    if (!Find(c, &why)) { Failed = true; State("ToMe_DRAWRUN engine=alicesoft off: %s (%s, %s)", why, c.lib[K_PARTS].name, c.lib[K_LOG].name); return false; }
    static const LPVOID gates[2] = {(LPVOID)&Gate<K_PARTS>, (LPVOID)&Gate<K_LOG>};
    for (int k = 0; k < 2; k++)
      if (MH_CreateHook((LPVOID)(uintptr_t)H[k].at, gates[k], (LPVOID *)&H[k].orig) != MH_OK) { Failed = true; State("ToMe_DRAWRUN engine=alicesoft off: hook failed at %x", H[k].at - Base); return false; }
    for (int k = 0; k < 2; k++)
      if (MH_EnableHook((LPVOID)(uintptr_t)H[k].at) != MH_OK) { Failed = true; State("ToMe_DRAWRUN engine=alicesoft off: hook failed at %x", H[k].at - Base); return false; }
    InterlockedExchange(&Installed, 1);
    State("ToMe_DRAWRUN engine=alicesoft on: parts=%s@%x log=%s@%x", H[K_PARTS].lib.name, H[K_PARTS].at - Base, H[K_LOG].lib.name, H[K_LOG].at - Base);
    return true;
  }
  static bool LoadControl(Control &c)
  {
    c = Control{};
    wchar_t tmp[MAX_PATH], file[MAX_PATH + 64]; const DWORD n = GetTempPathW(MAX_PATH, tmp); if (!n || n >= MAX_PATH) return false;
    swprintf_s(file, L"%sMeguLit\\draw\\%lu.txt", tmp, GetCurrentProcessId());
    HANDLE h = CreateFileW(file, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, 0, nullptr); if (h == INVALID_HANDLE_VALUE) return false;
    static uint8_t bytes[131072]; DWORD got = 0; const BOOL ok = ReadFile(h, bytes, sizeof bytes, &got, nullptr); CloseHandle(h); if (!ok) return false;
    static char text[131072]; size_t len = 0;
    if (got >= 2 && bytes[0] == 0xff && bytes[1] == 0xfe) { for (DWORD i = 2; i + 1 < got; i += 2) text[len++] = bytes[i + 1] || bytes[i] > 0x7e ? '?' : (char)bytes[i]; }
    else { DWORD i = got >= 3 && bytes[0] == 0xef && bytes[1] == 0xbb && bytes[2] == 0xbf ? 3 : 0; for (; i < got; i++) text[len++] = bytes[i] > 0x7e ? '?' : (char)bytes[i]; }
    return ParseControl(text, len, c);
  }
  static int Reader = 0;
  // A new reader: what is observed is let go for one round, so that it is told from the start; then the state is said again.
  // false: this round is the pause
  static bool Welcome(const Control &c)
  {
    if (c.reader == Reader) return true;
    if (On) return false;
    Reader = c.reader;
    if (Answer[0]) Msg::Log("%s", Answer);
    View::Again(); Options::Again(); Stoat::Keys::Again();
    return true;
  }
  // MeguLit ended from outside leaves its file behind: without the host the characters are the game's again
  static bool Asked(Control &c) { return host_connected && LoadControl(c) && c.on && Welcome(c); }
  static DWORD WINAPI Watch(void *)
  {
    ControlWait::Poll file;
    for (;;)
    {
      if (file.due(250))
      {
        Control c;
        const bool asked = Asked(c);
        const bool on = asked && (c.lib[K_PARTS].set && c.lib[K_LOG].set ? Install(c) : c.lib[K_SACT].set ? Sact::Install(c) : c.lib[K_CHARS].set ? Chars::Install(c) : c.lib[K_VIEW].set ? View::Install(c) : c.lib[K_SPRITE].set ? Stoat::Install(c) : c.lib[K_GDI].set && Gdi::Install(c));
        InterlockedExchange(&Trace, on && c.trace);
        Sact::ScreenW = c.sw; Sact::ScreenH = c.sh;
        InterlockedExchange(&Hold, on && c.hold);
        InterlockedExchange(&Hide, on && c.hide);
        InterlockedExchange(&On, on);
        Gdi::Tick(c);
        View::Tick();
      }
      if (Installed) Drain();
      ControlWait::Pause(On ? 30 : 250);
    }
  }
  // enginecontrol.cpp checkengine: only a game that has System4's start file or script, or a System 3.x scenario archive, beside its
  // exe gets the watcher thread
  static void Arm()
  {
    if (InterlockedExchange(&Armed, 1)) return;
    if (!Util::CheckFile(L"AliceStart.ini") && !Util::CheckFile(L"System40.ini") && !Util::CheckFile(L"*.ain") && !Util::CheckFile(L"*SA.ALD")) return;
    InitializeCriticalSection(&Lock);
    HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr); if (t) CloseHandle(t);
  }
}
#else
namespace AliceDraw { static void Arm() {} }
#endif
