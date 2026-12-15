// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
// Original MeguLit fixture, generated solely from the matcher's public patterns and
// invented offsets. No game file, dumped instructions or script text are used.
#include "../NitroDrawSig.h"
#include <array>

namespace NitroFixture {
// One synthetic segment at address zero. Call sites below are return addresses.
constexpr unsigned Branch = 0x20, Options = 0x60, Glyph = 0xb0, BlankTest = 0xe0;
constexpr unsigned Shadow = 0x35, Letter = 0x3d, Shadow2 = 0x45, Letter2 = 0x4d;
constexpr unsigned OptionShadow = Options + 5, OptionLetter = Options + 13;
using Image = std::array<unsigned char, 0x100>;

inline void Typewriter(Image &m, unsigned at) {
  const unsigned char test[] = {0x39, 0x5c, 0x24, 0x24, 0x0f, 0x85}; // cmp; jne to Options
  std::memcpy(m.data() + at, test, sizeof test);
  const std::uint32_t rel = Options - (at + 10);
  std::memcpy(m.data() + at + sizeof test, &rel, sizeof rel);
}

inline Image MakeImage() {
  Image m;
  m.fill(0x90);
  auto pattern = [&](unsigned at, const auto &bytes) {
    for (int b : bytes) m.at(at++) = b < 0 ? 0x55 : static_cast<unsigned char>(b);
  };
  pattern(Glyph, NitroDrawSig::Prologue);
  pattern(BlankTest, NitroDrawSig::Blank);
  Typewriter(m, Branch);
  for (unsigned ret : {0x05u, 0x0du, Shadow, Letter, Shadow2, Letter2, OptionShadow, OptionLetter, 0x85u, 0x8du}) {
    m[ret - 5] = 0xe8; // call rel32
    const std::uint32_t rel = Glyph - ret;
    std::memcpy(m.data() + ret - 4, &rel, sizeof rel);
  }
  return m;
}

inline NitroDrawSig::Result Match(const Image &m) {
  const NitroDrawSig::Seg segment{0, m.data(), m.size()};
  return NitroDrawSig::Find(&segment, 1);
}
}
