// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
/* YU-RIS: a name plate that is a picture (女装山脈 0.450: es.NameSet loads cgsys\name\<name>.png into the layer _NAMETMP with
   CG "_NAMETMP" ... 29=<file> and pastes it into the name window). The glyph loop never sees it, so the hide cannot blank
   it there. With the version's data in the control file (draw.engineTable, one line)
     #table yuris nameCg=<CG instruction number> nameLayer=<layer> nameFile=<argument number of the file>
                  nameAt=<x>,<y> nameSize=<px> canvas=<w>,<h>
   the CG instruction that loads the picture is told "no file" once its arguments are evaluated (the argument's slot in the
   type table is cleared; the table is filled again for every instruction), so the layer is made without the picture and
   the plate stays empty. The name is handed to the reader as an engine text row (core/engine-text-rows.cjs):
     ToMe_ENGINE_TEXT engine=yuris ev=text role=name id=name x= y= size= canvas=<w>x<h> hidden=1 text=<UTF-8>
   centred on nameAt like the game centres the picture. Legacy tables follow the current line. With nameMode=separate,
   the name grant and a matching speaker and file are required.
   Pure: no hooks here, native/megulithook/selftest/yurismessage.cpp runs the same code. */
#include <windows.h>
#include <cstdint>
#include <cstring>
#include <cstdlib>
#include <string>

