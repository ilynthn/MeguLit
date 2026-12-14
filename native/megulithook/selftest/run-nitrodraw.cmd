@echo off
rem SPDX-License-Identifier: GPL-3.0-or-later
rem engine-draw Nitroplus system.dll self-test (nitrodraw.cpp): signature on the code windows, hide gate, control file. x86 only.
setlocal
cd /d "%~dp0"
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
set "OUT=%TEMP%\megulit-nitrodraw"
if not exist "%OUT%" mkdir "%OUT%"
call "%MEGULIT_VS%" -arch=x86 -host_arch=x64 -no_logo || exit /b 1
cl /nologo /O2 /EHsc /Oy- /std:c++17 /utf-8 /I"%~dp0..\..\shared\minhook\include" nitrodraw.cpp "%~dp0..\..\shared\minhook\src\hook.c" "%~dp0..\..\shared\minhook\src\buffer.c" "%~dp0..\..\shared\minhook\src\trampoline.c" "%~dp0..\..\shared\minhook\src\hde\hde32.c" /Fe:"%OUT%\nitrodraw32.exe" /Fo"%OUT%\\" /link user32.lib || exit /b 1
"%OUT%\nitrodraw32.exe" || exit /b 1
