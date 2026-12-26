// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody for a game nobody knows that rasterises its text one character at a time (GdiGlyphBody.h, GlyphPen.h): the real import
// hooks on a stand-in game that has GDI make each character four times as large, makes it smaller itself and puts it on a surface of its
// own, which stands somewhere in the window. What counts is what the window shows. Exit code = failures.
#include <malloc.h>
#include "stub/BodyObserver.h"
#include "MinHook.h"
#include "../GdiGlyphBody.h"
#pragma comment(lib, "gdi32.lib")
using namespace GdiGlyphBody;
enum { W = 640, H = 480, BoxW = 560, BoxH = 140, Left = 40, Top = 320, Em = 24, Large = 4 };
static std::vector<unsigned> Window_(W * H), Paper(BoxW * BoxH), Plate(BoxW * BoxH);
struct Box { std::vector<unsigned> *on; int gap[50]; int before; int x, y; int other[4]; int rx, ry; };
static Box Message{&Paper}, Name{&Plate}; static HDC Dc; static HFONT Font;
struct Picture_ { std::vector<unsigned char> on; int w, h, x, y, step; };
static __declspec(noinline) void Raster(const wchar_t ch, int large, Picture_ *p) {
  char s[4] = {}; const int n = WideCharToMultiByte(932, 0, &ch, 1, s, 4, nullptr, nullptr); const UINT code = n == 2 ? (UINT)((BYTE)s[0] << 8 | (BYTE)s[1]) : (BYTE)s[0];
  MAT2 m{{0, (short)large}, {0, 0}, {0, 0}, {0, (short)large}}; GLYPHMETRICS g{}; const DWORD size = GetGlyphOutlineA(Dc, code, GGO_BITMAP, &g, 0, nullptr, &m);
  std::vector<unsigned char> b(size + 4); GetGlyphOutlineA(Dc, code, GGO_BITMAP, &g, size, b.data(), &m); const int stride = ((int)g.gmBlackBoxX + 31) / 32 * 4;
  p->w = (g.gmBlackBoxX + Large - 1) / Large; p->h = (g.gmBlackBoxY + Large - 1) / Large; p->on.assign(p->w * p->h + 1, 0); std::vector<int> sum(p->w * p->h + 1);
  if (size) for (int y = 0; y < (int)g.gmBlackBoxY; y++) for (int x = 0; x < (int)g.gmBlackBoxX; x++) if (b[y * stride + x / 8] >> (7 - x % 8) & 1) sum[y / Large * p->w + x / Large]++;
  for (int i = 0; i < p->w * p->h; i++) p->on[i] = (unsigned char)(sum[i] * 255 / (Large * Large));
  p->x = g.gmptGlyphOrigin.x / Large; p->y = 20 * large / Large - g.gmptGlyphOrigin.y / Large; p->step = g.gmCellIncX / Large;
}
static void Put(std::vector<unsigned> &on, const Picture_ &p, int x, int y, unsigned rgb) {
  for (int j = 0; j < p.h; j++) for (int i = 0; i < p.w; i++) if (p.on[j * p.w + i] > 60 && x + p.x + i >= 0 && x + p.x + i < BoxW && y + p.y + j >= 0 && y + p.y + j < BoxH) on[(y + p.y + j) * BoxW + x + p.x + i] = rgb;
}
static __declspec(noinline) void Letter_(Box *b, wchar_t ch) { // the message: the pen is in the box
  Picture_ p; Raster(ch, Large, &p); Put(*b->on, p, b->x + 1, b->y + 1, 0xff000010); Put(*b->on, p, b->x, b->y, 0xfffff0e0); b->before = b->x; /* where the one before stands: as good a pen, one character late */ b->x += p.step;
}
static __declspec(noinline) void Reading_(Box *b, wchar_t ch) { Picture_ p; Raster(ch, Large / 2, &p); Put(*b->on, p, b->rx, b->ry, 0xfffff0e0); b->rx += p.step; }
static __declspec(noinline) void Label(std::vector<unsigned> &on, const wchar_t *s, int x, int y) { for (; *s; s++) { Picture_ p; Raster(*s, Large, &p); Put(on, p, x, y, 0xfffff0e0); x += p.step; } }
static int BeginX = 10;
// /…/ sets a reading over the character before it, like a script does
static __declspec(noinline) void Type(const wchar_t *s, int wait, Box *to = &Message) {
  Box &Message = *to; std::fill(Message.on->begin(), Message.on->end(), 0); Message.x = BeginX; Message.y = 20; int at = 0;
  for (; *s; s++) {
    if (*s == L'\n') { Message.x = 10; Message.y += 36; continue; }
    if (*s == L'/') { Message.rx = at; Message.ry = Message.y - 13; for (s++; *s != L'/'; s++) Reading_(&Message, *s); continue; }
    at = Message.x; Letter_(&Message, *s); if (wait) Sleep(wait);
  }
}
// a game whose row is beside the pen, and where another object the stack points to has a number that has nothing to do with the place: other calls
// leave this or that in it, a row's height as well; two such objects have the same number, a fraction, that moves with the row
struct Piece_ { int gap[40]; int down; float part; int rest[40]; }; static Piece_ Piece, Twin_;
static __declspec(noinline) void Letter2(Box *b, Piece_ *o, Piece_ *t, wchar_t ch) {
  Picture_ p; Raster(ch, Large, &p); const int y = b->y; o->rest[0] = t->rest[0] = (int)ch; Put(*b->on, p, b->x + 1, y + 1, 0xff000010); Put(*b->on, p, b->x, y, 0xfffff0e0); b->x += p.step;
}
static __declspec(noinline) void Pieces_(const wchar_t *s, int down, bool on) {
  if (!on) std::fill(Paper.begin(), Paper.end(), 0); Message.x = 10; Message.y = 20; Piece.down = down; Piece.part = Twin_.part = 0;
  for (; *s; s++) { if (*s == L'\n') { Message.x = 10; Message.y += 36; Piece.part = Twin_.part = 42.12f; continue; } Letter2(&Message, &Piece, &Twin_, *s); Sleep(12); }
}
// every page from one depth of the stack: the compiler takes the arguments of a few calls off together, so the test itself stands at several
static __declspec(noinline) void Pieces(const wchar_t *s, int down, bool on = false) {
  static char *depth = nullptr; char *here = (char *)_alloca(16); std::memset(here, 0, 16); if (!depth) depth = here - 4096; volatile char *room = (char *)_alloca(here - depth); for (char *q = depth; q < here; q++) room[q - depth] = 0; Pieces_(s, down, on);
}
static bool Dark = false; // the game's history lies over everything
static int Wide_ = 0; // the window grew
static bool Shown(GlyphPen::Picture *p) {
  p->w = W; p->h = H + Wide_; p->px.assign(W * (H + Wide_), 0);
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) p->px[y * W + x] = Dark ? 0x101010 : (unsigned)((40 + y / 8) << 16 | (30 + (x * 7 + y * 13) % 23) << 8 | (60 + x / 16));
  for (int y = 0; y < BoxH; y++) for (int x = 0; x < BoxW; x++) { if (const unsigned c = Paper[y * BoxW + x]) p->px[(y + Top) * W + x + Left] = c & 0xffffff; if (const unsigned c = Plate[y * BoxW + x]) p->px[(y + 100) * W + x + Left] = c & 0xffffff; }
  return true;
}
static size_t InkOf(const std::vector<unsigned> &p, int y0 = 0, int y1 = BoxH) { size_t n = 0; for (int i = y0 * BoxW; i < y1 * BoxW; i++) n += p[i] != 0; return n; }
static std::vector<std::string> Heard; static void __cdecl Keep(const char *s) { Heard.push_back(s); }
static void Wait(bool asked, unsigned long ms) { for (const unsigned long t = GetTickCount(); GetTickCount() - t < ms; Sleep(30)) Round(asked, GetTickCount()); }
static bool Told(const char *s) { for (const std::string &h : Heard) if (h == s) return true; return false; }

