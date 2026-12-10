@rem SPDX-License-Identifier: GPL-3.0-or-later
@echo off
setlocal
if "%~1"=="" exit /b 2
if not defined MEGULIT_VS exit /b 2
call "%MEGULIT_VS%" -arch=x64 -host_arch=x64 -no_logo || exit /b 1
pushd "%~1" || exit /b 1
cl /nologo /O2 /MT /utf-8 /std:c11 /DMEGULIT_WINDOW_TEST /c "%~dp0Fixture.c" || exit /b 1
cl /nologo /O2 /MT /EHsc /utf-8 /std:c++17 "%~dp0FixturePixels.cpp" Fixture.obj /Fe:WineReaderFixture.exe /link user32.lib gdi32.lib ws2_32.lib || exit /b 1
popd
