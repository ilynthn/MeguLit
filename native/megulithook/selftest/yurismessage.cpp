// SPDX-License-Identifier: GPL-3.0-or-later
/* YU-RIS message write-back (YurisMessageSig.h, YurisMessage.h) on the bytes of the five builds seen (YU-RIS 0.450, 0.474 twice,
   0.500, 0.555; selftest/yurismessage-snippets.h, the same bytes as validation/fixtures/engine-sigs/yuris-message.json).
   1. The signature: one WORD and one RETURNCODE handler in each build, every field as the JavaScript matcher found it.
   2. The write-back, 32-bit only: each build's real WORD handler bytes run in this process, its globals pointed at a message
      context laid out the way that build lays it out. The "script" appends a name and a line the way the engine does; then
      the production Text / Embed code reads the message and checks that a legacy text reply leaves it intact.
      Only a blank is written back when the rasterizer is unavailable. Text bytes, size codes and counts must agree every time,
      and the argument globals must be as the engine left them.
   Exit code = failures. */
#include <windows.h>
#include <cstdio>
#include <cstdarg>
#include <cstring>
#include <string>
#include <vector>
static int Failures = 0;
static void Check(bool ok, const std::string &what) { printf("%s %s\n", ok ? "PASS" : "FAIL", what.c_str()); if (!ok) Failures++; }
static std::vector<std::string> Logs;
namespace Msg { static void Log(const char *f, ...) { char b[600]; va_list a; va_start(a, f); vsnprintf(b, sizeof b, f, a); va_end(a); Logs.push_back(b); } }
// the parts of the hook runtime YurisMessage.h uses
struct hook_context {};
struct HookParam;
struct TextBuffer {
  unsigned char *data; size_t size;
  void from(const char *text, size_t n) { memcpy(data, text, n); size = n; }
};
struct HookParam {
  uintptr_t address = 0; unsigned type = 0; UINT codepage = 0; unsigned long long embed_hook_font = 0;
  void (*text_fun)(hook_context *, HookParam *, TextBuffer *, uintptr_t *) = nullptr;
  void (*filter_fun)(TextBuffer *, HookParam *) = nullptr;
  void (*embed_fun)(hook_context *, TextBuffer, HookParam *) = nullptr;
};
enum { USING_STRING = 1, NO_CONTEXT = 2, EMBED_ABLE = 4, EMBED_DYNA_SJIS = 8, F_TextOutA = 16, USING_SPLIT = 32 };
static HookParam Inserted; static std::string InsertedName;
static bool NewHook(HookParam hp, const char *name) { Inserted = hp; InsertedName = name; return true; }
static void (*MeguLitEmbedRefused)(HookParam *, bool late) = nullptr;
#include "../YurisMessage.h"
#include "yurismessage-snippets.h"

static std::vector<unsigned char> Bytes(const char *hex) {
  std::vector<unsigned char> v; for (size_t i = 0; hex[i] && hex[i + 1]; i += 2) { unsigned b; sscanf(hex + i, "%2x", &b); v.push_back((unsigned char)b); }
  return v;
}
// the segments at their own addresses, zero between them
struct Image { std::vector<unsigned char> code; unsigned va; };
static Image Build(const YurisMessageSnippet &s) {
  unsigned lo = 0xffffffff, hi = 0;
  for (const auto &g : s.segments) { if (!g.hex) continue; auto b = Bytes(g.hex); if (g.va < lo) lo = g.va; if (g.va + b.size() > hi) hi = g.va + (unsigned)b.size(); }
  Image im; im.va = lo - 0x40; im.code.assign(hi + 0x40 - im.va, 0);
  for (const auto &g : s.segments) { if (!g.hex) continue; auto b = Bytes(g.hex); memcpy(im.code.data() + (g.va - im.va), b.data(), b.size()); }
  return im;
}
static void Signature(const YurisMessageSnippet &s, const Image &im, YurisMessageSig::Hit *h) {
  std::string n = s.name; int words = 0, returns = 0;
  bool found = YurisMessageSig::Find(im.code.data(), im.code.size(), im.va, h, &words, &returns);
  Check(found && words == 1 && returns == 1, n + ": one WORD and one RETURNCODE handler");
  if (!found) return;
  Check(im.va + h->wordEntry == s.wordEntry && im.va + h->wordTail == s.wordTail && im.va + h->returnEntry == s.returnEntry, n + ": the handlers' addresses");
  Check(h->op == s.op && h->prologue == s.prologue, n + ": WORD's instruction number and prologue");
  Check(h->lenGlobal == s.lenGlobal && h->ctxGlobal == s.ctxGlobal && h->scriptGlobal == s.scriptGlobal && h->offGlobal == s.offGlobal && h->resOff == s.resOff, n + ": the argument and context globals");
  Check(h->textOff == s.textOff && h->lenOff == s.lenOff && h->sizesOff == s.sizesOff && h->countOff == s.countOff, n + ": the message context fields");
  // not a handler of the table: no match
  auto c = im.code; unsigned char want[4]; unsigned entry = s.wordEntry; memcpy(want, &entry, 4);
  for (size_t i = 0; i + 10 <= c.size(); i++) if (c[i] == 0xc7 && c[i + 1] == 0x05 && !memcmp(c.data() + i + 6, want, 4)) memset(c.data() + i, 0x90, 10);
  YurisMessageSig::Hit other{};
  Check(!YurisMessageSig::Find(c.data(), c.size(), im.va, &other), n + ": WORD without its table store is not taken");
  // another bound than the engine's 0x1ffe: not this code
  auto d = im.code; for (size_t i = 0; i + 6 <= d.size(); i++) if (d[i] == 0x81 && d[i + 1] == 0xf9 && d[i + 2] == 0xfe && d[i + 3] == 0x1f) d[i + 2] = 0xff;
  Check(!YurisMessageSig::Find(d.data(), d.size(), im.va, &other), n + ": another length bound is not taken");
  // the call instruction and its argument tables
  YurisCallSig::Hit call{}; int readers = 0;
  bool got = YurisCallSig::Find(im.code.data(), im.code.size(), im.va, &call, &readers);
  Check(got && readers == 2, n + ": GOSUB and RETURN read the argument tables, GOSUB is taken");
  if (got) {
    Check(im.va + call.entry == s.callEntry && im.va + call.after == s.callAfter && call.op == s.callOp, n + ": the call handler, the point after its arguments are evaluated");
    Check(call.intTable && call.intTable < call.valueTable, n + ": both readers agree on the integer table");
    Check(call.typeTable == s.typeTable && call.valueTable == s.valueTable && call.params == s.params, n + ": the parameter type table, the string value table, parameters per kind");
  }
  // without RETURN's table store only one handler reads the tables: which one is the call is not known, nothing is taken
  auto e = im.code; int stores = 0;
  for (size_t i = 0; i + 10 <= e.size(); i++) if (e[i] == 0xc7 && e[i + 1] == 0x05) { unsigned v; memcpy(&v, e.data() + i + 6, 4); if (v >= im.va && v < im.va + e.size() && v != s.callEntry && v != s.wordEntry && v != s.returnEntry) { memset(e.data() + i, 0x90, 10); stores++; } }
  YurisCallSig::Hit none{};
  Check(stores == 1 && !YurisCallSig::Find(e.data(), e.size(), im.va, &none), n + ": one reader alone is not taken");
}

