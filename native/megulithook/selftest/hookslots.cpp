// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-25: a Unity game's engine thread and the watcher of its text hide insert hooks at the same moment. Both took one slot of the
   hook table, the one that failed freed the text buffer the other's live hook writes to, and the game's heap was corrupted (0xc0000374).
   The insert code itself is the shipped one (hookslots-cut.cjs); two threads are held at the points where they met. */
#include <windows.h>
#include <atomic>
#include <cstdio>
#include <cstring>
#include <mutex>
#include <string>
#include <thread>
#include <unordered_map>
#include <vector>
#include <map>
#include <set>
enum { MAX_HOOK = 64, HOOK_NAME_SIZE = 60, HOOKCODE_LEN = 500 };
enum { TOO_MANY_HOOKS, InsertHookFailed };
static const char *TR[] = {"too many", "failed %s"};
struct HookParam { uint64_t address = 0; uint32_t emu_addr = 0; uint64_t type = 0; char name[HOOK_NAME_SIZE] = ""; wchar_t hookcode[HOOKCODE_LEN] = L""; };
namespace Msg { template <class... A> bool Log(A...) { return true; } }
static std::string WideStringToString(const std::wstring &) { return ""; }
static std::mutex JIT_HP_Records_lock;
static std::vector<HookParam> JIT_HP_Records;
static void NotifyHookInserting(uint64_t, wchar_t *) {}
static void RemoveHook(uint64_t, int = 0) {}
static DWORD DUMMY[1];

static std::atomic<int> meet{0};
static bool meeting = false;
static void Meet() { if (!meeting) return; meet++; while (meet < 2) std::this_thread::yield(); }
namespace HookCode { static std::wstring Generate(const HookParam &, DWORD) { Meet(); return L"H"; } }

typedef int MH_STATUS;
enum { MH_OK, MH_ERROR_ALREADY_CREATED, MH_ERROR_UNSUPPORTED_FUNCTION };
static const char *MH_StatusToString(MH_STATUS) { return ""; }
static MH_STATUS MH_CreateHook(void *target, void *, void **original) { *original = (char *)target + 1; return MH_OK; }
static MH_STATUS MH_EnableHook(void *) { return MH_OK; }
namespace MeguLitUnhook
{
  struct Kept { struct { uintptr_t lo, hi; } spans[4]; int nspans; };
  static void RetryKept(void *) {} static bool IsKept(void *) { return false; } static bool TakeKept(void *, Kept &) { return false; } static void KeepAgain(const Kept &) {}
}

struct TextHook
{
  HookParam hp;
  union { uint64_t address = 0; void *location; };
  BYTE trampoline[140];
  int inserts = 0, clears = 0;
  bool Insert(HookParam h) { inserts++; if (h.address == 13) return false; hp = h; address = h.address; return true; }
  void Clear() { clears++; }
  void Send(uintptr_t) {}
  bool InsertHookCode();
};
static TextHook table[MAX_HOOK];
static TextHook (*hooks)[MAX_HOOK] = &table;
#include "hookslots-snippet.h"

static int failed = 0;
static void Check(bool ok, const char *what) { printf("%s %s\n", ok ? "PASS" : "FAIL", what); if (!ok) failed++; }
int main()
{
  { /* the frame hook fails while the engine's text hook goes in */
    meeting = true;
    bool good = false, bad = true;
    std::thread a([&] { HookParam h; h.address = 4096; good = NewHook_1(h, "text"); }), b([&] { HookParam h; h.address = 13; bad = NewHook_1(h, "frame"); });
    a.join(); b.join(); meeting = false;
    int live = 0; bool alone = true;
    for (auto &t : table) { if (t.address == 4096) { live++; alone = alone && !t.clears; } alone = alone && t.inserts < 2; }
    Check(good && !bad && live == 1, "one hook goes in, the other is refused");
    Check(alone, "each insert has a slot of its own and the refused one frees nothing of the live hook");
  }
  { /* each hook's stub calls that hook and goes on in that hook's own function */
    std::atomic<int> wrong{0}, at{0};
    auto run = [&](int i) {
      TextHook &t = table[i];
      t.location = (void *)(uintptr_t)(0x1000 * (i + 1));
      for (int n = 0; n < 200000; n++) {
        t.InsertHookCode();
        if (*(TextHook **)(t.trampoline + this_offset) != &t || *(void **)(t.trampoline + original_offset) != (char *)t.location + 1) wrong++;
      }
    };
    std::thread a(run, 40), b(run, 41); a.join(); b.join();
    Check(!wrong, "a hook's stub never carries the other thread's hook");
  }
  return failed;
}
