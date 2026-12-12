// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
/* YU-RIS: the game's own backlog page on and off, for the backlog channel (docs/hide-layers.md "Backlog channel").
   ERIS enters a mode by calling its labels by name: the mode manager evaluates GOSUB <mode> + ".INIT" when the page comes up
   and <mode> + ".END" when it is taken down (女装山脈 0.450: ES.LOG.INIT builds the page, ES.LOG.END removes its layers;
   neither is called by a literal, the label is put together at run time). The GOSUB hook of YurisMessage.h sees the label
   after the evaluation, so with the version's two label names in the control file (draw.engineTable, the yuris line)
     #table yuris ... logOpen=ES.LOG.INIT logClose=ES.LOG.END
   it says
     ToMe_ENGINE_LOG engine=yuris ev=open      /      ToMe_ENGINE_LOG engine=yuris ev=close
   A page event alone never hides a glyph. The additional layer description and the independent backlog switch
   enable YurisLogRows.h for the ERIS font commands of a confirmed version. */
#include "YurisNamePlate.h"
#include <cstring>
#include <string>

namespace YurisBacklog {
struct Config {
  bool on = false; char open[48] = {0}, close[48] = {0};
  // The same evaluated GOSUB table describes choice buttons independently of history.
  bool choices = false; char choiceLayer[32] = {0}, target[24] = {0};
  bool rows = false; int cg = -1, w = 0, h = 0;
  char layer[24] = {0}, draw[48] = {0}, ready[48] = {0};
};
enum Event { None = 0, Open = 1, Close = 2 };

static bool Label(const std::string &v, char *out, size_t cap) {
  if (v.empty() || v.size() >= cap) return false;
  for (char ch : v) if (!(ch == '_' || ch == '.' || ch == '-' || (ch >= '0' && ch <= '9') || (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z'))) return false;
  memcpy(out, v.c_str(), v.size() + 1); return true;
}
// one "#table yuris ..." line (ASCII): both labels or nothing; the line's other fields are other features'
static bool Parse(const std::string &line, Config *c) {
  Config out; int fields = 0, layout = 0, buttons = 0; bool valid = true, canvas = false, choices = true;
  if (line.compare(0, 13, "#table yuris ")) return false;
  for (size_t begin = 13; begin < line.size();) {
    while (begin < line.size() && line[begin] == ' ') begin++;
    size_t end = line.find(' ', begin); if (end == std::string::npos) end = line.size();
    std::string token = line.substr(begin, end - begin); begin = end;
    size_t eq = token.find('='); if (eq == std::string::npos) continue;
    std::string k = token.substr(0, eq), v = token.substr(eq + 1);
    if (k == "logOpen") { if (!Label(v, out.open, sizeof out.open)) return false; fields |= 1; }
    else if (k == "logClose") { if (!Label(v, out.close, sizeof out.close)) return false; fields |= 2; }
    else if (k == "logCg") { valid &= !(layout & 1) && YurisNamePlate::Number(v, 0, 255, &out.cg); layout |= 1; }
    else if (k == "logLayer") { valid &= !(layout & 2) && Label(v, out.layer, sizeof out.layer); layout |= 2; }
    else if (k == "logDraw") { valid &= !(layout & 4) && Label(v, out.draw, sizeof out.draw); layout |= 4; }
    else if (k == "logReady") { valid &= !(layout & 8) && Label(v, out.ready, sizeof out.ready); layout |= 8; }
    else if (k == "canvas") { canvas = !(layout & 16) && YurisNamePlate::Pair(v, &out.w, &out.h); layout |= 16; }
    else if (k == "choiceLayer") { choices &= !(buttons & 1) && Label(v, out.choiceLayer, sizeof out.choiceLayer); buttons |= 1; }
    else if (k == "choiceTarget") { choices &= !(buttons & 2) && Label(v, out.target, sizeof out.target); buttons |= 2; }
  }
  canvas = canvas && out.w >= 320 && out.w <= 8192 && out.h >= 240 && out.h <= 8192;
  out.choices = choices && canvas && buttons == 3;
  out.on = fields == 3 && _stricmp(out.open, out.close);
  if (!out.on && !out.choices) return false;
  out.rows = out.on && valid && layout == 31 && canvas &&
             _stricmp(out.draw, out.ready) && _stricmp(out.draw, out.open) && _stricmp(out.draw, out.close) &&
             _stricmp(out.ready, out.open) && _stricmp(out.ready, out.close);
  *c = out; return true;
}
// the control file (UTF-16LE): its "#table yuris" line, anywhere
static Config FromControl(const unsigned char *raw, size_t bytes) {
  Config c; std::string line; size_t at = bytes >= 2 && raw[0] == 0xff && raw[1] == 0xfe ? 2 : 0;
  for (; at + 2 <= bytes; at += 2) {
    unsigned ch = raw[at], high = raw[at + 1];
    if (high || ch == '\n' || ch == '\r') { if (!high && Parse(line, &c)) return c; line.clear(); continue; }
    if (ch < 0x20 || ch > 0x7e) { line.clear(); continue; }
    line += (char)ch;
  }
  if (Parse(line, &c)) return c;
  return Config();
}
// the label a GOSUB was evaluated to: the page coming up, going away, or neither
static Event At(const Config &c, const char *label) {
  if (!c.on || !label) return None;
  if (!_stricmp(label, c.open)) return Open;
  if (!_stricmp(label, c.close)) return Close;
  return None;
}
static const char *Line(Event e) { return e == Open ? "ToMe_ENGINE_LOG engine=yuris ev=open" : e == Close ? "ToMe_ENGINE_LOG engine=yuris ev=close" : ""; }
}
