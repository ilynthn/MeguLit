// SPDX-License-Identifier: GPL-3.0-or-later
// MeguLit 2026-12-24 draw.artemisLines (control line "#layerlines", "#layerlines hide" while the reader hides the game's text): the
// dialogue of an Artemis game nobody calibrated, read off the engine's own text layer: which characters it laid out and where each
// one stands. The size a script gives a font is not the size on the screen and no tag says where a row breaks; the engine's objects do.
//
// A text layer keeps rows, a row keeps blocks (what may not be torn apart), a block keeps its characters and the characters of the
// reading above it: vectors of objects of the classes COneLine, COneBlock and COneChar. The classes are known by the names the
// compiler left beside their method tables, and a vector by what stands in it, so no build has offsets of its own here; only the
// place of an object (the two floats behind its first two words, and half its picture's size) is the same in every build seen,
// 32- and 64-bit. A character object holds no character: the text is put together from the layout calls, and it counts only while
// the layer holds exactly as many characters.
//
// Everything runs on the thread the scripts and the window run on: the layout call (Piece), and a message of our own between two
// frames (Frame, ArtemisBody.h). The layer is hidden as a layer (ArtemisBody.h). A layer that cannot be read is left to the
// write-back and the text streams ("lost"). What is said: LineReport.h, one and the same wire. The matrix of
// a layer carries the scale of the whole picture in a build that fits it to the window itself: the places are the window's then, and its
// size goes with them. Without a scale they are the canvas's; 1x1 says so, and core/unity-lines.cjs, which knows the canvas, puts it there.
#pragma once
#include "ArtemisBody.h"
#include "UnityLineCells.h"
#include "LineReport.h"
#include "EngineLearned.h"
namespace ArtemisLines {
using ArtemisTags::Peek;
static const unsigned W = sizeof(uintptr_t);
enum Kind { Other, Row, Block, Char, Matrix, Picture };
volatile int Asked = 0;                       // 1: report, 2: hide as well
int (*ColourOf)(const char *id) = nullptr;     // the colour the scripts asked for the text of this layer, -1 = none (ArtemisTags.h)
bool (*Shown)(const char *id) = nullptr;      // no layer on this path was switched off by the scripts (ArtemisLayers.h)
struct Reading { size_t at, count; std::wstring text; };
struct Page {
  uintptr_t object = 0, table = 0;
  char id[24] = "", name[24] = "";            // as the scripts call the layer, as ArtemisBody does
  std::wstring text;
  std::vector<Reading> readings;
  bool lost = false, broken = false;          // this page is not all there; this layer cannot be read or hidden
  unsigned order = 0; int sentences = 0, colour = -1; float em = 0;
  ULONGLONG since = 0;
  UnityLineCells::Pace pace;
};
static std::vector<Page> Pages;
static std::map<uintptr_t, Kind> Tables;                       // method table -> class
static std::map<std::pair<uintptr_t, int>, unsigned> Offsets; // (method table, class) -> where the objects of that class are kept
static LineReport::Told ToldLine;
static std::wstring NextReading;
static volatile ULONGLONG LastPiece = 0;                       // the watch thread reads it, and nothing else of this file
static unsigned Order = 0, Numbers = 0;
static bool On = false, Lost = false, Placed = false;

static Kind KindOf(uintptr_t object) {
  uintptr_t table, col, type; char name[72] = "";
  if (!object || object % W || !Peek(object, &table, W) || !table || table % W) return Other;
  auto known = Tables.find(table); if (known != Tables.end()) return known->second;
  Kind kind = Other;
  if (Peek(table - W, &col, W) && col && !(col % 4)) {
#ifdef _WIN64
    unsigned head[6]; type = Peek(col, head, sizeof(head)) && head[0] == 1 ? col - head[5] + head[3] : 0;
#else
    if (!Peek(col + 12, &type, W)) type = 0;
#endif
    if (type && Peek(type + 2 * W, name, sizeof(name) - 1)) {
      name[sizeof(name) - 1] = 0;
      if (!strcmp(name, ".?AVCOneLine@CTextLayer@artemis@@")) kind = Row;
      else if (!strcmp(name, ".?AVCOneBlock@COneLine@CTextLayer@artemis@@")) kind = Block;
      else if (!strcmp(name, ".?AVCOneChar@COneBlock@COneLine@CTextLayer@artemis@@") || !strcmp(name, ".?AVCLinkableOneChar@CLinkableTextLayer@artemis@@")) kind = Char;
      else if (!strcmp(name, ".?AVCMatrix2D@artemis@@")) kind = Matrix;
      else if (strstr(name, "Layer@artemis@@") && !strstr(name, "TextLayer")) kind = Picture;
    }
  }
  if (Tables.size() > 4096) Tables.clear();
  return Tables[table] = kind;
}
static bool Vector(uintptr_t at, std::vector<uintptr_t> &out) {
  uintptr_t v[3]; out.clear();
  if (!Peek(at, v, sizeof(v)) || v[0] > v[1] || v[1] > v[2] || (v[0] | v[1] | v[2]) % W || (v[1] - v[0]) / W > 2000) return false;
  if (v[0] == v[1]) return true;
  out.resize((v[1] - v[0]) / W);
  return Peek(v[0], out.data(), v[1] - v[0]);
}
// Where an object keeps its objects of one class, 0 while there are none to know it by. A matrix is a member, a picture is held by its
// address, the others are vectors.
static unsigned Where(uintptr_t object, Kind kind, unsigned size) {
  uintptr_t table; if (!Peek(object, &table, W)) return 0;
  const auto key = std::make_pair(table, (int)kind);
  auto known = Offsets.find(key); if (known != Offsets.end()) return known->second;
  for (unsigned at = 2 * W; at < size; at += W) {
    if (kind == Matrix) { if (KindOf(object + at) != Matrix) continue; }
    else if (kind == Picture) { uintptr_t held; if (!Peek(object + at, &held, W)) return 0; if (KindOf(held) != Picture) continue; }
    else {
      uintptr_t v[3], first;
      if (!Peek(object + at, v, sizeof(v))) return 0;
      if (!v[0] || v[0] >= v[1] || v[1] > v[2] || (v[0] | v[1] | v[2]) % W || (v[1] - v[0]) / W > 2000 || !Peek(v[0], &first, W) || KindOf(first) != kind) continue;
    }
    return Offsets[key] = at;
  }
  return 0;
}
// for ArtemisBody::MatrixOf
static uintptr_t MatrixIn(uintptr_t object) { const unsigned at = Where(object, Matrix, 0x200); return at ? object + at : 0; }
static bool Children(uintptr_t object, Kind kind, std::vector<uintptr_t> &out, unsigned skip = 0) {
  const unsigned at = Where(object, kind, kind == Row ? 0xc00 : 0x200);
  out.clear();
  if (!at) return true;
  if (!Vector(object + at + skip * 3 * W, out)) return false;
  for (auto child : out) if (KindOf(child) != kind) return false;
  return true;
}
// how many characters stand in the layer, readings apart; -1: not a layer as this file knows it
static int Count(uintptr_t object) {
  std::vector<uintptr_t> rows, blocks, chars; int n = 0;
  if (!Children(object, Row, rows)) return -1;
  for (auto row : rows) {
    if (!Children(row, Block, blocks)) return -1;
    for (auto block : blocks) { if (!Children(block, Char, chars)) return -1; n += (int)chars.size(); }
  }
  return n;
}
struct Display { float x, y, alpha, ax, ay; };
static bool Place(uintptr_t object, Display &d) {
  auto fine = [](float v) { return v > -20000 && v < 20000; }; // no NaN either
  return Peek(object + 2 * W, &d, sizeof(d)) && fine(d.x) && fine(d.y) && fine(d.ax) && fine(d.ay);
}
// The place of a character is its cell's corner; the picture of it hangs in that cell as far below and beside the corner as its font says
// (2026-12-25: a font with much room over its letters, every line stood a third of a character above the game's). The picture is a layer,
// and a layer has the part with its place two words further in than a character. No picture: a blank
static bool Hangs(uintptr_t character, float &x, float &y) {
  Display d; uintptr_t held; x = y = 0;
  const unsigned at = Where(character, Picture, 0x200);
  if (!at || !Peek(character + at, &held, W) || KindOf(held) != Picture || !Place(held + 2 * W, d) || std::fabs(d.x) > 400 || std::fabs(d.y) > 400) return false;
  x = d.x; y = d.y; return true;
}
enum Read { Good, Later, Never };
// The characters of the page with their places in the picture the engine composes. Later: the engine has not placed them yet
static Read Measure(Page &page, std::vector<std::wstring> &cells, float &em, std::wstring &signature, bool &scaled) {
  using namespace UnityLineCells;
  const unsigned at = Where(page.object, Matrix, 0x200);
  float m[6]; // a b x / c d y
  if (!at || !Peek(page.object + at + W, m, sizeof(m))) return Never;
  if (!(m[0] > .05f && m[0] < 20) || !(m[4] > .05f && m[4] < 20) || std::fabs(m[1]) > .01f || std::fabs(m[3]) > .01f || !(std::fabs(m[2]) < 20000) || !(std::fabs(m[5]) < 20000)) return Later;
  scaled = std::fabs(m[0] - 1) > .002f || std::fabs(m[4] - 1) > .002f;
  std::vector<uintptr_t> rows, blocks, chars, above;
  std::vector<Ink> inks; std::vector<Cell> readings; std::vector<float> steps, faces;
  if (!Children(page.object, Row, rows)) return Never;
  size_t n = 0;
  for (size_t r = 0; r < rows.size(); r++) {
    Display row, block, one;
    if (!Children(rows[r], Block, blocks) || !Place(rows[r], row)) return Never;
    if (r) inks.push_back({0, 0, 0, 0, L'\n', false, false});
    bool before = false; float last = 0;
    for (auto b : blocks) {
      if (!Children(b, Char, chars) || !Place(b, block)) return Never;
      auto box = [&](uintptr_t c, Ink &k) {
        if (!Place(c, one)) return false;
        float in, down; Hangs(c, in, down);
        const float x = row.x + block.x + one.x + in, y = row.y + block.y + one.y + down;
        k.x0 = m[0] * x + m[2]; k.x1 = m[0] * (x + 2 * one.ax) + m[2]; k.y0 = m[4] * y + m[5]; k.y1 = m[4] * (y + 2 * one.ay) + m[5];
        k.drawn = one.ax > 0 && one.ay > 0;
        return true;
      };
      const size_t from = n;
      for (auto c : chars) {
        if (n >= page.text.size()) return Never;
        Ink k{}; k.c = page.text[n++]; k.reading = false;
        if (!box(c, k)) return Never;
        k.drawn = k.drawn && !Blank(k.c);
        inks.push_back(k);
        if (!k.drawn || Narrow(k.c)) { before = false; continue; }
        const float middle = (k.x0 + k.x1) / 2;
        if (before && middle == last) return Later; // all on one spot: the engine lays the row out with its next frame
        if (!Aside(k.c)) { if (before) steps.push_back(middle - last); faces.push_back((std::max)(k.x1 - k.x0, k.y1 - k.y0)); }
        before = !Aside(k.c); last = middle;
      }
      for (auto &reading : page.readings) {
        if (reading.at < from || reading.at >= n || !Vector(b + Where(b, Char, 0x200) + 3 * W, above) || above.size() != reading.text.size()) continue;
        std::vector<Cell> own;
        for (size_t i = 0; i < above.size(); i++) {
          Ink k{};
          if (KindOf(above[i]) != Char || !box(above[i], k) || !k.drawn) { own.clear(); break; }
          own.push_back({k.x0, k.y0, k.x1, k.y1, reading.text[i], true});
        }
        readings.insert(readings.end(), own.begin(), own.end());
        break;
      }
    }
  }
  if (n != page.text.size() || !n) return Never;
  /* The size of a character is how far apart two of them stand; the picture of one may be a little larger (an outline) or smaller. */
  const float face = faces.empty() ? 0 : Middle(faces);
  if (steps.size() >= 3) { const float step = Middle(steps); page.em = step > face * 1.2f || step < face * .5f ? face : step; }
  else if (!(page.em > 0) && face > 0) page.em = face;
  em = page.em;
  if (!(em >= 6 && em < 400)) return Never;
  auto put = [&](const Cell &c) {
    wchar_t cell[96];
    if (c.c == L'\n') wcscpy_s(cell, L"0,0,0,0,a;");
    else {
      const int x = (int)std::lround(c.x0), y = (int)std::lround(c.y0);
      swprintf_s(cell, L"%d,%d,%d,%d,%x%ls;", x, y, (std::max)(1, (int)std::lround(c.x1) - x), (std::max)(1, (int)std::lround(c.y1) - y), (unsigned)c.c, c.reading ? L"r" : L"");
    }
    cells.push_back(cell); signature += cell;
  };
  for (auto &c : FromInk(inks, em)) put(c);
  for (auto &c : readings) put(c);
  return cells.empty() ? Never : Good;
}

static std::wstring Wide(const char *text) {
  wchar_t out[256]; int n = MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, text, -1, out, 256);
  if (!n) n = MultiByteToWideChar(932, MB_ERR_INVALID_CHARS, text, -1, out, 256);
  std::wstring wide(out, n > 0 ? n - 1 : 0);
  wide.erase(std::remove_if(wide.begin(), wide.end(), [](wchar_t c) { return c < 0x20; }), wide.end());
  return wide;
}
static Page *PageOf(uintptr_t object) { for (auto &p : Pages) if (p.object == object) return &p; return nullptr; }
static bool Holds(const Page &p) { return ArtemisBody::ByLines && ArtemisBody::Held[0] && !strcmp(ArtemisBody::Held, p.name); }
static void Uncover() { if (ArtemisBody::ByLines) ArtemisBody::Release(); }
static bool Cover(Page &p) {
  if (!p.name[0]) return false;
  strcpy_s(ArtemisBody::LaidId, p.id);
  return Holds(p) && ArtemisBody::Hidden || ArtemisBody::Hold(p.name, true);
}
// [ruby text=]: the reading of the words the next layout call brings
static void Ruby(const char *text) { NextReading = Asked || ArtemisBody::Following ? Wide(text) : std::wstring(); }
static uintptr_t Line = 0; // the layer of the line last told
static char LineId[24] = ""; // and its name: a save loaded makes the layer anew under it
static bool LineWhole = false; // it sets its pages whole
static bool LineSeen = false; // LineId holds a name: an older build's layer of the lines has an empty one (ArtemisBody.h)
/* the layer the lines stand in: what it says is the line, whatever it says. Known by its name before its first sentence too (2026-12-25, cloud
   run: a quick load without a reset; the sentence of the save was read in this run, and passed for the game's log of it) */
