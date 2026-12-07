@echo off
rem Builds and runs the IL2CPP text-setter discovery self-test (guestil2cpp.cpp: GuestIl2cpp.h over a made-up guest image) as a
rem 64-bit host process. It needs no emulator, no game and no LunaHook tree. Exit code = failures.
setlocal
cd /d "%~dp0"
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
if not exist "%TEMP%\megulit-guestil2cpp64" mkdir "%TEMP%\megulit-guestil2cpp64"
cmd /c "call "%MEGULIT_VS%" -arch=x64 -host_arch=x64 -no_logo >nul && cl /nologo /O2 /EHsc /std:c++17 /utf-8 guestil2cpp.cpp /Fe:"%TEMP%\megulit-guestil2cpp64\host.exe" /Fo"%TEMP%\megulit-guestil2cpp64\\" >nul" || exit /b 1
"%TEMP%\megulit-guestil2cpp64\host.exe" || exit /b 1
