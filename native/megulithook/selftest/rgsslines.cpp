// SPDX-License-Identifier: GPL-3.0-or-later
// Self-test for ..\RgssLines.h outside a game. This program stands in for RGSS301.dll: it exports RGSSEval and registers a function as
// "draw_text" the way the runtime does. No Ruby runs here; what the script does is validation/rgss-uncalibrated.test.cjs.
// Build and run: run-rgsslines.cmd (PASS / FAIL per case, exit code = failures).
#include <windows.h>
#include <cstdarg>
#include <cstdio>
#include <string>
#include <vector>
static bool host_connected = true;
static std::vector<std::string> wire;
namespace Msg { void Log(const char *f, ...) { char b[600]; va_list a; va_start(a, f); _vsnprintf_s(b, _TRUNCATE, f, a); va_end(a); wire.push_back(b); } }
#include "../RgssLines.h"

static int failures = 0;
static void Check(bool ok, const char *what) { printf("%s %s\n", ok ? "PASS" : "FAIL", what); if (!ok) failures++; }
static int evals = 0; static std::string evaluated; static DWORD evalThread = 0; static bool windows = false;
extern "C" __declspec(dllexport) int RGSSEval(const char *script) {
  evals++; evaluated = script; evalThread = GetCurrentThreadId();
  if (windows) SetEnvironmentVariableA("MEGULIT_RGSS_LINES", "1"); // what the script does once Window_Message exists
  return 0;
}
typedef int(__cdecl *Method)(int, void *, void *);
static Method volatile method = nullptr; static const char *volatile methodName = nullptr;
static __declspec(noinline) void Define(void *, const char *name, Method fn, int argc) { if (argc == -1) method = fn; methodName = name; }
static __declspec(noinline) int __cdecl BitmapDrawText(int argc, void *argv, void *self) { return argc * 100 + (int)(size_t)argv * 10 + (int)(size_t)self + (method ? 0 : 1); }
static __declspec(noinline) int __cdecl BitmapTextSize(int argc, void *, void *) { return argc + (method ? 7 : 8); }
static void Control(const char *text) {
  wchar_t tmp[MAX_PATH], file[MAX_PATH + 64]; GetTempPathW(MAX_PATH, tmp);
  swprintf_s(file, L"%sMeguLit", tmp); CreateDirectoryW(file, nullptr); swprintf_s(file, L"%sMeguLit\\draw", tmp); CreateDirectoryW(file, nullptr);
  swprintf_s(file, L"%sMeguLit\\draw\\%lu.txt", tmp, GetCurrentProcessId());
  if (!text) { DeleteFileW(file); return; }
  std::wstring w = L"\xfeff"; for (; *text; text++) w += (wchar_t)*text;
  HANDLE h = CreateFileW(file, GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, 0, nullptr); DWORD n; WriteFile(h, w.data(), (DWORD)w.size() * 2, &n, nullptr); CloseHandle(h);
}
static bool Said(const char *line) { for (auto &s : wire) if (s == line) return true; return false; }
static bool Wait(const char *line) { for (int i = 0; i < 100; i++) { if (Said(line)) return true; Sleep(50); } return false; }

int main() {
  Define(nullptr, "draw_text", BitmapDrawText, -1);
  Define(nullptr, "text_size", BitmapTextSize, -1);
  Define(nullptr, "draw_text", BitmapDrawText, -1);
  MH_Initialize();
  RgssLines::Part parts[16]; const int n = RgssLines::Parts(GetModuleHandleW(nullptr), parts, 16);
  Check(RgssLines::FindDraw(parts, n) == (unsigned)(size_t)&BitmapDrawText, "the function registered as draw_text");
  {
    // push -1 / push f / push "draw_text" / push eax, twice with two functions
    static unsigned char image[256] = {};
    const char name[] = "\0draw_text"; memcpy(image + 200, name, sizeof name);
    auto put = [&](int at, unsigned fn) { unsigned text = (unsigned)(size_t)(image + 201); image[at] = 0x6a; image[at + 1] = 0xff; image[at + 2] = 0x68; memcpy(image + at + 3, &fn, 4); image[at + 7] = 0x68; memcpy(image + at + 8, &text, 4); image[at + 12] = 0x50; };
    RgssLines::Part one[] = {{image, sizeof image, true}};
    const unsigned a = (unsigned)(size_t)(image + 100), b = a + 16;
    Check(RgssLines::FindDraw(one, 1) == 0, "the name alone: nothing");
    put(40, a); Check(RgssLines::FindDraw(one, 1) == a, "one registration");
    put(70, b); Check(RgssLines::FindDraw(one, 1) == 0, "two different functions: nothing is taken over");
    image[40 + 1] = 2; image[70 + 1] = 2; Check(RgssLines::FindDraw(one, 1) == 0, "another number of arguments: nothing");
  }
  Control("#cfg roles=0 embed=0 zh=1\r\n");
  RgssLines::Arm(); Sleep(1200);
  Check(wire.empty() && method(1, (void *)2, (void *)3) == 123 && !evals, "not asked: the game is left alone");
  Control("#cfg roles=0 embed=0 zh=1 rgssLines=1\r\n#clearline\r\n");
  Check(Wait("ToMe_RGSSLINE waiting for the game's first text"), "asked: the hook goes in");
  Check(method(1, (void *)2, (void *)3) == 123 && evals == 1 && evalThread == GetCurrentThreadId(), "the script runs on the thread that draws, the game's call goes through");
  Check(evaluated.find("# encoding: UTF-8") == 0 && evaluated.find("MeguLitRgssLines.ready") != std::string::npos, "the whole script");
  method(1, (void *)2, (void *)3);
  Check(evals == 1, "not in place yet: not again at every character");
  windows = true; Sleep(1100); method(1, (void *)2, (void *)3);
  Check(evals == 2 && Wait("ToMe_RGSSLINE on"), "the game's windows exist: in place");
  Sleep(1100);
  Check(method(1, (void *)2, (void *)3) == 123 && evals == 2, "in place: never again");
  Control(nullptr);
  printf("%d failure(s)\n", failures);
  return failures;
}
