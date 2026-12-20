/* MeguLit 2026-12-08: LunaHook's emulators/yuzu.cpp (GPL-3.0, pinned tree f72381db plus upstream f040e9ec7, the signature and
   boot-log layout of a newer Eden build) with one addition, the guest-string write-back (GuestText.h, GuestTextHook.h,
   YuzuGuestText.h). A hook that reads one whole string straight from guest memory, and a hook whose reader reads an IL2CPP
   System.String object (LunaHook's ReadUnityString, and the reader of the setters YuzuGuestText.h lists), are made EMBED_ABLE
   once the running title is known: the bridge's blanked answer is laid over that guest string, so hide mode hides text the game
   draws inside the emulated machine, on yuzu and on every fork this file attaches to (suyu, sudachi, sumi, citron, Eden). A hook
   with any other reader function of its own, a per-character hook and every hook of an unidentified title are created exactly
   as before. build-x64.cmd copies this file over emulators/yuzu.cpp. */
#include "yuzu.h"
#include "yuzu_1.h"
#include "JIT_Keeper.hpp"
#include "YuzuGuestText.h"
#include "GuestText.h"
#include "GuestIl2cpp.h"
#include <atomic>
#include <unordered_set>
#include <psapi.h>
bool check_embed_able(const ThreadParam &tp);
extern ThreadParam MeguLitEmbedTp; /* texthook.cc: the stream of the embed function being called */

namespace
{
    auto idxDescriptor = 2;
    auto idxEntrypoint = 3;

    uintptr_t getRegisterBlock()
    {
        // Dynarmic::Backend::X64::EmitX64::RegisterBlock
        auto RegisterBlockSig1 = "E8 ?? ?? ?? ?? 4? 8B ?? 4? 8B ?? 4? 8B ?? E8 ?? ?? ?? ?? 4? 89?? 4? 8B???? ???????? 4? 89?? ?? 4? 8B?? 4? 89";
        auto RegisterBlock = find_pattern(RegisterBlockSig1, processStartAddress, processStopAddress);
        if (RegisterBlock)
        {
            auto beginSubSig1 = "CC 40 5? 5? 5?";
            auto subs = find_pattern(beginSubSig1, RegisterBlock - 0x400, RegisterBlock);
            if (subs)
                return subs + 1;
        }

        auto PatchSig1 = "4????? 4????? 4????? FF?? ?? 4????? ?? 4????? 75 ?? 4????? ?? 4????? ?? 4?";
        auto Patch = find_pattern(PatchSig1, processStartAddress, processStopAddress);
        if (Patch)
        {
            BYTE sig3[] = {0x48, 0x83, 0xec, XX, 0x48};
            auto subs = reverseFindBytes(sig3, sizeof(sig3), Patch - 0x80, Patch, 0, true);
            if (subs)
            {
                idxDescriptor = 1;
                idxEntrypoint = 2;
                return subs;
            }
        }

        // citron-neo 2026-04-17
        BYTE sig3[] = {
            0xff, 0x50, 0x10,
            0x48, 0x8B, XX, XX, XX,
            0x48, 0x83, 0xfa, 0x0f,
            0x76, XX,
            0x48, 0x8b, XX, XX, XX,
            0x48, 0xff, 0xc2,
            0x48, 0x81, 0xfa, 0x00, 0x10, 0x00, 0x00,
            0x72, XX,
            0x48, 0x8b, 0x48, 0xf8,
            0x48, 0x2b, 0xc1,
            0x48, 0x83, 0xe8, 0x08,
            0x48, 0x83, 0xf8, 0x1f,
            0x77, XX,
            0x48, 0x83, 0xc2, 0x27,
            0xeb, XX,
            0xb9, 0x05, 0x00, 0x00, 0x00,
            0xcd, 0x29 // int 29, 约等于invoke_watson
        };
        RegisterBlock = MemDbg::findBytes(sig3, sizeof(sig3), processStartAddress, processStopAddress);
        if (RegisterBlock)
        {
            auto addr = MemDbg::findEnclosingAlignedFunction(RegisterBlock, 0x40);
            if (addr)
                return addr;
        }

        BYTE sig4[] = {
            // Eden-Windows-v0.0.4-rc3-amd64-msvc-standard
            0xff, 0x50, 0x10,
            0x48, 0x8B, XX, XX, XX,
            0x48, 0x83, 0xfa, 0x0f,
            0x76, XX,
            0x48, 0x8b, XX, XX, XX,
            0x48, 0xff, 0xc2,
            0x48, 0x8b, 0xc1,
            0x48, 0x81, 0xfa, 0x00, 0x10, 0x00, 0x00,
            0x72, XX,
            0x48, 0x8b, 0x49, 0xf8,
            0x48, 0x83, 0xc2, 0x27,
            0x48, 0x2b, 0xc1,
            0x48, 0x83, 0xe8, 0x08,
            0x48, 0x83, 0xf8, 0x1f,
            0x76, XX,
            0X45, 0x33, 0xc9,
            0x48, XX4, XX4,
            0x45, 0x33, 0xc0,
            0x33, 0xd2,
            0x33, 0xc9,
            0xff, 0x15 //_invoke_watson
        };

        BYTE sig5[] = {
            // Eden-Windows-v0.2.0-amd64-msvc-standard
            0xff, 0x50, 0x10,
            0x48, 0x8B, XX, XX, XX,
            0x48, 0x83, 0xf8, 0x10,
            0x72, XX,
            0x48, 0x8b, XX, XX, XX,
            0x48, 0x8d, 0x50, 0x01,
            0x48, 0x81, 0xfa, 0x00, 0x10, 0x00, 0x00,
            0x72, XX,
            0x4c, 0x8b, 0x41, 0xf8,
            0x48, 0x83, 0xc1, 0xf8,
            0x4c, 0x29, 0xc1,
            0x48, 0x83, 0xf9, 0x20,
            0x73, XX,
            0X48, 0x83, 0xc0, 0x28,
            0x48, 0x89, 0xc2,
            0x4c, 0x89, 0xc1,
            0xe8, XX4};

        BYTE sig6[] = {
            // Eden-Windows-ef22d01ad2-amd64-msvc-standard
            0xff, 0x50, 0x10,
            0x48, 0x8B, XX, XX, XX,
            0x48, 0x83, 0xf8, 0x10,
            0x72, XX,
            0x48, 0x8b, XX, XX, XX,
            0x48, 0x8d, 0x50, 0x01,
            0x48, 0x81, 0xfa, 0x00, 0x10, 0x00, 0x00,
            0x72, XX,
            0x4c, 0x8b, 0x41, 0xf8,
            0x48, 0x83, 0xc1, 0xf8,
            0x4c, 0x29, 0xc1,
            0x48, 0x83, 0xf9, 0x20,
            0x0f, 0x83, XX4,
            0X48, 0x83, 0xc0, 0x28,
            0x48, 0x89, 0xc2,
            0x4c, 0x89, 0xc1,
            0xe8, XX4};
        RegisterBlock = MemDbg::findBytes(sig4, sizeof(sig4), processStartAddress, processStopAddress);
        if (!RegisterBlock)
            RegisterBlock = MemDbg::findBytes(sig5, sizeof(sig5), processStartAddress, processStopAddress);
        if (!RegisterBlock)
            RegisterBlock = MemDbg::findBytes(sig6, sizeof(sig6), processStartAddress, processStopAddress);
        if (RegisterBlock)
        {
            auto addr = MemDbg::findEnclosingAlignedFunction(RegisterBlock, 0x40);
            if (addr)
                return addr;
            BYTE ff[] = {0x40, 0x53, 0x55, 0x56, 0x57}; // Eden-Windows-v0.0.4-amd64-msvc-standard
            addr = reverseFindBytes(ff, sizeof(ff), RegisterBlock - 0x40, RegisterBlock, 0, true);
            if (addr)
                return addr;
        }
        return 0;
    }

    std::unordered_map<DWORD, emfuncinfo> emfunctionhooks;

