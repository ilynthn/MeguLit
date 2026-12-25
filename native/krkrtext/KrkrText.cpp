// SPDX-License-Identifier: GPL-3.0-or-later
// MeguLitKrkr32.dll (E300, user 2026-11-10: on KiriKiri full-screen pages such as ライムライト・レモネードジャム every
// paragraph should be read where the game drew it, as on ISLAND). LunaHook gives only strings; this DLL asks the engine
// itself. It takes the KiriKiri function exporter (exported by the program, or found in the plug-ins' data), and on
// the game's own thread evaluates script.inc through Scripts.eval inside the engine's try block. That script wraps the
// KAG message layers and reports each sentence's position (see script.inc) to a native TJS function defined here,
// which queues the line for a writer thread. The writer sends the lines to HookBridge over the pipe
// \\.\pipe\MeguLitKrkr-<pid>; with no reader the lines are dropped. Every step is guarded: if anything is missing the
// game runs untouched. KiriKiri SDK: native\krkrtext\sdk (tp_stub, W.Dee and contributors, GPL dual license).
#include "../shared/MeguLitSafeRead.h"
#include <windows.h>
#include <objidl.h>
#include <tlhelp32.h>
#include <string>
#include <deque>
#include <map>
#include <set>
#include <vector>
#include <algorithm>
#include "sdk/tp_stub.h"

bool InstallKrkrWheel();

