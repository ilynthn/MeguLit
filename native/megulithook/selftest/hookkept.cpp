// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-25 (an NScripter game, MeguLit's bridge started again while a line was up): the game's thread waits for the click inside the hooked
   function, and an old return address of the hook's stub is left on its stack. The hook is switched off and kept, not freed; the next bridge got
   no hook there ("MH_ERROR_ALREADY_CREATED") and the engine's text stayed unread until the game was restarted.
   The insert and remove code is the shipped one (hookslots-cut.cjs), MinHook and MeguLitSafeUnhook.h are real. */
#include <windows.h>
#include <cstdio>
#include <mutex>
#include <string>
#include <thread>
#include <unordered_map>
#include "MinHook.h"
#include "MeguLitSafeUnhook.h"
static DWORD DUMMYWORD;
#define DUMMY (&DUMMYWORD)
namespace Msg { template <class... A> bool Log(A...) { return true; } }
static void RemoveHook(uint64_t, int = 0) {}
struct TextHook
{
  union { uint64_t address = 0; void *location; };
  BYTE trampoline[140];
  volatile long useCount = 0;
  int sent = 0;
  void Send(uintptr_t) { sent++; }
  void Send(void *) {}   // the real one is overloaded too
  bool InsertHookCode();
  void RemoveHookCode();
};
#include "hookkept-snippet.h"

static HANDLE inside, go;
/* the frame of the function that waits lies over what the stub left on the stack, never written to */
__declspec(noinline) static int Stand(volatile char *frame, int n) { SetEvent(inside); WaitForSingleObject(go, INFINITE); return frame ? n + 1 : 0; }
__declspec(noinline) static int Line(int n) { volatile char frame[2048]; if (n < 0) return n; return n > 100 ? Stand(frame, n) : n + 1; }
__declspec(noinline) static int Other(int n) { volatile char frame[2048]; if (n < 0) return n; return n > 100 ? Stand(frame, n) : n + 1; }
static int (*volatile line)(int) = Line;
static int (*volatile other)(int) = Other;
static int (*otherOriginal)(int);
static int replaced = 0;
__declspec(noinline) static int Mine(int n) { replaced++; const int r = otherOriginal(n); return r + 1000; }

static int failed = 0;
static void Check(bool ok, const char *what) { printf("%s %s\n", ok ? "PASS" : "FAIL", what); if (!ok) failed++; }
int main()
{
  MH_Initialize();
  inside = CreateEventW(nullptr, FALSE, FALSE, nullptr); go = CreateEventW(nullptr, FALSE, FALSE, nullptr);
  auto *hook = (TextHook *)VirtualAlloc(nullptr, sizeof(TextHook) * 8, MEM_COMMIT, PAGE_EXECUTE_READWRITE);
  for (int i = 0; i < 8; i++) hook[i].location = (void *)line;

  Check(hook[0].InsertHookCode() && line(1) == 2 && hook[0].sent == 1, "a hook reads the line");
  int answer = 0;
  std::thread game([&] { answer = line(101); });
  WaitForSingleObject(inside, INFINITE);
  hook[0].RemoveHookCode();
  Check(MeguLitUnhook::IsKept((void *)line), "removed while the game waits inside: kept, not freed");
  const bool again = hook[1].InsertHookCode();
  Check(again, "the next bridge's hook goes in while the game still waits");
  if (!again) { SetEvent(go); game.join(); return failed; }
  Check(line(2) == 3 && hook[1].sent == 1 && hook[0].sent == 2, "it reads the next line, the old one nothing");
  hook[1].RemoveHookCode();
  Check(line(3) == 4 && hook[1].sent == 1 && MeguLitUnhook::IsKept((void *)line), "removed again under the same wait: the game goes on unread");
  Check(hook[2].InsertHookCode() && line(4) == 5 && hook[2].sent == 1, "and put in a third time");
  SetEvent(go); game.join();
  Check(answer == 102, "the waiting call ends as the game wrote it");
  hook[2].RemoveHookCode();
  Check(!MeguLitUnhook::IsKept((void *)line) && line(5) == 6 && hook[2].sent == 1, "nobody inside: freed");
  Check(hook[3].InsertHookCode() && line(6) == 7 && hook[3].sent == 1 && hook[2].sent == 1, "a new hook goes in as on the first day");
  hook[3].RemoveHookCode();

  Check(ReplaceFunction((PVOID)other, (PVOID)Mine, (PVOID *)&otherOriginal) && other(1) == 1002, "a function is replaced");
  std::thread second([&] { answer = other(101); });
  WaitForSingleObject(inside, INFINITE);
  Check(!RemoveReplaced((void *)other) && other(2) == 3, "taken out while the game waits inside: kept");
  Check(ReplaceFunction((PVOID)other, (PVOID)Mine, (PVOID *)&otherOriginal) && other(3) == 1004, "and replaced again by the next bridge");
  SetEvent(go); second.join();
  Check(answer == 1102, "the waiting call ends as it began");
  Check(RemoveReplaced((void *)other) && other(4) == 5, "nobody inside: freed");
  return failed;
}
