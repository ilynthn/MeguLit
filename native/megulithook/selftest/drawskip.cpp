// SPDX-License-Identifier: GPL-3.0-or-later
// Self-test for ..\MeguLitDrawSkip.h outside a game: LunaHook's hook_context and Msg are stubbed; the "engine" is the KiriKiri
// layer DrawText shape of KiriKiri.cpp (eax = the layer, the ttstr text at stack[9], an empty ttstr draws nothing).
// Replays オルフレール: the message layer draws its lines at y 2 / 0x68 / 0x90 (one hook stream per y), the name box and a
// menu on other layers. Build and run: run.cmd (prints PASS/FAIL per case, exit code = failures).
#include <windows.h>
#include <cstdio>
#include <cstdint>
#include <cstring>
#include <string>
struct hook_context
{
#ifndef _WIN64
  uintptr_t _eflags, edi, esi, ebp, esp, ebx, edx, ecx, eax;
#else
  uintptr_t r15, r14, r13, r12, r11, r10, r9, r8, rdi, rsi, rbp, rsp, rdx, rcx, rbx, rax;
#endif
  uintptr_t eflags;
  union
  {
    uintptr_t stack[1];
    uintptr_t retaddr;
  };
};
static std::string LastLog;
static int Logs = 0;
namespace Msg
{
  void Log(const char *f, ...)
  {
    char b[512];
    va_list a;
    va_start(a, f);
    vsnprintf(b, sizeof b, f, a);
    va_end(a);
    LastLog = b;
    Logs++;
  }
}
// embed_util.cc: the host has a stream of this hook address switched on
static bool Host = true;
bool MeguLitHostHides(uintptr_t) { return Host; }
#include "../MeguLitDrawSkip.h"

struct VariantString
{
  int RefCount;
  wchar_t *LongString;
  wchar_t ShortString[22];
  int Length;
  uint32_t HeapFlag, Hint;
};
struct Ttstr
{
  VariantString *Ptr;
};
static Ttstr EmptyText = {};
#ifndef _WIN64
static uintptr_t Self(hook_context *c) { return c->eax; }
#else
static uintptr_t Self(hook_context *c) { return c->rax; }
#endif
static int Empty(hook_context *, uintptr_t *stack)
{
  auto text = (Ttstr *)stack[9];
  if (!text || text == &EmptyText || !text->Ptr || text->Ptr->Length <= 0 || text->Ptr->Length > 4096)
    return 0;
  int n = text->Ptr->Length;
  stack[9] = (uintptr_t)&EmptyText;
  return n;
}

// The engine file's side of a call made again: what the "engine" drew, in order; an object the script threw away draws nothing.
static std::wstring Screen;
static uintptr_t Gone = 0;
static bool KeepCall(hook_context *c, uintptr_t *stack, MeguLitDrawSkip::Kept *k)
{
  auto text = (Ttstr *)stack[9];
  if (!text || !text->Ptr || text->Ptr->Length <= 0)
    return false;
  k->length = text->Ptr->Length;
  wcscpy_s(k->text, text->Ptr->LongString ? text->Ptr->LongString : text->Ptr->ShortString);
#ifndef _WIN64
  k->x = (int)c->edx, k->y = (int)c->ecx;
#else
  k->x = (int)c->rdx, k->y = (int)c->rcx;
#endif
  return true;
}
static bool AgainCall(const MeguLitDrawSkip::Kept *k)
{
  if (k->self == Gone || !MeguLitDrawSkip::Again())
    return false;
  Screen += k->text;
  return true;
}

static int failures = 0;
static void Check(bool ok, const char *name)
{
  printf("%s %s\n", ok ? "PASS" : "FAIL", name);
  if (!ok)
    failures++;
}

// An inline hook's frame: the context sits on the stack right below the return address and the arguments.
struct Frame
{
  hook_context head;
  uintptr_t args[16];
};
static const uintptr_t DrawAt = 0x538f14, MessageLayer = 0x1000, NameLayer = 0x2000, MenuLayer = 0x3000;
static VariantString Char1 = {0, nullptr, L"私", 1}, Line = {0, nullptr, L"昇り始めた陽の光", 8};
static Ttstr TextChar = {&Char1}, TextLine = {&Line};

