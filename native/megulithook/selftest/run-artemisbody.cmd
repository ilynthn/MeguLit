@echo off
rem SPDX-License-Identifier: GPL-3.0-or-later
rem Artemis: the tags (ArtemisTags.h) and the dialogue layer hidden through [lyprop] (ArtemisBody.h), 32- and 64-bit.
setlocal
cd /d "%~dp0" || exit /b 1
if not defined MEGULIT_VS (
  echo Set MEGULIT_VS to the Visual Studio VsDevCmd.bat script. 1>&2
  exit /b 1
)
set "OUT=%TEMP%\megulit-artemisbody"
call :run x86 artemisbody /EHa
if errorlevel 1 exit /b 1
call :run x64 artemisbody /EHa
if errorlevel 1 exit /b 1
call :run x86 artemistags /EHsc
if errorlevel 1 exit /b 1
call :run x64 artemistags /EHsc
if errorlevel 1 exit /b 1
exit /b 0

:run
setlocal
if not exist "%OUT%\%1" mkdir "%OUT%\%1"
if exist "%OUT%\%1\%2.exe" del "%OUT%\%1\%2.exe"
call "%MEGULIT_VS%" -arch=%1 -host_arch=x64 -no_logo
cl /nologo /O2 %3 /std:c++17 /utf-8 %2.cpp /Fe:"%OUT%\%1\%2.exe" /Fo"%OUT%\%1\\" /link user32.lib
if errorlevel 1 exit /b 1
"%OUT%\%1\%2.exe"
if errorlevel 1 exit /b 1
exit /b 0
