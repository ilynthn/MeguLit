// SPDX-License-Identifier: GPL-3.0-or-later
// what BodyStream.h takes from the hook library
#pragma once
#include <cstdint>
#include <string>
struct hook_context { uintptr_t stack[8], rcx; };
struct TextBuffer { std::string text; void from(const std::string &s) { text = s; } };
struct HookParam { uintptr_t address = 0; unsigned type = 0; void (*text_fun)(hook_context *, HookParam *, TextBuffer *, uintptr_t *) = nullptr; };
enum { USING_STRING = 1, CODEC_UTF8 = 2, NO_CONTEXT = 4 };
static bool NewHook(const HookParam &, const char *) { return true; }
