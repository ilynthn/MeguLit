// SPDX-License-Identifier: GPL-3.0-or-later
// CMVS (Purple software), x86: the text object of a message window and the way of its characters to the screen, found by the shape of
// the code. tools/engine-sigs/cmvs-body.cjs is the reference; both find the same in the same bytes.
//
// A text object keeps
//   +0 the sprite its characters hang on, +4/+8 its place on the canvas, `list` a chain of its characters, `shown` whether it is up.
// A character of the chain: +0 the next one, +4 its sprite's handle, +0Ah the character (Shift-JIS, lead byte high), +14h/+18h its place
// in the object, +1Ch its size, +20h its colour (RRGGBB), +30h set until its appearance is over, +38h how long until it begins.
// `append` puts one character at the end of the chain. Two functions of the program call it for a string: the one that types and the one
// that draws at once; which script command asked for the string says what the string is (CmvsMessageSig.h: 2152h the line, 2154h the
// speaker's name). `tick` is an object's turn in the frame: it shows what is due. A sprite is painted while its field `flag` is set, and
// after its appearance nobody sets it again: a character is hidden by clearing it, and given back by setting it.
//
// Two more things, each only where the program is recognised (its fields are 0 otherwise):
//   - `level`, a field of the script machine: how deep the running script is. The story runs at one level; the system pages and the backlog
//     are scripts of their own, called over it. A row a script draws on a text object of its own (command 210Bh, its handler is `option`)
//     at the level the lines come from (2152h, `line`) is an option; `release` is the handler that takes such an object away (2101h);
//   - `restored`, the third function that calls `append`: it makes the characters of a saved game again, for every text object. `window` is
//     the constructor of a message window, which is given the text object it writes on: that one holds the page.
#pragma once
#include "CodePattern.h"
#include "CmvsMessageSig.h"
namespace CmvsBodySig {
using namespace CodePattern;
static const char Tick[] = "55 8b ec 83 ec 08 53 8b d9 56 89 5d fc 8b b3 {list} 85 f6 75 08 5e 33 c0 5b 8b e5 5d c3 e8 ?? ?? ?? ?? 8b c8 89 4d f8 57 66 0f 1f 44 00 00 83 7e 30 00 0f 84 ?? ?? ?? ?? 8b 46 38";
static const char Due[] = "ff 76 04 8b 0b e8 {>sprite} 8b d8 6a 01 8b cb e8 {>show} 01 7e 40 8b 46 34";
static const char Show[] = "55 8b ec 8b 45 08 89 81 {flag} 5d c2 04 00";
static const char Shown[] = "55 8b ec 8b 45 08 89 81 {shown} 89 45 08 8b 09 5d e9 {>away}";
static const char Append[] = "55 8b ec 83 ec ?? a1 ?? ?? ?? ?? 33 c5 89 45 fc 8b 45 08 8b 55 10 53 56 8b 75 0c 8b d9 57 89 75 ?? 33 f6 6a 44 56 89 45 ?? 89 55 ?? ff 15 ?? ?? ?? ?? 8b f8 89 7d ?? 89 37 8b 8b {list} 85 c9 74";
static const char Fields_[] = "c7 40 30 00 00 00 00 0f 10 01 0f 11 40 08 0f 10 41 10 0f 11 40 18";
// how a string's character is handed to append: its size and colour, its pen
static const char Look[] = "8b 46 7c 89 85 b4 fd ff ff 8b 46 70 89 85 a8 fd ff ff 8b 46 74 89 85 ac fd ff ff 8b 46 1c 89 85 a4 fd ff ff";
static const char Pen[] = "8b 8e 98 00 00 00 8b 86 9c 00 00 00 89 8d 9c fd ff ff 89 85 a0 fd ff ff";
static const char Code[] = "66 89 8d 92 fd ff ff";

static const char Level[] = "8b 8e {level} 81 e2 ff ff ff 3f 03 94 8e ?? ?? ?? ?? 8b c2 5e 5d c2 04 00";
static const char Window[] = "8b 45 0c 89 86 ?? ?? ?? ?? 8b 45 08 89 06 33 c0";

struct Result { bool ok = false; const char *why = ""; unsigned va = 0; Fields f; CmvsMessageSig::Map roles{}; };
inline Result FindAll(const Image &m) {
  Result r; auto no = [&](const char *why) { r.why = why; return r; };
  r.va = m.va; unsigned where = 0; auto once = [&](const char *p) { return Find(m, p, &r.f, &where); };
  if (!once(Tick) || !r.f.set("tick", where) || !once(Due) || where < r.f.get("tick") || where - r.f.get("tick") > 0x100) return no("another text object");
  { const unsigned a = r.f.get("show"); Fields own; if (!m.code(a) || !At(m.at(a), m.at(m.text) + m.textSize, Show, &own, a) || !r.f.set("flag", own.get("flag"))) return no("another sprite"); }
  int put = 0; // several objects are put away in this way; the text object's goes on to the sprites' own function
  for (unsigned i = 0; i < m.textSize; i++) if (Fields own; *m.at(m.text + i) == 0x55 && At(m.at(m.text + i), m.at(m.text) + m.textSize, Shown, &own, m.text + i) && own.get("away") == r.f.get("show")) { put++; r.f.set("shown", own.get("shown")); }
  if (put != 1) return no("another way to put an object away");
  if (!once(Append) || !r.f.set("append", where) || !once(Fields_) || where < r.f.get("append") || where - r.f.get("append") > 0x140) return no("another character");
  for (const char *p : {Look, Pen, Code}) { Fields own; if (!Find(m, p, &own, nullptr)) return no("another way to a character"); }
  // the two functions that write a string: the pair whose callers the script commands of the line and of the name reach
  const CmvsMessageSig::View v{m.mem, m.size, m.va, m.text - m.va, m.text - m.va + m.textSize};
  std::vector<unsigned> writers; const std::vector<Call> calls = Calls(m);
  for (const Call &c : calls) if (c.to == r.f.get("append")) { const unsigned owner = Owner(calls, c.at), f = owner ? owner - m.va : 0; bool seen = !f; for (unsigned w : writers) seen |= w == f; if (!seen) writers.push_back(f); }
  int n = 0;
  if (writers.size() <= 6) for (unsigned typed : writers) for (unsigned at_once : writers) {
    CmvsMessageSig::Map map; if (typed == at_once || !CmvsMessageSig::Build(m.mem, m.size, m.va, v.lo, v.hi, typed, at_once, &map)) continue;
    n++; r.roles = map; r.f.set("typed", m.va + typed); r.f.set("atOnce", m.va + at_once);
  }
  if (n != 1) return no("the script commands of the line and the name");
  Fields own;
  if (Find(m, Level, &own, &where) && r.f.set("level", own.get("level"))) {
    auto handler = [&](const char *name, unsigned command) { const unsigned h = v.CallAt(v.Word(r.roles.table + (command - 0x2000) * 4) - m.va); r.f.set(name, m.va + h); };
    handler("line", CmvsMessageSig::BodyCommand); handler("option", CmvsMessageSig::ObjectAtOnce); handler("release", 0x2101);
  }
  if (writers.size() == 3 && Find(m, Window, &own, &where)) {
    r.f.set("window", Owner(calls, where));
    for (unsigned w : writers) if (m.va + w != r.f.get("typed") && m.va + w != r.f.get("atOnce")) r.f.set("restored", m.va + w);
  }
  r.ok = true; return r;
}
}
