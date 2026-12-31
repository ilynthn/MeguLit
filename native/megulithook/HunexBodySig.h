// SPDX-License-Identifier: GPL-3.0-or-later
// HuneX GGE, 64-bit (魔法使いの夜（魔法使之夜） on PC): where the program lays out a message, types it and puts a frame together (draw.engineBody,
// docs/engine-hunex-embed.md). Read from the shape of the code, no address is written down; bytes only, no Windows call
// (selftest/hunexbody.cpp). Read on one program; a build that differs in any of this is left alone.
//   build(text, line, chars, ...)   lays out one text: makes each character's picture and hands it to submit
//   submit(list, item)              one laid out character: when it appears, where it stands, its pictures, the reading over it
//   layout(message, chars, flag)    the story message's own use of build; the other callers are menus, the log and notes
//   type(message)                   paints the characters whose time has come on the message's page; 0: all of them are there
//   render(scene, target, ..)       one frame: puts together every sprite to be seen, the page of the messages among them, and draws them
#pragma once
#include "LucaBodySig.h"
namespace HunexBodySig {
using LucaBodySig::u8; using LucaBodySig::u32; using LucaBodySig::Image; using LucaBodySig::All; using LucaBodySig::In;
struct Found {
  u32 build = 0, submit = 0, layout = 0, type = 0, render = 0, pageOf = 0; // routines
  u32 list = 0, styleOf = 0;                                               // in a text: its characters, the number of its style
  u32 styles = 0;                                                          // the program's list of styles (begin, end), 58h each, +20h the size
  int letter = 0;                                                          // where build keeps the character, from its own stack pointer
  u32 text = 0, elapsed = 0, layer = 0, layers = 0, origin = 0;            // in a message: its text, ms since it began, its layer; in a page: its layers, where the next message begins
  u32 sprites = 0;                                                         // in the scene: its sprites
  u32 shown = 0, covered = 0;                                              // in a sprite: drawn if `shown` and not `covered`
};
inline bool Marked(const Image &m) { // the title of the main window's class
  static const char mark[] = "HGGE - Main window"; u8 wide[2 * sizeof mark]; for (size_t i = 0; i < sizeof mark; i++) { wide[2 * i] = (u8)mark[i]; wide[2 * i + 1] = 0; }
  for (u32 i = m.hi; i + sizeof wide <= m.size; i += 2) if (m.b[i] == 'H' && !std::memcmp(m.b + i, wide, sizeof wide)) return true;
  return false;
}
inline u32 Goes(const Image &m, u32 call) { return call + 5 + m.at<u32>(call + 1); }
inline std::set<u32> Callers(const Image &m, u32 to) { std::set<u32> out; for (u32 i = m.lo; i + 5 <= m.hi; i++) if (m.b[i] == 0xe8 && Goes(m, i) == to) if (const u32 r = m.routine(i)) out.insert(r); return out; }
inline u32 Before(const Image &m, u32 at, u32 reach, const char *pattern) { const auto v = All(m, at - reach, at, pattern); return v.empty() ? 0 : v.back(); }
// what is missing, or nullptr: all found
inline const char *Find(const Image &m, Found *f) {
  // after submit the text remembers the character: mov rax,[rbp+letter]; movzx ecx,word [rax]; mov [r15+..],cx
  const auto last = All(m, m.lo, m.hi, "48 8b 45 ? 0f b7 08 66 41 89 8f"); if (last.size() != 1 || !(f->build = m.routine(last[0]))) return "no layout";
  const u32 list = Before(m, last[0], 0x60, "49 8d 8f ? ? ? ? e8"); const u32 given = list ? Before(m, list, 0x20, "49 8d 8f ? ? ? ? e8") : 0; // submit, then a look at the list's end
  if (!given || m.at<u32>(given + 3) != m.at<u32>(list + 3)) return "no characters";
  f->list = m.at<u32>(given + 3); f->submit = Goes(m, given + 7); if (f->submit < m.lo || f->submit >= m.hi || !m.routine(f->submit)) return "no characters";
  // lea rbp,[rsp-a]; mov eax,b; call; sub rsp,rax: the frame of build
  const auto frame = All(m, f->build, f->build + 64, "48 8d ac 24 ? ? ? ? b8 ? ? ? ? e8 ? ? ? ? 48 2b e0"); if (frame.size() != 1) return "no frame";
  f->letter = m.at<int>(frame[0] + 4) + m.at<int>(frame[0] + 9) + (signed char)m.b[last[0] + 3]; if (f->letter < 0 || f->letter > 0x4000) return "no frame";
  const auto style = In(m, f->build, "45 8b 87 ? ? ? ? 48 8b 0d ? ? ? ? 4c 8b 0d ? ? ? ?"); if (style.size() != 1) return "no style";
  f->styleOf = m.at<u32>(style[0] + 3); f->styles = style[0] + 21 + m.at<u32>(style[0] + 17); if (f->styles + 16 > m.size || In(m, f->build, "49 6b d0 58").empty()) return "no style";
  // the page a message is written on, looked up by its number: rax=[message+20h] the scene, rdx=[message+68h] the number
  const auto page = All(m, m.lo, m.hi, "57 48 83 ec 20 48 8b 41 20 33 ff 48 8b 51 68 4c 8b 80 50 01 00 00"); if (page.size() != 1) return "no page"; f->pageOf = m.routine(page[0]);
  const auto users = Callers(m, f->build); for (u32 r : Callers(m, f->pageOf)) if (users.count(r)) { if (f->layout) return "no message"; f->layout = r; } if (!f->layout) return "no message";
  const auto origin = In(m, f->layout, "48 8b 9b ? ? ? ? 48 8b 4f 20"); if (origin.size() != 1) return "no origin"; f->origin = m.at<u32>(origin[0] + 3);
  const auto layer = In(m, f->layout, "8b 47 ? 83 f8 10 73 ? 48 8d 0c c0 48 8b 83 ? ? ? ? 48 8b 14 c8"); if (layer.size() != 1) return "no layer";
  f->layer = m.b[layer[0] + 2]; f->layers = m.at<u32>(layer[0] + 15);
  for (u32 i : In(m, f->layout, "e8")) if (Goes(m, i) == f->build) if (const u32 t = Before(m, i, 0x60, "48 8d 8f ? ? ? ?")) f->text = m.at<u32>(t + 3);
  if (!f->text || f->text > 0x1000) return "no text";
  // the typing walks the list of the message's text: mov rax,[message+elapsed]; xorps xmm0,xmm0; cvtsi2sd xmm0,rax; ... comisd xmm0,[character]
  for (u32 i : All(m, m.lo, m.hi, "48 8b 86 ? ? ? ? 0f 57 c0 f2 48 0f 2a c0")) { if (f->type) return "no typing"; f->type = m.routine(i); f->elapsed = m.at<u32>(i + 3); }
  if (!f->type || !Callers(m, f->pageOf).count(f->type) || In(m, f->type, "66 0f 2f 43 10").size() != 1) return "no typing";
  // a sprite is skipped unless [r12+shown] and when [r12+covered]
  const auto shown = All(m, m.lo, m.hi, "41 8b 44 24 ? 85 c0 0f 84 ? ? ? ? 49 8b 04 24 48 8b 50 40"); const u32 draws = shown.size() == 1 ? m.routine(shown[0]) : 0; if (!draws) return "no frame of sprites";
  const auto covered = All(m, shown[0], shown[0] + 48, "41 8b 44 24 ? 85 c0 0f 85"); if (covered.size() != 1) return "no frame of sprites";
  f->shown = m.b[shown[0] + 4]; f->covered = m.b[covered[0] + 4];
  // the frame: puts together what changed in each sprite that is to be seen, then has them drawn
  const auto whole = Callers(m, draws); if (whole.size() != 1) return "no frame of sprites"; f->render = *whole.begin();
  // the scene's sprites, a std::map from the lowest to the uppermost: mov rdi,[r15+sprites]; mov r13d,1; mov rbx,[rdi]; cmp rbx,rdi
  const auto sprites = In(m, f->render, "49 8b bf ? ? ? ? 41 bd 01 00 00 00 48 8b 1f 48 3b df"); if (sprites.size() != 1) return "no list of sprites"; f->sprites = m.at<u32>(sprites[0] + 3);
  return nullptr;
}
}
