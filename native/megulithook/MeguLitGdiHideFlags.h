// SPDX-License-Identifier: GPL-3.0-or-later
// MeguLit: per-engine switches of the GDI hide (MeguLitGdiHide.h), set by an engine's attach_function in the hook DLL.
// Kept apart from MeguLitGdiHide.h so an engine file can set one without the hook core's types. Every switch is off by
// default: the kernel rule applies to every engine that does not turn one on.
#pragma once
#include <atomic>
namespace MeguLitGdiHide
{
  // 2026-11-29 (たいせつなきみのために、ぼくにできるいちばんのこと, LunaHook's Ciel hook; 群友: 原文第二行没藏住): the engine draws the
  // line one character per TextOutA call at the game's text speed, so the second row of a long line is drawn more than
  // SingleCharWindow after the hook delivered the line and came out. On: a single character drawn later is still hidden
  // when it continues the line in order (the next character, the same one drawn again for its shadow, or the line
  // drawn again from its start).
  inline std::atomic<bool> CharsInOrder = false;
}