namespace {
HMODULE Self;
CRITICAL_SECTION Gate;
HANDLE Wake;
std::deque<std::string> Out;
std::string Status;              // last install result, sent again after every (re)connection
volatile LONG Connected;
volatile LONG Leaving;           // the other build takes the engine and the pipe
DWORD GameThread;
HWND GameWindow;
HHOOK MessageHook;
UINT TickMessage;
iTJSDispatch2 *ReportFn;
bool Installed;                  // __megulitKrkrState exists: later ticks only refresh
bool NotMade;                    // the last tick found no message window of the game yet
volatile LONG Asked;             // a tick is on its way to the game's thread
DWORD LastTick;

std::string Utf8(const wchar_t *s) {
 int n = WideCharToMultiByte(CP_UTF8, 0, s, -1, NULL, 0, NULL, NULL);
 if (n <= 1) return std::string();
 std::string r(n - 1, '\0');
 WideCharToMultiByte(CP_UTF8, 0, s, -1, &r[0], n, NULL, NULL);
 return r;
}
void Push(const std::string &line) {
 if (!Connected) return;
 EnterCriticalSection(&Gate);
 if (Out.size() >= 512) Out.pop_front();
 Out.push_back(line);
 LeaveCriticalSection(&Gate);
 SetEvent(Wake);
}
void SetStatus(const std::string &value) {
 EnterCriticalSection(&Gate); bool changed = value != Status; Status = value; LeaveCriticalSection(&Gate);
 if (changed) Push("ToMe_KRKR status " + value);
}

// 2026-11-12 (user: "the game thinks it draws, but the output is ours"): __megulitKrkrHide() is 1 while HookBridge asks for
// the game's own text to be drawn invisible (event Local\MeguLitKrkrHide-<pid> set) AND the pipe to it is connected, so the
// game draws its text again the moment MeguLit goes away. The script then draws every message glyph at opacity 0: the
// engine lays out, wraps and waits as always, and MeguLit draws the readable text where the game put it.
HANDLE HideEvent;
DWORD HideTried;
class HideFunction : public tTJSDispatch {
public:
 tjs_error TJS_INTF_METHOD FuncCall(tjs_uint32 flag, const tjs_char *membername, tjs_uint32 *hint, tTJSVariant *result,
  tjs_int numparams, tTJSVariant **param, iTJSDispatch2 *objthis) {
  if (membername) return TJS_E_MEMBERNOTFOUND;
  tjs_int v = 0;
  if (!HideEvent) {
   DWORD now = GetTickCount();
   if (now - HideTried > 1000) {
    HideTried = now;
    wchar_t name[64];
    swprintf(name, 64, L"Local\\MeguLitKrkrHide-%lu", GetCurrentProcessId());
    HideEvent = OpenEventW(SYNCHRONIZE, FALSE, name);
   }
  }
  if (Connected && HideEvent && WaitForSingleObject(HideEvent, 0) == WAIT_OBJECT_0) v = 1;
  if (result) *result = v;
  return TJS_S_OK;
 }
};
iTJSDispatch2 *HideFn;
// engine-draw (docs/engine-draw-protocol.md): the control file MeguLit writes for this process, as a KiriKiri storage name
// (file://./c/...). script.inc reads it itself with Array.load; no file = the behaviour before engine-draw.
std::wstring CtlPath;
void MakeCtlPath() {
 wchar_t tmp[MAX_PATH]; DWORD n = GetTempPathW(MAX_PATH, tmp);
 if (!n || n >= MAX_PATH || n < 3 || tmp[1] != L':') return;
 wchar_t tail[64]; swprintf(tail, 64, L"MeguLit\\draw\\%lu.txt", GetCurrentProcessId());
 std::wstring win = std::wstring(tmp, n) + tail, out = L"file://./";
 wchar_t drive = win[0]; if (drive >= L'A' && drive <= L'Z') drive = (wchar_t)(drive + 32);
 out += drive;
 for (size_t i = 2; i < win.size(); i++) out += win[i] == L'\\' ? L'/' : win[i];
 CtlPath = out;
}

// The TJS function the script reports through: one string argument, one protocol line.
class ReportFunction : public tTJSDispatch {
public:
 tjs_error TJS_INTF_METHOD FuncCall(tjs_uint32 flag, const tjs_char *membername, tjs_uint32 *hint, tTJSVariant *result,
  tjs_int numparams, tTJSVariant **param, iTJSDispatch2 *objthis) {
  if (membername) return TJS_E_MEMBERNOTFOUND;
  if (result) result->Clear();
  if (numparams >= 1 && param[0]->Type() == tvtString) {
   ttstr value(*param[0]);
   const tjs_char *text = value.c_str();
   // ToMe_CHARS: text architecture ③, one record per sentence with every character's box (up to 28000 characters)
   size_t len = text ? wcslen(text) : 0;
   // ToMe_ENGINE_LOG: the backlog channel (docs/hide-layers.md), one short line; HookBridge hands it to its EngineInfo parser
   // ToMe_SCRIPT: #window, the script stands or goes on again (script.inc st.stopSay)
   // ToMe_DIALOG: the message layer left the screen or came back (st.vis)
   if (text && ((wcsncmp(text, L"ToMe_KRKR ", 10) == 0 && len < 8192) || (wcsncmp(text, L"ToMe_CHARS ", 11) == 0 && len < 28000) || (wcsncmp(text, L"ToMe_ENGINE_LOG ", 16) == 0 && len < 64) || (wcsncmp(text, L"ToMe_SCRIPT ", 12) == 0 && len < 64) || (wcsncmp(text, L"ToMe_DIALOG ", 12) == 0 && len < 64))) {
    std::string line = Utf8(text);
    for (char &c : line) if (c == '\n') c = '\x1f'; else if (c == '\r') c = ' '; // one protocol line; HookBridge restores the breaks
    Push(line);
   }
  }
  return TJS_S_OK;
 }
};

// ---- the exporter ---------------------------------------------------------------------------------------------------
bool Executable(uintptr_t p) {
 MEMORY_BASIC_INFORMATION m;
 return p && VirtualQuery((void *)p, &m, sizeof m) && m.State == MEM_COMMIT &&
  (m.Protect & (PAGE_EXECUTE | PAGE_EXECUTE_READ | PAGE_EXECUTE_READWRITE | PAGE_EXECUTE_WRITECOPY)) && !(m.Protect & PAGE_GUARD);
}
/* P0 2026-11-20: never __try-read a guessed pointer blind (stack guard pages), see ../shared/MeguLitSafeRead.h */
bool ReadPtr(const void *at, uintptr_t *v) { return MeguLitSafe::ReadPtr(at, v); }
#ifdef _M_IX86
// Calls exporter->QueryFunctionsByNarrowString and measures who cleaned the stack: 16 bytes left for the caller is
// the cdecl interface (TJS2 2.4.14 and later, every KiriKiri Z); 0 is the stdcall one of KiriKiri 2 before 2.25.
// The SDK names the convention in one macro (TJS_INTF_METHOD), so the same source is built twice: MeguLitKrkr32.dll
// for cdecl and MeguLitKrkr32Std.dll (MEGULIT_KRKR_STDCALL) for stdcall. The first hands an old engine to the second.
#ifdef MEGULIT_KRKR_STDCALL
const unsigned OwnLeft = 0, OtherLeft = 16;
#else
const unsigned OwnLeft = 16, OtherLeft = 0;
#endif
__declspec(naked) unsigned __cdecl QueryMeasured(void *fn, void *self, const char **names, void **out, unsigned count, unsigned *ok) {
 __asm {
  push ebp
  mov ebp, esp
  push ebx
  push esi
  mov ebx, esp
  push dword ptr [ebp + 24]
  push dword ptr [ebp + 20]
  push dword ptr [ebp + 16]
  push dword ptr [ebp + 12]
  call dword ptr [ebp + 8]
  movzx eax, al
  mov esi, dword ptr [ebp + 28]
  mov dword ptr [esi], eax
  mov eax, ebx
  sub eax, esp
  mov esp, ebx
  pop esi
  pop ebx
  pop ebp
  ret
 }
}
#endif
// 1: answers the name with a code pointer through the interface this build uses; 0: no; -1: answers, but through the other one.
int Probe(void *exporter, const char *name) {
 __try {
  uintptr_t vt, method;
  if (!ReadPtr(exporter, &vt) || !ReadPtr((void *)(vt + sizeof(void *)), &method) || !Executable(method)) return 0;
  const char *names[1] = {name};
  void *fn = NULL;
#ifdef _M_IX86
  unsigned ok = 0, left = QueryMeasured((void *)method, exporter, names, &fn, 1, &ok);
  if (!ok || !Executable((uintptr_t)fn)) return 0;
  return left == OwnLeft ? 1 : left == OtherLeft ? -1 : 0;
#else
  typedef bool(__cdecl * QueryFn)(void *, const char **, void **, unsigned);
  return ((QueryFn)method)(exporter, names, &fn, 1) && Executable((uintptr_t)fn) ? 1 : 0;
#endif
 } __except (EXCEPTION_EXECUTE_HANDLER) { return 0; }
}
// Engines before 2.25 have no such block; their exceptions (Borland C++, raised as Windows exceptions) are caught by Guarded.
const char *const TryBlock = "void ::TVPDoTryBlock(tTVPTryBlockFunction,tTVPCatchBlockFunction,tTVPFinallyBlockFunction,void *)";
bool HasTryBlock;
const char *const Needed[] = {
 "iTJSDispatch2 * ::TVPGetScriptDispatch()",
 "tTJSVariantString * ::TJSAllocVariantString(const tjs_char *)",
 "void tTJSVariantString::Release()",
 // Every SDK function this DLL reaches (listed by selftest\host.cpp with MEGULIT_TRACE=1): checked before anything runs
 // in the game, so an engine without one is left alone instead of failing inside a call.
 "tTJSVariant::tTJSVariant()",
 "tTJSVariant::tTJSVariant(iTJSDispatch2 *,iTJSDispatch2 *)",
 "tTJSVariant::tTJSVariant(const tjs_char *)",
 "tTJSVariant::~ tTJSVariant()",
 "void tTJSVariant::Clear()",
 "tTJSVariantType tTJSVariant::Type()",
 // Not "Type() const": that overload came later than the cdecl interface itself (2.28.2 has none), and nothing here calls it.
 "iTJSDispatch2 * tTJSVariant::AsObjectNoAddRef() const",
 "tTJSString::tTJSString(const tTJSVariant &)",
 "const tjs_char * tTJSString::c_str() const",
 "tTJSString::~ tTJSString()",
};
// Values in a module's writable data that point at an object whose first field is a table of code pointers.
int ScanModule(HMODULE m, uintptr_t *out, int cap) {
 int n = 0;
 __try {
  auto dos = (IMAGE_DOS_HEADER *)m; auto nt = (IMAGE_NT_HEADERS *)((char *)m + dos->e_lfanew);
  auto sec = IMAGE_FIRST_SECTION(nt);
  for (int i = 0; i < nt->FileHeader.NumberOfSections; i++, sec++) {
   if (!(sec->Characteristics & IMAGE_SCN_MEM_WRITE) || (sec->Characteristics & IMAGE_SCN_MEM_EXECUTE)) continue;
   uintptr_t *p = (uintptr_t *)((char *)m + sec->VirtualAddress), *end = p + sec->Misc.VirtualSize / sizeof(uintptr_t);
   for (; p < end && n < cap; p++) {
    uintptr_t v = *p, vt, f0, f1;
    if (v < 0x10000) continue;
    bool dup = false; for (int k = 0; k < n && !dup; k++) dup = out[k] == v;
    if (dup) continue;
    if (!ReadPtr((void *)v, &vt) || !ReadPtr((void *)vt, &f0) || !ReadPtr((void *)(vt + sizeof(void *)), &f1)) continue;
    if (Executable(vt) || !Executable(f0) || !Executable(f1)) continue;
    out[n++] = v;
   }
  }
 } __except (EXCEPTION_EXECUTE_HANDLER) {}
 return n;
}
void *CallGuarded(void *(__stdcall *get)()) { __try { return get(); } __except (EXCEPTION_EXECUTE_HANDLER) { return NULL; } }
#ifdef MEGULIT_KRKR_STDCALL
const char *const OtherInterface = "cdecl engine interface is not this build's";
#else
const char *const OtherInterface = "stdcall engine interface (KiriKiri 2 before 2.25) is not supported";
#endif
// The program's own TVPGetFunctionExporter export, else the value most plug-ins keep (the way MeguLitScn finds it).
void *FindExporter(std::string &why) {
 typedef void *(__stdcall * GetFn)();
 GetFn get = (GetFn)GetProcAddress(GetModuleHandleW(NULL), "TVPGetFunctionExporter");
 std::vector<void *> candidates;
 if (get) { void *e = CallGuarded(get); if (e) candidates.push_back(e); }
 if (candidates.empty()) {
  HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPMODULE | TH32CS_SNAPMODULE32, GetCurrentProcessId());
  if (snap != INVALID_HANDLE_VALUE) {
   std::map<uintptr_t, int> votes; int plugins = 0;
   MODULEENTRY32W me; me.dwSize = sizeof me;
   HMODULE main = GetModuleHandleW(NULL);
   static uintptr_t found[4096];
   for (BOOL ok = Module32FirstW(snap, &me); ok; ok = Module32NextW(snap, &me)) {
    if (me.hModule == main || me.hModule == Self || !GetProcAddress(me.hModule, "V2Link")) continue;
    plugins++;
    int n = ScanModule(me.hModule, found, 4096);
    std::set<uintptr_t> seen(found, found + n);
    for (auto v : seen) votes[v]++;
   }
   CloseHandle(snap);
   std::vector<std::pair<int, uintptr_t>> ranked;
   for (auto &kv : votes) if (kv.second >= 2 && kv.second * 2 >= plugins) ranked.push_back({kv.second, kv.first});
   std::sort(ranked.rbegin(), ranked.rend());
   for (size_t i = 0; i < ranked.size() && i < 4; i++) candidates.push_back((void *)ranked[i].second);
  }
 }
 std::string missing;
 for (void *e : candidates) {
  bool all = true;
  for (const char *name : Needed) {
   int r = Probe(e, name);
   if (r < 0) { why = OtherInterface; return NULL; }
   if (r == 0) { if (all) missing.clear(); else missing += "; "; all = false; missing += name; } // every one, so one log names them all
  }
  if (all) {
   HasTryBlock = Probe(e, TryBlock) == 1;
#ifndef MEGULIT_KRKR_STDCALL
   if (!HasTryBlock) { all = false; missing = TryBlock; }
#endif
  }
  if (all) return e;
 }
 why = !missing.empty() ? "the exporter lacks a needed function: " + missing.substr(0, 1000) : "no KiriKiri function exporter";
 return NULL;
}

