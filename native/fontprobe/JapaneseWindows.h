// SPDX-License-Identifier: GPL-3.0-or-later
// Programs made for Japanese Windows only (RealLive discs: 「This Game is Japan Only」). Such a program asks three things before it
// opens its window: the system locale (Locale Emulator answers), the language in the version resource of a system DLL, and the name
// of the time zone. The last two follow Windows' installed language and no locale helper answers them, so they are answered here as
// Japanese Windows does. The rest of both answers is Windows' own, and so is the version resource of every file outside the system
// folder. MEGULIT_JAPANESE_WINDOWS: "1" with the other hooks of this DLL, "only" these two alone (nothing is read from the game).
#pragma once
#include <windows.h>
#include <string>
#include <string.h>

namespace JapaneseWindows {
const WORD Japanese = 0x0411;
struct Block { WORD Length, ValueLength, Type; };
inline size_t Align(size_t at) { return (at + 3) & ~(size_t)3; }
// Walks the children of one version block ([start, end), offsets from the resource) and calls each(offset, key, value offset, block end).
template <class F> void Children(const BYTE *data, size_t start, size_t end, F each) {
 for (size_t at = Align(start); at + sizeof(Block) + 2 <= end;) {
  const Block *b = (const Block *)(data + at); size_t stop = at + b->Length; if (b->Length < sizeof(Block) + 2 || stop > end) return;
  const WCHAR *key = (const WCHAR *)(data + at + sizeof(Block)); size_t n = 0, most = (stop - at - sizeof(Block)) / 2; while (n < most && key[n]) n++; if (n == most) return;
  each(at, key, Align(at + sizeof(Block) + (n + 1) * 2), stop); at = Align(stop);
 }
}
// VS_VERSIONINFO as GetFileVersionInfo returns it: every translation becomes Japanese, with the string tables named to match, so
// that a program which looks a string up under the language it was given still finds it.
inline bool Translate(BYTE *data, size_t size) {
 if (!data || size < sizeof(Block) + 34) return false; const Block *root = (const Block *)data; size_t end = root->Length < size ? root->Length : size;
 if (end < sizeof(Block) + 34 || wmemcmp((const WCHAR *)(data + sizeof(Block)), L"VS_VERSION_INFO", 16)) return false;
 bool done = false;
 Children(data, Align(sizeof(Block) + 32) + root->ValueLength, end, [&](size_t, const WCHAR *key, size_t value, size_t stop) {
  if (!wcscmp(key, L"StringFileInfo")) Children(data, value, stop, [&](size_t, const WCHAR *table, size_t, size_t) { if (wcslen(table) == 8) memcpy((void *)table, L"0411", 8); });
  else if (!wcscmp(key, L"VarFileInfo")) Children(data, value, stop, [&](size_t at, const WCHAR *name, size_t words, size_t last) {
   if (wcscmp(name, L"Translation")) return;
   for (size_t i = words; i + 4 <= last && i + 4 <= words + ((const Block *)(data + at))->ValueLength; i += 4) { *(WORD *)(data + i) = Japanese; done = true; } });
 });
 return done;
}
inline bool SystemFile(const std::wstring &name) {
 wchar_t full[MAX_PATH], folder[MAX_PATH], *leaf = NULL;
 if (name.find_first_of(L"\\/:") == std::wstring::npos) { if (!SearchPathW(NULL, name.c_str(), NULL, MAX_PATH, full, &leaf)) return false; }
 else if (!GetFullPathNameW(name.c_str(), MAX_PATH, full, &leaf)) return false;
 if (!leaf || leaf == full) return false; leaf[-1] = 0;
 if (GetSystemDirectoryW(folder, MAX_PATH) && !_wcsicmp(folder, full)) return true;
 if (GetSystemWow64DirectoryW(folder, MAX_PATH) && !_wcsicmp(folder, full)) return true;
 return GetWindowsDirectoryW(folder, MAX_PATH) && !_wcsicmp((std::wstring(folder) + L"\\Sysnative").c_str(), full);
}
inline bool SystemFile(const char *name) { wchar_t wide[MAX_PATH]; return name && MultiByteToWideChar(CP_ACP, 0, name, -1, wide, MAX_PATH) && SystemFile(std::wstring(wide)); }

typedef BOOL(WINAPI *InfoA)(LPCSTR, DWORD, DWORD, LPVOID); typedef BOOL(WINAPI *InfoW)(LPCWSTR, DWORD, DWORD, LPVOID);
typedef BOOL(WINAPI *InfoExA)(DWORD, LPCSTR, DWORD, DWORD, LPVOID); typedef BOOL(WINAPI *InfoExW)(DWORD, LPCWSTR, DWORD, DWORD, LPVOID);
typedef DWORD(WINAPI *Zone)(LPTIME_ZONE_INFORMATION);
static InfoA OInfoA; static InfoW OInfoW; static InfoExA OInfoExA; static InfoExW OInfoExW; static Zone OZone;
static BOOL Answer(BOOL ok, bool system, DWORD size, LPVOID data) { if (ok && system) { DWORD e = GetLastError(); Translate((BYTE *)data, size); SetLastError(e); } return ok; }
static BOOL WINAPI HInfoA(LPCSTR f, DWORD h, DWORD n, LPVOID d) { return Answer(OInfoA(f, h, n, d), SystemFile(f), n, d); }
static BOOL WINAPI HInfoW(LPCWSTR f, DWORD h, DWORD n, LPVOID d) { return Answer(OInfoW(f, h, n, d), f && SystemFile(std::wstring(f)), n, d); }
// FILE_VER_GET_NEUTRAL asks for the resource without a language: English on Japanese Windows as well.
static BOOL WINAPI HInfoExA(DWORD flags, LPCSTR f, DWORD h, DWORD n, LPVOID d) { return Answer(OInfoExA(flags, f, h, n, d), !(flags & 2) && SystemFile(f), n, d); }
static BOOL WINAPI HInfoExW(DWORD flags, LPCWSTR f, DWORD h, DWORD n, LPVOID d) { return Answer(OInfoExW(flags, f, h, n, d), !(flags & 2) && f && SystemFile(std::wstring(f)), n, d); }
static DWORD WINAPI HZone(LPTIME_ZONE_INFORMATION z) {
 DWORD r = OZone(z); if (r != TIME_ZONE_ID_INVALID && z) { wcscpy_s(z->StandardName, L"東京 (標準時)"); wcscpy_s(z->DaylightName, L"東京 (夏時間)"); } return r;
}
// hook(module, name, detour, original) queues one hook; the caller applies them. False when either question stays unanswered.
template <class H> bool Install(H hook) {
 HMODULE version = LoadLibraryW(L"version.dll"), base = GetModuleHandleW(L"kernelbase.dll"); if (!version) return false;
 bool a = hook(version, "GetFileVersionInfoA", (void *)&HInfoA, (void **)&OInfoA), w = hook(version, "GetFileVersionInfoW", (void *)&HInfoW, (void **)&OInfoW);
 hook(version, "GetFileVersionInfoExA", (void *)&HInfoExA, (void **)&OInfoExA); hook(version, "GetFileVersionInfoExW", (void *)&HInfoExW, (void **)&OInfoExW);
 bool z = (base && hook(base, "GetTimeZoneInformation", (void *)&HZone, (void **)&OZone)) || hook(GetModuleHandleW(L"kernel32.dll"), "GetTimeZoneInformation", (void *)&HZone, (void **)&OZone);
 return a && w && z;
}
} // namespace JapaneseWindows
