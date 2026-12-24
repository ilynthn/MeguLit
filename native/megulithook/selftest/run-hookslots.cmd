@echo off
rem Two threads inserting hooks at once (NewHook_1 in main.cc, InsertHookCode in texthook.cc), 32- and 64-bit. HOOKSLOTS_SRC: another folder with the two files
setlocal
cd /d "%~dp0"
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
if "%HOOKSLOTS_SRC%"=="" set "HOOKSLOTS_SRC=.."
for %%A in (x86 x64) do (
 if not exist "%TEMP%\megulit-hookslots-%%A" mkdir "%TEMP%\megulit-hookslots-%%A"
 node hookslots-cut.cjs "%HOOKSLOTS_SRC%" "%TEMP%\megulit-hookslots-%%A\hookslots-snippet.h" || exit /b 1
 cmd /c "call "%MEGULIT_VS%" -arch=%%A -host_arch=x64 -no_logo >nul && cl /nologo /O2 /EHsc /std:c++17 /utf-8 /I"%TEMP%\megulit-hookslots-%%A" hookslots.cpp /Fe:"%TEMP%\megulit-hookslots-%%A\hookslots.exe" /Fo"%TEMP%\megulit-hookslots-%%A\\"" || exit /b 1
 "%TEMP%\megulit-hookslots-%%A\hookslots.exe" || exit /b 1
)
