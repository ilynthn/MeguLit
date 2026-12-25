@echo off
rem draw.engineBody of Wolf RPG Editor, DxLib, LiveMaker, DDSystem, Light.vn, HorkEye, MED, QLIE, Silky's, a game of no known engine that rasterises character by character, PONScripter, rUGP, and a game that keeps its glyphs: the page and dialogue rules, the signatures, and the real detours on stand-ins; 32-bit as the engines
setlocal
cd /d "%~dp0"
if "%MEGULIT_VS%"=="" set "MEGULIT_VS=E:\Apps\build-tools\vs2022\Common7\Tools\VsDevCmd.bat"
set "OUT=%TEMP%\megulit-ownstream"
if not exist "%OUT%" mkdir "%OUT%"
call "%MEGULIT_VS%" -arch=x86 -host_arch=x64 -no_logo || exit /b 1
set "MH=%~dp0..\..\shared\minhook"
for %%T in (bodypage dxtext livemakerbody ddsystembody lightvntext horkeyebody medbody qliebody silkybody gdiglyphbody ponscripterbody rugpbody keptglyphs) do (
 cl /nologo /O2 /EHsc /Oy- /std:c++17 /utf-8 /I"%MH%\include" %%T.cpp "%MH%\src\hook.c" "%MH%\src\buffer.c" "%MH%\src\trampoline.c" "%MH%\src\hde\hde32.c" /Fe:"%OUT%\%%T.exe" /Fo"%OUT%\\" /link user32.lib gdi32.lib || exit /b 1
 "%OUT%\%%T.exe" || exit /b 1
)
rem a game that draws its characters anew, and one with a seed: KeptGlyphs.h stays out of both
for %%M in (redraw seeded) do "%OUT%\keptglyphs.exe" %%M || exit /b 1
rem the two that know no engine: the game is the other one's already
"%OUT%\gdiglyphbody.exe" second || exit /b 1
"%OUT%\gdiglyphbody.exe" numbers || exit /b 1
"%OUT%\keptglyphs.exe" second run || exit /b 1
