// SPDX-License-Identifier: GPL-3.0-or-later
// stand-ins of the hook library for the observers with a text stream of their own (BodyStream.h): what they log and say is kept
#pragma once
#include <windows.h>
#include <cstdarg>
#include <cstdint>
#include <cstdio>
#include <string>
#include <vector>
static std::vector<std::string> Logs;
namespace Msg { static void Log(const char *f, ...) { char b[1200]; va_list a; va_start(a, f); vsnprintf(b, sizeof b, f, a); va_end(a); Logs.push_back(b); } }
static bool host_connected = true;
struct hook_context { uintptr_t stack[8], rcx; };
struct TextBuffer { std::string text; void from(const std::string &s) { text = s; } };
struct HookParam { uintptr_t address = 0; unsigned type = 0; void (*text_fun)(hook_context *, HookParam *, TextBuffer *, uintptr_t *) = nullptr; };
enum { USING_STRING = 1, CODEC_UTF8 = 2, NO_CONTEXT = 4 };
static bool NewHook(const HookParam &, const char *) { return true; }
static int Failures = 0, Checks = 0;
static void Check(bool ok, const char *s) { Checks++; printf("%s %s\n", ok ? "PASS" : "FAIL", s); if (!ok) Failures++; }
static bool Logged(const char *a, const char *b = "") { for (const std::string &l : Logs) if (l.find(a) != std::string::npos && l.find(b) != std::string::npos) return true; return false; }
static int Result() { if (Failures) for (const std::string &l : Logs) printf("  log %s\n", l.c_str()); printf("%d checks, %d failure(s)\n", Checks, Failures); return Failures ? 1 : 0; }
