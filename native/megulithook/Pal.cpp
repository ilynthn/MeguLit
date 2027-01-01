#include "Pal.h"
#include "ToMeTextPos.h"
#include "PalTextBounds.h"
#include "PalMessage.h"
#include "PalBody.h"
#include "EngineBodyThread.h"
// MeguLit (issues 120/121): where Pal draws its text, for MeguLit's position following (E422). Every Pal.dll export is
// cdecl. The layout routine locks a text sprite (PalSpriteLock(sprite,&w,&h) returns its pixels), draws the text one
// glyph per PalFontDrawText(buffer,glyph,x,y,w,h,...) call in sprite pixels, with the size from PalFontGetFontSize(),
// and unlocks it; PalSpriteSetPos(sprite,float x,float y,z) places the sprite in design pixels every frame. One
// lock-to-unlock span is one transaction: its glyphs, moved by the sprite's last position, are sent as ToMe_TEXTPOS
// engine=pal_sprite_v1 when it unlocks. Furigana (glyphs under 3/4 of the largest size) is left out. The token is an
// FNV-1a hash of the drawn text without whitespace, 0 when every glyph is blank (MeguLit hid the line: the game still
// lays out the blanked line, so its place is still reported). MeguLit pairs the token with the hook line; a speaker
// plate is a transaction of its own and pairs with nothing. Engine-wide: every Pal game, nothing per title.
namespace PalPos
{
  struct Glyph
  {
    long x, y, size;
    std::wstring text;
  };
  static SRWLOCK Lock = SRWLOCK_INIT;
  static uintptr_t Sprite = 0;
  static std::vector<Glyph> Glyphs;
  static std::unordered_map<uintptr_t, std::pair<long, long>> Placed;
  static PalBody::Page Body; // under Lock
  static __declspec(thread) bool Repainting = false; // the exports called from here
  static long CallFontSize(FARPROC fn)
  {
    __try
    {
      return (long)((short(__cdecl *)())fn)();
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
      return 0;
    }
  }
  static long FontSize()
  {
    static FARPROC fn = nullptr;
    if (!fn)
      if (auto m = GetModuleHandleW(L"Pal.dll"))
        fn = GetProcAddress(m, "PalFontGetFontSize");
    return fn ? CallFontSize(fn) : 0;
  }
  static bool CopyGlyph(const char *p, char *bytes)
  {
    __try
    {
      for (int i = 0; i < 7 && p[i]; i++)
        bytes[i] = p[i];
      return true;
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
      return false;
    }
  }
  static std::wstring Wide(const char *p)
  {
    char bytes[8] = {};
    if (!CopyGlyph(p, bytes))
      return L"";
    int n = MultiByteToWideChar(932, 0, bytes, -1, nullptr, 0);
    if (n <= 1)
      return L"";
    std::wstring w(n - 1, L'\0');
    MultiByteToWideChar(932, 0, bytes, -1, &w[0], n);
    return w;
  }
  static void Locked(hook_context *s, HookParam *, TextBuffer *, uintptr_t *)
  {
    if (Repainting)
      return;
    AcquireSRWLockExclusive(&Lock);
    Sprite = s->stack[1];
    Glyphs.clear();
    long w = 0, h = 0; // no canvas, no places: the game draws
    if (PalMessage::Canvas(&w, &h))
      Body.locked(GetCurrentThreadId(), s->stack);
    ReleaseSRWLockExclusive(&Lock);
  }
  /* PalBody.h: the dialogue's sprite gets its picture with or without the text. On the game's thread, nothing of ours locked: the
     exports are the game's own (E422) and end up in the observers above */
  static uintptr_t CallLock(FARPROC fn, uintptr_t sprite, int *w, int *h)
  {
    __try
    {
      return ((uintptr_t(__cdecl *)(uintptr_t, int *, int *))fn)(sprite, w, h);
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
      return 0;
    }
  }
  static void CallUnlock(FARPROC fn, uintptr_t sprite)
  {
    __try
    {
      ((void(__cdecl *)(uintptr_t))fn)(sprite);
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
    }
  }
  // whether the game has this sprite on the screen; -1: this Pal does not say
  static int Visible(uintptr_t sprite)
  {
    auto pal = GetModuleHandleW(L"Pal.dll");
    FARPROC fn = pal ? GetProcAddress(pal, "PalSpriteViewIs") : nullptr;
    __try
    {
      return fn ? ((int(__cdecl *)(uintptr_t))fn)(sprite) != 0 : -1;
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
      return -1;
    }
  }
  // PalBody.h: the text window leaves and comes back by its sprites
  static void Viewing(hook_context *s, HookParam *, TextBuffer *, uintptr_t *)
  {
    AcquireSRWLockExclusive(&Lock);
    Body.view(s->stack[1], s->stack[2] != 0);
    ReleaseSRWLockExclusive(&Lock);
  }
  static void Releasing(hook_context *s, HookParam *, TextBuffer *, uintptr_t *)
  {
    AcquireSRWLockExclusive(&Lock);
    Body.released(s->stack[1]);
    ReleaseSRWLockExclusive(&Lock);
  }
  static void Repaint()
  {
    auto pal = GetModuleHandleW(L"Pal.dll");
    FARPROC lock = pal ? GetProcAddress(pal, "PalSpriteLock") : nullptr, unlock = pal ? GetProcAddress(pal, "PalSpriteUnlock") : nullptr;
    const std::vector<PalBody::Pixel> *now, *next;
    AcquireSRWLockShared(&Lock);
    uintptr_t sprite = Body.plan(&now, &next) ? Body.sprite : 0;
    ReleaseSRWLockShared(&Lock);
    if (!sprite || Repainting)
      return;
    Repainting = true;
    int w = 0, h = 0;
    uintptr_t pixels = lock && unlock ? CallLock(lock, sprite, &w, &h) : 0;
    // a sprite that cannot be opened is no line of ours any more (repaint gives it up): it is not asked for again at the next look
    AcquireSRWLockExclusive(&Lock);
    if (Body.sprite == sprite)
      Body.repaint((PalBody::Pixel *)pixels, w, h);
    ReleaseSRWLockExclusive(&Lock);
    if (pixels)
      CallUnlock(unlock, sprite);
    Repainting = false;
  }
  static void Placing(hook_context *s, HookParam *, TextBuffer *, uintptr_t *)
  {
    float x, y;
    memcpy(&x, &s->stack[2], sizeof x);
    memcpy(&y, &s->stack[3], sizeof y);
    if (!(x > -20000.f && x < 20000.f && y > -20000.f && y < 20000.f))
      return;
    AcquireSRWLockExclusive(&Lock);
    if (Placed.size() > 4096)
      Placed.clear();
    Placed[s->stack[1]] = {(long)x, (long)y};
    const bool first = Body.placed(s->stack[1], (long)x, (long)y);
    ReleaseSRWLockExclusive(&Lock);
    if (first)
      Repaint();
  }
  static void Drawn(hook_context *s, HookParam *, TextBuffer *buffer, uintptr_t *)
  {
    auto text = (const char *)s->stack[2];
    long x = (long)(int)s->stack[3], y = (long)(int)s->stack[4], size = FontSize();
    if (!text)
      return;
    std::wstring glyph = Wide(text);
    AcquireSRWLockExclusive(&Lock);
    if (Sprite && Glyphs.size() < 2000 && x > -20000 && x < 20000 && y > -20000 && y < 20000)
      Glyphs.push_back({x, y, size > 0 && size < 400 ? size : 0, glyph});
    if (Sprite)
      Body.glyph((PalBody::Pixel *)s->stack[1], (long)(int)s->stack[5], (long)(int)s->stack[6], x, y, size > 0 && size < 400 ? size : 0, WideStringToString(glyph, CP_UTF8));
    ReleaseSRWLockExclusive(&Lock);
    buffer->from(text);
  }
  static void Unlocked(hook_context *s, HookParam *, TextBuffer *, uintptr_t *)
  {
    if (Repainting)
      return;
    std::vector<Glyph> glyphs;
    long px = 0, py = 0;
    const int visible = Visible(s->stack[1]); // the game's own export: nothing of ours locked
    AcquireSRWLockExclusive(&Lock);
    if (s->stack[1] == Sprite)
    {
      glyphs.swap(Glyphs);
      auto at = Placed.find(Sprite);
      const bool known = at != Placed.end();
      if (known)
        px = at->second.first, py = at->second.second;
      Sprite = 0;
      long w = 0, h = 0;
      if (PalMessage::Canvas(&w, &h))
        Body.unlocked(s->stack[1], known, px, py, w, h, visible);
    }
    ReleaseSRWLockExclusive(&Lock);
    if (glyphs.empty())
      return;
    long largest = 0;
    for (auto &g : glyphs)
      largest = max(largest, g.size);
    unsigned token = 2166136261u;
    bool any = false;
    for (auto &g : glyphs)
      if (g.size * 4 >= largest * 3)
        for (wchar_t c : g.text)
          if (c != L' ' && c != L'\x3000' && c != L'\t' && c != L'\r' && c != L'\n')
          {
            any = true;
            token ^= (unsigned short)c;
            token *= 16777619u;
          }
    ToMeTextPos::Begin(any ? token : 0);
    for (auto &g : glyphs)
      if (g.size * 4 >= largest * 3)
        ToMeTextPos::Glyph("pal_sprite_v1", px + g.x, py + g.y, g.size ? g.size : largest);
    ToMeTextPos::Flush("pal_sprite_v1");
    /* MeguLit 2026-12-08 (PalMessage.h): the row the text routine was just handed, when it was the speaker's name */
    for (auto &g : glyphs)
      if (g.size * 4 >= largest * 3)
      {
        PalMessage::Placed(px + g.x, py + g.y, g.size ? g.size : largest);
        break;
      }
  }
  /* the text routine of the later generation (redcheris below) writes back by itself: it stands aside while the dialogue is taken out of the sprite */
  static bool ByRegister = false;
  static volatile LONG Unmeasured = 0; // this process was asked for its places once: nobody calibrated the game
  static uintptr_t Kind(uintptr_t routine, const char *text, const uintptr_t *stack);
  static DWORD WINAPI WatchBody(void *)
  {
    for (;; ControlWait::Pause(250))
    {
      EngineBody::Ready("softpal", true);
      bool on = EngineBody::Control();
      if (on && ByRegister && !InterlockedExchange(&Unmeasured, 1))
      {
        EngineBody::Kind = Kind;
        EngineBody::KindOf = "Pal";
      }
      if (ByRegister)
        EngineBody::KeepText = on ? "Pal" : nullptr;
      AcquireSRWLockExclusive(&Lock);
      bool owed = Body.enable(on);
      DWORD thread = Body.thread;
      const uintptr_t window = on ? Body.window : 0;
      ReleaseSRWLockExclusive(&Lock);
      if (window)
      {
        const int visible = Visible(window); // the game's own export: nothing of ours locked
        AcquireSRWLockExclusive(&Lock);
        Body.seen(window, visible);
        ReleaseSRWLockExclusive(&Lock);
      }
      if (owed)
        EngineBody::OnGameThread(thread, Repaint);
    }
  }
  // the readings the line's own markup sets over it: <r reading>characters</r>
  static std::vector<PalBody::Reading> Readings(const std::string &text)
  {
    std::vector<PalBody::Reading> all;
    for (size_t at = 0; (at = text.find("<r", at)) != std::string::npos;)
    {
      size_t end = text.find('>', at);
      if (end == std::string::npos)
        break;
      PalBody::Reading reading;
      for (size_t i = at + 2; i < end;)
      {
        int n = IsDBCSLeadByteEx(932, (BYTE)text[i]) && i + 1 < end ? 2 : 1;
        std::string one = text.substr(i, n);
        i += n;
        if (one != " " || !reading.empty())
          reading.push_back(WideStringToString(Wide(one.c_str()), CP_UTF8));
      }
      if (!reading.empty())
        all.push_back(reading);
      at = end + 1;
    }
    return all;
  }
  // the text routine is called: for the dialogue (text: as the game wrote it) or for anything else
  static bool BodyLine(hook_context *s, const char *text, size_t bytes)
  {
    bool dialogue = PalMessage::IsLine(s);
    std::vector<PalBody::Reading> readings;
    if (dialogue)
      readings = Readings(std::string(text, bytes));
    AcquireSRWLockExclusive(&Lock);
    bool ours = false;
    if (dialogue)
      ours = Body.line({GetCurrentThreadId(), s->stack, s->stack[0]}, readings);
    else
      Body.other();
    ReleaseSRWLockExclusive(&Lock);
    return ours;
  }
  /* what the routine is about to draw, for a hook without a text function (EngineBodyControl.h): 1 the dialogue, 2 the name, 3 anything else */
  static uintptr_t Kind(uintptr_t routine, const char *text, const uintptr_t *stack)
  {
    if (routine != PalMessage::Routine)
      return 0;
    auto s = CONTAINING_RECORD(stack, hook_context, stack);
    size_t bytes = 0;
    __try
    {
      bytes = text ? strnlen(text, 4096) : 0;
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
      return 3;
    }
    PalMessage::Row(s, &s->edx);
    BodyLine(s, text, bytes);
    return PalMessage::IsLine(s) ? Engine::ScenarioRole : PalMessage::IsName(stack) ? Engine::NameRole : 3;
  }
  static void BodyReady(bool byRegister = false)
  {
    long w = 0, h = 0;
    ByRegister = byRegister;
    if (!PalMessage::Ready || !PalMessage::Canvas(&w, &h))
      return;
    EngineBody::Renew();
    static volatile LONG watching = 0; // engine detection runs again for the next MeguLit in the same game
    if (!InterlockedExchange(&watching, 1))
      if (HANDLE watch = CreateThread(nullptr, 0, WatchBody, nullptr, 0, nullptr))
        CloseHandle(watch);
  }
  static void Observe(const char *function, void (*fn)(hook_context *, HookParam *, TextBuffer *, uintptr_t *))
  {
    HookParam hp;
    hp.type = USING_STRING | MODULE_OFFSET | FUNCTION_OFFSET;
    wcscpy_s(hp.module, L"Pal.dll");
    strcpy_s(hp.function, function);
    hp.text_fun = fn;
    NewHook(hp, function);
  }
}
/** jichi 6/1/2014 AMUSE CRAFT
 *  Related brands: http://erogetrailers.com/brand/2047
 *  Sample game: 魔女こいにっ� *  See:  http://sakuradite.com/topic/223
 *  Sample H-code: /HBN-4*0:18@26159:MAJOKOI_try.exe (need remove context, though)
 *
 *  Sample games:
 *  - 時計仕掛け�レイライン
 *  - きみと僕との騎士の日� *
 *  /HBN-4*0:18@26159:MAJOKOI_TRY.EXE
 *  - addr: 155993
 *  - length_offset: 1
 *  - module: 104464j455
 *  - off: 4294967288 = 0xfffffff8
 *  - split: 24 = 0x18
 *  - type: 1112 = 0x458
 *
 *  Call graph:
 *  - hook reladdr:  0x26159, fun reladdr: 26150
 *  - scene fun reladdr: 0x26fd0
 *    - arg1 and arg3 are pointers
 *    - arg2 is the text
 *  - scenairo only reladdr: 0x26670
 *  Issue for implementing embeded engine: two functions are needed to be hijacked
 *
 *  013c614e     cc             int3
 *  013c614f     cc             int3
 *  013c6150  /$ 55             push ebp ; jichi: function starts, this function seems to process text encoding
 *  013c6151  |. 8bec           mov ebp,esp
 *  013c6153  |. 8b45 08        mov eax,dword ptr ss:[ebp+0x8]
 *  013c6156  |. 0fb608         movzx ecx,byte ptr ds:[eax]
 *  013c6159  |. 81f9 81000000  cmp ecx,0x81 ; jichi: hook here
 *  013c615f  |. 7c 0d          jl short majokoi_.013c616e
 *  013c6161  |. 8b55 08        mov edx,dword ptr ss:[ebp+0x8]
 *  013c6164  |. 0fb602         movzx eax,byte ptr ds:[edx]
 *  013c6167  |. 3d 9f000000    cmp eax,0x9f
 *  013c616c  |. 7e 1c          jle short majokoi_.013c618a
 *  013c616e  |> 8b4d 08        mov ecx,dword ptr ss:[ebp+0x8]
 *  013c6171  |. 0fb611         movzx edx,byte ptr ds:[ecx]
 *  013c6174  |. 81fa e0000000  cmp edx,0xe0
 *  013c617a  |. 7c 30          jl short majokoi_.013c61ac
 *  013c617c  |. 8b45 08        mov eax,dword ptr ss:[ebp+0x8]
 *  013c617f  |. 0fb608         movzx ecx,byte ptr ds:[eax]
 *  013c6182  |. 81f9 fc000000  cmp ecx,0xfc
 *  013c6188  |. 7f 22          jg short majokoi_.013c61ac
 *  013c618a  |> 8b55 08        mov edx,dword ptr ss:[ebp+0x8]
 *  013c618d  |. 0fb642 01      movzx eax,byte ptr ds:[edx+0x1]
 *  013c6191  |. 83f8 40        cmp eax,0x40
 *  013c6194  |. 7c 16          jl short majokoi_.013c61ac
 *  013c6196  |. 8b4d 08        mov ecx,dword ptr ss:[ebp+0x8]
 *  013c6199  |. 0fb651 01      movzx edx,byte ptr ds:[ecx+0x1]
 *  013c619d  |. 81fa fc000000  cmp edx,0xfc
 *  013c61a3  |. 7f 07          jg short majokoi_.013c61ac
 *  013c61a5  |. b8 01000000    mov eax,0x1
 *  013c61aa  |. eb 02          jmp short majokoi_.013c61ae
 *  013c61ac  |> 33c0           xor eax,eax
 *  013c61ae  |> 5d             pop ebp
 *  013c61af  \. c3             retn
 */
