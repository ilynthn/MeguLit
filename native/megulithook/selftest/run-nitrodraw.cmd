@echo off
rem SPDX-License-Identifier: GPL-3.0-or-later
rem engine-draw Nitroplus system.dll self-test (nitrodraw.cpp): synthetic signature, hide gate, control file. x86 only.
setlocal
cd /d "%~dp0" || exit /b 1
if not defined MEGULIT_VS (
  echo Set MEGULIT_VS to the Visual Studio VsDevCmd.bat script with x86 C++ tools. 1>&2
  exit /b 1
)
set "OUT=%TEMP%\megulit-nitrodraw"
if not exist "%OUT%" mkdir "%OUT%"
call "%MEGULIT_VS%" -arch=x86 -host_arch=x64 -no_logo || exit /b 1
cl /nologo /O2 /EHsc /Oy- /std:c++17 /utf-8 /we4828 /I"..\..\shared\minhook\include" nitrodraw.cpp "..\..\shared\minhook\src\hook.c" "..\..\shared\minhook\src\buffer.c" "..\..\shared\minhook\src\trampoline.c" "..\..\shared\minhook\src\hde\hde32.c" /Fe:"%OUT%\nitrodraw32.exe" /Fo"%OUT%\\" /link user32.lib gdi32.lib || exit /b 1
"%OUT%\nitrodraw32.exe" || exit /b 1