    struct GameInfo
    {
        std::string name{""};
        uint64_t id{0};
        std::string version{""};
        uint32_t eden_startup_addr_offset = 0;
        int eden_start = 0; /* MeguLit: 0 no block seen yet, 1 the game started under the hook, -1 the hook came in later */
    } game_info;
    uint64_t CurrentTitle(); /* MeguLit: the boot call's title, else the emulator log's (below) */
    bool checkiscurrentgame(const emfuncinfo &em)
    {
        if ((game_info.version.size()) && game_info.name.size() && (game_info.id != 0))
        {
            // 判断是有效的info
            auto checkversion = (em._version == 0) || (std::string(em._version) == (game_info.version));
            bool checkid;

            auto visitf = [&](auto &&_ids)
            {
                using T = std::decay_t<decltype(_ids)>;
                if constexpr (std::is_same_v<T, uint64_t>)
                {
                    checkid = _ids == game_info.id;
                }
                else if constexpr (std::is_same_v<T, std::vector<uint64_t>>)
                {
                    checkid = std::any_of(_ids.begin(), _ids.end(), [=](uint64_t _id)
                                          { return _id == game_info.id; });
                }
            };
            std::visit(visitf, em._id);

            return checkid && checkversion;
        }
        else
        {
            // 加载游戏后在hook，没有办法获取id。
            // 标题里没有id，只有version，没啥必要判断了，直接true得了。
            /* MeguLit: the emulator's log still names the title (CurrentTitle: a hook that missed the boot call, or a build whose boot
               call was not found). A row of another title must not go in: its address is some unrelated function in this game, and
               its stream was garbage that could be picked as the dialogue (薄桜鬼異聞 ベレジンスキーの魔女 on Eden clang-pgo) */
            uint64_t title = CurrentTitle();
            if (!title)
                return true;
            if (auto one = std::get_if<uint64_t>(&em._id))
                return *one == title;
            auto &several = std::get<std::vector<uint64_t>>(em._id);
            return std::find(several.begin(), several.end(), title) != several.end();
        }
    }
}
namespace
{
    std::string ull2hex(uint64_t u)
    {
        std::stringstream num;
        num << std::uppercase
            << std::hex
            << std::setw(16)
            << std::setfill('0')
            << u;
        return num.str();
    }
}
namespace
{
    void (*MeguLitGuestEngineReset)() = nullptr; /* MeguLit: set below, where the guest engine state lives */
    bool LOG_INFO()
    {
        // 其中，部分版本的target是放在string_view里的，部分版本的target是个裸char*指针。
        static const char target[] = "Booting game: {:016X} | {} | {}";
        auto addr = MemDbg::findBytes(target, sizeof(target), processStartAddress, processStopAddress);
        if (!addr)
            return false;
        auto laddr = MemDbg::find_leaorpush_addr(addr, processStartAddress, processStopAddress);
        if (!laddr)
            return false;
        /*
.text:0000000140B117B2 48 8D 05 67 EB 51 00                          lea     rax, aBootingGame016 ; "Booting game: {:016X} | {} | {}"
.text:0000000140B117B9 48 89 44 24 28                                mov     qword ptr [rsp+420h+var_3F8], rax
.text:0000000140B117BE 48 8D 05 DB EA 51 00                          lea     rax, aBootgame  ; "BootGame"
.text:0000000140B117C5 48 89 44 24 20                                mov     [rsp+420h+Reserved], rax
.text:0000000140B117CA 41 B9 5B 08 00 00                             mov     r9d, 85Bh
.text:0000000140B117D0 4D 8B C2                                      mov     r8, r10
.text:0000000140B117D3 B2 02                                         mov     dl, 2
.text:0000000140B117D5 B1 52                                         mov     cl, 52h ; 'R'
.text:0000000140B117D5                               ;   } // starts at 140B11600
.text:0000000140B117D7                               ;   try {
.text:0000000140B117D7 E8 44 55 73 FF                                call    sub_140246D20
        */
        BYTE sig[] = {
            0xb2, XX,
            0xb1, XX,
            0xe8, XX4};
        BYTE sig2[] = {
            0xb1, XX,
            0xb2, XX,
            0x41, 0xB9, XX4,
            0xe8, XX4};
        BYTE sig3[] = {
            0xb2, 0x02,
            0x48, 0x89, XX, XX, XX,
            0x4c, 0x89, XX, XX, XX,
            0x48, XX4, XX4,
            0xe8, XX4};
        auto addr1 = MemDbg::findBytes(sig, sizeof(sig), laddr, laddr + 0x100);
        auto addr2 = MemDbg::findBytes(sig2, sizeof(sig2), laddr, laddr + 0x100);
        auto addr3 = MemDbg::findBytes(sig3, sizeof(sig3), laddr, laddr + 0x100);
        addr = (addr1 && addr2) ? max(addr1, addr2) : (addr1 ? addr1 : addr2);
        addr = addr ? addr : addr3;
        if (!addr)
            return false;
        int ver = addr == addr2 ? 1 : (addr == addr1 ? 0 : 2);
        HookParam hp;
        if (ver == 0)
        {
            hp.address = addr + 9 + *(int *)(addr + 5);
            hp.user_value = *(char *)(addr + 1) | ((*(char *)(addr + 3)) << 8);
        }
        else if (ver == 1)
        {
            hp.address = addr + 2 + 2 + 6 + 5 + *(int *)(addr + 2 + 2 + 6 + 1);
            hp.user_value = *(char *)(addr + 3) | ((*(char *)(addr + 1)) << 8);
        }
        else if (ver == 2)
        {
            hp.address = addr + 2 + 5 + 5 + 9 + 5 + *(int *)(addr + 2 + 5 + 5 + 9 + 1);
        }
        hp.text_fun = [](hook_context *context, HookParam *hp, TextBuffer *buffer, uintptr_t *split)
        {
            if (hp->user_value && (((uint8_t)context->argof(2) | ((uint8_t)context->argof(1) << 8)) != hp->user_value))
                return;
            auto loadinfo = (char *)context->argof(5);
            if (strcmp("BootGame", loadinfo))
                return;
            loadinfo = (char *)context->argof(6);
            if (!((strcmp(target, loadinfo) == 0) ||
                  ((!IsBadReadPtr(*(char **)loadinfo, sizeof(target))) &&
                   (strcmp(target, *(char **)loadinfo) == 0))))
                return;
            auto param = (uint64_t *)context->argof(7);

            auto args = (uint64_t *)param[1];
            uint64_t title_id;
            std::string title_name, title_version;

            const auto uidrange = 0x0100000000000000ull;
            if (args[0] > uidrange && !IsBadReadPtr((LPVOID)args[2], args[3]) && !IsBadReadPtr((LPVOID)args[4], args[5]))
            {
                title_id = args[0];
                title_name = std::string((const char *)args[2], args[3]);
                title_version = std::string((const char *)args[4], args[5]);
            }
            else if (args[3] > uidrange && !IsBadReadPtr((LPVOID)args[4], args[5]) && !IsBadReadPtr((LPVOID)args[6], args[7]))
            {
                // Eden-Windows-ef22d01ad2-amd64-msvc-standard
                title_id = args[3];
                title_name = std::string((const char *)args[4], (size_t)args[5]);
                title_version = std::string((const char *)args[6], (size_t)args[7]);
            }

            title_name = title_name.substr(0, title_name.size() - sizeof("(64-bit)")); // const auto instruction_set_suffix = is_64bit ? tr("(64-bit)") : tr("(32-bit)");
            game_info = GameInfo{title_name, title_id, title_version};
            if (game_info.id)
            {
                Msg::EmuGameInfo(ull2hex(game_info.id).c_str(), game_info.name.c_str(), game_info.version.c_str());
            }
            jitaddrclear();
            if (MeguLitGuestEngineReset)
                MeguLitGuestEngineReset();
        };
        return NewHook(hp, "LOG_INFO");
    }
}
namespace
{
    /* MeguLit (YuzuGuestText.h): the running title. The boot log call (LOG_INFO below) gives it when the hook was in before the
       game booted; a hook that came in later reads it from the emulator's own log, once that log was written by this process. */
    /* The emulator writes its log file late (live 2026-12-08, Eden 0.2.1: the boot line reached eden_log.txt more than a minute
       after the boot), so an unknown title is asked again, at most every 2 seconds: the emulated CPU thread that asks never waits
       on a log read per line. */
    uint64_t CurrentTitle()
    {
        static uint64_t fromLog = 0;
        static volatile ULONGLONG askedAt = 0;
        if (game_info.id)
            return game_info.id;
        if (fromLog)
            return fromLog;
        ULONGLONG now = GetTickCount64();
        if (askedAt && now - askedAt < 2000)
            return 0;
        askedAt = now;
        FILETIME created{}, exited{}, kernel{}, user{};
        GetProcessTimes(GetCurrentProcess(), &created, &exited, &kernel, &user);
        wchar_t exe[MAX_PATH * 2] = {}, appData[MAX_PATH * 2] = {};
        GetModuleFileNameW(nullptr, exe, ARRAYSIZE(exe));
        GetEnvironmentVariableW(L"APPDATA", appData, ARRAYSIZE(appData));
        if ((fromLog = MeguLitYuzu::TitleFromEmulatorLog(exe, appData, created)))
            Msg::Log("MeguLit_YUZU title %016llX from the emulator log (hook came in after the boot)", fromLog);
        return fromLog;
    }

