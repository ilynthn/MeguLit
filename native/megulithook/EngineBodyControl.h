// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody in the control file (core/engine-draw.cjs): "#cfg ... srcHide=<mask> body=1" with the mask's line bit asks an
// engine to leave its dialogue undrawn and to report where each character goes. Only the complete first line counts.
#pragma once
#include <windows.h>
#include <cwchar>
#include <string>
namespace EngineBody {
inline bool Asked(const unsigned char *raw, size_t bytes) {
  if (bytes < 2 || raw[0] != 0xff || raw[1] != 0xfe) return false;
  std::string line; bool whole = false;
  for (size_t at = 2; at + 2 <= bytes && line.size() < 255; at += 2) {
    if (raw[at + 1]) return false;
    if (raw[at] == '\r' || raw[at] == '\n') { whole = true; break; }
    line += (char)raw[at];
  }
  if (!whole || line.compare(0, 5, "#cfg ")) return false;
  line += ' ';
  size_t at = line.find(" srcHide=");
  if (at == std::string::npos || line.find(" body=1 ") == std::string::npos) return false;
  int mask = 0, digits = 0;
  for (at += 9; line[at] >= '0' && line[at] <= '9' && digits < 3; at++, digits++) mask = mask * 10 + (line[at] - '0');
  return digits > 0 && line[at] == ' ' && mask <= 15 && (mask & 1);
}
inline bool Control() {
  wchar_t tmp[MAX_PATH], file[MAX_PATH + 64]; DWORD n = GetTempPathW(MAX_PATH, tmp); if (!n || n >= MAX_PATH) return false;
  swprintf_s(file, L"%sMeguLit\\draw\\%lu.txt", tmp, GetCurrentProcessId());
  HANDLE h = CreateFileW(file, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, 0, nullptr);
  if (h == INVALID_HANDLE_VALUE) return false;
  unsigned char raw[512]; DWORD got = 0; BOOL ok = ReadFile(h, raw, sizeof raw, &got, nullptr); CloseHandle(h);
  return ok && Asked(raw, got);
}
}
