@rem SPDX-License-Identifier: GPL-3.0-or-later
@echo off
setlocal
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=%MEGULIT_BUILD_TOOLS%\vs2022\Common7\Tools\VsDevCmd.bat"
call "%MEGULIT_VS%" -arch=x86 -host_arch=x64 -no_logo >nul || exit /b 1
set "OUT=%TEMP%\megulit-spike-%RANDOM%"
mkdir "%OUT%" || exit /b 1
cl /nologo /O2 /EHsc /std:c++17 /utf-8 /I"%~dp0..\..\shared\minhook\include" "%~dp0danganronpa-draw.cpp" /Fe:"%OUT%\draw.exe" /Fo"%OUT%\\" || exit /b 1
"%OUT%\draw.exe" %*
exit /b %ERRORLEVEL%
