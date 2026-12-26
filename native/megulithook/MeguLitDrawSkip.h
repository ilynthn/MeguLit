// SPDX-License-Identifier: GPL-3.0-or-later
// MeguLit "source no-draw" (2026-11-26, KiriKiri without KAG3: オルフレール's own message system calls Layer.drawText once per
// character; the stream MeguLit reads cannot write back and the game draws its glyphs itself, so neither the GDI hide nor the
// GPU hide layer could keep the original off the screen).
// An engine hook on the engine's own text draw call registers here how to find the drawing object (the layer) and how to
// hand the call an empty text. When the host switches such a stream on (check_embed_able), that call draws nothing and its
// drawing object becomes a locked dialogue surface: the other lines of the same message layer (other split values the host
// has not switched on yet) draw nothing either while the lock is fresh (LockFor after the last switched-on call). Menus,
// buttons, the name entry and choices are drawn on other objects and stay. Engine-agnostic: the engine file decides the
// argument layout; nothing happens for a hook that did not register, or while the host switches nothing on.
// "MeguLit_DRAWSKIP ready addr=" tells the host which hook address can skip; "MeguLit_DRAWSKIP hit n=" is the running count of
// characters not drawn (first hit at once, then at most every ReportGap ms).
// 2026-12-25: the lock is for the lines the host has not switched on yet, not for a host that switched the hide off. It used to
// outlive the hide by LockFor: for 15 seconds no line at all was drawn, the next ones included. Now nothing is skipped once the host
// has no stream of that call switched on any more (or is gone), and the line that was left out is drawn after all: the skipped calls
// of the page on screen are kept (Keep) and made again on the game's own thread (GiveBack), if the engine file knows how. From then on
// "MeguLit_DRAWSKIP drawn n=" says that dialogue really is drawn again; the reader steps aside for nothing less.
#pragma once
#include <atomic>
#include <cstdlib>
#include <cstring>
#include <cwchar>
#include "EngineBodyThread.h"
// embed_util.cc: the host is there and has a stream of this hook address switched on
bool MeguLitHostHides(uintptr_t address);
namespace MeguLitDrawSkip
{
  using SelfFn = uintptr_t (*)(hook_context *context);
  using EmptyFn = int (*)(hook_context *context, uintptr_t *stack);
  // One draw call as the engine file wrote it down: enough to make it again, and to see that its drawing object is still that one.
  struct Kept
  {
    uintptr_t address, self;
    int x, y, length;
    uintptr_t words[12];
    wchar_t text[256];
  };
  using KeepFn = bool (*)(hook_context *context, uintptr_t *stack, Kept *kept); // reads the call; false: nothing to draw
  using AgainFn = bool (*)(const Kept *kept);                                   // makes it again; false: its object is gone
  struct Site
  {
    uintptr_t address;
    SelfFn self;
    EmptyFn empty;
    KeepFn keep;
    AgainFn again;
  };
  constexpr int MaxSites = 4, MaxLocked = 4, MaxKept = 512, MaxRows = 32, Near = 8;
  constexpr DWORD LockFor = 15000, ReportGap = 1000;
  inline Site Sites[MaxSites] = {};
  inline std::atomic<int> Count = 0;
  inline SRWLOCK Lock = SRWLOCK_INIT;
  inline uintptr_t Locked[MaxLocked] = {};
  inline int LockedNext = 0;
  inline DWORD LastOn = 0, LastReport = 0;
  inline long Skipped = 0, Reported = 0, Drawn = 0;
  inline DWORD LastDrawn = 0, GameThread = 0;
  inline bool Hides = false, DrawnSaid = false; // the last call was made with the hide on; the drawing since it went off is reported
  inline Kept *Page = nullptr;                  // the skipped calls of what is on screen, oldest first
  inline int PageCount = 0, RowCount = 0;
  inline int Rows[MaxRows] = {}; // where the switched-on calls drew (y)
  inline volatile LONG Replaying = 0;

  // The call is one of GiveBack's: no text of the game (TextHook::Send lets it through untouched).
  inline bool Again() { return Replaying && GetCurrentThreadId() == (DWORD)Replaying; }

  inline void Register(uintptr_t address, SelfFn self, EmptyFn empty)
  {
    if (!address || !self || !empty)
      return;
    AcquireSRWLockExclusive(&Lock);
    int n = Count.load();
    bool known = false;
    for (int i = 0; i < n; i++)
      known |= Sites[i].address == address;
    if (!known && n < MaxSites)
    {
      Sites[n] = Site{address, self, empty};
      Count.store(n + 1);
    }
    ReleaseSRWLockExclusive(&Lock);
    if (!known && n < MaxSites)
      Msg::Log("MeguLit_DRAWSKIP ready addr=%llx", (unsigned long long)address);
  }

