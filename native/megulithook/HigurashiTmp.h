// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once

namespace MeguLit07th
{
  // Called on the Unity game thread. A request before the first binding applies to the next renderer.
  void BindController(void *controller);
  bool Apply(bool hidden);

  template<class Renderer> class Projection
  {
    Renderer renderer;
    bool hidden = false, saved = false, originallyEnabled = false;
    void restore()
    {
      if (saved) renderer.write(originallyEnabled);
      saved = false;
    }
  public:
    bool apply(bool requested)
    {
      hidden = requested;
      if (!renderer.get()) return false;
      if (!hidden) restore();
      else if (!saved) {
        if (!renderer.read(originallyEnabled)) return false;
        saved = true;
        renderer.write(false);
      }
      return true;
    }
    void bind(typename Renderer::Target next)
    {
      if (renderer.get() == next) return;
      restore();
      renderer.bind(next);
      apply(hidden);
    }
  };
}
