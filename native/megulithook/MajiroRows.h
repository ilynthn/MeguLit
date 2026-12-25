// SPDX-License-Identifier: GPL-3.0-or-later
// Old Majiro. The script paints into transient surfaces. A button has two
// faces and every history entry reuses the same origin until GAIZI_MOVE.
// Called from the existing pre-cache message draw and its control watcher.
#pragma once
#ifndef _WIN64
#include <windows.h>
#include <cstdint>
#include <cstring>
#include <cstdlib>
#include "MajiroMessageSig.h"
#include "MajiroBody.h"

namespace MajiroRows
{
  enum { Body = 1, Name = 2, Choice = 4, Log = 8, MaxRows = 48, MaxButtons = 12 };
  struct Layout
  {
    int canvas[2], name[5], choice[6], inks[2], log[6];
    bool centered;
    bool Rect(const int *r) const
    {
      return r[4] >= 8 && r[4] <= 96 && r[2] >= r[4] && r[3] >= r[4] &&
             r[0] + r[2] <= canvas[0] && r[1] + r[3] <= canvas[1];
    }
  };
  struct Control
  {
    Layout page;
    unsigned roles;
    bool hide;
  };
  template <size_t N>
  static bool Values(const char *s, int (&v)[N], int limit = 8192)
  {
    for (size_t i = 0; i < N; ++i)
    {
      if (*s < '0' || *s > '9') return false;
      int n = 0;
      do {
        n = n * 10 + *s++ - '0';
        if (n > limit) return false;
      } while (*s >= '0' && *s <= '9');
      v[i] = n;
      if (i + 1 < N && *s++ != ',') return false;
    }
    return !*s;
  }
  static Control Parse(const unsigned char *bytes, size_t length)
  {
    Control c{};
    if (!bytes || length < 4 || (length & 1) || length >= 2048) return {};
    bool cfg = false, table = false, names = false;
    size_t i = bytes[0] == 0xff && bytes[1] == 0xfe ? 2 : 0;
    auto &p = c.page;
    unsigned fields = 0;
    while (i < length)
    {
      char line[512];
      size_t n = 0;
      for (; i < length; i += 2)
      {
        unsigned b = bytes[i] | bytes[i+1] << 8;
        if (b == '\r' || b == '\n') break;
        if (b < 32 || b > 126 || n == sizeof(line)-1) return {};
        line[n++] = (char)b;
      }
      if (i >= length) return {};
      if (bytes[i] == '\r') i += 2;
      if (i >= length || bytes[i] != '\n' || bytes[i+1]) return {};
      i += 2;
      line[n] = 0;
      char *next = nullptr;
      if (!cfg)
      {
        if (std::strncmp(line, "#cfg ", 5)) return {};
        cfg = true;
        for (char *s = strtok_s(line+5, " ", &next); s; s = strtok_s(nullptr, " ", &next))
        {
          if (!std::strncmp(s, "majiroRows=", 11))
          {
            int bits[1]{};
            if (c.roles || !Values(s+11, bits, 15) || !bits[0]) return {};
            c.roles = bits[0];
          }
          else if (!std::strncmp(s, "majiroHide=", 11))
          {
            if (c.hide || std::strcmp(s+11, "1")) return {};
            c.hide = true;
          }
        }
        if (!c.roles) return {};
      }
      else if (!std::strncmp(line, "#table ", 7))
      {
        if (table || std::strncmp(line+7, "majiro ", 7)) return {};
        table = true;
        for (char *s = strtok_s(line+14, " ", &next); s; s = strtok_s(nullptr, " ", &next))
        {
          unsigned k = 0;
          if (!std::strncmp(s,"canvas=",7)) { k = 1; if (!Values(s+7,p.canvas)) return {}; }
          else if (!std::strncmp(s,"nameRect=",9)) { k = 2; if (!Values(s+9,p.name)) c.roles &= ~Name; }
          else if (!std::strncmp(s,"choiceRect=",11)) { k = 4; if (!Values(s+11,p.choice)) c.roles &= ~Choice; }
          else if (!std::strncmp(s,"choiceInks=",11)) { k = 8; if (!Values(s+11,p.inks,0xffffff)) c.roles &= ~Choice; }
          else if (!std::strncmp(s,"logRect=",8)) { k = 16; if (!Values(s+8,p.log)) c.roles &= ~(Body | Log); }
          else if (!std::strncmp(s,"centered=",9)) { k = 32; if (std::strcmp(s+9,"1")) return {}; p.centered=true; }
          if (fields & k) return {};
          fields |= k;
        }
      }
      else if (!std::strcmp(line,"#names")) names = true;
    }
    if (!table || p.canvas[0] < 320 || p.canvas[1] < 240) return {};
    if (!p.Rect(p.name) || !names) c.roles &= ~Name;
    if (!p.Rect(p.choice) || p.choice[5] < 1 || p.choice[5] > MaxButtons ||
        p.choice[1] + p.choice[3] * p.choice[5] > p.canvas[1] || p.inks[0] == p.inks[1])
      c.roles &= ~Choice;
    if (!p.Rect(p.log) || p.log[5] < p.log[4] || p.log[5] > 2*p.log[4] || p.log[3] > MaxRows*p.log[5])
      c.roles &= ~(Body | Log);
    return c;
  }

