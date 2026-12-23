@echo off
rem SPDX-License-Identifier: GPL-3.0-or-later
rem Artemis: the tags (ArtemisTags.h, 32-bit fixtures) and the dialogue layer hidden through [lyprop] (ArtemisBody.h), 32- and 64-bit.
setlocal
cd /d "%~dp0" || exit /b 1
if not defined MEGULIT_VS (
  echo Set MEGULIT_VS to the Visual Studio VsDevCmd.bat script. 1>&2
  exit /b 1
)
set "OUT=%TEMP%\megulit-artemisbody"
for %%A in (x86 x64) do (
  if not exist "%OUT%\%%A" mkdir "%OUT%\%%A"
  cmd /c "call "%MEGULIT_VS%" -arch=%%A -host_arch=x64 -no_logo >nul && cl /nologo /O2 /EHa /std:c++17 /utf-8 artemisbody.cpp /Fe:"%OUT%\%%A\artemisbody.exe" /Fo"%OUT%\%%A\\" /link user32.lib" || exit /b 1
  "%OUT%\%%A\artemisbody.exe" || exit /b 1
)
cmd /c "call "%MEGULIT_VS%" -arch=x86 -host_arch=x64 -no_logo >nul && cl /nologo /O2 /EHsc /std:c++17 /utf-8 artemistags.cpp /Fe:"%OUT%\x86\artemistags.exe" /Fo"%OUT%\x86\\"" || exit /b 1
"%OUT%\x86\artemistags.exe" || exit /b 1
