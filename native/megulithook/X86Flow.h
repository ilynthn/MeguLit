// SPDX-License-Identifier: GPL-3.0-or-later
// A small reader of compiler-made x86-32 code, the same algorithm as tools/engine-sigs/x86-flow.cjs: instruction lengths and
// operands, and one forward pass over a routine that follows where register values come from. It answers what a routine
// computes ([a]*[b]+[c], [a]-[b], [a]-1 ...) whatever compiler, register or spill slot was used, so a signature can ask for
// the computation and not for one build's bytes. Pure bytes, no hook types (selftest/nscriptertext.cpp).
//
// The pass goes through the routine in address order. A forward branch carries its state to the target, where only values
// all ways in agree on are kept; back edges are not followed (the values asked for are loaded and used inside one block).
#pragma once
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <map>

namespace X86Flow
{
  inline uint32_t U32(const uint8_t *p) { uint32_t v; memcpy(&v, p, 4); return v; }
  // op is 0x0fXX for the two-byte ones. abs: the operand is a plain [address]. mod, reg, rm, base, index -1: none.
  struct Insn { int n = 0, op = 0; bool w16 = false; int mod = -1, reg = -1, rm = -1; bool abs = false; int base = -1, index = -1, scale = 1; int32_t disp = 0, imm = 0; };
  inline bool In(int op, const int *list, size_t n) { for (size_t i = 0; i < n; i++) if (list[i] == op) return true; return false; }
  inline bool Decode(const uint8_t *b, size_t size, size_t i, Insn *out)
  {
    static const int modrm1[] = {0x62, 0x63, 0x69, 0x6b, 0x80, 0x81, 0x82, 0x83, 0xc0, 0xc1, 0xc4, 0xc5, 0xc6, 0xc7, 0xd0, 0xd1, 0xd2, 0xd3, 0xf6, 0xf7, 0xfe, 0xff};
    static const int plain2[] = {0x05, 0x0b, 0x31, 0x77, 0xa0, 0xa1, 0xa2, 0xa8, 0xa9}, imm2[] = {0x70, 0x71, 0x72, 0x73, 0xa4, 0xac, 0xba, 0xc2, 0xc4, 0xc5, 0xc6};
    const size_t s = i;
    Insn d;
    for (; i < size; i++)
    {
      const int c = b[i];
      if (c == 0x66) d.w16 = true;
      else if (!(c == 0xf2 || c == 0xf3 || c == 0xf0 || c == 0x64 || c == 0x65 || c == 0x26 || c == 0x2e || c == 0x36 || c == 0x3e)) break;
    }
    if (i >= size || i - s > 4) return false;
    int op = b[i++], imm = 0;
    bool modrm = false;
    const int wide = d.w16 ? 2 : 4;
    if (op == 0x0f)
    {
      if (i >= size) return false;
      const int c = b[i++];
      op = 0x0f00 | c;
      if (c >= 0x80 && c < 0x90) imm = 4;
      else if (!(In(c, plain2, sizeof plain2 / sizeof *plain2) || (c >= 0xc8 && c < 0xd0)))
      {
        modrm = true;
        if (c == 0x38) i++;
        else if (c == 0x3a) { i++; imm = 1; }
        else if (In(c, imm2, sizeof imm2 / sizeof *imm2)) imm = 1;
      }
    }
    else if (op < 0x40) { const int k = op & 7; if (k < 4) modrm = true; else if (k == 4) imm = 1; else if (k == 5) imm = wide; }
    else if (op < 0x62) {}
    else if (op == 0x68 || op == 0xa9 || (op >= 0xb8 && op < 0xc0)) imm = wide;
    else if (op == 0x6a || op == 0xa8 || (op >= 0x70 && op < 0x80) || (op >= 0xb0 && op < 0xb8) || op == 0xcd || op == 0xd4 || op == 0xd5 || (op >= 0xe0 && op < 0xe8) || op == 0xeb) imm = 1;
    else if (op == 0x9a || op == 0xea) imm = 6;
    else if ((op >= 0xa0 && op < 0xa4) || op == 0xe8 || op == 0xe9) imm = 4;
    else if (op == 0xc2 || op == 0xca) imm = 2;
    else if (op == 0xc8) imm = 3;
    else if ((op >= 0x84 && op < 0x90) || (op >= 0xd8 && op < 0xe0) || In(op, modrm1, sizeof modrm1 / sizeof *modrm1))
    {
      modrm = true;
      if (op == 0x69 || op == 0x81 || op == 0xc7) imm = wide;
      else if (op == 0x6b || op == 0x80 || op == 0x82 || op == 0x83 || op == 0xc0 || op == 0xc1 || op == 0xc6) imm = 1;
    }
    d.op = op;
    if (modrm)
    {
      if (i >= size) return false;
      const int m = b[i++];
      d.mod = m >> 6; d.reg = (m >> 3) & 7; d.rm = m & 7;
      if (d.mod != 3)
      {
        int width = d.mod == 1 ? 1 : d.mod == 2 ? 4 : 0;
        d.base = d.rm;
        if (d.rm == 4)
        {
          if (i >= size) return false;
          const int x = b[i++];
          d.base = x & 7; d.index = (x >> 3) & 7; d.scale = 1 << (x >> 6);
          if (d.index == 4) d.index = -1;
        }
        if (d.mod == 0 && d.base == 5) { width = 4; d.base = -1; d.abs = d.index < 0; }
        if (i + width > size) return false;
        d.disp = width == 1 ? (int8_t)b[i] : width == 4 ? (int32_t)U32(b + i) : 0;
        i += width;
      }
      if (op == 0xf6 && d.reg < 2) imm = 1;
      else if (op == 0xf7 && d.reg < 2) imm = wide;
    }
    if (i + imm > size) return false;
    if (op >= 0xa0 && op < 0xa4) { d.abs = true; d.disp = (int32_t)U32(b + i); }
    else d.imm = imm == 1 ? (int8_t)b[i] : imm == 2 ? b[i] | b[i + 1] << 8 : imm == 4 ? (int32_t)U32(b + i) : 0;
    d.n = (int)(i + imm - s);
    *out = d;
    return true;
  }
  // the branch of an instruction at i (calls are not branches): its target as an offset like i, which can be outside
  inline bool Branch(const Insn &d, size_t i, int64_t *to, bool *always)
  {
    const bool cond = (d.op >= 0x70 && d.op < 0x80) || (d.op >= 0xe0 && d.op < 0xe4) || (d.op >= 0x0f80 && d.op < 0x0f90);
    *always = d.op == 0xeb || d.op == 0xe9;
    if (!cond && !*always) return false;
    *to = (int64_t)i + d.n + d.imm;
    return true;
  }
  inline bool IsRet(const Insn &d) { return d.op == 0xc2 || d.op == 0xc3; }
  // the end of the routine at b[start]: after the first ret / jmp that no forward branch goes past, or at the padding after a
  // last call that does not return (a failed bounds check); 0 = not a routine
  inline size_t RoutineEnd(const uint8_t *b, size_t size, size_t start, size_t limit)
  {
    int64_t reach = (int64_t)start;
    for (size_t i = start; i < size && i < start + limit;)
    {
      Insn d;
      if (!Decode(b, size, i, &d)) return 0;
      if (d.op == 0xcc && (int64_t)i > reach) return i;
      int64_t to = -1; bool always = false;
      const bool j = Branch(d, i, &to, &always);
      if (j && to > reach && to < (int64_t)(start + limit)) reach = to;
      if ((IsRet(d) || (j && always) || (d.op == 0xff && d.reg == 4)) && (int64_t)i >= reach) return i + d.n;
      i += d.n;
    }
    return 0;
  }