  // After Register: how this address's calls are written down and made again.
  inline void Redraws(uintptr_t address, KeepFn keep, AgainFn again)
  {
    AcquireSRWLockExclusive(&Lock);
    for (int i = 0; i < Count.load(); i++)
      if (Sites[i].address == address)
      {
        Sites[i].again = again;
        Sites[i].keep = keep;
      }
    ReleaseSRWLockExclusive(&Lock);
  }

  // The real stack of the hooked call: an inline hook's context lies on it (its saved esp is the slot right below the return
  // address); a breakpoint hook's context is a copy, whose esp is the real stack pointer at the call.
  inline uintptr_t *RealStack(hook_context *context)
  {
#ifndef _WIN64
    if (context->esp + sizeof(uintptr_t) == (uintptr_t)&context->retaddr || context->esp == (uintptr_t)&context->retaddr - sizeof(uintptr_t))
      return &context->retaddr;
    return (uintptr_t *)context->esp;
#else
    if (context->rsp == (uintptr_t)&context->retaddr || context->rsp + sizeof(uintptr_t) == (uintptr_t)&context->retaddr)
      return &context->retaddr;
    return (uintptr_t *)context->rsp;
#endif
  }

  // Decision only (no game memory touched): whether a call on `self` is to draw nothing. `on` = the host switched this call's
  // stream on. Exposed for the self-test.
  inline bool Decide(uintptr_t self, bool on, DWORD now)
  {
    bool skip = false;
    AcquireSRWLockExclusive(&Lock);
    if (on)
    {
      LastOn = now;
      skip = true;
      bool known = false;
      for (auto l : Locked)
        known |= self && l == self;
      if (self && !known)
      {
        Locked[LockedNext] = self;
        LockedNext = (LockedNext + 1) % MaxLocked;
      }
    }
    else if (self && LastOn && now - LastOn < LockFor)
      for (auto l : Locked)
        skip |= l == self;
    ReleaseSRWLockExclusive(&Lock);
    return skip;
  }

  // Count `n` characters not drawn; true when the host is to be told now.
  inline bool Count_(int n, DWORD now, long *total)
  {
    bool report = false;
    AcquireSRWLockExclusive(&Lock);
    Skipped += n;
    *total = Skipped;
    if (Reported == 0 || (Skipped != Reported && now - LastReport >= ReportGap))
    {
      Reported = Skipped;
      LastReport = now;
      report = true;
    }
    ReleaseSRWLockExclusive(&Lock);
    return report;
  }

