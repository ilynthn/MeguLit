// SPDX-License-Identifier: GPL-3.0-or-later
/* Artemis layer facts (ArtemisTags.h), 32-bit: a tag's attributes are read out of a real std::map<std::string, std::string>
   at +0x1c the way the hook reads them out of the engine's, the filter keeps what a text window needs, and a tag's handler
   is found from the bytes the engine's tag table is compiled to. No game runs. Exit code = failures. */
#include "../ArtemisTags.h"
#include <cstdio>
#include <cstddef>
#include <map>
#include <string>
static int Failures = 0;
static void Check(bool ok, const char *what) { printf("%s %s\n", ok ? "PASS" : "FAIL", what); if (!ok) Failures++; }
struct Tag { char head[0x1c]; std::map<std::string, std::string> attrs; };
static bool Line(ArtemisTags::Filter &filter, const char *name, Tag &tag, const char *expected)
{
  char line[80] = "";
  bool said = ArtemisTags::Layer(filter, name, (uintptr_t)&tag, line, sizeof(line));
  return expected ? said && !strcmp(line, expected) : !said;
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
  Check(offsetof(Tag, attrs) == 0x1c && sizeof(void *) == 4, "the fixture tag keeps its attribute map at +0x1c (32-bit)");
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
  printf("%d failure(s)\n", Failures);
  return Failures;
}
