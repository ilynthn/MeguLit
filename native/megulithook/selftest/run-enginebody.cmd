@echo off
rem draw.engineBody on Malie and NeXAS (MalieBody.h, NexasBody.h): the matchers on real bytes, the hooks on stand-in texts. x86 only, as the engines
setlocal
cd /d "%~dp0"
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
set "OUT=%TEMP%\megulit-enginebody"
if not exist "%OUT%" mkdir "%OUT%"
call "%MEGULIT_VS%" -arch=x86 -host_arch=x64 -no_logo || exit /b 1
cl /nologo /O2 /EHsc /std:c++17 /utf-8 enginebody.cpp /Fe:"%OUT%\enginebody32.exe" /Fo"%OUT%\\" || exit /b 1
"%OUT%\enginebody32.exe" || exit /b 1