  inline bool Close(int a, int b) { return abs(a - b) <= Near; }
  // Does this call start a new page on its drawing object? It goes back to where the page began, or up and to the left of the last
  // call. The same text again beside itself is an outline, and a column under the first character is vertical text, whose next
  // column starts higher up as well. Caller holds Lock.
  inline bool NewPage(const Kept &k)
  {
    const Kept *first = nullptr, *second = nullptr, *last = nullptr;
    for (int i = 0; i < PageCount; i++)
    {
      const Kept &p = Page[i];
      if (p.self != k.self || p.address != k.address)
        continue;
      if (!first)
        first = &p;
      else if (!second && !(Close(p.x, first->x) && Close(p.y, first->y)))
        second = &p;
      last = &p;
    }
    if (!last)
      return false;
    if (Close(k.x, last->x) && Close(k.y, last->y) && k.length == last->length && !wcscmp(k.text, last->text))
      return false;
    if (Close(k.x, first->x) && Close(k.y, first->y))
      return true;
    const bool vertical = second && Close(second->x, first->x);
    return !vertical && (k.y < last->y - Near || Close(k.y, last->y) && k.x < last->x - Near);
  }
  // Caller holds Lock.
  inline void Forget(uintptr_t self)
  {
    int n = 0;
    for (int i = 0; i < PageCount; i++)
      if (Page[i].self != self)
      {
        if (n != i)
          Page[n] = Page[i];
        n++;
      }
    PageCount = n;
  }
  inline bool ReadCall(const Site *site, hook_context *context, Kept *k)
  {
    __try
    {
      return site->keep && site->keep(context, RealStack(context), k);
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
      return false;
    }
  }
  inline bool DrawAgain(const Site &site, const Kept *k)
  {
    __try
    {
      return site.again && site.again(k);
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
      return false;
    }
  }
  // Characters of the dialogue that were drawn with the hide off: said at once, then at most every ReportGap ms.
  inline void Say(int n)
  {
    if (n <= 0)
      return;
    const DWORD now = GetTickCount();
    AcquireSRWLockExclusive(&Lock);
    Drawn += n;
    const long total = Drawn;
    const bool say = !DrawnSaid || now - LastDrawn >= ReportGap;
    if (say)
    {
      DrawnSaid = true;
      LastDrawn = now;
    }
    ReleaseSRWLockExclusive(&Lock);
    if (say)
      Msg::Log("MeguLit_DRAWSKIP drawn n=%ld", total);
  }
  // On the game's drawing thread: the hide went off, the calls left out of the page on screen are made after all.
  inline void GiveBack()
  {
    AcquireSRWLockExclusive(&Lock);
    const int count = PageCount;
    Kept *page = count ? (Kept *)malloc(count * sizeof(Kept)) : nullptr;
    if (page)
      memcpy(page, Page, count * sizeof(Kept));
    const bool off = page && !MeguLitHostHides(page[0].address);
    if (off)
      PageCount = 0;
    ReleaseSRWLockExclusive(&Lock);
    int drawn = 0;
    if (off)
    {
      InterlockedExchange(&Replaying, (LONG)GetCurrentThreadId());
      for (int i = 0; i < count; i++)
        for (int s = 0; s < Count.load(); s++)
          if (Sites[s].address == page[i].address && DrawAgain(Sites[s], &page[i]))
            drawn += page[i].length;
      InterlockedExchange(&Replaying, 0);
    }
    free(page);
    Say(drawn);
  }
  // The game says nothing when the hide goes off: this thread sees it, the game's own thread draws.
  inline DWORD WINAPI Watch(void *)
  {
    for (;; Sleep(50))
    {
      AcquireSRWLockShared(&Lock);
      const uintptr_t address = PageCount ? Page[0].address : 0;
      const DWORD thread = GameThread;
      ReleaseSRWLockShared(&Lock);
      if (address && !MeguLitHostHides(address))
        EngineBody::OnGameThread(thread, GiveBack);
    }
  }
  // A call that is left out: written down for the moment the hide goes off.
  inline void Keep(const Kept &k, bool on)
  {
    bool start = false;
    AcquireSRWLockExclusive(&Lock);
    if (!Page && (Page = (Kept *)malloc(MaxKept * sizeof(Kept))) != nullptr)
      start = true;
    if (Page)
    {
      if (NewPage(k))
        Forget(k.self);
      if (PageCount == MaxKept)
        memmove(Page, Page + 1, --PageCount * sizeof(Kept));
      Page[PageCount++] = k;
      GameThread = GetCurrentThreadId();
    }
    bool known = !on;
    for (int i = 0; i < RowCount && i < MaxRows; i++)
      known |= Rows[i] == k.y;
    if (!known)
      Rows[RowCount++ % MaxRows] = k.y;
    ReleaseSRWLockExclusive(&Lock);
    if (start)
      if (HANDLE thread = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr))
        CloseHandle(thread);
  }
  // The hide is off and the game draws: first what was left out of a page that goes on, then this call, by the game itself.
  inline void Shown(uintptr_t self, const Kept *k)
  {
    bool dialogue = false;
    AcquireSRWLockExclusive(&Lock);
    Hides = false;
    for (auto l : Locked)
      dialogue |= self && l == self;
    for (int i = 0; k && i < RowCount && i < MaxRows; i++)
      dialogue |= Rows[i] == k->y;
    if (k && PageCount && NewPage(*k))
      Forget(self);
    const bool owed = PageCount > 0 && GameThread == GetCurrentThreadId();
    ReleaseSRWLockExclusive(&Lock);
    if (owed)
      GiveBack();
    if (k && dialogue)
      Say(k->length);
  }
  // The hide came on (again): the objects and rows of the last time say nothing about this one.
  inline void HideOn()
  {
    AcquireSRWLockExclusive(&Lock);
    if (!Hides)
    {
      Hides = true;
      DrawnSaid = false;
      RowCount = 0;
      memset(Locked, 0, sizeof Locked);
    }
    ReleaseSRWLockExclusive(&Lock);
  }

  // Called by TextHook::Send for every hook that is not EMBED_ABLE, after the text went out.
  inline void Run(uintptr_t address, hook_context *context, bool on)
  {
    int n = Count.load();
    if (!n)
      return;
    const Site *site = nullptr;
    for (int i = 0; i < n; i++)
      if (Sites[i].address == address)
        site = &Sites[i];
    if (!site)
      return;
    uintptr_t self = 0;
    __try
    {
      self = site->self(context);
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
      self = 0;
    }
    DWORD now = GetTickCount();
    Kept call = {};
    const bool read = ReadCall(site, context, &call);
    call.address = address;
    call.self = self;
    if (!on && !MeguLitHostHides(address))
    {
      if (LastOn)
        Shown(self, read ? &call : nullptr);
      return;
    }
    HideOn();
    if (!Decide(self, on, now))
      return;
    int emptied = 0;
    __try
    {
      emptied = site->empty(context, RealStack(context));
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
      emptied = 0;
    }
    if (emptied > 0 && read)
      Keep(call, on);
    long total = 0;
    if (emptied > 0 && Count_(emptied, now, &total))
      Msg::Log("MeguLit_DRAWSKIP hit n=%ld self=%llx on=%d", total, (unsigned long long)self, (int)on);
  }
}
