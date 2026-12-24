// SPDX-License-Identifier: GPL-3.0-or-later
// The Pal hook's `before` (Pal.cpp) calls PalMessage::Row after it has handed the text to the host, and the text-sprite
// transaction calls PalMessage::Placed when it unlocks. While the switch is off (not armed, or armed with softpalMessage=0)
// neither may change anything the engine reads or say anything: the same stack (arg2 is the engine's own text pointer) and
// no log line. Switched on, the name row is still left alone while the dialogue line is not being hidden.
#include <windows.h>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <initializer_list>
// ---- the LunaHook pieces PalMessage.h uses ----
struct hook_context { uintptr_t _eflags, edi, esi, ebp, esp, ebx, edx, ecx, eax, eflags; union { uintptr_t stack[16]; uintptr_t retaddr; }; };
struct ThreadParam { DWORD processId; uint64_t addr, ctx, ctx2; };
namespace Engine { enum { UnknownRole = 0, ScenarioRole, NameRole, OtherRole }; }
static int Logged = 0;
namespace Msg { inline void Log(const char *, ...) { Logged++; } inline void Log(UINT, const char *, ...) { Logged++; } }
uintptr_t processStartAddress = 0x400000;
static bool Hiding = true;
bool check_embed_able(const ThreadParam &) { return Hiding; }
#include "../PalMessage.h"

static int Failures = 0, Checks = 0;
static void Check(bool ok, const char *why) { Checks++; if (!ok) { Failures++; printf("FAIL %s\n", why); } }
static void Same(const char *what, const char *text, uintptr_t ret) {
 hook_context c{}; c.stack[0] = ret; c.stack[1] = 0x1111; c.stack[2] = (uintptr_t)text; c.stack[3] = 1; c.stack[4] = 0x2222;
 hook_context before = c; int logged = Logged;
 PalMessage::Row(&c, &c.stack[2]);
 PalMessage::Placed(96, 518, 26);
 char why[160];
 snprintf(why, sizeof why, "%s: the engine's stack untouched", what); Check(!memcmp(&c, &before, sizeof c), why);
 snprintf(why, sizeof why, "%s: nothing said", what); Check(Logged == logged, why);
}
static void All(const char *state) {
 const uintptr_t name = processStartAddress + 0x26173, line = processStartAddress + 0x26030, other = processStartAddress + 0x1234;
 const char *texts[] = {"\x97\x4a\x8f\x8f", "<c1>\x97\x4a</c>", "ASCII", "", nullptr};
 for (const char *t : texts) for (uintptr_t ret : {name, line, other}) {
  char what[120]; snprintf(what, sizeof what, "%s, %s call", state, ret == name ? "name" : ret == line ? "line" : "unknown"); Same(what, t, ret);
 }
}
int main() {
 All("not armed");
 PalMessage::Image = processStartAddress; PalMessage::Message.ok = true; PalMessage::Message.name = 0x26173; PalMessage::Message.line = 0x26030;
 InterlockedExchange(&PalMessage::Ready, 1);
 All("armed, softpalMessage=0");
 // switched on, the dialogue line not being hidden: the name row is the engine's own
 InterlockedExchange(&PalMessage::On, 1); Hiding = false;
 {
  const char *text = "\x97\x4a\x8f\x8f"; hook_context c{}; c.stack[0] = processStartAddress + 0x26173; c.stack[2] = (uintptr_t)text;
  PalMessage::Row(&c, &c.stack[2]); Check(c.stack[2] == (uintptr_t)text, "on, line not hidden: the engine draws its own name");
 }
 // switched on and hiding: the routine is given a blank copy, the engine's buffer is not written
 Hiding = true;
 {
  char buffer[] = "\x97\x4a\x8f\x8f"; hook_context c{}; c.stack[0] = processStartAddress + 0x26173; c.stack[2] = (uintptr_t)buffer;
  PalMessage::Row(&c, &c.stack[2]);
  Check(c.stack[2] != (uintptr_t)buffer && !strcmp((const char *)c.stack[2], "\x81\x40\x81\x40"), "on, hiding: the routine gets a blank copy");
  Check(!strcmp(buffer, "\x97\x4a\x8f\x8f"), "on, hiding: the engine's own name buffer is unchanged");
 }
 // the control file decides On: softpalMessage=1 and the user's 名字牌 switch (a `#names` line among the # lines after #cfg)
 {
  wchar_t tmp[MAX_PATH], dir[MAX_PATH + 32], file[MAX_PATH + 64]; GetTempPathW(MAX_PATH, tmp);
  swprintf_s(dir, L"%sMeguLit", tmp); CreateDirectoryW(dir, nullptr); swprintf_s(dir, L"%sMeguLit\\draw", tmp); CreateDirectoryW(dir, nullptr);
  swprintf_s(file, L"%s\\%lu.txt", dir, GetCurrentProcessId());
  auto control = [&](const wchar_t *text) {
   HANDLE h = CreateFileW(file, GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, 0, nullptr); DWORD n;
   WriteFile(h, "\xff\xfe", 2, &n, nullptr); WriteFile(h, text, (DWORD)(wcslen(text) * 2), &n, nullptr); CloseHandle(h);
   PalMessage::ReadControl(); return InterlockedCompareExchange(&PalMessage::On, 0, 0) != 0;
  };
  Check(!control(L"#cfg roles=0 embed=1 zh=1 softpalMessage=1\r\nあ\t\t\r\n"), "softpalMessage=1 without #names: off");
  // off by the control file: the name row's bytes reach the engine unchanged and nothing is said
  {
   char buffer[] = "\x97\x4a\x8f\x8f"; hook_context c{}; c.stack[0] = processStartAddress + 0x26173; c.stack[2] = (uintptr_t)buffer; int logged = Logged;
   PalMessage::Row(&c, &c.stack[2]); PalMessage::Placed(96, 518, 26);
   Check(c.stack[2] == (uintptr_t)buffer && !strcmp(buffer, "\x97\x4a\x8f\x8f") && Logged == logged, "no #names: the engine draws its own name, nothing said");
  }
  Check(control(L"#cfg roles=0 embed=1 zh=1 softpalMessage=1\r\n#clearline\r\n#names\r\nあ\t\t\r\n"), "softpalMessage=1 and #names: on");
  Check(!control(L"#cfg roles=0 embed=1 zh=1 softpalMessage=1\r\nあ\t\t\r\n#names\r\n"), "#names after the entries is not a # line of the header");
  Check(!control(L"#cfg roles=0 embed=1 zh=1 softpalMessage=0\r\n#names\r\n"), "#names with softpalMessage=0: off");
  Check(!control(L"#cfg roles=0 embed=1 zh=1 softpalMessage=1\r\n#namesx\r\n"), "a line that only starts with #names is not it");
  DeleteFileW(file);
 }
 printf("Softpal message off-equivalence: %d checks, %d failures\n", Checks, Failures);
 return Failures;
}
