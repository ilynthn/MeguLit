@echo off
rem Builds and runs the Naninovel choice / catalog self-test (naninovelchoices.cpp: NaninovelChoices.h with LunaHook's types and the
rem il2cpp API stubbed) as a 32- and a 64-bit host. It needs no game and no LunaHook tree, so CI runs it with the fontprobe
rem self-tests (the hook DLL itself is not built in CI). Among its checks: no class lookup may end an il2cpp thread attachment
rem it did not make (the Naninovel game manosaba stopped responding at start when one did). Exit code = failures.
setlocal
cd /d "%~dp0"
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
for %%A in (x86 x64) do (
 if not exist "%TEMP%\megulit-naninovel-%%A" mkdir "%TEMP%\megulit-naninovel-%%A"
 cmd /c "call "%MEGULIT_VS%" -arch=%%A -host_arch=x64 -no_logo >nul && cl /nologo /O2 /EHsc /std:c++17 /utf-8 naninovelchoices.cpp /Fe:"%TEMP%\megulit-naninovel-%%A\choices.exe" /Fo"%TEMP%\megulit-naninovel-%%A\\" >nul" || exit /b 1
 "%TEMP%\megulit-naninovel-%%A\choices.exe" || exit /b 1
)
