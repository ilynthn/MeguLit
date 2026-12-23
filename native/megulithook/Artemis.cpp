#include "Artemis.h"
#include "ArtemisTags.h"

namespace
{
  /* MeguLit 2026-12-08 (owner: 「对话框里不要出现任何游戏原文」): the speaker's name plate and the choice buttons are text layers of
     their own; the dialogue stream's write-back never reaches them. The layout hooks below (Artemis2, EmbedArtemis) know
     which layer a text is laid out in from the engine's own tags (ArtemisTags.h Places). For a layer this game's diff gives
     a role (draw.layerRoles -> control file "#layer <ids>=<role>") the engine is handed blanks, and the layer's text, place
     and size are said as ToMe_ENGINE_TEXT engine=artemis so the reader draws it there (core/engine-text-rows.cjs). The kernel writes
     name and choice lines only while the reader is hiding the game's text (core/hook-native.cjs engineDrawProfile), so the
     lines themselves are the switch: a name is blank from the first line after a load, before any dialogue stream was
     switched on, and a choice the player reaches by skipping is blank too. The host still receives the original text of
     every stream. No role lines, a build whose tag table is compiled another way, or a layer whose place cannot be known:
     nothing here changes what the engine draws. */
  ArtemisTags::Places Places;
  ArtemisTags::Roles LayerRoles;
  SRWLOCK LayerRolesLock = SRWLOCK_INIT;
  volatile LONG PlacesOn = 0;
  char BlankRing[64][256];
  unsigned BlankNext = 0;
  void SayLine(const char *line) { Msg::Log("%s", line); }
  void LayoutText(hook_context *context, HookParam *hp, TextBuffer *buffer, uintptr_t *split, bool byLayer)
  {
    auto text = (const char *)context->stack[1];
    if (!text)
      return;
    if (byLayer)
      *split = context->ecx;
    buffer->from(text);
    if (!PlacesOn || !*text)
      return;
    AcquireSRWLockShared(&LayerRolesLock);
    char role = Places.Role(LayerRoles);
    ReleaseSRWLockShared(&LayerRolesLock);
    if (!role || (role == 'b' && !Places.CanAppend(text)))
      return;
    if (role == 'p')
    {
      Places.Piece(role, text, false, SayLine); // a probed layer: said, never blanked
      return;
    }
    char *blank = BlankRing[BlankNext % 64];
    bool hidden = ArtemisTags::Places::Blank(text, blank, sizeof(BlankRing[0]));
    if (hidden)
    {
      BlankNext++;
      context->stack[1] = (uintptr_t)blank;
    }
    Places.Piece(role, text, hidden, SayLine);
  }
}

/**
 *  jichi 10/1/2013: Artemis Engine
 *  See: http://www.ies-net.com/
 *  See (CaoNiMaGeBi): http://tieba.baidu.com/p/2625537737
 *  Pattern:
 *     650a2f 83c4 0c   add esp,0xc ; hook here
 *     650a32 0fb6c0    movzx eax,al
 *     650a35 85c0      test eax,eax
 *     0fb6c0 75 0e     jnz short tsugokaz.0065a47
 *
 *  Wrong: 0x400000 + 0x7c574
 *
 *  //Example: [130927]妹スパイラル /HBN-8*0:14@65589F
 *  Example: ヂ�ウノイイ家�Trial /HBN-8*0:14@650A2F
 *  Note: 0x650a2f > 40000(base) + 20000(limit)
 *  - addr: 0x650a2f
 *  - text_fun: 0x0
 *  - function: 0
 *  - hook_len: 0
 *  - ind: 0
 *  - length_offset: 1
 *  - module: 0
 *  - off: 4294967284 = 0xfffffff4 = -0xc
 *  - recover_len: 0
 *  - split: 20 = 0x14
 *  - split_ind: 0
 *  - type: 1048 = 0x418
 *
 *  @CaoNiMaGeBi:
 *  RECENT GAMES:
 *    [130927]妹スパイラル /HBN-8*0:14@65589F
 *    [130927]サ�ライホルモン
 *    [131025]ヂ�ウノイイ家�/HBN-8*0:14@650A2F (for trial version)
 *    CLIENT ORGANIZAIONS:
 *    CROWD
 *    D:drive.
 *    Hands-Aid Corporation
 *    iMel株式会社
 *    SHANNON
 *    SkyFish
 *    SNACK-FACTORY
 *    team flap
 *    Zodiac
 *    くらむちめ�� *    まかろんソフト
 *    アイヂ�アファクトリー株式会社
 *    カラクリズ�
 *    合赼�社ファーストリー�
 *    有限会社ウルクスへブン
 *    有限会社ロータス
 *    株式会社CUCURI
 *    株式会社アバン
 *    株式会社インタラクヂ�ブブレインズ
 *    株式会社ウィンヂ�ール
 *    株式会社エヴァンジェ
 *    株式会社ポニーキャニオン
 *    株式会社大福エンターヂ�ンメン� */
