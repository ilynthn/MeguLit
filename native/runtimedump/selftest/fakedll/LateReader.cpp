// SPDX-License-Identifier: GPL-3.0-or-later
// Stand-in for a DLL that is still working while the process exits (see Exiting in host.cpp). Its detach runs after
// MeguLitDump's. Freed heap blocks are filled first, so a hook that still walks a destroyed table hits a wild pointer.
#include <windows.h>
#include <string.h>
static void Work() {
 HANDLE heap = GetProcessHeap();
 for (SIZE_T size = 16; size <= 160; size += 8)
  for (int i = 0; i < 400; i++) { void *p = HeapAlloc(heap, 0, size); if (p) memset(p, 0x41, size); }
 for (int i = 0; i < 8; i++) {
  HANDLE h = CreateFileW(L"late.dat", GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, 0, NULL);
  if (h == INVALID_HANDLE_VALUE) continue;
  static char buf[4096]; DWORD got = 0; ReadFile(h, buf, sizeof buf, &got, NULL);
  CloseHandle(h);
 }
}
BOOL WINAPI DllMain(HINSTANCE, DWORD reason, void *) { if (reason == DLL_PROCESS_DETACH) Work(); return TRUE; }
