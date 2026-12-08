@echo off
rem Builds and runs the yuzu guest-string write-back self-test (yuzuguest.cpp: YuzuGuestText.h with a plain struct as the guest
rem System.String) as a 64-bit host process (the yuzu hook exists only in MeguLitHook64.dll). It needs no emulator, no game and no
rem LunaHook tree. Exit code = failures.
setlocal
cd /d "%~dp0"
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
if not exist "%TEMP%\megulit-yuzuguest64" mkdir "%TEMP%\megulit-yuzuguest64"
cmd /c "call "%MEGULIT_VS%" -arch=x64 -host_arch=x64 -no_logo >nul && cl /nologo /O2 /EHsc /std:c++17 /utf-8 yuzuguest.cpp shell32.lib /Fe:"%TEMP%\megulit-yuzuguest64\host.exe" /Fo"%TEMP%\megulit-yuzuguest64\\" >nul" || exit /b 1
"%TEMP%\megulit-yuzuguest64\host.exe" || exit /b 1
