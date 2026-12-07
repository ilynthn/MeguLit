// SPDX-License-Identifier: GPL-3.0-or-later
// The two EmbedCMVS hooks read their text through CmvsMessage::Text instead of upstream's plain USING_STRING read. While the
// switch is off (not armed, or armed with cmvsMessage=0, or a call the command map does not know) the hook must hand the host
// exactly what upstream did, and change nothing the engine will read: the same bytes and length, split 0 (the same stream),
// the same stack (the write-back of EMBED_AFTER_NEW goes to the same argument slot), and no log line.
// Upstream (texthook.cc TextHook::Send, no text_fun, USING_STRING, ANSI): lpDataIn = stack[offset]; size = strlen, capped at
// TEXT_BUFFER_SIZE; a null pointer or an empty string sends nothing; split 0 (no USING_SPLIT).
#include <windows.h>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>
// ---- the LunaHook pieces CmvsMessage.h uses, with their real layout and meaning ----
enum { TEXT_BUFFER_SIZE = 3000 };
struct hook_context { uintptr_t _eflags, edi, esi, ebp, esp, ebx, edx, ecx, eax, eflags; union { uintptr_t stack[16]; uintptr_t retaddr; }; };
struct HookParam { uint64_t address; };
struct ThreadParam { DWORD processId; uint64_t addr, ctx, ctx2; };
struct TextBuffer {
 BYTE *const data; size_t size;
 void from(const char *c) { size = strnlen(c, TEXT_BUFFER_SIZE); if (size) strncpy((char *)data, c, TEXT_BUFFER_SIZE); }
};
namespace Engine { enum { UnknownRole = 0, ScenarioRole, NameRole, OtherRole }; }
static int Logged = 0;
namespace Msg { inline void Log(const char *, ...) { Logged++; } inline void Log(UINT, const char *, ...) { Logged++; } }
uintptr_t processStartAddress = 0x400000;
static bool Selected = true;
bool check_embed_able(const ThreadParam &) { return Selected; }
uintptr_t queryrelativeret(HookParam &, uintptr_t retaddr) { return retaddr - processStartAddress; }
#include "../CmvsMessage.h"

static int Failures = 0, Checks = 0;
static void Check(bool ok, const char *why) { Checks++; if (!ok) { Failures++; printf("FAIL %s\n", why); } }
// what upstream sends for the same call
static std::string Upstream(const char *text) { if (!text) return ""; size_t n = strlen(text); return std::string(text, n < TEXT_BUFFER_SIZE ? n : TEXT_BUFFER_SIZE); }
static void Same(const char *what, const char *text, uintptr_t ret) {
 hook_context c{}; c.ecx = 0x12345678; c.stack[0] = ret; c.stack[1] = (uintptr_t)text; c.stack[2] = 0xabcd;
 hook_context before = c;
 static BYTE data[TEXT_BUFFER_SIZE + 8]; memset(data, 0xee, sizeof data);
 TextBuffer b{data, 0}; HookParam hp{0x44b010}; uintptr_t split = 0; int logged = Logged;
 CmvsMessage::Text(&c, &hp, &b, &split);
 std::string want = Upstream(text), got((const char *)data, b.size);
 char why[160];
 snprintf(why, sizeof why, "%s: the host gets upstream's bytes", what); Check(got == want, why);
 snprintf(why, sizeof why, "%s: split 0, the same stream as upstream", what); Check(split == 0, why);
 snprintf(why, sizeof why, "%s: the engine's stack and registers untouched", what); Check(!memcmp(&c, &before, sizeof c), why);
 snprintf(why, sizeof why, "%s: nothing logged", what); Check(Logged == logged, why);
}
static void All(const char *state, uintptr_t ret) {
 std::string big(40000, 'a'); big[39998] = (char)0x82; big[39999] = (char)0xa0;
 const char *texts[] = {"\x81\x40\x82\xbb\x82\xb1\x82\xcd\x81\x41\x8d\x8b\x9e\xd8\x82\xc8\x95\x94\x89\xae\x82\xbe\x82\xc1\x82\xbd\x81\x42",
  "\\wc\x8d\xe7\\ws", "{\x8a\xbf/\x82\xa9\x82\xf1}\\n\x82\xa0", "ASCII only", "", big.c_str(), nullptr};
 const char *names[] = {"a line", "a name row with codes", "ruby and a line break", "ASCII", "empty", "over the buffer", "null pointer"};
 for (int i = 0; i < 7; i++) { char what[120]; snprintf(what, sizeof what, "%s, %s", state, names[i]); Same(what, texts[i], ret); }
}
int main() {
 const uintptr_t name = processStartAddress + 0x4c415, body = processStartAddress + 0x4c329, other = processStartAddress + 0x1234;
 // not armed: no command map (a build the map does not fit, or Arm never ran)
 All("not armed (name call)", name); All("not armed (body call)", body);
 // armed, switched off by the control file
 CmvsMessage::Roles.ok = true; CmvsMessage::Roles.sites = 2; CmvsMessage::Image = processStartAddress;
 CmvsMessage::Roles.site[0] = CmvsMessageSig::Site{0x4c329, 0, CmvsMessageSig::Body, -1};
 CmvsMessage::Roles.site[1] = CmvsMessageSig::Site{0x4c415, 1, CmvsMessageSig::Name, -1};
 InterlockedExchange(&CmvsMessage::Ready, 1);
 All("armed, cmvsMessage=0 (name call)", name); All("armed, cmvsMessage=0 (body call)", body);
 // armed and on, but a call the map does not know (a third caller of the text functions)
 InterlockedExchange(&CmvsMessage::On, 1);
 All("on, unknown call", other);
 // armed and on, the line is not being hidden: a name row is read as upstream and only its role is said, never blanked
 Selected = false;
 {
  const char *text = "\\wc\x8d\xe7\\ws"; hook_context c{}; c.ecx = 0x12345678; c.stack[0] = name; c.stack[1] = (uintptr_t)text;
  static BYTE data[TEXT_BUFFER_SIZE + 8]; TextBuffer b{data, 0}; HookParam hp{0x44acb0}; uintptr_t split = 0;
  CmvsMessage::Text(&c, &hp, &b, &split);
  Check(std::string((const char *)data, b.size) == Upstream(text), "on, line not hidden: the host still gets upstream's bytes");
  Check(c.stack[1] == (uintptr_t)text, "on, line not hidden: the engine draws its own name");
  Check(split == Engine::NameRole, "on: the name row is a stream of its own (read-only in HookBridge)");
 }
 printf("CMVS message off-equivalence: %d checks, %d failures\n", Checks, Failures);
 return Failures;
}
