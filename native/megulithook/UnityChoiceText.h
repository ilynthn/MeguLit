// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
// MeguLit 2026-12-08: the choice labels of a Unity framework that keeps them in a field of its own component (UnityRoles.h, role
// Choice: Utage's AdvUguiSelection.text / textMeshPro), reported with their place on screen and, when the game's diff asks,
// drawn at alpha 0 so that the reader draws them in place (the channel names and options already use: hookGlyphExtra ->
// OverlayPlacement.extras). The wire is the one Naninovel's choices already speak (NaninovelChoices.h, HookBridge EngineInfo,
// core/naninovel-ui-source.cjs choice): add / box / remove / clear on one panel per game.
//   draw.unityChoiceBoxes ("#cfg ... unityChoiceBoxes=1"): report the labels and their boxes; nothing of the game changes.
//   draw.unityChoiceHide  ("#cfg ... unityChoiceHide=1"): also draw the label at alpha 0 while the dialogue stream is switched on.
// Everything runs on Unity's main thread: the text setters (UnityEngine.cpp observed_text -> Set) and the canvas update the
// uGUI hide already hooks (Il2cppUiHide::Frame -> Tick). Only property getters of the game are called; the text is never written.
// The place of each character is an estimate from the label itself: its rectangle, alignment, font size and preferred width
// (a full-width character one em, a half-width one half of it, scaled to the preferred width), projected through the label's
// transform and its canvas camera. The label's own mesh is not read, so the same code serves uGUI and TextMeshPro, Mono and IL2CPP.
// The geometry (Estimate, Project) has no Windows or LunaHook types: selftest/uihide.cpp runs it on its own.
#include <algorithm>
#include <cmath>
#include <string>
#include <vector>

