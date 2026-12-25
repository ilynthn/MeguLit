// SPDX-License-Identifier: GPL-3.0-or-later
// MeguLitLaunch32/64.exe: start a game with MeguLitFont<bit>.dll already in place, before the game's main thread runs
// (docs/text-architecture.md, "Early injection"). Engines that rasterise their glyph cache at start-up (YU-RIS) or right
// after the title (Siglus) never call GDI again for a cached character; a late attach misses them for good.
//   MeguLitLaunch<bit>.exe <dll> <game exe> [game arguments...]
// The game is created suspended with MEGULIT_GLYPH_MODE / MEGULIT_GLYPH_FONT (and every other variable) inherited from
// this process, the DLL is loaded by a remote LoadLibraryW, the launcher waits for the DLL's "hooks ready" event
// (MeguLitFontReady-<pid>, 10 s at most), then resumes the main thread. Prints the game's pid on stdout. Exit code 0 on
// success; on any injection failure the game is still resumed (it runs without dots) and the exit code is 2.
// The bitness of the launcher must match the game's (the launcher refuses a mismatch with exit code 3).
// A program made for Japanese Windows only (MEGULIT_JAPANESE_WINDOWS, JapaneseWindows.h) may ask for administrator rights and may be
// standing at its message already: see "Japanese Windows only" below for exit codes 4 and 5.
//   MeguLitLaunch<bit>.exe --hold <dll> <seconds> <game exe>...
// starts nothing: it waits for a new process of one of these programs, whoever starts it, and loads the DLL into it at once with the
// event of StartHold.h, so the game waits at its first window for MeguLit. A copy older than this launcher is left alone. "ready" on
// stdout: it watches.
#include <windows.h>
#include <stdio.h>
#include <shellapi.h>
#include <tlhelp32.h>
#include <iterator>
#include <map>
#include <vector>
#include <string>
#include "HoldWatch.h"
#pragma comment(lib, "shell32.lib")
#pragma comment(lib, "user32.lib")
// Same version tag as the DLL it loads (tools/native-stale.cjs checks every fontprobe output for it).
extern "C" __declspec(dllexport) const char MeguLitLaunchVersionTag[] = "MeguLitFont version=3";

