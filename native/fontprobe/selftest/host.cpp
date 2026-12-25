// SPDX-License-Identifier: GPL-3.0-or-later
// Self-test for MeguLitFont<bit>.dll without a game: listens on the probe's pipe, loads the DLL, creates a font through
// CreateFontA with a Shift-JIS face name, draws Japanese with GetGlyphOutlineW / ExtTextOutW, loads a private font from
// memory, and checks the reported lines. A second font asks for a face no machine has: the line must also name the font
// Windows drew with instead. Usage: host.exe <path to MeguLitFont dll> <a .ttf/.ttc to load from memory>
#include <windows.h>
#include <stdio.h>
#include <string>
static std::string Got;
DWORD WINAPI Listen(void *) {
 wchar_t name[64]; swprintf_s(name, L"\\\\.\\pipe\\MeguLitFont-%lu", GetCurrentProcessId());
 HANDLE p = CreateNamedPipeW(name, PIPE_ACCESS_INBOUND, PIPE_TYPE_BYTE, 1, 0, 65536, 0, NULL);
 if (p == INVALID_HANDLE_VALUE || !ConnectNamedPipe(p, NULL) && GetLastError() != ERROR_PIPE_CONNECTED) return 1;
 char buf[4096]; DWORD n; while (ReadFile(p, buf, sizeof buf, &n, NULL) && n) Got.append(buf, n);
 return 0;
}
int wmain(int argc, wchar_t **argv) {
 if (argc < 3) return 2;
 CreateThread(NULL, 0, Listen, NULL, 0, NULL); Sleep(200);
 if (!LoadLibraryW(argv[1])) { printf("load failed\n"); return 3; }
 Sleep(800);
 HANDLE f = CreateFileW(argv[2], GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, 0, NULL); DWORD size = GetFileSize(f, NULL), got = 0;
 char *data = (char *)malloc(size); ReadFile(f, data, size, &got, NULL); CloseHandle(f); DWORD count = 0;
 HANDLE mem = AddFontMemResourceEx(data, size, NULL, &count);
 // "ＭＳ 明朝" in Shift-JIS: a Chinese-locale system would read these bytes as CP936 garbage
 const char face[] = "\x82\x6c\x82\x72\x20\x96\xbe\x92\xa9";
 HFONT font = CreateFontA(-28, 0, 0, 0, 700, 0, 0, 0, SHIFTJIS_CHARSET, 0, 0, 0, 0, face);
 HDC dc = CreateCompatibleDC(NULL); SelectObject(dc, font);
 wchar_t used[LF_FACESIZE] = {}; GetTextFaceW(dc, LF_FACESIZE, used); char usedName[200] = {}; WideCharToMultiByte(CP_UTF8, 0, used, -1, usedName, sizeof usedName, NULL, NULL);
 const wchar_t *text = L"吾輩は猫である。名前はまだ無い。どこで生れたかとんと見当がつかぬ。";
 MAT2 m = {{0, 1}, {0, 0}, {0, 0}, {0, 1}}; GLYPHMETRICS gm;
 for (const wchar_t *c = text; *c; c++) GetGlyphOutlineW(dc, *c, GGO_GRAY8_BITMAP, &gm, 0, NULL, &m);
 HBITMAP bmp = CreateCompatibleBitmap(GetDC(NULL), 800, 60); SelectObject(dc, bmp); ExtTextOutW(dc, 0, 0, 0, NULL, text, (UINT)wcslen(text), NULL);
 Sleep(3500);
 printf("%s", Got.c_str());
 bool ok = Got.find("ToMe_FONT src=gdi size=28 weight=700") != std::string::npos && Got.find("face=\xef\xbc\xad\xef\xbc\xb3 \xe6\x98\x8e\xe6\x9c\x9d") != std::string::npos && Got.find("ToMe_FONTFILE kind=mem path=") != std::string::npos && mem;
 // whatever the name in the LOGFONT, the line follows the screen: misread by the system code page, the name finds no font
 const bool itself = !wcscmp(used, L"MS Mincho") || !wcscmp(used, L"\xff2d\xff33 \x660e\x671d"), told = Got.find("\xe6\x98\x8e\xe6\x9c\x9d\tdrawn=" + std::string(usedName) + "\n") != std::string::npos;
 printf("name in Shift-JIS: %s (%s)\n", told != itself ? "ok" : "FAIL", usedName); ok = ok && told != itself;
 // the face this machine has not: more text, so it leads
 HFONT gone = CreateFontW(-36, 0, 0, 0, 700, 0, 0, 0, SHIFTJIS_CHARSET, 0, 0, 0, 0, L"MeguLit Missing Mincho"); SelectObject(dc, gone);
 for (int i = 0; i < 3; i++) for (const wchar_t *c = text; *c; c++) GetGlyphOutlineW(dc, *c, GGO_GRAY8_BITMAP, &gm, 0, NULL, &m);
 wchar_t real[LF_FACESIZE] = {}; GetTextFaceW(dc, LF_FACESIZE, real); char name[200] = {}; WideCharToMultiByte(CP_UTF8, 0, real, -1, name, sizeof name, NULL, NULL);
 // a font that is there answers to both of its names and gets no drawn=
 HFONT gothic = CreateFontW(-44, 0, 0, 0, 400, 0, 0, 0, SHIFTJIS_CHARSET, 0, 0, 0, 0, L"\xff2d\xff33 \x30b4\x30b7\x30c3\x30af");
 Sleep(3500); size_t before = Got.size(); SelectObject(dc, gothic);
 for (int i = 0; i < 8; i++) for (const wchar_t *c = text; *c; c++) GetGlyphOutlineW(dc, *c, GGO_GRAY8_BITMAP, &gm, 0, NULL, &m);
 Sleep(3500); std::string late = Got.substr(before); printf("%s%s", Got.substr(0, before).c_str(), late.c_str());
 bool missing = Got.find("face=MeguLit Missing Mincho\tdrawn=" + std::string(name) + "\n") != std::string::npos;
 bool present = late.find("size=44 ") != std::string::npos && late.find("drawn=") == std::string::npos;
 printf("missing face: %s (%s)\ninstalled face: %s\n", missing ? "ok" : "FAIL", name, present ? "ok" : "FAIL"); ok = ok && missing && present;
 printf(ok ? "PASS\n" : "FAIL\n"); return ok ? 0 : 1;
}
