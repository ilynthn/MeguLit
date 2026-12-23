// SPDX-License-Identifier: GPL-3.0-or-later
// Wolf RPG Editor: one routine draws a text object (message window, options, the text pictures of an event). It is the one that can say
// "Can't Draw Message.". The main loop calls it twice for the message window and twice for the options: first to move the text on
// (flag 0), then to draw it (flag 1), in that order and close together. Everything else that calls it draws something else.
#pragma once
#include "DxTextSig.h"
namespace WolfBodySig {
using CodePattern::Image; using DxTextSig::Site;
struct Hit { unsigned draw = 0, update = 0, render = 0; }; // the routine; where its two calls for the message window return to
inline int Flag(const Image &m, unsigned at) {
  if (at - m.text < 14) return -1;
  const unsigned char *p = m.at(at);
  for (int k = 2; k < 13; k++) if (p[-k] == 0x6a && p[1 - k] <= 1) return p[1 - k];
  return -1;
}
inline bool Wolf(const Image &m, unsigned *say) {
  static const char text[] = "Can't Draw Message";
  const unsigned char *e = m.mem + m.size, *p = std::search(m.mem, e, (const unsigned char *)text, (const unsigned char *)text + sizeof text - 1);
  if (p == e) return false;
  *say = m.va + (unsigned)(p - m.mem); return true;
}
inline Hit Find(const Image &m, const std::vector<Site> &calls, unsigned say) {
  Hit hit; int found = 0; unsigned from = 0;
  const unsigned char *b = m.at(m.text), *e = b + m.textSize, *p = std::search(b, e, (const unsigned char *)&say, (const unsigned char *)&say + 4);
  if (p == e) return hit;
  from = m.text + (unsigned)(p - b);
  for (size_t i = 0, n; i < calls.size(); i += n) {
    for (n = 1; i + n < calls.size() && calls[i + n].to == calls[i].to;) n++;
    if (calls[i].to >= from || from - calls[i].to >= 0x9000) continue;
    for (size_t k = i; k + 3 < i + n; k++)
      if (Flag(m, calls[k].at) == 0 && Flag(m, calls[k + 1].at) == 1 && Flag(m, calls[k + 2].at) == 0 && Flag(m, calls[k + 3].at) == 1 && calls[k + 3].at - calls[k].at < 0x4000) {
        hit.draw = calls[i].to; hit.update = calls[k].at + 5; hit.render = calls[k + 1].at + 5; found++;
      }
  }
  return found == 1 ? hit : Hit();
}
}
