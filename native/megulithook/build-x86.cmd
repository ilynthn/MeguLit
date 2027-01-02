@echo off
rem MEGULIT_HOOK_TREE: the LunaHook tree and its build folders (default E:\Apps\work\megulithook; a private copy keeps one session's files out of another's build)
if "%MEGULIT_HOOK_TREE%"=="" set "MEGULIT_HOOK_TREE=E:\Apps\work\megulithook"
rem MeguLitHook32.dll from %MEGULIT_HOOK_TREE%\src (LunaHook + MeguLit changes; BGI.cpp, Siglus.cpp, Yuris.cpp and Pal.cpp
rem here are the changed engine files). Toolchain: the VS 2022 build tools in E:\Apps\build-tools, ATL headers and the
rem x86 atls.lib from get-atl-x64.py / get-atl-x86.py (Microsoft's VS package feed, SHA-256 checked), MinHook from
rem vendor\source\lunahoook-adapted\third_party. The DLL lands in src\NativeImpl\LunaHook\builds\Release_win10.
if not defined MEGULIT_VS set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
for %%I in ("%MEGULIT_VS%") do set "PATH=%%~dpI..\IDE\CommonExtensions\Microsoft\CMake\CMake\bin;%%~dpI..\IDE\CommonExtensions\Microsoft\CMake\Ninja;%PATH%"
call "%MEGULIT_VS%" -arch=x86 -no_logo >nul 2>nul || exit /b 1
set "INCLUDE=%MEGULIT_HOOK_TREE%\atl\VC\Tools\MSVC\14.44.35207\atlmfc\include;%INCLUDE%"
set "LIB=%MEGULIT_HOOK_TREE%\atl\VC\Tools\MSVC\14.44.35207\atlmfc\lib\x86;%LIB%"
rem GDI hide (MeguLitGdiHide.h): the hook core files changed for it are copied over the upstream tree first
for %%F in (MeguLitGdiHide.h LateModules.h ModuleReturn.h MeguLitMarks.h MeguLitEmbedWait.h texthook.cc hijackfuns.cc embed_util.cc main.cc veh_hook.cpp hookfinder.cc enginecontrol.cpp) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
rem where a function starts (FunctionStart.h), asked by every engine file through MemDbg::findEnclosingAlignedFunction
copy /y "%~dp0FunctionStart.h" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\FunctionStart.h" >nul || exit /b 1
copy /y "%~dp0memsearch.cc" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\util\memdbg\memsearch.cc" >nul || exit /b 1
rem hide.rawBlank (MeguLitBlankMerge.h): texthook.cc and embed_util.cc include it, so it sits next to them
copy /y "%~dp0MeguLitBlankMerge.h" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\MeguLitBlankMerge.h" >nul || exit /b 1
rem per-engine GDI hide switches (MeguLitGdiHideFlags.h), next to MeguLitGdiHide.h (engine32\Ciel.cpp finds it there too: include_directories(.))
copy /y "%~dp0MeguLitGdiHideFlags.h" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\MeguLitGdiHideFlags.h" >nul || exit /b 1
rem source no-draw (MeguLitDrawSkip.h): texthook.cc runs it; the KiriKiri engine file registers its layer DrawText
copy /y "%~dp0MeguLitDrawSkip.h" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\MeguLitDrawSkip.h" >nul || exit /b 1
copy /y "%~dp0MeguLitDrawSkip.h" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engine32\MeguLitDrawSkip.h" >nul || exit /b 1
copy /y "%~dp0KiriKiri.cpp" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engine32\KiriKiri.cpp" >nul || exit /b 1
for %%F in (DrawSites.h DrawSitesSig.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
for %%F in (MajiroDraw.h MajiroDrawSig.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
for %%F in (X86Flow.h NScripterText.h NScripterTextSig.h NScripterLog.h NScripterGive.h NScripterBody.h NScripterWindow.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
for %%F in (AdvhdDraw.h AdvhdDrawSig.h AdvhdBody.h AdvhdBodySig.h FvpBody.h FvpBodySig.h Avg32Body.h Avg32BodySig.h CodePattern.h EngineBodyRows.h EngineBodyControl.h ControlWait.h EngineBodyThread.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
for %%F in (CmvsDraw.h CmvsDrawSig.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
for %%F in (FvpDraw.h FvpDrawSig.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
for %%F in (NitroDraw.h NitroDrawSig.h RgssLines.h RgssPage.rb.h N2Text.h N2TextSig.h N2Image.h AliceDraw.h AliceDrawSig.h AliceDrawView.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
rem draw.engineBody observers of Wolf RPG Editor, DxLib and LiveMaker (32-bit games; the x64 build has empty ones)
for %%F in (RugpBody.h RugpBodySig.h PonscripterBody.h PonscripterBodySig.h WolfBody.h WolfBodySig.h DxLibBody.h DxTextLane.h DxText.h BodyAway.h DxTextSig.h LiveMakerBody.h LiveMakerBodySig.h DDSystemBody.h DDSystemBodySig.h LightVnBody.h LightVnText.h LucaBody.h LucaBodySig.h LucaText.h HunexBody.h HunexBodySig.h HunexText.h SilkyBody.h SilkyBodySig.h SilkyText.h GdiGlyphBody.h GlyphPen.h QlieBody.h QlieText.h KeptGlyphs.h EngineLearned.h MedBody.h MedText.h HorkEyeBody.h HorkEyeText.h PaintedText.h BodyPage.h BodyStream.h CodePattern.h EngineBodyRows.h EngineBodyControl.h ControlWait.h EngineBodyThread.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
for %%F in (MinoriInput.h MinoriInputSig.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
rem the shared safe unhook flow (native\shared\MeguLitSafeUnhook.h); main.cc and veh_hook.cpp carry its detach and breakpoint parts
copy /y "%~dp0..\shared\MeguLitSafeUnhook.h" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\MeguLitSafeUnhook.h" >nul || exit /b 1
rem the crash witness (native\shared\MeguLitCrashWitness.h), armed by main.cc
copy /y "%~dp0..\shared\MeguLitCrashWitness.h" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\MeguLitCrashWitness.h" >nul || exit /b 1
rem the changed engine files go to engine32 (copied by hand before; the YU-RIS in-place marks need Yuris.cpp built)
for %%F in (Artemis.cpp ArtemisTags.h ArtemisLayers.h ArtemisBody.h ArtemisLines.h UnityLineCells.h LineReport.h BGI.cpp Ciel.cpp Reallive.cpp RealliveDraw.h RealliveDrawSig.h RealliveRows.h RealliveBody.h RealliveBodySig.h RealliveMaxBody.h RealliveMaxBodySig.h BodyPage.h BodyStream.h PaintedText.h CodePattern.h EngineBodyRows.h Siglus.cpp SiglusDraw.h SiglusDrawSig.h Yuris.cpp YurisDraw.h YurisDrawSig.h YurisMessage.h YurisMessageSig.h YurisMessageHide.h YurisNamePlate.h YurisBacklog.h YurisLogRows.h YurisChoices.h YurisBody.h YurisRedraw.h Pal.cpp ToMeIslandDraw.h ToMeIslandFlow.h ToMeTextPos.h MeguLitSg.cpp EuphoriaHD474Draw.h EuphoriaDrawFlow.h CatSystem.cpp CS2Plane.h CS2PlaneSig.h CS2Draw.h CS2DrawSig.h BgiDraw.h BgiDrawSig.h BgiBody.h BgiBodySig.h EngineLearned.h EngineBodyControl.h ControlWait.h EngineBodyStanding.h MajiroBody.h MajiroLayers.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engine32\%%F" >nul || exit /b 1
rem Leaf (LeafBody.h): the line is hidden where it is drawn, not in the string the game saves
for %%F in (Leaf.cpp LeafBody.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engine32\%%F" >nul || exit /b 1
rem old Majiro message blanking (MajiroMessage.h) next to the upstream-derived Majiro engine file
for %%F in (Majiro.cpp MajiroMessage.h MajiroMessageSig.h MajiroRows.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engine32\%%F" >nul || exit /b 1
rem CMVS script-command roles (CmvsMessage.h) next to the upstream-derived CMVS engine file
for %%F in (CMVS.cpp CmvsMessage.h CmvsMessageSig.h CmvsLog.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engine32\%%F" >nul || exit /b 1
for %%F in (CmvsBody.h CmvsBodySig.h BodyPage.h BodyStream.h PaintedText.h CodePattern.h EngineBodyRows.h EngineBodyControl.h ControlWait.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engine32\%%F" >nul || exit /b 1
copy /y "%~dp0PalTextBounds.h" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engine32\PalTextBounds.h" >nul || exit /b 1
for %%F in (PalBody.h EngineBodyControl.h ControlWait.h EngineBodyThread.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engine32\%%F" >nul || exit /b 1
for %%F in (PalMessage.h PalMessageSig.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engine32\%%F" >nul || exit /b 1
rem one hook runtime (2026-11-19): the exact-program adapters (ISLAND, STEINS;GATE) are engines our enginecollection32.cpp lists first, euphoria HD sits in Yuris.cpp;
rem the STEINS;GATE adapter is compiled from native\mages under its own namespaces (MeguLitSg.cpp), upstream engines\mages untouched
for %%F in (enginecollection32.cpp MeguLitEngines.h MeguLitMatch.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
for %%F in (MusicaBasic.h MusicaBasicSig.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
for %%F in (IgaText.h IgaTextPin.h IgaTextSig.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
rem draw.engineBody for Malie and NeXAS: the engines of enginecollection32.cpp with the message window hooked beside the upstream streams (EngineBodyControl.h is copied below)
for %%F in (MeguLitBody.h EngineBodyRows.h MalieBody.h MalieBodySig.h NexasBody.h NexasBodySig.h DirectMouse.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
for %%F in (DanganronpaPc.h DanganronpaPcSig.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
copy /y "%~dp0DanganronpaDraw.h" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\DanganronpaDraw.h" >nul || exit /b 1
rem engine-draw MAGES (MagesDraw.h, MagesDrawSig.h) next to MeguLitEngines.h, whose STEINS;GATE adapter arms it
for %%F in (MagesDraw.h MagesDrawSig.h EngineBodyControl.h ControlWait.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
copy /y "%~dp0..\mages\readString.cpp" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engine32\MeguLitSg_readString.inc" >nul || exit /b 1
copy /y "%~dp0..\mages\mages.cpp" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engine32\MeguLitSg_mages.inc" >nul || exit /b 1
copy /y "%~dp0..\mages\sgBlank.h" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engines\mages\sgBlank.h" >nul || exit /b 1
rem Configured every time: the cache keeps the MinHook path of the checkout that configured it last (a removed worktree broke the build).
rem MinHook's instruction decoder for the MAGES register scan (native\mages\mages.cpp, 2026-11-20)
for %%F in (hde32.h pstdint.h) do copy /y "%~dp0..\shared\minhook\src\hde\%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engine32\%%F" >nul || exit /b 1
rem the upstream MAGES engine (5pb games: CHAOS;CHILD, STEINS;GATE 0, ...) with the same instruction-aligned register scan
copy /y "%~dp0MagesEngine.cpp" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engines\mages\mages.cpp" >nul || exit /b 1
rem engine-draw MAGES (MagesDraw.h) next to the upstream MAGES engine that arms it
for %%F in (MagesDraw.h MagesDrawSig.h EngineBodyControl.h ControlWait.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engines\mages\%%F" >nul || exit /b 1
rem engine-draw Unity IL2CPP: LunaHook's Unity engine with the text setters observed (UnityEngine.cpp) and its roles reader
copy /y "%~dp0UnityEngine.cpp" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engines\unity\unity.cpp" >nul || exit /b 1
for %%F in (Il2cppDraw.h Il2cppDrawRoles.h Il2cppUiHide.h UnityRoles.h UnityChoiceText.h UnityLineCells.h LineReport.h UnityLines.h UtageRead.h UnityTextSetters.h NaninovelChoices.h NaninovelChoiceGeometry.h NaninovelCatalogGeometry.h NaninovelBacklogGeometry.h HigurashiTmp.h ControlWait.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engines\unity\%%F" >nul || exit /b 1
for %%F in (hde32.h pstdint.h) do copy /y "%~dp0..\shared\minhook\src\hde\%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engines\mages\%%F" >nul || exit /b 1
rem PPSSPP (the one emulator with a 32-bit build): LunaHook's emulators/ppsspp.cpp with the guest-string write-back (GuestText.h, GuestTextHook.h; YuzuGuestText.h is the pairing they use)
copy /y "%~dp0PpssppEngine.cpp" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\emulators\ppsspp.cpp" >nul || exit /b 1
for %%F in (YuzuGuestText.h GuestText.h GuestTextHook.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\emulators\%%F" >nul || exit /b 1
cmake -S "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook" -B "%MEGULIT_HOOK_TREE%\build-x86-vs" -G Ninja -DCMAKE_BUILD_TYPE=Release -DBUILD_HOST=OFF -DBUILD_HOOK=ON -DWIN10ABOVE=ON -DCMAKE_POLICY_VERSION_MINIMUM=3.5 -DCMAKE_C_COMPILER=cl -DCMAKE_CXX_COMPILER=cl -DFETCHCONTENT_SOURCE_DIR_MINHOOK="%~dp0..\shared\minhook" -DFETCHCONTENT_FULLY_DISCONNECTED=ON || exit /b 1
if not defined CMAKE_BUILD_PARALLEL_LEVEL set "CMAKE_BUILD_PARALLEL_LEVEL=8"
cmake --build "%MEGULIT_HOOK_TREE%\build-x86-vs" --target LunaHook
