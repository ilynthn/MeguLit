// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once

// CanvasRenderer applies its alpha after TMP layout and vertex reveal effects.
namespace NaninovelPrinterAlpha {
template<class Canvas> class Projection {
  Canvas canvas;
  bool hidden = false, saved = false;
  float original = 0;
public:
  void *get() { return canvas.get(); }
  void apply(bool hide) {
    hidden = hide;
    if (hide && !saved && canvas.read(original)) {
      saved = true;
      canvas.write(0);
    } else if (!hide && saved) {
      canvas.write(original);
      saved = false;
    }
  }
  void refresh() {
    float alpha;
    if (hidden && saved && canvas.read(alpha) && alpha != 0) canvas.write(0);
  }
  void bind(void *next) {
    if (next && canvas.get() == next) return;
    bool hide = hidden;
    apply(false);
    canvas.bind(next);
    apply(hide);
  }
};
}
