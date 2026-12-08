@echo off
rem Builds and runs the emulator guest-string write-back self-test (guesttext.cpp: GuestText.h over a committed page of this
rem process as guest memory) as a 64-bit host process. It needs no emulator, no game and no LunaHook tree. Exit code = failures.
setlocal
cd /d "%~dp0"
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
if not exist "%TEMP%\megulit-guesttext64" mkdir "%TEMP%\megulit-guesttext64"
cmd /c "call "%MEGULIT_VS%" -arch=x64 -host_arch=x64 -no_logo >nul && cl /nologo /O2 /EHsc /std:c++17 /utf-8 guesttext.cpp /Fe:"%TEMP%\megulit-guesttext64\host.exe" /Fo"%TEMP%\megulit-guesttext64\\" >nul" || exit /b 1
"%TEMP%\megulit-guesttext64\host.exe" || exit /b 1
