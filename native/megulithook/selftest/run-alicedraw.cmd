@echo off
rem SPDX-License-Identifier: GPL-3.0-or-later
rem AliceSoft System4 observer self-test (alicedraw.cpp): control file, library routine by name, message characters, the gates. x86 only.
setlocal
cd /d "%~dp0" || exit /b 1
if not defined MEGULIT_VS (
  echo Set MEGULIT_VS to the Visual Studio VsDevCmd.bat script with x86 C++ tools. 1>&2
  exit /b 1
)
set "OUT=%TEMP%\megulit-alicedraw"
if not exist "%OUT%" mkdir "%OUT%"
call "%MEGULIT_VS%" -arch=x86 -host_arch=x64 -no_logo || exit /b 1
cl /nologo /O2 /LD alicesprites.cpp /Fe:"%OUT%\StoatSpriteEngine.dll" /Fo"%OUT%\\" || exit /b 1
cl /nologo /O2 /EHsc /Oy- /std:c++17 /utf-8 /we4828 /I"..\..\shared\minhook\include" alicedraw.cpp "..\..\shared\minhook\src\hook.c" "..\..\shared\minhook\src\buffer.c" "..\..\shared\minhook\src\trampoline.c" "..\..\shared\minhook\src\hde\hde32.c" /Fe:"%OUT%\alicedraw32.exe" /Fo"%OUT%\\" /link user32.lib gdi32.lib || exit /b 1
"%OUT%\alicedraw32.exe" || exit /b 1