  // Identify the script's event sender by the last argument (stack cells
  // of 16 bytes), the hash call and the matching pop and dispatch. Reject
  // more than one site, another stack layout, or an out-of-image reference.
  struct Site { uintptr_t events, vm, stack, sent; };
  static uint32_t Word(const unsigned char *p)
  {
    uint32_t v;
    std::memcpy(&v,p,4);
    return v;
  }
  static Site Find(const unsigned char *image, size_t size, uintptr_t base, size_t lo, size_t hi)
  {
    if (hi > size || lo >= hi || hi-lo < 64) return {};
    Site found{};
    for (size_t i=lo; i+63<=hi; ++i)
    {
      const auto *p = image+i;
      if (p[0]!=0xa1 || std::memcmp(p+5,"\x8b\x48\x08\x8b\x15",5) ||
          std::memcmp(p+14,"\x8b\x42\x24\xc1\xe1\x04\x8b\x4c\x01\xfc\x83\xc1\x0c\x56\x51\xe8",16) ||
          std::memcmp(p+34,"\x8b\xf0\xe8",3) ||
          std::memcmp(p+41,"\x8b\x54\x24\x10\x8b\x44\x24\x0c\x52\x48\x50\x56\xe8",13) ||
          std::memcmp(p+58,"\x83\xc4\x10\x5e\xc3",5)) continue;
      size_t fn = i+58+(int32_t)Word(p+54);
      auto vm = Word(p+1), stack = Word(p+10);
      if (fn < lo || fn > hi-35 || vm-base > size-4 || stack-base > size-4 ||
          std::memcmp(image+fn,"\x83\xec\x14\x53\x55\x8b\x6c\x24\x24\x85\xed\x56\x57",13) ||
          Word(image+fn+28)!=stack || std::memcmp(image+fn+32,"\x8b\x7a\x24",3)) continue;
      if (found.events) return {};
      found = {base+fn,vm,stack,base+i+58};
    }
    return found;
  }

  // Script syscall for releasing a drawing surface. Match its own compare,
  // the taken branch and the routine that reads the last VM stack cell.
  static uintptr_t FindRelease(const unsigned char *image, uintptr_t base, size_t lo, size_t hi)
  {
    uintptr_t one = 0;
    for (size_t i=lo; i+8<hi; ++i)
    {
      if (image[i]!=0x3d || Word(image+i+1)!=0xc50dfd06 || image[i+5]!=0x74) continue;
      const size_t call = i+7+(int8_t)image[i+6];
      if (call<lo || call+6>hi || image[call]!=0xe8 || image[call+5]!=0xe9) continue;
      const size_t fn = call+5+(int32_t)Word(image+call+1);
      if (fn<lo || fn>hi-20 || image[fn]!=0x56 || image[fn+1]!=0xe8 ||
          std::memcmp(image+fn+6,"\x8b\x70\x0c\x56\xe8",5) ||
          std::memcmp(image+fn+15,"\x83\xc4\x04\x85\xc0",5)) continue;
      if (one) return 0;
      one=base+fn;
    }
    return one;
  }
  static uintptr_t releaseSite = 0;
  static bool watchingRelease = false;
  static uintptr_t surfaces[MaxButtons*2]{};
  static Site site{};
  static bool installed = false;
  static volatile LONG enabled = 0;
  static SRWLOCK lock = SRWLOCK_INIT;
  static Control active{};
  struct Row
  {
    int x,y,size,half;
    char text[384];
  };
  static Row pending[MaxRows]{};
  static int used = 0, shown = 0, buttons = 0;
  static bool history = false, named = false, expectName = false, highlighted = false;
  static char label[192]{};
  static char blanks[16][192]{};
  static unsigned nextBlank = 0;
  static void Gone(int id)
  {
    Msg::Log("ToMe_ENGINE_TEXT engine=majiro ev=gone id=%d",id);
  }
  static void ClearName()
  {
    if (named) Gone(1);
    named = expectName = false;
  }
  static void ClearChoices()
  {
    while (buttons) Gone(10 + --buttons);
    highlighted = false;
    std::memset(surfaces,0,sizeof(surfaces));
  }
  static void ClearRows()
  {
    used = 0;
    while (shown) Gone(100 + --shown);
  }
  static void Close()
  {
    ClearRows();
    if (history) Msg::Log("ToMe_ENGINE_LOG engine=majiro ev=close");
    history = false;
  }
  static bool CanHide()
  {
    return active.hide && host_connected && commonsharedmem &&
           !(commonsharedmem->fastskipignore && isPauseKeyPressed());
  }
  static void Send(const Row &r, const char *role, int id, int x, int y, int crop = 0)
  {
    char top[24]{}, center[32]{};
    if (crop) sprintf_s(top," crop=%d",crop);
    if (active.page.centered)
    {
      int w=GetSystemMetrics(SM_CXSCREEN), h=GetSystemMetrics(SM_CYSCREEN);
      if (w>=320 && w<=8192 && h>=240 && h<=8192) sprintf_s(center," center=%dx%d",w,h);
    }
    Msg::Log("ToMe_ENGINE_TEXT engine=majiro ev=text role=%s id=%d x=%d y=%d size=%d canvas=%dx%d half=%d%s%s hidden=1 text=%s",
      role,id,x,y,r.size,active.page.canvas[0],active.page.canvas[1],r.half,top,center,r.text);
  }