    void TalkBeforeAnswer(hook_context *context, HookParam *hp);
    void TalkPlaced(HookParam *hp);
#define MEGULIT_GUEST_PLACED TalkPlaced
#include "GuestTextHook.h"
#undef MEGULIT_GUEST_PLACED
    /* MeguLit: two of LunaHook's reader functions (file-local in yuzu_1.cpp) read the IL2CPP System.String at an argument:
       ReadUnityString, which most Unity rows use, and T0100B0100E26C000, the reader of the setters YuzuGuestText.h lists (the
       same object, 0xA further on when the row's padding is 2). The first is found as the reader most UTF-16 rows share, the
       second through a listed row; each is proven on a made-up string before a hook relies on it. A row with any other reader
       stays read-only. */
    decltype(HookParam::text_fun) unityReader = nullptr, listedReader = nullptr;
    bool ReadsObject(decltype(HookParam::text_fun) reader, hook_context *context, HookParam *hp, TextBuffer *buffer)
    {
        uintptr_t split = 0;
        __try
        {
            reader(context, hp, buffer, &split);
            return true;
        }
        __except (EXCEPTION_EXECUTE_HANDLER)
        {
            return false;
        }
    }
    bool ProvesObject(decltype(HookParam::text_fun) reader)
    {
        struct
        {
            uint64_t klass, monitor;
            int32_t length;
            wchar_t chars[4];
        } str = {1, 0, 3, {0x3042, 0x3044, 0x3046, 0}};
        uintptr_t args[32] = {};
        args[1] = (uintptr_t)&str;
        hook_context context;
        memset(&context, 0, sizeof(context));
        context.r15 = (uintptr_t)args; // r13 (the guest memory base) stays 0: the argument is a host address here
        HookParam hp;
        hp.offset = 1;
        hp.type = CODEC_UTF16 | USING_STRING;
        std::vector<BYTE> data(TEXT_BUFFER_SIZE);
        TextBuffer buffer{data.data(), 0};
        return ReadsObject(reader, &context, &hp, &buffer) && buffer.size == 3 * sizeof(wchar_t) && !memcmp(data.data(), str.chars, buffer.size);
    }
    void FindObjectReaders()
    {
        std::unordered_map<uintptr_t, int> uses;
        decltype(HookParam::text_fun) best = nullptr;
        int most = 0;
        for (auto &row : emfunctionhooks)
            if (row.second.hookfunc && (row.second.type & CODEC_UTF16) && !row.second.padding)
                if (int n = ++uses[(uintptr_t)row.second.hookfunc]; n > most)
                    most = n, best = row.second.hookfunc;
        if (best && ProvesObject(best))
            unityReader = best;
        for (auto &row : emfunctionhooks)
        {
            auto title = std::get_if<uint64_t>(&row.second._id);
            if (!title || !row.second.hookfunc || !(row.second.type & CODEC_UTF16) || !MeguLitYuzu::Writable(*title, row.first))
                continue;
            if (ProvesObject(row.second.hookfunc))
                listedReader = row.second.hookfunc;
            break;
        }
    }
    /* a table row whose reader reads a System.String object */
    bool ObjectRow(uint32_t em_address)
    {
        auto row = emfunctionhooks.find(em_address);
        if (row == emfunctionhooks.end() || !row->second.hookfunc || !(row->second.type & CODEC_UTF16))
            return false;
        return row->second.hookfunc == unityReader || row->second.hookfunc == listedReader;
    }
    const MeguLitYuzu::Utf8Argument *Utf8Correction(uint32_t em, const emfuncinfo &op)
    {
        auto title = std::get_if<uint64_t>(&op._id);
        if (!title || op.type != CODEC_UTF8 || op.padding || op.hookfunc)
            return nullptr;
        return MeguLitYuzu::Utf8Row(*title, op._version, em, op.offset);
    }
    // A single ADV call is the owner of the row. Do not cross game threads or
    // reuse a previous anchor when the same formatter runs for a novel page.
    struct TalkCall
    {
        uintptr_t address = 0;
        char role = 0;
        MeguLitYuzu::TalkHeader header{};
        MeguLitYuzu::TalkLayout layout;
        MeguLitGuest::Bytes initial;
        std::wstring line;
    };
    thread_local TalkCall talk;
    template <class T> bool TalkRecord(uintptr_t p, T &header)
    {
        if (MeguLitGuest::Extent(p, sizeof(header)) != sizeof(header))
            return false;
        __try
        {
            memcpy(&header, (const void *)p, sizeof(header));
            return true;
        }
        __except (EXCEPTION_EXECUTE_HANDLER)
        {
            return false;
        }
    }
    std::mutex choiceLock;
    MeguLitYuzu::ChoiceList activeChoices;
    void SetChoices(MeguLitYuzu::ChoiceList list)
    {
        std::lock_guard<std::mutex> g(choiceLock);
        activeChoices = list;
    }
    void ChoiceStart(hook_context *context, uint32_t em)
    {
        auto args = YUZU::emu_arg(context, em);
        MeguLitYuzu::ChoiceList list{args.value(0), args.value(1)};
        // The count follows the fixed array. Never trust a command's
        // declared count as an offset or use its text as the write target.
        if (!list.window || !list.prompts || !TalkRecord(args[1] + 0x748, list.count))
            list = {};
        SetChoices(list);
    }
    bool ChoiceRow(hook_context *context, uint32_t em, MeguLitYuzu::TalkHeader &header)
    {
        auto args = YUZU::emu_arg(context, em);
        std::lock_guard<std::mutex> g(choiceLock);
        int index = activeChoices.Index(args.value(19), args.value(20), args.value(21));
        if (index < 0 || args[19] + 0x40 != args[21] || args[20] == args[21])
            return false;
        MeguLitGuest::Span label;
        if (!MeguLitGuest::Terminated(args[21], MeguLitGuest::Utf8, label) || label.n > 0x7f ||
            !MeguLitGuest::GuestSame(args[20], (const uint8_t *)label.p, label.n + 1))
            return false;
        header.x = index;
        header.y = activeChoices.count;
        return true;
    }
    void TalkRead(hook_context *context, HookParam *hp, TextBuffer *buffer, uintptr_t *split)
    {
        talk = {};
        auto row = emfunctionhooks.find(hp->emu_addr);
        if (row == emfunctionhooks.end())
            return;
        auto arg = Utf8Correction(hp->emu_addr, row->second);
        if (!arg || arg->title != game_info.id || game_info.version != arg->version)
            return;
        talk.role = arg->role;
        if (talk.role == 'o' && !ChoiceRow(context, hp->emu_addr, talk.header))
            return;
        GuestRead(context, hp, buffer, split);
        if (!buffer->size || buffer->size > 0x180)
            return;
        auto args = YUZU::emu_arg(context, hp->emu_addr);
        if (talk.role == 'o')
        {
            talk.address = hp->address;
            return;
        }
        uintptr_t record = 0;
        if (arg->role == 't' && args.value(1) == 7 && args.value(2) == 12 && args.value(4) == 0x1000 && args.value(0) > 0x1c)
        {
            record = args[0] - 0x1c;
            // A line without a speaker doesn't call the name formatter at all.
            const uint8_t empty = 0;
            if (MeguLitGuest::Extent(record, 0x19d) == 0x19d && MeguLitGuest::GuestSame(record + 0x19c, &empty, 1))
                Msg::Log("MeguLit_YUZU window %s no-name", ull2hex(game_info.id).c_str());
        }
        if (arg->role == 'n' && args.value(4) && args.value(4) + 0x19c == args.value(2))
            record = args[4];
        if (record && TalkRecord(record, talk.header))
            talk.address = hp->address;
    }
    void TalkClear(HookParam *hp)
    {
        if (talk.role == 'o')
        {
            // A rejected or unowned label is redrawn by the game. Leave
            // the other buttons alone until their own draw or option-end.
            if (talk.header.y)
                Msg::Log("MeguLit_YUZU clear %llX %d %d", (unsigned long long)hp->address, talk.header.x, talk.header.y);
        }
        else if (talk.role)
            Msg::Log("MeguLit_YUZU clear %llX", (unsigned long long)hp->address);
    }
    void TalkFilter(TextBuffer *buffer, HookParam *hp)
    {
        std::wstring raw;
        if (talk.address && guestPlain)
            talk.initial.assign(buffer->data, buffer->data + buffer->size);
        if (talk.address)
            raw = MeguLitGuest::Wide(buffer->data, buffer->size, MeguLitGuest::Utf8);
        GuestFilter(buffer, hp);
        if (talk.address && buffer->size)
        {
            talk.line = MeguLitGuest::Wide(buffer->data, buffer->size, MeguLitGuest::Utf8);
            if (talk.role == 'o' ? raw == talk.line && talk.layout.Label(talk.header.x, talk.header.y, raw)
                                 : talk.layout.Measure(talk.header, talk.role, raw, talk.line))
            {
                if (guestPlain)
                    TalkClear(hp);
                return;
            }
        }
        if (!guestPlain)
            guestText.Forget(GetCurrentThreadId());
        talk.address = 0;
        TalkClear(hp);
    }
    // Registration and the first call of a recompiled block can overlap.
    // When the stream was still read-only at entry there is no pending hit.
    // Only a real, currently enabled embed callback may claim the exact bytes
    // it observed. Never run the table filter a second time.
    void TalkBeforeAnswer(hook_context *context, HookParam *hp)
    {
        if (talk.role == 'o')
        {
            MeguLitYuzu::TalkHeader row{};
            if (!talk.address || !ChoiceRow(context, hp->emu_addr, row) || row.x != talk.header.x || row.y != talk.header.y)
            {
                guestText.Forget(GetCurrentThreadId());
                talk.address = 0;
                return;
            }
        }
        if (!guestPlain || talk.address != hp->address || talk.initial.empty() ||
            !check_embed_able(ThreadParam{GetCurrentProcessId(), hp->address, 0, 0}))
            return;
        MeguLitGuest::Span span;
        MeguLitGuest::Bytes text;
        DWORD thread = GetCurrentThreadId();
        if (!GuestLocate(context, hp, span) || span.n != talk.initial.size() ||
            !MeguLitGuest::GuestSame(span.p, talk.initial.data(), span.n) ||
            !guestText.Read(thread, hp->emu_addr, GuestStream(hp, 0), span, text) || text != talk.initial ||
            !guestText.Sent(thread, hp->emu_addr, talk.line))
            guestText.Forget(thread);
    }
    // Called only after the guest still held the expected string and accepted
    // the blank. The text stays in the normal bridge callback, never in a log.
    void TalkPlaced(HookParam *hp)
    {
        if (!talk.address || talk.address != hp->address)
            return;
        auto &l = talk.layout;
        Msg::Log("MeguLit_YUZU placed %llX %X %d %d %d %d %d", (unsigned long long)hp->address,
                 l.token, l.x, l.y, l.lines[0], l.lines[1], l.lines[2]);
        talk.address = 0;
    }

