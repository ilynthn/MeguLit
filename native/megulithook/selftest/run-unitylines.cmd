@echo off
rem Builds and runs the Unity dialogue line self-test (unitylines.cpp: UnityLines.h with LunaHook's types and the il2cpp runtime as stand-ins)
rem as a 32-bit and a 64-bit host process. It needs no game and no LunaHook tree. Exit code = failures.
setlocal
cd /d "%~dp0"
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
if not exist "%TEMP%\megulit-unitylines32" mkdir "%TEMP%\megulit-unitylines32"
if not exist "%TEMP%\megulit-unitylines64" mkdir "%TEMP%\megulit-unitylines64"
cmd /c "call "%MEGULIT_VS%" -arch=x86 -host_arch=x64 -no_logo >nul && cl /nologo /O2 /EHa /std:c++17 /utf-8 unitylines.cpp /Fe:"%TEMP%\megulit-unitylines32\host.exe" /Fo"%TEMP%\megulit-unitylines32\\" >nul" || exit /b 1
cmd /c "call "%MEGULIT_VS%" -arch=x64 -host_arch=x64 -no_logo >nul && cl /nologo /O2 /EHa /std:c++17 /utf-8 unitylines.cpp /Fe:"%TEMP%\megulit-unitylines64\host.exe" /Fo"%TEMP%\megulit-unitylines64\\" >nul" || exit /b 1
"%TEMP%\megulit-unitylines32\host.exe" || exit /b 1
"%TEMP%\megulit-unitylines64\host.exe" || exit /b 1
