@echo off
rem Softpal name / line calls of the host text routine (PalMessageSig.h) on real bytes: pure matcher, both architectures.
setlocal
cd /d "%~dp0"
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
set "OUT=%TEMP%\megulit-palmessage"
if not exist "%OUT%" mkdir "%OUT%"
call "%MEGULIT_VS%" -arch=x86 -host_arch=x64 -no_logo >nul || exit /b 1
cl /nologo /O2 /EHsc /Oy- /std:c++17 /utf-8 palmessage.cpp /Fe:"%OUT%\message32.exe" /Fo"%OUT%\\" >nul || exit /b 1
"%OUT%\message32.exe" || exit /b 1
cl /nologo /O2 /EHsc /Oy- /std:c++17 /utf-8 palmessage-off.cpp /Fe:"%OUT%\off32.exe" /Fo"%OUT%\\" >nul || exit /b 1
"%OUT%\off32.exe" || exit /b 1
cl /nologo /O2 /EHsc /Oy- /std:c++17 /utf-8 palbody.cpp /Fe:"%OUT%\body32.exe" /Fo"%OUT%\\" user32.lib >nul || exit /b 1
"%OUT%\body32.exe" || exit /b 1
call "%MEGULIT_VS%" -arch=x64 -host_arch=x64 -no_logo >nul || exit /b 1
cl /nologo /O2 /EHsc /std:c++17 /utf-8 palmessage.cpp /Fe:"%OUT%\message64.exe" /Fo"%OUT%\\" >nul || exit /b 1
"%OUT%\message64.exe" || exit /b 1