#ifdef _M_IX86
// what the build's code reads: the argument globals, the scene, the message context
static std::uint32_t GLen, GOff; static char *GScript, *GCtx; static void *GMemcpy;
static unsigned char Lead[256];
static char Resource[0x400], ScriptBlock[0x10000], CtxBlock[0x200], Scratch[40][0x4000];
static void Patch(unsigned char *code, size_t n, std::uint32_t from, std::uint32_t to) {
  for (size_t i = 0; i + 4 <= n; i++) { std::uint32_t v; memcpy(&v, code + i, 4); if (v == from) { memcpy(code + i, &to, 4); i += 3; } }
}
// the engine executes one WORD: its argument is `text` in the scene's argument data
static int EngineWord(const char *text) {
  size_t n = strlen(text); memcpy(Resource + 0x40, text, n);
  GLen = (std::uint32_t)n; GOff = 0x40;
  return ((int(__cdecl *)())YurisMessage::Append)();
}
static std::string SizesOf(const std::string &text) { std::string r; for (size_t i = 0; i < text.size();) { int k = YurisMessageSig::CharBytes((unsigned char)text[i]); r += k == 2 ? '2' : '1'; i += k; } return r; }
static void Replay(const YurisMessageSnippet &s, const YurisMessageSig::Hit &found) {
  std::string n = s.name;
  // the whole WORD handler, executable, its absolute addresses pointed at this process
  std::vector<unsigned char> body;
  for (const auto &g : s.segments) if (g.hex && g.va + 0x10 == s.wordEntry) body = Bytes(g.hex);
  if (body.size() < 0x190) { Check(false, n + ": WORD handler bytes"); return; }
  auto code = (unsigned char *)VirtualAlloc(nullptr, 0x1000, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE);
  memcpy(code, body.data() + 0x10, body.size() - 0x10); size_t size = body.size() - 0x10;
  Patch(code, size, s.lenGlobal, (std::uint32_t)(uintptr_t)&GLen); Patch(code, size, s.offGlobal, (std::uint32_t)(uintptr_t)&GOff);
  Patch(code, size, s.scriptGlobal, (std::uint32_t)(uintptr_t)&GScript); Patch(code, size, s.ctxGlobal, (std::uint32_t)(uintptr_t)&GCtx);
  size_t tail = s.wordTail - s.wordEntry, call = 0, table = 0;
  for (size_t i = tail; i + 6 < size && !call; i++) if (code[i] == 0xff && code[i + 1] == 0x15) call = i;
  for (size_t i = call; i + 7 < size && !table; i++) if (code[i] == 0x0f && code[i + 1] == 0xb6 && (code[i + 2] & 0xc0) == 0x80) table = i;
  if (!call || !table) { Check(false, n + ": the copy call and the lead byte table"); return; }
  std::uint32_t memcpyAt = (std::uint32_t)(uintptr_t)&GMemcpy, leadAt = (std::uint32_t)(uintptr_t)Lead;
  memcpy(code + call + 2, &memcpyAt, 4); memcpy(code + table + 3, &leadAt, 4);
  GMemcpy = (void *)(void *(__cdecl *)(void *, const void *, size_t))memcpy;
  for (int c = 0; c < 256; c++) Lead[c] = YurisMessageSig::CharBytes((unsigned char)c) == 2;
  // the scene and the message context of this build: every pointer field between the text and the length is an array
  memset(ScriptBlock, 0, sizeof ScriptBlock); memset(CtxBlock, 0, sizeof CtxBlock); memset(Scratch, 0, sizeof Scratch);
  GScript = ScriptBlock; char *resource = Resource; memcpy(ScriptBlock + s.resOff, &resource, 4);
  GCtx = CtxBlock; int slot = 0;
  for (int off = s.textOff; off < s.lenOff; off += 4) { char *p = Scratch[slot++]; memcpy(CtxBlock + off, &p, 4); }
  std::uint32_t one = 1; memcpy(CtxBlock + 4, &one, 4);
  char *text = *(char **)(CtxBlock + s.textOff), *sizes = *(char **)(CtxBlock + s.sizesOff);
  int *length = (int *)(CtxBlock + s.lenOff), *count = (int *)(CtxBlock + s.countOff);
  // the hook's view of this build, with the globals where this process keeps them
  YurisMessage::Sig = found;
  YurisMessage::Sig.lenGlobal = (std::uint32_t)(uintptr_t)&GLen; YurisMessage::Sig.offGlobal = (std::uint32_t)(uintptr_t)&GOff;
  YurisMessage::Sig.scriptGlobal = (std::uint32_t)(uintptr_t)&GScript; YurisMessage::Sig.ctxGlobal = (std::uint32_t)(uintptr_t)&GCtx;
  YurisMessage::Append = YurisMessage::MakeAppend((uintptr_t)code, (uintptr_t)code + tail, s.prologue);
  YurisMessage::Codepage = 932;
  // an attribute change before the first character, then a name and a line, the way OZMAFIA!! builds a message
  const std::string name = "\x83\x74\x81\x5b\x83\x4a", line = "\x81\x75\x82\xa8\x82\xcd\x82\xe6\x82\xa4\x81\x76"; // フーカ / 「おはよう」
  sizes[0] = 'c'; *count = 1;
  Check(EngineWord(name.c_str()) == 0 && EngineWord(line.c_str()) == 0, n + ": the engine's WORD code runs from the copy");
  Check(std::string(text, *length) == name + line && *length == (int)(name.size() + line.size()), n + ": the message bytes");
  Check(std::string(sizes, *count) == "c" + SizesOf(name + line) && sizes[*count] == 0, n + ": one size code per character after the kept entry");
  // switched off: read nothing, write nothing
  unsigned char out[0x2000]; TextBuffer read{out, 0};
  YurisMessage::On = 0; YurisMessage::Text(nullptr, nullptr, &read, nullptr);
  std::string answer = "ABC\x93\xfa\x96\x7b\x8c\xea\x82\xcc\x92\xb7\x82\xa2\x96\xf3\x95\xb6\x81\x42 xyz 0123456789"; // longer than the message
  TextBuffer reply{(unsigned char *)answer.data(), answer.size()};
  YurisMessage::Embed(nullptr, reply, nullptr);
  Check(read.size == 0 && std::string(text, *length) == name + line, n + ": switched off, the message passes untouched");
  YurisMessage::On = 1;
  for (auto role : {YurisMessage::Name, YurisMessage::Choice, YurisMessage::Backlog}) {
    YurisMessage::Roles = role;
    YurisMessage::Text(nullptr, nullptr, &read, nullptr);
    std::string spaces = "\x81\x40";
    YurisMessage::Embed(nullptr, TextBuffer{(unsigned char *)spaces.data(), spaces.size()}, nullptr);
    Check(!read.size && std::string(text, *length) == name + line, n + ": secondary role cannot claim or hide dialogue");
  }
  YurisMessage::Roles = YurisMessage::Body;
  // Read the whole message. A legacy text reply must leave the original content and size codes intact.
  YurisMessage::On = 1; YurisMessage::Text(nullptr, nullptr, &read, nullptr);
  Check(std::string((char *)out, read.size) == name + line, n + ": the hook reads the whole message");
  GLen = 0x1234; GOff = 0x5678;
  YurisMessage::Embed(nullptr, reply, nullptr);
  Check(std::string(text, *length) == name + line && std::string(sizes, *count) == "c" + SizesOf(name + line), n + ": a text reply cannot rewrite the message");
  Check(GLen == 0x1234 && GOff == 0x5678, n + ": the argument globals are as the engine left them");
  // a blank answer (the hide), shorter than the message
  std::string blank = "\x81\x40\x81\x40"; TextBuffer hide{(unsigned char *)blank.data(), blank.size()};
  YurisMessage::Roles = YurisMessage::Body | YurisMessage::Keep;
  YurisMessage::Embed(nullptr, hide, nullptr);
  Check(std::string(text, *length) == name + line, n + ": show source overrides the host reply");
  YurisMessage::Roles = YurisMessage::Body;
  YurisMessage::Embed(nullptr, hide, nullptr);
  Check(std::string(text, *length) == blank && std::string(sizes, *count) == "c22", n + ": a blank answer hides the line with matching size codes");
  // the engine goes on with RETURNCODE's E after the answer
  sizes[(*count)++] = 'E';
  Check(std::string(sizes, *count) == "c22E", n + ": RETURNCODE's code follows the rebuilt message");
  std::string mark = "\x81\x45"; TextBuffer marked{(unsigned char *)mark.data(), mark.size()};
  YurisMessage::Embed(nullptr, marked, nullptr);
  Check(std::string(text, *length) == " ", n + ": without the rasterizer even a diagnostic mark writes only a space");
  // Ask WORD to hide a multiline message with the layout and YU-RIS control bytes left in it.
  const std::string layout = "\r\n\t\x02\xef\xf0\x81\x98";
  const std::string multiline = "A" + layout + "\x82\xa0", hidden = " " + layout + "\x81\x40";
  *length = 0; *count = 1; sizes[0] = 'c'; sizes[1] = 0;
  EngineWord(multiline.c_str());
  auto respond = [](const std::string &value) {
    TextBuffer answer{(unsigned char *)value.data(), value.size()};
    YurisMessage::Embed(nullptr, answer, nullptr);
  };
  respond(" " + layout + "\x82\xa2");
  Check(std::string(text, *length) == multiline && std::string(sizes, *count) == "c" + SizesOf(multiline), n + ": visible text after layout is refused");
  respond(" " + layout + "\x03");
  Check(std::string(text, *length) == multiline, n + ": an added control is refused");
  respond(hidden);
  Check(*length == (int)multiline.size() && std::string(text, *length) == hidden && std::string(sizes, *count) == "c" + SizesOf(multiline), n + ": WORD keeps the length, layout and character widths of a multiline hide");
  *length = *count = 0; text[0] = sizes[0] = 0;
  const std::string row(255, 'A');
  for (int i = 0; i < 17; i++) EngineWord((row + "\n").c_str());
  std::string longHide(text, *length);
  for (char &ch : longHide) if (ch == 'A') ch = ' ';
  respond(longHide);
  Check(longHide.size() == 17 * 256 && std::string(text, *length) == longHide && *count == *length, n + ": a same-length multiline hide beyond 4 KiB keeps every row");
  // with the glyph loop hook in place the hide leaves the message alone and blanks its runs at the rasterizer
  static volatile LONG drawInstalled = 1; YurisMessage::DrawInstalled = &drawInstalled;
  *length = *count = 0; text[0] = sizes[0] = 0;
  EngineWord(multiline.c_str());
  YurisMessage::Text(nullptr, nullptr, &read, nullptr);
  respond(hidden);
  Check(YurisMessage::Hiding && std::string(text, *length) == multiline, n + ": a multiline hide at the rasterizer preserves the backlog");
  *length = 0; *count = 0; text[0] = 0; sizes[0] = 0;
  const std::string ruby = "\x81\xe1\x8a\xbf\x8e\x9a\x81\x5e\x82\xa9\x82\xf1\x82\xb6\x81\xe2"; // ≪漢字／かんじ≫
  EngineWord(name.c_str()); EngineWord((line + ruby).c_str());
  const std::string message(text, *length), codes(sizes, *count);
  YurisMessage::Text(nullptr, nullptr, &read, nullptr);
  YurisMessage::Embed(nullptr, hide, nullptr);
  Check(std::string(text, *length) == message && std::string(sizes, *count) == codes, n + ": the hide keeps the message (backlog and saves read the original)");
  Check(YurisMessage::Hiding == 1, n + ": the hide is on for this message");
  auto drawn = [](const std::string &run) { std::string out; for (size_t i = 0; i < run.size();) { const unsigned char *ch = (const unsigned char *)run.data() + i, *instead = YurisMessage::Glyph(ch); size_t k = YurisMessageSig::CharBytes(ch[0]); out.append((const char *)(instead ? instead : ch), k); i += k; } return out; };
  Check(drawn(name) == "\x81\x40\x81\x40\x81\x40", n + ": the name plate's run is drawn blank");
  Check(drawn(line) == std::string("\x81\x40\x81\x40\x81\x40\x81\x40\x81\x40\x81\x40"), n + ": a line of the body is drawn blank");
  Check(drawn("\x8a\xbf\x8e\x9a") == "\x81\x40\x81\x40" && drawn("\x82\xa9\x82\xf1\x82\xb6") == "\x81\x40\x81\x40\x81\x40", n + ": a ruby base and its reading are drawn blank");
  /* YU-RIS 0.495 hands the glyph loop one character at a time, each from its own buffer, and draws a reading's characters right
     after their base: every character is a run of its own. None of か, ん, じ is in the name or the line */
  auto alone = [&](const char *ch) { const std::string one(ch, 2); return drawn(one); };
  Check(alone("\x82\xa9") == "\x81\x40" && alone("\x82\xf1") == "\x81\x40" && alone("\x82\xb6") == "\x81\x40", n + ": a reading drawn one character at a time is drawn blank");
  const std::string ui = "\x83\x5a\x81\x5b\x83\x75"; // セーブ
  Check(drawn(ui) == ui && drawn("A") == "A", n + ": text that is not part of the message is drawn as it is");
  // a mark answer: a dot per character instead of a blank
  std::string dots = "\x81\x45\x81\x45"; TextBuffer dot{(unsigned char *)dots.data(), dots.size()};
  YurisMessage::Embed(nullptr, dot, nullptr);
  Check(drawn(name) == "\x81\x45\x81\x45\x81\x45", n + ": a mark answer draws a mark per character");
  // the next message: nothing is hidden until the host answers for it
  YurisMessage::Text(nullptr, nullptr, &read, nullptr);
  Check(YurisMessage::Hiding == 0 && drawn(name) == name, n + ": the next message starts unhidden");
  // The same legacy reply is ignored when the rasterizer is available.
  YurisMessage::Embed(nullptr, reply, nullptr);
  Check(std::string(text, *length) == message && YurisMessage::Hiding == 0, n + ": the legacy reply leaves the original intact");
  // draw.yurisBody: hidden from the instruction on, before any answer, each character placed by the pen, the layer and its origin
  {
    static unsigned char layer[0x300], node[0x40]; memset(layer, 0, sizeof layer); memset(node, 0, sizeof node);
    std::int64_t at[2] = {34, 469}; memcpy(layer + 0x248, at, sizeof at);
    std::uint32_t object = (std::uint32_t)(uintptr_t)layer; memcpy(node + 0x34, &object, 4);
    auto pen = [&](long x, long y) { YurisBody::Pen = {x, y, 20, 21, (uintptr_t)node, true}; };
    auto next = [&]() { YurisMessage::BodyOff = 0; YurisMessage::BodyReady = 1; pen(28, 15); Logs.clear(); YurisMessage::Text(nullptr, nullptr, &read, nullptr); };
    YurisMessage::BodyTable.on = true; YurisMessage::BodyTable.w = 800; YurisMessage::BodyTable.h = 600;
    YurisMessage::LayerX = 0x248; YurisMessage::LayerY = 0x250;
    YurisMessage::Roles = YurisMessage::Body | YurisMessage::Place;
    HookParam self; self.embed_fun = YurisMessage::Embed;
    const std::string blankLine = "\x81\x40\x81\x40\x81\x40\x81\x40\x81\x40\x81\x40";
    next();
    Check(drawn(line) == blankLine && Logs.size() == 1 && Logs[0].find(" pen=62,484;") != std::string::npos, n + ": positions: the line is blank before any answer, its place is layer + pen");
    // the name box: the script draws the name into a layer of its own, before the body (a shadow and the name), and the reader draws the body only
    {
      static unsigned char plate[0x40]; memcpy(plate, node, sizeof plate);
      const std::string mother = "\x95\xea", says = "\x81\x75\x95\xea\x82\xb3\x82\xf1\x81\x76"; // 母 「母さん」
      auto say = [&](const std::string &who, const std::string &what) { *length = *count = 0; text[0] = sizes[0] = 0; EngineWord((who + what).c_str()); next(); };
      auto on = [&](unsigned char *layerNode) { YurisBody::Pen.node = (uintptr_t)layerNode; };
      auto each = [&](const std::string &run) { std::string out; for (size_t i = 0; i < run.size(); i += 2) out += drawn(run.substr(i, 2)); return out; };
      say(name, says); on(plate);
      Check(drawn(name) == name && drawn(name) == name && Logs.empty(), n + ": name: the game draws it in its box, no place is told for it");
      on(node); Check(drawn(says) == "\x81\x40\x81\x40\x81\x40\x81\x40\x81\x40" && Logs.size() == 1, n + ": name: the body behind it is blank and placed");
      say(mother, says); on(plate); const std::string box = drawn(mother); on(node);
      Check(box == mother && each(says) == "\x81\x40\x81\x40\x81\x40\x81\x40\x81\x40", n + ": name: a body drawn a character at a time is blank, the character it shares with the name too");
      const std::string tells = "\x82\xcd" + says + "\x82\xc6"; // 母は「母さん」と
      say(mother, tells);
      Check(each(mother + tells) == [&] { std::string all; for (size_t i = 0; i < 8; i++) all += "\x81\x40"; return all; }(), n + ": name: a quotation inside a narration line has no speaker, all of it is blank");
      YurisMessage::Roles = YurisMessage::Body; say(name, says); YurisMessage::Embed(nullptr, hide, nullptr); on(plate);
      Check(drawn(name) == "\x81\x40\x81\x40\x81\x40", n + ": name: a game with its own seed (no positions) blanks it as before");
      YurisMessage::Roles = YurisMessage::Body | YurisMessage::Place;
      *length = *count = 0; text[0] = sizes[0] = 0; EngineWord(name.c_str()); EngineWord((line + ruby).c_str());
    }
    next(); YurisMessage::Embed(nullptr, TextBuffer{(unsigned char *)message.data(), message.size()}, nullptr);
    Check(YurisMessage::Hiding == 0 && drawn(line) == line && drawn(name) == name && Logs.empty(), n + ": positions: the host answers the original, the game draws it");
    next(); YurisMessage::Refused(&self, false);
    Check(YurisMessage::Hiding == 0 && drawn(line) == line && Logs.empty(), n + ": positions: the host does not take the line, the game draws it");
    next(); YurisMessage::Refused(&self, true);
    Check(drawn(line) == blankLine && Logs.size() == 1 && Logs[0].find(" pen=62,484;") != std::string::npos, n + ": positions: an answer that is only late, the line stays hidden and is placed");
    next(); YurisMessage::Embed(nullptr, hide, nullptr);
    Check(drawn(line) == blankLine, n + ": positions: a blank answer keeps the line hidden");
    // what this build does not have where it is read: the game's text stays, the host hears it once, no later message is hidden ahead
    auto off = [&](const std::string &what) {
      Check(drawn(line) == line && drawn(name) == name, n + ": positions off, the game draws its text: " + what);
      Check(Logs.size() == 2 && Logs[1] == "ToMe_DRAWRUN engine=yuris body=off", n + ": positions off, the host hears it once: " + what);
      pen(28, 15); YurisMessage::Text(nullptr, nullptr, &read, nullptr); YurisMessage::Embed(nullptr, hide, nullptr);
      Check(YurisMessage::Hiding == 0 && drawn(line) == line, n + ": positions off, the next message is not hidden: " + what);
    };
    next(); YurisBody::Pen.ok = false; off("no font cell beside the pen");
    // one line outside the picture (it slides in) is that line's matter: it stays hidden, its places are told, the next line is as before
    next(); YurisMessage::BodySeen = true; pen(900, 15);
    Check(drawn(line) == blankLine && Logs.size() == 1 && Logs[0].find(" pen=934,484;") != std::string::npos, n + ": positions: a line drawn outside the canvas stays with the reader");
    next(); Check(drawn(line) == blankLine && Logs.size() == 1 && !YurisMessage::BodyOff, n + ": positions: the line after it is placed as before");
    // a build where no character is ever on the canvas is read wrong: it leaves with the next message
    next(); YurisMessage::BodySeen = false; pen(900, 15); drawn(line); Logs.clear();
    YurisMessage::Text(nullptr, nullptr, &read, nullptr);
    Check(YurisMessage::BodyOff == 1 && YurisMessage::Hiding == 0 && drawn(line) == line && Logs.size() == 2 && Logs[1] == "ToMe_DRAWRUN engine=yuris body=off", n + ": positions off: no character of a whole message on the canvas");
    next(); layer[0x24c] = 7; off("the layer's field is not a 64-bit number"); layer[0x24c] = 0;
    next(); object = 0; memcpy(node + 0x34, &object, 4); off("no layer in the node");
    YurisMessage::Roles = YurisMessage::Body; YurisMessage::BodyOff = 0; YurisMessage::BodyReady = 0;
  }
  // the bridge was restarted: its hooks are gone, engine detection runs again in the same process
  YurisMessage::Text(nullptr, nullptr, &read, nullptr); YurisMessage::Embed(nullptr, hide, nullptr);
  YurisMessage::Armed = 1; YurisMessage::Hooked = 1; InsertedName.clear();
  Check(YurisMessage::Hiding == 1 && YurisMessage::Install() && InsertedName.empty(), n + ": the hook is in once while the bridge stays");
  YurisMessage::Arm(0, 932, nullptr, &drawInstalled, nullptr);
  Check(YurisMessage::Hiding == 0 && drawn(line) == line, n + ": a new bridge: the last message's glyphs are not blanked in later ones");
  Check(YurisMessage::Install() && InsertedName == "EmbedYURISMessage", n + ": a new bridge: the message hook goes in again");
  YurisMessage::DrawInstalled = nullptr; YurisMessage::Hooked = 0; YurisMessage::Armed = 0;
  VirtualFree(code, 0, MEM_RELEASE);
}
#endif

