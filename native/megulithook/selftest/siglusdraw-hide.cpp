// SPDX-License-Identifier: GPL-3.0-or-later
/* engine-draw SiglusEngine, source hide (SiglusDraw.h, draw.sourceHide), 32-bit: the real push gate and MinHook on a
   stand-in push_back that keeps what it was given (the code a glyph is pushed with), called the way the engine calls it
   from the message layout (mwnd.print, a name inside the message, the backlog), the ruby layout, the name window and a
   choice item. Checks, per srcHide mask, which glyphs are pushed as U+3000, that the caller's moji has its own code back
   when the call returns, that the hidden call still returns to its caller with the callee's registers, that the control
   file alone (no roles) installs the hooks without any record, and what the scenario hook is told about each caller of
   add_msg. Exit code = failures. */
#include <windows.h>
#include <cstdio>
#include <cstdarg>
#include <algorithm>
#include <string>
#include <vector>
#include "siglusdraw-control-write.h"
static std::vector<std::string> Logs;
namespace Msg { void Log(const char *f, ...) { char b[700]; va_list a; va_start(a, f); vsnprintf(b, sizeof b, f, a); va_end(a); Logs.push_back(b); } }
static bool host_connected=true;
#include "../SiglusDraw.h"

static int Failures = 0, Checks = 0;
static void Check(bool ok, const std::string &what) { Checks++; printf("%s %s\n", ok ? "PASS" : "FAIL", what.c_str()); if (!ok) Failures++; }

struct FakeMoji { int type, code, size, color, shadow, fuchi, x, y; unsigned char rest[0x3b4 - 32]; };
static FakeMoji M;
alignas(16) static unsigned char MsgA[0x400], MsgName[0x400], Item[0x400];
static void *Vec(unsigned char *msg) { return msg + 0x1ac; }
/* what the stand-in push_back was given, in order */
static std::vector<unsigned short> Pushed;
static volatile DWORD LastRet, LastAddRet;
static void __cdecl Keep(const FakeMoji *m) { Pushed.push_back((unsigned short)m->code); }
/* std::vector<moji>::push_back(const moji&): thiscall, ret 4; leaves its own values in eax / ecx / edx and sets carry */
static __declspec(naked) void FakePush() {
  __asm {
    mov eax, [esp]
    mov LastRet, eax
    mov eax, [ebp + 4]
    mov LastAddRet, eax
    push dword ptr [esp + 4]
    call Keep
    add esp, 4
    mov eax, 0x11111111
    mov ecx, 0x22222222
    mov edx, 0x33333333
    stc
    ret 4
  }
}
/* msg::clear stand-in (never called here; Install hooks it with the push) */
static __declspec(naked) void FakeClear() { __asm {
  mov eax, 309
  ret } }
static DWORD AfterEax, AfterEcx, AfterEdx, AfterEbx, AfterEsi, AfterEdi, AfterFlags, EspBefore, EspAfter;
/* add_msg: a frame, then the push; what the caller sees right after push_back returned is recorded */
static __declspec(naked) void AddMsg() { __asm {
  push ebp
  mov ebp, esp
  push ebx
  push esi
  push edi
  mov ebx, 0x44444444
  mov esi, 0x55555555
  mov edi, 0x66666666
  mov EspBefore, esp
  push dword ptr [ebp + 8]
  call FakePush
  mov AfterEax, eax
  mov AfterEcx, ecx
  mov AfterEdx, edx
  mov AfterEbx, ebx
  mov AfterEsi, esi
  mov AfterEdi, edi
  mov EspAfter, esp
  pushfd
  pop eax
  mov AfterFlags, eax
  pop edi
  pop esi
  pop ebx
  pop ebp
  ret 4 } }
/* (each stub starts with its own mov eax,N so the linker cannot fold identical ones into one address) */
static __declspec(naked) void __cdecl LineCall(void *, void *) { __asm {
  mov eax, 301
  mov ecx, [esp + 4]
  push dword ptr [esp + 8]
  call AddMsg
  ret } }
static __declspec(naked) void __cdecl NameMsgCall(void *, void *) { __asm {
  mov eax, 302
  mov ecx, [esp + 4]
  push dword ptr [esp + 8]
  call AddMsg
  ret } }
static __declspec(naked) void __cdecl BacklogCall(void *, void *) { __asm {
  mov eax, 303
  mov ecx, [esp + 4]
  push dword ptr [esp + 8]
  call AddMsg
  ret } }
