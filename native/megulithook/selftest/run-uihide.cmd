@echo off
rem Builds and runs the uGUI hide self-test (uihide.cpp: Il2cppUiHide.h with LunaHook's types and the il2cpp runtime as stand-ins)
rem as a 32-bit and a 64-bit host process. It needs no game and no LunaHook tree. Exit code = failures.
setlocal
cd /d "%~dp0"
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
if not exist "%TEMP%\megulit-uihide32" mkdir "%TEMP%\megulit-uihide32"
if not exist "%TEMP%\megulit-uihide64" mkdir "%TEMP%\megulit-uihide64"
cmd /c "call "%MEGULIT_VS%" -arch=x86 -host_arch=x64 -no_logo >nul && cl /nologo /O2 /EHa /std:c++17 /utf-8 uihide.cpp /Fe:"%TEMP%\megulit-uihide32\host.exe" /Fo"%TEMP%\megulit-uihide32\\" >nul" || exit /b 1
cmd /c "call "%MEGULIT_VS%" -arch=x64 -host_arch=x64 -no_logo >nul && cl /nologo /O2 /EHa /std:c++17 /utf-8 uihide.cpp /Fe:"%TEMP%\megulit-uihide64\host.exe" /Fo"%TEMP%\megulit-uihide64\\" >nul" || exit /b 1
"%TEMP%\megulit-uihide32\host.exe" || exit /b 1
"%TEMP%\megulit-uihide64\host.exe" || exit /b 1