bool InsertArtemis1Hook()
{
  const BYTE bytes[] = {
      0x83, 0xc4, 0x0c, // add esp,0xc ; hook here
      0x0f, 0xb6, 0xc0, // movzx eax,al
      0x85, 0xc0,       // test eax,eax
      0x75, 0x0e        // jnz XXOO ; it must be 0xe, or there will be duplication
  };
  // enum { addr_offset = 0 };
  ULONG range = min(processStopAddress - processStartAddress, MAX_REL_ADDR);
  ULONG addr = MemDbg::findBytes(bytes, sizeof(bytes), processStartAddress, processStartAddress + range);
  // GROWL_DWORD3(reladdr, processStartAddress, range);
  if (!addr)
    return false;

  HookParam hp;
  hp.address = addr;
  hp.offset = regoffset(ecx);
  hp.split = stackoffset(5);
  hp.type = NO_CONTEXT | DATA_INDIRECT | USING_SPLIT; // 0x418

  return NewHook(hp, "Artemis1");
}

bool InsertArtemis2Hook()
{
  const BYTE bytes[] = {
      // 0054461F | CC                       | int3                                    |
      0x55,                               // 00544620 | 55                       | push ebp                                |
      0x8B, 0xEC,                         // 00544621 | 8B EC                    | mov ebp,esp                             |
      0x83, 0xE4, 0xF8,                   // 00544623 | 83 E4 F8                 | and esp,FFFFFFF8                        |
      0x6A, 0xFF,                         // 00544626 | 6A FF                    | push FFFFFFFF                           |
      0x68, XX4,                          // 00544628 | 68 68 7C 6A 00           | push 空のつくりかた体験版_ver3.0.6A7C68           |
      0x64, 0xA1, 0x00, 0x00, 0x00, 0x00, // 0054462D | 64 A1 00 00 00 00        | mov eax,dword ptr fs:[0]                |
      0x50,                               // 00544633 | 50                       | push eax                                |
      0x83, 0xEC, XX,                     // 00544634 | 83 EC 28                 | sub esp,28                              |
      0xA1, XX4,                          // 00544637 | A1 F0 57 81 00           | mov eax,dword ptr ds:[8157F0]           |
      0x33, 0xC4,                         // 0054463C | 33 C4                    | xor eax,esp                             |
      0x89, 0x44, 0x24, XX,               // 0054463E | 89 44 24 20              | mov dword ptr ss:[esp+20],eax           |
      0x53,                               // 00544642 | 53                       | push ebx                                |
      0x56,                               // 00544643 | 56                       | push esi                                |
      0x57,                               // 00544644 | 57                       | push edi                                |
      0xA1, XX4,                          // 00544645 | A1 F0 57 81 00           | mov eax,dword ptr ds:[8157F0]           |
      0x33, 0xC4,                         // 0054464A | 33 C4                    | xor eax,esp                             |
      0x50,                               // 0054464C | 50                       | push eax                                |
      0x8D, 0x44, 0x24, XX,               // 0054464D | 8D 44 24 38              | lea eax,dword ptr ss:[esp+38]           | [esp+38]:BaseThreadInitThunk
      0x64, 0xA3, 0x00, 0x00, 0x00, 0x00, // 00544651 | 64 A3 00 00 00 00        | mov dword ptr fs:[0],eax                |
      0x8B, 0xF1,                         // 00544657 | 8B F1                    | mov esi,ecx                             |
      0x8B, 0x5D, 0x08,                   // 00544659 | 8B 5D 08                 | mov ebx,dword ptr ss:[ebp+8]            |
      0x8B, 0x4D, 0x0C                    // 0054465C | 8B 4D 0C                 | mov ecx,dword ptr ss:[ebp+C]            | ecx:DbgUiRemoteBreakin, [ebp+C]:BaseThreadInitThunk
  };
  enum
  {
    addr_offset = 0
  }; // distance to the beginning of the function, which is 0x55 (push ebp)
  ULONG range = min(processStopAddress - processStartAddress, MAX_REL_ADDR);
  ULONG addr = MemDbg::findBytes(bytes, sizeof(bytes), processStartAddress, processStartAddress + range);
  if (!addr)
    return false;
  addr += addr_offset;
  enum
  {
    push_ebp = 0x55
  }; // beginning of the function
  if (*(BYTE *)addr != push_ebp)
    return false;

  HookParam hp;
  hp.address = addr;
  hp.offset = stackoffset(1);
  /* MeguLit 2026-11-27 (ハミダシクリエイティブ, Artemis, D3D9 + FreeType): the line is rasterised on the CPU into one layer texture,
     so the GDI and GPU glyph hides never see a glyph and the original stayed on screen. This is the same per-line UTF-8 entry
     as EmbedArtemis (Artemis3: string at stack arg 1, EMBED_AFTER_NEW), only matched by an older byte pattern: writable the
     same way, so the bridge's write-back hide (layer 1) can hand the game a blank line.
     It is the layout call of every text layer (one glyph or ruby base per call): the message window, the speaker name and the
     choice buttons all come through it. Split by the layer object (thiscall: ecx) so each layer is its own stream and only the
     selected dialogue layer is blanked; choices and names stay on screen. */
  hp.type = USING_STRING | NO_CONTEXT | USING_SPLIT | EMBED_ABLE | EMBED_AFTER_NEW;
  hp.split = regoffset(ecx);
  hp.text_fun = [](hook_context *context, HookParam *hp, TextBuffer *buffer, uintptr_t *split)
  { LayoutText(context, hp, buffer, split, true); };
  hp.filter_fun = Utf8TypeChecker;
  return NewHook(hp, "Artemis2");
}

