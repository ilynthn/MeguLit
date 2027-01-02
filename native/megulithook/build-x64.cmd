@echo off
rem MEGULIT_HOOK_TREE: the LunaHook tree and its build folders (default E:\Apps\work\megulithook; a private copy keeps one session's files out of another's build)
if "%MEGULIT_HOOK_TREE%"=="" set "MEGULIT_HOOK_TREE=E:\Apps\work\megulithook"
rem MeguLitHook64.dll (64-bit hook) from %MEGULIT_HOOK_TREE%\src, the same tree and the same MeguLit files as
rem build-x86.cmd (GDI hide: MeguLitGdiHide.h, texthook.cc, hijackfuns.cc, embed_util.cc). Toolchain: the VS 2022 build
rem tools in E:\Apps\build-tools (CMake + Ninja that ship with them), x64 ATL from get-atl-x64.py, MinHook from
rem vendor\source\lunahoook-adapted\third_party. The DLL lands in src\NativeImpl\LunaHook\builds\Release_win10.
rem (The old script used E:\Apps\work\euphoria-test-build\build-deps, which no longer exists.)
if not defined MEGULIT_VS set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
for %%I in ("%MEGULIT_VS%") do set "PATH=%%~dpI..\IDE\CommonExtensions\Microsoft\CMake\CMake\bin;%%~dpI..\IDE\CommonExtensions\Microsoft\CMake\Ninja;%PATH%"
call "%MEGULIT_VS%" -arch=x64 -host_arch=x64 -no_logo >nul 2>nul || exit /b 1
set "INCLUDE=%MEGULIT_HOOK_TREE%\atl\VC\Tools\MSVC\14.44.35207\atlmfc\include;%INCLUDE%"
set "LIB=%MEGULIT_HOOK_TREE%\atl\VC\Tools\MSVC\14.44.35207\atlmfc\lib\x64;%LIB%"
for %%F in (MeguLitGdiHide.h LateModules.h ModuleReturn.h MeguLitDrawSkip.h MeguLitMarks.h MeguLitEmbedWait.h texthook.cc hijackfuns.cc embed_util.cc main.cc veh_hook.cpp hookfinder.cc enginecontrol.cpp) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
rem where a function starts (FunctionStart.h), asked by every engine file through MemDbg::findEnclosingAlignedFunction
copy /y "%~dp0FunctionStart.h" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\FunctionStart.h" >nul || exit /b 1
copy /y "%~dp0memsearch.cc" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\util\memdbg\memsearch.cc" >nul || exit /b 1
rem hide.rawBlank (MeguLitBlankMerge.h): texthook.cc and embed_util.cc include it, so it sits next to them
copy /y "%~dp0MeguLitBlankMerge.h" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\MeguLitBlankMerge.h" >nul || exit /b 1
rem per-engine GDI hide switches (MeguLitGdiHideFlags.h), next to MeguLitGdiHide.h (engine32\Ciel.cpp finds it there too: include_directories(.))
copy /y "%~dp0MeguLitGdiHideFlags.h" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\MeguLitGdiHideFlags.h" >nul || exit /b 1
for %%F in (DrawSites.h DrawSitesSig.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
for %%F in (MajiroDraw.h MajiroDrawSig.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
for %%F in (NScripterText.h NScripterTextSig.h X86Flow.h NitroDraw.h NitroDrawSig.h RgssLines.h RgssPage.rb.h AliceDraw.h AliceDrawSig.h AliceDrawView.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
for %%F in (AdvhdDraw.h AdvhdDrawSig.h AdvhdBody.h AdvhdBodySig.h FvpBody.h FvpBodySig.h Avg32Body.h Avg32BodySig.h CodePattern.h EngineBodyRows.h EngineBodyControl.h ControlWait.h EngineBodyThread.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
rem draw.engineBody observers of Wolf RPG Editor, DxLib and LiveMaker (32-bit games; the x64 build has empty ones)
for %%F in (RugpBody.h RugpBodySig.h PonscripterBody.h PonscripterBodySig.h WolfBody.h WolfBodySig.h DxLibBody.h DxTextLane.h DxText.h BodyAway.h DxTextSig.h LiveMakerBody.h LiveMakerBodySig.h DDSystemBody.h DDSystemBodySig.h LightVnBody.h LightVnText.h QlieBody.h QlieText.h KeptGlyphs.h EngineLearned.h MedBody.h MedText.h HorkEyeBody.h HorkEyeText.h PaintedText.h BodyPage.h BodyStream.h CodePattern.h EngineBodyRows.h EngineBodyControl.h ControlWait.h EngineBodyThread.h LucaBody.h LucaBodySig.h LucaText.h HunexBody.h HunexBodySig.h HunexText.h SilkyBody.h SilkyBodySig.h SilkyText.h GdiGlyphBody.h GlyphPen.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
for %%F in (CmvsDraw.h CmvsDrawSig.h CmvsLog64.h CmvsLogSig64.h CmvsMessage.h CmvsMessageSig.h CmvsLog.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
for %%F in (FvpDraw.h FvpDrawSig.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
for %%F in (MinoriInput.h MinoriInputSig.h DirectMouse.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
rem the shared safe unhook flow (native\shared\MeguLitSafeUnhook.h); main.cc and veh_hook.cpp carry its detach and breakpoint parts
copy /y "%~dp0..\shared\MeguLitSafeUnhook.h" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\MeguLitSafeUnhook.h" >nul || exit /b 1
rem the crash witness (native\shared\MeguLitCrashWitness.h), armed by main.cc
copy /y "%~dp0..\shared\MeguLitCrashWitness.h" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\MeguLitCrashWitness.h" >nul || exit /b 1
rem the changed engine files go to engine32 (copied by hand before; the YU-RIS in-place marks need Yuris.cpp built)
for %%F in (BGI.cpp BgiDraw.h BgiDrawSig.h Siglus.cpp Yuris.cpp Pal.cpp ToMeIslandDraw.h ToMeIslandFlow.h ToMeTextPos.h MeguLitSg.cpp EuphoriaHD474Draw.h EuphoriaDrawFlow.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engine32\%%F" >nul || exit /b 1
rem one hook runtime (2026-11-19): the exact-program adapters (ISLAND, STEINS;GATE) are engines our enginecollection32.cpp lists first, euphoria HD sits in Yuris.cpp;
rem the STEINS;GATE adapter is compiled from native\mages under its own namespaces (MeguLitSg.cpp), upstream engines\mages untouched
copy /y "%~dp0Artemis64.cpp" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engine64\Artemis.cpp" >nul || exit /b 1
for %%F in (ArtemisTags.h ArtemisLayers.h ArtemisBody.h ArtemisLines.h UnityLineCells.h LineReport.h EngineLearned.h EngineBodyControl.h ControlWait.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engine64\%%F" >nul || exit /b 1
for %%F in (enginecollection32.cpp MeguLitEngines.h MeguLitMatch.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
for %%F in (MusicaBasic.h MusicaBasicSig.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\%%F" >nul || exit /b 1
copy /y "%~dp0..\mages\readString.cpp" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engine32\MeguLitSg_readString.inc" >nul || exit /b 1
copy /y "%~dp0..\mages\mages.cpp" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engine32\MeguLitSg_mages.inc" >nul || exit /b 1
copy /y "%~dp0..\mages\sgBlank.h" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engines\mages\sgBlank.h" >nul || exit /b 1
rem Configured every time, like build-x86.cmd (the cache keeps the MinHook path of the checkout that configured it last).
rem MinHook's instruction decoder for the MAGES register scan (native\mages\mages.cpp, 2026-11-20)
for %%F in (hde32.h pstdint.h) do copy /y "%~dp0..\shared\minhook\src\hde\%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engine32\%%F" >nul || exit /b 1
rem the upstream MAGES engine (5pb games: CHAOS;CHILD, STEINS;GATE 0, ...) with the same instruction-aligned register scan
copy /y "%~dp0MagesEngine.cpp" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engines\mages\mages.cpp" >nul || exit /b 1
rem engine-draw Unity IL2CPP: LunaHook's Unity engine with the text setters observed (UnityEngine.cpp) and its roles reader
copy /y "%~dp0UnityEngine.cpp" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engines\unity\unity.cpp" >nul || exit /b 1
for %%F in (Il2cppDraw.h Il2cppDrawRoles.h Il2cppUiHide.h UnityRoles.h UnityChoiceText.h UnityLineCells.h LineReport.h UnityLines.h UtageRead.h UnityTextSetters.h NaninovelChoices.h NaninovelChoiceGeometry.h NaninovelCatalogGeometry.h NaninovelBacklogGeometry.h HigurashiTmp.h ControlWait.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engines\unity\%%F" >nul || exit /b 1
for %%F in (hde32.h pstdint.h) do copy /y "%~dp0..\shared\minhook\src\hde\%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\engines\mages\%%F" >nul || exit /b 1
rem yuzu and its forks (64-bit only): LunaHook's emulators/yuzu.cpp with the guest-string write-back (GuestText.h, GuestTextHook.h; YuzuGuestText.h lists the IL2CPP setters)
copy /y "%~dp0YuzuEngine.cpp" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\emulators\yuzu.cpp" >nul || exit /b 1
for %%F in (YuzuGuestText.h GuestText.h GuestTextHook.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\emulators\%%F" >nul || exit /b 1
rem yuzu: the IL2CPP text setters of a Unity title the table does not list (generic setters when the Switch layer asks and the title has no table row or diff method of its own; a title whose diff sets draw.yuzuGuestMethods gets its own method)
for %%F in (GuestIl2cpp.h UnityTextSetters.h) do copy /y "%~dp0%%F" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\emulators\%%F" >nul || exit /b 1
rem PPSSPP: LunaHook's emulators/ppsspp.cpp with the same guest-string write-back
copy /y "%~dp0PpssppEngine.cpp" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\emulators\ppsspp.cpp" >nul || exit /b 1
rem Vita3K, PCSX2 (64-bit only): LunaHook's emulators/vita3k.cpp and PCSX2.cpp with the same guest-string write-back
copy /y "%~dp0Vita3kEngine.cpp" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\emulators\vita3k.cpp" >nul || exit /b 1
copy /y "%~dp0Pcsx2Engine.cpp" "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook\LunaHook\emulators\PCSX2.cpp" >nul || exit /b 1
cmake -S "%MEGULIT_HOOK_TREE%\src\src\NativeImpl\LunaHook" -B "%MEGULIT_HOOK_TREE%\build-x64-vs" -G Ninja -DCMAKE_BUILD_TYPE=Release -DBUILD_HOST=OFF -DBUILD_HOOK=ON -DWIN10ABOVE=ON -DCMAKE_POLICY_VERSION_MINIMUM=3.5 -DCMAKE_C_COMPILER=cl -DCMAKE_CXX_COMPILER=cl -DFETCHCONTENT_SOURCE_DIR_MINHOOK="%~dp0..\shared\minhook" -DFETCHCONTENT_FULLY_DISCONNECTED=ON || exit /b 1
if not defined CMAKE_BUILD_PARALLEL_LEVEL set "CMAKE_BUILD_PARALLEL_LEVEL=8"
cmake --build "%MEGULIT_HOOK_TREE%\build-x64-vs" --target LunaHook