    int SetterArg(uint32_t em_address);
    /* MeguLit: where a write-back hook's string is. An object row holds an IL2CPP System.String (length at +0x10, UTF-16 at
       +0x14); every other write-back hook reads a zero-terminated string at its argument, as LunaHook's default reader does. */
    uintptr_t GuestPointer(hook_context *context, HookParam *hp)
    {
        /* a text setter found in the IL2CPP runtime: its argument is a System.String object, whose characters start at +0x14 and
           end with the zero the runtime puts after them. A read-only stream (write-back off, the default) reads them from here; the
           object's start is its class pointer (ときめきメモリアル GS4 read 「䀀肙\u0011」 on every setter) */
        int setter = SetterArg(hp->emu_addr);
        if (setter >= 0)
            return YUZU::emu_arg(context)[setter] + MeguLitYuzu::CharsAt;
        // A late attach may have no version. Never guess a corrected argument
        // from a bare address, including on the plain (read-only) path.
        if (hp->type & CODEC_UTF8)
        {
            auto row = emfunctionhooks.find(hp->emu_addr);
            if (row != emfunctionhooks.end())
                if (auto arg = Utf8Correction(hp->emu_addr, row->second))
                    if (game_info.id != arg->title || game_info.version != arg->version || hp->offset != arg->arg)
                        return 0;
        }
        return YUZU::emu_arg(context, hp->emu_addr)[hp->offset] + hp->padding;
    }
    bool RowOfRunningTitle(const emfuncinfo &op);
    bool GuestLocate(hook_context *context, HookParam *hp, MeguLitGuest::Span &s)
    {
        int setter = SetterArg(hp->emu_addr); // a text setter found in the IL2CPP runtime (below): the string is its argument
        /* a table row: the title is asked per call, not when the hook is made: a hook made before the title was known (late attach,
           the log written late) starts writing once it is, and a row of another game never writes. A found setter belongs to the
           title the scan ran for. */
        if (setter < 0)
        {
            auto row = emfunctionhooks.find(hp->emu_addr);
            if (row == emfunctionhooks.end() || !RowOfRunningTitle(row->second))
                return false;
        }
        if (setter < 0 && !ObjectRow(hp->emu_addr))
            return MeguLitGuest::Terminated(GuestPointer(context, hp), GuestCodec(hp->type), s);
        auto str = YUZU::emu_arg(context)[setter < 0 ? hp->offset : setter];
        if (setter < 0 && hp->padding == 2 && emfunctionhooks.find(hp->emu_addr)->second.hookfunc == listedReader)
            str += 0xA;
        if (MeguLitGuest::Extent(str, MeguLitYuzu::CharsAt) < MeguLitYuzu::CharsAt)
            return false;
        int32_t len = *(int32_t *)(str + MeguLitYuzu::LengthAt);
        if (len <= 0 || (size_t)len > MeguLitYuzu::MaxChars)
            return false;
        s.p = str + MeguLitYuzu::CharsAt, s.n = (size_t)len * sizeof(wchar_t), s.codec = MeguLitGuest::Utf16;
        return true;
    }
    /* MeguLit: the speaker's name. LunaHook's note on the 1.0.0 setter YuzuGuestText.h lists is "name (x1) + dialogue (x2)": the
       same call draws the name. The name switch is applied in Session::Beside. It must be a System.String like the line (the
       same class pointer) and short. */
    bool GuestBeside(hook_context *context, HookParam *hp, const MeguLitGuest::Span &line, MeguLitGuest::Span &beside)
    {
        if (CurrentTitle() != 0x0100B0100E26C000ull || hp->emu_addr != 0x817e7da8)
            return false;
        auto name = YUZU::emu_arg(context)[1], text = line.p - MeguLitYuzu::CharsAt;
        if (MeguLitGuest::Extent(name, MeguLitYuzu::CharsAt) < MeguLitYuzu::CharsAt || *(uint64_t *)name != *(uint64_t *)text)
            return false;
        int32_t len = *(int32_t *)(name + MeguLitYuzu::LengthAt);
        if (len <= 0 || len > 64)
            return false;
        beside.p = name + MeguLitYuzu::CharsAt, beside.n = (size_t)len * sizeof(wchar_t), beside.codec = MeguLitGuest::Utf16;
        return true;
    }
    /* a table row of the running title (CurrentTitle above: the boot call, or the emulator's log for a hook that came in later) */
    bool RowOfRunningTitle(const emfuncinfo &op)
    {
        uint64_t title = CurrentTitle();
        if (!title)
            return false;
        if (auto one = std::get_if<uint64_t>(&op._id))
            return *one == title;
        auto &several = std::get<std::vector<uint64_t>>(op._id);
        return std::find(several.begin(), several.end(), title) != several.end();
    }
    /* MeguLit: Unity titles the table does not list (GuestIl2cpp.h): the managed text setters of UnityTextSetters.h (the list the
       PC Unity hook uses) are found in the IL2CPP runtime's own records and hooked like a table row, one stream per text component
       and caller. Each such hook is named "Unity:<class>.<method>", which tells the reader the stream is a Unity setter: it gets the
       same clean-up as a PC Unity game's (rich text, ruby, typewriter; core/hook-native.cjs unityStream). These generic setters run
       when the Switch layer asks for them (source.yuzuUnitySetters, the control file's #yuzuunity line) and the title has no row of
       its own in the table and no method its diff names: a listed title keeps exactly the hooks it had (docs/engine-emulator-embed.md).
       A title whose own diff names a method of its own (draw.yuzuGuestMethods: the control file's #yuzumethod lines, YuzuGuestText.h
       GuestMethodsOf) gets that method, found the same way: under the title's hook name, one stream per text box. */
    std::atomic<uintptr_t> guestBase{0};  // host address of guest address 0 (r13 inside JIT code)
    std::atomic<uintptr_t> guestProbe{0}; // the one-shot hook that reads it
    std::atomic<bool> guestScanning{false};
    std::atomic<ULONGLONG> guestControlAt{0};     // when the control file was last read for #yuzumethod lines (at most every 2 s)
    std::mutex guestSetterLock;
    std::unordered_map<uint32_t, int> guestSetters; // guest address of a text setter -> the argument that holds its string
    std::unordered_set<uint32_t> guestCenters;      // named methods whose x0 is the TextMeshPro component the line goes into (#yuzumethod .../center)
    std::atomic<int> guestAlignAt{-1};              // where TMP_Text.m_HorizontalAlignment lies in a component, found by name (-1: not yet)
    std::atomic<uint64_t> guestStringClass{0};
    std::unordered_set<uint32_t> guestGeneric;     // setters of UnityTextSetters.h (the generic scan), not a method the title's diff names
    bool guestMetadata = false;       // a pass has seen the IL2CPP metadata (scanner thread only)
    std::atomic<bool> guestWanting{false}; // a method the title's diff names (or the field its /center needs) is not found yet
    std::vector<uint64_t> guestNames; // where the setters' names are in the metadata (scanner thread only)
    std::mutex guestRepeatLock;
    std::unordered_map<uint64_t, uint64_t> guestRepeat; // stream -> hash of the text it set last, for streams that only read
    /* a rebuilt dialogue box keeps the stream of the box it replaces (GuestIl2cpp.h Boxes): per hooked method, and where the fields
       that tell a destroyed box and a box's size lie, found by name (-1: not yet) */
    std::mutex guestBoxLock;
    std::unordered_map<uint32_t, MeguLitGuestIl2cpp::Boxes> guestBoxes;
    std::atomic<int> guestLiveAt{-1}, guestWidthAt{-1}, guestHeightAt{-1}; // UnityEngine.Object.m_CachedPtr, TMP_Text.m_marginWidth / m_marginHeight
    MeguLitGuestIl2cpp::Box GuestBoxOf(hook_context *context, uint64_t component)
    {
        MeguLitGuestIl2cpp::Box box;
        int live = guestLiveAt, width = guestWidthAt, height = guestHeightAt;
        uintptr_t object = context->r13 + component;
        if (live < 0 || width < 0 || height < 0 || MeguLitGuest::Extent(object + live, 8) < 8 || MeguLitGuest::Extent(object + width, 4) < 4 ||
            MeguLitGuest::Extent(object + height, 4) < 4)
            return box; // nothing known: no size, so no box ever takes over a stream
        box.alive = *(uint64_t *)(object + live) != 0;
        box.width = *(float *)(object + width);
        box.height = *(float *)(object + height);
        return box;
    }
    uint64_t GuestBoxStream(hook_context *context, HookParam *hp, uint64_t component)
    {
        std::lock_guard<std::mutex> g(guestBoxLock);
        bool took;
        uint64_t stream = guestBoxes[hp->emu_addr].Stream(component, [&](uint64_t c) { return GuestBoxOf(context, c); }, &took);
        if (took)
            Msg::Log("MeguLit_YUZU a rebuilt text box %llX keeps the stream of the destroyed one (%llX)", (unsigned long long)component, (unsigned long long)stream);
        return stream;
    }
    void GuestBoxArmed(hook_context *context, HookParam *hp, uint64_t component, uint64_t stream)
    {
        auto box = GuestBoxOf(context, component);
        std::lock_guard<std::mutex> g(guestBoxLock);
        guestBoxes[hp->emu_addr].Armed(component, stream, box);
    }
    /* the generic setters this boot: set once, when the scanner starts (GuestEngineStart) */
    std::atomic<bool> guestGenericOn{false};
    bool GuestEngineWanted()
    {
        return guestGenericOn;
    }
    /* the table has a row for this title: its own hooks read it, the generic setters stay off (asked once per boot) */
    std::atomic<uint64_t> guestRowsTitle{0};
    std::atomic<bool> guestRows{false};
    bool TitleHasRows(uint64_t title)
    {
        if (guestRowsTitle == title)
            return guestRows;
        bool rows = false;
        for (auto &row : emfunctionhooks)
        {
            if (auto one = std::get_if<uint64_t>(&row.second._id))
                rows = *one == title;
            else
            {
                auto &several = std::get<std::vector<uint64_t>>(row.second._id);
                rows = std::find(several.begin(), several.end(), title) != several.end();
            }
            if (rows)
                break;
        }
        guestRows = rows;
        guestRowsTitle = title;
        return rows;
    }
    int SetterArg(uint32_t em_address)
    {
        std::lock_guard<std::mutex> g(guestSetterLock);
        auto it = guestSetters.find(em_address);
        return it == guestSetters.end() ? -1 : it->second;
    }
    /* the object at a setter's argument is a System.String (an overload may take a StringBuilder or a char array) */
    bool GuestIsString(hook_context *context, uintptr_t object)
    {
        uintptr_t base = context->r13;
        if (MeguLitGuest::Extent(object, 8) < 8)
            return false;
        uint64_t klass = *(uint64_t *)object;
        if (!klass)
            return false;
        if (klass == guestStringClass)
            return true;
        if (MeguLitGuest::Extent(base + klass, 0x20) < 0x20)
            return false;
        uint64_t name = *(uint64_t *)(base + klass + 0x10), space = *(uint64_t *)(base + klass + 0x18);
        if (MeguLitGuest::Extent(base + name, 7) < 7 || MeguLitGuest::Extent(base + space, 7) < 7 || memcmp((void *)(base + name), "String", 7) || memcmp((void *)(base + space), "System", 7))
            return false;
        guestStringClass = klass;
        return true;
    }
    /* a stream the bridge has not switched to write-back that sets the very text it set last time (a box refreshed every frame):
       nothing new for the reader. A written stream always goes on to GuestRead, which puts its blanks back each time */
    bool SetterRepeat(HookParam *hp, uintptr_t split, const char16_t *chars, size_t n)
    {
        if (check_embed_able(ThreadParam{GetCurrentProcessId(), hp->address, 0, split}))
            return false;
        uint64_t h = 0xCBF29CE484222325ull;
        for (size_t i = 0; i < n; i++)
            h = (h ^ chars[i]) * 0x100000001B3ull;
        std::lock_guard<std::mutex> g(guestRepeatLock);
        if (guestRepeat.size() > 1024)
            guestRepeat.clear();
        auto &last = guestRepeat[GuestStream(hp, split)];
        if (last == h)
            return true;
        last = h;
        return false;
    }
    void SetterRead(hook_context *context, HookParam *hp, TextBuffer *buffer, uintptr_t *split)
    {
        int arg = SetterArg(hp->emu_addr);
        if (arg < 0 || !GuestIsString(context, YUZU::emu_arg(context)[arg]))
            return;
        uint64_t component = YUZU::emu_arg(context).value(0);
        bool generic, center;
        {
            std::lock_guard<std::mutex> g(guestSetterLock);
            generic = guestGeneric.count(hp->emu_addr) > 0;
            center = guestCenters.count(hp->emu_addr) > 0;
        }
        if (generic)
        {
            auto str = YUZU::emu_arg(context)[arg];
            if (MeguLitGuest::Extent(str, MeguLitYuzu::CharsAt) < MeguLitYuzu::CharsAt)
                return;
            int32_t len = *(int32_t *)(str + MeguLitYuzu::LengthAt);
            if (len < 0 || (size_t)len > MeguLitYuzu::MaxChars || MeguLitGuest::Extent(str + MeguLitYuzu::CharsAt, (size_t)len * 2) < (size_t)len * 2)
                return;
            auto chars = (const char16_t *)(str + MeguLitYuzu::CharsAt);
            if (MeguLitGuestIl2cpp::Readout(chars, (size_t)len))
                return;
            // `this` and the caller (x30): each text component is a stream, and a component two places of the game set is two
            *split = (uintptr_t)MeguLitGuestIl2cpp::StreamOf(component, YUZU::emu_arg(context).value(30));
            if (SetterRepeat(hp, *split, chars, (size_t)len))
                return;
            GuestRead(context, hp, buffer, split);
            /* one call, one text: LunaHost appends the calls of a stream that come within its flush delay into one output, and a
               typewriter that sets the growing line each step (ときめきメモリアル Girl's Side 4th Heart: TextMesh.text = 「（わ」
               「（わた」…) became 「（わ（わた（わたし…」. A record separator (U+001E, never in a game's text, unlike the line's own
               line breaks) ends each call; HookBridge.cs SetterCalls splits the output there and keeps the last of a growing run */
            if (guestPlain && buffer->size && buffer->size + sizeof(char16_t) <= TEXT_BUFFER_SIZE)
            {
                *(char16_t *)(buffer->data + buffer->size) = u'\x1e';
                buffer->size += sizeof(char16_t);
            }
            return;
        }
        *split = GuestBoxStream(context, hp, component); // each text component is its own stream; a rebuilt dialogue box keeps its stream
        /* before the line itself, on the same pipe: the bridge reads it with the line's write-back (HookBridge.cs GuestInfo). Centred:
           HorizontalAlignmentOptions.Center (2) or Geometry (32); Left is 1 */
        int at = guestAlignAt;
        uintptr_t object = context->r13 + component;
        if (center && at > 0 && MeguLitGuest::Extent(object + at, 4) >= 4)
        {
            int32_t align = *(int32_t *)(object + at);
            Msg::Log("MeguLit_YUZU center %d", align == 2 || align == 32 ? 1 : 0);
        }
        GuestRead(context, hp, buffer, split);
        if (!guestPlain)
            GuestBoxArmed(context, hp, component, *split);
    }
    /* the guest memory this process has touched, as runs of whole pages (a page that was never read is not read now either:
       that would commit it) */
    void GuestRuns(uintptr_t base, std::vector<MeguLitGuestIl2cpp::Run> &runs)
    {
        const uintptr_t end = base + (1ull << 39);
        std::vector<PSAPI_WORKING_SET_EX_INFORMATION> pages(4096);
        for (uintptr_t at = base; at < end;)
        {
            MEMORY_BASIC_INFORMATION mi;
            if (!VirtualQuery((LPCVOID)at, &mi, sizeof(mi)))
                break;
            uintptr_t next = (uintptr_t)mi.BaseAddress + mi.RegionSize;
            if (mi.State == MEM_COMMIT && !(mi.Protect & (PAGE_GUARD | PAGE_NOACCESS)))
                for (uintptr_t page = at; page < next && page < end;)
                {
                    size_t n = min(pages.size(), (size_t)((min(next, end) - page) >> 12));
                    if (!n)
                        break;
                    for (size_t i = 0; i < n; i++)
                        pages[i].VirtualAddress = (PVOID)(page + (i << 12));
                    if (!K32QueryWorkingSetEx(GetCurrentProcess(), pages.data(), (DWORD)(n * sizeof(pages[0]))))
                        break;
                    for (size_t i = 0; i < n; i++)
                    {
                        if (!pages[i].VirtualAttributes.Valid)
                            continue;
                        uintptr_t host = page + (i << 12);
                        if (!runs.empty() && runs.back().host + runs.back().size == (const uint8_t *)host)
                            runs.back().size += 0x1000;
                        else
                            runs.push_back({(uint64_t)(host - base), (const uint8_t *)host, 0x1000});
                    }
                    page += n << 12;
                }
            at = next;
        }
    }
    /* hooks one managed method whose string is in register `arg`: 1 when it is new. `generic`: a setter of UnityTextSetters.h,
       named "Unity:<class>.<method>"; a method the title's diff names goes under the title's own name */
    int GuestHook(const MeguLitGuestIl2cpp::Setter &setter, int arg, bool center = false, bool generic = false)
    {
        uint32_t em_address = (uint32_t)(setter.method - game_info.eden_startup_addr_offset);
        if (emfunctionhooks.count(em_address))
            return 0;
        {
            std::lock_guard<std::mutex> g(guestSetterLock);
            if (!guestSetters.emplace(em_address, arg).second)
                return 0;
            if (center)
                guestCenters.insert(em_address);
            if (generic)
                guestGeneric.insert(em_address);
        }
        HookParam hp;
        hp.emu_addr = em_address;
        hp.jittype = JITTYPE::YUZU;
        hp.type = NO_CONTEXT | BREAK_POINT | CODEC_UTF16 | USING_STRING;
        hp.codepage = 932;
        hp.offset = arg;
        GuestArm(hp);
        hp.text_fun = SetterRead;
        std::string name = generic ? "Unity:" + setter.klass + "." + setter.name : ull2hex(CurrentTitle());
        NewHook(hp, name.c_str());
        Msg::Log("MeguLit guest il2cpp: %s.%s.%s at %X", setter.space.c_str(), setter.klass.c_str(), setter.name.c_str(), em_address);
        return 1;
    }
    /* the methods this title's diff names (draw.yuzuGuestMethods), from this process's control file */
    std::vector<MeguLitYuzu::GuestMethod> GuestMethodsWanted(uint64_t title)
    {
        std::wstring control;
        if (!title || !MeguLitYuzu::ReadControl(control))
            return {};
        return MeguLitYuzu::GuestMethodsOf(control, title);
    }
    /* the fields GuestBoxOf reads; they exist once the runtime has laid out TMP_Text, which it has when a method that sets one is
       found. Missing ones leave every component a stream of its own, as before */
    void GuestBoxFields(const MeguLitGuestIl2cpp::Memory &memory)
    {
        if (guestLiveAt < 0)
            guestLiveAt = MeguLitGuestIl2cpp::Field(memory, "UnityEngine", "Object", "m_CachedPtr");
        if (guestWidthAt < 0)
            guestWidthAt = MeguLitGuestIl2cpp::Field(memory, "TMPro", "TMP_Text", "m_marginWidth");
        if (guestHeightAt < 0)
            guestHeightAt = MeguLitGuestIl2cpp::Field(memory, "TMPro", "TMP_Text", "m_marginHeight");
        Msg::Log("MeguLit guest il2cpp: box fields m_CachedPtr +%X, m_marginWidth +%X, m_marginHeight +%X", (int)guestLiveAt, (int)guestWidthAt, (int)guestHeightAt);
    }
    /* one pass: -1 when the game is not IL2CPP, else the number of methods hooked by this pass. The metadata is looked for, and
       the generic setters' names in it, once, on the first pass that sees it (it stays where it is); later passes only look for
       records pointing at them. A method the diff names that is not found yet is looked for again by the next pass: its record
       appears once the game first uses the class, and that use runs new code, which wakes a pass (GuestEngineNote) */
    int GuestScan(uintptr_t base)
    {
        auto methods = GuestMethodsWanted(CurrentTitle());
        guestWanting = !methods.empty();
        MeguLitGuestIl2cpp::Memory memory;
        GuestRuns(base, memory.runs);
        if (!guestMetadata)
        {
            std::vector<uint64_t> marker;
            MeguLitGuestIl2cpp::Names(memory, "global-metadata.dat", marker);
            if (marker.empty())
                return -1;
            guestMetadata = true;
            if (GuestEngineWanted())
                guestNames = MeguLitGuestIl2cpp::SetterNames(memory);
        }
        uint64_t code = 0x80000000ull + game_info.eden_startup_addr_offset;
        int added = 0;
        bool lack = false;
        for (const auto &row : methods)
        {
            auto found = MeguLitGuestIl2cpp::Method(memory, code, code + 0x20000000ull, row.space.c_str(), row.klass.c_str(), row.name.c_str());
            lack = lack || found.empty();
            for (auto &method : found)
                added += GuestHook(method, row.arg, row.center);
            if (row.center && guestAlignAt < 0)
                guestAlignAt = MeguLitGuestIl2cpp::Field(memory, "TMPro", "TMP_Text", "m_HorizontalAlignment");
            lack = lack || (row.center && guestAlignAt < 0);
            if (!found.empty() && (guestLiveAt < 0 || guestWidthAt < 0 || guestHeightAt < 0))
                GuestBoxFields(memory);
        }
        if (GuestEngineWanted())
            for (auto &setter : MeguLitGuestIl2cpp::TextSetters(memory, code, code + 0x20000000ull, guestNames))
                added += GuestHook(setter, 1, false, true);
        /* only a pass that read to its end clears it: one that guest memory moved under (GuestScanGuarded) has not looked at every
           method (2026-12-18: a pass broke on a load screen after it had found one named method, and the game's dialogue method
           was never hooked that boot) */
        guestWanting = lack;
        return added;
    }
    int GuestScanGuarded(uintptr_t base)
    {
        __try
        {
            return GuestScan(base);
        }
        __except (EXCEPTION_EXECUTE_HANDLER)
        {
            return 0; // guest memory was unmapped under the pass: the next pass reads the new layout
        }
    }
    /* a scan pass runs when the game has new code: a JIT block on a 4 KB page of the game's module that no block was on before.
       A class's methods are set up before its code first runs, so a setter that comes in late (a scene, a menu loaded later) is
       found by the pass its first block wakes; only the generic scan (source.yuzuUnitySetters) has setters to find at any time. A
       method the title's diff names: while it is missing every new block wakes a pass, not only one on a new page (its own first
       block may land on a page an earlier block was on); once found, nothing wakes the scanner again this boot. Nothing new, no
       pass: the scanner waits without a timeout. */
    std::atomic<uint64_t> guestPages[0x20000000 >> 12 >> 6]; // one bit per page of the game's module (em 0x80000000 + 512 MB)
    HANDLE guestWake = CreateEventW(nullptr, FALSE, FALSE, nullptr);
    std::atomic<unsigned> guestGeneration{0};
    void GuestEngineNote(uint32_t em_address)
    {
        if (!guestScanning || em_address < 0x80000000u || em_address - 0x80000000u >= 0x20000000u)
            return;
        uint32_t page = (em_address - 0x80000000u) >> 12;
        uint64_t bit = 1ull << (page & 63);
        bool fresh = !(guestPages[page >> 6].fetch_or(bit) & bit);
        if (guestWanting || (fresh && GuestEngineWanted()))
            SetEvent(guestWake);
    }
    DWORD WINAPI GuestScanner(LPVOID generation)
    {
        const unsigned mine = (unsigned)(uintptr_t)generation;
        for (int i = 0; i < 300 && !guestBase && guestGeneration == mine; i++)
            Sleep(200);
        if (auto probe = guestProbe.exchange(0))
            RemoveHook(probe, 0);
        uintptr_t base = guestBase;
        /* a pass reads every resident guest page: new pages that come while a pass runs wake one more pass, not one each, and
           passes are 2 s apart at least (a boot brings new code pages for a while) */
        for (int round = 0; base && guestGeneration == mine; round++)
        {
            WaitForSingleObject(guestWake, INFINITE);
            if (guestGeneration != mine)
                break;
            DWORD t = GetTickCount();
            int added = GuestScanGuarded(base);
            if (added > 0 || round == 0 || (round % 10) == 0)
                Msg::Log("MeguLit guest il2cpp: pass %d %s, %d new method(s), %u ms", round, added < 0 ? "no metadata" : "", max(added, 0), (unsigned)(GetTickCount() - t));
            Sleep(2000);
        }
        return 0;
    }
    /* a JIT block of an identified title was registered: start the scanner, once per boot */
    void GuestEngineStart(uint32_t em_address, uintptr_t entrypoint)
    {
        if (guestScanning)
            return;
        uint64_t title = CurrentTitle();
        if (!title)
            return;
        /* the control file may come after the first JIT blocks (the bridge binds once the game runs): looked at every 2 s */
        ULONGLONG now = GetTickCount64(), at = guestControlAt;
        if (at && now - at < 2000)
            return;
        guestControlAt = now;
        std::wstring control;
        if (!MeguLitYuzu::ReadControl(control))
            return;
        bool named = !MeguLitYuzu::GuestMethodsOf(control, title).empty();
        bool generic = !named && MeguLitYuzu::UnitySettersWanted(control) && !TitleHasRows(title);
        if (!named && !generic)
            return;
        if (guestScanning.exchange(true))
            return;
        guestGenericOn = generic;
        if (!guestBase && !emfunctionhooks.count(em_address))
        {
            HookParam probe;
            probe.address = entrypoint;
            probe.type = NO_CONTEXT | BREAK_POINT | USING_STRING;
            probe.text_fun = [](hook_context *context, HookParam *, TextBuffer *, uintptr_t *)
            {
                guestBase = context->r13;
            };
            guestProbe = entrypoint;
            NewHook(probe, "MeguLitGuestBase");
        }
        SetEvent(guestWake); // the first pass: what is there at the start
        CloseHandle(CreateThread(nullptr, 0, GuestScanner, (LPVOID)(uintptr_t)guestGeneration.load(), 0, nullptr));
    }
    void GuestEngineReset()
    {
        SetChoices({});
        guestGeneration++; // the scanner of the last boot ends
        SetEvent(guestWake);
        guestScanning = false;
        for (auto &w : guestPages)
            w = 0;
        std::lock_guard<std::mutex> g(guestSetterLock);
        guestSetters.clear();
        guestCenters.clear();
        guestAlignAt = -1;
        guestStringClass = 0;
        guestBase = 0;
        guestMetadata = false;
        guestWanting = false;
        guestGenericOn = false;
        guestRowsTitle = 0;
        guestNames.clear();
        guestGeneric.clear();
        guestControlAt = 0;
        guestLiveAt = guestWidthAt = guestHeightAt = -1;
        {
            std::lock_guard<std::mutex> b(guestBoxLock);
            guestBoxes.clear();
        }
        std::lock_guard<std::mutex> r(guestRepeatLock);
        guestRepeat.clear();
    }
    void NS_CheckEmAddrHOOKable(uint32_t em_address, uintptr_t entrypoint)
    {
        if (MeguLitYuzu::WindowEvent(game_info.id, game_info.version.c_str(), em_address))
        {
            HookParam window;
            window.address = entrypoint;
            window.emu_addr = em_address;
            window.type = NO_CONTEXT | BREAK_POINT;
            window.jittype = JITTYPE::YUZU;
            window.text_fun = [](hook_context *context, HookParam *hp, TextBuffer *, uintptr_t *) {
                auto title = game_info.id;
                if (auto event = MeguLitYuzu::WindowEvent(title, game_info.version.c_str(), hp->emu_addr))
                {
                    if (std::strcmp(event, "option-start") == 0)
                        ChoiceStart(context, hp->emu_addr);
                    else if (std::strcmp(event, "option-end") == 0)
                        SetChoices({});
                    else if (std::strcmp(event, "option-visibility") == 0)
                    {
                        auto visible = YUZU::emu_arg(context, hp->emu_addr).value(1);
                        if (visible > 1)
                            return;
                        event = visible ? "option-show" : "option-hide";
                    }
                    Msg::Log("MeguLit_YUZU window %s %s", ull2hex(title).c_str(), event);
                }
            };
            NewHook(window, "MeguLitWindow");
            return;
        }
        auto found = emfunctionhooks.find(em_address);
        if (found == emfunctionhooks.end())
            return;
        auto op = found->second;
        if (!(checkiscurrentgame(op)))
            return;

        HookParam hpinternal;
        hpinternal.address = entrypoint;
        hpinternal.emu_addr = em_address; // 用于生成hcode
        hpinternal.type = NO_CONTEXT | BREAK_POINT | op.type;
        if (!(op.type & USING_CHAR))
            hpinternal.type |= USING_STRING;
        hpinternal.codepage = 932;
        hpinternal.text_fun = op.hookfunc;
        hpinternal.filter_fun = op.filterfun;
        hpinternal.offset = op.offset;
        auto arg = Utf8Correction(em_address, op);
        if (arg && arg->role == 'o' && (game_info.id != arg->title || game_info.version != arg->version))
            return;
        if (arg)
            hpinternal.offset = arg->arg;
        hpinternal.padding = op.padding;
        hpinternal.jittype = JITTYPE::YUZU;
        /* MeguLit: a row whose reading the write-back understands is made writable; whether it writes is asked per call
           (GuestLocate: only while the running title is one of the row's) */
        if (ObjectRow(em_address) || GuestDirect(op.type, op.hookfunc != nullptr))
            GuestArm(hpinternal);

        std::string ids;
        auto visitf = [&](auto &&_ids)
        {
            using T = std::decay_t<decltype(_ids)>;
            if constexpr (std::is_same_v<T, uint64_t>)
            {
                ids = ull2hex(_ids);
            }
            else if constexpr (std::is_same_v<T, std::vector<uint64_t>>)
            {
                if (std::any_of(_ids.begin(), _ids.end(), [=](uint64_t _id)
                                { return _id == game_info.id; }))
                {
                    ids = ull2hex(game_info.id);
                }
                else
                {
                    ids = ull2hex(_ids[0]);
                }
            }
        };
        std::visit(visitf, op._id);

        if (arg && game_info.id == arg->title && game_info.version == arg->version)
        {
            hpinternal.text_fun = TalkRead;
            hpinternal.filter_fun = TalkFilter;
            Msg::Log("MeguLit_YUZU role %s %llX %X %X %c", ids.c_str(), (unsigned long long)entrypoint, em_address, arg->arg, arg->role);
        }
        NewHook(hpinternal, ids.c_str());
    }
}
struct NSGameInfoC
{
    GameInfo info;
    bool load()
    {
        game_info = std::move(info);
        if (game_info.id)
        {
            Msg::EmuGameInfo(ull2hex(game_info.id).c_str(), game_info.name.c_str(), game_info.version.c_str());
        }
        return true;
    }
    void save()
    {
        info = std::move(game_info);
    }
};
// template <typename T1, typename T2>
// void vectorpairAsmap(const std::array<T1> &, std::unordered_map<T2> &)
// {
// }