bool InsertArtemis3Hook()
{
  const BYTE bytes[] = {
      0x55,                                           // 005FD780 | 55                       | push ebp                                |
      0x8B, 0xEC,                                     // 005FD781 | 8BEC                     | mov ebp,esp                             |
      0x83, 0xE4, 0xF8,                               // 005FD783 | 83E4 F8                  | and esp,FFFFFFF8                        |
      0x83, 0xEC, 0x3C,                               // 005FD786 | 83EC 3C                  | sub esp,3C                              |
      0xA1, XX4,                                      // 005FD789 | A1 6C908600              | mov eax,dword ptr ds:[86906C]           |
      0x33, 0xC4,                                     // 005FD78E | 33C4                     | xor eax,esp                             |
      0x89, 0x44, 0x24, 0x38,                         // 005FD790 | 894424 38                | mov dword ptr ss:[esp+38],eax           |
      0x53,                                           // 005FD794 | 53                       | push ebx                                |
      0x56,                                           // 005FD795 | 56                       | push esi                                |
      0x8B, 0xC1,                                     // 005FD796 | 8BC1                     | mov eax,ecx                             |
      0xC7, 0x44, 0x24, 0x14, 0x00, 0x00, 0x00, 0x00, // 005FD798 | C74424 14 00000000       | mov dword ptr ss:[esp+14],0             |
      0x8B, 0x4D, 0x0C,                               // 005FD7A0 | 8B4D 0C                  | mov ecx,dword ptr ss:[ebp+C]            |
      0x33, 0xF6,                                     // 005FD7A3 | 33F6                     | xor esi,esi                             |
      0x57,                                           // 005FD7A5 | 57                       | push edi                                |
      0x8B, 0x7D, 0x08,                               // 005FD7A6 | 8B7D 08                  | mov edi,dword ptr ss:[ebp+8]            |
      0x89, 0x44, 0x24, 0x14,                         // 005FD7A9 | 894424 14                | mov dword ptr ss:[esp+14],eax           |
      0x89, 0x4C, 0x24, 0x28,                         // 005FD7AD | 894C24 28                | mov dword ptr ss:[esp+28],ecx           |
      0x80, 0x3F, 0x00,                               // 005FD7B1 | 803F 00                  | cmp byte ptr ds:[edi],0                 |
      0x0F, 0x84, XX4,                                // 005FD7B4 | 0F84 88040000            | je ヘンタイ・プリズンsplit 1.5FDC42              |
      0x83, 0xB8, XX4, 0x00,                          // 005FD7BA | 83B8 74030000 00         | cmp dword ptr ds:[eax+374],0            |
      0x8B, 0xDF                                      // 005FD7C1 | 8BDF                     | mov ebx,edi                             |
  };

  enum
  {
    addr_offset = 0
  }; // distance to the beginning of the function, which is 0x55 (push ebp)
  ULONG range = min(processStopAddress - processStartAddress, MAX_REL_ADDR);
  ULONG addr = MemDbg::findBytes(bytes, sizeof(bytes), processStartAddress, processStartAddress + range);
  if (!addr)
    return false;
  addr += addr_offset;
  enum
  {
    push_ebp = 0x55
  }; // beginning of the function
  if (*(BYTE *)addr != push_ebp)
    return false;

  HookParam hp;
  hp.address = addr;
  hp.offset = stackoffset(1);
  hp.type = USING_STRING | EMBED_ABLE | EMBED_AFTER_NEW;
  hp.text_fun = [](hook_context *context, HookParam *hp, TextBuffer *buffer, uintptr_t *split)
  { LayoutText(context, hp, buffer, split, false); };
  hp.filter_fun = Utf8TypeChecker;
  return NewHook(hp, "EmbedArtemis");
}