namespace YurisNamePlate {
struct Config { bool on = false, separate = false; unsigned op = 0, file = 0; char layer[32] = {0}; int x = 0, y = 0, size = 0, w = 0, h = 0; };

static bool Pair(const std::string &v, int *a, int *b) {
  size_t comma = v.find(','); if (comma == std::string::npos || !comma || comma + 1 >= v.size()) return false;
  for (size_t i = 0; i < v.size(); i++) if (i != comma && (v[i] < '0' || v[i] > '9')) return false;
  *a = atoi(v.substr(0, comma).c_str()); *b = atoi(v.substr(comma + 1).c_str()); return true;
}
static bool Number(const std::string &v, int lo, int hi, int *out) {
  if (v.empty() || v.size() > 6) return false;
  for (char c : v) if (c < '0' || c > '9') return false;
  int n = atoi(v.c_str()); if (n < lo || n > hi) return false; *out = n; return true;
}
// one "#table yuris ..." line (ASCII): every field or nothing
static bool Parse(const std::string &line, Config *c) {
  Config out; int fields = 0;
  if (line.compare(0, 13, "#table yuris ")) return false;
  for (size_t begin = 13; begin < line.size();) {
    while (begin < line.size() && line[begin] == ' ') begin++;
    size_t end = line.find(' ', begin); if (end == std::string::npos) end = line.size();
    std::string token = line.substr(begin, end - begin); begin = end;
    size_t eq = token.find('='); if (eq == std::string::npos) continue;
    std::string k = token.substr(0, eq), v = token.substr(eq + 1); int n = 0;
    if (k == "nameMode") { if (v != "separate") return false; out.separate = true; }
    else if (k == "nameCg") { if (!Number(v, 0, 255, &n)) return false; out.op = (unsigned)n; fields |= 1; }
    else if (k == "nameFile") { if (!Number(v, 1, 255, &n)) return false; out.file = (unsigned)n; fields |= 2; }
    else if (k == "nameLayer") {
      if (v.empty() || v.size() >= sizeof out.layer) return false;
      for (char ch : v) if (!(ch == '_' || ch == '.' || ch == '-' || (ch >= '0' && ch <= '9') || (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z'))) return false;
      memcpy(out.layer, v.c_str(), v.size() + 1); fields |= 4;
    }
    else if (k == "nameAt") { if (!Pair(v, &out.x, &out.y)) return false; fields |= 8; }
    else if (k == "nameSize") { if (!Number(v, 8, 200, &out.size)) return false; fields |= 16; }
    else if (k == "canvas") { if (!Pair(v, &out.w, &out.h) || out.w < 320 || out.h < 240 || out.w > 8192 || out.h > 8192) return false; fields |= 32; }
  }
  if (fields != 63 || out.x < 0 || out.y < 0 || out.x > out.w || out.y > out.h) return false;
  out.on = true; *c = out; return true;
}
static size_t Step(const std::string &s, size_t at, bool utf8) {
  unsigned char ch = (unsigned char)s[at];
  if (utf8) return ch >= 0xf0 ? 4 : ch >= 0xe0 ? 3 : ch >= 0xc0 ? 2 : 1;
  return (ch >= 0x81 && ch <= 0x9f) || (ch >= 0xe0 && ch <= 0xfc) ? 2 : 1;
}
// the speaker a message starts with: what comes before the first 「 『 （ (ERIS cuts the name there, es.CHAR.NAME.MARK.SET),
// 1 to 16 characters; "" for a line without one
static std::string NameOf(const std::string &message, bool utf8) {
  static const char *const marksSjis[] = {"\x81\x75", "\x81\x77", "\x81\x69"}, *const marksUtf8[] = {"\xe3\x80\x8c", "\xe3\x80\x8e", "\xef\xbc\x88"};
  size_t chars = 0;
  for (size_t at = 0; at < message.size(); chars++) {
    for (int m = 0; m < 3; m++) {
      const char *mark = utf8 ? marksUtf8[m] : marksSjis[m]; size_t n = strlen(mark);
      if (!message.compare(at, n, mark)) return chars >= 1 && chars <= 16 ? message.substr(0, at) : std::string();
    }
    unsigned char ch = (unsigned char)message[at];
    if (ch < 0x20) return std::string();
    at += Step(message, at, utf8);
  }
  return std::string();
}
// a file's own name: after the last \ or /, without its extension
static std::string FileName(const char *path) {
  std::string p = path ? path : "";
  size_t slash = p.find_last_of("\\/"); if (slash != std::string::npos) p = p.substr(slash + 1);
  size_t dot = p.rfind('.'); if (dot != std::string::npos && dot) p = p.substr(0, dot);
  return p;
}
static std::string Utf8(const std::string &text, UINT codepage) {
  if (codepage == CP_UTF8 || text.empty()) return text;
  int n = MultiByteToWideChar(codepage, 0, text.data(), (int)text.size(), nullptr, 0); if (n <= 0) return std::string();
  std::wstring w(n, 0); MultiByteToWideChar(codepage, 0, text.data(), (int)text.size(), &w[0], n);
  int m = WideCharToMultiByte(CP_UTF8, 0, w.data(), n, nullptr, 0, nullptr, nullptr); if (m <= 0) return std::string();
  std::string out(m, 0); WideCharToMultiByte(CP_UTF8, 0, w.data(), n, &out[0], m, nullptr, nullptr);
  return out;
}
// the row the reader draws, one box per character as core/engine-text-rows.cjs lays it out (half-width: half a size)
static std::string Row(const Config &c, const std::string &nameUtf8) {
  std::string text; int width = 0;
  for (size_t at = 0; at < nameUtf8.size();) {
    size_t n = Step(nameUtf8, at, true); unsigned cp = 0; unsigned char ch = (unsigned char)nameUtf8[at];
    cp = n == 1 ? ch : n == 2 ? ch & 0x1f : n == 3 ? ch & 0x0f : ch & 0x07;
    for (size_t k = 1; k < n && at + k < nameUtf8.size(); k++) cp = (cp << 6) | ((unsigned char)nameUtf8[at + k] & 0x3f);
    if (cp >= 0x20) { text.append(nameUtf8, at, n); width += cp < 0x80 || (cp >= 0xff61 && cp <= 0xff9f) ? c.size / 2 : c.size; }
    at += n;
  }
  if (text.empty() || text.size() > 200) return std::string();
  if (c.separate && (c.x < width / 2 || c.y < c.size / 2 || c.x - width / 2 + width > c.w || c.y - c.size / 2 + c.size > c.h)) return {};
  char head[200];
  _snprintf_s(head, sizeof head, _TRUNCATE, "ToMe_ENGINE_TEXT engine=yuris ev=text role=name id=name x=%d y=%d size=%d canvas=%dx%d hidden=1 text=",
              c.x - width / 2, c.y - c.size / 2, c.size, c.w, c.h);
  return head + text;
}
static const char *const Gone = "ToMe_ENGINE_TEXT engine=yuris ev=gone id=name";
/* At the CG instruction, its arguments evaluated: is this the name plate's picture load? Then the file is taken out (its
   slot in the type table cleared) and its path handed back. types / values are the engine's argument tables (one byte per
   argument number: the slot in the value table, 0 = not given). */
static bool Take(const Config &c, unsigned char *types, const char *const *values, size_t limit, std::string *file, bool clear = true) {
  if (!c.on || c.file >= 256) return false;
  unsigned layer = types[0], at = types[c.file];
  if (!layer || layer >= limit || !at || at >= limit || !values[layer] || !values[at]) return false;
  if (strcmp(values[layer], c.layer)) return false;
  if (file) *file = std::string(values[at], strnlen(values[at], 260));
  if (clear) types[c.file] = 0;
  return true;
}
/* Where a handler's arguments are evaluated and it goes on: `mov eax, <op>; call <evaluate>; movsx eax, al; test eax, eax`
   then `je <go on>` (CG) or `jne <fail>` (GOSUB). The offset from the handler's entry, or -1. */
static int AfterEval(const unsigned char *code, size_t size, unsigned op) {
  for (size_t i = 0; i + 21 <= size && i <= 0x20; i++) {
    if (code[i] != 0xb8 || code[i + 1] != (op & 0xff) || code[i + 2] || code[i + 3] || code[i + 4] || code[i + 5] != 0xe8) continue;
    const unsigned char *t = code + i + 10;
    if (t[0] != 0x0f || t[1] != 0xbe || t[2] != 0xc0 || t[3] != 0x85 || t[4] != 0xc0) continue;
    size_t j = i + 15;
    if (code[j] == 0x74) return (int)(j + 2 + (signed char)code[j + 1]);
    if (code[j] == 0x0f && code[j + 1] == 0x84) { std::int32_t r; memcpy(&r, code + j + 2, 4); return (int)(j + 6 + r); }
    if (code[j] == 0x75) return (int)(j + 2);
    if (code[j] == 0x0f && code[j + 1] == 0x85) return (int)(j + 6);
  }
  return -1;
}
}
