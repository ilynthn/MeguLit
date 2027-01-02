@echo off
rem SPDX-License-Identifier: GPL-3.0-or-later
rem A DLL the game unloads and loads again gets its hooks back (ModuleReturn.h, MH_ModuleOut / MH_ModuleIn), 32- and 64-bit
setlocal
cd /d "%~dp0"
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
for %%A in (x86 x64) do call :one %%A || exit /b 1
exit /b 0
:one
setlocal
set "OUT=%TEMP%\megulit-modulereturn-%1"
set "MH=..\..\shared\minhook"
if not exist "%OUT%\other" mkdir "%OUT%\other"
call "%MEGULIT_VS%" -arch=%1 -host_arch=x64 -no_logo >nul || exit /b 1
cl /nologo /O2 /MT /LD /utf-8 /Brepro /Fo"%OUT%\\" modulereturn-game.cpp /Fe:"%OUT%\game.dll" /link /Brepro >nul || exit /b 1
rem another build: under /Brepro (tools/build-env.ps1) the linker writes a hash of the content instead of the time, so the content differs
cl /nologo /O2 /MT /LD /utf-8 /DOTHER_BUILD /Brepro /Fo"%OUT%\other\\" modulereturn-game.cpp /Fe:"%OUT%\other\game.dll" /link /Brepro >nul || exit /b 1
cl /nologo /O2 /MT /EHsc /std:c++17 /utf-8 /DUNICODE /D_UNICODE /I%MH%\include /Fo"%OUT%\\" modulereturn.cpp %MH%\src\hook.c %MH%\src\buffer.c %MH%\src\trampoline.c %MH%\src\hde\hde32.c %MH%\src\hde\hde64.c /Fe:"%OUT%\modulereturn.exe" >nul || exit /b 1
"%OUT%\modulereturn.exe" || exit /b 1
"%OUT%\modulereturn.exe" --before >nul
if not errorlevel 1 (echo FAIL without the notification the hooks stand as well: this test sees nothing& exit /b 1)
echo ok   without the notification they are gone
exit /b 0