namespace UnityChoiceText
{
  struct Rect { float x, y, w, h; };
  struct Box { int l, t, r, b; };
  struct Matrix
  {
    float m[16]; // Unity's Matrix4x4 is column-major
    void apply(float x, float y, float z, float w, float out[4]) const
    {
      for (int i = 0; i < 4; i++) out[i] = m[i] * x + m[i + 4] * y + m[i + 8] * z + m[i + 12] * w;
    }
  };
  // screen pixels, y down, of a point in a transform's local space. camera false: an overlay canvas, world units are pixels
  struct Projection
  {
    int height;
    bool camera;
    Matrix view, projection;
    Rect viewport;
    bool point(const Matrix &transform, float x, float y, float &sx, float &sy) const
    {
      float p[4];
      transform.apply(x, y, 0, 1, p);
      if (!camera) { sx = p[0]; sy = height - p[1]; return true; }
      float v[4], c[4];
      view.apply(p[0], p[1], p[2], p[3], v);
      projection.apply(v[0], v[1], v[2], v[3], c);
      if (!(c[3] > 0 || c[3] < 0)) return false;
      sx = viewport.x + (1 + c[0] / c[3]) * viewport.w / 2;
      sy = height - (viewport.y + (1 + c[1] / c[3]) * viewport.h / 2);
      return true;
    }
    bool box(const Matrix &transform, float x0, float y0, float x1, float y1, Box &out) const
    {
      float xs[4], ys[4];
      if (!point(transform, x0, y0, xs[0], ys[0]) || !point(transform, x1, y1, xs[1], ys[1]) ||
          !point(transform, x0, y1, xs[2], ys[2]) || !point(transform, x1, y0, xs[3], ys[3])) return false;
      out = {(int)std::lround(*std::min_element(xs, xs + 4)), (int)std::lround(*std::min_element(ys, ys + 4)),
             (int)std::lround(*std::max_element(xs, xs + 4)), (int)std::lround(*std::max_element(ys, ys + 4))};
      return true;
    }
  };
  /* 2027-01-02: a build may have stripped Camera's two matrix getters and kept WorldToScreenPoint. Where the camera puts five points
     (origin, one step along each world axis, one step along all three) gives the same way to the screen: under a perspective camera
     x * depth and y * depth go evenly with the place, under an orthographic one x and y do; the fifth point tells which, and that
     the answers make sense at all. seen: screen pixels from the lower left and the depth. false: no such camera */
  struct Seen { float x, y, z; };
  inline bool FromPoints(const float origin[3], float step, const Seen seen[5], Projection &p)
  {
    double best = 1; // pixels
    bool found = false;
    if (!(step > 0) || !(p.viewport.w > 0) || !(p.viewport.h > 0)) return false;
    for (int perspective = 1; perspective >= 0; perspective--)
    {
      double q[5][3], all[3];
      for (int i = 0; i < 5; i++)
      {
        const double w = perspective ? seen[i].z : 1;
        q[i][0] = seen[i].x * w; q[i][1] = seen[i].y * w; q[i][2] = w;
      }
      for (int k = 0; k < 3; k++) all[k] = q[1][k] + q[2][k] + q[3][k] - 2 * q[0][k];
      if (!(q[0][2] > 0) || !(all[2] > 0)) continue;
      const double off = (std::max)(std::fabs(all[0] / all[2] - seen[4].x), std::fabs(all[1] / all[2] - seen[4].y));
      if (!(off < best)) continue;
      best = off; found = true;
      p.view = Matrix{}; p.projection = Matrix{};
      for (int i = 0; i < 4; i++) p.view.m[i * 5] = 1;
      for (int i = 0; i < 3; i++) p.view.m[12 + i] = -origin[i];
      for (int axis = 0; axis < 4; axis++) // the fourth column is the origin itself
      {
        double c[3];
        for (int k = 0; k < 3; k++) c[k] = axis < 3 ? (q[axis + 1][k] - q[0][k]) / step : q[0][k];
        p.projection.m[axis * 4] = (float)(2 * (c[0] - p.viewport.x * c[2]) / p.viewport.w - c[2]);
        p.projection.m[axis * 4 + 1] = (float)(2 * (c[1] - p.viewport.y * c[2]) / p.viewport.h - c[2]);
        p.projection.m[axis * 4 + 3] = (float)c[2];
      }
    }
    return found;
  }
  // half-width: ASCII and the half-width kana block; everything else takes a full em
  inline float Advance(wchar_t c) { return c < 0x2000 || (c >= 0xff61 && c <= 0xff9f) ? .5f : 1.f; }
  // One local-space box per character of text (a tag is not text, a blank has a box of its own width), on one row.
  // rect: the label's rectangle (y up). em: the font size in local units. preferred: the text's preferred width, 0 when unknown.
  // horizontal / vertical: 0 start, 1 middle, 2 end (left / centre / right, top / middle / bottom).
  struct Cell { float x0, y0, x1, y1; };
  inline std::vector<Cell> Estimate(const std::wstring &text, Rect rect, float em, float preferred, int horizontal, int vertical)
  {
    std::vector<float> advances;
    bool tag = false;
    float total = 0;
    for (wchar_t c : text)
    {
      if (c == L'<') { tag = true; continue; }
      if (tag) { if (c == L'>') tag = false; continue; }
      if (c == L'\r' || c == L'\n') continue;
      advances.push_back(Advance(c) * em);
      total += advances.back();
    }
    std::vector<Cell> cells;
    if (advances.empty() || !(em > 0) || !(total > 0)) return cells;
    float width = preferred > 0 && preferred < rect.w * 1.5f ? preferred : total;
    const float k = width / total;
    const float left = horizontal == 1 ? rect.x + (rect.w - width) / 2 : horizontal == 2 ? rect.x + rect.w - width : rect.x;
    const float top = vertical == 1 ? rect.y + (rect.h + em) / 2 : vertical == 2 ? rect.y + em : rect.y + rect.h;
    float x = left;
    for (float a : advances) { cells.push_back({x, top - em, x + a * k, top}); x += a * k; }
    return cells;
  }
  // TextMeshPro's TextAlignmentOptions (bit flags) and uGUI's TextAnchor (0..8, row major) as start / middle / end
  inline void Alignment(bool tmp, int value, int &horizontal, int &vertical)
  {
    if (tmp)
    {
      horizontal = (value & 0x2) ? 1 : (value & 0x4) ? 2 : 0;
      vertical = (value & 0x200) ? 1 : (value & 0x400) ? 2 : 0;
      return;
    }
    if (value < 0 || value > 8) value = 4;
    horizontal = value % 3;
    vertical = value / 3;
  }
}