// One call of the hooked DrawText; true when the game is left with an empty text.
static bool Call(uintptr_t layer, Ttstr *text, bool on, uintptr_t address = DrawAt)
{
  static Frame f;
  memset(&f, 0, sizeof f);
#ifndef _WIN64
  f.head.eax = layer;
  f.head.esp = (uintptr_t)&f.head.eflags;
#else
  f.head.rax = layer;
  f.head.rsp = (uintptr_t)&f.head.eflags;
#endif
  f.head.stack[9] = (uintptr_t)text;
  MeguLitDrawSkip::Run(address, &f.head, on);
  return f.head.stack[9] == (uintptr_t)&EmptyText;
}

// One call of a draw that can be made again, at x, y; what the game draws itself lands on the screen too.
static const uintptr_t KeptAt = 0x5a0000;
static void Type(uintptr_t layer, int x, int y, const wchar_t *text, bool on)
{
  static Frame f;
  static VariantString s;
  static Ttstr t;
  memset(&f, 0, sizeof f);
  memset(&s, 0, sizeof s);
  wcscpy_s(s.ShortString, text);
  s.Length = (int)wcslen(text);
  t.Ptr = &s;
#ifndef _WIN64
  f.head.eax = layer, f.head.edx = x, f.head.ecx = y;
  f.head.esp = (uintptr_t)&f.head.eflags;
#else
  f.head.rax = layer, f.head.rdx = x, f.head.rcx = y;
  f.head.rsp = (uintptr_t)&f.head.eflags;
#endif
  f.head.stack[9] = (uintptr_t)&t;
  MeguLitDrawSkip::Run(KeptAt, &f.head, on);
  if (f.head.stack[9] == (uintptr_t)&t)
    Screen += text;
}
// The hide goes off: what the watching thread asks of the game's thread, here at once.
static std::wstring Off()
{
  Screen.clear();
  Host = false;
  MeguLitDrawSkip::GiveBack();
  Host = true;
  return Screen;
}

