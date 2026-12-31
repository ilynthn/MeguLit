@echo off
rem SPDX-License-Identifier: GPL-3.0-or-later
rem draw.engineBody of HuneX: the signatures, the page and the gates; 64-bit as the engine
setlocal
cd /d "%~dp0"
if not defined MEGULIT_VS (
  echo Set MEGULIT_VS to the Visual Studio VsDevCmd.bat script. 1>&2
  exit /b 1
)
set "OUT=%TEMP%\megulit-hunexbody"
if not exist "%OUT%" mkdir "%OUT%"
call "%MEGULIT_VS%" -arch=x64 -host_arch=x64 -no_logo || exit /b 1
set "MH=%~dp0..\..\shared\minhook"
cl /nologo /O2 /EHa /std:c++17 /utf-8 /I"%MH%\include" hunexbody.cpp "%MH%\src\hook.c" "%MH%\src\buffer.c" "%MH%\src\trampoline.c" "%MH%\src\hde\hde64.c" /Fe:"%OUT%\hunexbody.exe" /Fo"%OUT%\\" /link user32.lib || exit /b 1
"%OUT%\hunexbody.exe" || exit /b 1
