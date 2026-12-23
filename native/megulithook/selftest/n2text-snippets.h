// SPDX-License-Identifier: GPL-3.0-or-later
// Code bytes of the N2System typewriter routines (N2TextSig.h) of one build: the start of each routine the signature
// matches, the pieces of the object draw routine that ask whether the object is shown and that send a text block to its own draw, the end of the dirty routine
// that cuts the dirty box to the screen, and of the routine that calls the typewriter only the instructions the signature reads (its click wait
// compare, its page break compares before the page clear calls, its backlog flag, its first call of the typewriter). The self-test lays
// those pieces into one window and fills the rest with nops.
#pragma once
struct N2TextWindow { unsigned va; const char *hex; };
struct N2TextBuild { const char *name; unsigned base, reveal, draw, dirty, clear, destroy, block, step; N2TextWindow windows[10]; N2TextWindow caller[6]; };
static const N2TextBuild N2TextBuilds[] = {
 {"muramasa-1.0", 0x400000, 0x87510, 0x15da0, 0x8a8e0, 0x87fd0, 0x87400, 0x54d50, 0x83930,
  {{0x415da0, "8b44240483ec5480781800750633c083c454c38b482c85c975"},
   {0x454c40, "833d68405d0000568b742408740d83be94090000000f85ec00000083be88090000000f84df00000083be04120000000f85c400000083beb80d00000075268b86b01200008b96f8110000508b86001200008d8e600b0000518b8e6c1200005250ffd1"},
   {0x454d39, "8bc6e810000000b8010000005ec333c05ec3cccccccccc558bec83e4f883ec08568bf08b8600120000"},
   {0x483930, "8b44240483ec18538b9804120000555633f63bde570f847e"},
   {0x4845b7, "39acb32c4106007505396b3c7c208bfbe8043a0000"},
   {0x487400, "568b742408833e00750433c05ec353558b2d60904f005733dbbf340107008bff8b068b8c037c410000"},
   {0x487510, "558b6c2408568bb5041200008b462c8bc86bc95483bc862cc1050000578dbc312c4100007d06837e4c007c108b96342107005255e8b703000083c4088b4e2c8b948e2c8106008b47508b480c53528b5028518b8e34210700528b501051e89ee3fdff83c410837e2400752a8b47508b48288b590c8b49088b950012000053518b4a108b520c03481003500ce84032000083c408eb0b8b8d00120000e830330000"},
   {0x487fd0, "8b8734210700568b700803f603f60faf700c8b40285650e8d4f5fdff8b873821070083c40885c0740d8b48285651e8bdf5"},
   {0x48a8e0, "83ec1885c90f84460200008b41208b5004538b18558b68088b400c03c2895424148b51248b4924560fb7b18000000057668bba80000000668b9288000000c1fb"},
   {0x48ab01, "81fa00040000a3f8ca5d007e05ba0004000081ff400200008915fcca5d00b8400200007f028bc7a3"}},
  {{0x483b12, "837c8b6003"},
   {0x483f89, "39bc832c4106007505397b3c7c298bfbe832400000"},
   {0x4841f9, "39b48b2c410600750539733c7c298bfbe8c23d0000"},
   {0x484245, "3973180f85d900000039730c0f84d0000000813d40405d0090010000"},
   {0x484472, "39ac832c4106007505396b3c7c208bfbe8493b0000"},
   {0x4844a1, "e86a300000"}}},
};