static bool InsertOldPalHook() // this is used in case the new pattern does not work
{
  const BYTE bytes[] = {
      0x55,             // 013c6150  /$ 55             push ebp ; jichi: function starts
      0x8b, 0xec,       // 013c6151  |. 8bec           mov ebp,esp
      0x8b, 0x45, 0x08, // 013c6153  |. 8b45 08        mov eax,dword ptr ss:[ebp+0x8]
      0x0f, 0xb6, 0x08, // 013c6156  |. 0fb608         movzx ecx,byte ptr ds:[eax]
      0x81, 0xf9        // 81000000  // 013c6159  |. 81f9 81000000  cmp ecx,0x81 ; jichi: hook here
  };
  enum
  {
    addr_offset = sizeof(bytes) - 2
  };
  ULONG range = min(processStopAddress - processStartAddress, MAX_REL_ADDR);
  ULONG addr = MemDbg::findBytes(bytes, sizeof(bytes), processStartAddress, processStartAddress + range);
  // GROWL_DWORD(reladdr); // supposed to be 0x21650
  // GROWL_DWORD(reladdr  + addr_offset);
  // reladdr = 0x26159; // 魔女こいにっ�trial
  if (!addr)
  {
    return false;
  }

  HookParam hp;
  hp.address = addr + addr_offset;
  // hp.type = NO_CONTEXT|USING_SPLIT|DATA_INDIRECT; // 0x418
  // hp.type = NO_CONTEXT|USING_SPLIT|DATA_INDIRECT|RELATIVE_SPLIT;  // Use relative address to prevent floating issue
  hp.type = NO_CONTEXT | USING_SPLIT | DATA_INDIRECT;
  hp.offset = regoffset(eax); // eax
  return NewHook(hp, "Pal");
}
namespace
{
  /* The embed wait may overlap another thread; a single owned snapshot also rejects stale/nested answers */
  static __declspec(thread) PalTextBounds::Snapshot Pending = {};
  static __declspec(thread) bool KeepText = false;
  static bool CaptureText(const char *text)
  {
    __try
    {
      return PalTextBounds::Capture(text, &Pending);
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
      Pending.valid = false;
      return false;
    }
  }
  static bool ApplyText(char *text, const char *replacement, size_t bytes)
  {
    __try
    {
      return PalTextBounds::Apply(&Pending, text, replacement, bytes);
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
      Pending.valid = false;
      return false;
    }
  }
  void before(hook_context *s, HookParam *hp, TextBuffer *buffer, uintptr_t *role)
  {
    auto text = (LPSTR)s->stack[2]; // text in arg2
    if (!CaptureText(text))
      return;
    auto retaddr = s->stack[0];
    if (*(WORD *)(retaddr - 8) == 0x088b) // 8b08  mov ecx,dword ptr ds:[eax]
      *role = s->stack[3] ? Engine::ScenarioRole : Engine::NameRole;
    buffer->from(Pending.bytes + Pending.slice.prefix, (int)Pending.slice.body);
    /* MeguLit 2026-12-08 (PalMessage.h): the host has the text; the speaker's name row is handed to the routine as blanks while
       the line is hidden (off unless draw.softpalMessage is on and the build is recognised) */
    PalMessage::Row(s, &s->stack[2]);
    /* PalBody.h: the text stays as the game wrote it; its picture is taken out of the sprite */
    KeepText = PalPos::BodyLine(s, Pending.bytes + Pending.slice.prefix, Pending.slice.body);
  }
  void after(hook_context *s, TextBuffer buffer, HookParam *)
  {
    if (KeepText)
      return;
    std::string newData = buffer.strA();
    auto text = (LPSTR)s->stack[2]; // text in arg2
    /* An unknown allocation cannot safely grow, so a longer translation leaves the original span intact */
    if (!ApplyText(text, newData.data(), newData.size()))
      Msg::Log("ToMe_PAL_EMBED rejected reason=unsafe-or-stale-span bytes=%lu", (unsigned long)newData.size());
  }