// 日文环境 (Japanese locale): with MEGULIT_LAUNCH_LE=<Locale Emulator folder> the game is created through Locale
// Emulator's own LoaderDll!LeCreateProcess (ja-JP, code page 932, Tokyo time) instead of CreateProcessW, still suspended,
// so the dot DLL goes in before the main thread just as without it. Registry redirection is not requested (LEProc's
// profile option); the code page, locale and font charset emulation are. Falls back to a plain suspended start when the
// loader cannot be loaded (the launcher is then 64-bit, or LE is missing) and says so on stderr.
#pragma pack(push, 1)
struct LeTimeFields { WORD Year, Month, Day, Hour, Minute, Second, Milliseconds, Weekday; };
struct LeTimeZone { LONG Bias; WCHAR StandardName[32]; LeTimeFields StandardDate; LONG StandardBias; WCHAR DaylightName[32]; LeTimeFields DaylightDate; LONG DaylightBias; };
struct LeBlock { ULONG AnsiCodePage, OemCodePage, LocaleID, DefaultCharset, HookUILanguageAPI; WCHAR DefaultFaceName[32]; LeTimeZone Timezone; ULONGLONG NumberOfRegistryRedirectionEntries; BYTE Reserved[64]; };
#pragma pack(pop)
typedef DWORD(WINAPI *LeCreateProcessFn)(void *, LPCWSTR, LPWSTR, LPCWSTR, DWORD, LPSTARTUPINFOW, LPPROCESS_INFORMATION, LPVOID, LPVOID, LPVOID, HANDLE);
static bool JapaneseOnly() { wchar_t v[8] = {}; return GetEnvironmentVariableW(L"MEGULIT_JAPANESE_WINDOWS", v, 8) && v[0]; }
static bool CreateSuspended(const std::wstring &exe, std::wstring &cmd, const std::wstring &dir, STARTUPINFOW &si, PROCESS_INFORMATION &pi) {
 wchar_t le[MAX_PATH] = {};
 if (GetEnvironmentVariableW(L"MEGULIT_LAUNCH_LE", le, MAX_PATH) && le[0]) {
  // LoaderDll finds LocaleEmulator.dll beside the calling process: run this launcher from a copy in the LE folder
  // (core/glyph-dots.cjs earlyLocale), otherwise LeCreateProcess fails with STATUS_DLL_NOT_FOUND and the plain start is used.
  std::wstring loader = std::wstring(le) + L"\\LoaderDll.dll";
  HMODULE m = LoadLibraryExW(loader.c_str(), NULL, LOAD_WITH_ALTERED_SEARCH_PATH);
  LeCreateProcessFn create = m ? (LeCreateProcessFn)GetProcAddress(m, "LeCreateProcess") : NULL;
  if (create) {
   LeBlock leb{}; leb.AnsiCodePage = 932; leb.OemCodePage = 932; leb.LocaleID = 0x411; leb.DefaultCharset = SHIFTJIS_CHARSET;
   leb.Timezone.Bias = -540; wcscpy_s(leb.Timezone.StandardName, L"Tokyo Standard Time"); wcscpy_s(leb.Timezone.DaylightName, L"Tokyo Daylight Time");
   DWORD status = create(&leb, exe.c_str(), &cmd[0], dir.c_str(), CREATE_SUSPENDED, &si, &pi, NULL, NULL, NULL, NULL);
   if (status == 0 && pi.hProcess) { fwprintf(stderr, L"created through Locale Emulator\n"); return true; }
   // without the Japanese locale such a program only shows its message again: the caller decides what comes next
   if (JapaneseOnly()) { fwprintf(stderr, L"LeCreateProcess failed 0x%08lx\n", status); SetLastError(HIWORD(status) == 0xC007 ? LOWORD(status) : status); return false; }
   fwprintf(stderr, L"LeCreateProcess failed 0x%08lx: plain start\n", status);
  } else if (JapaneseOnly()) { SetLastError(ERROR_MOD_NOT_FOUND); return false; }
  else fwprintf(stderr, L"Locale Emulator loader not usable here: plain start\n");
 }
 return CreateProcessW(exe.c_str(), &cmd[0], NULL, NULL, FALSE, CREATE_SUSPENDED, NULL, dir.c_str(), &si, &pi) != FALSE;
}

