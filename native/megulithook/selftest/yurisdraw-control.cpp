// SPDX-License-Identifier: GPL-3.0-or-later
// Actual serialized transport files, read by the production reader without a game.
#include <windows.h>
#include <cstdio>
#include <string>
#include "siglusdraw-control-write.h"
namespace Msg{static void Log(const char *,...) {}}
#ifndef YURIS_HEADER
#define YURIS_HEADER "../YurisDraw.h"
#endif
#include YURIS_HEADER
static int Failures=0,Checks=0;
static void Check(bool ok,const char *s){Checks++;printf("%s %s\n",ok?"PASS":"FAIL",s);if(!ok)Failures++;}
static std::wstring ControlFile(){wchar_t tmp[MAX_PATH],file[MAX_PATH+64];GetTempPathW(MAX_PATH,tmp);std::wstring dir=std::wstring(tmp)+L"MeguLit";CreateDirectoryW(dir.c_str(),nullptr);dir+=L"\\draw";CreateDirectoryW(dir.c_str(),nullptr);swprintf_s(file,L"%s\\%lu.txt",dir.c_str(),GetCurrentProcessId());return file;}
static void Raw(const void *text,DWORD bytes){WriteControlFixture(ControlFile(),text,bytes);}
static void Control(const wchar_t *s){Raw(s,(DWORD)(wcslen(s)*2));}
int wmain(int argc,wchar_t **argv){
#ifdef YURIS_PERMISSION_FIXED
 InitializeCriticalSection(&YurisDraw::Lock);
#endif
 if(argc>1){HANDLE h=CreateFileW(argv[1],GENERIC_READ,FILE_SHARE_READ,nullptr,OPEN_EXISTING,0,nullptr);unsigned char b[16384];DWORD got=0;bool ok=h!=INVALID_HANDLE_VALUE&&ReadFile(h,b,sizeof b,&got,nullptr);if(h!=INVALID_HANDLE_VALUE)CloseHandle(h);Raw(b,got);Check(ok&&YurisDraw::RolesAsked(),"real JS KrkrTransport UTF16LE BOM authorizes production reader");}
 Control(L"\xfeff#cfg roles=1\r\n");
 HANDLE held=CreateFileW(ControlFile().c_str(),GENERIC_READ,FILE_SHARE_READ|FILE_SHARE_WRITE|FILE_SHARE_DELETE,nullptr,OPEN_EXISTING,0,nullptr);
 Check(held!=INVALID_HANDLE_VALUE,"fixture can retain the same shared read handle as the production watcher");
 HANDLE oldWriter=CreateFileW(ControlFile().c_str(),GENERIC_WRITE,0,nullptr,CREATE_ALWAYS,0,nullptr);DWORD oldWriterError=GetLastError();
 Check(oldWriter==INVALID_HANDLE_VALUE&&oldWriterError==ERROR_SHARING_VIOLATION,"old unchecked share-zero fixture writer cannot publish while a watcher read is open");
 if(oldWriter!=INVALID_HANDLE_VALUE)CloseHandle(oldWriter);if(held!=INVALID_HANDLE_VALUE)CloseHandle(held);
 Control(L"\xfeff#cfg roles=0\r\n");Check(!YurisDraw::RolesAsked(),"atomic fixture publishes the complete revoked control rather than claiming a failed direct write succeeded");
 const wchar_t *bad[]={L"#cfg roles=10\r\n",L"#cfg roles=0\r\n#cfg roles=1\r\n",L"body #cfg roles=1\r\n",L"#cfg roles=1",L"#cfg roles=1 roles=0\r\n",L"#cfg roles=1 roles=1\r\n",L"#cfgjunk roles=1\r\n",L"\x6323\x6766\x7220\x6c6f\x7365\x313d\x000a",L"#cfg roles=\r\n",L"#cfg xroles=1\r\n",L"#cfg roles roles=1\r\n",L"#cfg roles=1\tother=1\r\n",L"#cfg roles=1\r",L"\xfeff#cfg roles=1\x010a"};
 for(auto s:bad){Control(s);Check(!YurisDraw::RolesAsked(),"production reader rejects wrong/duplicate/body/truncated/malformed authorization");}
 Control(L"\xfeff#cfg roles=1 embed=0 zh=1\r\n本文\t译文\r\n");Check(YurisDraw::RolesAsked(),"BOM first line permits non-ASCII body data");
 Control(L"#cfg roles=1 embed=0\n");Check(YurisDraw::RolesAsked(),"BOM-less UTF16LE with complete LF line remains supported");
 std::wstring big=L"\xfeff#cfg roles=1 "+std::wstring(9000,L' ')+L"\r\n";Control(big.c_str());Check(!YurisDraw::RolesAsked(),"bounded read cannot authorize an incomplete first line");
 const char rawAscii[]="#cfg roles=1\n";Raw(rawAscii,sizeof rawAscii-1);Check(!YurisDraw::RolesAsked(),"raw ASCII cannot impersonate UTF16LE cfg");
 const unsigned char odd[]={0xff,0xfe,'#',0,'c',0,'f',0,'g',0,' ',0,'r',0,'o',0,'l',0,'e',0,'s',0,'=',0,'1',0,'\n'};Raw(odd,sizeof odd);Check(!YurisDraw::RolesAsked(),"odd-byte incomplete UTF16 newline cannot authorize");
 Control(L"\xfeff#cfg roles=1\r\n");Check(YurisDraw::RolesAsked(),"reader recovers after malformed input");HANDLE locked=CreateFileW(ControlFile().c_str(),GENERIC_READ,0,nullptr,OPEN_EXISTING,0,nullptr);Check(locked!=INVALID_HANDLE_VALUE&&!YurisDraw::RolesAsked(),"unreadable control rejects prior permission");if(locked!=INVALID_HANDLE_VALUE)CloseHandle(locked);
 Check(YurisDraw::RolesAsked(),"reader recovers when file becomes readable");
 wchar_t oldTmp[32768]={},missing[32768];DWORD n=GetEnvironmentVariableW(L"TMP",oldTmp,32768);swprintf_s(missing,L"H:\\MeguLit-Work\\tmp\\yuris-missing-%lu\\",GetCurrentProcessId());SetEnvironmentVariableW(L"TMP",missing);Check(!YurisDraw::RolesAsked(),"missing control path rejects prior permission");SetEnvironmentVariableW(L"TMP",n?oldTmp:nullptr);
 /* the message stream's hide (draw.yurisMessage): its own token on the same complete first line, never roles=1 */
 Control(L"\xfeff#cfg roles=0 embed=0 zh=1 yurisMessage=1\r\n");Check(YurisDraw::HideAsked(),"yurisMessage=1 asks for the glyph loop hook of the hide");
 Control(L"\xfeff#cfg roles=1 embed=0 zh=1\r\n");Check(!YurisDraw::HideAsked(),"roles=1 alone does not ask for the hide");
 Control(L"#cfg roles=0 yurisBacklog=1\r\n");Check(YurisDraw::HideAsked(),"standalone backlog grant requests the same glyph loop");
 Control(L"#cfg roles=0 yurisLogHide=1\r\n");Check(!YurisDraw::HideAsked(),"hide alone grants no role");
 const wchar_t *badHide[]={L"#cfg yurisMessage=0\r\n",L"#cfg yurisMessage=10\r\n",L"#cfg yurisMessage=1 yurisMessage=1\r\n",L"#cfg yurisMessage=1",L"body\r\n#cfg yurisMessage=1\r\n"};
 for(auto s:badHide){YurisDraw::HideWanted=1;Control(s);Check(!YurisDraw::HideAsked()&&!YurisDraw::HideWanted,"the hide: wrong/duplicate/truncated/body token is refused and the request dropped");}
 printf("YU-RIS production control: %d checks, %d failures\n",Checks,Failures);return Failures;
}
