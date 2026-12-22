@echo off
rem Builds MeguLitKrkr32.dll, MeguLitKrkr32Std.dll (KiriKiri 2 before 2.25: the same source with the stdcall engine
rem interface) and MeguLitKrkr64.dll into native\ (see KrkrText.cpp). The SDK stub (sdk\tp_stub.*) is the
rem KiriKiri 2 one; every SDK call goes through the engine's own exports, so the same source serves 64-bit KiriKiri Z.
rem Toolchains: MEGULIT_VS_X86 (setup_x86.bat) and MEGULIT_VS (VsDevCmd.bat, x64).
setlocal
cd /d "%~dp0"
if "%MEGULIT_VS_X86%"=="" set "MEGULIT_VS_X86=E:\Apps\work\euphoria-test-build\toolchain\msvc\setup_x86.bat"
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
if not exist "%MEGULIT_VS_X86%" set "MEGULIT_VS_X86=%~dp0..\vsx86.cmd"
set FLAGS=/nologo /O2 /MT /EHsc /LD /W3 /wd4828 /utf-8 /DUNICODE /D_UNICODE /DWIN32_LEAN_AND_MEAN /FIwindows.h /FIobjidl.h
if not exist obj32 mkdir obj32
if not exist obj32std mkdir obj32std
if not exist obj64 mkdir obj64
set SOURCES=KrkrText.cpp sdk\tp_stub.cpp KrkrWheel.cpp ..\shared\minhook\src\hook.c ..\shared\minhook\src\buffer.c ..\shared\minhook\src\trampoline.c ..\shared\minhook\src\hde\hde32.c ..\shared\minhook\src\hde\hde64.c
cmd /c "call "%MEGULIT_VS_X86%" >nul && cl %FLAGS% /Foobj32\ %SOURCES% /Fe:..\MeguLitKrkr32.dll /link user32.lib dxguid.lib" || exit /b 1
cmd /c "call "%MEGULIT_VS_X86%" >nul && cl %FLAGS% /DTJS_INTF_METHOD=__stdcall /DMEGULIT_KRKR_STDCALL /Foobj32std\ %SOURCES% /Fe:..\MeguLitKrkr32Std.dll /link user32.lib dxguid.lib" || exit /b 1
cmd /c "call "%MEGULIT_VS%" -arch=x64 -host_arch=x64 -no_logo >nul && cl %FLAGS% /Foobj64\ %SOURCES% /Fe:..\MeguLitKrkr64.dll /link user32.lib dxguid.lib" || exit /b 1
del /q ..\MeguLitKrkr32.exp ..\MeguLitKrkr32.lib ..\MeguLitKrkr32Std.exp ..\MeguLitKrkr32Std.lib ..\MeguLitKrkr64.exp ..\MeguLitKrkr64.lib 2>nul
endlocal