  // Load [a]; Mul [a]*[b]; Pos [a]*[b]+[c]; Sub [a]-[b]; Dec [a]-1; Tri [a]*3; Stride [a]*24+7 (a 24-bit row); Scale ?*[a] and
  // Grid ?*[a]+[b], where ? is the int an argument points at (c: which argument) or unknown (c 0); At: that int itself (a);
  // Ecx, Edx: the entry values; Arg: an argument on the stack (a: 4 for the first)
  enum Kind { None, Load, Mul, Pos, Sub, Dec, Tri, Stride, Scale, Grid, At, Ecx, Edx, Arg };
  struct Val
  {
    int k = None; uint32_t a = 0, b = 0, c = 0;
    bool operator==(const Val &o) const { return k == o.k && a == o.a && b == o.b && c == o.c; }
    bool Pointer() const { return k >= Ecx; }
    uint32_t Source() const { return k == Arg ? a : k == Ecx ? 1 : 2; } // which argument a pointer is: its offset on the stack, 1 for ecx, 2 for edx
  };
  inline Val Plus(Val x, Val y)
  {
    if (y.k != Load) { const Val t = x; x = y; y = t; }
    if (y.k != Load) return {};
    if (x.k == Mul) return {Pos, x.a, x.b, y.a};
    if (x.k == Scale) return {Grid, x.a, y.a, x.c};
    return {};
  }
  inline Val Times(Val x, Val y)
  {
    if (x.k != Load) { const Val t = x; x = y; y = t; }
    if (x.k != Load) return {};
    if (y.k == Load) return {Mul, x.a < y.a ? x.a : y.a, x.a < y.a ? y.a : x.a, 0};
    return {Scale, x.a, 0, y.k == At ? y.a : 0};
  }
  inline Val Minus(Val x, Val y) { return x.k == Load && y.k == Load ? Val{Sub, x.a, y.a, 0} : Val{}; }

