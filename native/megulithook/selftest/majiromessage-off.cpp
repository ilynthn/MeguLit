// SPDX-License-Identifier: GPL-3.0-or-later
// The old Majiro hook (SpecialHookMajiro in Majiro.cpp) calls MajiroMessage::Piece after it has handed the piece to the host.
// While the switch is off (not armed, or armed with majiroMessage=0) Piece must change nothing the engine reads: the same
// stack (the piece pointer is the engine's own) and no log line. Switched on, a piece is still left alone while the host is
// not hiding this game, and a piece that is no part of the current message is never blanked.
#include <windows.h>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <initializer_list>
// ---- the LunaHook pieces MajiroMessage.h uses ----
struct hook_context { uintptr_t _eflags, edi, esi, ebp, esp, ebx, edx, ecx, eax, eflags; union { uintptr_t stack[16]; uintptr_t retaddr; }; };
struct TextBuffer { BYTE *const data; size_t size; };
struct HookParam { uint64_t address; uint64_t type; void (*text_fun)(hook_context *, HookParam *, TextBuffer *, uintptr_t *); };
enum : uint64_t { USING_STRING = 1, NO_CONTEXT = 2 };
static int Hooked = 0;
bool NewHook(HookParam, const char *) { Hooked++; return true; }
struct ThreadParam { uint64_t addr; };
struct CommonSharedMem { bool fastskipignore; struct { bool use; ThreadParam tp; } embedtps[32]; };
static CommonSharedMem Shared{};
CommonSharedMem *commonsharedmem = &Shared;
bool host_connected = true;
bool isPauseKeyPressed() { return false; }
static int Logged = 0;
namespace Msg { inline void Log(const char *, ...) { Logged++; } }
uintptr_t processStartAddress = 0x400000;
#include "../MajiroMessage.h"

static int Failures = 0, Checks = 0;
static void Check(bool ok, const char *why) { Checks++; if (!ok) { Failures++; printf("FAIL %s\n", why); } }
static void Same(const char *what, const char *piece, uintptr_t ret) {
 hook_context c{}; c.stack[0] = ret; c.stack[1] = 0x4c3640; c.stack[2] = 0x1234; c.stack[3] = (uintptr_t)piece; c.stack[4] = 0x99;
 hook_context before = c; int logged = Logged;
 MajiroMessage::Piece(&c);
 char why[160];
 snprintf(why, sizeof why, "%s: the engine's stack untouched", what); Check(!memcmp(&c, &before, sizeof c), why);
 snprintf(why, sizeof why, "%s: nothing logged", what); Check(Logged == logged, why);
}
static void All(const char *state) {
 const uintptr_t proc = processStartAddress + 0x1f559, syscall = processStartAddress + 0x1a2a0;
 const char *pieces[] = {"\x96\x6c\x82\xcd\x83\x5e\x83\x4e\x83\x56\x81\x5b", "\x82\xdc\x82\xb3\x82\xa8", "ASCII", "", nullptr};
 for (const char *p : pieces) for (uintptr_t ret : {proc, syscall}) { char what[120]; snprintf(what, sizeof what, "%s, %s call", state, ret == proc ? "proc's" : "syscall"); Same(what, p, ret); }
}
int main() {
 Shared.embedtps[0].use = true; // the host hides this game's dialogue
 All("not armed");
 MajiroMessage::Image = processStartAddress; MajiroMessage::Message.ok = true; MajiroMessage::Message.ret = 0x1f559;
 InterlockedExchange(&MajiroMessage::Ready, 1);
 All("armed, majiroMessage=0");
 Check(Hooked == 0, "switch off: no hook beyond upstream's");
 // switched on, but the host is not hiding: still nothing
 InterlockedExchange(&MajiroMessage::On, 1); Shared.embedtps[0].use = false;
 All("on, the host not hiding");
 // switched on and hiding: a piece that is no part of the current message is left alone
 Shared.embedtps[0].use = true; strcpy_s(MajiroMessage::Current, "\x96\x6c\x82\xcd\x83\x5e\x83\x4e\x83\x56\x81\x5b\x82\xcc");
 {
  const char *other = "\x82\xcd\x82\xa2"; hook_context c{}; c.stack[0] = processStartAddress + 0x1a2a0; c.stack[3] = (uintptr_t)other;
  MajiroMessage::Piece(&c); Check(c.stack[3] == (uintptr_t)other, "on: a piece that is no part of the message is the engine's own");
  const char *part = "\x83\x5e\x83\x4e\x83\x56"; hook_context d{}; d.stack[0] = processStartAddress + 0x1a2a0; d.stack[3] = (uintptr_t)part;
  MajiroMessage::Piece(&d); Check(d.stack[3] != (uintptr_t)part && !strcmp((const char *)d.stack[3], "\x81\x40\x81\x40\x81\x40"), "on: a piece of the message gets as many wide blanks");
  const char *trail = "\x5e\x83\x4e"; hook_context e{}; e.stack[0] = processStartAddress + 0x1a2a0; e.stack[3] = (uintptr_t)trail;
  MajiroMessage::Piece(&e); Check(e.stack[3] == (uintptr_t)trail, "on: a match that starts inside a character is no match");
 }
 printf("Majiro message off-equivalence: %d checks, %d failures\n", Checks, Failures);
 return Failures;
}
