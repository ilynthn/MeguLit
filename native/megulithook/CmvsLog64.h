// SPDX-License-Identifier: GPL-3.0-or-later
// The x64 dialogue hook stays exactly as supplied by LunaHook. Observe only
// the script object's immediate draw, and only after a measured log opt-in.
#pragma once
#include "CmvsLogSig64.h"
#include "CmvsMessage.h"

bool isPauseKeyPressed();

namespace CmvsLog64
{
  static uintptr_t DrawSite = 0, ReturnSite = 0;

  static void Draw(hook_context *ctx, HookParam *, TextBuffer *, uintptr_t *)
  {
    if (ctx->retaddr != ReturnSite || !host_connected || !commonsharedmem ||
        (commonsharedmem->fastskipignore && isPauseKeyPressed())) return;
    const LONG mode = InterlockedCompareExchange(&CmvsMessage::LogMode, 0, 0);
    if (mode)
      CmvsMessage::LogText(ctx, (const char *)ctx->rdx, ctx->rcx, ctx->rdi, mode);
  }

  static void Page(hook_context *ctx, bool release)
  {
    if (!CmvsMessage::LogOpen || !ctx->rcx) return;
    uintptr_t stack = 0;
    int cursor = 0, slot = -1;
    if (CmvsMessage::Peek(ctx->rcx + 0x14190, &stack, sizeof(stack)) && stack &&
        CmvsMessage::Peek(ctx->rcx + 0x14198, &cursor, sizeof(cursor)) && cursor >= 4 &&
        CmvsMessage::Peek(stack + cursor - 4, &slot, sizeof(slot)) && slot == CmvsMessage::History.object)
      CmvsMessage::ClearHistory(release);
  }
  static bool Observe(uintptr_t release, uintptr_t clear)
  {
    HookParam hp;
    hp.type = USING_STRING | NO_CONTEXT;
    hp.address = release;
    hp.text_fun = [](hook_context *ctx, HookParam *, TextBuffer *, uintptr_t *) { Page(ctx, true); };
    if (!NewHook(hp, "CMVSRelease")) return false;
    hp.address = clear;
    hp.text_fun = [](hook_context *ctx, HookParam *, TextBuffer *, uintptr_t *) { Page(ctx, false); };
    if (!NewHook(hp, "CMVSClear")) return false;
    hp.address = DrawSite;
    hp.text_fun = Draw;
    return NewHook(hp, "CMVSHistory");
  }

  static bool Locate(uintptr_t image, Sites &sites)
  {
    __try
    {
      auto dos = (const IMAGE_DOS_HEADER *)image;
      if (dos->e_magic != IMAGE_DOS_SIGNATURE || dos->e_lfanew <= 0) return false;
      auto nt = (const IMAGE_NT_HEADERS64 *)(image + dos->e_lfanew);
      if (nt->Signature != IMAGE_NT_SIGNATURE || nt->OptionalHeader.Magic != IMAGE_NT_OPTIONAL_HDR64_MAGIC)
        return false;
      auto section = IMAGE_FIRST_SECTION(nt);
      for (unsigned i = 0; i < nt->FileHeader.NumberOfSections; ++i)
      {
        if (!(section[i].Characteristics & IMAGE_SCN_MEM_EXECUTE)) continue;
        Rva lo = section[i].VirtualAddress, size = section[i].Misc.VirtualSize;
        if (lo >= nt->OptionalHeader.SizeOfImage || size > nt->OptionalHeader.SizeOfImage - lo) return false;
        return Find({(const unsigned char *)image, nt->OptionalHeader.SizeOfImage, 0, lo, lo + size}, sites);
      }
    }
    __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
    return false;
  }

  static void Arm()
  {
    Sites sites{};
    if (!Locate(processStartAddress, sites) || !CmvsMessage::ReadCanvas()) return;
    DrawSite = processStartAddress + sites.draw;
    ReturnSite = processStartAddress + sites.caller;
    CmvsMessage::ReleaseSite = processStartAddress + sites.release;
    CmvsMessage::ClearSite = processStartAddress + sites.clear;
    CmvsMessage::ObserveHistory = Observe;
    if (HANDLE watch = CreateThread(nullptr, 0, CmvsMessage::Watch, nullptr, 0, nullptr)) CloseHandle(watch);
  }
}