  // The engine emits CRC32(event name) for both built-in and script notifications.
  // SELECT_MENU_OFF only changes the focus of one item. It is not a page close.
  enum : uint32_t {
    SelectOn=0x8e0c7758, SelectOff=0xe05a5491, ConsoleOn=0xf7a4c8d8,
    HistoryClear=0xa5d06373, Move=0x8d890aba, Recover=0xcee99f1a, NameDisplay=0x44a4ff72,
    ConsoleClear=0x93b38a0b, ConsoleOff=0x0d9b7f0e, PictureBack=0xa807cf42, Reset=0x38579896
  };
  static void OnEvent(uint32_t code, int dx=0, int dy=0)
  {
    switch (code)
    {
      case SelectOn:
      case SelectOff:
        if (dx >= 0 && dx < buttons)
        {
          unsigned ink=active.page.inks[1];
          if (code==SelectOn)
            Msg::Log("ToMe_ENGINE_TEXT engine=majiro ev=focus id=%d color=%02x%02x%02x",10+dx,ink&255,(ink>>8)&255,(ink>>16)&255);
          else
            Msg::Log("ToMe_ENGINE_TEXT engine=majiro ev=focus id=%d color=off",10+dx);
        }
        break;
      case HistoryClear:
        if (!active.roles) { Close(); break; }
        ClearChoices();
        ClearName();
        ClearRows();
        if (!history) Msg::Log("ToMe_ENGINE_LOG engine=majiro ev=open");
        history = true;
        break;
      case Move:
        if (history && (active.roles & Log) && CanHide() &&
            dx >= -8192 && dx <= 8192 && dy >= -8192 && dy <= 8192)
        {
          const int *box = active.page.log;
          for (int i=0; i<used && shown<MaxRows; ++i)
          {
            const Row &r = pending[i];
            int x = r.x + dx, y = r.y + dy;
            if (y + r.size <= box[1] || y + r.size > box[1]+box[3] || x < box[0] || x >= box[0]+box[2]) continue;
            Send(r,"log",100+shown++,x,y, y<box[1] ? box[1]-y : 0);
          }
        }
        used = 0;
        break;
      case ConsoleClear:
        // A story menu draws its buttons before rebuilding the dialogue behind them.
        ClearName();
        break;
      case NameDisplay: expectName = !history; break;
      case Recover:
        Close();
        break;
      case ConsoleOff:
      case Reset:
      case PictureBack:
        ClearName();
        ClearChoices();
        Close();
        break;
    }
  }