int main()
{
  Check(!Call(MessageLayer, &TextChar, true), "no registered site: a switched-on stream draws as before");
  MeguLitDrawSkip::Register(DrawAt, Self, Empty);
  Check(LastLog.find("MeguLit_DRAWSKIP ready addr=538f14") == 0, "the registered draw call is announced to the host");
  int logs = Logs;
  MeguLitDrawSkip::Register(DrawAt, Self, Empty);
  Check(Logs == logs && MeguLitDrawSkip::Count == 1, "a second registration of the same address changes nothing");

  Check(!Call(MessageLayer, &TextChar, false), "nothing switched on yet: the message layer draws");
  Check(Call(MessageLayer, &TextChar, true), "the switched-on line (y 0x90) draws nothing");
  Check(LastLog.find("MeguLit_DRAWSKIP hit n=1 ") == 0, "the first character not drawn is reported at once");
  Check(Call(MessageLayer, &TextLine, false), "another line of the locked message layer (y 2, not switched on) draws nothing");
  Check(MeguLitDrawSkip::Skipped == 9, "every character not drawn is counted (1 + 8)");
  Check(!Call(NameLayer, &TextChar, false), "the name box (another layer) still draws");
  Check(!Call(MenuLayer, &TextLine, false), "a menu or choice layer still draws");
  Check(!Call(MessageLayer, &TextChar, false, DrawAt + 0x10), "a call at another hook address is never touched");
  Call(MessageLayer, &EmptyText, true);
  Check(MeguLitDrawSkip::Skipped == 9, "an empty text is left alone and not counted");

  DWORD now = GetTickCount();
  Check(MeguLitDrawSkip::Decide(MessageLayer, false, now + 1000), "the lock holds within LockFor of the last switched-on call");
  Check(!MeguLitDrawSkip::Decide(MessageLayer, false, now + MeguLitDrawSkip::LockFor + 2000), "the lock lapses LockFor after the host stopped switching the stream on");
  Check(!MeguLitDrawSkip::Decide(0, false, now), "a call without a drawing object is never locked");

  {
    static Frame copy;
    static uintptr_t real[16];
    memset(&copy, 0, sizeof copy);
#ifndef _WIN64
    copy.head.esp = (uintptr_t)real;
#else
    copy.head.rsp = (uintptr_t)real;
#endif
    Check(MeguLitDrawSkip::RealStack(&copy.head) == real, "a breakpoint context (a copy) works on the real stack");
    Frame f;
#ifndef _WIN64
    f.head.esp = (uintptr_t)&f.head.eflags;
#else
    f.head.rsp = (uintptr_t)&f.head.eflags;
#endif
    Check(MeguLitDrawSkip::RealStack(&f.head) == &f.head.retaddr, "an inline hook context is the stack itself");
  }
  // 2026-12-25: the hide goes off. The lock used to go on for LockFor, and no line at all was drawn
  Host = false;
  LastLog.clear();
  Check(!Call(MessageLayer, &TextLine, false), "the host switched the hide off: the next line of the message layer is drawn at once");
  Host = true;
  Check(Call(MessageLayer, &TextChar, true), "and is left out again when the hide is on again");

  MeguLitDrawSkip::Register(KeptAt, Self, Empty);
  MeguLitDrawSkip::Redraws(KeptAt, KeepCall, AgainCall);
  Type(MessageLayer, 0, 0, L"前", true), Type(MessageLayer, 24, 0, L"の", true), Type(MessageLayer, 0, 30, L"頁", true);
  Type(MessageLayer, 0, 0, L"今", true), Type(MessageLayer, 24, 0, L"の", true), Type(MessageLayer, 0, 30, L"頁", false);
  LastLog.clear();
  Check(Off() == L"今の頁", "the line that was left out is drawn when the hide goes off, and nothing of the page before");
  Check(LastLog == "MeguLit_DRAWSKIP drawn n=3", "the host is told that the game's text is drawn again");
  Check(Off().empty(), "once");

  Type(MessageLayer, 0, 0, L"逐", true), Type(NameLayer, 0, 0, L"字", true);
  Gone = NameLayer;
  Check(Off() == L"逐", "a layer the script has thrown away since is left alone");
  Gone = 0;

  Type(MessageLayer, 1, 0, L"縁", true), Type(MessageLayer, 0, 1, L"縁", true), Type(MessageLayer, 0, 0, L"縁", true), Type(MessageLayer, 24, 0, L"取", true);
  Check(Off() == L"縁縁縁取", "a character drawn several times for its outline is one place of one page");
  Type(MessageLayer, 0, 0, L"あ", true), Type(MessageLayer, 0, 0, L"あい", true), Type(MessageLayer, 0, 0, L"あいう", true);
  Check(Off() == L"あいう", "a line drawn whole again for every character is drawn as it stands now");
  Type(MessageLayer, 300, 0, L"縦", true), Type(MessageLayer, 300, 30, L"書", true), Type(MessageLayer, 260, 0, L"き", true);
  Check(Off() == L"縦書き", "the next column of vertical text is no new page");

  // the game types on after the hide went off in the middle of a line, before the watching thread came round
  Type(MessageLayer, 0, 0, L"途", true), Type(MessageLayer, 24, 0, L"中", true);
  Screen.clear(), LastLog.clear(), Host = false;
  Type(MenuLayer, 500, 400, L"札", false);
  Check(Screen == L"途中札", "what was left out comes first");
  Type(MessageLayer, 48, 0, L"で", false);
  Check(Screen == L"途中札で", "and the game draws the rest itself");
  Screen.clear();
  Type(MessageLayer, 0, 0, L"次", false);
  Check(Screen == L"次", "the line after is the game's alone");
  Host = true;
  Type(MessageLayer, 0, 0, L"古", true);
  Screen.clear(), LastLog.clear(), Host = false;
  Type(MessageLayer, 0, 0, L"新", false);
  Check(Screen == L"新", "a page the game begins itself is not drawn over with the one before");
  Check(LastLog.find("MeguLit_DRAWSKIP drawn n=") == 0, "drawing by the game itself is reported as well");
  Host = true;
  Type(MessageLayer, 0, 200, L"台", true);
  Gone = MessageLayer, Host = false, LastLog.clear();
  Type(MenuLayer, 500, 400, L"札", false);
  Check(LastLog.empty(), "a menu drawn after the hide went off says nothing about the dialogue");
  Gone = 0, Host = true;
  printf("%d failure(s)\n", failures);
  return failures;
}