namespace
{
    /* the block registration hook (LunaHook's, unchanged): the guest address and the host entry point of every JIT block */
    void OnRegisterBlock(hook_context *context, HookParam *hp, TextBuffer *buffer, uintptr_t *split)
    {
        auto descriptor = context->argof(idxDescriptor + 1); // r8
        auto entrypoint = context->argof(idxEntrypoint + 1); // r9
        if (!entrypoint)
            return;
        auto em_address = *(uint64_t *)descriptor;
        auto type = (yuzu *)hp->user_value;
        if (type->iscitron_neo)
        {
            // citron neo的蜜汁修改。example: ひめひび -Princess Days-
            // 旧版citron没有这个问题。但为了省事，就这样了吧。
            if (em_address < 0x80000000 && em_address > 0x700000)
                em_address -= 0x500000;
        }
        else if (type->isedenv0_0_4_rc2_above)
        {
            /* MeguLit: Eden moves the game's code by a random page count, and the only place that count shows is the first block
               of a boot, which starts on a page. A first block that does not start on a page means the game was running before
               the hook came in: the offset cannot be told any more, no table address would match, and guessing one would hook
               the wrong code. (Upstream meant the same test; its `em_address & 0xfff != 0` reads as `em_address & 1`.) */
            if (!game_info.eden_start)
            {
                game_info.eden_start = (em_address & 0xfff) ? -1 : 1;
                if (game_info.eden_start < 0)
                    Msg::Log("MeguLit_YUZU late: Eden was already running the game when the hook came in, its code offset is unknown. Connect MeguLit first, then start the game.");
            }
            if (game_info.eden_start < 0)
                return;
            if (game_info.eden_startup_addr_offset == 0)
            {
                if (em_address >= 0x80000000)
                {
                    game_info.eden_startup_addr_offset = em_address - 0x80000000;
                }
                else if (em_address >= 0x200000)
                {
                    game_info.eden_startup_addr_offset = em_address - 0x200000;
                }
            }
            em_address = em_address - game_info.eden_startup_addr_offset;
        }
        jitaddraddr(em_address, entrypoint, JITTYPE::YUZU);
        NS_CheckEmAddrHOOKable(em_address, entrypoint);
        delayinsertNewHook(em_address);
        GuestEngineStart(em_address, entrypoint); /* MeguLit */
        GuestEngineNote(em_address);
    }
    bool HookRegisterBlock(uintptr_t RegisterBlock, yuzu *self)
    {
        HookParam hp;
        hp.address = RegisterBlock;
        hp.user_value = (decltype(hp.user_value))self;
        hp.text_fun = OnRegisterBlock;
        return NewHook(hp, "RegisterBlock");
    }
    /* MeguLit: a build none of the signatures in getRegisterBlock knows (Eden's clang builds, a release that came out after
       this file). Dynarmic names every block it registers through one virtual function, LocationDescriptorToFriendlyName, and
       that function's format string is the same in every build. The function that calls it is the block registration: so the
       naming function is found by its string, hooked, and the first call tells where it was called from. The block being
       named at that moment is not seen by the registration hook any more; its address still sets Eden's start offset. */
    uintptr_t FunctionAround(uintptr_t address, DWORD *size = nullptr)
    {
        DWORD64 base = 0;
        auto entry = RtlLookupFunctionEntry(address, &base, nullptr);
        for (int hop = 0; entry && hop < 8; hop++)
        {
            auto unwind = (BYTE *)(base + entry->UnwindData);
            if (!((unwind[0] >> 3) & UNW_FLAG_CHAININFO))
                break;
            entry = (PRUNTIME_FUNCTION)(unwind + 4 + ((unwind[2] + 1) & ~1) * 2); // a split-off part of a function: its parent
        }
        if (!entry)
            return 0;
        if (size)
            *size = entry->EndAddress - entry->BeginAddress;
        return base + entry->BeginAddress;
    }
    uintptr_t NamingFunction(const char *format)
    {
        auto text = MemDbg::findBytes(format, strlen(format), processStartAddress, processStopAddress);
        auto use = text ? MemDbg::find_leaorpush_addr(text, processStartAddress, processStopAddress) : 0;
        return use ? FunctionAround(use) : 0;
    }
    std::atomic<bool> registerBlockFound{false};
    bool FindRegisterBlockAtRunTime(yuzu *self)
    {
        bool any = false;
        for (auto format : {"a64_{:016X}_fpcr", "a32_{}{:08X}"})
        {
            auto naming = NamingFunction(format);
            if (!naming)
                continue;
            HookParam hp;
            hp.address = naming;
            hp.user_value = (decltype(hp.user_value))self;
            hp.text_fun = [](hook_context *context, HookParam *hp, TextBuffer *, uintptr_t *)
            {
                if (registerBlockFound)
                    return;
                DWORD size = 0;
                auto caller = FunctionAround(context->retaddr, &size);
                if (!caller || size > 0x400) // the registration was inlined into the block emitter: this route has nothing to hook
                    return;
                if (registerBlockFound.exchange(true))
                    return;
                auto type = (yuzu *)hp->user_value;
                auto em_address = *(uint64_t *)context->argof(3); // (this, the returned string, the location descriptor)
                if (type->isedenv0_0_4_rc2_above && !game_info.eden_start)
                {
                    game_info.eden_start = (em_address & 0xfff) ? -1 : 1;
                    if (game_info.eden_start > 0)
                        game_info.eden_startup_addr_offset = em_address >= 0x80000000 ? em_address - 0x80000000 : em_address >= 0x200000 ? em_address - 0x200000 : 0;
                    else
                        Msg::Log("MeguLit_YUZU late: Eden was already running the game when the hook came in, its code offset is unknown. Connect MeguLit first, then start the game.");
                }
                HookRegisterBlock(caller, type);
                Msg::Log("MeguLit_YUZU block registration found at run time: +%llX (%u bytes)", (unsigned long long)(caller - processStartAddress), (unsigned)size);
            };
            any |= NewHook(hp, "MeguLitBlockName");
        }
        return any;
    }
}
bool yuzu::attach_function1()
{
    auto RegisterBlock = getRegisterBlock();
    yuzu_load_functions(emfunctionhooks);
    for (auto em : {MeguLitYuzu::ChoiceLabel, MeguLitYuzu::ChoiceFocus})
        emfunctionhooks.emplace(em, emfuncinfo{CODEC_UTF8, 21, 0, nullptr, nullptr, MeguLitYuzu::AdvTitle, MeguLitYuzu::AdvVersion});
    FindObjectReaders(); /* MeguLit */
    MeguLitGuestEngineReset = GuestEngineReset;
    JIT_Keeper<NSGameInfoC>::CreateStatic(NS_CheckEmAddrHOOKable);
    /* MeguLit: a build without a known signature is looked up at run time (above); there the boot log call may not be found
       either, and the title then comes from the emulator's log (CurrentTitle) */
    if (!LOG_INFO() && RegisterBlock)
        return false;
    return RegisterBlock ? HookRegisterBlock(RegisterBlock, this) : FindRegisterBlockAtRunTime(this);
}
/* main.cc, before the hooks are removed when the host goes away: the watch thread gives every blanked line its text back */
void MeguLitYuzuBeforeDetach()
{
    GuestBeforeDetach();
}
bool yuzu::attach_function()
{
    if (!attach_function1())
        Msg::EmuWarning(TR[EMUVERSIONUNSUPPORT]);
    return true;
}
