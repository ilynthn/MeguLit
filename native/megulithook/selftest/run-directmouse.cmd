@echo off
rem DirectMouse.h: a press handed to the game shows in GetKeyboardState and GetKeyState. x86 and x64
setlocal
cd /d "%~dp0"
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
if "%1"=="" (
 cmd /c "%~f0" x86 || exit /b 1
 cmd /c "%~f0" x64 || exit /b 1
 exit /b 0
)
set "OUT=%TEMP%\megulit-directmouse-%1"
if not exist "%OUT%" mkdir "%OUT%"
set "MH=..\..\shared\minhook\src"
call "%MEGULIT_VS%" -arch=%1 -host_arch=x64 -no_logo || exit /b 1
cl /nologo /O2 /EHsc /std:c++17 /utf-8 directmouse.cpp %MH%\buffer.c %MH%\hook.c %MH%\trampoline.c %MH%\hde\hde32.c %MH%\hde\hde64.c /Fe:"%OUT%\directmouse.exe" /Fo"%OUT%\\" /link user32.lib || exit /b 1
"%OUT%\directmouse.exe" || exit /b 1
