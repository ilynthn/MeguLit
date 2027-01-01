// SPDX-License-Identifier: GPL-3.0-or-later
// A function's start is looked for backwards from a place inside it: the first 16-byte boundary with a `ret` or padding right before it.
// The bytes of an address in the code can read as a `ret` too. Windows loads a program at another address at every start of the computer
// and rewrites those addresses, so a C3 stood there on some days only; the hook then went into the middle of an instruction and the game
// crashed (2027-01-02, S22 of the cloud runs: call dword ptr [00C3BA08]). The program's own table of the addresses it has rewritten
// (.reloc) says which bytes these are. A program without the table is never moved: its bytes, and what is found, stay the same.
#pragma once
#include <windows.h>

namespace MeguLitFunctionStart {
// the byte belongs to an address the loader rewrote
inline bool InAddress(uintptr_t at)
{
  __try
  {
    MEMORY_BASIC_INFORMATION info = {};
    if (!VirtualQuery((void *)at, &info, sizeof(info)) || !info.AllocationBase)
      return false;
    const uintptr_t base = (uintptr_t)info.AllocationBase;
    auto dos = (const IMAGE_DOS_HEADER *)base;
    if (dos->e_magic != IMAGE_DOS_SIGNATURE || dos->e_lfanew <= 0 || dos->e_lfanew > 0x1000)
      return false;
    auto nt = (const IMAGE_NT_HEADERS *)(base + dos->e_lfanew);
    if (nt->Signature != IMAGE_NT_SIGNATURE || nt->OptionalHeader.Magic != IMAGE_NT_OPTIONAL_HDR_MAGIC || nt->OptionalHeader.NumberOfRvaAndSizes <= IMAGE_DIRECTORY_ENTRY_BASERELOC)
      return false;
    const IMAGE_DATA_DIRECTORY &table = nt->OptionalHeader.DataDirectory[IMAGE_DIRECTORY_ENTRY_BASERELOC];
    const DWORD size = nt->OptionalHeader.SizeOfImage, rva = (DWORD)(at - base);
    if (!table.VirtualAddress || table.VirtualAddress >= size || table.Size > size - table.VirtualAddress || at - base >= size)
      return false;
    for (DWORD i = 0; i + sizeof(IMAGE_BASE_RELOCATION) <= table.Size;)
    {
      auto block = (const IMAGE_BASE_RELOCATION *)(base + table.VirtualAddress + i);
      if (block->SizeOfBlock < sizeof(IMAGE_BASE_RELOCATION) || block->SizeOfBlock > table.Size - i)
        return false;
      if (rva >= block->VirtualAddress && rva - block->VirtualAddress < 0x1000 + 7) // the last address of a page may end in the next one
      {
        auto entry = (const WORD *)(block + 1);
        for (DWORD n = (block->SizeOfBlock - sizeof(IMAGE_BASE_RELOCATION)) / sizeof(WORD); n; n--, entry++)
        {
          const DWORD type = *entry >> 12, width = type == IMAGE_REL_BASED_HIGHLOW ? 4 : type == IMAGE_REL_BASED_DIR64 ? 8 : 0;
          if (rva - (block->VirtualAddress + (*entry & 0xfff)) < width) // unsigned: one that starts later is far too big
            return true;
        }
      }
      i += block->SizeOfBlock;
    }
  }
  __except (EXCEPTION_EXECUTE_HANDLER)
  {
  }
  return false;
}
} // namespace MeguLitFunctionStart