// Japanese Windows only. The message box of the program's own check is found by its text (ASCII, the same in every code page) or its
// title in code page 932; OK is what the program expects, it then ends by itself. MEGULIT_LAUNCH_REPLACE=<pid> does that to a copy
// started without the answers and waits for its end before starting the next. Exit code 5: that copy is still there, nothing started.
struct BoxSearch { DWORD pid; HWND box; };
static BOOL CALLBACK FindText(HWND w, LPARAM p) { wchar_t t[128] = {}; GetWindowTextW(w, t, 128); if (!wcsstr(t, L"This Game is Japan Only")) return TRUE; *(bool *)p = true; return FALSE; }
static BOOL CALLBACK FindBox(HWND w, LPARAM p) {
 BoxSearch *s = (BoxSearch *)p; DWORD pid = 0; wchar_t c[16] = {}; GetWindowThreadProcessId(w, &pid); if (pid != s->pid || !IsWindowVisible(w) || !GetClassNameW(w, c, 16) || wcscmp(c, L"#32770")) return TRUE;
 wchar_t title[64] = {}; GetWindowTextW(w, title, 64); bool own = wcsstr(title, L"日本語版Windows") != NULL; if (!own) EnumChildWindows(w, FindText, (LPARAM)&own);
 if (!own) return TRUE; s->box = w; return FALSE;
}
static BOOL CALLBACK FindButton(HWND w, LPARAM p) { wchar_t c[16] = {}; GetClassNameW(w, c, 16); if (_wcsicmp(c, L"Button")) return TRUE; *(HWND *)p = w; return FALSE; }
static DWORD EndRefused(DWORD pid) { // 0, or the error that kept it from ending
 HANDLE game = OpenProcess(SYNCHRONIZE, FALSE, pid); if (!game) return GetLastError() == ERROR_INVALID_PARAMETER ? 0 : GetLastError();
 DWORD error = ERROR_TIMEOUT;
 for (int i = 0; i < 100; i++) {
  if (WaitForSingleObject(game, 100) == WAIT_OBJECT_0) { error = 0; break; }
  BoxSearch s = {pid, NULL}; EnumWindows(FindBox, (LPARAM)&s); if (!s.box) continue;
  HWND ok = GetDlgItem(s.box, IDOK); if (!ok) EnumChildWindows(s.box, FindButton, (LPARAM)&ok);
  if (ok && !PostMessageW(s.box, WM_COMMAND, MAKEWPARAM(GetDlgCtrlID(ok), BN_CLICKED), (LPARAM)ok) && GetLastError() == ERROR_ACCESS_DENIED) { error = ERROR_ELEVATION_REQUIRED; break; }
 }
 CloseHandle(game); return error;
}
// Windows starts a program that asks for administrator rights only from one that has them. The launcher then runs itself again with
// them (one question to the player) and hands its settings over as arguments, because an elevated process inherits no environment.
static std::wstring Quote(const std::wstring &s) {
 std::wstring r = L"\""; size_t slashes = 0;
 for (wchar_t c : s) { if (c == L'\\') { slashes++; continue; } r.append(c == L'"' ? slashes * 2 + 1 : slashes, L'\\'); slashes = 0; r += c; }
 r.append(slashes * 2, L'\\'); return r + L"\"";
}
static const wchar_t *const Settings[] = {L"MEGULIT_JAPANESE_WINDOWS", L"MEGULIT_LAUNCH_LE", L"MEGULIT_LAUNCH_REPLACE", L"MEGULIT_LAUNCH_EXTRA", L"MEGULIT_GLYPH_MODE", L"MEGULIT_GLYPH_FONT"};
static int RunElevated(int argc, wchar_t **argv) { // exit code 4: the player said no
 wchar_t self[MAX_PATH]; if (!GetModuleFileNameW(NULL, self, MAX_PATH)) return 1;
 std::wstring line = L"--elevated"; for (const wchar_t *name : Settings) { wchar_t v[4096]; DWORD n = GetEnvironmentVariableW(name, v, 4096); line += L" " + Quote(n && n < 4096 ? std::wstring(v, n) : L""); }
 for (int i = 1; i < argc; i++) line += L" " + Quote(argv[i]);
 SHELLEXECUTEINFOW x{sizeof x}; x.fMask = SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI; x.lpVerb = L"runas"; x.lpFile = self; x.lpParameters = line.c_str(); x.nShow = SW_HIDE;
 if (!ShellExecuteExW(&x) || !x.hProcess) return GetLastError() == ERROR_CANCELLED ? 4 : 1;
 DWORD code = 1; WaitForSingleObject(x.hProcess, INFINITE); GetExitCodeProcess(x.hProcess, &code); CloseHandle(x.hProcess); return (int)code;
}

