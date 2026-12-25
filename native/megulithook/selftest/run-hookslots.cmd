@echo off
rem Two threads inserting hooks at once (NewHook_1 in main.cc, InsertHookCode in texthook.cc), and a hook put in again where the last one was
rem removed under a waiting thread (hookkept.cpp, with MinHook), 32- and 64-bit. HOOKSLOTS_SRC: another folder with main.cc, texthook.cc, embed_util.cc
setlocal
cd /d "%~dp0"
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
if "%HOOKSLOTS_SRC%"=="" set "HOOKSLOTS_SRC=.."
set "MH=..\..\shared\minhook"
if "%HOOKKEPT_SHARED%"=="" set "HOOKKEPT_SHARED=..\..\shared"
for %%A in (x86 x64) do (
 if not exist "%TEMP%\megulit-hookslots-%%A" mkdir "%TEMP%\megulit-hookslots-%%A"
 node hookslots-cut.cjs "%HOOKSLOTS_SRC%" "%TEMP%\megulit-hookslots-%%A\hookslots-snippet.h" "%TEMP%\megulit-hookslots-%%A\hookkept-snippet.h" || exit /b 1
 cmd /c "call "%MEGULIT_VS%" -arch=%%A -host_arch=x64 -no_logo >nul && cl /nologo /O2 /EHsc /std:c++17 /utf-8 /I"%TEMP%\megulit-hookslots-%%A" hookslots.cpp /Fe:"%TEMP%\megulit-hookslots-%%A\hookslots.exe" /Fo"%TEMP%\megulit-hookslots-%%A\\"" || exit /b 1
 "%TEMP%\megulit-hookslots-%%A\hookslots.exe" || exit /b 1
 cmd /c "call "%MEGULIT_VS%" -arch=%%A -host_arch=x64 -no_logo >nul && cl /nologo /O2 /EHsc /std:c++17 /utf-8 /I"%TEMP%\megulit-hookslots-%%A" /I%HOOKKEPT_SHARED% /I%MH%\include hookkept.cpp %MH%\src\hook.c %MH%\src\buffer.c %MH%\src\trampoline.c %MH%\src\hde\hde32.c %MH%\src\hde\hde64.c /Fe:"%TEMP%\megulit-hookslots-%%A\hookkept.exe" /Fo"%TEMP%\megulit-hookslots-%%A\\"" || exit /b 1
 "%TEMP%\megulit-hookslots-%%A\hookkept.exe" || exit /b 1
)