static std::string Learned() { static std::string t; for (const std::string &l : Logs) { const size_t at = l.find(" learned "); if (at != std::string::npos) t = l.substr(at + 9); } return t; }
// a save is loaded: the same routine writes the page, from another depth of the stack into a box of its own
static __declspec(noinline) void Load(const wchar_t *s, int deep) { volatile char room[700]; room[deep] = 1; if (deep) { Load(s, deep - 1); room[deep] = 2; return; } Box *b = new Box{&Paper}; Type(s, 12, b); }
// the game is closed and started again: this program once more, with what the first one said
static std::string Text;
static bool Again(const char *mode, const std::string &text) {
  char exe[MAX_PATH]; GetModuleFileNameA(nullptr, exe, MAX_PATH); SetEnvironmentVariableA("GDIBODY_LEARNED", text.c_str());
  std::string line = std::string("\"") + exe + "\" " + mode; STARTUPINFOA s{sizeof s}; PROCESS_INFORMATION p{}; DWORD code = 1; fflush(stdout);
  if (!CreateProcessA(nullptr, &line[0], nullptr, nullptr, TRUE, 0, nullptr, nullptr, &s, &p)) return false;
  WaitForSingleObject(p.hProcess, 60000); GetExitCodeProcess(p.hProcess, &code); CloseHandle(p.hProcess); CloseHandle(p.hThread); return code == 0;
}
static int Strangers() {
  Step("#cfg glyphs=1 ", 0); Lanes.clear(); Pieces(L"一行だけの短い台詞です。", 0); Wait(false, 350); Pieces(L"二番目の短い台詞です。", 0); Wait(false, 350); Pieces(L"三つ目の台詞も一行です。", 0); Wait(true, 400); Check(Placed && Flat, "a strange number: found on pages of one row"); Wait(true, 500); Check(Logged("shown=", "pen=50,339,") && Told("三つ目の台詞も一行です。"), "the page it was found on is the game's: the reader is told where it stands as well, not its text alone");
  Pieces(L"最初の一行はここまで。", 0); Wait(true, 700); Learned(); Logs.clear(); Pieces(L"次の頁も上から始まる。", 29); Wait(true, 700);
  Check(InkOf(Paper) == 0 && Logged("body=", "pen=50,339,") && !Logged("body=", "50,368,"), "a new page stands where pages stand, though a strange number grew by a row");
  Heard.clear(); Pieces(L"次の台詞は二行の長さで\nこの行も消えません。", 0); Wait(true, 900); Check(!Flat && InkOf(Paper) == 0 && Told("次の台詞は二行の長さで\nこの行も消えません。"), "a page of two rows goes to the reader whole: its first row is not taken for a page of its own");
  Learned(); Logs.clear(); Pieces(L"もう一つの台詞もここに\n二行で出てきます。", 0); Wait(true, 900); Check(Logged("body=", "pen=50,339,") && Logged("body=", ";50,375,"), "its second row is told a row lower");
  Pieces(L"おかしな数になっても\n同じように隠れます。", 1701924); Wait(true, 900); Check(InkOf(Paper) == 0 && Told("おかしな数になっても\n同じように隠れます。"), "whatever the strange number is");
  Learned(); Logs.clear(); Pieces(L"読み込んだ後の台詞も\n同じ所に出てきます。", 35); Wait(true, 900); Check(Logged("body=", "pen=50,339,") && Logged("body=", ";50,375,") && !Logged("body=", "50,374,"), "a row's height in it, as after a save is loaded: the page is told where it stands");
  Check(Again("pieces", KnownText()), "the game is started again");
  // the pen itself cannot be read any more
  Learned(); Logs.clear(); Lanes[Mine].pens[0].x.word -= 3; Message.gap[48] = 1701924; Twins.clear(); Pieces(L"どこにあるか分からない台詞です。", 0); Wait(true, 100);
  Check(InkOf(Paper) > 200 && Logged("body off: ") && Logged("cleared=") && Logged("engine=gdi lost"), "the dialogue's numbers cannot be read: the reason is said, the line before goes from the reader");
  for (const wchar_t *m : {L"もう一度最初から覚える\nための長い台詞です。", L"二つ目の台詞もここから\n始まって続きます。", L"三つ目の台詞もここから\n始まって続きます。"}) { if (Placed) break; Pieces(m, 0); Wait(true, 700); }
  Pieces(L"見つけ直した後の台詞\nはまた隠れています。", 0); Check(Placed && InkOf(Paper) == 0, "and hidden again once they are found"); return Result();
}
static int Restarted(const std::string &mode) {
  char t[1200] = {}; GetEnvironmentVariableA("GDIBODY_LEARNED", t, sizeof t); Text = std::string(t) + ' '; Remembered = [] { return Text; };
  Step("#cfg glyphs=1 ", 0); Lanes.clear(); Wait(false, 60); Check(Logged("engine=gdi found") && Logged("engine=gdi ready"), "started again: ready before the first character");
  if (mode == "pieces") { Wait(true, 60); Pieces(L"二度目の最初の台詞でも\n二行とも隠れます。", 1701924); Wait(true, 900); Check(InkOf(Paper) == 0 && Told("二度目の最初の台詞でも\n二行とも隠れます。"), "the first page of the second start: both rows hidden, told as one"); return Result(); }
  Wait(true, 60); Label(Plate, L"第一章　はじまりの朝", 10, 60); Check(InkOf(Plate) > 200, "a title is the game's");
  if (mode == "again") {
    Learned(); Logs.clear(); Type(L"目を開けると、そこは\n見知らぬ部屋/へや/でした。", 12);
    Check(InkOf(Paper) == 0, "the first sentence of the second start: the game draws none of it, its reading neither"); Check(Logged("typing=", "pen=50,33") && Logged("size=24"), "and it is told at the game's own place from its first character");
    Wait(true, 900); Check(Logged("ruby=", "text=へや") && Told("目を開けると、そこは\n見知らぬ部屋でした。"), "the whole of it goes to the reader"); Check(!Logged("learned none") && !Logged(" lost"), "nothing is dropped");
    return Result();
  }
  if (mode == "window") Wide_ = 40; if (mode == "place") BeginX = 90; if (mode == "font") { DeleteObject(Font); Font = CreateFontW(-20, 0, 0, 0, 700, 0, 0, 0, SHIFTJIS_CHARSET, 0, 0, 0, FIXED_PITCH, L"MS Gothic"); SelectObject(Dc, Font); }
  size_t least = 100000; const wchar_t *const lines[] = {L"目を開けると、そこは見知らぬ\n部屋の中の寝台の上でした。", L"窓の外は明るく鳥が鳴いて\nいるのが聞こえてきます。", L"起き上がってみると机の上に\n手紙が一通ありました。", L"それを手に取り封を切ると中\nから鍵が出てきました。"};
  for (const wchar_t *l : lines) { if (Placed) break; Type(l, 12); least = (std::min)(least, InkOf(Paper)); Wait(!Logged(" lost"), 400); }
  Check(least > 300, "what was kept does not fit: every sentence until it is learned again is the game's, whole"); Check(mode != "window" || (Logged("learned none") && Logged(" lost")), "places of another window are dropped, and the reader is told"); Check(Placed && Logged("engine=gdi ready"), "the places are found again");
  Wait(true, 60); Learned(); Logs.clear(); Type(L"そして次の台詞からは\nまた隠れています。", 12); Check(InkOf(Paper) == 0, "and the next sentence is hidden again"); Wait(true, 100); const std::string now = Learned(); Check(now.compare(0, 4, "v=1 ") == 0, "what is right now is kept instead");
  return Result();
}

