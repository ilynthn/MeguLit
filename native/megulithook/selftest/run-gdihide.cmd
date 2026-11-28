@echo off
rem Builds and runs the GDI hide self-test (gdihide.cpp: MeguLitGdiHide.h with LunaHook's types stubbed, a real memory DC) as a
rem 64-bit host process. It needs no game and no LunaHook tree, so CI runs it with the fontprobe self-tests (the hook DLL itself is
rem not built in CI). Exit code = failures.
setlocal
cd /d "%~dp0"
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
if not exist "%TEMP%\megulit-gdihide64" mkdir "%TEMP%\megulit-gdihide64"
cmd /c "call "%MEGULIT_VS%" -arch=x64 -host_arch=x64 -no_logo >nul && cl /nologo /O2 /EHsc /std:c++17 /utf-8 gdihide.cpp /Fe:"%TEMP%\megulit-gdihide64\host.exe" /Fo"%TEMP%\megulit-gdihide64\\" /link gdi32.lib user32.lib" || exit /b 1
"%TEMP%\megulit-gdihide64\host.exe"
