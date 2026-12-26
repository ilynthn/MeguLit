@echo off
rem hide.startHold (StartHold.h), both bitnesses: a game that writes its first sentence at once (holdhost.cpp) waits at its window
rem until the event is set, and goes on by itself when nobody sets it. The host runs on a desktop of its own.
rem Usage: run-hold.cmd [folder with the DLLs and launchers]   (default native\)
setlocal
cd /d "%~dp0"
set "DLLDIR=%~1"
if "%DLLDIR%"=="" set "DLLDIR=%~dp0..\.."
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
set "OUT=%TEMP%\megulit-hold"
for %%A in (x64 x86) do (
 if not exist "%OUT%\%%A" mkdir "%OUT%\%%A"
 setlocal
 call "%MEGULIT_VS%" -arch=%%A -host_arch=x64 -no_logo >nul 2>nul
 cl /nologo /O2 /MT /EHsc /utf-8 /DUNICODE /D_UNICODE holdhost.cpp /Fe:"%OUT%\%%A\holdhost.exe" /Fo"%OUT%\%%A\\" >nul || exit /b 1
 cl /nologo /O2 /MT /EHsc /utf-8 /LD /DHOLD_DLL /DUNICODE /D_UNICODE holdhost.cpp /Fe:"%OUT%\%%A\holddll.dll" /Fo"%OUT%\%%A\dll-" >nul || exit /b 1
 cl /nologo /O2 /MT /EHsc /utf-8 holdwatch.cpp /Fe:"%OUT%\%%A\holdwatch.exe" /Fo"%OUT%\%%A\watch-" >nul || exit /b 1
 "%OUT%\%%A\holdwatch.exe" || exit /b 1
 endlocal
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0run-hold.ps1" -Dlls "%DLLDIR%" -Hosts "%OUT%" || exit /b 1
