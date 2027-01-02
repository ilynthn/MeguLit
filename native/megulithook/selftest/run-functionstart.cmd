@echo off
rem SPDX-License-Identifier: GPL-3.0-or-later
rem The start of the function around an address (functionstart.cpp), 32- and 64-bit
setlocal
cd /d "%~dp0"
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
for %%A in (x86 x64) do call :one %%A || exit /b 1
exit /b 0
:one
setlocal
set "OUT=%TEMP%\megulit-functionstart-%1"
if not exist "%OUT%" mkdir "%OUT%"
call "%MEGULIT_VS%" -arch=%1 -host_arch=x64 -no_logo >nul || exit /b 1
cl /nologo /O2 /MT /EHsc /std:c++17 /utf-8 /DUNICODE /D_UNICODE /I"%~dp0..\..\..\vendor\source\lunahoook-adapted\NativeImpl\LunaHook\LunaHook\util" /Fo"%OUT%\\" functionstart.cpp /Fe:"%OUT%\functionstart.exe" || exit /b 1
"%OUT%\functionstart.exe" || exit /b 1
exit /b 0