static bool Known(const Page &p) { return p.sentences || LineSeen && !strcmp(p.id, LineId); }
static bool Whole(const char *id) { return LineWhole && LineSeen && !strcmp(id, LineId); }
/* The name is kept from one start of the game to the next (EngineLearned.h, `v=1 line=<id> whole=1`, - for the empty one): 「これは」 was the first line of a new game;
   nothing told it from a caption, so the game drew it and the reader drew it again beside it (2026-12-25, cloud run). ArtemisLayers.h finds the name
   in the control file, on its own thread; Frame takes it over on the game's. */
static char Kept[24] = "";
static volatile bool KeptReady = false;
static void Remembered(const char *line) {
  static const char head[] = "#learned artemis v=1 line=", tail[] = " whole=1";
  if (KeptReady || strncmp(line, head, sizeof(head) - 1)) return;
  const char *id = line + sizeof(head) - 1, *end = strchr(id, ' ');
  if (!end || end == id || end - id >= (int)sizeof(Kept) || strcmp(end, tail)) return;
  strncpy_s(Kept, id, end - id); if (!strcmp(Kept, "-")) Kept[0] = 0; KeptReady = true;
}
static void Recall(bool began) { // began: the reader asks for the lines from here on, MeguLit started anew beside the running game too
  const bool taken = KeptReady && !LineSeen;
  if (taken) { strcpy_s(LineId, Kept); LineWhole = LineSeen = true; }
  if (taken || began && Whole(LineId)) Msg::Log("ToMe_UNITYLINE known");
}
static void Keep(const Page &p) {
  if (p.sentences < 2 || p.pace.typist) return; // one sentence can be a caption's
  for (const char *c = p.id; *c; c++) if (!isalnum((unsigned char)*c) && !strchr("_-.,:;", *c)) return;
  EngineLearned::Say("artemis", std::string("v=1 line=") + (p.id[0] ? p.id : "-") + " whole=1");
}
// The layout call, before the engine takes the piece. `name`: the layer as ArtemisBody calls it
static void Piece(uintptr_t object, const char *id, const char *name, const char *text) {
  if (!Asked && !ArtemisBody::Following) return;
  const std::wstring piece = Wide(text), reading = NextReading; NextReading.clear();
  if (piece.empty()) return;
  uintptr_t table = 0; Peek(object, &table, W);
  const int n = Count(object);
  Page *page = PageOf(object);
  /* another object, or a new layer of another name in the memory of one that is gone */
  if (page && (page->table != table || n <= 0 && strcmp(page->id, id))) { *page = Page(); page->pace.typist = !Whole(id); }
  if (!page) {
    if (Pages.size() >= 24) Pages.erase(std::min_element(Pages.begin(), Pages.end(), [](const Page &a, const Page &b) { return a.order < b.order; }));
    Pages.emplace_back(); page = &Pages.back(); page->pace.typist = !Whole(id);
  }
  page->object = object; page->table = table; strcpy_s(page->id, id); strcpy_s(page->name, name);
  /* a game writes what was read before in another colour, and only the tag in front of the text says so (2026-12-25: a save loaded, the
     line was white and the game's own a pale red) */
  if (n <= 0) { page->text.clear(); page->readings.clear(); page->lost = false; page->colour = ColourOf ? ColourOf(id) : -1; }
  else if ((size_t)n != page->text.size() || page->text.size() > 1500) page->lost = true;
  if (!reading.empty()) page->readings.push_back({page->text.size(), piece.size(), reading});
  page->text += piece; page->order = ++Order; page->since = LastPiece = GetTickCount64();
  /* a layer known to set its page whole is not seen for a frame before it is hidden */
  if (Asked == 2 && Known(*page) && !page->lost && !page->broken && !page->pace.typist) Cover(*page);
}
/* The layer's own method for the characters of one place: (text, reading). The layout call uses it for each character, with an empty reading;
   a 64-bit build hands it the word between [ruby] and [/ruby] by itself, and the layout call never sees that word (2026-12-25: every
   sentence with a reading of the game's was one word short, and given up). */