  // GAIZI_MOVE passes (dy,dx). The script has already popped the event
  // name. Never walk the VM stack for a call from an unrelated source.
  static bool Arguments(int &dx, int *dy = nullptr)
  {
    __try
    {
      auto vm = *(const uintptr_t *)site.vm, stack = *(const uintptr_t *)site.stack;
      int count = *(const int *)(vm+8);
      if (count < (dy ? 2 : 1) || count > 65536) return false;
      auto data = *(const uintptr_t *)(stack+0x24);
      dx = *(const int *)(data+16*count-4);
      if (dy) *dy = *(const int *)(data+16*count-20);
      return true;
    }
    __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
  }
  static void Event(hook_context *ctx, HookParam *, TextBuffer *, uintptr_t *)
  {
    uint32_t code = (uint32_t)ctx->stack[1];
    if ((MajiroBody::Hide || !MajiroBody::Own.empty()) && (code==ConsoleClear || code==PictureBack || code==Reset)) MajiroBody::Clear();
    // the text window is put away with its page on it, and comes back with it
    if (code==ConsoleOff || code==ConsoleOn) MajiroBody::Window(code==ConsoleOn);
    if (!InterlockedCompareExchange(&enabled,0,0)) return;
    int x=0,y=0;
    switch (code)
    {
      case HistoryClear:
      case Recover:
      case PictureBack:
        if (ctx->retaddr != site.sent || ctx->stack[2]) return;
        break;
      case SelectOn:
      case SelectOff:
        if (ctx->retaddr != site.sent || ctx->stack[2]!=5 || !Arguments(x)) return;
        break;
      case Move:
        if (ctx->retaddr != site.sent || ctx->stack[2]!=2 || !Arguments(x,&y)) return;
        break;
      case NameDisplay:
      case ConsoleClear:
      case ConsoleOff:
      case Reset: break;
      default: return;
    }
    AcquireSRWLockExclusive(&lock);
    OnEvent(code,x,y);
    if (!active.roles && !history && !named && !buttons) InterlockedExchange(&enabled,0);
    ReleaseSRWLockExclusive(&lock);
  }
  static void Release(hook_context *, HookParam *, TextBuffer *, uintptr_t *)
  {
    if (!InterlockedCompareExchange(&enabled,0,0)) return;
    int target=0;
    if (!Arguments(target) || !target) return;
    AcquireSRWLockExclusive(&lock);
    for (int i=0; i<2*buttons; ++i)
      if (surfaces[i]==(uintptr_t)target) { ClearChoices(); break; }
    if (!active.roles && !history && !named && !buttons) InterlockedExchange(&enabled,0);
    ReleaseSRWLockExclusive(&lock);
  }
  static void Apply(Control c)
  {
    AcquireSRWLockExclusive(&lock);
    // Old surfaces still contain blanks. Stop changing new draws immediately,
    // but keep their existing reader text until the game releases or repaints.
    if (!c.roles) c.page=active.page;
    active = c;
    InterlockedExchange(&enabled,c.roles || history || named || buttons ? 1 : 0);
    ReleaseSRWLockExclusive(&lock);
  }
  // the hooks went out with the last bridge: the next Configure / WatchEvents puts them in again
  static void Renew() { installed = watchingRelease = false; }
  static bool WatchEvents()
  {
    if (installed) return true;
    if (!site.events) return false;
    HookParam hp;
    hp.address = site.events;
    hp.type = USING_STRING | NO_CONTEXT;
    hp.text_fun = Event;
    return installed = NewHook(hp,"MajiroEvent");
  }
  static void Configure(Control c)
  {
    if (!c.roles && !enabled) return;
    if (c.roles && !WatchEvents()) return;
    if ((c.roles & Choice) && !watchingRelease)
    {
      if (releaseSite)
      {
        HookParam hp;
        hp.address=releaseSite; hp.type=USING_STRING | NO_CONTEXT; hp.text_fun=Release;
        watchingRelease=NewHook(hp,"MajiroRelease");
      }
      if (!watchingRelease) c.roles &= ~Choice;
    }
    Apply(c);
  }

