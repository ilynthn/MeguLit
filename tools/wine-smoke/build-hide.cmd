@rem SPDX-License-Identifier: GPL-3.0-or-later
@echo off
setlocal
if "%~2"=="" exit /b 2
if /i not "%~1"=="x86" if /i not "%~1"=="x64" exit /b 2
if not defined MEGULIT_VS exit /b 2
call "%MEGULIT_VS%" -arch=%1 -host_arch=x64 -no_logo || exit /b 1
set "native=%~dp0..\..\native"
if not exist "%~2" mkdir "%~2" || exit /b 1
pushd "%~2" || exit /b 1
for %%T in (embedwait drawskip gdihide) do (
  cl /nologo /O2 /MT /EHsc /std:c++17 /utf-8 "%native%\megulithook\selftest\%%T.cpp" /Fe:%%T.exe /link gdi32.lib user32.lib || exit /b 1
)
set "mh=%native%\shared\minhook\src"
cl /nologo /O2 /MT /EHsc /LD /utf-8 /DUNICODE /D_UNICODE /DWIN32_LEAN_AND_MEAN "%native%\fontprobe\FontProbe.cpp" "%mh%\hook.c" "%mh%\buffer.c" "%mh%\trampoline.c" "%mh%\hde\hde32.c" "%mh%\hde\hde64.c" /Fe:font.dll /link user32.lib gdi32.lib || exit /b 1
cl /nologo /O2 /MT /EHsc /utf-8 /DUNICODE /D_UNICODE "%native%\fontprobe\selftest\hidehost.cpp" "%mh%\hook.c" "%mh%\buffer.c" "%mh%\trampoline.c" "%mh%\hde\hde32.c" "%mh%\hde\hde64.c" /Fe:glyph.exe /link user32.lib gdi32.lib gdiplus.lib d2d1.lib dwrite.lib ole32.lib || exit /b 1
popd
