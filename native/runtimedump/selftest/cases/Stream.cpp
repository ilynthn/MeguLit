// SPDX-License-Identifier: GPL-3.0-or-later
// A game that streams its pictures (2026-12-31, 9-nine-ここのつここのかここのいろ: 5-7 frames a second whenever something moved): what the DLL
// does inside the game's own ReadFile and its canvas allocations is time taken from the frame. Contract 5 summed up and searched every
// megabyte there, about 20 ms each. Measured is the processor time of this thread, so a busy machine changes nothing. A script read in
// the middle of the pictures, and one inside a big pack, must still be found.
#include "../fakegame.h"
static double Spent() { FILETIME c, e, k, u; GetThreadTimes(GetCurrentThread(), &c, &e, &k, &u); return ((((ULONGLONG)k.dwHighDateTime + u.dwHighDateTime) << 32) + k.dwLowDateTime + (ULONGLONG)u.dwLowDateTime) / 10000.0; }
int CaseStream(FakeGame &g) {
 const DWORD MB = 1 << 20; int fail = 0;
 std::string noise(8 * MB, '\0'); unsigned x = 2463534242u; for (size_t i = 0; i + 4 <= noise.size(); i += 4) { x ^= x << 13; x ^= x >> 17; x ^= x << 5; memcpy(&noise[i], &x, 4); }
 Put("fgimage.xp3", noise);
 std::string big = Script(932, 9000), pack = noise.substr(0, 2 * MB); if (big.size() > MB) big.resize(MB); pack.replace(MB / 2 + 77, big.size(), big);
 std::string line = Repeat(Encode(L"「絵を読んでいる最中の台詞も、見落とさない」\r\n", 932), 30);
 Put("scenario.dat", pack); Put("late.ks", line);
 HANDLE h = CreateFileA("fgimage.xp3", GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, 0, NULL); std::vector<char> frame(MB);
 const int frames = 48; double from = Spent();
 for (int i = 0; i < frames; i++) {
  if (i % 8 == 0) SetFilePointer(h, 0, NULL, FILE_BEGIN);
  DWORD got = 0; ReadFile(h, frame.data(), MB, &got, NULL);
  void *canvas = HeapAlloc(GetProcessHeap(), 0, 3 * MB); HeapFree(GetProcessHeap(), 0, canvas);
  Sleep(4);
 }
 double each = (Spent() - from) / frames; CloseHandle(h);
 printf("stream: %.2f ms of the game's thread a frame of 1 MB and one canvas\n", each);
 if (each > 5) { printf("FAIL stream: the game's thread pays %.1f ms for every megabyte it reads\n", each); fail++; }
 Sleep(1500);
 DWORD n = 0; char *a = ReadAll("scenario.dat", &n), *b = ReadAll("late.ks", &n);
 Sleep(1500);
 if (!Contains(g.dir, big.substr(1000, 400), "plain")) { printf("FAIL stream: the script inside a big pack was not saved\n"); fail++; }
 if (!Saved(g.dir, line, "plain")) { printf("FAIL stream: a script read after the pictures was not saved\n"); fail++; }
 g.Hold(a); g.Hold(b);
 return fail;
}