static __declspec(naked) void __cdecl OtherCall(void *, void *) { __asm {
  mov eax, 304
  mov ecx, [esp + 4]
  push dword ptr [esp + 8]
  call AddMsg
  ret } }
static __declspec(naked) void __cdecl RubyPush(void *, void *) { __asm {
  mov eax, 305
  push ebp
  mov ebp, esp
  mov ecx, [ebp + 8]
  push dword ptr [ebp + 12]
  call FakePush
  pop ebp
  ret } }
static __declspec(naked) void __cdecl NamePush(void *, void *) { __asm {
  mov eax, 306
  push ebp
  mov ebp, esp
  mov ecx, [ebp + 8]
  push dword ptr [ebp + 12]
  call FakePush
  pop ebp
  ret } }
static __declspec(naked) void __cdecl SelPush(void *, void *) { __asm {
  mov eax, 307
  push ebp
  mov ebp, esp
  mov ecx, [ebp + 8]
  push dword ptr [ebp + 12]
  call FakePush
  pop ebp
  ret } }
/* a global.selbtn item's push, and the choice item's frame the hook must be on before a choice is hidden */
static __declspec(naked) void __cdecl SelBtnPush(void *, void *) { __asm {
  mov eax, 310
  push ebp
  mov ebp, esp
  mov ecx, [ebp + 8]
  push dword ptr [ebp + 12]
  call FakePush
  pop ebp
  ret } }
static __declspec(naked) void FakeSelFrame() { __asm {
  mov eax, 311
  ret 0x18 } }
static __declspec(naked) void __cdecl UnknownPush(void *, void *) { __asm {
  mov eax, 308
  push ebp
  mov ebp, esp
  mov ecx, [ebp + 8]
  push dword ptr [ebp + 12]
  call FakePush
  pop ebp
  ret } }

static FakeMoji *Moji(wchar_t c, int x, int y, int type = 0) { memset(&M, 0, sizeof M); M.type = type; M.code = c; M.x = x; M.y = y; M.size = 32; M.color = -1; return &M; }
/* pushes one glyph through `call`; returns the code push_back was given, and whether the caller's moji kept its own */
struct Got { unsigned short pushed; bool kept; };
static Got One(void (__cdecl *call)(void *, void *), unsigned char *msg, wchar_t c, int type = 0) {
  Pushed.clear(); FakeMoji *m = Moji(c, 0, 0, type); call(Vec(msg), m);
  Got g; g.pushed = Pushed.size() == 1 ? Pushed[0] : 0xffff; g.kept = m->code == c; return g;
}
static bool Blank(Got g) { return g.pushed == 0x3000 && g.kept; }
static bool Own(Got g, wchar_t c) { return g.pushed == c && g.kept; }
static std::wstring ControlFile() { wchar_t tmp[MAX_PATH], file[MAX_PATH + 64]; GetTempPathW(MAX_PATH, tmp); std::wstring dir = std::wstring(tmp) + L"MeguLit"; CreateDirectoryW(dir.c_str(), nullptr); dir += L"\\draw"; CreateDirectoryW(dir.c_str(), nullptr); swprintf_s(file, L"%s\\%lu.txt", dir.c_str(), GetCurrentProcessId()); return file; }
static void Control(const wchar_t *s) { WriteControlFixture(ControlFile(), s, (DWORD)(wcslen(s) * 2)); SiglusDraw::RefreshControl(); }
static bool Has(const char *needle) { for (auto &l : Logs) if (l.find(needle) != std::string::npos) return true; return false; }
static int Runs() { int n = 0; for (auto &l : Logs) n += l.find("engine=siglus run=") != std::string::npos; return n; }
static int Count(const char *needle) { int n = 0; for (auto &l : Logs) n += l.find(needle) != std::string::npos; return n; }
static LONG Mask(const char *line) { return SiglusDraw::HideFromControl((const unsigned char *)line, strlen(line)); }