int main(int argc, char **argv) {
  Dc = CreateCompatibleDC(nullptr); Font = CreateFontW(-Em, 0, 0, 0, 700, 0, 0, 0, SHIFTJIS_CHARSET, 0, 0, 0, FIXED_PITCH, L"MS Gothic"); SelectObject(Dc, Font);
  void *was; MH_Initialize(); MH_CreateHook((void *)&BodyStream::Speak, (void *)Keep, &was); MH_EnableHook((void *)&BodyStream::Speak); Look = Shown;
  // the program itself: nothing is changed before MeguLit asks, and nothing stays changed
  const auto call = [] { GLYPHMETRICS g{}; const MAT2 m{{0, 1}, {0, 0}, {0, 0}, {0, 1}}; const size_t had = RealA ? Lanes.size() : 0; char b[4096]; GetGlyphOutlineA(Dc, 0x82a0, GGO_BITMAP, &g, sizeof b, b, &m); return RealA && Lanes.size() > had; };
  Check(Step("", 0) && !In && !RealA && !call(), "no word from MeguLit: the program's import is as it was");
  Check(Step("#cfg roles=0 embed=0 zh=1 ", 0) && !In && !RealA, "a game MeguLit knows (its file does not ask for this): not one hook");
  Check(Step("#cfg roles=0 embed=0 zh=1 glyphs=1 ", 0) && In && call(), "asked for, the program's own import of GetGlyphOutlineA is watched"); Lanes.clear();
  Check(Step("#cfg roles=0 embed=0 zh=1 ", 0) && !In && !call(), "no longer asked for (a seed or a calibration came): the import is the program's again"); Lanes.clear();
  if (argc > 1 && !strcmp(argv[1], "second")) { // the layer for games that keep their letters' pictures was first (and the other way round in keptglyphs.cpp)
    Check(EngineBody::Take("keptglyphs") && !Step("#cfg roles=0 embed=0 zh=1 glyphs=1 ", 0) && !In && !call(), "a layer that has the dialogue already keeps it: nothing is changed here");
    return Result();
  }
  if (argc > 1 && !strcmp(argv[1], "numbers")) return Strangers();
  if (argc > 1) return Restarted(argv[1]);
  Step("#cfg glyphs=1 ", 0); Lanes.clear(); if (argc == 1) { EngineBody::Owner = "keptglyphs"; Check(!Step("#cfg glyphs=1 ", 0) && !In && !call(), "it comes first while this one still looks: this one gives the import back"); EngineBody::Owner = nullptr; Lanes.clear(); }
  Step("#cfg glyphs=1 ", 0);
  Type(L"「履歴の一行目はいつもこうして\n　一度に全部出てくるのです」", 0); Wait(false, 400);
  Check(!Logged("engine=gdi"), "text that stands there all at once is not known to be the dialogue");
  // pages of one row, and a number beside the pen that grows from page to page like a row does
  const wchar_t *const one[] = {L"一行だけの短い台詞です。", L"えっと。"};
  size_t first = 0;
  for (int i = 0; i < 2; i++) {
    Message.other[0] = 100 + i * 30; Type(one[i], 12); first = InkOf(Paper); Wait(false, 350); // one call of the game, one depth of its stack
    if (!i) { Check(!Logged("engine=gdi"), "one page of one row is not enough"); Label(Plate, L"束さん", 200, 10); }
  }
  Check(first > 100 && Logged("engine=gdi found"), "two pages of one row at the same place: the typed text is found while the game still shows it");
  Check(Logged("body on: moved 40,360 ") && Placed && Flat, "its place is read off the window's picture, the row's number is not guessed");
  Check(Logged("engine=gdi ready") && EngineBody::Owner == std::string("gdi") && !EngineBody::Take("keptglyphs"), "the reader is told that the places are known, and no other layer takes this game");
  Learned(); Logs.clear(); Wait(true, 60);
  std::fill(Plate.begin(), Plate.end(), 0); Label(Plate, L"束さん", 200, 10); const size_t plate = InkOf(Plate);
  Type(L"……う、うはは、束さんは\n今日もとても元気ですね。", 12);
  Check(InkOf(Paper) == 0, "from the next line on the game draws none of it"); Check(Told("えっと。"), "the line it was found on is the game's, and the reader is told its text before the next one is left out"); Check(plate > 100 && InkOf(Plate) == plate, "a name written from somewhere else stays the game's");
  Check(Logged("typing=", "pen=50,33") && Logged("size=24"), "each character is told where the game would have drawn it, while it is typed");
  Wait(true, 900); Check(Logged("body=", "text=……う、うはは、束さん"), "the whole line goes to the reader");
  Check(Told("……う、うはは、束さんは\n今日もとても元気ですね。"), "the text stream has the line once, whole: nothing doubled, a real double letter kept");
  Label(Plate, L"はい、行きます", 10, 60); Check(InkOf(Plate, 60, 100) > 200, "options stay the game's");
  Check(!Flat && Where.dx == 40 && Where.dy == 340, "a page of two rows told which number is the row's");
  // the history: other text at once, and another picture where the line stood
  Wait(true, 100); Heard.clear(); Learned(); Logs.clear(); Label(Plate, L"はい、行きます。いいえ", 10, 60); Wait(true, 300); Check(!Logged("window="), "options beside the line do not send the reader away");
  { const std::vector<unsigned> page = Paper; Dark = true; std::vector<unsigned> log(BoxW * BoxH); Label(log, L"前に読んだ台詞がここに並ぶ", 10, 20); Paper = log; Wait(true, 300);
    Check(Logged("window=0") && !Logged("cleared="), "the history lies over the line: the reader is told that the dialogue is away"); Wait(true, 1800); Check(!Logged("window=1"), "for as long as it is there");
    Dark = false; Paper = page; Wait(true, 200); Check(Logged("window=1") && Heard.empty(), "it is closed: the line is back, and is no new one"); }
  std::fill(Plate.begin(), Plate.end(), 0);
  // readings
  Type(L"この束/たば/はとても\nおぼつかない手つき", 12); Wait(true, 900); Check(InkOf(Paper) == 0 && Logged("ruby=", "text=たば"), "a reading goes with its line from the first one on, and is told");
  Type(L"それでも昨日/きのう/は\n晴れていましたから。", 12); Wait(true, 900); Check(Logged("readings placed"), "the place of the readings is known from the numbers");
  Learned(); Logs.clear(); Type(L"では明日/あす/また\n同じ場所で会おうね。", 12); Wait(true, 900);
  Check(InkOf(Paper) == 0, "then they go with the line"); Check(Logged("ruby=", "text=あす"), "and the reader is told which characters they read");
  // the same start of the game: a save is loaded, a new game is begun
  Check(!Twins.empty() && Twins[0].at.size() > 1, "every word of the stack that leads to the numbers is known"); for (const Twin &t : Twins) Lanes[Mine].bases[t.base] = 1; // the first of them was there by chance
  Load(L"読み込んだ所の台詞も\n最初から隠れています。", 3); Check(InkOf(Paper) == 0 && Logged("typing="), "a loaded page is hidden from its first character"); Wait(true, 900);
  Type(L"最初から始めた一行目も\n同じように隠れます。", 12); Check(InkOf(Paper) == 0, "and so is the first line of a new game"); Wait(true, 900);
  // a name the same routine writes, at the same place of a surface of its own
  const std::string known = Learned(); Check(known.compare(0, 4, "v=1 ") == 0 && known.find(" ruby=") != std::string::npos, "what was learned is said for the next start");
  Check(Again("again", known), "the game is started again"); Check(Again("window", known), "the game is started again in a larger window"); Check(Again("place", known), "the game is started again, its text begins elsewhere"); Check(Again("font", known), "the game is started again with a smaller font");
  Name.other[1] = 7; for (int i = 0; i < 5; i++) { Type(L"束さん", 0, &Name); Type(L"名前の後に出る台詞は\nいつも通り隠れます。", 12); if (i) Check(InkOf(Plate) > 100 && InkOf(Paper) == 0, "a name of the same routine is the game's, the line after it hidden"); Wait(true, 700); }
  { const std::string t = Learned(); Check(t == "none" || t.find(" sign=") != std::string::npos, "it is kept only with what tells the two apart"); }
  // the dialogue goes on in another box, typed by the same routine: what stood there goes, the game's text stays, and it is found again
  { Learned(); Logs.clear(); Name.other[1] = 0; std::fill(Plate.begin(), Plate.end(), 0); const int was = BeginX; BeginX = 150; Load(L"別の枠に出る台詞が続く", 3); Wait(true, 100);
    Check(InkOf(Paper) > 200 && Logged("body off: ") && Logged("cleared=") && Logged("engine=gdi lost"), "lost: the reason is said, the reader's line goes, the reader is told, the game's text stays");
    const wchar_t *const more[] = {L"次の台詞も同じ枠の中に\n二行で出てきます。", L"さらに続く台詞もここで\n同じように出ます。", L"三つ目の台詞もここから\n始まって続きます。"}; for (const wchar_t *m : more) { if (Placed) break; Load(m, 3); Wait(true, 400); }
    Load(L"見つけ直した後の台詞\nはまた隠れています。", 3); Check(Placed && InkOf(Paper) == 0, "and hidden again once its places are found"); BeginX = was; Wait(true, 900);
    for (int i = 0; i < 6; i++) { Type(more[i % 3], 12); if (Placed && InkOf(Paper) == 0) break; Wait(true, 400); } Type(L"元の枠に戻った台詞も\n隠れています。", 12); Check(InkOf(Paper) == 0, "and so back in the first box"); Wait(true, 900); }
  Learned(); Logs.clear(); Wait(false, 60); Check(Logged("cleared="), "the hide goes off: the reader's line goes"); Type(L"次の行はゲームが描きます。", 12); Check(InkOf(Paper) > 300, "the next line is the game's again");
  Type(L"そしてまた、\n隠しています。", 12); Wait(true, 400); Type(L"これは見えない。", 12); Check(InkOf(Paper) == 0, "and hidden again when it goes on");
  Wait(true, 900); host_connected = false; Wait(false, 60); Type(L"だれも聞いていない。", 0); Check(InkOf(Paper) > 200, "nobody listens: the game draws its text");
  return Result();
}
