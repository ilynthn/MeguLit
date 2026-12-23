@echo off
rem NScripter text routine (NScripterTextSig.h): the signature on the fixture windows, the text piece grammar and the
rem control file, as a 32-bit and as a 64-bit program (the header is pure bytes; the hooks themselves are x86 only).
setlocal
cd /d "%~dp0"
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
set "OUT=%TEMP%\megulit-nscripter"
if not exist "%OUT%" mkdir "%OUT%"
call "%MEGULIT_VS%" -arch=x86 -host_arch=x64 -no_logo >nul || exit /b 1
cl /nologo /O2 /EHsc /std:c++17 /utf-8 nscriptertext.cpp /Fe:"%OUT%\sig32.exe" /Fo"%OUT%\\" >nul || exit /b 1
"%OUT%\sig32.exe" || exit /b 1
cl /nologo /O2 /EHsc /std:c++17 /utf-8 nscriptergame.cpp /Fe:"%OUT%\game32.exe" /Fo"%OUT%\\" user32.lib gdi32.lib || exit /b 1
"%OUT%\game32.exe" || exit /b 1
call "%MEGULIT_VS%" -arch=x64 -host_arch=x64 -no_logo >nul || exit /b 1
cl /nologo /O2 /EHsc /std:c++17 /utf-8 nscriptertext.cpp /Fe:"%OUT%\sig64.exe" /Fo"%OUT%\\" >nul || exit /b 1
"%OUT%\sig64.exe" || exit /b 1
