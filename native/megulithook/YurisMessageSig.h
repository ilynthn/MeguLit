// SPDX-License-Identifier: GPL-3.0-or-later
// YU-RIS message write-back signature (docs/engine-yuris-embed.md): the two script instructions that build a message.
// The engine keeps one handler per YSTB instruction (a table filled with `mov dword [table+4*op], handler`). Two of them:
//   WORD        appends one raw text argument to the message buffer and, per character, its size code ('1' / '2') and the
//               current text attributes to parallel arrays:
//                 push ..; sub esp, n                        the prologue
//                 mov eax, <op>; call <evaluate arguments>; movsx eax, al; test eax, eax; jne <fail>
//               tail:
//                 mov L, [lenGlobal]; mov edx, [ctxGlobal]; mov eax, [edx+lenOff]; lea ecx, [eax+L-1]
//                 cmp ecx, 0x1ffe; jge <too long>
//                 mov S, [scriptGlobal]; mov S, [S+resOff]; add S, [offGlobal]
//                 mov edx, [edx+textOff]; add edx, eax; push L; push S; push edx; call [memcpy]; add esp, 0xc
//   RETURNCODE  ends the message: appends the 'E' size code and marks the message ready for the script's text routine:
//                 mov c, [ctx+countOff]; lea n, [c+1]; mov [ctx+countOff], n; mov s, [ctx+sizesOff]; mov byte [c+s], 'E'
//                 mov r, [scriptGlobal]; mov byte [r+9], 1; mov eax, -1; pop; ret
// Both must be handlers of that table and share the message context global. Pure byte matching, no Windows calls, so the
// self-test (selftest/yurismessage.cpp) runs it on snippets of the known builds; tools/engine-sigs/yuris-message.cjs is the
// same matcher in JavaScript and both must agree. All addresses in a Hit are offsets into the scanned bytes unless noted.
#pragma once
#include <cstdint>
#include <cstddef>
#include <cstring>
namespace YurisMessageSig {
struct Hit {
  size_t wordEntry, wordTail, returnEntry; // offsets into the scanned bytes
  int prologue;                            // bytes of WORD's prologue (wordEntry .. the `mov eax, <op>`)
  std::uint32_t op;                        // WORD's instruction number in this build
  std::uint32_t lenGlobal, ctxGlobal, scriptGlobal, offGlobal; // absolute addresses as the code names them
  std::uint32_t resOff;                    // [scriptGlobal]+resOff = the running scene's argument data
  int textOff, lenOff, sizesOff, countOff; // fields of the message context
};
inline std::uint32_t U32(const unsigned char *b) { return (std::uint32_t)b[0] | (std::uint32_t)b[1] << 8 | (std::uint32_t)b[2] << 16 | (std::uint32_t)b[3] << 24; }
// `va` = the virtual address of b[0]; a handler is an address inside [va, va+n) the code stores with `mov dword [abs], imm32`
inline bool Handler(const unsigned char *b, size_t n, std::uint32_t va, size_t at) {
  std::uint32_t want = va + (std::uint32_t)at;
  for (size_t i = 0; i + 10 <= n; i++)
    if (b[i] == 0xc7 && b[i + 1] == 0x05 && U32(b + i + 6) == want) return true;
  return false;
}
// the nearest handler at or before `site`, at most `span` bytes back; (size_t)-1 = none
inline size_t EntryBefore(const unsigned char *b, size_t n, std::uint32_t va, size_t site, size_t span) {
  for (size_t back = 0; back < span && back <= site; back++) {
    size_t at = site - back;
    if (b[at] >= 0x50 && b[at] <= 0x57 && Handler(b, n, va, at)) return at;
  }
  return (size_t)-1;
}
inline bool Word(const unsigned char *b, size_t n, std::uint32_t va, size_t i, Hit *h) {
  static const unsigned char cmp[] = {0x81, 0xf9, 0xfe, 0x1f, 0x00, 0x00, 0x0f, 0x8d};
  if (i < 0x40 || i + 0x40 > n || std::memcmp(b + i, cmp, sizeof cmp)) return false;
  if (b[i - 0x13] != 0x8b || (b[i - 0x12] & 0xc7) != 0x05) return false;
  unsigned lenReg = (b[i - 0x12] >> 3) & 7;
  if (b[i - 0xd] != 0x8b || b[i - 0xc] != 0x15 || b[i - 7] != 0x8b || b[i - 6] != 0x42) return false;
  if (b[i - 4] != 0x8d || b[i - 3] != 0x4c || b[i - 2] != (lenReg << 3) || b[i - 1] != 0xff) return false;
  size_t p = i + 12;
  if (b[p] != 0x8b || (b[p + 1] & 0xc7) != 0x05) return false;
  unsigned srcReg = (b[p + 1] >> 3) & 7; std::uint32_t scriptGlobal = U32(b + p + 2); p += 6;
  if (b[p] != 0x8b || ((b[p + 1] >> 3) & 7) != srcReg || (b[p + 1] & 7) != srcReg) return false;
  std::uint32_t resOff;
  if (b[p + 1] >> 6 == 2) { resOff = U32(b + p + 2); p += 6; }
  else if (b[p + 1] >> 6 == 1) { resOff = b[p + 2]; p += 3; }
  else return false;
  if (b[p] != 0x03 || b[p + 1] != (0x05 | srcReg << 3)) return false;
  std::uint32_t offGlobal = U32(b + p + 2); p += 6;
  if (b[p] != 0x8b || b[p + 1] != 0x52 || b[p + 3] != 0x03 || b[p + 4] != 0xd0) return false;
  int textOff = b[p + 2]; p += 5;
  if (b[p] != 0x50 + lenReg || b[p + 1] != 0x50 + srcReg || b[p + 2] != 0x52 || b[p + 3] != 0xff || b[p + 4] != 0x15) return false;
  if (b[p + 9] != 0x83 || b[p + 10] != 0xc4 || b[p + 11] != 0x0c) return false;
  size_t tail = i - 0x13;
  // mov eax, <op>; call rel32; movsx eax, al; test eax, eax; jne rel32
  if (b[tail - 21] != 0xb8 || b[tail - 16] != 0xe8 || b[tail - 11] != 0x0f || b[tail - 10] != 0xbe || b[tail - 9] != 0xc0 ||
      b[tail - 8] != 0x85 || b[tail - 7] != 0xc0 || b[tail - 6] != 0x0f || b[tail - 5] != 0x85) return false;
  size_t entry = EntryBefore(b, n, va, tail - 22, 12);
  if (entry == (size_t)-1) return false;
  // the prologue is pushes and one `sub esp, imm8`: nothing position dependent, so it can run from a copy
  size_t q = entry; bool sub = false;
  while (q < tail - 21) {
    if (b[q] >= 0x50 && b[q] <= 0x57) q++;
    else if (b[q] == 0x83 && b[q + 1] == 0xec && !sub) { q += 3; sub = true; }
    else return false;
  }
  if (q != tail - 21) return false;
  h->wordEntry = entry; h->wordTail = tail; h->prologue = (int)(tail - 21 - entry); h->op = U32(b + tail - 20);
  h->lenGlobal = U32(b + i - 0x11); h->ctxGlobal = U32(b + i - 0xb); h->lenOff = b[i - 5];
  h->scriptGlobal = scriptGlobal; h->resOff = resOff; h->offGlobal = offGlobal; h->textOff = textOff;
  return true;
}
// the 'E' store of RETURNCODE at b[i] (the first of its 15 bytes of count / sizes loads)
inline bool Return(const unsigned char *b, size_t n, std::uint32_t va, size_t i, Hit *h) {
  if (i + 40 > n) return false;
  if (b[i] != 0x8b || b[i + 3] != 0x8d || b[i + 5] != 0x01 || b[i + 6] != 0x89 || b[i + 9] != 0x8b) return false;
  if (b[i + 2] != b[i + 8] || b[i + 12] != 0xc6 || b[i + 13] != 0x04 || (b[i + 14] != 0x01 && b[i + 14] != 0x02) || b[i + 15] != 0x45) return false;
  size_t p = i + 16;
  if (b[p] == 0x8b && b[p + 1] == 0x35 && b[p + 6] == 0xc6 && b[p + 7] == 0x46 && b[p + 8] == 0x09 && b[p + 9] == 0x01) p += 10;
  else if (b[p] == 0xa1 && b[p + 5] == 0x88 && b[p + 6] == 0x48 && b[p + 7] == 0x09) p += 8;
  else return false;
  if (b[p] != 0xb8 || U32(b + p + 1) != 0xffffffff || b[p + 5] < 0x58 || b[p + 5] > 0x5f || b[p + 6] != 0xc3) return false;
  size_t entry = EntryBefore(b, n, va, i, 0x100);
  if (entry == (size_t)-1) return false;
  h->returnEntry = entry; h->countOff = b[i + 2]; h->sizesOff = b[i + 11];
  return true;
}
// the message context global is read inside RETURNCODE too
inline bool Shares(const unsigned char *b, size_t from, size_t to, std::uint32_t global) {
  for (size_t i = from; i + 4 <= to; i++) if (U32(b + i) == global) return true;
  return false;
}
// true when the bytes hold exactly one WORD handler and one RETURNCODE handler of the same message context
inline bool Find(const unsigned char *b, size_t n, std::uint32_t va, Hit *out, int *words = nullptr, int *returns = nullptr) {
  Hit w{}, r{}; int nw = 0, nr = 0; size_t storeE = 0;
  for (size_t i = 0x40; i + 0x40 < n; i++) {
    if (b[i] == 0x81 && b[i + 1] == 0xf9) { Hit h{}; if (Word(b, n, va, i, &h)) { w = h; nw++; } }
    else if (b[i] == 0x8b && b[i + 3] == 0x8d && b[i + 15] == 0x45) { Hit h{}; if (Return(b, n, va, i, &h)) { r = h; nr++; storeE = i; } }
  }
  if (words) *words = nw;
  if (returns) *returns = nr;
  if (nw != 1 || nr != 1 || !Shares(b, r.returnEntry, storeE, w.ctxGlobal)) return false;
  w.returnEntry = r.returnEntry; w.countOff = r.countOff; w.sizesOff = r.sizesOff;
  *out = w;
  return true;
}
// SJIS: a lead byte takes the next byte with it
inline int CharBytes(unsigned char c) { return (c >= 0x81 && c <= 0x9f) || (c >= 0xe0 && c <= 0xfc) ? 2 : 1; }
}
// The call instruction (GOSUB) and its evaluated arguments: where the script hands a choice its option texts
// (GOSUB #="ES.SEL.SET" PSTR1="…" PSTR2="…"). After the handler has evaluated its arguments
//   push ..; sub esp, n; mov eax, <op>; call <evaluate arguments>; movsx eax, al; test eax, eax; jne <fail>      <- `after`
// one byte per parameter id says which evaluated value it got (0 = not given): the table T holds id 0 (the label) and the
// integers 1..N, T+N the floats, T+2N the strings (N = 10, or 16 from 0.5xx on), and a string value is valueTable[that byte]:
//   movzx r, byte [i+T] … movzx r, byte [i+T+N] … movzx r, byte [i+T+2N] … mov r, [r*4+valueTable]; call <copy string>
// RETURN is the one other handler that reads the same tables, one id lower (it has no label): exactly these two are wanted.
namespace YurisCallSig {
struct Hit { size_t entry, after; std::uint32_t op, typeTable, valueTable; int params; std::uint32_t intTable; };
inline std::uint32_t U32(const unsigned char *b) { return YurisMessageSig::U32(b); }
// GOSUB's integer parameters are 64-bit, read as two halves at the same index. Optional:
// only the role layers need them. Ambiguous readers leave choices and page events intact.
inline std::uint32_t Integers(const unsigned char *b, size_t at, size_t to, std::uint32_t strings) {
  unsigned index = (b[at + 2] >> 3) & 7;
  std::uint32_t table = 0;
  for (size_t i = at + 7; i + 14 <= to && i < at + 0x40; i++) {
    if (b[i] != 0x8b || (b[i + 1] & 0xc7) != 4 || b[i + 2] != (0xc5 | (index << 3)) ||
        b[i + 7] != 0x8b || (b[i + 8] & 0xc7) != 4 || b[i + 9] != b[i + 2]) continue;
    std::uint32_t lo = U32(b + i + 3);
    if (!lo || lo >= strings || strings - lo < 8 * 32 || strings - lo > 0x4000 || U32(b + i + 10) != lo + 4) continue;
    if (table && table != lo) return 0;
    table = lo;
  }
  return table;
}
// the tables read by the code in b[from, to)
inline bool Tables(const unsigned char *b, size_t from, size_t to, Hit *h) {
  struct Access { std::uint32_t disp; size_t at; };
  Access seen[96]; int count = 0;
  for (size_t i = from; i + 7 <= to && count < 96; i++)
    if (b[i] == 0x0f && b[i + 1] == 0xb6 && (b[i + 2] & 0xc0) == 0x80 && (b[i + 2] & 7) != 4) seen[count++] = Access{U32(b + i + 3), i};
  auto has = [&](std::uint32_t d) { for (int k = 0; k < count; k++) if (seen[k].disp == d) return true; return false; };
  for (int a = 0; a < count; a++)
    for (int n = 10; n <= 16; n += 6) {
      std::uint32_t d = seen[a].disp;
      if (!has(d + n) || !has(d + 2 * n)) continue;
      for (int s = 0; s < count; s++) {
        if (seen[s].disp != d + 2 * n) continue;
        for (size_t i = seen[s].at; i + 8 <= to && i < seen[s].at + 0x60; i++) {
          unsigned sib = b[i + 2];
          // mov r, [r*4 + valueTable]; call
          if (b[i] == 0x8b && (b[i + 1] & 0xc7) == 0x04 && (sib & 0xc7) == 0x85 && b[i + 7] == 0xe8) {
            h->typeTable = d; h->params = n; h->valueTable = U32(b + i + 3);
            h->intTable = 0;
            for (int k = 0; k < count; k++) if (seen[k].disp == d) {
              std::uint32_t table = Integers(b, seen[k].at, to, h->valueTable);
              if (table && h->intTable && table != h->intTable) { h->intTable = 0; break; }
              if (table) h->intTable = table;
            }
            return true;
          }
        }
      }
    }
  return false;
}
// the handler at b[entry]: its preamble, then the tables within `span` bytes
inline bool Handler(const unsigned char *b, size_t n, size_t entry, size_t span, Hit *h) {
  size_t q = entry; bool sub = false;
  while (q + 21 < n && q < entry + 12) {
    if (b[q] >= 0x50 && b[q] <= 0x57) q++;
    else if (b[q] == 0x83 && b[q + 1] == 0xec && !sub) { q += 3; sub = true; }
    else break;
  }
  if (q + 21 >= n || b[q] != 0xb8 || b[q + 5] != 0xe8 || b[q + 10] != 0x0f || b[q + 11] != 0xbe || b[q + 12] != 0xc0 || b[q + 13] != 0x85 ||
      b[q + 14] != 0xc0 || b[q + 15] != 0x0f || b[q + 16] != 0x85) return false;
  size_t to = entry + span < n ? entry + span : n;
  if (!Tables(b, q + 21, to, h)) return false;
  h->entry = entry; h->after = q + 21; h->op = U32(b + q + 1);
  return true;
}
// true when exactly two handlers of the instruction table read these tables, one id apart: the higher one is the call
inline bool Find(const unsigned char *b, size_t n, std::uint32_t va, Hit *out, int *found = nullptr) {
  Hit hits[4]; int count = 0;
  for (size_t i = 0; i + 10 <= n; i++) {
    if (b[i] != 0xc7 || b[i + 1] != 0x05) continue;
    std::uint32_t v = U32(b + i + 6);
    if (v < va || v >= va + n) continue;
    size_t entry = v - va; bool known = false;
    for (int k = 0; k < count && k < 4; k++) known |= hits[k].entry == entry;
    Hit h{};
    if (known || !Handler(b, n, entry, 0x400, &h)) continue;
    if (count < 4) hits[count] = h;
    count++;
  }
  if (found) *found = count;
  if (count != 2 || hits[0].valueTable != hits[1].valueTable || hits[0].params != hits[1].params) return false;
  const Hit &call = hits[0].typeTable > hits[1].typeTable ? hits[0] : hits[1], &ret = hits[0].typeTable > hits[1].typeTable ? hits[1] : hits[0];
  if (call.typeTable != ret.typeTable + 1) return false;
  *out = call;
  if (call.intTable != ret.intTable) out->intTable = 0;
  return true;
}
}
