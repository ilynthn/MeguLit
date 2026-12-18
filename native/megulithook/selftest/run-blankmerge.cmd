@echo off
rem Builds and runs the hide.rawBlank replay (blankmerge.cpp: ..\MeguLitBlankMerge.h with real LunaHook write-back filters) as a
rem 64-bit host process. It needs no game and no LunaHook tree, so CI runs it with the fontprobe self-tests. The replay must also
rem fail with --old (the filtered line written back as upstream does: the engine codes are lost). Exit code = failures.
setlocal
cd /d "%~dp0"
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
if not exist "%TEMP%\megulit-blankmerge64" mkdir "%TEMP%\megulit-blankmerge64"
cmd /c "call "%MEGULIT_VS%" -arch=x64 -host_arch=x64 -no_logo >nul && cl /nologo /O2 /EHsc /std:c++17 /utf-8 blankmerge.cpp /Fe:"%TEMP%\megulit-blankmerge64\host.exe" /Fo"%TEMP%\megulit-blankmerge64\\"" || exit /b 1
"%TEMP%\megulit-blankmerge64\host.exe" --old >nul
if not errorlevel 1 (echo FAIL the replay passed with the old write-back & exit /b 1)
"%TEMP%\megulit-blankmerge64\host.exe"
