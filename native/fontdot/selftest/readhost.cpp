// SPDX-License-Identifier: GPL-3.0-or-later
// Replay test of MeguLitFontDot's ReadFile hook (the game's read path). Usage: readhost.exe <MeguLitFontDot.dll> <font.ttf>
//  1. same bytes: a whole-font read returns FontDot::Patch of the original; a later 4 KiB read inside the font returns
//     the same patched bytes (the registered range);
//  2. while the scanner walks 512 MiB, the instrumented DLL measures contention on each 4 KiB
//     range read. Wall time includes descheduling and file I/O, so it is diagnostic only.
//  3. reports still arrive on \\.\pipe\MeguLitFontDot-<pid> (ready, registered, patched), sent off the game thread.
// Exit code 0 = passed.
#include <windows.h>
#include <stdio.h>
#include <string>
#include <vector>
#include <algorithm>
#include "../FontDotPatch.h"
#include "ReadLockProbe.h"

static std::string Got; static CRITICAL_SECTION GotLock;
static DWORD WINAPI Listen(void *) {
 wchar_t name[64]; swprintf_s(name, L"\\\\.\\pipe\\MeguLitFontDot-%lu", GetCurrentProcessId());
 for (;;) {
  HANDLE p = CreateNamedPipeW(name, PIPE_ACCESS_INBOUND, PIPE_TYPE_BYTE | PIPE_WAIT, 1, 0, 1 << 16, 0, NULL); if (p == INVALID_HANDLE_VALUE) return 1;
  if (ConnectNamedPipe(p, NULL) || GetLastError() == ERROR_PIPE_CONNECTED) { char b[4096]; DWORD n; while (ReadFile(p, b, sizeof b, &n, NULL) && n) { EnterCriticalSection(&GotLock); Got.append(b, n); LeaveCriticalSection(&GotLock); } }
  CloseHandle(p);
 }
}
static bool Has(const char *s) { EnterCriticalSection(&GotLock); bool r = Got.find(s) != std::string::npos; LeaveCriticalSection(&GotLock); return r; }