  std::string rubyRemove(std::string text)
  {
    text = re::sub(text, "<r(.*?)>(.*?)</r>", "$2");
    text = re::sub(text, "<c(.*?)>(.*?)</c>", "$2");
    text = re::sub(text, "<s(.*?)>(.*?)</s>", "$2");
    return text;
  }
}
static bool InsertNewPal1Hook()
{
  // 有乱码，无法处理。并且遇到某些中文字符会闪退
  const BYTE bytes[] = {
      0x55,             // 002c6ab0   55               push ebp
      0x8b, 0xec,       // 002c6ab1   8bec             mov ebp,esp
      0x83, 0xec, 0x78, // 002c6ab3   83ec 78          sub esp,0x78
      0xa1, XX4,        // 002c6ab6   a1 8c002f00      mov eax,dword ptr ds:[0x2f008c]
      0x33, 0xc5,       // 002c6abb   33c5             xor eax,ebp
      0x89, 0x45, 0xf8  // 002c6abd   8945 f8          mov dword ptr ss:[ebp-0x8],eax ; mireado : small update
  };
  ULONG range = min(processStopAddress - processStartAddress, MAX_REL_ADDR);
  ULONG addr = MemDbg::findBytes(bytes, sizeof(bytes), processStartAddress, processStartAddress + range);
  if (!addr)
  {
    return false;
  }

  HookParam hp;
  hp.address = addr;
  hp.offset = stackoffset(2); // arg2
  hp.type = USING_STRING | EMBED_ABLE | NO_CONTEXT;
  hp.text_fun = before;
  hp.embed_fun = after;
  hp.filter_fun = [](TextBuffer *buffer, HookParam *hp)
  {
    buffer->from(rubyRemove(buffer->strA()));
  };
  hp.embed_hook_font = F_CreateFontIndirectA | F_CreateFontA;
  bool hooked = NewHook(hp, "Pal");
  if (hooked)
    PalMessage::Arm(addr);
  if (hooked)
    PalPos::BodyReady();
  return hooked;
}
// Eguni 2016/11/06
// Supporting new Pal engine, tested with 恋×シンアイ彼女
static bool InsertNewPal2Hook()
{
  const BYTE bytes[] = {
      0x55,             // 0124E220   55               push ebp; doesn't works... why?
      0x8b, 0xec,       // 0124E221   8bec             mov ebp,esp
      0x83, 0xec, 0x7c, // 0124E223   83ec 7c          sub esp,0x7C
      0xa1, XX4,        // 0124E226   a1 788D2901      mov eax,dword ptr ds:[0x2f008c]
      0x33, 0xc5,       // 0124E22B   33c5             xor eax,ebp
      0x89, 0x45, 0xfc, // 0124E22D   8945 FC          mov dword ptr ss:[ebp-0x8],eax ; mireado : small update
      0xe8              // 0136e230   e8			   call 01377800
  };
  ULONG range = min(processStopAddress - processStartAddress, MAX_REL_ADDR);
  ULONG addr = MemDbg::findBytes(bytes, sizeof(bytes), processStartAddress, processStartAddress + range);
  if (!addr)
  {
    return false;
  }

  HookParam hp;
  hp.address = addr;
  hp.offset = stackoffset(2); // arg2
  hp.type = USING_STRING;
  return NewHook(hp, "Pal");
}
namespace
{
  bool redcheris()
  {
    const BYTE bytes[] = {
        // int __usercall sub_44E1E0@<eax>(
        //        char *a1@<edx>,

        // if ( *(_DWORD *)a1 == 1047683644 )
        0x8B, 0x06,
        0x3D, 0x3C, 0x62, 0x72, 0x3E,
        0x75, 0x10};
    ULONG range = min(processStopAddress - processStartAddress, MAX_REL_ADDR);
    ULONG addr = MemDbg::findBytes(bytes, sizeof(bytes), processStartAddress, processStartAddress + range);
    if (!addr)
      return false;
    addr = MemDbg::findEnclosingAlignedFunction(addr);
    if (!addr)
      return false;
    HookParam hp;
    hp.address = addr;
    hp.offset = regoffset(edx);
    hp.type = USING_STRING | EMBED_ABLE | EMBED_AFTER_NEW;
    // 无法编码的字符无法显示，若开启dyna则会直接略过这个字，还不如不开。
    //[230929] [ユニゾンシフト] 恋とHしかしていない！
    hp.lineSeparator = L"<br>";
    hp.filter_fun = [](TextBuffer *buffer, HookParam *hp)
    {
      auto text = rubyRemove(buffer->strA());
      /* the engine's own codes (%0, %12) are not drawn; services/original-engines/softpal.cjs drops the same ones. Only for a game nobody
         calibrated: the text a calibrated one was measured with stays as it is */
      buffer->from(PalPos::Unmeasured ? re::sub(text, "%[0-9]+", "") : text);
    };
    if (!NewHook(hp, "Pal"))
      return false;
    PalMessage::WithCaller = true;
    PalMessage::Arm(addr);
    PalPos::BodyReady(true);
    return true;
  }
}

