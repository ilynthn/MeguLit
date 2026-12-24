// SPDX-License-Identifier: GPL-3.0-or-later
// AliceSoft System4, the generation of Rance X (2018, Direct3D 11): included by AliceDraw.h inside its namespace.
// The script hands the message window a whole text (PartsEngine.SetMessageWindowText); the engine lays it out itself and draws it
// anew every frame. The objects are found by the class names the exe carries for them (AliceDrawSig.h ClassTable):
//   CGUIMessageWindowView   the window; its Update runs every frame and leads to its text sprite
//   CTextSprite             the text: a list of runs (a string and one glyph object a character), a line break a run of its own.
//                           Other windows use the class too, so only the sprites a message window leads to are looked at
// Every glyph passes one routine with its pen position (FindGlyph), and the draw call's own matrix carries that onto the game's
// screen: that is where the character is. While MeguLit hides the game's text the draw call gets alpha 0 for its length, so
// the engine goes on typing, waiting and scrolling as ever, and the switch works from the next frame in both directions.
#pragma once
  namespace View
  {
    typedef int(__fastcall *UpdateFn)(uint8_t *, void *, int, int, int, int);
    typedef int(__fastcall *DrawFn)(uint8_t *, void *, uint8_t *);
    static UpdateFn Update = nullptr; static DrawFn Draw = nullptr; static void *Glyph = nullptr;
    static uint32_t SpriteTable = 0, WindowTable = 0;
    static volatile LONG Ready = 0, Led = 0, Shown = 0;
    static DWORD Since = 0;   // the first update of a message window, while none has led to its text yet
    static CRITICAL_SECTION Guard;
    struct Cell { const void *glyph; int id, row, index, len; uint8_t text[2]; long x, y, w, h; bool placed, told; };
    enum { MaxCells = 600, MaxRows = 40, MaxPages = 4 };
    struct Page { const uint8_t *sprite; float unit; int n, rows; unsigned m[MaxRows]; DWORD drawn; Cell c[MaxCells]; };
    static Page Pages[MaxPages]; static int NPages = 0, NextId = 0;   // under Guard
    // inside one draw of a message's text, on the thread that draws
    static Page *Now = nullptr; static int At = 0; static DWORD Thread = 0;
    // inside one draw of any other text that is a caption of a choice: the box its glyphs fill
    static struct { bool on; int n; long l, t, r, b; } Pick = {};
    static float Unit = 0;   // of the last message window

    static const uint8_t *Ptr(const uint8_t *p, size_t at) { return *(const uint8_t *const *)(p + at); }
    static int Int(const uint8_t *p, size_t at) { return *(const int *)(p + at); }
    // the text sprite a message window shows now; nullptr when the way there does not end at one
    static const uint8_t *SpriteOf(const uint8_t *window)
    {
      __try
      {
        const uint8_t *p = window;
        static const size_t way[] = {0xa4, 0x74, 0x44, 0x80};
        for (size_t at : way) if (!(p = Ptr(p, at))) return nullptr;
        return *(const uint32_t *)p == SpriteTable ? p : nullptr;
      }
      __except (EXCEPTION_EXECUTE_HANDLER) { return nullptr; }
    }
    // The engine draws its 2D in a 3D scene: a draw call's matrix moves in units of the scene, y up from the picture's top, while a
    // glyph's own pen and size are pixels. This is how many pixels of the picture one unit is, out of the camera the text's
    // component carries: its distance from the picture, the near plane and half its width, half the picture's width in pixels.
    // Rance X: 960 * 10 / (2.67949 * 20) = 179.137, and its text at 337, 920 has the matrix 1.88123, -5.13569. 0: not readable
    static float UnitOf(const uint8_t *window, long *w, long *h)
    {
      __try
      {
        const uint8_t *c = Ptr(window, 0xa4);
        const float distance = *(const float *)(c + 0x164), half = *(const float *)(c + 0x174), high = *(const float *)(c + 0x178);
        const float near_ = *(const float *)(c + 0x184), wide = *(const float *)(c + 0x190), tall = *(const float *)(c + 0x194);
        if (!(distance > 0 && near_ > 0 && wide > 0 && tall > 0 && half >= 160 && half <= 4096 && high >= 120 && high <= 4096)) return 0;
        const float unit = half * near_ / (wide * distance), other = high * near_ / (tall * distance);
        *w = (long)(half * 2 + 0.5f); *h = (long)(high * 2 + 0.5f);   // the picture every place is told in
        return fabsf(unit - other) <= unit * 0.01f ? unit : 0;
      }
      __except (EXCEPTION_EXECUTE_HANDLER) { return 0; }
    }
    // the sprite's characters in order; -1 when it does not read as text
    static int Read(const uint8_t *sprite, Cell *out)
    {
      __try
      {
        int n = 0, row = 0, index = 0;
        const uint8_t *const *run = (const uint8_t *const *)Ptr(sprite, 0x9c), *const *end = (const uint8_t *const *)Ptr(sprite, 0xa0);
        if (end < run || end - run > 4096) return -1;
        for (; run != end; run++)
        {
          const uint8_t *r = *run;
          const int len = Int(r, 0x14);
          const uint8_t *s = Int(r, 0x18) >= 0x10 ? Ptr(r, 4) : r + 4;
          if (len < 0 || len > 2000) return -1;
          if (len == 1 && *s == '\n') { if (++row == MaxRows) return n; index = 0; continue; }
          const void *const *g = (const void *const *)Ptr(r, 0xb4), *const *last = (const void *const *)Ptr(r, 0xb8);
          int chars = 0;
          for (int i = 0; i < len; i += CharLen(s + i, len - i)) chars++;
          if (last - g != chars) continue;
          for (int i = 0; i < len; g++, index++)
          {
            const int c = CharLen(s + i, len - i);
            if (!Blank(s + i, c))
            {
              if (n == MaxCells) return n;
              Cell &o = out[n++]; o = Cell{};
              o.glyph = *g; o.row = row; o.index = index; o.len = c; memcpy(o.text, s + i, (size_t)c);
            }
            i += c;
          }
        }
        return n;
      }
      __except (EXCEPTION_EXECUTE_HANDLER) { return -1; }
    }
    static void Clear(Page &p)
    {
      for (int i = 0; i < p.n; i++) if (p.c[i].told) PutSimple('x', p.c[i].id);
      p.n = p.rows = 0;
    }
    static void Forget() { for (int i = 0; i < NPages; i++) Clear(Pages[i]); NPages = 0; Now = nullptr; Shown = 0; }
    static Page *PageOf(const uint8_t *sprite) { for (int i = 0; i < NPages; i++) if (Pages[i].sprite == sprite) return &Pages[i]; return nullptr; }
    static Cell Fresh[MaxCells];
    // what the window's text is now. It grows while the script adds to it: what was there keeps its characters. Anything else is a
    // new page
    static void Follow(const uint8_t *sprite, float unit)
    {
      Page *p = PageOf(sprite);
      const int n = Read(sprite, Fresh);
      if (!p)
      {
        if (n <= 0) return;
        if (NPages == MaxPages) { Clear(Pages[0]); memmove(Pages, Pages + 1, sizeof(Page) * (MaxPages - 1)); NPages--; }
        p = &Pages[NPages++]; p->sprite = sprite; p->n = p->rows = 0;
      }
      p->unit = unit;
      if (n < 0) { Clear(*p); return; }
      bool grows = p->n > 0 && n >= p->n;
      for (int i = 0; grows && i < p->n; i++) { const Cell &a = p->c[i], &b = Fresh[i]; grows = a.row == b.row && a.index == b.index && a.len == b.len && !memcmp(a.text, b.text, (size_t)a.len); }
      if (!grows) Clear(*p);
      for (int i = 0; i < p->n; i++) p->c[i].glyph = Fresh[i].glyph;
      if (n == p->n) return;
      const int from = p->n, first = Fresh[from].row;
      for (int i = from; i < n; i++) { p->c[i] = Fresh[i]; p->c[i].id = ++NextId; }
      p->n = n;
      for (; p->rows <= p->c[n - 1].row; p->rows++) p->m[p->rows] = ++Q.seq;
      for (int row = first; row < p->rows; row++)
      {
        Ev e = {}; e.kind = 'm'; e.id = 0; e.m = p->m[row];
        for (int i = 0; i < n; i++) if (p->c[i].row == row && e.len + 2 <= MaxPiece) { memcpy(e.text + e.len, p->c[i].text, (size_t)p->c[i].len); e.len += p->c[i].len; }
        if (e.len) Put(e);
      }
    }
    // a text of one row, whole; 0: anything else
    static int ReadRow(const uint8_t *sprite, char *out, int room)
    {
      __try
      {
        int n = 0;
        const uint8_t *const *run = (const uint8_t *const *)Ptr(sprite, 0x9c), *const *end = (const uint8_t *const *)Ptr(sprite, 0xa0);
        if (end <= run || end - run > 64) return 0;
        for (; run != end; run++)
        {
          const uint8_t *r = *run; const int len = Int(r, 0x14); const uint8_t *s = Int(r, 0x18) >= 0x10 ? Ptr(r, 4) : r + 4;
          if (len < 0 || len > room - n || (len == 1 && *s == '\n')) return 0;
          memcpy(out + n, s, (size_t)len); n += len;
        }
        return n;
      }
      __except (EXCEPTION_EXECUTE_HANDLER) { return 0; }
    }
    // where one glyph comes to stand on the picture
    static bool Place(const uint8_t *glyph, const uint8_t *param, float x, float y, float unit, long *left, long *top, long *wide, long *high)
    {
      const uint8_t *image = Ptr(glyph, 0);
      if (!image) return false;
      long w = Int(glyph, 0x2c), h = Int(glyph, 0x30);
      if (!glyph[0x16])
      {
        const uint8_t *size = Ptr(image, 0x118); if (!size) return false;
        typedef int(__thiscall *Get)(const void *);
        w = ((Get)(*(void *const *const *)size)[4])(size); h = ((Get)(*(void *const *const *)size)[5])(size);
      }
      const float *m = (const float *)(param + 8);
      const float sx = m[0], sy = m[5];
      *left = (long)floorf(x * sx - y * m[4] + m[12] * unit + 0.5f); *top = (long)floorf(y * sy - x * m[1] - m[13] * unit + 0.5f);
      *wide = w = (long)(w * sx + 0.5f); *high = h = (long)(h * sy + 0.5f);
      return w >= 1 && h >= 1 && w <= 2000 && h <= 2000 && labs(*left) <= 20000 && labs(*top) <= 20000;
    }
    // one glyph on its way to the screen (its pen position, the draw call's own matrix)
    static void __cdecl Note(const uint8_t *glyph, const uint8_t *param, float x, float y)
    {
      if ((!Now && !Pick.on) || GetCurrentThreadId() != Thread) return;
      __try
      {
        long left, top, w, h;
        if (Pick.on)
        {
          if (!Place(glyph, param, x, y, Unit, &left, &top, &w, &h)) return;
          if (!Pick.n++) { Pick.l = left; Pick.t = top; Pick.r = left + w; Pick.b = top + h; return; }
          if (left < Pick.l) Pick.l = left; if (top < Pick.t) Pick.t = top; if (left + w > Pick.r) Pick.r = left + w; if (top + h > Pick.b) Pick.b = top + h;
          return;
        }
        int i = At;
        while (i < Now->n && Now->c[i].glyph != glyph) i++;   // ruby, blanks: not a character of the line
        if (i == Now->n) return;
        At = i + 1;
        Cell &c = Now->c[i];
        if (!Place(glyph, param, x, y, Now->unit, &left, &top, &w, &h)) return;
        const bool same = c.placed && c.x == left && c.y == top && c.w == w && c.h == h;
        c.x = left; c.y = top; c.w = w; c.h = h; c.placed = true;
        if (!same) c.told = false;
        else if (!c.told)
        {
          c.told = true;
          Ev e = {}; e.kind = 'g'; e.hid = Shown != 0; e.m = Now->m[c.row]; e.id = c.id; e.index = c.index; e.chars = 1;
          e.x = c.x; e.y = c.y; e.w = c.w; e.h = c.h; e.len = c.len; memcpy(e.text, c.text, (size_t)c.len);
          Put(e);
        }
      }
      __except (EXCEPTION_EXECUTE_HANDLER) {}
    }
#pragma warning(push)
#pragma warning(disable : 4740)
    // the glyph routine takes its x in xmm3 and the rest on the stack: glyph, draw call, y, source, alpha
    static __declspec(naked) void OnGlyph()
    {
      __asm
      {
        pushad
        pushfd
        sub esp, 128
        movups [esp], xmm0
        movups [esp + 16], xmm1
        movups [esp + 32], xmm2
        movups [esp + 48], xmm3
        movups [esp + 64], xmm4
        movups [esp + 80], xmm5
        movups [esp + 96], xmm6
        movups [esp + 112], xmm7
        mov eax, [esp + 128 + 36 + 12]
        mov ecx, [esp + 128 + 36 + 8]
        mov edx, [esp + 128 + 36 + 4]
        push eax
        sub esp, 4
        movss [esp], xmm3
        push ecx
        push edx
        call Note
        add esp, 16
        movups xmm0, [esp]
        movups xmm1, [esp + 16]
        movups xmm2, [esp + 32]
        movups xmm3, [esp + 48]
        movups xmm4, [esp + 64]
        movups xmm5, [esp + 80]
        movups xmm6, [esp + 96]
        movups xmm7, [esp + 112]
        add esp, 128
        popfd
        popad
        jmp [Glyph]
      }
    }
#pragma warning(pop)
    static int __fastcall OnDraw(uint8_t *sprite, void *edx, uint8_t *param)
    {
      if (!On) return Draw(sprite, edx, param);
      EnterCriticalSection(&Guard);
      Page *p = PageOf(sprite);
      int result;
      if (!p && param && Unit > 0)
      {
        char text[MaxCaption]; const int len = ReadRow(sprite, text, MaxCaption);
        Pick = {}; Pick.on = len > 0 && IsCaption(text, len) && *(const int *)(param + 0xa4) >= 128; Thread = GetCurrentThreadId();
        result = Draw(sprite, edx, param);
        Options::Opt *o = Pick.on && Pick.n ? Options::Add((uintptr_t)sprite, 0, text, len) : nullptr;
        if (o) { o->x = Pick.l; o->y = Pick.t; o->w = Pick.r - Pick.l; o->h = Pick.b - Pick.t; o->seen = GetTickCount(); o->up = true; }
        Pick.on = false;
      }
      else if (!p || !p->n || !param) result = Draw(sprite, edx, param);
      else
      {
        const DWORD now = GetTickCount();
        const LONG hide = Hide;
        if (hide != Shown) { Shown = hide; PutSimple('h', (int)hide); }
        p->drawn = now; Now = p; At = 0; Thread = GetCurrentThreadId();
        int *alpha = (int *)(param + 0xa4); const int was = *alpha;
        if (hide) *alpha = 0;
        result = Draw(sprite, edx, param);
        *alpha = was;
        Now = nullptr;
      }
      LeaveCriticalSection(&Guard);
      return result;
    }
    static int __fastcall OnUpdate(uint8_t *window, void *edx, int a, int b, int c, int d)
    {
      const int result = Update(window, edx, a, b, c, d);
      if (!On || *(const uint32_t *)window != WindowTable) return result;
      long w = 0, h = 0;
      const float unit = UnitOf(window, &w, &h);
      const uint8_t *sprite = unit > 0 ? SpriteOf(window) : nullptr;
      if (sprite) Unit = unit;
      if (!sprite && !Led)
      {
        // the known window leads to its text from its first frame on. One that does not is another build: the text streams are
        // the source again
        const DWORD now = GetTickCount();
        if (!Since) Since = now | 1;
        else if (now - Since > 2000 && InterlockedCompareExchange(&Led, 2, 0) == 0) State("ToMe_DRAWRUN engine=alicesoft off: the message window does not lead to its text");
      }
      if (sprite && Led != 2)
      {
        if (!Led) { Ev e = {}; e.kind = 'v'; e.w = w; e.h = h; Put(e); }
        Led = 1;
        EnterCriticalSection(&Guard); Follow(sprite, unit); LeaveCriticalSection(&Guard);
      }
      return result;
    }
    // a new reader does not know the picture size: the next window tells it again
    static void Again() { InterlockedCompareExchange(&Led, 0, 1); }
    // the watcher thread: a window that is not drawn any more has no characters on the screen
    static void Tick()
    {
      if (!Ready) return;
      EnterCriticalSection(&Guard);
      const DWORD now = GetTickCount();
      for (int i = Options::N - 1; i >= 0; i--) if (now - Options::O[i].seen > 300) Options::Drop(Options::O[i].id);   // not drawn any more
      if (!On) { if (NPages) { Forget(); PutSimple('r'); } }
      else
        for (int i = 0; i < NPages; i++)
          if (Pages[i].n && now - Pages[i].drawn > 500)
            for (int k = 0; k < Pages[i].n; k++) { Cell &c = Pages[i].c[k]; if (c.told) PutSimple('x', c.id); c.told = c.placed = false; }
      if (On && Options::Due()) Options::Tell();
      LeaveCriticalSection(&Guard);
    }
    static bool Install(const Control &)
    {
      if (Ready) return true;
      if (Failed) return false;
      const char *why = nullptr;
      void *update = nullptr, *draw = nullptr; uint32_t glyph = 0;
      __try
      {
        Seg code[8], all[16]; int n = 0, k = 0;
        Segments(code, 8, &n, all, 16, &k);
        WindowTable = ClassTable(all, k, ".?AVCGUIMessageWindowView@partsengine@@"); SpriteTable = ClassTable(all, k, ".?AVCTextSprite@partsengine@@");
        glyph = FindGlyph(code, n);
        if (!WindowTable || !SpriteTable) why = "the message window's classes were not found";
        else if (!glyph) why = "the glyph routine was not found";
        else
        {
          const uint32_t u = *(const uint32_t *)(uintptr_t)(WindowTable + 4 * 5), d = *(const uint32_t *)(uintptr_t)(SpriteTable + 4 * 6);
          if (!IsWindowUpdate(code, n, u) || !IsTextDraw(code, n, d)) why = "the message window's routines are not the known ones";
          update = (void *)(uintptr_t)u; draw = (void *)(uintptr_t)d;
        }
      }
      __except (EXCEPTION_EXECUTE_HANDLER) { why = "image unreadable"; }
      if (!why)
      {
        InitializeCriticalSection(&Guard);
        void *at[3] = {(void *)(uintptr_t)glyph, draw, update}, *gate[3] = {(void *)&OnGlyph, (void *)&OnDraw, (void *)&OnUpdate}, **orig[3] = {&Glyph, (void **)&Draw, (void **)&Update};
        for (int i = 0; i < 3 && !why; i++) if (MH_CreateHook(at[i], gate[i], orig[i]) != MH_OK || MH_EnableHook(at[i]) != MH_OK) why = "hook failed";
      }
      if (why) { Failed = true; State("ToMe_DRAWRUN engine=alicesoft off: %s", why); return false; }
      InterlockedExchange(&Ready, 1);
      InterlockedExchange(&Installed, 1);
      // told now, not with the first window: until then LunaHook's stream gives the title's buttons as a sentence (Rance X)
      State("ToMe_DRAWRUN engine=alicesoft on: message window view");
      return true;
    }
  }