  // Value: a value made (v). Byte: a byte read through a pointer (v). Zero: a global (g) tested against zero, the branch taken
  // when it is not goes to `to`. Stored: v stored in the global g by the instruction before `next`.
  enum EventKind { Value, Byte, Zero, Stored };
  struct Event { EventKind t; size_t at; Val v; uint32_t g; int64_t to; size_t next; };

  struct State { Val r[8]; std::map<int, Val> slots; int esp = -1; };
  // instructions that leave the flags alone (a compiler puts them between a test and its branch)
  inline bool Flagless(int op)
  {
    return op == 0x8b || op == 0x89 || op == 0x8a || op == 0x88 || op == 0x8d || op == 0xc7 || op == 0xc6 || (op >= 0xa0 && op < 0xa4) || (op >= 0x50 && op < 0x60) ||
           (op >= 0xb0 && op < 0xc0) || op == 0x68 || op == 0x6a || op == 0x90 || op == 0x0fb6 || op == 0x0fbe;
  }
  // -> false when the routine holds something that is no instruction
  template <class On> inline bool Flow(const uint8_t *b, size_t size, size_t start, size_t end, On &&on)
  {
    // xchg and the two-byte instructions that write their r/m operand (bts btr btc shld shrd cmpxchg xadd)
    static const int writesRm[] = {0x86, 0x87, 0x0fa4, 0x0fa5, 0x0fab, 0x0fac, 0x0fad, 0x0fb0, 0x0fb1, 0x0fb3, 0x0fba, 0x0fbb, 0x0fc0, 0x0fc1};
    static const int eights[] = {0x80, 0x86, 0x88, 0xc0, 0xc6, 0xd0, 0xd2, 0xf6, 0xfe};
    const bool framed = start + 3 <= size && b[start] == 0x55 && b[start + 1] == 0x8b && b[start + 2] == 0xec;
    // slots: what the routine keeps on its stack, by the distance from its return address; esp: how reach below it esp is, -1
    // unknown (after a call, or an aligned stack). Both compilers' frames reach the same slots through ebp or esp.
    State s; s.esp = 0; s.r[1].k = Ecx; s.r[2].k = Edx;
    bool live = true; uint32_t tested = 0;
    std::map<size_t, State> waiting;
    auto carry = [&](size_t to) {
      auto it = waiting.find(to);
      if (it == waiting.end()) { waiting.emplace(to, s); return; }
      State &old = it->second;
      if (old.esp < 0) old.esp = s.esp;
      for (int k = 0; k < 8; k++) if (!(old.r[k] == s.r[k])) old.r[k] = {};
      for (auto e = old.slots.begin(); e != old.slots.end();)
      {
        auto now = s.slots.find(e->first);
        const Val v = now == s.slots.end() ? Val{} : now->second;
        if (e->second == v) ++e; else e = old.slots.erase(e);
      }
    };
    for (size_t i = start; i < end;)
    {
      auto w = waiting.find(i);
      if (w != waiting.end()) { if (live) carry(i); s = w->second; waiting.erase(w); live = true; tested = 0; }
      else if (!live) { s = State(); live = true; tested = 0; }
      Insn d;
      if (!Decode(b, size, i, &d)) return false;
      const size_t next = i + d.n;
      const int op = d.op;
      const bool local = d.mod >= 0 && d.mod < 3 && d.index < 0 && ((framed && d.base == 5 && d.mod > 0) || (d.base == 4 && s.esp >= 0));
      const int slot = local ? (d.base == 5 ? d.disp - 4 : d.disp - s.esp) : 0;
      const bool deref = d.mod >= 0 && d.mod < 3 && d.base >= 0 && d.index < 0 && s.r[d.base].Pointer();
      auto rm = [&]() -> Val { // the value of the r/m operand (32-bit)
        if (d.w16) return {};
        if (d.mod == 3) return s.r[d.rm];
        if (d.abs) return {Load, (uint32_t)d.disp, 0, 0};
        if (local)
        {
          auto e = s.slots.find(slot);
          if (e != s.slots.end()) return e->second;
          return slot >= 4 && !(slot & 3) ? Val{Arg, (uint32_t)slot, 0, 0} : Val{};
        }
        return deref && !d.disp ? Val{At, s.r[d.base].Source(), 0, 0} : Val{};
      };
      auto set = [&](int k, Val v) { s.r[k] = v; if (k == 4) s.esp = -1; if (v.k > Load && v.k < At) on(Event{Value, i, v, 0, 0, 0}); };
      auto store = [&](Val v) { if (local) s.slots[slot] = v; };
      const uint32_t wasTested = tested;
      tested = Flagless(op) ? wasTested : 0;
      int64_t to = 0; bool always = false;
      if (Branch(d, i, &to, &always))
      {
        if (wasTested && (op == 0x75 || op == 0x0f85)) on(Event{Zero, i, {}, wasTested, to, 0});
        if (to > (int64_t)i && to < (int64_t)end) carry((size_t)to);
        if (always) live = false;
      }
      else if (IsRet(d) || (op == 0xff && d.reg == 4)) live = false;
      else if (op == 0xe8 || (op == 0xff && d.reg == 2)) { s.r[0] = s.r[1] = s.r[2] = {}; s.esp = -1; }
      else if (op == 0x8b) set(d.reg, rm());
      else if (op == 0xa1) set(0, d.w16 ? Val{} : Val{Load, (uint32_t)d.disp, 0, 0});
      else if (op == 0x89 || op == 0xa3)
      {
        const Val v = d.w16 ? Val{} : s.r[op == 0xa3 ? 0 : d.reg];
        if (d.abs) on(Event{Stored, i, v, (uint32_t)d.disp, 0, next}); else if (d.mod == 3) set(d.rm, v); else store(v);
      }
      else if (op == 0x8d && d.reg == 4 && d.base == 4 && d.index < 0) { if (s.esp >= 0) s.esp -= d.disp; } // also the padding lea esp,[esp]
      else if (op == 0x8d)
      {
        const Val x = d.base >= 0 ? s.r[d.base] : Val{}, y = d.index >= 0 ? s.r[d.index] : Val{};
        Val v;
        if (x.k == Load && x == y && d.scale == 2 && !d.disp) v = {Tri, x.a, 0, 0};
        else if (d.base < 0 && y.k == Tri && d.scale == 8 && d.disp == 7) v = {Stride, y.a, 0, 0};
        else if (x.k && y.k && d.scale == 1 && !d.disp) v = Plus(x, y);
        else if (d.index < 0 && x.k == Load && d.disp == -1) v = {Dec, x.a, 0, 0};
        else if (d.index < 0 && !d.disp) v = x;
        set(d.reg, v);
      }
      else if (op == 0x0faf) set(d.reg, Times(s.r[d.reg], rm()));
      else if (op == 0x03) set(d.reg, Plus(s.r[d.reg], rm()));
      else if (op == 0x01) { const Val v = Plus(s.r[d.reg], rm()); if (d.mod == 3) set(d.rm, v); else store(v); }
      else if (op == 0x2b) set(d.reg, Minus(s.r[d.reg], rm()));
      else if (op == 0x29 && d.mod == 3) set(d.rm, Minus(s.r[d.rm], s.r[d.reg]));
      else if (op >= 0x48 && op < 0x50) set(op & 7, s.r[op & 7].k == Load ? Val{Dec, s.r[op & 7].a, 0, 0} : Val{});
      else if (op == 0x8a || op == 0x0fb6 || op == 0x0fbe) { if (deref) on(Event{Byte, i, s.r[d.base], 0, 0, 0}); set(op == 0x8a ? d.reg & 3 : d.reg, {}); }
      else if (op == 0x39 || op == 0x3b) // against a register: the compilers keep zero in one
      {
        const Val x = rm(), y = s.r[d.reg];
        if (x.k == Load && !y.k) tested = x.a; else if (y.k == Load && !x.k) tested = y.a;
      }
      else if (op == 0x83 && d.reg == 7) { const Val x = rm(); if (x.k == Load && !d.imm) tested = x.a; }
      else if (op == 0x85) { const Val x = rm(); if (d.mod == 3 && d.reg == d.rm && x.k == Load) tested = x.a; }
      else if ((op == 0x81 && d.reg == 7) || (op == 0x80 && d.reg == 7) || op == 0x38 || op == 0x3a || op == 0x3c || op == 0x3d || op == 0x84 || op == 0xa8 || op == 0xa9 || ((op == 0xf6 || op == 0xf7) && d.reg < 2) || op == 0x90) {}
      else if (op == 0x68 || op == 0x6a || (op >= 0x50 && op < 0x58) || (op == 0xff && d.reg == 6))
      {
        if (s.esp >= 0) { s.esp += 4; s.slots[-s.esp] = op >= 0x50 && op < 0x58 ? s.r[op & 7] : Val{}; }
        if (op == 0xff) tested = wasTested;
      }
      else if ((op == 0x81 || op == 0x83) && d.mod == 3 && d.rm == 4 && (d.reg == 5 || d.reg == 0 || d.reg == 4))
      {
        if (s.esp >= 0) s.esp = d.reg == 4 ? -1 : s.esp + (d.reg == 5 ? d.imm : -d.imm);
      }
      // everything else only ends values: the registers it can write
      else if (op >= 0x58 && op < 0x60) { if (s.esp >= 0) s.esp -= 4; set(op & 7, {}); }
      else if (op >= 0x40 && op < 0x48) set(op & 7, {});
      else if (op >= 0xb0 && op < 0xc0) set(op >= 0xb8 ? op & 7 : op & 3, {});
      else if (op == 0x99) s.r[2] = {};
      else if (op == 0x98) s.r[0] = {};
      else if (op == 0xae) { if (s.r[7].Pointer()) on(Event{Byte, i, s.r[7], 0, 0, 0}); s.r[0] = s.r[1] = s.r[7] = {}; }
      else if (op >= 0xa4 && op < 0xb0) s.r[0] = s.r[1] = s.r[6] = s.r[7] = {};
      else if (op == 0x61 || op == 0xc9 || op == 0x0fa2) s = State();
      else if ((op == 0xf6 || op == 0xf7) && d.reg >= 4) s.r[0] = s.r[2] = {};
      else if (op >= 0xd8 && op < 0xe0) { if (op == 0xdf) s.r[0] = {}; }
      else if (d.mod >= 0)
      {
        const bool eight = op < 0x40 ? !(op & 1) : In(op, eights, sizeof eights / sizeof *eights) || (op >= 0x0f90 && op < 0x0fa0);
        // which operand it writes: the register one for op r,r/m and most two-byte ones, both for xchg
        const bool toReg = op < 0x40 ? (op & 7) > 1 : op == 0x69 || op == 0x6b || op == 0x86 || op == 0x87 || (op >= 0x0f00 && !(op >= 0x0f90 && op < 0x0fa0));
        if (!toReg || In(op, writesRm, sizeof writesRm / sizeof *writesRm)) { if (d.mod == 3) set(eight ? d.rm & 3 : d.rm, {}); else store({}); }
        if (toReg) set(eight && op < 0x100 ? d.reg & 3 : d.reg, {});
      }
      else if (op < 0x40 && ((op & 7) == 4 || (op & 7) == 5)) s.r[0] = {};
      i = next;
    }
    return true;
  }
  // an inline hook of 5 bytes fits at b[at]: whole instructions of the routine, no branch of it lands inside them
  inline bool Hookable(const uint8_t *b, size_t size, size_t start, size_t end, size_t at)
  {
    Insn d; size_t covered = 0;
    for (size_t i = at; covered < 5;) { if (!Decode(b, size, i, &d) || i + d.n > end) return false; covered += d.n; i += d.n; }
    bool seen = false;
    for (size_t i = start; i < end;)
    {
      if (!Decode(b, size, i, &d)) return false;
      if (i == at) seen = true;
      int64_t to = 0; bool always = false;
      if (Branch(d, i, &to, &always) && to > (int64_t)at && to < (int64_t)(at + covered)) return false;
      i += d.n;
    }
    return seen;
  }
}
