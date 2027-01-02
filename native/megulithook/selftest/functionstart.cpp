// SPDX-License-Identifier: GPL-3.0-or-later
// Where the function around an address starts (MemDbg::findEnclosingAlignedFunction), on a picture of a loaded program: headers, code and the
// table of the addresses Windows rewrites when it loads the program elsewhere. A byte of such an address can be C3 or C2 on one start of the
// computer and not on the next; taken for a `ret`, the hook went into the middle of an instruction and the game crashed (2027-01-02).
#include <windows.h>
#include <cstdio>
#include <cstring>
#include <functional>
#include <string>
#include <vector>
#ifndef XX
#define XX 0x11
#endif
#include "ithsys/ithsys.cc"
#if __has_include("../memsearch.cc")
#include "../memsearch.cc"
#else
#include "memdbg/memsearch.cc" // the upstream file, which the build used before
#endif

static int Failed = 0;
static void Check(bool ok, const char *what) { printf("%s %s\n", ok ? "ok  " : "FAIL", what); if (!ok) ++Failed; }

static const size_t Size = 0x4000, Table = 0x3000, Function = 0x1B70, Boundary = 0x1D10, Inside = 0x1D84;
struct Program {
  BYTE *at;
  Program() : at((BYTE *)VirtualAlloc(nullptr, Size, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE)) {
    memset(at + 0x1000, 0x40, 0x2000);              // code without a ret
    memset(at + Function - 8, 0xCC, 8);             // the padding before the real function
  }
  ~Program() { VirtualFree(at, 0, MEM_RELEASE); }
  void headers(std::vector<DWORD> rewritten) {
    auto dos = (IMAGE_DOS_HEADER *)at; dos->e_magic = IMAGE_DOS_SIGNATURE; dos->e_lfanew = 0x80;
    auto nt = (IMAGE_NT_HEADERS *)(at + 0x80); nt->Signature = IMAGE_NT_SIGNATURE;
    nt->OptionalHeader.Magic = IMAGE_NT_OPTIONAL_HDR_MAGIC; nt->OptionalHeader.SizeOfImage = Size; nt->OptionalHeader.NumberOfRvaAndSizes = 16;
    if (rewritten.empty()) return;
    // a page before it, as in a real table
    auto one = (IMAGE_BASE_RELOCATION *)(at + Table); one->VirtualAddress = 0; one->SizeOfBlock = 12;
    auto two = (IMAGE_BASE_RELOCATION *)(at + Table + 12); two->VirtualAddress = 0x1000; two->SizeOfBlock = (DWORD)(8 + 2 * ((rewritten.size() + 1) & ~1));
    WORD *entry = (WORD *)(two + 1);
    for (DWORD rva : rewritten) *entry++ = (WORD)((sizeof(void *) == 8 ? IMAGE_REL_BASED_DIR64 : IMAGE_REL_BASED_HIGHLOW) << 12 | (rva - 0x1000));
    auto &dir = nt->OptionalHeader.DataDirectory[IMAGE_DIRECTORY_ENTRY_BASERELOC]; dir.VirtualAddress = Table; dir.Size = 12 + two->SizeOfBlock;
  }
  size_t start() { uintptr_t found = MemDbg::findEnclosingAlignedFunction((uintptr_t)at + Inside); return found ? found - (uintptr_t)at : 0; }
};

int main() {
  const DWORD width = sizeof(void *);
  {
    // call dword ptr [00C3BA08]: the address lies across the boundary, its C3 right before it
    Program p; p.headers({(DWORD)Boundary - 3}); const BYTE call[] = {0xFF, 0x15, 0x08, 0xBA, 0xC3, 0x00}; memcpy(p.at + Boundary - 5, call, 6);
    Check(p.start() == Function, "a C3 in an address the loader rewrote is no ret");
  }
  {
    Program p; p.headers({(DWORD)Boundary - width}); p.at[Boundary - 2] = 0xC3; p.at[Boundary - 1] = 0xCC;
    Check(p.start() == Function, "nor a C3 CC in one");
  }
  {
    Program p; p.headers({(DWORD)Boundary - width}); p.at[Boundary - 3] = 0xC2;
    Check(p.start() == Function, "nor a C2");
  }
  {
    // mov eax, [address]; ret
    Program p; p.headers({(DWORD)Boundary - 1 - width}); p.at[Boundary - 1] = 0xC3;
    Check(p.start() == Boundary, "a ret right after such an address still ends the function before");
  }
  {
    Program p; p.headers({(DWORD)Boundary}); p.at[Boundary - 1] = 0xC3;
    Check(p.start() == Boundary, "and one right before such an address");
  }
  {
    Program p; p.headers({}); p.at[Boundary - 1] = 0xC3;
    Check(p.start() == Boundary, "a program without that table: as before");
  }
  {
    Program p; p.at[Boundary - 1] = 0xC3;
    Check(p.start() == Boundary, "memory that is no program: as before");
  }
  {
    Program p; p.headers({(DWORD)Boundary - 3}); ((IMAGE_BASE_RELOCATION *)(p.at + Table))->SizeOfBlock = 0; p.at[Boundary - 1] = 0xC3;
    Check(p.start() == Boundary, "a table that makes no sense: as before");
  }
  return Failed ? 1 : 0;
}
