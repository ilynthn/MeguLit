@echo off
rem SPDX-License-Identifier: GPL-3.0-or-later
rem N2System text blocks (N2TextSig.h): the signature on the fixture windows, as a 32-bit and as a 64-bit program
rem (the header is pure bytes; the hooks themselves are x86 only).
setlocal
cd /d "%~dp0"
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
set "OUT=%TEMP%\megulit-n2text"
if not exist "%OUT%" mkdir "%OUT%"
call "%MEGULIT_VS%" -arch=x86 -host_arch=x64 -no_logo || exit /b 1
cl /nologo /O2 /EHsc /std:c++17 /utf-8 n2text.cpp /Fe:"%OUT%\sig32.exe" /Fo"%OUT%\\" || exit /b 1
"%OUT%\sig32.exe" || exit /b 1
rem the gates and the observer on a text block made here, x86 like the engine
cl /nologo /O2 /EHa /std:c++17 /utf-8 /I"%~dp0..\..\..\vendor\source\lunahoook-adapted\third_party\minhook\include" n2text-run.cpp /Fe:"%OUT%\run32.exe" /Fo"%OUT%\\" || exit /b 1
"%OUT%\run32.exe" || exit /b 1
call "%MEGULIT_VS%" -arch=x64 -host_arch=x64 -no_logo || exit /b 1
cl /nologo /O2 /EHsc /std:c++17 /utf-8 n2text.cpp /Fe:"%OUT%\sig64.exe" /Fo"%OUT%\\" || exit /b 1
"%OUT%\sig64.exe" || exit /b 1