// --hold. The same file by its number on the volume: MeguLit starts some games through a link with a plain name.
struct FileId { DWORD volume, high, low; bool operator==(const FileId &o) const { return volume == o.volume && high == o.high && low == o.low; } };
static bool IdOf(const wchar_t *file, FileId *id) {
 HANDLE f = CreateFileW(file, 0, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, NULL, OPEN_EXISTING, 0, NULL); if (f == INVALID_HANDLE_VALUE) return false;
 BY_HANDLE_FILE_INFORMATION i; const bool ok = GetFileInformationByHandle(f, &i) != FALSE; CloseHandle(f);
 if (ok) *id = {i.dwVolumeSerialNumber, i.nFileIndexHigh, i.nFileIndexLow}; return ok;
}
static std::vector<HoldWatch::Process> Processes() {
 std::vector<HoldWatch::Process> all; HANDLE s = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0); if (s == INVALID_HANDLE_VALUE) return all;
 PROCESSENTRY32W e; e.dwSize = sizeof e; if (Process32FirstW(s, &e)) do all.push_back({e.th32ProcessID, e.th32ParentProcessID, e.szExeFile}); while (Process32NextW(s, &e)); CloseHandle(s); return all;
}
// user32 is in the process: its own start brought the program's DLLs in. A process still being made (a locale helper keeps it suspended
// and prepares it) has no list of DLLs yet, and is left alone until it runs by itself
static bool HasUser32(DWORD pid) {
 HANDLE s = CreateToolhelp32Snapshot(TH32CS_SNAPMODULE, pid); if (s == INVALID_HANDLE_VALUE) return false;
 MODULEENTRY32W e; e.dwSize = sizeof e; bool found = false; if (Module32FirstW(s, &e)) do found = !_wcsicmp(e.szModule, L"user32.dll"); while (!found && Module32NextW(s, &e)); CloseHandle(s); return found;
}
static bool LoadInto(HANDLE game, const std::wstring &dll) {
 const size_t bytes = (dll.size() + 1) * sizeof(wchar_t); void *remote = VirtualAllocEx(game, NULL, bytes, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE); if (!remote) return false;
 HANDLE t = WriteProcessMemory(game, remote, dll.c_str(), bytes, NULL) ? CreateRemoteThread(game, NULL, 0, (LPTHREAD_START_ROUTINE)GetProcAddress(GetModuleHandleW(L"kernel32.dll"), "LoadLibraryW"), remote, 0, NULL) : NULL;
 // not finished in time: the thread may still read the path
 DWORD loaded = 0; const bool done = t && WaitForSingleObject(t, 15000) == WAIT_OBJECT_0; if (done) GetExitCodeThread(t, &loaded); if (t) CloseHandle(t);
 if (done || !t) VirtualFreeEx(game, remote, 0, MEM_RELEASE); return loaded != 0;
}
// argv: dll, seconds, programs. Every new process of them, until the time is over or MeguLit ends this one: a program that only starts the
// game (or itself again) comes before the game's own process. One line on stdout a process: "<pid>" the DLL is in, "<pid> failed".
// "note <pid> ...": its program could not be read at once (the first error, how long it took)
static ULONGLONG Created(HANDLE process) { FILETIME made{}, x, y, z; return GetProcessTimes(process, &made, &x, &y, &z) ? (ULONGLONG)made.dwHighDateTime << 32 | made.dwLowDateTime : 0; }
struct Starting { DWORD pid; HANDLE game, go; };
static int Hold(int argc, wchar_t **argv) {
 wchar_t dll[MAX_PATH]; if (!GetFullPathNameW(argv[0], MAX_PATH, dll, NULL)) return 2;
 std::vector<FileId> programs; for (int i = 2; i < argc; i++) { FileId id; if (IdOf(argv[i], &id)) programs.push_back(id); }
 HoldWatch::Watch watch; const ULONGLONG self = Created(GetCurrentProcess());
 struct Late { DWORD error; ULONGLONG since; }; std::map<DWORD, Late> late;
 // 2026-12-25: a copy that already ran is told by its age. The list made here had the game itself in it when this launcher was slow to start
 auto read = [&](DWORD pid) {
  HANDLE p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid); DWORD error = p ? 0 : GetLastError(); HoldWatch::Is is = HoldWatch::Is::Unread;
  if (p) {
   wchar_t image[1024]; DWORD n = 1024; FileId id;
   if (!QueryFullProcessImageNameW(p, 0, image, &n) || !IdOf(image, &id)) error = GetLastError();
   else { bool ours = false; for (const FileId &one : programs) ours |= one == id; is = ours && Created(p) >= self ? HoldWatch::Is::Ours : HoldWatch::Is::Other; }
   CloseHandle(p);
  }
  if (is == HoldWatch::Is::Unread) late.insert({pid, {error, GetTickCount64()}});
  else { const auto was = late.find(pid); if (was != late.end()) { if (is == HoldWatch::Is::Ours) { printf("note %lu unread %lu for %llu ms\n", pid, was->second.error, GetTickCount64() - was->second.since); fflush(stdout); } late.erase(was); } }
  return is;
 };
 printf("ready\n"); fflush(stdout); if (programs.empty()) return 1;
 std::vector<Starting> starting; bool held = false;
 const ULONGLONG from = GetTickCount64(), until = from + 1000ull * wcstoul(argv[1], NULL, 10);
 for (; GetTickCount64() < until; Sleep(starting.empty() ? GetTickCount64() - from < 5000 ? 4 : 15 : 2)) {
  const std::vector<HoldWatch::Process> now = Processes();
  for (auto l = late.begin(); l != late.end();) { bool there = now.empty(); for (const HoldWatch::Process &p : now) there |= p.pid == l->first; l = there ? std::next(l) : late.erase(l); } // its number may come again
  for (DWORD pid : watch.look(now, read)) {
   HANDLE game = OpenProcess(PROCESS_CREATE_THREAD | PROCESS_QUERY_INFORMATION | PROCESS_VM_OPERATION | PROCESS_VM_WRITE | PROCESS_VM_READ | SYNCHRONIZE, FALSE, pid);
   BOOL wowGame = FALSE, wowSelf = FALSE; if (game) { IsWow64Process(game, &wowGame); IsWow64Process(GetCurrentProcess(), &wowSelf); }
   if (!game || wowGame != wowSelf) { if (game) CloseHandle(game); printf("%lu failed\n", pid); fflush(stdout); continue; }
   wchar_t name[48]; swprintf_s(name, L"MeguLitHold-%lu", pid); starting.push_back({pid, game, CreateEventW(NULL, TRUE, FALSE, name)}); // the DLL opens it while it loads
  }
  for (size_t i = 0; i < starting.size();) {
   const Starting s = starting[i]; const bool ended = WaitForSingleObject(s.game, 0) == WAIT_OBJECT_0;
   if (!ended && !HasUser32(s.pid)) { i++; continue; }
   if (!ended) { const bool in = LoadInto(s.game, dll); held |= in; printf(in ? "%lu\n" : "%lu failed\n", s.pid); fflush(stdout); }
   CloseHandle(s.go); CloseHandle(s.game); starting.erase(starting.begin() + i);
  }
 }
 for (const Starting &s : starting) { CloseHandle(s.go); CloseHandle(s.game); }
 return held ? 0 : 1;
}