int wmain(int argc, wchar_t **argv) {
 if (argc < 3) { printf("usage: readhost <dll> <font>\n"); return 2; }
 InitializeCriticalSection(&GotLock); CreateThread(NULL, 0, Listen, NULL, 0, NULL); Sleep(50);
 // the original font, read before the hook exists, and a private copy the test reads through the hook
 HANDLE f = CreateFileW(argv[2], GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, 0, NULL); if (f == INVALID_HANDLE_VALUE) { printf("FAIL no font\n"); return 1; }
 LARGE_INTEGER sz;
 if (!GetFileSizeEx(f, &sz) || sz.QuadPart < 4096 || sz.QuadPart > MAXDWORD) { printf("FAIL font size\n"); return 1; }
 const DWORD fontSize = (DWORD)sz.QuadPart;
 // The memory-font scanner rewrites recognizable fonts on the private heap.
 // Use separate copy-on-write views so only the file-read path can supply
 // the actual bytes, and the expected bytes stay fixed throughout comparison.
 HANDLE mapping = CreateFileMappingW(f, NULL, PAGE_WRITECOPY, 0, 0, NULL);
 CloseHandle(f);
 if (!mapping) { printf("FAIL map font\n"); return 1; }
 auto want = (uint8_t *)MapViewOfFile(mapping, FILE_MAP_COPY, 0, 0, 0);
 auto whole = (uint8_t *)MapViewOfFile(mapping, FILE_MAP_COPY, 0, 0, 0);
 CloseHandle(mapping);
 if (!want || !whole) { printf("FAIL create font views\n"); return 1; }
 memset(whole, 0, fontSize); // Every byte in the result must come from the read.
 wchar_t tmp[MAX_PATH], copy[MAX_PATH]; GetTempPathW(MAX_PATH, tmp); swprintf_s(copy, L"%smegulit-fontdot-read-%lu.ttf", tmp, GetCurrentProcessId());
 if (!CopyFileW(argv[2], copy, FALSE)) { printf("FAIL copy\n"); return 1; }
 FontDot::Result pr = FontDot::Patch(want, fontSize); if (!pr.ok) { printf("FAIL patch refused the font\n"); return 1; }
 // a big writable region: every scan walks it under the scan lock
 size_t big = 512u << 20; uint8_t *mem = (uint8_t *)VirtualAlloc(NULL, big, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE); if (!mem) { printf("FAIL alloc\n"); return 1; }
 for (size_t i = 0; i < big; i += 4096) mem[i] = 1;
 // The DLL installs its read hook asynchronously and signals this event when ready.
 wchar_t readyName[64]; swprintf_s(readyName, L"MeguLitFontReady-%lu", GetCurrentProcessId());
 HANDLE ready = CreateEventW(NULL, TRUE, FALSE, readyName);
 if (!ready) { printf("FAIL create readiness event %lu\n", GetLastError()); return 1; }
 HMODULE dll = LoadLibraryW(argv[1]);
 if (!dll) { printf("FAIL load %lu\n", GetLastError()); CloseHandle(ready); return 1; }
 DWORD wait = WaitForSingleObject(ready, 10000); CloseHandle(ready);
 if (wait != WAIT_OBJECT_0) { printf("FAIL font hook readiness wait %lu\n", wait); return 1; }
 int fails = 0;
 HANDLE h = CreateFileW(copy, GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, 0, NULL);
 DWORD n = 0; ReadFile(h, whole, fontSize, &n, NULL);
 bool same = n == fontSize && memcmp(whole, want, fontSize) == 0; printf("%s whole read is the patched font (%lu bytes, dotted=%d)\n", same ? "ok  " : "FAIL", n, pr.dotted); fails += !same;
 // reads inside the font while the scanner runs
 LARGE_INTEGER fq; QueryPerformanceFrequency(&fq); std::vector<double> ms; DWORD start = GetTickCount(); bool chunkOk = true; std::vector<uint8_t> chunk(4096);
 DWORD off = (std::min)(8192uL, fontSize - 4096);
 auto take = (TakeReadLockSample)GetProcAddress(dll, "FontDotTakeReadLockSample");
 if (argc == 4 && !take) { printf("FAIL lock probe missing\n"); return 1; }
 unsigned covered = 0, overlap = 0, scanWaits = 0, rangeWaits = 0;
 double maxWait = 0;
 ReadLockSample sample{};
 if (take) take(&sample); // discard setup and begin per-read measurements
 while (GetTickCount() - start < 5000) {
  OVERLAPPED o{}; o.Offset = off; LARGE_INTEGER a, b; QueryPerformanceCounter(&a); DWORD got = 0; ReadFile(h, chunk.data(), 4096, &got, &o); QueryPerformanceCounter(&b);
  ms.push_back((b.QuadPart - a.QuadPart) * 1000.0 / fq.QuadPart); if (got != 4096 || memcmp(chunk.data(), want + off, 4096)) chunkOk = false;
  if (take) {
   take(&sample);
   covered += sample.lookups == 1;
   overlap += sample.underScanGate != 0;
   scanWaits += sample.scanWaits;
   rangeWaits += sample.rangeWaits;
   double wait = sample.waitTicks * 1000.0 / fq.QuadPart;
   maxWait = (std::max)(maxWait, wait);
   if (ms.back() >= 10 || sample.scanWaits || sample.rangeWaits)
    printf("read %zu wall=%.3f ms underScanGate=%u scanWaits=%u rangeWaits=%u lockWait=%.3f ms\n", ms.size(), ms.back(), sample.underScanGate, sample.scanWaits, sample.rangeWaits, wait);
  }
  Sleep(1);
 }
 CloseHandle(h);
 std::sort(ms.begin(), ms.end()); double p99 = ms[ms.size() * 99 / 100], mx = ms.back();
 printf("%s range reads are patched (%zu reads)\n", chunkOk ? "ok  " : "FAIL", ms.size()); fails += !chunkOk;
 printf("read latency p50=%.3f p99=%.3f max=%.3f ms\n", ms[ms.size() / 2], p99, mx);
 if (take) {
  bool independent = covered == ms.size() && overlap > 0 && scanWaits == 0 && rangeWaits == 0;
  printf("%s range locking: %u measured, %u during scan gate, %u scan waits, %u range waits, max wait %.3f ms\n",
         independent ? "ok  " : "FAIL", covered, overlap, scanWaits, rangeWaits, maxWait);
  fails += !independent;
 }
 for (int i = 0; i < 60 && !(Has("ToMe_FONTDOT ready") && Has("ToMe_FONTDOT registered file") && Has("ToMe_FONTDOT patched src=file")); i++) Sleep(100);
 bool rep = Has("ToMe_FONTDOT ready") && Has("ToMe_FONTDOT registered file") && Has("ToMe_FONTDOT patched src=file");
 printf("%s reports arrive on the pipe\n", rep ? "ok  " : "FAIL"); fails += !rep;
 DeleteFileW(copy);
 UnmapViewOfFile(whole); UnmapViewOfFile(want);
 printf(fails ? "FAILED %d\n" : "PASSED\n", fails); fflush(stdout); TerminateProcess(GetCurrentProcess(), fails ? 1 : 0); return fails ? 1 : 0;
}
