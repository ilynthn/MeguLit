
WCHAR *processName,        // cached
    processPath[MAX_PATH]; // cached
WCHAR processName_lower[MAX_PATH];
uintptr_t processStartAddress, processStopAddress;

std::vector<ENGINE *> check_engines();

bool ENGINE::check_function()
{
    switch (check_by)
    {
    case CHECK_BY::ALL_TRUE:
    {
        is_engine_certain = false;
        return true;
    }
    case CHECK_BY::FILE:
    {
        return (Util::CheckFile(std::get<check_by_single>(check_by_target)));
    }
    case CHECK_BY::FILE_ALL:
    {
        auto _list = std::get<check_by_list>(check_by_target);
        return std::all_of(_list.begin(), _list.end(), [](LPCWSTR s)
                           { return Util::CheckFile(s); });
    }
    case CHECK_BY::FILE_ANY:
    {
        auto _list = std::get<check_by_list>(check_by_target);
        return std::any_of(_list.begin(), _list.end(), [](LPCWSTR s)
                           { return Util::CheckFile(s); });
    }
    case CHECK_BY::RESOURCE_STR:
    {
        return Util::SearchResourceString(std::get<check_by_single>(check_by_target));
    }
    case CHECK_BY::StringFileInfo:
    {
        return Util::SearchStringFileInfo(std::get<check_by_single>(check_by_target));
    }
    case CHECK_BY::CUSTOM:
    {
        return std::get<check_by_custom_function>(check_by_target)();
    }
    default:
        return false;
    }
}
bool safematch(ENGINE *m, const char *enginename)
{
    bool matched = false;
    __try
    {
        matched = m->check_function();
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
        Msg::Log(TR[Match_Error], enginename);
        // Msg::Log("match ERROR");
    }
    return matched;
}
bool safeattach(ENGINE *m, const char *enginename)
{
    bool attached = false;
    __try
    {
        attached = m->attach_function();
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
        Msg::Log(TR[Attach_Error], enginename);
        // Msg::Log("attach ERROR");
    }
    return attached;
}
#include "DrawSites.h" /* engine-draw 2026-11-21: GDI draw sites of the native engines (opt-in, docs/engine-draw-native.md) */
#include "MajiroDraw.h" /* complete-string path: observe only after draw.roles opt-in */
#include "MinoriInput.h"
#include "AdvhdBody.h" /* draw.engineBody: the message layer of an AdvHD game nobody calibrated */
#include "FvpBody.h" /* draw.engineBody: the dialogue slot of an FVP game nobody calibrated */
#include "Avg32Body.h" /* draw.engineBody: the message window of an AVG32 game nobody calibrated */
#include "AdvhdDraw.h" /* version-pinned diagnostic only, independent advhdInput opt-in */
#include "CmvsDraw.h" /* both pinned full-input draw entries, diagnostics only */
#ifdef _WIN64
#include "CmvsLog64.h"
#endif
#include "FvpDraw.h" /* pinned raw append input, diagnostics only */
#include "NScripterText.h" /* NScripter text routine: the dialogue stream and its source no-draw, opt-in (draw.nscripterText) */
#include "PonscripterBody.h" /* draw.engineBody: the message of a PONScripter game (NScripter family) nobody calibrated */
#include "RgssLines.h" /* RPG Maker XP / VX / VX Ace: the message window followed by a script in the game's own Ruby, opt-in (draw.rgssLines) */
#include "WolfBody.h" /* draw.engineBody: the message window of a Wolf RPG Editor game nobody calibrated */
#include "DxLibBody.h" /* draw.engineBody: the typed text of a game on DxLib alone nobody calibrated */
#include "LiveMakerBody.h" /* draw.engineBody: the message box of a LiveMaker game nobody calibrated */
#include "DDSystemBody.h" /* draw.engineBody: the message window of a DDSystem game nobody calibrated */
#include "RugpBody.h" /* draw.engineBody: the message box of a rUGP game nobody calibrated */
#include "HorkEyeBody.h" /* draw.engineBody: the message of a HorkEye game nobody calibrated */
#include "MedBody.h" /* draw.engineBody: the message of a MED game nobody calibrated */
#define DIRECT_MOUSE_HOOK /* DirectMouse.h: the selftests take the decision only */
#include "MinHook.h"
#include "DirectMouse.h" /* a press handed to the game shows in the button state it asks Windows for, in every game */
#include "KeptGlyphs.h" /* draw.engineBody: a game of any engine that rasterises a character once and pastes its picture from then on */
#include "QlieBody.h" /* draw.engineBody: the dialogue of a QLIE game nobody calibrated */
#include "LucaBody.h" /* draw.engineBody: the message of a Luca System game nobody calibrated */
#include "HunexBody.h" /* draw.engineBody: the page of a HuneX game nobody calibrated */
#include "SilkyBody.h" /* draw.engineBody: the message of a Silky's game with Unicode scripts nobody calibrated */
#include "GdiGlyphBody.h" /* draw.engineBody: the typed text of a game nobody knows the engine of that rasterises it character by character */
#include "LightVnBody.h" /* draw.engineBody: the dialogue box of a Light.vn game nobody calibrated */
#include "NitroDraw.h" /* Nitroplus system.dll glyph routine: run records and the dialogue left undrawn, opt-in (draw.roles / draw.sourceHide) */
#include "N2Text.h" /* Nitroplus N2System text blocks: paragraph records and the block left out of the frame, opt-in (draw.n2systemText) */
#include "AliceDraw.h" /* AliceSoft System4 library calls: the message window's characters placed and kept unseen, opt-in (draw.aliceText) */
#include "ModuleReturn.h" /* a DLL of the game that is unloaded and loaded again gets its hooks back */
#include "LateModules.h" /* a game held at its first window loads its engine's DLLs after it: detection looks again */
extern volatile LONG MeguLitVmHooked;                /* texthook.cc: AliceSoft's script machine is hooked */
LONG MeguLitHookSlot();                              /* main.cc */
void MeguLitDropHooks(LONG after, LONG last);        /* main.cc */
static std::string EngineTook;                       /* the engine whose hooks are in */
static LONG GenericAfter = 0, GenericLast = 0;       /* the hooks put in because no engine took the game */
bool checkengine()
{
    DirectMouse::ArmKeys();
    DrawSites::Arm();
    MajiroDraw::Arm();
    AdvhdDraw::Arm();
    AdvhdBody::Arm();
    FvpBody::Arm();
    Avg32Body::Arm();
    CmvsDraw::Arm();
    FvpDraw::Arm();
    MinoriInput::Arm();
    NScripterText::Arm();
    PonscripterBody::Arm();
    NitroDraw::Arm();
    RgssLines::Arm();
    N2Text::Arm();
    AliceDraw::Arm();
    WolfBody::Arm();
    LiveMakerBody::Arm();
    DDSystemBody::Arm();
    LightVnBody::Arm();
    LucaBody::Arm();
    HunexBody::Arm();
    SilkyBody::Arm();
    RugpBody::Arm();
    HorkEyeBody::Arm();
    MedBody::Arm();
    QlieBody::Arm();
    KeptGlyphs::Arm();

    auto engines = check_engines();
    std::vector<const char *> infomations = {
        "match failed",
        "attach failed",
        "attach success"};
    int current = 0;
    for (auto m : engines)
    {
        current += 1;
        auto enginename = m->getenginename();
        bool matched = safematch(m, enginename.c_str());

        // Msg::Log("Progress %d/%d, checked engine %s, %s",current,engines.size(),m->getenginename(),infomations[matched+attached]);
        // Msg::Log("Progress %d/%d, %s",current,engines.size(),infomations[matched+attached]);
        if (!matched)
            continue;
        Msg::Log(TR[MatchedEngine], enginename.c_str());
        bool attached = safeattach(m, enginename.c_str());
        if (attached)
        {
#ifdef _WIN64
            if (enginename == "CMVS" && !wcscmp(processName_lower, L"cmvs64.exe"))
                CmvsLog64::Arm();
#endif
            EngineTook = enginename;
            Msg::EngineType(enginename.c_str());
            if (enginename == "DxLib")
                DxLibBody::Arm();
            jittypedefault = m->jittype;
            if (jittypedefault != JITTYPE::PC)
            {
                spDefault.isjithook = true;
                spDefault.minAddress = 0;
                spDefault.maxAddress = -1;
                if (jittypedefault != JITTYPE::UNITY)
                    Msg::EmuConnected(enginename.c_str());
            }
        }
        if (m->is_engine_certain)
        {
            Msg::Log(TR[ConfirmStop], enginename.c_str());
            return attached;
        }

        if (attached)
        {
            Msg::Log(TR[Attach_Stop], enginename.c_str());
            return true;
        }
    }
    /* DxLib alone: an engine that only opens its window with the library (MED) writes its dialogue some other way and stays that engine */
    DxLibBody::Arm();
    GdiGlyphBody::Arm(); /* no engine took the game */

    return false;
}
/* MeguLit #468 / 1.4.21: the DLL stays in the game when its host goes and every hook is removed then (main.cc Pipe). The next
   host found it "already injected" and the engine hooks never came back (HIJACK ran once per process): no text until the game
   was restarted. main.cc sets MeguLitRehijack after that removal; the next connection runs engine detection once more. Any engine. */
