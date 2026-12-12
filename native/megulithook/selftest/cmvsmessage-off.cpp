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
#include <cstdarg>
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
static std::vector<std::string> Said;
static bool has(const std::string &fragment) {
 for (const auto &s : Said) if (s.find(fragment) != std::string::npos) return true;
 return false;
}
namespace Msg {
 inline void record(const char *format, va_list args) {
  char buf[512]; vsnprintf(buf, sizeof buf, format, args); Said.emplace_back(buf); Logged++;
 }
 inline void Log(const char *format, ...) { va_list args; va_start(args, format); record(format, args); va_end(args); }
 inline void Log(UINT, const char *format, ...) { va_list args; va_start(args, format); record(format, args); va_end(args); }
}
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
 // armed, on and hiding the line, the user's 名字牌 switch off (no #names line): the engine draws its own name, nothing is said
 Selected = true;
 // a text object the engine writes on: place 0,0, pen 0,0, character size 24 (CmvsMessage.h PlaceX..CharSize)
 static long object[64] = {}; object[0x1c / 4] = 24; const uintptr_t window = (uintptr_t)object;
 {
  const char *line = "\x82\xa0"; hook_context b{}; b.ecx = window; b.stack[0] = body; b.stack[1] = (uintptr_t)line;
  static BYTE data[TEXT_BUFFER_SIZE + 8]; TextBuffer tb{data, 0}; HookParam hp{0x44acb0}; uintptr_t split = 0;
  CmvsMessage::Text(&b, &hp, &tb, &split);
 }
 auto nameCall = [&](const char *text, hook_context *c, int *said) {
  *c = hook_context{}; c->ecx = window; c->stack[0] = name; c->stack[1] = (uintptr_t)text;
  static BYTE data[TEXT_BUFFER_SIZE + 8]; TextBuffer b{data, 0}; HookParam hp{0x44acb0}; uintptr_t split = 0; int logged = Logged;
  CmvsMessage::Text(c, &hp, &b, &split); *said = Logged - logged;
 };
 {
  char buffer[] = "\\wc\x8d\xe7\\ws"; hook_context c; int said;
  nameCall(buffer, &c, &said);
  Check(c.stack[1] == (uintptr_t)buffer && !strcmp(buffer, "\\wc\x8d\xe7\\ws"), "no #names: the name row's bytes reach the engine unchanged");
  Check(said == 0, "no #names: no name row is said to the reader");
 }
 InterlockedExchange(&CmvsMessage::Names, 1);
 {
  char buffer[] = "\\wc\x8d\xe7\\ws"; hook_context c; int said;
  nameCall(buffer, &c, &said);
  Check(c.stack[1] != (uintptr_t)buffer && !strcmp((const char *)c.stack[1], "\\wc\x81\x40\\ws"), "#names: the engine is handed a blank name row");
  Check(!strcmp(buffer, "\\wc\x8d\xe7\\ws"), "#names: the engine's own buffer is not written");
  Check(said == 1, "#names: the name row is said to the reader (role=name hidden=1)");
 }
 // the control file decides Names: a `#names` line among the # lines after #cfg, and only with cmvsMessage=1
 {
  wchar_t tmp[MAX_PATH], dir[MAX_PATH + 32], file[MAX_PATH + 64]; GetTempPathW(MAX_PATH, tmp);
  swprintf_s(dir, L"%sMeguLit", tmp); CreateDirectoryW(dir, nullptr); swprintf_s(dir, L"%sMeguLit\\draw", tmp); CreateDirectoryW(dir, nullptr);
  swprintf_s(file, L"%s\\%lu.txt", dir, GetCurrentProcessId());
  auto control = [&](const wchar_t *text) {
   HANDLE h = CreateFileW(file, GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, 0, nullptr); DWORD n;
   WriteFile(h, "\xff\xfe", 2, &n, nullptr); WriteFile(h, text, (DWORD)(wcslen(text) * 2), &n, nullptr); CloseHandle(h);
   CmvsMessage::ReadControl(); return InterlockedCompareExchange(&CmvsMessage::Names, 0, 0) != 0;
  };
  Check(!control(L"#cfg roles=0 embed=1 zh=1 cmvsMessage=1 cmvsChoiceText=1\r\n\x8a\xbf\t\t\r\n"), "control file without #names: Names off");
  Check(control(L"#cfg roles=0 embed=1 zh=1 cmvsMessage=1 cmvsChoiceText=1\r\n#clearline\r\n#names\r\n\u3042\t\t\r\n"), "#names after the other # lines: Names on");
  Check(!control(L"#cfg roles=0 embed=1 zh=1 cmvsMessage=1\r\n\u3042\t\t\r\n#names\r\n"), "#names after the entries is not a # line of the header");
  Check(!control(L"#cfg roles=0 embed=1 zh=1 cmvsMessage=0\r\n#names\r\n"), "#names with cmvsMessage=0: Names off");
  Check(!control(L"#cfg roles=0 embed=1 zh=1 cmvsMessage=1\r\n#namesx\r\n"), "a line that only starts with #names is not it");
  // The script draws the bottom slot first, then works upwards. It reuses
  // object 0 in Settings and releases it without redrawing the current line.
  // A shared command or incomplete dispatch table cannot prove that
  // clearing the object and releasing it are separate events.
  {
    using namespace CmvsMessageSig;
    unsigned char image[160] = {};
    const View view{image, sizeof(image), 0x4000, 16, 96};
    Map map{true, 128, 3};
    auto word = [&](int offset, std::uint32_t value) { std::memcpy(image + offset, &value, sizeof(value)); };
    word(132, view.base + 24);
    std::memcpy(image + 24, "\xe8\0\0\0\0\x5b\x5d\xc2\x04\x00", 10);
    word(25, 56 - 29);
    Check(CmvsLog::Command(view, map, 1) == 24 && !CmvsLog::Command(view, map, 2), "one valid system command");
    word(136, view.base + 24);
    Check(!CmvsLog::Command(view, map, 1), "shared dispatch cannot be used as a page boundary");
    word(136, 0); image[32] = 8;
    Check(!CmvsLog::Command(view, map, 1), "a different return sequence is not this command");
    image[32] = 4; word(25, 97 - 29);
    Check(!CmvsLog::Command(view, map, 1), "call target must be code");
    word(25, 56 - 29); map.count = 9;
    Check(!CmvsLog::Command(view, map, 1), "truncated dispatch table");
  }
  const wchar_t *history = L"#cfg roles=0 embed=0 zh=1 cmvsBacklog=1 cmvsLogHide=1\r\n"
    L"#table cmvs logObject=0 logRect=1280,720,592,620 logGrid=25,30,35,104,6,2\r\n";
  using namespace CmvsMessage;
  CanvasW = 1280; CanvasH = 720;
  control(history);
  Check(!LogMode, "no removal site: leave every character alone");
  ReleaseSite = 1; ClearSite = 2;
  ObserveHistory = [](uintptr_t release, uintptr_t clear) { return release == 1 && clear == 2; };
  control(history);
  Check(LogMode == 2 && On == 0 && Names == 0 && ChoiceObject == -1, "the log can be the only active role");
  Roles.sites = 3; Roles.site[2] = {0x41010, 1, CmvsMessageSig::Object, 3};
  static long box[64] = {};
  box[3] = 592; box[5] = 620; box[6] = 720; box[7] = 25;
  box[0x98 / 4] = 592; box[0x9c / 4] = 555;
  std::string Blanks;
  auto showLog = [&](const char *text, int id = 0) {
    hook_context c{}; c.ecx = (uintptr_t)box; c.stack[0] = processStartAddress + 0x41010; c.stack[1] = (uintptr_t)text;
    c.ebx = id;
    static BYTE data[TEXT_BUFFER_SIZE + 8]; TextBuffer b{data, 0}; HookParam hp{0x44acb0}; uintptr_t split = 0;
    CmvsMessage::Text(&c, &hp, &b, &split);
    Check(b.size == strlen(text) && !memcmp(data, text, b.size), "the host still receives the unmodified bytes");
    if (c.stack[1] == (uintptr_t)text) return false;
    Check(split == Engine::OtherRole, "a log line is never a new sentence");
    return std::string((const char *)c.stack[1]) == Blanks;
  };
  std::string label("\x81\x40");
  for (int i = 1; i < 50; ++i) label += "\x82\xa0";
  for (int i = 0; i < 50; ++i) Blanks += "\x81\x40";
  Check(!showLog(label.c_str(), 1) && !LogOpen, "a different text object is not a log");
  box[5] = 512;
  Check(!showLog(label.c_str()) && !LogOpen, "settings text on the same object stays visible");
  box[5] = 620; box[0x9c / 4] = 554;
  Check(!showLog(label.c_str()) && !LogOpen, "an unexpected baseline cannot start a log");
  box[0x9c / 4] = 555;
  Said.clear();
  Check(showLog(label.c_str()) && LogOpen && Rows[5] == 3, "one log entry is blanked once at full length");
  Check(has("ev=open") && has("role=log id=315 x=592 y=555 size=25 canvas=1280x720 hidden=1 text=" + label.substr(0,48))
    && has("id=316 x=592 y=585") && has("id=317 x=592 y=615"), "three physical lines use the actual pen and pitch");
  Said.clear(); ClearHistory(false);
  Check(has("gone id=315") && has("gone id=316") && has("gone id=317") && !has("ev=close") && LogOpen,
    "scroll removes every old row without restoring the dialogue");
  Check(!showLog("a") && !showLog("{a/b}") && !showLog((label + "\\n").c_str()) && !showLog((label + "\x82").c_str())
    && !showLog((label + label).c_str()) && !Rows[5], "unsupported or clipped entries stay with the game");
  box[0x9c / 4] = 37;
  Blanks = "\x81\x40";
  Check(showLog("\x82\xa2") && has("id=300 x=592 y=37"), "single line uses the measured two pixel offset");
  control(L"#cfg cmvsBacklog=1\r\n#table cmvs logObject=0 logRect=1280,720,592,620 logGrid=25,30,35,104,6,2\r\n");
  Check(LogMode == 1 && !showLog("\x82\xa2") && has("gone id=300"), "revoked hide permission restores the next redraw");
  ClearHistory(true);
  Check(!LogOpen && has("ev=close"), "release restores the sentence before the next message");
  control(L"#cfg cmvsBacklog=1 cmvsLogHide=1\r\n#table cmvs logObject=0 logRect=1280,720,592,620 logGrid=25,30,35,104,6,2 logObject=0\r\n");
  Check(!LogMode, "duplicate fields do not authorize a log");
  control(L"#cfg cmvsBacklog=1 cmvsLogHide=1\r\n#table cmvs logObject=0 logRect=1280,720,592,620 logGrid=25,30,35,104,6,2");
  Check(!LogMode, "an incomplete line does not authorize a log");
  control(L"#cfg cmvsBacklog=1 cmvsLogHide=1\r\n#table cmvs logObject=0 logRect=1280,720,592,620 logGrid=25,30,35,104,7,2\r\n");
  Check(!LogMode, "a different layout cannot be substituted mid-session");
  DeleteFileW(file);
 }
 printf("CMVS message off-equivalence: %d checks, %d failures\n", Checks, Failures);
 return Failures;
}
