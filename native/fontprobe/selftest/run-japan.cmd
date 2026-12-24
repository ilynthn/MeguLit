@echo off
rem A program made for Japanese Windows only (japanhost.cpp), both bitnesses, against MeguLitLaunch / MeguLitFont. No game, no locale
rem helper: the two answers this DLL gives must do on a PC whose Windows is in any language.
rem Usage: run-japan.cmd [folder with the DLLs and launchers]   (default native\)
setlocal
cd /d "%~dp0"
set "DLLDIR=%~1"
if "%DLLDIR%"=="" set "DLLDIR=%~dp0..\.."
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
set "OUT=%TEMP%\megulit-japan"
for %%A in (x64 x86) do (
 if not exist "%OUT%\%%A" mkdir "%OUT%\%%A"
 setlocal
 call "%MEGULIT_VS%" -arch=%%A -host_arch=x64 -no_logo >nul 2>nul
 cl /nologo /O2 /MT /EHsc /utf-8 /DUNICODE /D_UNICODE japanhost.cpp /Fe:"%OUT%\%%A\japanhost.exe" /Fo"%OUT%\%%A\\" >nul || exit /b 1
 endlocal
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0run-japan.ps1" -Dlls "%DLLDIR%" -Hosts "%OUT%" || exit /b 1
