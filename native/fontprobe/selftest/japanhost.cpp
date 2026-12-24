// SPDX-License-Identifier: GPL-3.0-or-later
// A program made for Japanese Windows only: asks for the language of kernel32.dll and the name of the time zone the way RealLive does
// and refuses with the same message box. Usage: japanhost.exe <result file> [box]
//   without "box": writes the answers and leaves. With it: a refusal is the message box, OK ends the program with exit code 2.
#include <windows.h>
#include <stdio.h>
#include <string.h>
#include <stdlib.h>
#pragma comment(lib, "version.lib")
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "advapi32.lib")
#pragma comment(linker, "/subsystem:windows")
static char Languages[256], Company[256];
static WORD Language(const char *file) {
 DWORD h, n = GetFileVersionInfoSizeA(file, &h); if (!n) return 0; BYTE *d = (BYTE *)malloc(n); WORD *p = NULL, first = 0; UINT l = 0; bool japanese = false; Languages[0] = Company[0] = 0;
 if (GetFileVersionInfoA(file, h, n, d) && VerQueryValueA(d, "\\VarFileInfo\\Translation", (void **)&p, &l)) for (UINT i = 0; i < l / 4; i++) {
  char one[64]; sprintf_s(one, "%04x%04x ", p[i * 2], p[i * 2 + 1]); strcat_s(Languages, one); if (!i) first = p[0]; japanese |= p[i * 2] == 0x411;
  char *text = NULL; UINT m; sprintf_s(one, "\\StringFileInfo\\%04x%04x\\OriginalFilename", p[i * 2], p[i * 2 + 1]); if (VerQueryValueA(d, one, (void **)&text, &m) && text) strcpy_s(Company, text); }
 free(d); return japanese ? 0x411 : first;
}
int WINAPI wWinMain(HINSTANCE, HINSTANCE, PWSTR, int) {
 char kernel[MAX_PATH], own[MAX_PATH], zone[128] = {}; GetSystemDirectoryA(kernel, MAX_PATH); strcat_s(kernel, "\\kernel32.dll");
 WORD language = Language(kernel); char all[256], name[256]; strcpy_s(all, Languages); strcpy_s(name, Company);
 GetTempPathA(MAX_PATH, own); char leaf[64]; sprintf_s(leaf, "megulit-japan-%lu.dll", GetCurrentProcessId()); strcat_s(own, leaf); CopyFileA(kernel, own, FALSE); Language(own); DeleteFileA(own);
 TIME_ZONE_INFORMATION z; DWORD answer = GetTimeZoneInformation(&z); WideCharToMultiByte(932, 0, z.StandardName, -1, zone, 128, NULL, NULL);
 const bool tokyo = !strncmp(zone, "\x93\x8c\x8b\x9e", 4) || !_strnicmp(zone, "TOKYO", 5); FILE *f = NULL; HANDLE token; TOKEN_ELEVATION e = {}; DWORD got; OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &token); GetTokenInformation(token, TokenElevation, &e, sizeof e, &got);
 if (__argc > 1 && !_wfopen_s(&f, __wargv[1], L"a") && f) {
  fprintf(f, "%s language=%s name=%s other=%s zone=%s bias=%ld answer=%lu lcid=%04lx admin=%lu\n", language == 0x411 && tokyo ? "accepted" : "refused", all, name, Languages, tokyo ? "tokyo" : "other", z.Bias, answer, GetSystemDefaultLCID(), e.TokenIsElevated); fclose(f); }
 if (language == 0x411 && tokyo) return 0;
 if (__argc > 2) MessageBoxA(NULL, "This Game is Japan Only", "\x93\xfa\x96\x7b\x8c\xea\x94\xc5Windows\x94\xbb\x92\xe8", MB_ICONEXCLAMATION);
 return 2;
}
