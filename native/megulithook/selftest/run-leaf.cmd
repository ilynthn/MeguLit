@echo off
rem LeafBody.h self-test (selftest\leafbody.cpp), 32-bit. The hook as it was (--old: blanks in the script's string) must fail.
setlocal
cd /d "%~dp0"
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
set "OUT=%TEMP%\megulit-leaf"
if not exist "%OUT%" mkdir "%OUT%"
call "%MEGULIT_VS%" -arch=x86 -host_arch=x64 -no_logo || exit /b 1
set "MH=%~dp0..\..\shared\minhook"
cl /nologo /O2 /EHsc /Oy- /std:c++17 /utf-8 /I"%MH%\include" leafbody.cpp "%MH%\src\hook.c" "%MH%\src\buffer.c" "%MH%\src\trampoline.c" "%MH%\src\hde\hde32.c" /Fe:"%OUT%\leaf32.exe" /Fo"%OUT%\\" /link user32.lib || exit /b 1
"%OUT%\leaf32.exe" || exit /b 1
"%OUT%\leaf32.exe" --old >"%OUT%\old.txt"
if not errorlevel 1 (echo FAIL the old hook passes & exit /b 1)
echo PASS the old hook puts blanks into the save
exit /b 0
