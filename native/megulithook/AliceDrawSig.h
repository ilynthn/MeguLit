// SPDX-License-Identifier: GPL-3.0-or-later
// AliceSoft System4 (docs/engine-alicesoft-draw.md): the parts of AliceDraw.h that need no process. A System4 game calls its
// libraries (HLL) by number: the script file (.ain) lists every library with its functions in order, and the interpreter
// calls library L's function number i. In the builds that carry their libraries inside the exe, each library has one
// routine `bool __cdecl call(int function, void **arguments, void *result)` that switches on the number; the exe finds it
// by the library's name:
//     mov r32, offset "PartsEngine" ; call compare ; test al,al ; je next ; mov eax, offset call ; ret
// So a library routine is found by name and structure in any build, and which number means what comes from that game's
// own .ain (services/original-engines/system4-hll.cjs), written into the control file by core/alice-draw.cjs:
//     #alice parts <library> n=<functions> text=<i> alpha=<i> getalpha=<i> release=<i> x=<i>[f] y=<i>[f] w=<i>[f] h=<i>[f]
//     #alice log <library> n=<functions> add=<i>
// (`show=<i> parent=<i>` as well where the library can say whether a part is on the screen)
// (an `f` after a number: the function returns a float). Nothing here is an address of one build.
// The games before that (2004 to 2006) carry each library as a DLL that exports its functions by name; there the two lines
// only name the DLLs:
//     #alice sact <library> n=<functions>
//     #alice sactlog <library> n=<functions>
// and one the size of the game's picture, from its start file. What is drawn beyond it is not the message window's:
//     #alice screen w=<n> h=<n>
// System 3.x (SYSTEM35.EXE, System39.exe) draws every character with one GDI TextOutA; there one line only asks for it:
//     #alice gdi <any name> n=1
// and one line for each window MeguLit found the dialogue in (core/alice-draw.cjs AlicePage): its place on the game's screen
// and the routine of the engine that draws its characters. Only characters of such a window are ever hidden:
//     #alice window x=<n> y=<n> w=<n> h=<n> site=<8 hex digits>
// The games of 2018 on (Rance X) lay the message window's text out inside the engine; there one line only asks for it:
//     #alice view <library> n=<functions> text=<i>
// The games of 2007 to 2010 give every character a sprite of its own, through functions a DLL exports by name:
//     #alice sprite <library> n=<functions>
// Every game but System 3.x: the captions of its choices, out of its scenario, as 16-bit hashes of 4 hex digits each. A text the
// game draws that is one of them is told with its place, and stays the game's:
//     #alice choices <hashes>
#pragma once
#include <cstdint>
#include <cstdlib>
#include <cstring>
namespace AliceDrawSig
{
  struct Seg { uint32_t va; const uint8_t *b; uint32_t n; };
  enum Role { R_TEXT, R_ALPHA, R_GETALPHA, R_RELEASE, R_X, R_Y, R_W, R_H, R_ADD, R_SHOW, R_PARENT, R_SAVE, R_SAVEPART, R_FONT, R_INK, R_SETSHOW, R_SAVEBACK, R_SAVEONE, R_BACK, R_BACKEND, R_COUNT };
  inline const char *const RoleName[R_COUNT] = {"text", "alpha", "getalpha", "release", "x", "y", "w", "h", "add", "show", "parent", "save", "savepart", "font", "ink", "setshow", "saveback", "saveone", "back", "backend"};
  enum Kind { K_PARTS, K_LOG, K_SACT, K_SACTLOG, K_GDI, K_VIEW, K_SPRITE, K_CHARS, K_COUNT };
  struct Lib { bool set; char name[40]; int count; int fn[R_COUNT]; bool real[R_COUNT]; };
  struct Win { int x, y, w, h; uint32_t site; };
  enum { MaxWins = 8 };
  struct Control { bool on, hide, hold, trace; int reader; /* which MeguLit session wrote it, 0 not told */ Lib lib[K_COUNT]; Win win[MaxWins]; int wins; int sw, sh; /* the game's picture, 0 not told */ };