  struct Pen { int x,y,size,half,ink,paint; };
  static bool Capture(hook_context *ctx, Pen &f, char (&src)[192], uint32_t &command)
  {
    __try
    {
      const int *font = (const int *)ctx->stack[1];
      const char *s = (const char *)ctx->stack[3];
      if (!font || !s || !ctx->stack[2] || ctx->stack[5]!=1) return false;
      f = {font[18],font[19],font[10],font[11],font[13],font[14]};
      if (f.x<0 || f.y<0 || f.x>8192 || f.y>8192 || f.size<8 || f.size>96 || f.half!=f.size/2) return false;
      size_t i=0;
      while (i<sizeof(src)-1 && s[i])
      {
        if ((unsigned char)s[i]<32) return false;
        src[i]=s[i]; ++i;
      }
      if (!i || s[i]) return false;
      src[i]=0;
      // At this point the VM advanced past the syscall hash and arity.
      auto vm=*(const uintptr_t *)site.vm;
      command=Word((const unsigned char *)(*(const uintptr_t *)vm-6));
      return true;
    }
    __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
  }
  static bool Decode(const char *s, const Pen &f, Row &out, int &width)
  {
    wchar_t text[192]{};
    int n=MultiByteToWideChar(932,MB_ERR_INVALID_CHARS,s,-1,text,192);
    if (n<2 || !WideCharToMultiByte(CP_UTF8,0,text,n,out.text,sizeof(out.text),nullptr,nullptr)) return false;
    out.x=f.x; out.y=f.y; out.size=f.size; out.half=f.half;
    width=0;
    for (int i=0; i<n-1; ++i)
    {
      auto ch=text[i];
      bool kana=ch>=0xff61 && ch<=0xff9f;
      if (kana) out.half=f.half-1;
      width += ch<128 || kana ? out.half : out.size;
    }
    return true;
  }
  static bool Blank(hook_context *ctx, const char *s)
  {
    auto &buf=blanks[nextBlank % 16];
    if (!MajiroMessageSig::Blank(s,buf,sizeof(buf))) return false;
    ++nextBlank;
    ctx->stack[3]=(uintptr_t)buf;
    return true;
  }
  // A recognized role never falls through to the dialogue comparison.
  // This includes a disabled role whose caption also occurs in the message.
  static bool Place(hook_context *ctx, const Pen &f, const char *s, uint32_t command)
  {
    const auto &p=active.page;
    const int *l=p.log, *n=p.name, *b=p.choice;
    if (history)
    {
      if (!(active.roles & Log) || !CanHide() || f.x!=l[0] || f.size!=l[4] ||
          f.y<l[1] || f.y+l[4]>l[1]+l[3] || (f.y-l[1])%l[5] ||
          (f.paint!=0x1000000 && f.paint!=0x2000000) || used+shown>=MaxRows) return true;
      int width=0;
      if (Decode(s,f,pending[used],width) && width<=l[2] && Blank(ctx,s)) ++used;
      return true;
    }
    if (expectName && f.paint==0x1000000 && f.size==n[4] && f.y==(n[3]-n[4])/2)
    {
      Row r{};
      int width=0;
      if ((active.roles & Name) && CanHide() && Decode(s,f,r,width) && f.x+width<=n[2] &&
          std::abs(2*f.x+width-n[2])<=1 && Blank(ctx,s))
      {
        Send(r,"name",1,n[0]+f.x,n[1]+f.y);
        named=true;
      }
      return true;
    }
    if (command==0x35a89417 && f.paint==0x2000000 && f.size==b[4] && f.y==(b[3]-b[4])/2)
    {
      Row r{};
      int width=0;
      if (!(active.roles & Choice) || !CanHide() || !Decode(s,f,r,width) || width>b[2] ||
          std::abs(2*f.x+width-b[2])>1) return true;
      if (f.ink==p.inks[0] && !highlighted && buttons<b[5] && Blank(ctx,s))
      {
        surfaces[2*buttons]=ctx->stack[2];
        strcpy_s(label,s);
        highlighted=true;
        Send(r,"choice",10+buttons,b[0]+f.x,b[1]+buttons*b[3]+f.y);
        ++buttons;
      }
      else if (f.ink==p.inks[1] && highlighted && !std::strcmp(label,s) && Blank(ctx,s))
      {
        surfaces[2*buttons-1]=ctx->stack[2];
        highlighted=false;
      }
      return true;
    }
    return false;
  }
  static bool MeasuringButton()
  {
    __try
    {
      auto vm=*(const uintptr_t *)site.vm;
      return Word((const unsigned char *)(*(const uintptr_t *)vm-6))==0x35a89417;
    }
    __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
  }
  // The secondary stream sees the same labels once at measure time and
  // again at draw time. Keep those out of the current dialogue as well.
  static void Auxiliary(TextBuffer *buffer, HookParam *)
  {
    if (!InterlockedCompareExchange(&enabled,0,0)) return;
    AcquireSRWLockShared(&lock);
    bool skip=active.roles && (history || MeasuringButton());
    ReleaseSRWLockShared(&lock);
    if (skip) buffer->size=0;
  }
  static bool Piece(hook_context *ctx)
  {
    if (!InterlockedCompareExchange(&enabled,0,0)) return false;
    Pen pen{};
    char src[192];
    uint32_t command=0;
    bool ok=Capture(ctx,pen,src,command);
    AcquireSRWLockExclusive(&lock);
    bool handled=active.roles && (ok ? Place(ctx,pen,src,command) : history);
    ReleaseSRWLockExclusive(&lock);
    return handled;
  }
}
#endif