bool MeguLitRehijack = false;
static SRWLOCK DetectLock = SRWLOCK_INIT;
static bool DetectSafely()
{
    __try
    {
        return checkengine();
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
        Msg::Log(TR[HIJACK_ERROR]);
    }
    return false;
}
/* AliceSoft's drawing and its script machine are two DLLs, loaded one after the other: the engine is whole with both */
static bool EngineWhole() { return !EngineTook.empty() && (EngineTook != "Alice" || MeguLitVmHooked); }
/* LateModules.h: DLLs of the game's own came after detection had looked */
static bool DetectLate()
{
    AcquireSRWLockExclusive(&DetectLock);
    bool done = MeguLitRehijack; /* the host is gone: its successor runs detection itself */
    if (!done)
    {
        Msg::Log("ToMe_ENGINE more of the game's own DLLs are loaded: detection looks again");
        if (DetectSafely() && GenericLast > GenericAfter)
        {
            MeguLitDropHooks(GenericAfter, GenericLast);
            GenericAfter = GenericLast = 0;
        }
        done = EngineWhole();
    }
    ReleaseSRWLockExclusive(&DetectLock);
    return done;
}
static void DetectFirst();
void HIJACK()
{
    AcquireSRWLockExclusive(&DetectLock);
    DetectFirst();
    ReleaseSRWLockExclusive(&DetectLock);
}
static void ModuleBack(const ModuleReturn::Said &s)
{
    Msg::Log("ToMe_MODULE %S was loaded again at %p: %u hooks stand in it again, %u could not", s.name, (void *)s.base, s.back, s.failed);
}
static void DetectFirst()
{
    static bool once = false;
    if (once && !MeguLitRehijack)
        return;
    MeguLitRehijack = false;
    once = true;
    ModuleReturn::Start(ModuleBack);
    GetModuleFileNameW(nullptr, processPath, MAX_PATH);
    processName = wcsrchr(processPath, L'\\') + 1;

    wcscpy_s(processName_lower, processName);
    _wcslwr_s(processName_lower); // lower case

    std::tie(processStartAddress, processStopAddress) = Util::QueryModuleLimits(GetModuleHandleW(nullptr), 0, 1 + PAGE_NOACCESS);
    spDefault.minAddress = processStartAddress;
    spDefault.maxAddress = processStopAddress;
    Msg::Log(TR[ProcessRange], processStartAddress, processStopAddress);

    if (processStartAddress + 0x40000 > processStopAddress)
        Msg::Log(TR[WarningDummy]);

    EngineTook.clear();
    LateModules::Before();
    if (!DetectSafely())
    {
        GenericAfter = MeguLitHookSlot();
        PcHooks::hookGdiGdiplusD3dxFunctions();
        PcHooks::hookOtherPcFunctions();
        GenericLast = MeguLitHookSlot();
    }
    if (!EngineWhole())
        LateModules::Start(DetectLate);
}
