// SPDX-License-Identifier: GPL-3.0-or-later
/* Artemis layer facts (ArtemisTags.h), 32- and 64-bit: a tag's attributes are read out of a real std::map<std::string, std::string>
   at +0x1c the way the hook reads them out of the engine's, the filter keeps what a text window needs, and a tag's handler
   is found from the bytes the engine's tag table is compiled to. No game runs. Exit code = failures. */
#include "../ArtemisTags.h"
#include <cstdio>
#include <cstddef>
#include <map>
#include <memory>
#include <string>
#include <vector>
static int Failures = 0;
static void Check(bool ok, const char *what) { printf("%s %s\n", ok ? "PASS" : "FAIL", what); if (!ok) Failures++; }
struct Tag { char head[ArtemisTags::MapAt]; std::map<std::string, std::string> attrs; };
static bool Line(ArtemisTags::Filter &filter, const char *name, Tag &tag, const char *expected)
{
  char line[80] = "";
  bool said = ArtemisTags::Layer(filter, name, (uintptr_t)&tag, line, sizeof(line));
  return expected ? said && !strcmp(line, expected) : !said;
}
static std::vector<std::string> Said;
static void Say(const char *line) { Said.push_back(line); }
static bool SaidOnly(const char *expected)
{
  bool ok = expected ? Said.size() == 1 && Said[0] == expected : Said.empty();
  if (!ok)
    for (auto &line : Said)
      printf("  said: %s\n", line.c_str());
  Said.clear();
  return ok;
}
// push offset name / lea ecx,[ebp-disp32] / call / mov byte ptr [ebp-4],n / ... / mov edx, offset handler: the two shapes of the 2019 engine
static const unsigned char Lyprop[] = {0x68,0xdc,0x3e,0x7d,0x00,0x8d,0x8d,0xf0,0xf9,0xff,0xff,0xe8,0x18,0x3e,0xf6,0xff,0xc6,0x45,0xfc,0xa3,0x0f,0xb6,0x05,0x69,0xa9,0x72,0x00,0x50,0x0f,0xb6,0x05,0xcf,0xa6,0x72,0x00,0x50,0x57,0xba,0x80,0x3d,0x56,0x00,0x8d,0x8d,0x3c,0xf3,0xff,0xff,0xe8,0x13,0xe2,0x03,0x00,0x83,0xc4,0x0c};
static const unsigned char Lydel[] = {0x68,0xc8,0x3e,0x7d,0x00,0x8d,0x8d,0x20,0xfa,0xff,0xff,0xe8,0xda,0x3e,0xf6,0xff,0xc6,0x45,0xfc,0xa1,0x8d,0x8d,0x3c,0xf3,0xff,0xff,0x0f,0xb6,0x05,0x69,0xa9,0x72,0x00,0xba,0x00,0x2b,0x56,0x00,0x50,0x0f,0xb6,0x05,0xcf,0xa6,0x72,0x00,0x50,0x57,0xe8,0xd5,0xe2,0x03,0x00,0x83,0xc4,0x0c};
static unsigned char Code[0x200];
static uintptr_t Place(const unsigned char *bytes, size_t size, size_t mov, size_t at, size_t function)
{
  memcpy(Code + at, bytes, size);
  uintptr_t target = (uintptr_t)Code + function;
  memcpy(Code + at + mov + 1, &target, sizeof(target));
  return target;
}
int main()
{
  Check(offsetof(Tag, attrs) == (sizeof(void *) == 8 ? 0x28 : 0x1c), "the fixture tag keeps its attribute map where the engine does");
  Tag tag = {};
  tag.attrs = {{"id", "900"}, {"visible", "0"}, {"left", "12"}, {"top", "34"}, {"alpha", "255"}, {"a-key-longer-than-the-small-buffer", "x"}};
  char value[24];
  Check(ArtemisTags::Attr((uintptr_t)&tag, "id", value, sizeof(value)) && !strcmp(value, "900"), "an attribute is read by name");
  Check(ArtemisTags::Attr((uintptr_t)&tag, "visible", value, sizeof(value)) && !strcmp(value, "0"), "another attribute of the same tag");
  Check(!ArtemisTags::Attr((uintptr_t)&tag, "xscale", value, sizeof(value)), "a missing attribute is missing, and none is added");
  Check(tag.attrs.size() == 6, "the tag's attributes are left as they were");
  tag.attrs["id"] = "a-layer-name-kept-on-the-heap-0123456789";
  Check(!ArtemisTags::Attr((uintptr_t)&tag, "id", value, sizeof(value)), "a value longer than the caller's buffer is refused, not cut");
  char wide[64];
  Check(ArtemisTags::Attr((uintptr_t)&tag, "id", wide, sizeof(wide)) && !strcmp(wide, "a-layer-name-kept-on-the-heap-0123456789"), "a value kept on the heap is read");
  Check(!ArtemisTags::Attr(0, "id", value, sizeof(value)) && !ArtemisTags::Attr(0x10, "id", value, sizeof(value)), "unreadable memory yields nothing");
  Tag empty = {};
  Check(!ArtemisTags::Attr((uintptr_t)&empty, "id", value, sizeof(value)), "a tag without attributes yields nothing");

  ArtemisTags::Filter filter;
  tag.attrs = {{"id", "900"}, {"visible", "0"}};
  Check(Line(filter, "lyprop", tag, "ToMe_ARTEMIS_LAYER ev=visible id=900 value=0"), "the menu switches the text window off: said");
  Check(Line(filter, "lyprop", tag, nullptr), "the same state again is not said twice");
  tag.attrs["visible"] = "1";
  Check(Line(filter, "lyprop", tag, "ToMe_ARTEMIS_LAYER ev=visible id=900 value=1"), "the menu closes: the window is switched on again");
  tag.attrs = {{"id", "900"}, {"left", "0"}, {"top", "480"}};
  Check(Line(filter, "lyprop", tag, nullptr), "a [lyprop] that only moves the layer says nothing");
  tag.attrs = {{"id", "900.1"}, {"visible", "0"}};
  Check(Line(filter, "lyprop", tag, nullptr), "a child layer blinking says nothing");
  tag.attrs = {{"id", "900.1"}, {"layered", "1"}};
  Check(Line(filter, "chgmsg", tag, "ToMe_ARTEMIS_LAYER ev=msg id=900.1"), "the layer the text goes to is said");
  Check(Line(filter, "chgmsg", tag, nullptr), "and not again while it stays the same");
  tag.attrs = {{"id", "900"}};
  Check(Line(filter, "lydel", tag, "ToMe_ARTEMIS_LAYER ev=del id=900"), "the window is closed: said");
  tag.attrs = {{"id", "900"}, {"visible", "1"}};
  Check(Line(filter, "lyprop", tag, "ToMe_ARTEMIS_LAYER ev=visible id=900 value=1"), "a new window is said although the old one was visible too");
  tag.attrs = {{"id", "900.1"}, {"layered", "1"}};
  Check(Line(filter, "chgmsg", tag, "ToMe_ARTEMIS_LAYER ev=msg id=900.1"), "and so is its text layer, removed with the old window");
  tag.attrs = {{"id", "bad id"}, {"visible", "1"}};
  Check(Line(filter, "lyprop", tag, nullptr), "an id the wire cannot carry is not said");
  tag.attrs = {{"id", "900"}, {"visible", "true"}};
  Check(Line(filter, "lyprop", tag, nullptr), "a visible value that is neither 0 nor 1 is not said");
  char line[80];
  filter.Boot(line, sizeof(line));
  Check(!strcmp(line, "ToMe_ARTEMIS_LAYER ev=boot"), "a reset is said");
  tag.attrs = {{"id", "900"}, {"visible", "1"}};
  Check(Line(filter, "lyprop", tag, "ToMe_ARTEMIS_LAYER ev=visible id=900 value=1"), "after a reset nothing is remembered");
  for (int i = 0; i < 40; i++)
  {
    tag.attrs = {{"id", std::to_string(1000 + i)}, {"visible", "1"}};
    ArtemisTags::Layer(filter, "lyprop", (uintptr_t)&tag, line, sizeof(line));
  }
  tag.attrs = {{"id", "1039"}, {"visible", "1"}};
  Check(Line(filter, "lyprop", tag, nullptr) && filter.count == 24, "more layers than the table holds: the newest are kept, the table stays in bounds");

  /* 2026-12-08 the other text layers: where a layer's text starts, which layers have a role, what the engine is handed */
  {
    using ArtemisTags::Places;
    using ArtemisTags::Roles;
    Roles roles{};
    roles.Line("#names");
    Check(roles.Add("#layer 900.3=name") && roles.Add("#layer sel.*.2=choice") && roles.count == 2, "role lines of the control file are taken");
    Check(!roles.Add("#layer 900.3=line") && !roles.Add("#layer =name") && !roles.Add("#layer a b=name") && !roles.Add("#layer 0123456789012345678901234=name") && !roles.Add("#role 900.3=name") && roles.count == 2, "a role the engine side does not know, an empty or malformed id and another kind of line are refused");
    Check(roles.Of("900.3") == 'n' && roles.Of("sel.1.2") == 'o' && roles.Of("sel.12.2") == 'o', "a layer's role is found by its id; * is one segment");
    Check(!roles.Of("900.1") && !roles.Of("900.3.1") && !roles.Of("sel.1.3") && !roles.Of("sel.1.x.2") && !roles.Of("900"), "a child, a sibling and a longer path have no role");
    Roles probe{};
    probe.Line("#names");
    Check(probe.Add("#layer 900.3=name") && probe.Add("#layer **=probe") && probe.Of("900.3") == 'n' && probe.Of("a.b.c") == 'p', "the first line that fits wins; ** is every layer");

    {
      /* the kernel default draw.layerRoles = []: no role line reaches the hook, so no layer has a role and the layout calls are
         left exactly as before (Artemis.cpp LayoutText returns before touching the text) */
      Roles none{};
      {
        /* 名字牌也换成 MeguLit 的字 off: no '#names' line. A name role (from "auto") is no role: the game draws its name plate */
        Roles off{};
        Check(off.Line("#layer 910.1=name") && off.Line("#layer 950.*.1.*=choice") && !off.Of("910.1") && off.Of("950.0.1.0") == 'o', "no #names line: the name layer has no role, choices keep theirs");
        Check(off.Line("#names") && off.names && off.Of("910.1") == 'n', "the #names line: the name layer is a name layer");
        Check(!off.Line("#name") && !off.Line("#names x"), "only the exact #names line switches names on");
      }
      Places quiet;
      Tag q = {};
      q.attrs = {{"id", "910"}, {"left", "40"}, {"top", "540"}};
      quiet.Move((uintptr_t)&q, Say);
      q.attrs = {{"id", "910.1"}, {"layered", "1"}, {"stack", "0"}};
      quiet.Change((uintptr_t)&q);
      q.attrs = {{"size", "34"}};
      quiet.Font((uintptr_t)&q);
      Check(!quiet.Role(none) && SaidOnly(nullptr), "no role lines (the default): no layer has a role and nothing is said");
    }
    Places places;
    Tag t = {};
    t.attrs = {{"id", "900"}, {"left", "40"}, {"top", "540"}};
    places.Move((uintptr_t)&t, Say);
    t.attrs = {{"id", "900.3"}, {"layered", "1"}, {"stack", "0"}};
    places.Change((uintptr_t)&t);
    Check(!places.Role(roles), "a layer whose character height is not known has no place: no role");
    t.attrs = {{"left", "12"}, {"top", "6"}, {"size", "26"}};
    places.Font((uintptr_t)&t);
    t.attrs = {{"id", "900.3"}, {"left", "100.0"}, {"top", "-30"}};
    places.Move((uintptr_t)&t, Say);
    Check(places.Role(roles) == 'n' && SaidOnly(nullptr), "the name layer has a place and a role; moving a layer without text says nothing");
    places.Piece('n', "\xe3\x83\x9e", true, Say);
    Check(SaidOnly("ToMe_ENGINE_TEXT engine=artemis ev=text role=name id=900.3 x=152 y=516 size=26 hidden=1 text=\xe3\x83\x9e"), "a piece is said with the layer's place on the canvas: parents' offsets and the font's own");
    places.Piece('n', "\xe3\x83\xab\xe3\x82\xb3", true, Say);
    Check(SaidOnly("ToMe_ENGINE_TEXT engine=artemis ev=text role=name id=900.3 x=152 y=516 size=26 hidden=1 text=\xe3\x83\x9e\xe3\x83\xab\xe3\x82\xb3"), "the next piece of the same layer joins the text");
    t.attrs = {{"id", "900"}, {"left", "280"}};
    places.Move((uintptr_t)&t, Say);
    Check(SaidOnly("ToMe_ENGINE_TEXT engine=artemis ev=text role=name id=900.3 x=392 y=516 size=26 hidden=1 text=\xe3\x83\x9e\xe3\x83\xab\xe3\x82\xb3"), "the window moves to another speaker: the name is said at its new place");
    t.attrs = {{"id", "900"}, {"visible", "0"}};
    places.Move((uintptr_t)&t, Say);
    Check(SaidOnly("ToMe_ENGINE_TEXT engine=artemis ev=show id=900.3 value=0"), "the menu switches the window off: the name is not on screen");
    places.Move((uintptr_t)&t, Say);
    Check(SaidOnly(nullptr), "and that is not said twice");
    t.attrs = {{"id", "900"}, {"visible", "1"}};
    places.Move((uintptr_t)&t, Say);
    Check(SaidOnly("ToMe_ENGINE_TEXT engine=artemis ev=show id=900.3 value=1"), "the menu closes: it is back");
    t.attrs = {{"id", "900.3"}, {"layered", "1"}, {"stack", "0"}};
    places.Change((uintptr_t)&t);
    places.Piece('n', "\xe3\x83\xad", false, Say);
    Check(SaidOnly("ToMe_ENGINE_TEXT engine=artemis ev=text role=name id=900.3 x=392 y=516 size=26 hidden=0 text=\xe3\x83\xad"), "text laid out after the layer was chosen again starts over; hidden=0 when the engine got the original");
    places.Piece('n', "a\x01", true, Say);
    Check(SaidOnly(nullptr), "a piece with a control code joins nothing");

    t.attrs = {{"id", "sel.1.2"}, {"layered", "1"}};
    places.Change((uintptr_t)&t);
    t.attrs = {{"size", "24"}};
    places.Font((uintptr_t)&t);
    Check(places.Role(roles) == 'o', "a layer no tag has placed yet keeps its role: the scripts print a name before they place its window");
    places.Piece('o', "A", true, Say);
    Check(SaidOnly(nullptr), "its text waits for the place");
    t.attrs = {{"id", "sel.1"}, {"left", "300"}, {"top", "200"}};
    places.Move((uintptr_t)&t, Say);
    Check(SaidOnly("ToMe_ENGINE_TEXT engine=artemis ev=text role=choice id=sel.1.2 x=300 y=200 size=24 hidden=1 text=A"), "and is said once its parent is placed");
    t.attrs = {{"id", "sel.9.2"}, {"layered", "1"}};
    places.Change((uintptr_t)&t);
    t.attrs = {{"size", "24"}};
    places.Font((uintptr_t)&t);
    places.Piece('o', "Z", true, Say);
    t.attrs = {{"id", "sel.9"}};
    places.Delete((uintptr_t)&t, Say);
    Check(SaidOnly(nullptr) && places.textCount == 2, "a text removed before it was ever placed was never said, so nothing is taken back");
    places.Return();
    places.Return();
    Check(places.Role(roles) == 'n', "[/chgmsg] returns to the layer before");
    t.attrs = {{"id", "sel.1"}, {"xscale", "120"}};
    places.Move((uintptr_t)&t, Say);
    Check(SaidOnly("ToMe_ENGINE_TEXT engine=artemis ev=gone id=sel.1.2"), "a scaled layer has no known place: its text is taken back");
    t.attrs = {{"id", "sel.1.2"}, {"layered", "1"}};
    places.Change((uintptr_t)&t);
    Check(!places.Role(roles), "and nothing more is blanked in it");
    t.attrs = {{"id", "sel.1"}, {"xscale", "100"}, {"yscale", "100"}};
    places.Move((uintptr_t)&t, Say);
    Check(places.Role(roles) == 'o', "until the scale is back at 100");
    places.Piece('o', "A", true, Say);
    Said.clear();
    t.attrs = {{"id", "sel.1"}, {"param", "top"}, {"from", "200"}, {"to", "260"}, {"time", "200"}};
    places.Tween((uintptr_t)&t, Say);
    Check(SaidOnly("ToMe_ENGINE_TEXT engine=artemis ev=text role=choice id=sel.1.2 x=300 y=260 size=24 hidden=1 text=A"), "a button slides: it is said where the tween ends");
    t.attrs = {{"id", "sel.1"}, {"param", "alpha"}, {"from", "0"}, {"to", "255"}};
    places.Tween((uintptr_t)&t, Say);
    Check(SaidOnly(nullptr), "a fade moves nothing");
    t.attrs = {{"id", "sel.1"}, {"param", "yscale"}, {"from", "100"}, {"to", "0"}};
    places.Tween((uintptr_t)&t, Say);
    Check(SaidOnly("ToMe_ENGINE_TEXT engine=artemis ev=gone id=sel.1.2"), "a tween that ends scaled leaves no known place");
    t.attrs = {{"id", "sel.1"}, {"param", "yscale"}, {"from", "0"}, {"to", "100"}};
    places.Tween((uintptr_t)&t, Say);
    t.attrs = {{"id", "sel.1.2"}, {"layered", "1"}};
    places.Change((uintptr_t)&t);
    Check(places.Role(roles) == 'o', "one that ends at rest gives it back");
    places.Return();
    places.Return();
    t.attrs = {{"id", "900"}};
    places.Delete((uintptr_t)&t, Say);
    Check(SaidOnly("ToMe_ENGINE_TEXT engine=artemis ev=gone id=900.3") && !places.Role(roles), "the window is removed: its name is gone and its layer has no place");
    t.attrs = {{"id", "900.3"}, {"layered", "1"}, {"stack", "0"}};
    places.Change((uintptr_t)&t);
    t.attrs = {{"size", "26"}};
    places.Font((uintptr_t)&t);
    t.attrs = {{"id", "900.3"}, {"left", "1"}, {"top", "2"}};
    places.Move((uintptr_t)&t, Say);
    places.Piece('n', "B", true, Say);
    Said.clear();
    Check(places.ColourOf("900.3") == -1, "no tag named a colour");
    t.attrs = {{"color", "0xffffff"}}; places.Font((uintptr_t)&t);
    t.attrs = {{"color", "#D8C0B8"}}; places.Font((uintptr_t)&t);
    Check(places.ColourOf("900.3") == 0xd8c0b8, "a sentence read before is written in another colour");
    t.attrs = {{"size", "26"}}; places.Font((uintptr_t)&t);
    Check(places.ColourOf("900.3") == 0xd8c0b8, "a font tag without a colour keeps it");
    places.EndFont(); places.EndFont();
    Check(places.ColourOf("900.3") == 0xffffff, "[/font] brings the one before back");
    t.attrs = {{"color", "14205112"}}; places.Font((uintptr_t)&t);
    Check(places.ColourOf("900.3") == 0xd8c0b8, "the number in decimal digits");
    t.attrs = {{"color", "red"}}; places.Font((uintptr_t)&t);
    Check(places.ColourOf("900.3") == 0xd8c0b8 && places.ColourOf("77") == -1, "no number, no other colour; a layer nobody spoke of has none");
    places.FontInit();
    Check(!places.Role(roles) && places.ColourOf("900.3") == -1, "[fontinit] forgets the character height and the colour");
    places.Boot(Say);
    Check(SaidOnly("ToMe_ENGINE_TEXT engine=artemis ev=gone id=900.3") && !places.Role(roles) && !places.count && !places.textCount, "a reset: every text is gone and nothing is remembered");
    Check(roles.Add("#layer 2501.0.*.0.1.1.2=log"), "configured backlog body accepted");
    t.attrs = {{"id", "2501.0.1.0.1.1.2"}, {"layered", "1"}};
    places.Change((uintptr_t)&t);
    t.attrs = {{"size", "28"}};
    places.Font((uintptr_t)&t);
    Check(!places.CanAppend("A"), "the game keeps history text until its layer has a position");
    t.attrs = {{"id", "2501.0.1.0.1.1.2"}, {"left", "50"}, {"top", "53"}};
    places.Move((uintptr_t)&t, Say);
    Check(places.Role(roles) == 'b' && places.CanAppend("A"), "backlog content can be reported before blanking");
    Said.clear();
    places.Piece('b', "A", true, Say);
    Check(Said.size() == 2 && Said.back() == "ToMe_ENGINE_LOG engine=artemis ev=open", "visible history suppresses the current dialogue");
    t.attrs = {{"id", "2501"}};
    places.Delete((uintptr_t)&t, Say);
    Check(Said.back() == "ToMe_ENGINE_LOG engine=artemis ev=close", "deleting the history window restores dialogue");
    Said.clear();
    for (int i = 0; i < 20; i++)
      places.Return();
    for (int i = 0; i < 40; i++)
    {
      t.attrs = {{"id", "s." + std::to_string(i)}, {"layered", "1"}};
      places.Change((uintptr_t)&t);
      t.attrs = {{"size", "20"}};
      places.Font((uintptr_t)&t);
      t.attrs = {{"id", "s." + std::to_string(i)}, {"left", "1"}, {"top", "1"}};
      places.Move((uintptr_t)&t, Say);
      places.Piece('o', "x", true, Say);
    }
    Check(places.textCount == 16 && places.depth == 16, "more texts and a deeper stack than the tables hold stay in bounds");
    for (int i = 0; i < 300; i++)
    {
      t.attrs = {{"id", "p." + std::to_string(i)}, {"left", "1"}};
      places.Move((uintptr_t)&t, Say);
    }
    Check(places.count == 192, "more layers than the table holds: the oldest are replaced");

    /* the layer the dialogue stands in is found by probing every layer: that never costs a name or a backlog row its place */
    {
      ArtemisTags::Places many;
      Tag at = {};
      auto put = [&](const std::string &id, char role, const char *text)
      {
        at.attrs = {{"id", id}, {"left", "10"}, {"top", "20"}};
        many.Move((uintptr_t)&at, Say);
        at.attrs = {{"id", id}, {"stack", "0"}};
        many.Change((uintptr_t)&at);
        at.attrs = {{"size", "24"}};
        many.Font((uintptr_t)&at);
        many.Piece(role, text, role != 'p', Say);
      };
      put("name", 'n', "A");
      for (int i = 0; i < 20; i++)
        put("m" + std::to_string(i), 'p', "B");
      Check(many.TextOf("name") && many.textCount == 16 && many.TextOf("m19") && !many.TextOf("m0"), "a full table drops the oldest probed text, never the name");
      Check(many.CanAppend("C"), "probed texts leave room for a backlog row");
      many.Piece('p', "C", false, Say);
      Check(!strcmp(many.TextOf("m19")->text, "BC"), "a line grows piece by piece");
      many.Page();
      many.Piece('p', "D", false, Say);
      Check(!strcmp(many.TextOf("m19")->text, "D"), "[rp] starts the probed text over");
      Said.clear();
    }

    char blank[32];
    Check(Places::Blank("\xe3\x83\x9e\xe3\x83\xab\xe3\x82\xb3", blank, sizeof(blank)) && !strcmp(blank, "\xe3\x80\x80\xe3\x80\x80\xe3\x80\x80"), "a name becomes as many ideographic spaces");
    Check(Places::Blank("A\xe5\xae\xa4 1", blank, sizeof(blank)) && !strcmp(blank, " \xe3\x80\x80  "), "ASCII becomes ASCII spaces: the layer keeps its width");
    Check(Places::Blank("\xf0\x9f\x98\x80", blank, sizeof(blank)) && !strcmp(blank, "\xe3\x80\x80"), "a character outside the basic plane is one blank");
    Check(!Places::Blank("\xe3\x83", blank, sizeof(blank)) && !Places::Blank("\xff", blank, sizeof(blank)), "a text that is not UTF-8 is left to the engine");
    /* 2026-12-24 a game with Shift-JIS scripts: 名前「A」 */
    char said[64];
    bool ansi;
    Check(Places::BlankAnsi("\x96\xbc\x91\x4f\x81\x75" "A\xb1\x81\x76", blank, sizeof(blank)) && !strcmp(blank, "\x81\x40\x81\x40\x81\x40  \x81\x40"), "Shift-JIS becomes blanks of the same width");
    Check(!Places::BlankAnsi("\x96", blank, sizeof(blank)), "half a character is left to the engine");
    Check(ArtemisTags::Wire("\x96\xbc\x91\x4f", said, sizeof(said), ansi) && ansi && !strcmp(said, "\xe5\x90\x8d\xe5\x89\x8d"), "a Shift-JIS name goes out as UTF-8");
    Check(ArtemisTags::Wire("\xe5\x90\x8d", said, sizeof(said), ansi) && !ansi && !strcmp(said, "\xe5\x90\x8d"), "a UTF-8 name as it is");
    Check(!ArtemisTags::Wire("\xff\xff", said, sizeof(said), ansi), "a text that is neither is no text");
    char tiny[4];
    Check(!Places::Blank("\xe3\x83\x9e\xe3\x83\xab", tiny, sizeof(tiny)), "blanks that do not fit are not cut");
    Said.clear();
  }

  /* 2026-12-23 a game whose scripts never name the dialogue layer: the engine's own id is read from the object the tags run on */
  {
    using ArtemisTags::Current;
    struct Engine
    {
      char head[0x3000];
      std::string message;
      char gap[0x100];
      std::string parsed; // a copy of the tag's attribute, never put back
    };
    auto engine = std::make_unique<Engine>();
    engine->message = "3817203911";
    Current current;
    char id[24] = "";
    Check(!current.Read(id, sizeof(id)), "before any [chgmsg id=] the engine's string is not known");
    current.Change((uintptr_t)engine.get(), "name");
    engine->message = "name", engine->parsed = "name";
    Check(current.Read(id, sizeof(id)) && !strcmp(id, "name"), "a named layer: the strings that took its id are kept");
    current.Return();
    engine->message = "3817203911";
    Check(current.Read(id, sizeof(id)) && !strcmp(id, "3817203911"), "[/chgmsg]: the layer nobody named is known by the engine's own id");
    current.Change((uintptr_t)engine.get(), "900.1");
    engine->message = "900.1", engine->parsed = "900.1";
    current.Return();
    engine->message = "3817203911";
    Check(current.Read(id, sizeof(id)) && !strcmp(id, "3817203911") && current.count == 1, "and again after another layer: the copy is out for good");
    {
      /* a save loaded: no tag says which layer the engine's own words go to, and the last of them is the name's */
      ArtemisTags::Places after;
      Tag t;
      after.Boot(Say);
      engine->message = "name";
      after.Ask(current);
      Check(!strcmp(after.message, "name"), "after a load the engine's word is the layer");
      t.attrs = {{"id", "name"}};
      current.Change((uintptr_t)engine.get(), "name");
      after.Change((uintptr_t)&t);
      engine->parsed = "name";
      current.Return();
      after.Return();
      engine->message = "3817203911";
      after.Ask(current);
      Check(!strcmp(after.message, "3817203911"), "the next [/chgmsg] goes back to the dialogue, not to the name");
    }
    current.Change((uintptr_t)engine.get(), "window");
    engine->parsed = "window";
    Check(!current.Read(id, sizeof(id)), "a string that no longer follows the tags says nothing");
    engine->message = "sub";
    current.Change((uintptr_t)engine.get(), "sub");
    Check(!current.Read(id, sizeof(id)), "and is not believed later");
    Current bad;
    bad.Change(0x10, "name");
    Check(!bad.Read(id, sizeof(id)), "an object that cannot be read is no object");
  }

#ifdef _WIN64
  /* lea rdx,[rip+name] / lea rcx,[rbp+disp8] / call / nop / lea <register>,[rip+handler]: rax, rsi and r8 all occur in one build */
  {
    static unsigned char wide64[0x100];
    uintptr_t lower = (uintptr_t)wide64, upper = lower + sizeof(wide64);
    size_t at = 16 - (lower & 15) & 15, function = at + 0x80;
    auto place = [&](unsigned char rex, unsigned char modrm, size_t target, unsigned char before)
    {
      memset(wide64, 0x90, sizeof(wide64));
      const unsigned char head[] = {0x48, 0x8d, 0x15, 0, 0, 0, 0, 0x48, 0x8d, 0x4d, 0x20, 0xe8, 0, 0, 0, 0, 0x90, rex, 0x8d, modrm};
      memcpy(wide64 + at, head, sizeof(head));
      int disp = (int)(target - (at + sizeof(head) + 4));
      memcpy(wide64 + at + sizeof(head), &disp, 4);
      wide64[target - 1] = before;
      return ArtemisTags::Handler64(wide64 + at, sizeof(wide64) - at, lower, upper);
    };
    Check(place(0x48, 0x05, function, 0xcc) == lower + function, "the 64-bit registration through rax");
    Check(place(0x48, 0x35, function, 0xcc) == lower + function, "through rsi");
    Check(place(0x4c, 0x05, function, 0xc3) == lower + function, "through r8");
    Check(!place(0x48, 0x35, function, 0xff), "bytes that neither the unwind table nor padding call a function start are none");
    Check(!place(0x48, 0x35, function + 4, 0xcc), "nor is an address off the 16 byte grid");
    /* 2026-12-24 another build reads two flags between the name and the handler: lea rcx,[rbp+disp32] / call / nop /
       movzx eax,[rip+flag] / mov [rsp+20h],al / movzx r9d,[rip+flag] / mov r8,rbx / lea rdx,[rip+handler] */
    {
      memset(wide64, 0x90, sizeof(wide64));
      const unsigned char head[] = {0x48, 0x8d, 0x15, 0, 0, 0, 0, 0x48, 0x8d, 0x8d, 0xf0, 0x05, 0, 0, 0xe8, 0, 0, 0, 0, 0x90, 0x0f, 0xb6, 0x05, 0, 0, 0, 0,
        0x88, 0x44, 0x24, 0x20, 0x44, 0x0f, 0xb6, 0x0d, 0, 0, 0, 0, 0x4c, 0x8b, 0xc3, 0x48, 0x8d, 0x15};
      memcpy(wide64 + at, head, sizeof(head));
      int disp = (int)(function - (at + sizeof(head) + 4));
      memcpy(wide64 + at + sizeof(head), &disp, 4);
      wide64[function - 1] = 0xcc;
      Check(ArtemisTags::Handler64(wide64 + at, sizeof(wide64) - at, lower, upper) == lower + function, "a registration that hands two flags over before the handler");
    }
  }
#else
  const unsigned char prologue[] = {0x55, 0x8b, 0xec};
  memcpy(Code + 0x180, prologue, sizeof(prologue));
  memcpy(Code + 0x1a0, prologue, sizeof(prologue));
  uintptr_t lower = (uintptr_t)Code, upper = lower + sizeof(Code);
  uintptr_t lyprop = Place(Lyprop, sizeof(Lyprop), 0x25, 0, 0x180), lydel = Place(Lydel, sizeof(Lydel), 0x21, 0x60, 0x1a0);
  Check(ArtemisTags::Handler(Code, sizeof(Code), lower, upper) == lyprop, "[lyprop]'s handler is found from its registration");
  Check(ArtemisTags::Handler(Code + 0x60, sizeof(Code) - 0x60, lower, upper) == lydel, "[lydel]'s handler, the other shape");
  Check(!ArtemisTags::Handler(Code, sizeof(Code), upper, upper + 0x1000), "a target outside the module is no handler");
  Code[0x180] = 0x8b;
  Check(!ArtemisTags::Handler(Code, sizeof(Code), lower, upper), "a target that is no function prologue is no handler");
  Code[0x180] = 0x55;
  Code[5] = 0x50;
  Check(!ArtemisTags::Handler(Code, sizeof(Code), lower, upper), "a push of the name that builds no string registers nothing");
#endif
  printf("%d failure(s)\n", Failures);
  return Failures;
}
