@echo off
rem An engine whose DLLs come after the game's first window is still found (LateModules.h), 32- and 64-bit
setlocal
cd /d "%~dp0"
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
for %%A in (x86 x64) do (
 if not exist "%TEMP%\megulit-latemodules-%%A" mkdir "%TEMP%\megulit-latemodules-%%A"
 cmd /c "call "%MEGULIT_VS%" -arch=%%A -host_arch=x64 -no_logo >nul && cd /d "%TEMP%\megulit-latemodules-%%A" && cl /nologo /O2 /EHsc /std:c++17 /utf-8 /DUNICODE /D_UNICODE "%~dp0latemodules.cpp" /Fe:latemodules.exe user32.lib && echo int gone;> empty.c && cl /nologo /LD empty.c /link /NOENTRY /OUT:early.dll" || exit /b 1
 copy /y "%TEMP%\megulit-latemodules-%%A\early.dll" "%TEMP%\megulit-latemodules-%%A\first.dll" >nul
 copy /y "%TEMP%\megulit-latemodules-%%A\early.dll" "%TEMP%\megulit-latemodules-%%A\second.dll" >nul
 "%TEMP%\megulit-latemodules-%%A\latemodules.exe" || exit /b 1
)
