@echo off
rem SPDX-License-Identifier: GPL-3.0-or-later
rem engine-draw RealLive self-test (reallivedraw.cpp): signature on the fixture windows, hide gate, text streams, control file. x86 only.
setlocal
cd /d "%~dp0"
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
set "OUT=%TEMP%\megulit-reallive"
if not exist "%OUT%" mkdir "%OUT%"
call "%MEGULIT_VS%" -arch=x86 -host_arch=x64 -no_logo || exit /b 1
cl /nologo /O2 /EHsc /Oy- /std:c++17 /utf-8 /I"%~dp0..\..\shared\minhook\include" reallivedraw.cpp "%~dp0..\..\shared\minhook\src\hook.c" "%~dp0..\..\shared\minhook\src\buffer.c" "%~dp0..\..\shared\minhook\src\trampoline.c" "%~dp0..\..\shared\minhook\src\hde\hde32.c" /Fe:"%OUT%\reallive32.exe" /Fo"%OUT%\\" /link user32.lib || exit /b 1
"%OUT%\reallive32.exe" || exit /b 1
cl /nologo /O2 /EHsc /Oy- /std:c++17 /utf-8 avg32body.cpp /Fe:"%OUT%\avg32.exe" /Fo"%OUT%\\" || exit /b 1
"%OUT%\avg32.exe" || exit /b 1
cl /nologo /O2 /EHsc /Oy- /std:c++20 /utf-8 reallivemaxbody.cpp "%~dp0..\..\shared\minhook\src\hook.c" "%~dp0..\..\shared\minhook\src\buffer.c" "%~dp0..\..\shared\minhook\src\trampoline.c" "%~dp0..\..\shared\minhook\src\hde\hde32.c" /Fe:"%OUT%\reallivemax.exe" /Fo"%OUT%\\" /link user32.lib || exit /b 1
"%OUT%\reallivemax.exe" || exit /b 1