static void SelectionRows() {
  const std::string table = "#table yuris choiceLayer=ES.SEL.TIP.TX choiceTarget=BT.OFF canvas=800,600";
  YurisBacklog::Config cfg;
  Check(YurisBacklog::Parse(table, &cfg) && cfg.choices && !cfg.on && !cfg.rows, "choices: no dependency on backlog grant");
  YurisBacklog::Config bad;
  Check(!YurisBacklog::Parse(table + " choiceTarget=BT.ON", &bad) && !YurisBacklog::Parse(table.substr(0, table.find(" canvas")), &bad),
        "choices: no duplicate layer, no missing canvas");
  YurisChoices::Buttons buttons;
  const char *strings[32] = {};
  unsigned char slots[48] = {};
  std::int64_t numbers[32] = {};
  YurisLogRows::Args args{slots, strings, numbers, 32};
  auto call = [&](const char *label, const char *key, const char *value, int first, int second, int third, bool enable = true) {
    memset(slots, 0, sizeof slots);
    slots[1] = 1; slots[2] = 2; slots[3] = 3; numbers[1] = first; numbers[2] = second; numbers[3] = third;
    if (key) { slots[21] = 4; strings[4] = key; }
    if (value) { slots[22] = 5; slots[23] = 5; strings[5] = value; }
    buttons.Call(cfg, args, 10, label, 932, enable);
  };
  const char *tx = "\x82\xb1\x82\xb1", *layer = "ES.SEL.TIP.TX";
  auto draw = [&](int left, const char *target, const char *shown, bool enable) {
    call("es.SEL.SET", tx, nullptr, 0, 0, 0, enable);
    call("es.BT.X.SET", layer, nullptr, 0, 1, left);
    call("es.BT.Y.SET", layer, nullptr, 0, 1, 156);
    call("es.FONT.SIZE.SET", nullptr, nullptr, 24, 24, 0);
    call("es.FONT.XY.SET", nullptr, nullptr, 259, 18, 0);
    call("es.BT.FONT.DRAW.SET", layer, tx, 0, 1, 0);
    call("es.BT.NONONO.GET", nullptr, nullptr, 0, 0, 0);
    call("es.BT.NO.GET", nullptr, nullptr, 0, 0, 0);
    call("es.FONT.DRAW.SET", target, shown, 0, 0, 0);
    call("es._txsize", nullptr, nullptr, 0, 0, 0);
  };
  Logs.clear();
  auto glyph = [&](const char *run) { return buttons.Glyph((const unsigned char *)run); };
  draw(107, "BT.OFF15101", tx, false);
  Check(!glyph(tx), "choices: disabled");
  draw(107, "BT.OFF15101", "other", true);
  Check(!glyph(tx), "choices: disagreeing label");
  draw(107, "BT.OFFNOTABUTTON", tx, true);
  Check(!glyph(tx), "choices: not the button surface");
  draw(600, "BT.OFF15101", tx, true);
  Check(!glyph(tx), "choices: off screen");
  draw(107, "BT.OFF15101", tx, true);
  Check(!glyph(tx + 2) && !glyph(tx) && Logs.empty(), "choices: a suffix cannot start a run, no premature events");
  draw(107, "BT.OFF15101", tx, true);
  bool blank = true;
  for (int i = 0; i < 5; ++i) blank = blank && glyph(tx) && glyph(tx + 2);
  Check(blank && Logs.size() == 1 && Logs[0] == "ToMe_ENGINE_TEXT engine=yuris ev=text role=choice id=sel1 x=366 y=174 size=24 canvas=800x600 hidden=1 text=\xe3\x81\x93\xe3\x81\x93",
        "choices: five passes, one row, canvas origin plus text cursor");
  call("ES.SEL.BTLOOP", nullptr, nullptr, 0, 0, 0);
  Check(!glyph(tx) && Logs.size() == 1, "choices: another call cannot inherit the draw");
  buttons.Visible(false); buttons.Visible(true);
  Check(Logs.size() == 3 && Logs[1].find("ev=gone id=sel1") != std::string::npos && Logs[2] == Logs[0],
        "choices: history suspends and restores the same button");
  Logs.clear();
  call("ES.SEL.QUIT", nullptr, nullptr, 0, 0, 0);
  buttons.Close();
  Check(Logs.size() == 1 && Logs[0] == "ToMe_ENGINE_TEXT engine=yuris ev=gone id=sel1", "choices: quit clears once");
  Logs.clear();
}