int main() {
  setvbuf(stdout, nullptr, _IONBF, 0);
  using namespace SiglusDrawSig;
  auto &S = SiglusDraw::Sig;
  auto site = [&](DWORD ret, int role) { S.site[S.nSites] = ret - 5; S.siteRole[S.nSites++] = role; };
  auto add = [&](DWORD ret, int role) { S.add[S.nAdds] = ret - 5; S.addRole[S.nAdds++] = role; };
  DWORD retLine, retNameMsg, retBacklog, retOther;
  LineCall(Vec(MsgA), Moji(L'x', 0, 0)); site(LastRet, P_PRINT); add(retLine = LastAddRet, A_LINE);
  NameMsgCall(Vec(MsgA), Moji(L'x', 0, 0)); add(retNameMsg = LastAddRet, A_NAMEMSG);
  BacklogCall(Vec(MsgA), Moji(L'x', 0, 0)); add(retBacklog = LastAddRet, A_BACKLOG);
  OtherCall(Vec(MsgA), Moji(L'x', 0, 0)); retOther = LastAddRet;
  RubyPush(Vec(MsgA), Moji(L'x', 0, 0)); site(LastRet, P_RUBY);
  NamePush(Vec(MsgName), Moji(L'x', 0, 0)); site(LastRet, P_NAME);
  SelPush(Vec(Item), Moji(L'x', 0, 0)); site(LastRet, P_MSGSEL);
  SelBtnPush(Vec(Item), Moji(L'x', 0, 0)); site(LastRet, P_SELBTN);
  S.selFrame = (std::uint32_t)(uintptr_t)&FakeSelFrame;
  S.ok = true; S.vec = 0x1ac; S.penAdd = 0xe8; S.penX = 0xe0; S.rubyStr = 0x14c; S.rubyX = 0x180; S.rubyY = 0x184;
  S.push = (std::uint32_t)(uintptr_t)&FakePush; S.clear = (std::uint32_t)(uintptr_t)&FakeClear;
  SiglusDraw::Stride = sizeof(FakeMoji); InitializeCriticalSection(&SiglusDraw::Lock);
  Check(MH_Initialize() == MH_OK, "MinHook");

  /* the control line */
  Check(Mask("#cfg roles=0 embed=0 zh=1 srcHide=3\r\n") == 3 && Mask("#cfg srcHide=15\n") == 15 && Mask("#cfg roles=1 srcHide=0\n") == 0, "srcHide=<mask> of the first #cfg line");
  Check(Mask("#cfg roles=1\n") == 0 && Mask("#cfg srcHide=16\n") == 0 && Mask("#cfg srcHide=x\n") == 0 && Mask("#cfg srcHide=\n") == 0 && Mask("#cfg srcHide=1 srcHide=1\n") == 0 && Mask("#cfg srcHide\n") == 0 && Mask("#cfg srcHide=3") == 0 && Mask("#table srcHide=3\n") == 0 && Mask("#cfg srcHide=003\n") == 0,
        "no key, out of range, not a number, twice, no line end, another line or a padded number = no hide");
  Check(SiglusDraw::StreamRole(retBacklog) == 0 && SiglusDraw::StreamRole(retNameMsg) == 0, "before the hooks are in the scenario hook is told nothing");

  /* no control file: nothing is hooked, the glyph is the game's */
  DeleteFileW(ControlFile().c_str()); SiglusDraw::RefreshControl();
  Check(!SiglusDraw::Installed && !SiglusDraw::HideMask && Own(One(LineCall, MsgA, L'雪'), L'雪'), "no control file: no hook, the line's glyph is pushed as it is");
  Control(L"\xfeff#cfg roles=0 embed=0 zh=1\r\n");
  Check(!SiglusDraw::Installed && Own(One(LineCall, MsgA, L'雪'), L'雪'), "a control file without srcHide or roles: no hook");

  /* srcHide alone installs the hooks, hides, and writes no record */
  Logs.clear(); Control(L"\xfeff#cfg roles=0 embed=0 zh=1 srcHide=1\r\n");
  Check(SiglusDraw::Installed && !SiglusDraw::Observing && SiglusDraw::HideMask == 1, "srcHide=1 without roles: hooks in, not observing");
  Got line = One(LineCall, MsgA, L'雪');
  Check(Blank(line), "line glyph pushed as U+3000, the caller's moji has its own code again");
  Check(AfterEax == 0x11111111 && AfterEcx == 0x22222222 && AfterEdx == 0x33333333 && AfterEbx == 0x44444444 && AfterEsi == 0x55555555 && AfterEdi == 0x66666666 && (AfterFlags & 1) == 1 && EspAfter == EspBefore,
        "the hidden push returns to its caller with push_back's own registers and carry, the stack where ret 4 leaves it");
  Check(Blank(One(RubyPush, MsgA, L'ゆ')), "ruby glyphs go with the line");
  Check(Own(One(NameMsgCall, MsgA, L'朋'), L'朋') && Own(One(NamePush, MsgName, L'朋'), L'朋') && Own(One(SelPush, Item, L'は'), L'は') && Own(One(BacklogCall, MsgA, L'旧'), L'旧'), "mask 1 leaves names, choices and the backlog alone");
  Check(Own(One(OtherCall, MsgA, L'他'), L'他') && Own(One(UnknownPush, MsgA, L'他'), L'他'), "an unknown caller of add_msg or of push is never hidden");
  Check(Own(One(LineCall, MsgA, L'　'), L'　') && Own(One(LineCall, MsgA, L' '), L' ') && Own(One(LineCall, MsgA, L'\n'), L'\n') && Own(One(LineCall, MsgA, L'絵', 1), L'絵'), "blanks, a line break and a moji that is not a character pass as they are");
  Check(Runs() == 0, "hiding without roles writes no run record");
  Check(SiglusDraw::StreamRole(retLine) == 0 && SiglusDraw::StreamRole(retNameMsg) == 2 && SiglusDraw::StreamRole(retBacklog) == 3 && SiglusDraw::StreamRole(retOther) == 0, "with the hooks in: dialogue 0, a name inside the message 2, a backlog page 3, unknown 0");

  /* each bit; a hidden name, choice or backlog row is reported without roles (MeguLit has to draw it), the dialogue alone is not */
  Logs.clear(); Control(L"\xfeff#cfg roles=0 srcHide=2\r\n");
  { Got hiddenName = One(NamePush, MsgName, L'朋'); EnterCriticalSection(&SiglusDraw::Lock); SiglusDraw::Flush(); LeaveCriticalSection(&SiglusDraw::Lock);
    std::string nameRun = std::string(" hid=1 text=") + SiglusDraw::Utf8(L"朋", 1);
    Check(Blank(hiddenName) && SiglusDraw::Observing && Has("role=name id=name:") && Has(nameRun.c_str()), "srcHide=2 without roles: the hidden name is reported with its original text"); }
  Control(L"\xfeff#cfg roles=0 srcHide=1\r\n"); Check(!SiglusDraw::Observing, "back to the dialogue alone: no records");
  /* #2075 review: the hooks stay in once installed; with the hide off (read mode) or only roles=1 records asked for, the
     scenario hook is told nothing and its streams are upstream's again */
  Control(L"\xfeff#cfg roles=1\r\n");
  Check(SiglusDraw::Installed && !SiglusDraw::HideMask && SiglusDraw::StreamRole(retNameMsg) == 0 && SiglusDraw::StreamRole(retBacklog) == 0, "roles=1 only: the text streams are upstream's");
  Control(L"\xfeff#cfg roles=0\r\n");
  Check(SiglusDraw::Installed && SiglusDraw::StreamRole(retNameMsg) == 0 && SiglusDraw::StreamRole(retBacklog) == 0, "hide off with the hooks still in: the text streams are upstream's");
  Control(L"\xfeff#cfg roles=0 srcHide=1\r\n");
  Check(SiglusDraw::StreamRole(retNameMsg) == 2 && SiglusDraw::StreamRole(retBacklog) == 3, "hide on again: the backlog is not new dialogue, a name in the message is the name stream");
  Control(L"\xfeff#cfg roles=0 srcHide=2\r\n");
  Check(Own(One(LineCall, MsgA, L'雪'), L'雪') && Blank(One(NameMsgCall, MsgA, L'朋')) && Blank(One(NamePush, MsgName, L'朋')) && Own(One(SelPush, Item, L'は'), L'は') && Own(One(BacklogCall, MsgA, L'旧'), L'旧'), "mask 2: the name window and a name inside the message");
  Control(L"\xfeff#cfg roles=0 srcHide=4\r\n");
  Check(Own(One(LineCall, MsgA, L'雪'), L'雪') && Own(One(NamePush, MsgName, L'朋'), L'朋') && Blank(One(SelPush, Item, L'は')) && Own(One(BacklogCall, MsgA, L'旧'), L'旧'), "mask 4: choice items");
  Check(Own(One(SelBtnPush, Item, L'は'), L'は'), "a global.selbtn item has no screen place yet: never left out");
  { void *keep = SiglusDraw::OrigSelFrame; SiglusDraw::OrigSelFrame = nullptr; Got g = One(SelPush, Item, L'は'); SiglusDraw::OrigSelFrame = keep;
    Check(Own(g, L'は'), "without the choice item's frame hook (the build lacks the signature) a choice is not left out"); }
  Control(L"\xfeff#cfg roles=0 srcHide=8\r\n");
  Check(Own(One(LineCall, MsgA, L'雪'), L'雪') && Own(One(NamePush, MsgName, L'朋'), L'朋') && Own(One(SelPush, Item, L'は'), L'は') && Blank(One(BacklogCall, MsgA, L'旧')), "mask 8: the backlog page");
  Control(L"\xfeff#cfg roles=0 srcHide=15\r\n");
  Check(Blank(One(LineCall, MsgA, L'雪')) && Blank(One(NameMsgCall, MsgA, L'朋')) && Blank(One(NamePush, MsgName, L'朋')) && Blank(One(SelPush, Item, L'は')) && Blank(One(BacklogCall, MsgA, L'旧')) && Blank(One(RubyPush, MsgA, L'ゆ')), "mask 15: every role");

  /* the scenario hook's write-back beside the hide (Siglus.cpp hookafter): blanks are not written while the line is hidden
     here; MeguLit's own text for the game to draw is written and its text area is not hidden for that add_msg call */
  Control(L"\xfeff#cfg roles=0 srcHide=3\r\n");
  const wchar_t blanks[] = L"\x3000\x3000 \x3000", shown[] = L"\x6211\x662f\x8c01";
  SiglusDraw::LineEntry();
  Check(SiglusDraw::KeepLine((uintptr_t)MsgA, blanks, 4) && Blank(One(LineCall, MsgA, L'雪')), "a blank write-back is not written: the engine keeps its string, the glyph is left out here");
  SiglusDraw::LineEntry();
  Check(!SiglusDraw::KeepLine((uintptr_t)MsgA, shown, 3) && Own(One(LineCall, MsgA, L'我'), L'我') && Own(One(RubyPush, MsgA, L'ゆ'), L'ゆ') && Blank(One(NamePush, MsgName, L'朋')), "a write-back with text to see is written and drawn (its ruby too); the name stays hidden");
  SiglusDraw::LineEntry();
  Check(Blank(One(LineCall, MsgA, L'雪')), "the next add_msg call without a reply is hidden again");
  Control(L"\xfeff#cfg roles=0 srcHide=2\r\n");
  Check(!SiglusDraw::KeepLine((uintptr_t)MsgA, blanks, 4), "without the line bit every write-back is written as before");
  Control(L"\xfeff#cfg roles=0 srcHide=15\r\n");

  /* with roles the run keeps the original text and says it was left out */
  Control(L"\xfeff#cfg roles=1 embed=0 zh=1 srcHide=3\r\n");
  EnterCriticalSection(&SiglusDraw::Lock); SiglusDraw::Flush(); LeaveCriticalSection(&SiglusDraw::Lock); Logs.clear(); /* the runs of the checks above */
  const wchar_t *s = L"そう、雪だ。"; bool all = true;
  for (int i = 0; s[i]; i++) { Pushed.clear(); FakeMoji *m = Moji(s[i], 8 + i * 35, 0); LineCall(Vec(MsgA), m); all = all && Pushed.size() == 1 && Pushed[0] == 0x3000 && m->code == s[i]; }
  Got choice = One(SelPush, Item, L'は');
  EnterCriticalSection(&SiglusDraw::Lock); SiglusDraw::Flush(); LeaveCriticalSection(&SiglusDraw::Lock);
  std::string want = std::string(" hid=1 gw=35x5 text=") + SiglusDraw::Utf8(s, (int)wcslen(s));
  Check(all && Has("role=line id=print:") && Has(want.c_str()), "observed run: the original text, hid=1 and the glyph pitch");
  bool choiceShown = false; for (auto &l : Logs) if (l.find("role=choice") != std::string::npos) choiceShown = l.find(" hid=1") == std::string::npos;
  Check(Own(choice, L'は') && choiceShown, "a role outside the mask is pushed as it is and its run has no hid");

  /* body=1 (draw.engineBody): the hidden dialogue alone is reported, every character of it, each run with its add_msg call */
  SiglusDraw::FrameHooked = SiglusDraw::LineHooked = SiglusDraw::Placed = 1;
  Control(L"\xfeff#cfg roles=0 embed=0 zh=1 srcHide=1 body=1\r\n");
  EnterCriticalSection(&SiglusDraw::Lock); SiglusDraw::Flush(); LeaveCriticalSection(&SiglusDraw::Lock); Logs.clear();
  auto frame = [&](unsigned char *msg) { static float param[16]; static DWORD args[40]; args[1] = (DWORD)(uintptr_t)param; SiglusDraw::OnFrame((uintptr_t)msg, (const unsigned char *)args); };
  S.frameX = 0; S.frameY = 4; S.frameArgX = 0x20; S.frameArgY = 0x24;
  SiglusDraw::LineEntry(); long first = SiglusDraw::Message;
  for (int i = 0; i < 45; i++) LineCall(Vec(MsgA), Moji((wchar_t)(0x3042 + i % 20), i * 20, 0));
  int before = Runs(); frame(MsgA);
  char m1[40]; sprintf_s(m1, " msg=%ld ", first); size_t glyphs = 0; bool sameMsg = true;
  for (auto &l : Logs) if (l.find("role=line") != std::string::npos) { size_t n = l.find(" n="); glyphs += (size_t)atoi(l.c_str() + n + 3); sameMsg = sameMsg && l.find(m1) != std::string::npos; }
  Check(before == 1 && Runs() == 2 && glyphs == 45 && sameMsg, "body=1: a long hidden row arrives whole in two records of one message, the last one on the message's first frame");
  Logs.clear(); SiglusDraw::LineEntry(); LineCall(Vec(MsgA), Moji(L'次', 900, 0)); frame(MsgA);
  sprintf_s(m1, " msg=%ld ", first + 1); Check(Runs() == 1 && Has(m1), "the text that goes on in the same row after a click is the next message");
  /* the engine sets a ruby once its base is typed out: by then the row went out with a frame, and the reading follows it (銀色、遥か, 雪月 ゆづき) */
  S.penAdd = 0xe8; S.penX = 0xe0; S.rubyStr = 0x14c; S.rubyX = 0x180; S.rubyY = 0x184;
  auto ruby = [&](const wchar_t *reading, long from, long to) {
    *(long *)(MsgA + 0xe8) = 0; *(long *)(MsgA + 0xe0) = to; *(long *)(MsgA + 0x180) = from; *(long *)(MsgA + 0x184) = 0;
    wcscpy_s((wchar_t *)(MsgA + 0x14c), 8, reading); *(size_t *)(MsgA + 0x14c + 16) = wcslen(reading); *(size_t *)(MsgA + 0x14c + 20) = 7;
    RubyPush(Vec(MsgA), Moji(reading[0], from, -16));
  };
  auto late = [&] { int n = 0; for (auto &l : Logs) n += l.find("engine=siglus late ") != std::string::npos; return n; };
  Logs.clear(); SiglusDraw::LineEntry(); LineCall(Vec(MsgA), Moji(L'は', 0, 0)); LineCall(Vec(MsgA), Moji(L'雪', 20, 0)); LineCall(Vec(MsgA), Moji(L'月', 40, 0)); frame(MsgA);
  char lr[64]; sprintf_s(lr, "late run=%u ruby=1:2:", SiglusDraw::RunNo); ruby(L"ゆづき", 20, 60);
  Check(Runs() == 1 && late() == 1 && Has((std::string(lr) + SiglusDraw::Utf8(L"ゆづき", 3)).c_str()), "body=1: a ruby set after the row's first frame is told for that row");
  SiglusDraw::LineEntry(); ruby(L"だめ", 20, 60); Check(late() == 1, "a ruby of another message is not put on the row told last");
  Logs.clear(); SiglusDraw::LineEntry(); LineCall(Vec(MsgA), Moji(L'雪', 0, 0)); ruby(L"ゆき", 0, 20); frame(MsgA);
  Check(late() == 0 && Has(" ruby=0:1:"), "a ruby set before the first frame stays in the row's own record");
  /* the window put away with its text in it (a black screen between two scenes): the game goes on and paints the area no more */
  auto turns = [&](int ms, bool front) { DWORD t = SiglusDraw::PageGone.turned; for (int i = 0; i < ms; i += 20) SiglusDraw::PageTurn(t += 20, front); };
  auto told = [&](const char *what) { int n = 0; for (auto &l : Logs) n += l == std::string("ToMe_DRAWRUN engine=siglus window=") + what; return n; };
  SiglusDraw::PageTurn(GetTickCount(), true); frame(MsgA); Logs.clear();
  for (int i = 0; i < 50; i++) { turns(20, true); frame(MsgA); } Check(!told("0"), "a page painted every frame is on the screen");
  turns(1000, false); Check(!told("0"), "another program in front: the page stands");
  turns(160, true); Check(!told("0"), "a few frames without the page are not yet away"); turns(600, true); Check(told("0") == 1, "the page is not painted while the game goes on: window=0, told once");
  frame(MsgName); Check(!told("1"), "another text area does not bring it back"); frame(MsgA); Check(told("1") == 1, "painted again: window=1");
  turns(600, true); Logs.clear(); Control(L"\xfeff#cfg roles=0 embed=0 zh=1\r\n"); Check(told("1") == 1, "the permission goes while the window is away: it is given back first");
  Control(L"\xfeff#cfg roles=0 embed=0 zh=1 srcHide=1 body=1\r\n"); Logs.clear(); turns(600, true); Check(!told("0"), "no page yet: nothing is told");
  Control(L"\xfeff#cfg roles=0 srcHide=1\r\n"); Check(!SiglusDraw::Observing && !SiglusDraw::Body, "body=1 gone: the dialogue alone is hidden without records, as before");

  /* the hide stops with the control file */
  Control(L"\xfeff#cfg roles=0 embed=0 zh=1\r\n");
  Check(SiglusDraw::Installed && !SiglusDraw::HideMask && Own(One(LineCall, MsgA, L'雪'), L'雪'), "srcHide gone from the control file: the glyph is the game's again (the hooks stay, pass-through)");
  Control(L"\xfeff#cfg roles=0 srcHide=1\r\n"); bool on = Blank(One(LineCall, MsgA, L'雪'));
  DeleteFileW(ControlFile().c_str()); SiglusDraw::RefreshControl();
  Check(on && !SiglusDraw::HideMask && Own(One(LineCall, MsgA, L'雪'), L'雪'), "control file removed (MeguLit closed): no hide");

  /* body=1 (draw.engineBody, a game nobody calibrated): the dialogue is left out only where its place can be told */
  const wchar_t *body = L"\xfeff#cfg roles=0 embed=0 zh=1 srcHide=7 body=1\r\n";
  SiglusDraw::FrameHooked = SiglusDraw::LineHooked = SiglusDraw::Placed = SiglusDraw::HiddenMessages = SiglusDraw::LastHidden = 0; EngineBody::Renew();
  SiglusDraw::OrigNameFrame = (void *)&FakeSelFrame; Logs.clear(); Control(body); SiglusDraw::LineEntry();
  Check(Own(One(LineCall, MsgA, L'雪'), L'雪') && Blank(One(NamePush, MsgName, L'朋')) && !Has("engine=siglus ready"), "a build without msg::frame: the game keeps drawing its dialogue, and is not said to be ready");
  SiglusDraw::FrameHooked = 1; Control(body);
  Check(Own(One(LineCall, MsgA, L'雪'), L'雪') && !Has("engine=siglus ready"), "nor one whose messages the scenario hook does not number (the old add_msg)");
  SiglusDraw::LineHooked = 1; SiglusDraw::Message = 0; Control(body); SiglusDraw::RefreshControl();
  Check(Count("ToMe_DRAWRUN engine=siglus ready") == 1, "both there: ready, said once");
  Check(Own(One(LineCall, MsgA, L'雪'), L'雪'), "a line outside any numbered message stays the game's");
  SiglusDraw::LineEntry(); bool two = Blank(One(LineCall, MsgA, L'雪')) && Blank(One(LineCall, MsgA, L'だ')); SiglusDraw::LineEntry(); two = two && Blank(One(LineCall, MsgA, L'空'));
  SiglusDraw::LineEntry(); Check(two && Own(One(LineCall, MsgA, L'海'), L'海'), "two messages wait for the place of their window; no place by the third: the game draws again");
  SiglusDraw::Placed = 1; SiglusDraw::LineEntry(); Check(Blank(One(LineCall, MsgA, L'海')), "once a place was told the dialogue is hidden");
  host_connected = false; SiglusDraw::RefreshControl();
  Check(Own(One(LineCall, MsgA, L'雪'), L'雪') && Own(One(NamePush, MsgName, L'朋'), L'朋'), "MeguLit gone and its control file still there: the game draws everything");
  Control(L"\xfeff#cfg roles=0 srcHide=1\r\n"); Check(Blank(One(LineCall, MsgA, L'雪')), "a calibrated game's hide does not depend on it");
  host_connected = true; DeleteFileW(ControlFile().c_str()); SiglusDraw::RefreshControl();

  /* the page on the screen when the hide goes off (Alt+H, the reader closed, MeguLit gone): the game's own characters stand in its
     vectors again on the next frame, without a new line */
  {
    static FakeMoji store[3][16]; S.nameVec = 0x1ac; Control(body);
    struct V { FakeMoji *b, *e, *cap; };
    auto vec = [&](unsigned char *msg, int at) -> V & { return *(V *)(msg + at); };
    auto open = [&](V &v, FakeMoji *b) { v = {b, b, b + 16}; };
    auto text = [&](void (__cdecl *call)(void *, void *), void *v, const wchar_t *t, int y) { for (int i = 0; t[i]; i++) { Pushed.clear(); FakeMoji *m = Moji(t[i], i * 32, y); call(v, m); FakeMoji *&e = ((V *)v)->e; *e = *m; e->code = Pushed[0]; e++; } };
    auto shown = [&](V &v) { std::wstring w; for (FakeMoji *m = v.b; m < v.e; m++) w += (wchar_t)m->code; return w; };
    alignas(16) static unsigned char Temp[16], ItemA[0x400], ItemB[0x400]; static DWORD args[40]; static float param[16]; args[1] = (DWORD)(uintptr_t)param;
    auto frames = [&] { frame(MsgA); SiglusDraw::OnNameFrame((uintptr_t)MsgName, (const unsigned char *)args); SiglusDraw::OnSelFrame((uintptr_t)ItemA, (const unsigned char *)args); SiglusDraw::OnSelFrame((uintptr_t)ItemB, (const unsigned char *)args); };
    auto page = [&] {
      SiglusDraw::OnClear((uintptr_t)MsgA); open(vec(MsgA, 0x1ac), store[0]); open(vec(MsgName, 0x1ac), store[1]); SiglusDraw::LineEntry();
      text(LineCall, Vec(MsgA), L"雪　だ。", 0); text(NamePush, Vec(MsgName), L"朋也", 0);
    };
    page(); frames();
    Check(shown(vec(MsgA, 0x1ac)) == L"　　　　" && shown(vec(MsgName, 0x1ac)) == L"　　", "with the hide on every frame leaves them blank");
    static FakeMoji copy[2][16]; V &t = *(V *)Temp;
    for (int k = 0; k < 2; k++) { open(t, store[2]); text(SelPush, Temp, k ? L"いいえ" : L"はい", 0); std::copy(t.b, t.e, copy[k]); V &v = vec(k ? ItemB : ItemA, 0x80); v = {copy[k], copy[k] + (t.e - t.b), copy[k] + 16}; }
    Logs.clear(); host_connected = false; SiglusDraw::RefreshControl(); frames();
    Check(shown(vec(MsgA, 0x1ac)) == L"雪　だ。" && shown(vec(MsgName, 0x1ac)) == L"朋也", "MeguLit gone: the line and the name on the screen are whole again on the next frame");
    Check(shown(vec(ItemA, 0x80)) == L"はい" && shown(vec(ItemB, 0x80)) == L"いいえ", "and so is each option");
    Check(Count("engine=siglus restored id=") == 1, "said once, for the line"); Logs.clear(); frames(); Check(Logs.empty() && SiglusDraw::Left.empty(), "nothing is left to give back");
    host_connected = true; Control(body); page(); SiglusDraw::OnClear((uintptr_t)MsgA); vec(MsgA, 0x1ac).e = store[0]; text(LineCall, Vec(MsgA), L"空", 0); store[0][0].x = 7;
    Control(L"\xfeff#cfg roles=0\r\n"); frames(); Check(store[0][0].code == 0x3000, "a character that is not the one left out there is not touched");
    DeleteFileW(ControlFile().c_str()); SiglusDraw::RefreshControl();
  }

  // CLANNAD Steam: load a line a second time with no blank reply. Count what the game's glyph queue actually receives.
  wchar_t control[MAX_PATH];
  DWORD length = GetEnvironmentVariableW(L"MEGULIT_CLANNAD_CONTROL", control, MAX_PATH);
  if (length) {
    Check(length < MAX_PATH && CopyFileW(control, ControlFile().c_str(), FALSE), "load the shipped Steam version control file");
    SiglusDraw::RefreshControl();
    for (int pass = 0; pass < 2; ++pass) {
      SiglusDraw::LineEntry();
      Check(Own(One(NamePush, MsgName, L'春'), L'春') && Own(One(NamePush, MsgName, L'原'), L'原'),
            "the game still draws the speaker on its name plate");
      Check(Blank(One(LineCall, MsgA, L'ぜ')) && Blank(One(LineCall, MsgA, L'っ')),
            pass ? "no second copy of the last syllables after loading" : "only the reader draws the dialogue");
      Check(Own(One(BacklogCall, MsgA, L'ぜ'), L'ぜ') && Own(One(SelPush, Item, L'は'), L'は'),
            "the backlog and choices keep their original lettering");
    }
    DeleteFileW(ControlFile().c_str()); SiglusDraw::RefreshControl();
    Check(Own(One(LineCall, MsgA, L'ぜ'), L'ぜ'), "turning hide off returns the line to the game");
  }

  Check(MH_DisableHook((void *)(uintptr_t)S.push) == MH_OK, "push detour disables cleanly"); MH_Uninitialize();
  printf("siglus source hide: %d checks, %d failure(s)\n", Checks, Failures);
  return Failures;
}