namespace
{
  bool a4()
  {
    // 高慢な奥さんは好きですか？～傲慢人妻教師の堕とし方～
    std::vector<uint64_t> addrs;
    for (DWORD func : {(DWORD)GetGlyphOutlineA, (DWORD)GetGlyphOutlineW})
    {
      auto addrs_ = findiatcallormov_all(func, processStartAddress, processStartAddress, processStopAddress, PAGE_EXECUTE);
      addrs.insert(addrs.end(), addrs_.begin(), addrs_.end());
    }
    bool ok = false;
    for (auto addr : addrs)
    {
      auto funcaddr = MemDbg::findEnclosingAlignedFunction(addr);
      if (!funcaddr)
        continue;
      BYTE sig1[] = {0x81, XX, 0x00, 0x00, 0x10, 0x00};
      BYTE sig2[] = {0x68, 0x00, 0x02, 0x00, 0x00, 0x68, 0x00, 0x02, 0x00, 0x00};
      BYTE sig3[] = {XX, 0x80, 0x00, 0x00, 0x00, 0x0f, 0x95, 0xc1};
      BYTE sig4[] = {0xC1, XX, 0x18};
      int found = 0;
      for (auto sigsz : std::vector<std::pair<BYTE *, int>>{{sig1, sizeof(sig1)}, {sig2, sizeof(sig2)}, {sig3, sizeof(sig3)}, {sig4, sizeof(sig4)}})
      {
        auto fd = MemDbg::findBytes(sigsz.first, sigsz.second, funcaddr, addr);
        if (fd)
          found += 1;
      }
      if (found == 4)
      {
        {
          HookParam hp;
          hp.address = funcaddr;
          hp.type = CODEC_ANSI_BE;
          hp.offset = stackoffset(2);
          ok |= NewHook(hp, "Artemis4A");
        }
        {
          HookParam hp;
          hp.address = funcaddr + 5;
          hp.type = CODEC_UTF16;
          hp.offset = stackoffset(2);
          ok |= NewHook(hp, "Artemis4W");
        }
        return ok;
      }
    }
    return false;
  }
}
namespace
{
  bool artemis()
  {
    /*
    char __cdecl sub_417EF0(char a1, _DWORD *a2, int a3)
{
  int i; // [esp+0h] [ebp-4h]

  if ( !a3 )
  {
    if ( ((unsigned __int8)a1 ^ 0x20u) - 161 < 0x3C )
    {
      if ( a2 )
        *a2 = 1;
      return 1;
    }
    return 0;
  }
  if ( a3 == 1 )
  {
    if ( ((unsigned __int8)a1 < 0xA1u || (unsigned __int8)a1 > 0xF4u) && (unsigned __int8)a1 != 142 )
      return 0;
    if ( a2 )
      *a2 = 1;

      这个和64位的那个是一样的，但是这个函数在64位下是内联的，32位不内联，所以必须xref一下
    */
    const BYTE BYTES[] = {
        0x0f, 0xb6, 0x45, 0x08,
        0x83, 0xf0, 0x20,
        0x2d, 0xa1, 0x00, 0x00, 0x00,
        0x83, 0xf8, 0x3c,
        0x73, XX4

    };
    ULONG addr = MemDbg::findBytes(BYTES, sizeof(BYTES), processStartAddress, processStopAddress);
    if (!addr)
      return false;
    addr = MemDbg::findEnclosingAlignedFunction(addr);
    if (!addr)
      return false;
    for (auto addr_1 : findxref_reverse_checkcallop(addr, processStartAddress, processStopAddress, 0xe8))
    {
      /*
      char __cdecl sub_417EF0(char a1, _DWORD *a2, int a3)
{
  int i; // [esp+0h] [ebp-4h]

  if ( !a3 )
  {
    if ( ((unsigned __int8)a1 ^ 0x20u) - 161 < 0x3C )
    {
      if ( a2 )
        *a2 = 1;
      return 1;
    }
    return 0;
  }
  if ( a3 == 1 )
  {
    if ( ((unsigned __int8)a1 < 0xA1u || (unsigned __int8)a1 > 0xF4u) && (unsigned __int8)a1 != 142 )
      return 0;
    if ( a2 )
      *a2 = 1;
    return 1;
  }
  else
  {
    if ( a3 != 2 || (a1 & 0x80) == 0 )
      return 0;
    if ( a2 )
    {
      *a2 = -1;
      for ( i = 128; (i & a1) != 0; i >>= 1 )
        ++*a2;
    }
    return 1;
  }
}
      */
      /*
      .text:006032CC                 cmp     [ebp+var_10], 3FFh
 .text:006032D3                 jge     short loc_603315
 .text:006032D5                 mov     edx, [ebp+var_8]
 .text:006032D8                 movsx   eax, byte ptr [edx]
 .text:006032DB                 cmp     eax, 41h ; 'A'
 .text:006032DE                 jl      short loc_6032EB
 .text:006032E0                 mov     ecx, [ebp+var_8]
 .text:006032E3                 movsx   edx, byte ptr [ecx]
 .text:006032E6                 cmp     edx, 5Ah ; 'Z'
 .text:006032E9                 jle     short loc_603301
 .text:006032EB
 .text:006032EB loc_6032EB:                             ; CODE XREF: sub_603210+CE↑j
 .text:006032EB                 mov     eax, [ebp+var_8]
 .text:006032EE                 movsx   ecx, byte ptr [eax]
 .text:006032F1                 cmp     ecx, 61h ; 'a'
 .text:006032F4                 jl      short loc_603311
 .text:006032F6                 mov     edx, [ebp+var_8]
 .text:006032F9                 movsx   eax, byte ptr [edx]
 .text:006032FC                 cmp     eax, 7Ah ; 'z'
 .text:006032FF                 jg      short loc_603311
      */
      BYTE sig[] = {
          0x81, 0x7d, 0xf0, 0xff, 0x03, 0x00, 0x00};
      if (MemDbg::findBytes(sig, sizeof(sig), addr_1, addr_1 + 0x100))
      {
        addr = MemDbg::findEnclosingAlignedFunction(addr_1);
        if (!addr)
          return false;
        HookParam hp;
        hp.address = addr;
        hp.type = USING_STRING | CODEC_UTF8;
        hp.offset = stackoffset(1);
        return NewHook(hp, "Artemis");
      }
    }
    return false;
  }
}
namespace
{
  /*
float *__fastcall sub_5FEDD0(_DWORD *a1, int a2, int *a3, void *a4, void *a5, int a6)
{
  v137 = (float *)a1;
  v138 = (unsigned int)a1;
  v7 = a3;
  a1[1] = &unk_7E4D38;
  Src = a4;
  v135 = a5;
  a1[48] = &artemis::IDisplayObject::`vftable';
  v136 = 1;
  sub_5190E0(0);
  v146 = 1;
  v8 = a1[1];
  *a1 = &artemis::CTextLayer::COneLine::COneBlock::`vftable';
  *(_DWORD *)((char *)a1 + *(_DWORD *)(v8 + 4) + 4) = &off_7E4C80;
  *(_DWORD *)((char *)a1 + *(_DWORD *)(a1[1] + 4)) = *(_DWORD *)(a1[1] + 4) - 188;
  a1[29] = 0;
  a1[30] = 0;
  a1[31] = 0;
  a1[32] = 0;
  a1[33] = 0;
  v131 = a1 + 34;
  a1[34] = 0;
  a1[35] = 0;
  a1[36] = 0;
  LODWORD(v9) = a1 + 37;
  a1[37] = 0;
  LODWORD(v139) = a1 + 37;
  a1[38] = 0;
  a1[39] = 0;
  a1[40] = a3[159];
  a1[41] = a3[160];
  a1[42] = a3[161];
  a1[43] = a3[162];
  a1[44] = a3[196];
  a1[45] = 0;
  a1[46] = 0;
  LOBYTE(v146) = 4;
  v10 = Src;
  v11 = strlen((const char *)Src);
  v12 = *(_BYTE *)Src;
  v13 = 0;
  v142 = *(_BYTE *)Src;
  if ( a3[198] )
  {
    if ( a3[198] == 1 )
    {
      if ( (unsigned __int8)v12 >= 0xA1u && (unsigned __int8)v12 <= 0xF4u || v12 == -114 )
        v13 = 1;
    }
    else if ( a3[198] == 2 && v12 < 0 )
    {
      v13 = -1;
      LODWORD(v141) = v142;
      v10 = Src;
      v14 = 128;
      if ( v142 < 0 )
      {
        do
        {
          v14 >>= 1;
          ++v13;
        }
        while ( (v14 & LODWORD(v141)) != 0 );
        v9 = v139;
      }
    }
  }
  else
  {
    v13 = ((unsigned __int8)v12 ^ 0x20u) - 161 < 0x3C;
  }
  */
  bool charx()
  {
    // 此hook能捕获到被注音的文字，其他不行，但这个是单字符刷新。
    const BYTE BYTES[] = {
        0X0F, 0XB6, 0XC0,
        0X83, 0XF0, 0X20,
        0X2D, 0XA1, 0X00, 0X00, 0X00,
        0X83, 0XF8, 0X3C,
        0X73, XX,
        0XBF, 0X01, 0X00, 0X00, 0X00,
        0XEB, XX,
        0X83, XX, XX4, 0X01,
        0X75, XX,
        0X3C, 0XA1,
        0X72, 0X04,
        0X3C, 0XF4,
        0X76, 0X04,
        0X3C, 0X8E,
        0X75, XX};
    ULONG addr = MemDbg::findBytes(BYTES, sizeof(BYTES), processStartAddress, processStopAddress);
    if (!addr)
      return false;
    auto faddr = MemDbg::findEnclosingAlignedFunction(addr, 0x200);
    if (!faddr)
      return false;
    const BYTE CHECK[] = {0XC7, 0X07, XX4};
    ULONG addr2 = MemDbg::findBytes(CHECK, sizeof(CHECK), addr, faddr);
    if (!addr2)
      return false;
    if (!IsBadReadPtr(*(char **)(addr2 + 2), 4))
      return false;
    HookParam hp;
    hp.address = faddr;
    hp.type = USING_STRING;
    hp.offset = stackoffset(2);
    hp.filter_fun = Utf8TypeChecker;
    return NewHook(hp, "artemis::CTextLayer::COneLine::COneBlock");
  }
}
namespace
{
  /* MeguLit 2026-12-06 (ピオフィオーレの晩鐘 -Ricordo-, IET): the text hooks above say what is printed, not whether the text
     window is on screen. The engine's own handlers of [lyprop], [lydel] and [chgmsg] and its boot routine are observed
     (ArtemisTags.h) and reported as layer facts; nothing is written and no text comes from these hooks. An engine build
     whose tag table is compiled another way is left without them. */
  ArtemisTags::Filter TagFilter;
  ULONG TagHandler(const char *name)
  {
    char text[16] = {};
    size_t size = strlen(name) + 2; // NUL name NUL: the whole literal
    memcpy(text + 1, name, size - 2);
    ULONG literal = MemDbg::findBytes(text, size, processStartAddress, processStopAddress);
    if (!literal)
      return 0;
    BYTE push[5] = {0x68};
    memcpy(push + 1, &++literal, 4);
    for (ULONG at = processStartAddress; (at = MemDbg::findBytes(push, sizeof(push), at, processStopAddress)); at++)
      if (ULONG handler = ArtemisTags::Handler((const BYTE *)at, processStopAddress - at, processStartAddress, processStopAddress))
        return handler;
    return 0;
  }
  void TagSeen(const char *tag, hook_context *context)
  {
    char line[80];
    if (ArtemisTags::Layer(TagFilter, tag, context->stack[1], line, sizeof(line)))
      Msg::Log("%s", line);
    if (!PlacesOn)
      return;
    if (!strcmp(tag, "lyprop"))
      Places.Move(context->stack[1], SayLine);
    else if (!strcmp(tag, "lydel"))
      Places.Delete(context->stack[1], SayLine);
    else if (!strcmp(tag, "chgmsg"))
      Places.Change(context->stack[1]);
  }
  // "#layer <ids>=<role>" lines of this process's control file (core/engine-draw.cjs), UTF-16LE; read once a second.
  void ReadLayerRoles()
  {
    ArtemisTags::Roles roles{};
    wchar_t tmp[MAX_PATH], file[MAX_PATH + 64];
    DWORD n = GetTempPathW(MAX_PATH, tmp);
    if (n && n < MAX_PATH)
    {
      swprintf_s(file, L"%sMeguLit\\draw\\%lu.txt", tmp, GetCurrentProcessId());
      HANDLE h = CreateFileW(file, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, 0, nullptr);
      if (h != INVALID_HANDLE_VALUE)
      {
        static unsigned char bytes[16384];
        DWORD got = 0;
        if (ReadFile(h, bytes, sizeof(bytes), &got, nullptr))
        {
          char line[64];
          size_t used = 0;
          bool plain = true;
          for (DWORD p = (got >= 2 && bytes[0] == 0xff && bytes[1] == 0xfe) ? 2 : 0; p + 1 < got; p += 2)
          {
            unsigned c = bytes[p] | bytes[p + 1] << 8;
            if (c == '\n' || c == '\r')
            {
              line[used] = 0;
              if (plain && used)
                roles.Line(line);
              used = 0;
              plain = true;
            }
            else if (c > 0x7e || used + 1 >= sizeof(line))
              plain = false; // a role line is short ASCII; the replacement table's lines are neither
            else
              line[used++] = (char)c;
          }
        }
        CloseHandle(h);
      }
    }
    AcquireSRWLockExclusive(&LayerRolesLock);
    bool changed = memcmp(&roles, &LayerRoles, sizeof(roles)) != 0;
    LayerRoles = roles;
    ReleaseSRWLockExclusive(&LayerRolesLock);
    if (changed)
      Msg::Log("ToMe_ENGINE_TEXT engine=artemis roles %u", roles.count);
  }
  DWORD WINAPI WatchLayerRoles(void *)
  {
    for (;;)
    {
      ReadLayerRoles();
      Sleep(1000);
    }
  }
  bool TagHook(ULONG address, decltype(HookParam::text_fun) seen, LPCSTR name)
  {
    if (!address)
      return false;
    HookParam hp;
    hp.address = address;
    hp.type = USING_STRING | NO_CONTEXT;
    hp.text_fun = seen;
    return NewHook(hp, name);
  }
  // The boot routine: the callee of the [reset] handler that reads ini.Boot. A reset from the engine's own key reaches it without the tag.
  ULONG BootRoutine(ULONG reset)
  {
    const char key[] = "\0ini.Boot";
    ULONG literal = MemDbg::findBytes(key, sizeof(key), processStartAddress, processStopAddress);
    if (!reset || !literal)
      return 0;
    BYTE push[5] = {0x68};
    memcpy(push + 1, &++literal, 4);
    for (ULONG at = reset; at < reset + 0x60; at++)
    {
      if (*(BYTE *)at != 0xE8)
        continue;
      ULONG callee = at + 5 + *(LONG *)(at + 1);
      if (callee >= processStartAddress && callee + 0x100 <= processStopAddress && MemDbg::findBytes(push, sizeof(push), callee, callee + 0x100))
        return callee;
    }
    return 0;
  }
  bool InsertArtemisTagHooks()
  {
    ULONG lyprop = TagHandler("lyprop"), lydel = TagHandler("lydel"), chgmsg = TagHandler("chgmsg"), boot = BootRoutine(TagHandler("reset"));
    if (!lyprop || !lydel || !chgmsg || !boot)
      return false;
    bool ok = TagHook(lyprop, [](hook_context *context, HookParam *, TextBuffer *, uintptr_t *)
                      { TagSeen("lyprop", context); }, "ArtemisTagLyprop");
    ok &= TagHook(lydel, [](hook_context *context, HookParam *, TextBuffer *, uintptr_t *)
                  { TagSeen("lydel", context); }, "ArtemisTagLydel");
    ok &= TagHook(chgmsg, [](hook_context *context, HookParam *, TextBuffer *, uintptr_t *)
                  { TagSeen("chgmsg", context); }, "ArtemisTagChgmsg");
    ok &= TagHook(boot, [](hook_context *, HookParam *, TextBuffer *, uintptr_t *)
                  {
                    char line[80];
                    TagFilter.Boot(line, sizeof(line));
                    Msg::Log("%s", line);
                    if (PlacesOn)
                      Places.Boot(SayLine);
                  }, "ArtemisBoot");
    Msg::Log("ToMe_ARTEMIS_LAYER hooks %s", ok ? "installed" : "incomplete");
    /* the places of the other text layers need four more tags; without all of them no place is known and nothing is blanked */
    ULONG endmsg = TagHandler("/chgmsg"), font = TagHandler("font"), fontinit = TagHandler("fontinit"), tween = TagHandler("lytween");
    bool places = ok && endmsg && font && fontinit && tween;
    if (places)
    {
      places = TagHook(endmsg, [](hook_context *, HookParam *, TextBuffer *, uintptr_t *)
                       { if (PlacesOn) Places.Return(); }, "ArtemisTagEndChgmsg");
      places &= TagHook(font, [](hook_context *context, HookParam *, TextBuffer *, uintptr_t *)
                        { if (PlacesOn) Places.Font(context->stack[1]); }, "ArtemisTagFont");
      places &= TagHook(fontinit, [](hook_context *, HookParam *, TextBuffer *, uintptr_t *)
                        { if (PlacesOn) Places.FontInit(); }, "ArtemisTagFontinit");
      places &= TagHook(tween, [](hook_context *context, HookParam *, TextBuffer *, uintptr_t *)
                        { if (PlacesOn) Places.Tween(context->stack[1], SayLine); }, "ArtemisTagLytween");
    }
    Msg::Log("ToMe_ENGINE_TEXT engine=artemis hooks %s endmsg=%x font=%x fontinit=%x lytween=%x", places ? "installed" : "incomplete", endmsg, font, fontinit, tween);
    if (places)
    {
      if (ULONG page = TagHandler("rp")) // only a probed text needs it: without it that text grows until its layer is chosen again
        TagHook(page, [](hook_context *, HookParam *, TextBuffer *, uintptr_t *)
                { if (PlacesOn) Places.Page(); }, "ArtemisTagRp");
      InterlockedExchange(&PlacesOn, 1);
      if (HANDLE watch = CreateThread(nullptr, 0, WatchLayerRoles, nullptr, 0, nullptr))
        CloseHandle(watch);
    }
    return ok;
  }
}
bool Artemis::attach_function()
{
  bool text = (charx() || artemis()) | (InsertArtemis1Hook() || InsertArtemis2Hook() || InsertArtemis3Hook() || a4());
  if (text)
    InsertArtemisTagHooks();
  return text;
}