static void Word(uintptr_t object, const char *id, const char *name, const char *text, const char *reading) {
  if (!text || !*text || !reading || !*reading) return;
  Ruby(reading); Piece(object, id, name, text);
}
// The write-back has blanks for a piece of this layer: true when the layer is read and hidden here, and the engine keeps its words
static bool Keeps(uintptr_t object) { Page *p = Asked ? PageOf(object) : nullptr; return p && !p->lost && !p->broken && p->name[0]; }
// the watch thread: is there something to look at now (`often`), or only now and then
static bool Due(bool often) { return Asked || On ? often || GetTickCount64() - LastPiece < 1500 : false; }

/* A layer inside the window the standing line has its own layer in ("1.80.mw.bt.dc.help" beside "1.80.mw.adv_adv"), and one that never
   had a line: what a button under the pointer does, or a name. It does not take the line's place while the line stands. */
static bool Beside(const Page &line, const char *other, int sentences) {
  const char *dot = strrchr(line.id, '.');
  return dot && !sentences && strcmp(line.id, other) && !strncmp(line.id, other, dot - line.id + 1);
}
static Page *Standing() {
  Page *line = PageOf(Line);
  return line && !line->text.empty() && !line->lost && !line->broken && (!Shown || Shown(line->id)) ? line : nullptr;
}
// Such a sentence is not given to the text streams either: the reader would take it for the next line, and the write-back would blank it
static bool Hint(uintptr_t object, const char *id, const char *text) {
  Page *line = Asked ? Standing() : nullptr, *own = PageOf(object);
  return line && Beside(*line, id, own ? own->sentences : 0) && LineReport::Dialogue(Wide(text));
}
static void GiveUp(const char *why) {
  LineReport::Gone(L"line", ToldLine); Uncover();
  if (!Lost) { Lost = true; Msg::Log("ToMe_UNITYLINE lost"); Msg::Log("ToMe_ENGINE_TEXT engine=artemis lines lost: %s", why); }
}
static void Look(ULONGLONG now) {
  using namespace LineReport;
  for (size_t i = Pages.size(); i-- > 0;) {
    Page &p = Pages[i]; uintptr_t table = 0;
    const int n = Peek(p.object, &table, W) && table == p.table ? Count(p.object) : -1;
    if (n < 0) { Pages.erase(Pages.begin() + i); continue; }
    if (!n) { p.text.clear(); p.readings.clear(); p.lost = false; }
    else if ((size_t)n != p.text.size()) p.lost = true;
  }
  Page *body = nullptr, *line = Standing();
  for (auto &p : Pages)
    if (!p.text.empty() && !(line && Beside(*line, p.id, p.sentences)) && (!body || p.order > body->order) && (!Shown || Shown(p.id)) && (Dialogue(p.text) || Known(p) && Worded(p.text)) && (Known(p) || !SystemText(p.text))) body = &p;
  /* the game's log over the dialogue: a newer text that has a sentence just read somewhere inside */
  if (body) {
    const std::wstring own = Flat(body->text);
    for (auto &p : Pages) {
      if (&p == body || p.order < body->order || p.text.empty() || Shown && !Shown(p.id)) continue;
      const std::wstring s = Flat(p.text); if (s == own) continue;
      for (auto &read : Read16) if (read.size() >= 6 && s.find(read) != std::wstring::npos) { Gone(L"line", ToldLine); return; }
    }
  }
  if (!body) { Gone(L"line", ToldLine); Uncover(); return; }
  /* a layer that never had a line (the settings page and its hints) cannot be followed: nothing is said about the dialogue by that */
  if ((body->broken || body->lost) && !body->sentences) { const Page *own = PageOf(Line); if (own && own != body && !own->text.empty() && !own->lost && !own->broken) { Gone(L"line", ToldLine); return; } }
  if (body->broken || body->lost) { GiveUp(body->broken ? "layer" : "text"); return; }
  std::vector<std::wstring> cells; std::wstring signature; float em = 0; RECT client = {}; bool scaled = false;
  const Read read = Measure(*body, cells, em, signature, scaled);
  if (read != Good) {
    if (now - body->since > 1000) { body->broken = true; GiveUp(read == Later ? "places" : "layout"); }
    return;
  }
  const unsigned page = body->pace.page;
  const bool ready = body->pace.Look(body->text, signature, now, Numbers);
  if (page != body->pace.page) { body->sentences++; Gone(L"line", ToldLine); }
  bool hidden = false;
  if (Asked == 2 && body->pace.Hides()) {
    hidden = Cover(*body);
    if (!hidden) { body->broken = true; GiveUp("hide"); return; }
  } else {
    Uncover();
    if (!body->pace.Hides()) Gone(L"line", ToldLine);
  }
  if (!ready) return;
  Lost = false; Line = body->object; strcpy_s(LineId, body->id); LineSeen = true; LineWhole = !body->pace.typist; Remember(body->text); Keep(*body);
  GetClientRect(ArtemisBody::Window, &client);
  if (!Placed) { Placed = true; Msg::Log(L"ToMe_ENGINE_TEXT engine=artemis lines client=%dx%d scaled=%d em=%d first=%ls", (int)client.right, (int)client.bottom, scaled, (int)em, cells[0].c_str()); }
  if (client.right > 0 && client.bottom > 0) Tell(L"line", ToldLine, body->pace.page, hidden, scaled ? client.right : 1, scaled ? client.bottom : 1, (int)std::lround(em), body->colour, cells);
}
/* The engine starts over: a reset, or a save loaded. The sentences read before it go as well: the one the save brings back was read in this
   run, and passed for the game's log of it; the original stood there, and the next one too (2026-12-25, cloud run). */
static void Forget() { Uncover(); LineReport::Gone(L"line", ToldLine); LineReport::Read16.clear(); Pages.clear(); NextReading.clear(); Line = 0; }
// ArtemisBody::Tick, on the thread of the scripts
static void Frame() {
  if (!Asked || ArtemisBody::Stopping) {
    if (!On) return;
    /* the texts stay known: the engine lays a sentence out once, and the one on the screen is the line again when learning is switched on */
    On = Lost = false; Uncover(); LineReport::Gone(L"line", ToldLine); for (auto &p : Pages) p.broken = false;
    Msg::Log("ToMe_UNITYLINE off");
    return;
  }
  const bool began = !On;
  if (began) { On = ArtemisBody::Following = true; Msg::Log("ToMe_UNITYLINE on"); }
  Recall(began);
  Look(GetTickCount64());
}
}