static void BacklogRows() {
  const std::string table = "#table yuris logOpen=ES.LOG.INIT logClose=ES.LOG.END logCg=1 logLayer=LOGTX logDraw=ES.LOG.DRAW logReady=ES.LOG.LOOP canvas=800,600";
  YurisBacklog::Config c;
  Check(YurisBacklog::Parse(table, &c) && c.rows, "backlog rows: complete ERIS version layout");
  for (const char *tail : {"", " canvas=800,600", " logCg=0", " logDraw=es.LOG.LOOP"}) {
    YurisBacklog::Config bad;
    std::string line = *tail ? table + tail : table.substr(0, table.find(" canvas="));
    Check(YurisBacklog::Parse(line, &bad) && !bad.rows, "backlog rows: missing or conflicting data keeps only page events");
  }
  unsigned char slots[64] = {};
  const char *s[32] = {};
  std::int64_t numbers[32] = {};
  YurisLogRows::Args args{slots, s, numbers, 32};
  YurisLogRows::Page page;
  page.Open(c, 932); Logs.clear();
  auto cg = [&](const char *name, int y, bool create) {
    memset(slots, 0, sizeof slots); slots[0] = 1; s[1] = name;
    slots[4] = 4; numbers[4] = y;
    if (create) {
      slots[3] = 3; numbers[3] = 120; slots[5] = 5; numbers[5] = 510; slots[6] = 6; numbers[6] = 105;
    }
    page.Cg(args);
  };
  auto call = [&](const char *name, int a = 0, int b = 0, bool hide = true) {
    memset(slots, 0, sizeof slots); slots[1] = 2; numbers[2] = a; slots[2] = 3; numbers[3] = b;
    page.Call(args, 10, name, hide);
  };
  const char *letter = "\x82\xb1";
  auto font = [&](const char *layer, int x, int y, bool hide = true) {
    call("es.FONT.SIZE.SET", 17, 17); call("es.FONT.XY.SET", x, y);
    memset(slots, 0, sizeof slots); slots[21] = 1; slots[22] = 2; s[1] = layer; s[2] = letter;
    page.Call(args, 10, "es.FONT.DRAW.SET", hide);
    call("es.GAIJI.MARK.SEARCH"); call("es._txsize");
  };
  auto glyph = [&]() { return page.Glyph((const unsigned char *)letter); };
  cg("LOGTX2", 142, true); call("es.LOG.DRAW", 2);
  font("LOGTX2", 3, 26, false);
  Check(!glyph(), "backlog rows: read-only keeps every glyph");
  font("LOGTX3", 3, 26);
  Check(!glyph(), "backlog rows: wrong layer stays visible");
  font("LOGTX2", 505, 26);
  Check(!glyph(), "backlog rows: text outside the measured layer stays visible");
  font("LOGTX2", 3, 26); call("es.SND");
  Check(!glyph(), "backlog rows: another call cancels the pending target");
  font("LOGTX2", 3, 26);
  Check(!page.Glyph((const unsigned char *)"\x82\xcd") && !glyph(), "backlog rows: a different glyph cancels the target");
  bool hidden = true;
  for (int x : {3, 21}) {
    font("LOGTX2", x, 26);
    for (int i = 0; i < 5; ++i) {
      call("es._txcolor");
      const unsigned char *blank = glyph();
      hidden &= blank && !strcmp((const char *)blank, "\x81\x40");
    }
  }
  font("LOGTX2", 3, 45); hidden &= glyph() != nullptr;
  call("es.LOG.LOOP"); call("es.LOG.LOOP");
  Check(hidden && Logs.size() == 2 && Logs[0] == "ToMe_ENGINE_TEXT engine=yuris ev=text role=log id=log0 x=123 y=168 size=18 canvas=800x600 hidden=1 text=ここ" &&
        Logs[1].find("id=log1 x=123 y=187 ") != std::string::npos, "backlog rows: two lines, five passes per character collapsed, no duplicate refresh");
  Logs.clear(); cg("LOGTX2", 298, false); call("es.LOG.LOOP");
  Check(Logs.size() == 2 && Logs[0].find(" x=123 y=324 ") != std::string::npos, "backlog rows: scroll moves the old text without another font draw");
  Logs.clear(); cg("LOGTX2", -10000, false); call("es.LOG.LOOP");
  Check(Logs.size() == 2 && Logs[1] == "ToMe_ENGINE_TEXT engine=yuris ev=gone id=log0", "backlog rows: the two offscreen lines disappear");
  Logs.clear(); cg("LOGTX2", 142, false); call("es.LOG.DRAW", 2); font("LOGTX2", 3, 7); glyph();
  call("es.LOG.LOOP"); page.Close();
  Check(Logs.size() == 2 && Logs[0].find(" y=149 ") != std::string::npos && Logs[1].find("ev=gone") != std::string::npos && !glyph(),
        "backlog rows: a recycled layer loses its old lines and exit clears the replacement");
}