  inline bool Word(const char *p, const char *end, const char *word, const char **after)
  {
    const size_t n = strlen(word);
    if ((size_t)(end - p) < n || memcmp(p, word, n)) return false;
    *after = p + n;
    return true;
  }
  // a decimal number of at most 5 digits at p; -1 when there is none
  inline int Number(const char *&p, const char *end)
  {
    int v = 0, digits = 0;
    while (p < end && *p >= '0' && *p <= '9' && digits < 6) { v = v * 10 + (*p++ - '0'); digits++; }
    return digits && digits < 6 ? v : -1;
  }
  inline bool Complete(const Lib &l, Kind k)
  {
    if (!l.set || l.count < 1) return false;
    static const int need[K_COUNT][R_COUNT] = {{R_TEXT, R_ALPHA, R_GETALPHA, R_RELEASE, R_X, R_Y, R_W, R_H, -1}, {R_ADD, -1}, {-1}, {-1}, {-1}, {R_TEXT, -1}, {-1}, {-1}};
    for (int i = 0; i < R_COUNT && need[k][i] >= 0; i++)
      if (l.fn[need[k][i]] < 0 || l.fn[need[k][i]] >= l.count) return false;
    return true;
  }
  // one "#alice ..." line (without the line break)
  inline void LibLine(const char *p, const char *end, Control &c)
  {
    const char *q;
    Kind k;
    if (Word(p, end, "#alice parts ", &q)) k = K_PARTS;
    else if (Word(p, end, "#alice log ", &q)) k = K_LOG;
    else if (Word(p, end, "#alice sact ", &q)) k = K_SACT;
    else if (Word(p, end, "#alice sactlog ", &q)) k = K_SACTLOG;
    else if (Word(p, end, "#alice gdi ", &q)) k = K_GDI;
    else if (Word(p, end, "#alice view ", &q)) k = K_VIEW;
    else if (Word(p, end, "#alice sprite ", &q)) k = K_SPRITE;
    else if (Word(p, end, "#alice chars ", &q)) k = K_CHARS;
    else return;
    Lib l = {};
    for (int i = 0; i < R_COUNT; i++) l.fn[i] = -1;
    size_t n = 0;
    while (q < end && *q != ' ' && n + 1 < sizeof l.name)
    {
      const char ch = *q++;
      if (!((ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch == '_')) return;
      l.name[n++] = ch;
    }
    if (!n || q >= end || *q != ' ') return;
    while (q < end)
    {
      while (q < end && *q == ' ') q++;
      const char *eq = q;
      while (eq < end && *eq != '=' && *eq != ' ') eq++;
      if (eq >= end || *eq != '=') break;
      const char *v = eq + 1;
      const int value = Number(v, end);
      if (value < 0) return;
      const size_t key = (size_t)(eq - q);
      if (key == 1 && *q == 'n') l.count = value;
      else
        for (int r = 0; r < R_COUNT; r++)
          if (strlen(RoleName[r]) == key && !memcmp(RoleName[r], q, key))
          {
            l.fn[r] = value;
            if (v < end && *v == 'f') { l.real[r] = true; v++; }
          }
      if (v < end && *v != ' ') return;
      q = v;
    }
    l.set = true;
    if (Complete(l, k)) c.lib[k] = l;
  }
  inline void WinLine(const char *q, const char *end, Control &c)
  {
    static const char *const key[4] = {"x=", " y=", " w=", " h="};
    int v[4];
    for (int i = 0; i < 4; i++) if (!Word(q, end, key[i], &q) || (v[i] = Number(q, end)) < 0) return;
    if (!Word(q, end, " site=", &q) || end - q != 8 || c.wins >= MaxWins || !v[2] || !v[3]) return;
    uint32_t site = 0;
    for (; q < end; q++)
    {
      const int d = *q >= '0' && *q <= '9' ? *q - '0' : *q >= 'a' && *q <= 'f' ? *q - 'a' + 10 : -1;
      if (d < 0) return;
      site = site << 4 | (uint32_t)d;
    }
    c.win[c.wins++] = {v[0], v[1], v[2], v[3], site};
  }
  inline void ScreenLine(const char *q, const char *end, Control &c)
  {
    int w, h;
    if (!Word(q, end, "w=", &q) || (w = Number(q, end)) <= 0 || !Word(q, end, " h=", &q) || (h = Number(q, end)) <= 0 || q != end) return;
    c.sw = w; c.sh = h;
  }
  // ---- the captions of the game's choices ----
  // the bits are only ever set: a process is one game, and the game's thread reads while the watcher parses
  static uint8_t Captions[8192];
  enum { MaxCaption = 120 };
  inline uint32_t CaptionHash(const uint8_t *s, int n)
  {
    uint32_t h = 0x811c9dc5;
    for (int i = 0; i < n; i++) h = (h ^ s[i]) * 0x01000193;
    return ((h >> 16) ^ h) & 0xffff;
  }
  inline void CaptionLine(const char *q, const char *end)
  {
    for (; end - q >= 4; q += 4)
    {
      uint32_t v = 0;
      for (int i = 0; i < 4; i++) { const int d = q[i] >= '0' && q[i] <= '9' ? q[i] - '0' : q[i] >= 'a' && q[i] <= 'f' ? q[i] - 'a' + 10 : -1; if (d < 0) return; v = v << 4 | (uint32_t)d; }
      Captions[v >> 3] |= (uint8_t)(1 << (v & 7));
    }
  }
  // whether a drawn text may be a caption (MeguLit has them whole); blanks around it are the game's own indent
  inline bool IsCaption(const char *text, int n)
  {
    const uint8_t *s = (const uint8_t *)text, *e = s + n;
    if (n < 1 || n > MaxCaption) return false;
    for (;;) { if (s < e && *s == ' ') s++; else if (e - s >= 2 && s[0] == 0x81 && s[1] == 0x40) s += 2; else break; }
    int last = 0;
    for (int i = 0; s + i < e;) { const int c = s[i] >= 0x81 && (s[i] < 0xa0 || s[i] >= 0xe0) && s + i + 1 < e ? 2 : 1; if (!(c == 1 && s[i] == ' ') && !(c == 2 && s[i] == 0x81 && s[i + 1] == 0x40)) last = i + c; i += c; }
    if (!last) return false;
    const uint32_t h = CaptionHash(s, last);
    return Captions[h >> 3] >> (h & 7) & 1;
  }
  // the control file's text as ASCII (anything else is '?'); false when there is no #cfg line
  inline bool ParseControl(const char *text, size_t len, Control &c)
  {
    c = Control{};
    bool cfg = false;
    const char *p = text, *end = text + len;
    while (p < end)
    {
      const char *e = p;
      while (e < end && *e != '\r' && *e != '\n') e++;
      const char *q;
      if (Word(p, e, "#cfg ", &q))
      {
        cfg = true;
        for (const char *t = p + 4; t < e; t++)
        {
          if (*t != ' ') continue;
          const char *a;
          if (Word(t, e, " aliceText=1", &a) && (a == e || *a == ' ')) c.on = true;
          if (Word(t, e, " aliceHide=1", &a) && (a == e || *a == ' ')) c.hide = true;
          if (Word(t, e, " aliceHold=1", &a) && (a == e || *a == ' ')) c.hold = true;
          if (Word(t, e, " aliceTrace=1", &a) && (a == e || *a == ' ')) c.trace = true;
          if (Word(t, e, " aliceReader=", &a)) { const int n = Number(a, e); if (n > 0 && (a == e || *a == ' ')) c.reader = n; }
        }
      }
      else if (Word(p, e, "#alice window ", &q)) WinLine(q, e, c);
      else if (Word(p, e, "#alice screen ", &q)) ScreenLine(q, e, c);
      else if (Word(p, e, "#alice choices ", &q)) CaptionLine(q, e);
      else LibLine(p, e, c);
      p = e;
      while (p < end && (*p == '\r' || *p == '\n')) p++;
    }
    if (!cfg) c = Control{};
    return cfg;
  }

  inline uint32_t U32(const uint8_t *p) { return (uint32_t)p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24; }
  inline const uint8_t *At(const Seg *s, int n, uint32_t va, uint32_t bytes)
  {
    for (int i = 0; i < n; i++)
      if (va >= s[i].va && va - s[i].va <= s[i].n && s[i].n - (va - s[i].va) >= bytes) return s[i].b + (va - s[i].va);
    return nullptr;
  }
  // the routine at `va` switches on its first argument over exactly `count` functions:
  //   [push r32]... mov eax,[esp+4+4*pushes]   or   push ebp; mov ebp,esp; ...; mov eax,[ebp+8]
  //   then   cmp eax,count-1 ; ja ; jmp [eax*4+table]
  // (a routine that takes the number in another place, as the 2018 library interface does, is not this one)
  inline bool IsCall(const Seg *code, int ncode, uint32_t va, int count)
  {
    const uint8_t *p = At(code, ncode, va, 64);
    if (!p) return false;
    const bool frame = p[0] == 0x55 && p[1] == 0x8b && p[2] == 0xec;
    int pushes = 0;
    while (!frame && pushes < 6 && p[pushes] >= 0x50 && p[pushes] <= 0x57) pushes++;
    bool first = !frame && p[pushes] == 0x8b && p[pushes + 1] == 0x44 && p[pushes + 2] == 0x24 && p[pushes + 3] == 4 + 4 * pushes;
    for (int i = 3; i + 7 <= 56; i++)
    {
      if (frame && p[i] == 0x8b && p[i + 1] == 0x45 && p[i + 2] == 0x08) first = true; // mov eax,[ebp+8]
      if (!(p[i] == 0xff && p[i + 1] == 0x24 && p[i + 2] == 0x85)) continue;
      if (!first) return false;
      // the compare right before: 3d imm32 0f 87 rel32 | 83 f8 imm8 0f 87 rel32 (or a short ja)
      for (int back = 2; back <= 11 && back <= i; back++)
      {
        const uint8_t *c = p + i - back;
        if (c[0] == 0x3d && back >= 7 && (int)U32(c + 1) == count - 1) return true;
        if (c[0] == 0x83 && c[1] == 0xf8 && back >= 5 && c[2] == count - 1 && count <= 128) return true;
      }
      return false;
    }
    return false;
  }
  // the library's routine: 0 when the name is not in the image, or does not lead to exactly one routine of `count` functions
  inline uint32_t FindCall(const Seg *code, int ncode, const Seg &image, const char *name, int count)
  {
    const size_t len = strlen(name);
    if (!len || len > 39 || image.n < len + 2) return 0;
    uint32_t found = 0;
    for (uint32_t at = 1; at + len < image.n; at++)
    {
      if (image.b[at] != (uint8_t)name[0] || image.b[at - 1] || image.b[at + len] || memcmp(image.b + at, name, len)) continue;
      const uint32_t text = image.va + at;
      for (int s = 0; s < ncode; s++)
        for (uint32_t i = 1; i + 4 + 40 <= code[s].n; i++)
        {
          const uint8_t *p = code[s].b + i;
          if (U32(p) != text || p[-1] < 0xb8 || p[-1] > 0xbf) continue; // mov r32, offset name
          for (int k = 4; k + 5 <= 40; k++)
          {
            if (p[k] != 0xb8) continue; // mov eax, offset routine
            const uint32_t target = U32(p + k + 1);
            if (!IsCall(code, ncode, target, count)) continue;
            if (found && found != target) return 0;
            found = target;
            break;
          }
        }
    }
    return found;
  }

  // The exes of 2010 to 2012 look every library function up by its name: mov r32, offset name ; ... ; mov eax, offset routine ;
  // pop... ; ret. The routine of `name`; of a name several libraries have, the one looked up nearest to `beside` (0: the name must
  // lead to one routine only). `*where`: the place it is looked up at. 0 when there is none
  inline uint32_t FindNamed(const Seg *code, int ncode, const Seg &image, const char *name, uint32_t beside, uint32_t *where = nullptr)
  {
    const uint32_t len = (uint32_t)strlen(name);
    uint32_t found = 0, best = 0xffffffff;
    for (uint32_t at = 1; at + len < image.n; at++)
    {
      if (image.b[at] != (uint8_t)name[0] || image.b[at - 1] || image.b[at + len] || memcmp(image.b + at, name, len)) continue;
      for (int s = 0; s < ncode; s++)
        for (uint32_t i = 1; i + 4 + 48 <= code[s].n; i++)
        {
          const uint8_t *p = code[s].b + i;
          if (U32(p) != image.va + at || p[-1] < 0xb8 || p[-1] > 0xbf) continue;
          for (int k = 4; k + 5 <= 44; k++)
          {
            if (p[k] != 0xb8 || !At(code, ncode, U32(p + k + 1), 16)) continue;
            int r = k + 5; while (r < k + 9 && p[r] >= 0x58 && p[r] <= 0x5f) r++;
            if (p[r] != 0xc3 && p[r] != 0xc2) continue;
            const uint32_t here = code[s].va + i, away = beside ? (here > beside ? here - beside : beside - here) : 0;
            if (!beside && found && found != U32(p + k + 1)) return 0;
            if (beside ? away < best && away < 0x4000 : true) { best = away; found = U32(p + k + 1); if (where) *where = here; }
            break;
          }
        }
    }
    return found;
  }

  // the virtual function table of the class whose type name is `name` (".?AVName@space@@"), as the compiler writes them: the
  // type's record holds the name at +8; the class's locator is {0, 0, x, type, ...}; the word before the table points at it.
  // 0 when the name leads to no table, or to two
  inline uint32_t Word32(const Seg *s, int n, uint32_t value, uint32_t from)
  {
    for (int i = 0; i < n; i++)
      for (uint32_t at = 0; at + 4 <= s[i].n; at += 4)
        if (s[i].va + at > from && U32(s[i].b + at) == value) return s[i].va + at;
    return 0;
  }
  inline uint32_t ClassTable(const Seg *s, int n, const char *name)
  {
    const size_t len = strlen(name) + 1;
    uint32_t type = 0, table = 0;
    for (int i = 0; i < n && !type; i++)
      for (uint32_t at = 8; at + len <= s[i].n && !type; at++)
        if (s[i].b[at] == '.' && !memcmp(s[i].b + at, name, len)) type = s[i].va + at - 8;
    if (!type) return 0;
    for (uint32_t at = 0; (at = Word32(s, n, type, at)) != 0;)
    {
      const uint8_t *col = At(s, n, at - 12, 20);
      if (!col || U32(col) || U32(col + 4)) continue;
      const uint32_t ref = Word32(s, n, at - 12, 0);
      if (!ref) continue;
      if (table) return 0;
      table = ref + 4;
    }
    return table;
  }
  inline bool Has(const uint8_t *p, uint32_t n, const uint8_t *what, uint32_t len)
  {
    for (uint32_t i = 0; i + len <= n; i++) if (!memcmp(p + i, what, len)) return true;
    return false;
  }
  // the routine every glyph of a text sprite goes through: called with its alpha, its source, its y, the draw call and the
  // glyph pushed (movss [esp],xmm0 ; push [ebp+n] ; push r32 ; call); it sets the source's place and multiplies the
  // draw call's alpha (+a4). 0 when that is not exactly one routine
  inline uint32_t FindGlyph(const Seg *code, int ncode)
  {
    static const uint8_t head[] = {0xf3, 0x0f, 0x11, 0x04, 0x24, 0xff, 0x75}, alpha[] = {0x0f, 0xaf, 0x86, 0xa4, 0, 0, 0}, source[] = {0x89, 0x46, 0x58};
    uint32_t found = 0;
    for (int s = 0; s < ncode; s++)
      for (uint32_t i = 0; i + 14 <= code[s].n; i++)
      {
        const uint8_t *p = code[s].b + i;
        if (p[0] != 0xf3 || memcmp(p, head, sizeof head) || p[8] < 0x50 || p[8] > 0x57 || p[9] != 0xe8) continue;
        const uint32_t target = code[s].va + i + 14 + U32(p + 10);
        const uint8_t *t = At(code, ncode, target, 0x120);
        if (!t || !Has(t, 0x120, alpha, sizeof alpha) || !Has(t, 0x120, source, sizeof source)) continue;
        if (found && found != target) return 0;
        found = target;
      }
    return found;
  }
  // CTextSprite's draw: walks the runs (+9c, +a0), each with its glyphs at +b4 and its text at +4, one argument
  inline bool IsTextDraw(const Seg *code, int ncode, uint32_t va)
  {
    static const uint8_t runs[] = {0x8b, 0xb7, 0x9c, 0, 0, 0}, end[] = {0x3b, 0xb7, 0xa0, 0, 0, 0}, glyphs[] = {0x8d, 0xbb, 0xb4, 0, 0, 0}, text[] = {0x8d, 0x4b, 0x04}, ret[] = {0xc2, 4, 0};
    const uint8_t *p = At(code, ncode, va, 0x3e4);
    return p && Has(p, 0x3e4, runs, 6) && Has(p, 0x3e4, end, 6) && Has(p, 0x3e4, glyphs, 6) && Has(p, 0x3e4, text, 3) && Has(p, 0x3e4, ret, 3);
  }
  // CGUIMessageWindowView's Update: four arguments
  inline bool IsWindowUpdate(const Seg *code, int ncode, uint32_t va)
  {
    static const uint8_t ret[] = {0xc2, 0x10, 0};
    const uint8_t *p = At(code, ncode, va, 0xa9);
    return p && p[0] == 0x55 && p[1] == 0x8b && p[2] == 0xec && Has(p, 0xa9, ret, 3);
  }

  // ---- which drawn characters are the message's ----
  // The script hands every piece of a message to the log library before the window draws it, one character a part. A part
  // whose text continues the oldest piece still being drawn is a character of the message; any other text (a button, a label,
  // the backlog's rows) is not.
  constexpr int MaxPiece = 400, Pieces = 8;
  struct Piece { unsigned seq; int win, len, cur, index, first; unsigned where; uint8_t text[MaxPiece]; };
  struct Queue { Piece q[Pieces]; int n; unsigned seq; };
  inline int CharLen(const uint8_t *p, int left)
  {
    return left >= 2 && ((p[0] >= 0x81 && p[0] <= 0x9f) || (p[0] >= 0xe0 && p[0] <= 0xfc)) ? 2 : 1;
  }
  inline bool Blank(const uint8_t *p, int n) { return (n == 1 && p[0] <= 0x20) || (n == 2 && p[0] == 0x81 && p[1] == 0x40); }
  // the same bytes as blanks: a two-byte character becomes the full-width space, a one-byte one a space
  inline void Blanks(const uint8_t *s, int n, uint8_t *out)
  {
    for (int i = 0; i < n;)
    {
      const int c = CharLen(s + i, n - i);
      if (c == 2) { out[i] = 0x81; out[i + 1] = 0x40; } else out[i] = 0x20;
      i += c;
    }
  }
  // one character's share of a run drawn from x0 to x1: a two-byte character takes two units, a one-byte one a single unit;
  // a run whose pen did not move right (it wrapped) is laid out with half the height a unit
  inline void Cells(const uint8_t *s, int n, long x0, long x1, long height, long *xs, long *ws, int max, int *count)
  {
    int units = 0, chars = 0;
    for (int i = 0; i < n;) { const int c = CharLen(s + i, n - i); units += c; i += c; }
    const double unit = x1 > x0 && units ? (double)(x1 - x0) / units : height / 2.0;
    double x = x0;
    for (int i = 0; i < n && chars < max;)
    {
      const int c = CharLen(s + i, n - i);
      xs[chars] = (long)(x + 0.5); ws[chars] = (long)(unit * c + 0.5); chars++;
      x += unit * c; i += c;
    }
    *count = chars;
  }
  inline unsigned Push(Queue &Q, const uint8_t *text, int len, int win)
  {
    if (len <= 0) return 0;
    if (len > MaxPiece) len = MaxPiece;
    if (Q.n == Pieces) { memmove(Q.q, Q.q + 1, sizeof(Piece) * (Pieces - 1)); Q.n--; }
    Piece &p = Q.q[Q.n++];
    p = Piece{};
    p.seq = ++Q.seq; p.win = win; p.len = len;
    memcpy(p.text, text, (size_t)len);
    return p.seq;
  }
  inline bool Continues(Piece &p, const uint8_t *s, int n, int from, unsigned where)
  {
    int cur = from;
    while (cur < p.len) { const int c = CharLen(p.text + cur, p.len - cur); if (!Blank(p.text + cur, c)) break; cur += c; }
    if (p.len - cur < n || memcmp(p.text + cur, s, (size_t)n)) return false;
    // from its start again only in the portions it was drawn in the first time: a button whose whole caption happens to be how
    // the last sentence began (はい) is not that sentence. And only where it was drawn the first time: a caption drawn one
    // character a call elsewhere has a character of the last row in it soon enough (Sengoku Rance: の of the place's name)
    if (!from) { if (p.first && (p.first != n || p.where != where)) return false; p.index = 0; p.first = n; p.where = where; }
    p.cur = cur + n;
    return true;
  }
  // text `s` drawn now: true when it is the next of a message (seq, index of its first character among the message's drawn ones).
  // where: what the caller knows the place by (the sprite and the font's size), 0 when it has nothing that stays the same
  // standing: a caller without one says whether the message's own characters still stand elsewhere: then this is a copy of them
  inline bool Take(Queue &Q, const uint8_t *s, int n, unsigned *seq, int *index, unsigned where = 0, bool (*standing)(unsigned seq) = nullptr)
  {
    if (n <= 0 || Blank(s, n)) return false;
    int chars = 0;
    for (int i = 0; i < n;) { i += CharLen(s + i, n - i); chars++; }
    for (int i = 0; i < Q.n; i++)
    {
      Piece &p = Q.q[i];
      // where it stopped, else from its start again (the window redraws a page it already drew: a load, a setting)
      if (!Continues(p, s, n, p.cur, where) && !(i == Q.n - 1 && !(standing && p.first && standing(p.seq)) && Continues(p, s, n, 0, where))) continue;
      *seq = p.seq; *index = p.index; p.index += chars;
      if (i) { memmove(Q.q, Q.q + i, sizeof(Piece) * (size_t)(Q.n - i)); Q.n -= i; } // an older piece was never drawn (skipped)
      return true;
    }
    return false;
  }
  // A row of dashes that the script has the library draw as one line, by its size and not by its text (S49: "――" at the start of
  // a sentence): how many bytes of dashes a message goes on with, where it stopped or, for the last one, from its start again
  inline int Dashes(const Queue &Q)
  {
    const auto run = [](const Piece &p, int cur)
    {
      while (cur < p.len) { const int c = CharLen(p.text + cur, p.len - cur); if (!Blank(p.text + cur, c)) break; cur += c; }
      int n = 0;
      while (n < 16 && p.len - cur - n >= 2 && p.text[cur + n] == 0x81 && p.text[cur + n + 1] == 0x5c) n += 2;
      return n;
    };
    for (int i = 0; i < Q.n; i++) if (const int n = run(Q.q[i], Q.q[i].cur)) return n;
    return Q.n ? run(Q.q[Q.n - 1], 0) : 0;
  }
}