bool InsertPalHook() // use Old Pal first, which does not have ruby
{
  auto succ = false;
  // PalFontDrawText keeps its text stream and also feeds the position transaction (MeguLit, issues 120/121).
  PalPos::Observe("PalSpriteLock", PalPos::Locked);
  PalPos::Observe("PalSpriteSetPos", PalPos::Placing);
  PalPos::Observe("PalSpriteUnlock", PalPos::Unlocked);
  PalPos::Observe("PalSpriteViewCtrl", PalPos::Viewing);
  PalPos::Observe("PalSpriteRelease", PalPos::Releasing);
  {
    HookParam hp;
    hp.type = USING_STRING | MODULE_OFFSET | FUNCTION_OFFSET;
    wcscpy_s(hp.module, L"Pal.dll");
    strcpy_s(hp.function, "PalFontDrawText");
    hp.text_fun = PalPos::Drawn;
    succ |= NewHook(hp, "PalFontDrawText");
  }
  for (auto func : {"PalSpriteCreateTextEx", "PalSpriteCreateText"})
  {
    HookParam hp;
    hp.type = USING_STRING | MODULE_OFFSET | FUNCTION_OFFSET;
    wcscpy_s(hp.module, L"Pal.dll");
    strcpy_s(hp.function, func);
    hp.offset = stackoffset(2);
    succ |= NewHook(hp, func);
  }
  bool embed = InsertNewPal1Hook();
  bool b1 = InsertOldPalHook() || InsertNewPal2Hook();

  bool b2 = redcheris();
  return b1 || b2 || embed || succ;
}

bool Pal::attach_function()
{

  return InsertPalHook();
}