// ---- running the script on the game thread ----------------------------------------------------------------------------
// engine-draw 2026-11-21: script.inc is a list of raw-literal pieces joined here, so the whole script may pass the
// 32,767-unit limit of one concatenated literal (each piece stays under 8,190).
const wchar_t *const ScriptParts[] = {
#include "script.inc"
};
#ifdef MEGULIT_KRKR_STDCALL
// The TJS of an engine before 2.25 has no argument collapse or expansion: this build evaluates script.inc with the pieces
// that use them written the old way (script-old.inc says why and how).
const wchar_t *const OldEngineForms[][2] = {
#include "script-old.inc"
};
#endif
std::wstring ScriptText;
const wchar_t *Script() {
 if (!ScriptText.empty()) return ScriptText.c_str();
 for (const wchar_t *p : ScriptParts) ScriptText += p;
#ifdef MEGULIT_KRKR_STDCALL
 for (const auto &form : OldEngineForms) {
  size_t at = ScriptText.find(form[0]);
  // script.inc changed without script-old.inc: say so instead of handing the engine a script it cannot compile
  if (at == std::wstring::npos) { ScriptText = L"'off: script-old.inc does not match script.inc'"; break; }
  ScriptText.replace(at, wcslen(form[0]), form[1]);
 }
#endif
 return ScriptText.c_str();
}
struct EvalCall { const wchar_t *source; std::wstring *result; std::wstring *error; };
void TJS_USERENTRY EvalTry(void *data) {
 EvalCall *c = (EvalCall *)data;
 iTJSDispatch2 *global = TVPGetScriptDispatch();
 if (!global) { *c->error = L"no global"; return; }
 if (ReportFn) {
  tTJSVariant fn(ReportFn, ReportFn);
  global->PropSet(TJS_MEMBERENSURE, L"__megulitKrkrReport", NULL, &fn, global);
 }
 if (HideFn) {
  tTJSVariant hide(HideFn, HideFn);
  global->PropSet(TJS_MEMBERENSURE, L"__megulitKrkrHide", NULL, &hide, global);
 }
 if (!CtlPath.empty()) {
  tTJSVariant ctl(CtlPath.c_str());
  global->PropSet(TJS_MEMBERENSURE, L"__megulitKrkrCtlPath", NULL, &ctl, global);
 }
 tTJSVariant scripts;
 if (TJS_FAILED(global->PropGet(0, L"Scripts", NULL, &scripts, global)) || scripts.Type() != tvtObject) { global->Release(); *c->error = L"no Scripts"; return; }
 iTJSDispatch2 *s = scripts.AsObjectNoAddRef();
 tTJSVariant source(c->source), result, *args[1] = {&source};
 tjs_error e = s->FuncCall(0, L"eval", NULL, &result, 1, args, s);
 global->Release();
 if (TJS_FAILED(e)) { *c->error = L"eval failed"; return; }
 if (result.Type() == tvtString) *c->result = ttstr(result).c_str();
 else *c->result = L"(not a string)";
}
bool TJS_USERENTRY EvalCatch(void *data, const tTVPExceptionDesc &desc) {
 EvalCall *c = (EvalCall *)data;
 *c->error = L"exception " + std::wstring(desc.message.c_str());
 return false; // handled: never rethrown through the engine
}
// Without the engine's try block the status names the exception: 0x0EEFFACE is one the engine threw itself (Borland C++: a
// TJS error, its text is in the game's console log), anything else happened in native code.
DWORD EvalFault;
int NoteFault(DWORD code) { EvalFault = code; return EXCEPTION_EXECUTE_HANDLER; }
bool Guarded(EvalCall *call) { __try { EvalTry(call); return true; } __except (NoteFault(GetExceptionCode())) { return false; } }
void Evaluate(EvalCall *call) {
 if (HasTryBlock) TVPDoTryBlock(EvalTry, EvalCatch, NULL, call);
 else if (!Guarded(call)) { wchar_t text[32]; swprintf(text, 32, L"exception 0x%08lX", EvalFault); *call->error = text; }
}
void Tick() {
 std::wstring result, error;
 EvalCall call{Installed ? L"(typeof global.__megulitKrkrState=='Object'&&global.__megulitKrkrState!==void)?global.__megulitKrkrState.refresh():'lost'" : Script(), &result, &error};
 Evaluate(&call);
 std::string status = Utf8((error.empty() ? result : error).c_str());
 if (error.empty() && result.compare(0, 3, L"ok ") == 0) Installed = true;
 NotMade = error.empty() && result.compare(0, 5, L"wait ") == 0;
 if (result == L"lost") Installed = false;
 SetStatus(status);
#ifdef MEGULIT_KRKR_DEBUG
 // Test builds only (never shipped): krkrdebug.tjs next to the DLL is evaluated once, its result sent as a status line.
 wchar_t path[MAX_PATH]; DWORD n = GetModuleFileNameW(Self, path, MAX_PATH);
 std::wstring file(path, n); file = file.substr(0, file.find_last_of(L"\\/") + 1) + L"krkrdebug.tjs";
 HANDLE h = CreateFileW(file.c_str(), GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, 0, NULL);
 if (h != INVALID_HANDLE_VALUE) {
  std::string data; char buf[4096]; DWORD got;
  while (ReadFile(h, buf, sizeof buf, &got, NULL) && got) data.append(buf, got);
  CloseHandle(h); DeleteFileW(file.c_str());
  int wn = MultiByteToWideChar(CP_UTF8, 0, data.c_str(), (int)data.size(), NULL, 0);
  std::wstring src(wn, L'\0'); MultiByteToWideChar(CP_UTF8, 0, data.c_str(), (int)data.size(), &src[0], wn);
  std::wstring r2, e2; EvalCall dbg{src.c_str(), &r2, &e2};
  Evaluate(&dbg);
  Push("ToMe_KRKR debug " + Utf8((e2.empty() ? r2 : e2).c_str()));
 }
#endif
}
bool TickSafe() { __try { Tick(); return true; } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
void TickGuarded() { if (!TickSafe()) { TickMessage = 0; SetStatus("crashed; stopped"); } }
LRESULT CALLBACK OnMessage(int code, WPARAM w, LPARAM l) {
 MSG *m = (MSG *)l;
 if (code >= 0 && w == PM_REMOVE && TickMessage && m->message == TickMessage) { m->message = WM_NULL; InterlockedExchange(&Asked, 0); TickGuarded(); }
 return CallNextHookEx(MessageHook, code, w, l);
}
BOOL CALLBACK OwnWindow(HWND h, LPARAM out) {
 DWORD pid = 0, tid = GetWindowThreadProcessId(h, &pid);
 RECT r;
 if (pid == GetCurrentProcessId() && IsWindowVisible(h) && GetWindowRect(h, &r) && r.right - r.left >= 320 && r.bottom - r.top >= 200) {
  ((HWND *)out)[0] = h; return FALSE;
 }
 return TRUE;
}

// ---- the pipe to HookBridge -------------------------------------------------------------------------------------------
DWORD WINAPI Writer(void *) {
 wchar_t name[64]; swprintf_s(name, L"\\\\.\\pipe\\MeguLitKrkr-%lu", GetCurrentProcessId());
 HANDLE pipe = INVALID_HANDLE_VALUE;
 // 2026-12-25 (KAG3, cloud run): the text is only hidden while the pipe is open. It was first tried a second after this DLL came in, and a
 // game started again wrote half of its first sentence before that. HookBridge has the pipe before it loads this DLL: tried at once.
 for (bool first = true;; first = false) {
  if (!first) WaitForSingleObject(Wake, 1000);
  if (Leaving) { if (pipe != INVALID_HANDLE_VALUE) CloseHandle(pipe); InterlockedExchange(&Connected, 0); return 0; }
  if (pipe == INVALID_HANDLE_VALUE) {
   pipe = CreateFileW(name, GENERIC_WRITE, 0, NULL, OPEN_EXISTING, 0, NULL);
   if (pipe == INVALID_HANDLE_VALUE) continue;
   EnterCriticalSection(&Gate); Out.clear(); if (!Status.empty()) Out.push_back("ToMe_KRKR status " + Status); LeaveCriticalSection(&Gate);
   InterlockedExchange(&Connected, 1);
  }
  std::deque<std::string> batch;
  EnterCriticalSection(&Gate); batch.swap(Out); LeaveCriticalSection(&Gate);
  // 2026-12-24 (KiriKiri2 live: MeguLit ended by force, the text window stayed empty). A sentence that waits for its click writes nothing, so
  // a pipe nobody reads any more was never noticed and the hide stayed on. An empty line a second asks; HookBridge passes over it.
  if (batch.empty()) batch.push_back("");
  for (auto &line : batch) {
   std::string data = line + "\n";
   DWORD done = 0;
   if (!WriteFile(pipe, data.data(), (DWORD)data.size(), &done, NULL) || done != data.size()) {
    CloseHandle(pipe); pipe = INVALID_HANDLE_VALUE; InterlockedExchange(&Connected, 0); break;
   }
  }
 }
}

// An engine of the other calling convention: the sibling build next to this DLL takes over, this one stays idle. Only when MeguLit
// asks for it (draw.krkrStdcall: native/HookBridge.cs holds the event Local\MeguLitKrkrStd-<pid> open); without it such an engine is
// left to the text streams, as it always was.
bool HandOverWanted() {
#if defined(_M_IX86) && !defined(MEGULIT_KRKR_STDCALL)
 wchar_t name[64]; swprintf(name, 64, L"Local\\MeguLitKrkrStd-%lu", GetCurrentProcessId());
 HANDLE e = OpenEventW(SYNCHRONIZE, FALSE, name);
 if (!e) return false;
 CloseHandle(e); return true;
#else
 return false;
#endif
}
bool HandOver() {
#if defined(_M_IX86) && !defined(MEGULIT_KRKR_STDCALL)
 wchar_t path[MAX_PATH]; DWORD n = GetModuleFileNameW(Self, path, MAX_PATH);
 if (!n || n >= MAX_PATH) return false;
 std::wstring file(path, n); file = file.substr(0, file.find_last_of(L"\\/") + 1) + L"MeguLitKrkr32Std.dll";
 return LoadLibraryW(file.c_str()) != NULL;
#else
 return false;
#endif
}
DWORD WINAPI Run(void *) {
 std::string why;
 void *exporter = FindExporter(why);
 if (!exporter && why == OtherInterface && HandOverWanted() && HandOver()) return 0;
 HANDLE writer = CreateThread(NULL, 0, Writer, NULL, 0, NULL);
 for (int tries = 0; tries < 30 && !exporter; tries++) {
  exporter = FindExporter(why);
  if (!exporter && why == OtherInterface) {
   if (HandOverWanted()) {
    // Found only now that the plug-ins are loaded: the pipe has one place, so this build leaves it to the other one.
    InterlockedExchange(&Leaving, 1); SetEvent(Wake); WaitForSingleObject(writer, 5000);
    if (writer) CloseHandle(writer);
    if (HandOver()) return 0;
    // the other build did not load: this one says why, through a writer of its own again
    InterlockedExchange(&Leaving, 0); writer = CreateThread(NULL, 0, Writer, NULL, 0, NULL);
   }
   break;
  }
  if (!exporter) Sleep(2000);
 }
 if (writer) CloseHandle(writer);
 if (!exporter) { SetStatus("off: " + why); return 0; }
 if (!TVPInitImportStub((iTVPFunctionExporter *)exporter)) { SetStatus("off: stub"); return 0; }
 bool wheelChecked = InstallKrkrWheel();
 ReportFn = new ReportFunction();
 HideFn = new HideFunction();
 MakeCtlPath();
 TickMessage = RegisterWindowMessageW(L"MeguLitKrkrTick-v1");
 // 2026-12-25 (KAG3, cloud run): a game without a title screen writes its first sentence about a second after its window opened, before the
 // first tick, which came a second after this DLL: that sentence stayed the game's own on every start. The first tick goes out at once, for
 // a thread that is held (native/fontprobe/StartHold.h) to find first, and while the game is still making its message window the next ones
 // follow closely.
 const DWORD from = GetTickCount(); DWORD posted = from; bool first = true;
 for (;;) {
  const bool starting = !Installed && GetTickCount() - from < 15000 && (!MessageHook || Asked || NotMade);
  if (!first) Sleep(Installed ? 3000 : starting ? 50 : 1000);
  first = false;
  if (starting && Installed || Asked && GetTickCount() - posted < 1000) continue;
  if (!wheelChecked) wheelChecked = InstallKrkrWheel();
  if (!TickMessage) return 0;
  HWND window[1] = {NULL};
  EnumWindows(OwnWindow, (LPARAM)window);
  if (!window[0]) continue;
  DWORD tid = GetWindowThreadProcessId(window[0], NULL);
  if (tid != GameThread || !MessageHook) {
   if (MessageHook) UnhookWindowsHookEx(MessageHook);
   MessageHook = SetWindowsHookExW(WH_GETMESSAGE, OnMessage, NULL, tid);
   GameThread = tid; GameWindow = window[0];
   if (!MessageHook) { SetStatus("off: no message hook"); continue; }
  }
  posted = GetTickCount(); InterlockedExchange(&Asked, 1);
  if (!PostMessageW(window[0], TickMessage, 0, 0)) InterlockedExchange(&Asked, 0);
 }
}
} // namespace

BOOL WINAPI DllMain(HINSTANCE h, DWORD reason, void *) {
 if (reason == DLL_PROCESS_ATTACH) {
  Self = h; DisableThreadLibraryCalls(h);
  InitializeCriticalSection(&Gate);
  Wake = CreateEventW(NULL, FALSE, FALSE, NULL);
  // Pinned: the wrappers in the game's scripts call into this module until the game exits.
  HMODULE pin; GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_PIN, (LPCWSTR)&DllMain, &pin);
  HANDLE t = CreateThread(NULL, 0, Run, NULL, 0, NULL);
  if (t) CloseHandle(t);
 }
 return TRUE;
}
