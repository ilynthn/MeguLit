// SPDX-License-Identifier: GPL-3.0-or-later
// N2System (N2Text.h): the program's code as it stands in memory. The section table names it. A disc protection unpacks the
// program and leaves the table in memory unusable (CHAOS;HEAD, first print: 65535 sections) and the code on pages that are
// not marked executable, which run all the same in a program without DEP; then every readable page of the program is searched.
#pragma once
#include <windows.h>
#include "N2TextSig.h"
namespace N2Image {
inline const IMAGE_NT_HEADERS *Headers(uintptr_t base) {
  auto dos = (const IMAGE_DOS_HEADER *)base; if (dos->e_magic != IMAGE_DOS_SIGNATURE) return nullptr;
  auto nt = (const IMAGE_NT_HEADERS *)(base + dos->e_lfanew); return nt->Signature == IMAGE_NT_SIGNATURE ? nt : nullptr;
}
// the table's executable sections; 0 when the table does not describe the program
inline int Sections(uintptr_t base, const IMAGE_NT_HEADERS *nt, N2TextSig::Seg *out, int max) {
  int n = 0; const DWORD count = nt->FileHeader.NumberOfSections, size = nt->OptionalHeader.SizeOfImage; auto sec = IMAGE_FIRST_SECTION(nt);
  if (!count || count > 96) return 0; // the loader takes no more
  for (DWORD i = 0; i < count; i++, sec++) {
    if (sec->VirtualAddress >= size || sec->Misc.VirtualSize > size - sec->VirtualAddress) return 0;
    if (n == max || !(sec->Characteristics & IMAGE_SCN_MEM_EXECUTE) || !sec->Misc.VirtualSize) continue;
    out[n++] = {(std::uint32_t)(base + sec->VirtualAddress), (const unsigned char *)(base + sec->VirtualAddress), sec->Misc.VirtualSize};
  }
  return n;
}
// what of the program can be read, pages side by side as one piece
inline int Pages(uintptr_t base, N2TextSig::Seg *out, int max) {
  int n = 0; uintptr_t end = 0; MEMORY_BASIC_INFORMATION m;
  for (uintptr_t at = base; VirtualQuery((void *)at, &m, sizeof m) && (uintptr_t)m.AllocationBase == base; at = (uintptr_t)m.BaseAddress + m.RegionSize) {
    if (m.State != MEM_COMMIT || (m.Protect & (PAGE_NOACCESS | PAGE_GUARD)) || (m.Protect & 0xff) == PAGE_EXECUTE) continue;
    if (n && end == at) out[n - 1].n += m.RegionSize;
    else { if (n == max) break; out[n++] = {(std::uint32_t)at, (const unsigned char *)at, m.RegionSize}; }
    end = at + m.RegionSize;
  }
  return n;
}
inline int Code(uintptr_t base, N2TextSig::Seg *out, int max) {
  auto nt = Headers(base); if (!nt) return 0;
  const int n = Sections(base, nt, out, max); return n ? n : Pages(base, out, max);
}
// a routine that is about to be hooked: MinHook takes only a target on an executable page
inline bool Executable(uintptr_t at) {
  MEMORY_BASIC_INFORMATION m; DWORD old;
  if (!VirtualQuery((void *)at, &m, sizeof m)) return false;
  if (m.Protect & (PAGE_EXECUTE | PAGE_EXECUTE_READ | PAGE_EXECUTE_READWRITE | PAGE_EXECUTE_WRITECOPY)) return true;
  return VirtualProtect((void *)at, 16, PAGE_EXECUTE_READWRITE, &old) != 0; // 16: its head may run over the page's end
}
}