int wmain(int argc, wchar_t **argv) {
 (void)MeguLitLaunchVersionTag;
 if (argc > 4 && !wcscmp(argv[1], L"--hold")) return Hold(argc - 2, argv + 2);
 const int settings = sizeof Settings / sizeof *Settings; bool elevated = argc > settings + 2 && !wcscmp(argv[1], L"--elevated");
 if (elevated) { for (int i = 0; i < settings; i++) SetEnvironmentVariableW(Settings[i], argv[2 + i][0] ? argv[2 + i] : NULL); argc -= settings + 1; argv += settings + 1; }
 if (argc < 3) { fwprintf(stderr, L"usage: MeguLitLaunch <dll> <exe> [args...]\n"); return 1; }
 std::wstring dll = argv[1], exe = argv[2], cmd = L"\"" + exe + L"\"";
 for (int i = 3; i < argc; i++) { cmd += L" \""; cmd += argv[i]; cmd += L"\""; }
 wchar_t full[MAX_PATH]; if (!GetFullPathNameW(dll.c_str(), MAX_PATH, full, NULL)) return 1; dll = full;
 std::wstring dir = exe.substr(0, exe.find_last_of(L"\\/"));
 wchar_t replace[16] = {};
 if (JapaneseOnly() && GetEnvironmentVariableW(L"MEGULIT_LAUNCH_REPLACE", replace, 16) && replace[0]) {
  DWORD error = EndRefused(wcstoul(replace, NULL, 10)); if ((error == ERROR_ELEVATION_REQUIRED || error == ERROR_ACCESS_DENIED) && !elevated) return RunElevated(argc, argv);
  if (error) { fwprintf(stderr, L"the refused copy did not end %lu\n", error); return 5; }
 }
 STARTUPINFOW si{sizeof si}; PROCESS_INFORMATION pi{};
 if (!CreateSuspended(exe, cmd, dir, si, pi)) { DWORD error = GetLastError();
  if (error == ERROR_ELEVATION_REQUIRED && JapaneseOnly() && !elevated) return RunElevated(argc, argv);
  fwprintf(stderr, L"CreateProcess failed %lu\n", error); return 1; }
 BOOL wowGame = FALSE, wowSelf = FALSE; IsWow64Process(pi.hProcess, &wowGame); IsWow64Process(GetCurrentProcess(), &wowSelf);
 if (wowGame != wowSelf) { ResumeThread(pi.hThread); fwprintf(stderr, L"bitness mismatch: use the other launcher\n"); printf("%lu\n", pi.dwProcessId); return 3; }
 int code = 2;
 wchar_t ready[64]; swprintf_s(ready, L"MeguLitFontReady-%lu", pi.dwProcessId);
 HANDLE event = CreateEventW(NULL, TRUE, FALSE, ready);
 size_t bytes = (dll.size() + 1) * sizeof(wchar_t);
 void *remote = VirtualAllocEx(pi.hProcess, NULL, bytes, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
 if (remote && WriteProcessMemory(pi.hProcess, remote, dll.c_str(), bytes, NULL)) {
  LPTHREAD_START_ROUTINE load = (LPTHREAD_START_ROUTINE)GetProcAddress(GetModuleHandleW(L"kernel32.dll"), "LoadLibraryW");
  HANDLE t = CreateRemoteThread(pi.hProcess, NULL, 0, load, remote, 0, NULL);
  if (t) {
   DWORD loaded = 0;
   if (WaitForSingleObject(t, 15000) == WAIT_OBJECT_0 && GetExitCodeThread(t, &loaded) && loaded) {
    if (event && WaitForSingleObject(event, 10000) == WAIT_OBJECT_0) code = 0; else fwprintf(stderr, L"hooks-ready event not set\n");
   } else fwprintf(stderr, L"LoadLibraryW failed in the game\n");
   CloseHandle(t);
  }
 }
 if (remote) VirtualFreeEx(pi.hProcess, remote, 0, MEM_RELEASE);
 // Text architecture ③ (dot font at the source): more DLLs from MEGULIT_LAUNCH_EXTRA (';'-separated full paths), each
 // loaded the same way while the game is still suspended; they install their hooks inside LoadLibrary (no ready event).
 // A failure here is reported and the game still starts.
 wchar_t extra[4096]; DWORD en = GetEnvironmentVariableW(L"MEGULIT_LAUNCH_EXTRA", extra, 4096);
 if (en && en < 4096) {
  std::wstring list(extra, en); size_t at = 0;
  while (at <= list.size()) {
   size_t end = list.find(L';', at); if (end == std::wstring::npos) end = list.size();
   std::wstring one = list.substr(at, end - at); at = end + 1;
   if (one.empty()) continue;
   size_t nb = (one.size() + 1) * sizeof(wchar_t);
   void *r = VirtualAllocEx(pi.hProcess, NULL, nb, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
   if (r && WriteProcessMemory(pi.hProcess, r, one.c_str(), nb, NULL)) {
    HANDLE t = CreateRemoteThread(pi.hProcess, NULL, 0, (LPTHREAD_START_ROUTINE)GetProcAddress(GetModuleHandleW(L"kernel32.dll"), "LoadLibraryW"), r, 0, NULL);
    DWORD loaded = 0;
    if (!t || WaitForSingleObject(t, 15000) != WAIT_OBJECT_0 || !GetExitCodeThread(t, &loaded) || !loaded) fwprintf(stderr, L"extra DLL not loaded: %s\n", one.c_str());
    if (t) CloseHandle(t);
   }
   if (r) VirtualFreeEx(pi.hProcess, r, 0, MEM_RELEASE);
  }
 }
 ResumeThread(pi.hThread);
 printf("%lu\n", pi.dwProcessId);
 if (event) CloseHandle(event);
 CloseHandle(pi.hThread); CloseHandle(pi.hProcess);
 return code;
}