int main() {
  SelectionRows();
  BacklogRows();
  for (const auto &s : YurisMessageSnippets) {
    Image im = Build(s); YurisMessageSig::Hit h{};
    Signature(s, im, &h);
#ifdef _M_IX86
    Replay(s, h);
#endif
  }
  // the options of a choice, read from the evaluated arguments of GOSUB #="ES.SEL.SET" PSTR1=… PSTR2=… (the layout of 0.450:
  // ten parameters per kind; the label is id 0, the strings are ids 21..30). The tables are 32-bit addresses in the engine.
#ifdef _M_IX86
  {
    static unsigned char types[64]; static const char *values[32];
    const char *first = "\x94\xdb\x92\xe8\x82\xb7\x82\xe9", *second = "\x81\x63\x81\x63\x81\x63"; // 否定する / ………
    values[3] = "ES.SEL.SET"; values[4] = first; values[5] = second; values[6] = "";
    types[0] = 3; types[21] = 4; types[22] = 5; types[23] = 6; types[1] = 9; // an integer parameter too: not text
    YurisMessage::Call.typeTable = (std::uint32_t)(uintptr_t)types; YurisMessage::Call.valueTable = (std::uint32_t)(uintptr_t)values; YurisMessage::Call.params = 10;
    unsigned char out[0x2000]; TextBuffer read{out, 0}; uintptr_t role = 0;
    YurisMessage::On = 1; YurisMessage::ChoiceText(nullptr, nullptr, &read, &role);
    Check(std::string((char *)out, read.size) == std::string(first) + "\n" + second && role == 3, "choice: the options of ES.SEL.SET, one a line, as the other role");
    read.size = 0; values[3] = "es.SND"; YurisMessage::ChoiceText(nullptr, nullptr, &read, &role);
    Check(read.size == 0, "choice: another routine's strings are not options");
    values[3] = "es.sel.set"; YurisMessage::On = 0; YurisMessage::ChoiceText(nullptr, nullptr, &read, &role);
    Check(read.size == 0, "choice: switched off, nothing is read");
    YurisMessage::On = 1; types[21] = 200; types[22] = 0; YurisMessage::ChoiceText(nullptr, nullptr, &read, &role);
    Check(read.size == 0, "choice: a value index outside the table is not followed");
    types[0] = 0; types[21] = 4; YurisMessage::ChoiceText(nullptr, nullptr, &read, &role);
    Check(read.size == 0, "choice: no label, no options");
  }
#endif
  // what the script draws of a raw message, and which runs belong to it
  {
    using namespace YurisMessageHide; std::vector<std::string> readings;
    const std::string raw = "\x8d\x73\x90\x6c\x81\x75\x81\xe1\x8a\xbf\x8e\x9a\x81\x5e\x82\xa9\x82\xf1\x82\xb6\x81\xe2\xef\xf0\x82\xa0\x81\x76"; // 行人「≪漢字／かんじ≫<code>あ」
    const std::string shown = Shown(raw, false, &readings);
    Check(shown == "\x8d\x73\x90\x6c\x81\x75\x8a\xbf\x8e\x9a\x82\xa0\x81\x76", "shown: ruby markup reduced to its base, control codes dropped");
    Check(readings.size() == 1 && readings[0] == "\x82\xa9\x82\xf1\x82\xb6", "shown: the reading is kept apart");
    Check(Shown("\x81\xe1\x82\xa0", false, nullptr) == "\x81\xe1\x82\xa0", "shown: an unfinished markup stays as text");
    Check(Belongs("\x8d\x73\x90\x6c", shown, readings, false) && Belongs("\x82\xa0\x81\x76", shown, readings, false) && Belongs(readings[0], shown, readings, false), "belongs: the name, a later piece, the reading");
    Check(!Belongs("\x82\xa0\x82\xa0", shown, readings, false) && !Belongs("a", shown, readings, false) && !Belongs("", shown, readings, false), "belongs: other text, one half-width character, nothing");
    // a second byte of one character followed by a first byte of the next is not a character of the message
    Check(!Belongs("\x73\x90", shown, readings, false), "belongs: only on character boundaries");
    Check(Belongs("\x82\xa9", shown, readings, false) && Belongs("\x82\xf1\x82\xb6", shown, readings, false), "belongs: a piece of a reading (a build that draws it a character at a time)");
    Check(!Belongs("\xa9\x82", shown, readings, false) && !Belongs("\x82\xa2", shown, readings, false), "belongs: a reading's piece only on character boundaries, not another character");
    // the speaker, cut off as core/profiles/engines/yuris.cjs splitSpeaker does (validation/yuris-uncalibrated.test.cjs has the same lines)
    Check(Speaker(u8"母「おかえり」", true) == u8"母" && Speaker(u8"母「『昼』と『夜』よ」", true) == u8"母" && Speaker(u8"母「おかえり」（小さな声で）", true) == u8"母" && Speaker(shown, false) == "\x8d\x73\x90\x6c", "speaker: the name in front of the brackets");
    Check(Speaker(u8"母は「はい」と答えた。", true).empty() && Speaker(u8"森の奥にある『昼の国』と『夜の国』", true).empty() && Speaker(u8"「おかえり」", true).empty() && Speaker(u8"母", true).empty() && Speaker(u8"【母】「おかえり」", true).empty() && Speaker(u8"一二三四五六七八九十一二三四五六七「あ」", true).empty(), "speaker: none in a narration line, before no name, or in front of 17 characters");
    // a reading in a third layer that is a piece of the name is not the name
    NameRuns runs; runs.Begin(u8"はるか");
    Check(runs.Keeps(u8"はるか", 1, true) && !runs.Keeps(u8"「春", 2, true) && !runs.Keeps(u8"は", 3, true) && !runs.Keeps(u8"は", 2, true) && runs.Keeps(u8"はるか", 1, true), "name: its own layer only, once the body has begun");
    bool marks = true;
    Check(OnlyBlank(" \x81\x40", 3, false, &marks, {}) && !marks && OnlyBlank("\x81\x45\xa5 ", 4, false, &marks, {}) && marks && !OnlyBlank("\x82\xa0", 2, false, nullptr, {}) && !OnlyBlank("", 0, false, nullptr, {}), "the hide answer: blanks, or blanks and marks");
    const std::string utf8Layout = u8"\r\n\t　\u00A0\u2028\uE001", utf8Source = u8"日\r\n\t　\u00A0\u2028\uE001本";
    Check(OnlyBlank(utf8Layout.data(), utf8Layout.size(), true, &marks, utf8Source) && !marks, "UTF-8 hide accepts layout spaces and the original private-use code");
    Check(!OnlyBlank("\xEE\x80\x82", 3, true, nullptr, utf8Source) && !OnlyBlank(u8"　字", 6, true, nullptr, utf8Source) && !OnlyBlank(" \0 ", 3, false, nullptr, {}), "visible text, a new private-use code and an embedded terminator are refused");
    const unsigned char wide[] = {0x82, 0xa0, 0}, space[] = {0x81, 0x40, 0}, half[] = {'a', 0};
    Check(Instead(wide, false, false)[1] == 0x40 && Instead(wide, false, true)[1] == 0x45 && Instead(half, false, false)[0] == ' ' && !Instead(space, false, false), "instead: a blank or a mark of the same width, a blank stays");
  }
  // the control file: only a complete first "#cfg" line with exactly yurisMessage=1 switches the hook on
  auto control = [](const std::wstring &text, bool bom) { std::string raw; if (bom) raw += "\xff\xfe"; raw.append((const char *)text.data(), text.size() * 2); return YurisMessage::ParseControl((const unsigned char *)raw.data(), raw.size()); };
  Check(control(L"#cfg roles=0 embed=0 zh=1 yurisMessage=1\r\n", true), "control: yurisMessage=1 switches it on");
  Check(control(L"#cfg yurisName=1\n", true) && control(L"#cfg yurisChoice=1\n", true) &&
        !control(L"#cfg yurisChoice=1 yurisChoice=0\n", true) && !control(L"#cfg yurisKeep=1\n", true), "control: independent name and choice, keep is no grant");
  Check(control(L"#cfg yurisBacklog=1 yurisLogHide=1\r\n", true) && !control(L"#cfg yurisLogHide=1\r\n", true) &&
        !control(L"#cfg yurisBacklog=1 yurisBacklog=1\r\n", true), "control: standalone backlog grant, no implicit grant from hide");
  Check(control(L"#cfg yurisMessage=1\n", false), "control: without a byte order mark");
  Check(!control(L"#cfg roles=1 embed=0 zh=1\r\n", true), "control: roles alone does not");
  Check(!control(L"#cfg yurisMessage=0\r\n", true) && !control(L"#cfg yurisMessage=10\r\n", true), "control: only the exact token");
  Check(!control(L"#cfg yurisMessage=1 yurisMessage=1\r\n", true), "control: a repeated key is refused");
  Check(!control(L"#cfg yurisMessage=1", true), "control: an unfinished line is refused");
  Check(!control(L"text\r\n#cfg yurisMessage=1\r\n", true), "control: only the first line counts");
  // the name plate picture (YurisNamePlate.h): the version's data comes as the engine table line of the control file
  {
    using namespace YurisNamePlate;
    auto table = [](const std::wstring &text) { std::string raw = "\xff\xfe"; raw.append((const char *)text.data(), text.size() * 2); return YurisMessage::ParseTable((const unsigned char *)raw.data(), raw.size()); };
    Config c = table(L"#cfg roles=0 embed=0 zh=1 yurisMessage=1\r\n#table yuris nameCg=1 nameLayer=_NAMETMP nameFile=29 nameAt=168,403 nameSize=24 canvas=800,600\r\n");
    Check(c.on && c.op == 1 && !strcmp(c.layer, "_NAMETMP") && c.file == 29 && c.x == 168 && c.y == 403 && c.size == 24 && c.w == 800 && c.h == 600, "name plate: the table line of the control file");
    Check(!table(L"#cfg yurisMessage=1\r\n").on, "name plate: no table line, no name plate");
    Check(!table(L"#cfg yurisMessage=1\r\n#table yuris nameCg=1 nameLayer=_NAMETMP nameFile=29 nameAt=168,403 canvas=800,600\r\n").on, "name plate: a missing field turns it off");
    Check(!table(L"#cfg yurisMessage=1\r\n#table yuris nameCg=1 nameLayer=a\\b nameFile=29 nameAt=168,403 nameSize=24 canvas=800,600\r\n").on, "name plate: a layer name with other characters is refused");
    Check(!table(L"#cfg yurisMessage=1\r\n#table yuris nameCg=1 nameLayer=_NAMETMP nameFile=29 nameAt=900,403 nameSize=24 canvas=800,600\r\n").on, "name plate: a place outside the canvas is refused");
    Check(!table(L"#cfg yurisMessage=1\r\n#table bgi nameCg=1 nameLayer=_NAMETMP nameFile=29 nameAt=168,403 nameSize=24 canvas=800,600\r\n").on, "name plate: another engine's table is not read");
    // the speaker the line starts with, as ERIS cuts it off at its marks
    const std::string line = "\x8d\x73\x90\x6c\x81\x75\x82\xb1\x82\xb1\x81\x76"; // 行人「ここ」
    Check(NameOf(line, false) == "\x8d\x73\x90\x6c" && NameOf("\x81\x75\x82\xb1\x81\x76", false).empty() && NameOf("\x82\xb1\x82\xb1", false).empty(), "name plate: the name before 「, none for a line that opens with it or has none");
    Check(NameOf("\xe8\xa1\x8c\xe4\xba\xba\xe3\x80\x8c\xe2\x80\xa6", true) == "\xe8\xa1\x8c\xe4\xba\xba", "name plate: the name of a UTF-8 message");
    Check(FileName("cgsys\\name\\\x8d\x73\x90\x6c.png") == "\x8d\x73\x90\x6c" && FileName("x") == "x", "name plate: a file's own name");
    const std::string utf8 = Utf8("\x8d\x73\x90\x6c", 932);
    Check(utf8 == "\xe8\xa1\x8c\xe4\xba\xba", "name plate: Shift-JIS to UTF-8");
    Check(Row(c, utf8) == "ToMe_ENGINE_TEXT engine=yuris ev=text role=name id=name x=144 y=391 size=24 canvas=800x600 hidden=1 text=\xe8\xa1\x8c\xe4\xba\xba", "name plate: the row centred on its place, two full-width characters");
    Check(Row(c, "Ab").find(" x=156 ") != std::string::npos && Row(c, "").empty(), "name plate: half-width characters are half a size; no name, no row");
    // at CG, the arguments evaluated: the picture of the name plate layer is taken out
    unsigned char types[64] = {0}; const char *values[16] = {0};
    values[2] = "_NAMETMP"; values[3] = "cgsys\\name\\\x8d\x73\x90\x6c"; types[0] = 2; types[29] = 3; types[1] = 5;
    std::string file;
    Check(Take(c, types, values, 16, &file) && types[29] == 0 && types[1] == 5 && file == values[3], "name plate: the picture of the name plate layer is not loaded");
    types[29] = 3; values[2] = "TX.GAIJI1";
    Check(!Take(c, types, values, 16, &file) && types[29] == 3, "name plate: another layer keeps its picture");
    values[2] = "_NAMETMP"; types[29] = 0;
    Check(!Take(c, types, values, 16, &file), "name plate: a layer made without a file is left alone");
    types[29] = 40;
    Check(!Take(c, types, values, 16, &file) && types[29] == 40, "name plate: a value index outside the table is not followed");
    // where the arguments are evaluated: CG goes on with je (0.450 / 0.474 / 0.500, the same bytes), GOSUB fails with jne
    const unsigned char cg[] = {0x57,0x56,0x55,0x53,0x83,0xec,0x70,0xb8,0x01,0,0,0,0xe8,0x04,0xfb,0xff,0xff,0x0f,0xbe,0xc0,0x85,0xc0,0x74,0x0d,0xb8,0xff,0xff,0xff,0xff,0x83,0xc4,0x70,0x5b,0x5d,0x5e,0x5f,0xc3,0x33,0xdb,0x88};
    const unsigned char gosub[] = {0x57,0x56,0x55,0x53,0x83,0xec,0x0c,0xb8,0x1d,0,0,0,0xe8,0xe4,0x03,0,0,0x0f,0xbe,0xc0,0x85,0xc0,0x0f,0x85,0xcb,0x02,0,0,0xa1,0x94,0x25,0x7d,0,0x0f,0xbe,0x90,0x4d,0x02,0,0};
    Check(AfterEval(cg, sizeof cg, 1) == 0x25 && AfterEval(gosub, sizeof gosub, 0x1d) == 0x1c, "name plate: after the argument evaluation of CG and of GOSUB (女装山脈 0.450)");
    Check(AfterEval(cg, sizeof cg, 2) == -1, "name plate: another instruction number is not this handler");
#ifdef _M_IX86
    // through the hook: a covered line with a name, its CG, then the next line
    YurisMessage::Plate = c; YurisMessage::On = 1; YurisMessage::Covered = 1; YurisMessage::CoverName = "\x8d\x73\x90\x6c";
    YurisMessage::Call.typeTable = (std::uint32_t)(uintptr_t)types; YurisMessage::Call.valueTable = (std::uint32_t)(uintptr_t)values;
    types[29] = 3; Logs.clear();
    YurisMessage::CgText(nullptr, nullptr, nullptr, nullptr);
    Check(types[29] == 0 && Logs.size() == 1 && Logs[0] == Row(c, utf8) && YurisMessage::Placed == 1, "name plate: the hook takes the picture out and hands the name to the reader");
    types[29] = 3; Logs.clear(); YurisMessage::Covered = 0;
    YurisMessage::CgText(nullptr, nullptr, nullptr, nullptr);
    Check(types[29] == 3 && Logs.empty(), "name plate: a line that is not covered (passed through) keeps the game's plate");
    YurisMessage::Plate.separate = true;
    YurisMessage::Covered = 1;
    YurisMessage::CgText(nullptr, nullptr, nullptr, nullptr);
    Check(types[29] == 3 && Logs.empty(), "name plate: separate plate does not follow dialogue");
    YurisMessage::Covered = 0; YurisMessage::Roles = YurisMessage::Name | YurisMessage::Keep;
    YurisMessage::CgText(nullptr, nullptr, nullptr, nullptr);
    Check(types[29] == 3 && Logs.empty(), "name plate: keep source");
    YurisMessage::Roles = YurisMessage::Name; YurisMessage::CoverName = "mismatch";
    YurisMessage::CgText(nullptr, nullptr, nullptr, nullptr);
    Check(types[29] == 3 && Logs.empty(), "name plate: file must match speaking character");
    YurisMessage::CoverName = "\x8d\x73\x90\x6c";
    YurisMessage::CgText(nullptr, nullptr, nullptr, nullptr);
    Check(types[29] == 0 && Logs.size() == 1 && Logs[0] == Row(c, utf8), "name plate: name alone, dialogue visible");
    types[29] = 3; Logs.clear(); YurisMessage::Roles = YurisMessage::Body;
    YurisMessage::Covered = 1; YurisMessage::Plate = Config();
    YurisMessage::CgText(nullptr, nullptr, nullptr, nullptr);
    Check(types[29] == 3 && Logs.empty(), "name plate: without the version's table nothing is touched");
    /* the equivalence with base: a control file whose table has no nameCg (another yuris table, or none) leaves every CG
       exactly as the engine evaluated it, over a run of CG calls (the plate layer with a file, other layers, no file), on a
       covered line and on a passed one, and no row is said */
    {
      const wchar_t *const files[] = {L"#cfg yurisMessage=1\r\n",
        L"#cfg yurisMessage=1\r\n#table yuris nameLayer=_NAMETMP nameFile=29 nameAt=168,403 nameSize=24 canvas=800,600\r\n",
        L"#cfg yurisMessage=1\r\n#table yuris other=1\r\n"};
      const char *const layers[] = {"_NAMETMP", "TX.GAIJI1", "_NAMETMP", "BG"};
      const unsigned char files29[] = {3, 3, 0, 3};
      bool same = true; YurisMessage::Placed = 0;
      for (const wchar_t *file : files) {
        YurisMessage::Plate = table(file);
        same = same && !YurisMessage::Plate.on;
        for (int covered = 0; covered < 2; covered++)
          for (int k = 0; k < 4; k++) {
            unsigned char before[64] = {0}; before[0] = 2; before[1] = 5; before[29] = files29[k]; before[31] = 7;
            memcpy(types, before, sizeof before); values[2] = layers[k]; YurisMessage::Covered = covered; Logs.clear();
            YurisMessage::CgText(nullptr, nullptr, nullptr, nullptr);
            same = same && !memcmp(types, before, sizeof before) && Logs.empty() && YurisMessage::Placed == 0;
          }
      }
      Check(same, "name plate: no nameCg in the table, every CG call is left exactly as on base and nothing is said");
    }
    YurisMessage::Placed = 0;
    YurisMessage::On = 0;
#endif
  }
  // the backlog page (YurisBacklog.h): the two labels come in the yuris table line of the control file
  {
    using namespace YurisBacklog;
    auto table = [](const std::wstring &text) { std::string raw = "\xff\xfe"; raw.append((const char *)text.data(), text.size() * 2); return FromControl((const unsigned char *)raw.data(), raw.size()); };
    Config c = table(L"#cfg yurisMessage=1\r\n#table yuris logOpen=ES.LOG.INIT logClose=ES.LOG.END\r\n");
    Check(c.on && !strcmp(c.open, "ES.LOG.INIT") && !strcmp(c.close, "ES.LOG.END"), "backlog: the two labels of the table line");
    Check(table(L"#cfg yurisMessage=1\r\n#table yuris nameCg=1 logOpen=ES.LOG.INIT nameFile=29 logClose=ES.LOG.END\r\n").on, "backlog: other fields of the line are left to their features");
    Check(!table(L"#cfg yurisMessage=1\r\n").on && !table(L"#cfg yurisMessage=1\r\n#table yuris logOpen=ES.LOG.INIT\r\n").on, "backlog: no line, or one label only, is off");
    Check(!table(L"#cfg yurisMessage=1\r\n#table yuris logOpen=ES.LOG.INIT logClose=ES.LOG.INIT\r\n").on && !table(L"#cfg yurisMessage=1\r\n#table yuris logOpen=a+b logClose=c\r\n").on, "backlog: the same label twice, or other characters, are refused");
    Check(!table(L"#cfg yurisMessage=1\r\n#table bgi logOpen=ES.LOG.INIT logClose=ES.LOG.END\r\n").on, "backlog: another engine's table is not read");
    Check(At(c, "es.log.init") == Open && At(c, "ES.LOG.END") == Close && At(c, "ES.LOG.LOOP") == None && At(c, "ES.SEL.SET") == None && At(Config(), "ES.LOG.INIT") == None, "backlog: the page's labels, not other routines, nothing without the table");
    Check(!strcmp(Line(Open), "ToMe_ENGINE_LOG engine=yuris ev=open") && !strcmp(Line(Close), "ToMe_ENGINE_LOG engine=yuris ev=close"), "backlog: the lines of the backlog channel");
    // the library's other pages over the dialogue (pages=): .INIT or .LOOP up, .END down, said on the backlog channel
    Config pages = table(L"#cfg yurisMessage=1\r\n#table yuris logOpen=ES.LOG.INIT logClose=ES.LOG.END pages=ES.CONFIG,ES.SAVE\r\n");
    Check(pages.on && pages.pages == 2 && At(pages, "ES.CONFIG.LOOP") == PageUp && At(pages, "es.save.init") == PageUp && At(pages, "ES.CONFIG.END") == PageDown,
          "pages: a listed mode's .INIT / .LOOP and .END");
    Check(At(pages, "ES.CONFIG.INITIALIZE") == None && At(pages, "ES.CONFIGINITCONF.INIT") == None && At(pages, "ES.LOAD.LOOP") == None && At(pages, "ES.LOG.LOOP") == None,
          "pages: other routines, a longer mode name and a mode not listed say nothing");
    Check(table(L"#cfg yurisMessage=1\r\n#table yuris pages=ES.CONFIG\r\n").pages == 1 && !table(L"#cfg yurisMessage=1\r\n#table yuris pages=ES.CONFIG,ES.CONFIG\r\n").pages &&
          !table(L"#cfg yurisMessage=1\r\n#table yuris pages=a+b\r\n").pages, "pages: alone; a name twice or a bad name is no list");
    Check(!strcmp(Line(PageUp), Line(Open)) && !strcmp(Line(PageDown), Line(Close)), "pages: the backlog channel's lines");
#ifdef _M_IX86
    // through the GOSUB hook, the way the mode manager calls the labels: page up, a glyph of the hidden current line, page down
    static unsigned char types[64]; static const char *values[32];
    YurisMessage::Call.typeTable = (std::uint32_t)(uintptr_t)types; YurisMessage::Call.valueTable = (std::uint32_t)(uintptr_t)values; YurisMessage::Call.params = 10;
    unsigned char out[0x2000]; TextBuffer read{out, 0}; uintptr_t role = 0;
    const std::string current = "\x82\xb1\x82\xb1\x82\xcd"; // ここは: the current line, hidden at the rasterizer
    YurisMessage::On = 1; YurisMessage::HideShown = current; YurisMessage::HideReadings.clear(); YurisMessage::HideMarks = false; YurisMessage::HideRuns.Reset(); YurisMessage::Hiding = 1;
    Check(YurisMessage::Glyph((const unsigned char *)current.c_str()) != nullptr, "backlog: the current line is blanked in the dialogue box");
    YurisMessage::Log = c; Logs.clear();
    values[3] = "ES.LOG.INIT"; types[0] = 3; YurisMessage::ChoiceText(nullptr, nullptr, &read, &role);
    Check(Logs.size() == 1 && Logs[0] == "ToMe_ENGINE_LOG engine=yuris ev=open" && YurisMessage::LogOpen == 1 && read.size == 0, "backlog: the page coming up is said, and it is no choice");
    YurisMessage::HideRuns.Reset();
    Check(YurisMessage::Glyph((const unsigned char *)current.c_str()) == nullptr, "backlog: with the page up the current line's row keeps the game's text");
    values[3] = "ES.LOG.LOOP"; Logs.clear(); YurisMessage::ChoiceText(nullptr, nullptr, &read, &role);
    Check(Logs.empty() && YurisMessage::LogOpen == 1, "backlog: the page's other routines say nothing");
    values[3] = "ES.LOG.END"; YurisMessage::ChoiceText(nullptr, nullptr, &read, &role);
    Check(Logs.size() == 1 && Logs[0] == "ToMe_ENGINE_LOG engine=yuris ev=close" && YurisMessage::LogOpen == 0, "backlog: the page going away is said");
    YurisMessage::HideRuns.Reset();
    Check(YurisMessage::Glyph((const unsigned char *)current.c_str()) != nullptr, "backlog: after the page the hide is back");
    // a page of settings over the line, through the GOSUB hook: the mode manager calls its .LOOP every frame, then its .END
    {
      YurisMessage::Log = pages; Logs.clear();
      values[3] = "ES.CONFIG.LOOP"; YurisMessage::ChoiceText(nullptr, nullptr, &read, &role); YurisMessage::ChoiceText(nullptr, nullptr, &read, &role);
      Check(Logs.size() == 1 && Logs[0] == "ToMe_ENGINE_LOG engine=yuris ev=open" && YurisMessage::LogOpen == 1 && read.size == 0, "pages: the settings page coming up is said once");
      values[3] = "ES.CONFIG.INITIALIZE"; YurisMessage::ChoiceText(nullptr, nullptr, &read, &role);
      values[3] = "ES.CONFIG.END"; YurisMessage::ChoiceText(nullptr, nullptr, &read, &role);
      Check(Logs.size() == 2 && Logs[1] == "ToMe_ENGINE_LOG engine=yuris ev=close" && YurisMessage::LogOpen == 0, "pages: the settings page going away is said");
      values[3] = "ES.CONFIG.END"; YurisMessage::ChoiceText(nullptr, nullptr, &read, &role);
      Check(Logs.size() == 2, "pages: an .END with no page up says nothing");
      YurisMessage::HideRuns.Reset();
      Check(YurisMessage::Glyph((const unsigned char *)current.c_str()) != nullptr, "pages: after the page the hide is back");
      YurisMessage::Log = c; Logs.clear();
    }
    // a page left without its .END: the uncalibrated layer takes the next message's end for it, a calibrated game keeps its own labels
    {
      auto left = [&](LONG roles) {
        YurisMessage::Roles = roles; YurisMessage::LogOpen = 1; Logs.clear(); YurisMessage::Text(nullptr, nullptr, &read, nullptr);
        return YurisMessage::LogOpen;
      };
      const bool kept = left(YurisMessage::Body) == 1, over = left(YurisMessage::Body | YurisMessage::Place) == 0;
      Check(kept && over && !Logs.empty() && Logs[0] == "ToMe_ENGINE_LOG engine=yuris ev=close", "backlog: a page left without its label is over at the next message");
      YurisMessage::Roles = YurisMessage::Body; YurisMessage::LogOpen = 0; Logs.clear();
    }
    /* the equivalence with base: no logOpen / logClose in the table, every GOSUB (the page's labels, a choice, other routines)
       is read exactly as before (the choice the same text, no line said, nothing switched) */
    {
      const char *first = "\x94\xdb\x92\xe8\x82\xb7\x82\xe9"; values[4] = first; types[21] = 4;
      bool same = true;
      for (const wchar_t *file : {L"#cfg yurisMessage=1\r\n", L"#cfg yurisMessage=1\r\n#table yuris nameCg=1\r\n", L"#cfg yurisMessage=1\r\n#table yuris logOpen=ES.LOG.INIT\r\n"}) {
        YurisMessage::Log = table(file); same = same && !YurisMessage::Log.on;
        for (const char *label : {"ES.LOG.INIT", "ES.LOG.END", "ES.SEL.SET", "es.SND"}) {
          values[3] = label; Logs.clear(); read.size = 0; YurisMessage::LogOpen = 0;
          YurisMessage::ChoiceText(nullptr, nullptr, &read, &role);
          bool choice = !_stricmp(label, "ES.SEL.SET");
          same = same && Logs.empty() && YurisMessage::LogOpen == 0 && (choice ? std::string((char *)out, read.size) == first : read.size == 0);
        }
      }
      Check(same, "backlog: without the two labels every GOSUB is read as on base, nothing is said");
    }
    YurisMessage::On = 0; YurisMessage::Hiding = 0; YurisMessage::Log = Config();
#endif
  }
  printf("yuris message: %d failure(s)\n", Failures);
  return Failures;
}
