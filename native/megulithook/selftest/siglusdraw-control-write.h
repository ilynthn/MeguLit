/* SPDX-License-Identifier: GPL-3.0-or-later */
#pragma once
#include <windows.h>
#include <cstdio>
#include <string>
/* Match KrkrTransport: write a complete sibling file and replace, so the watcher
   can retain its read handle without conflicting with a share-zero writer */
static void WriteControlFixture(const std::wstring &file,const void *bytes,DWORD size){
 const std::wstring pending=file+L".fixture-pending";
 HANDLE h=CreateFileW(pending.c_str(),GENERIC_WRITE,0,nullptr,CREATE_ALWAYS,0,nullptr);
 if(h==INVALID_HANDLE_VALUE){printf("FAIL control fixture open: %lu\n",GetLastError());ExitProcess(77);}
 DWORD written=0;BOOL ok=WriteFile(h,bytes,size,&written,nullptr);DWORD error=GetLastError();
 if(ok&&written==size){ok=FlushFileBuffers(h);error=GetLastError();}CloseHandle(h);
 if(!ok||written!=size){printf("FAIL control fixture write: %lu %lu/%lu\n",error,written,size);ExitProcess(77);}
 /* MoveFileExW is refused (5) in the moment the watcher has the old file open, share-delete or not. The POSIX rename replaces it under the reader */
 struct {DWORD flags;HANDLE root;DWORD bytes;wchar_t name[MAX_PATH*2];} to{0x1|0x2,nullptr,(DWORD)(file.size()*sizeof(wchar_t)),{}}; // FILE_RENAME_FLAG_REPLACE_IF_EXISTS | FILE_RENAME_FLAG_POSIX_SEMANTICS
 wcscpy_s(to.name,file.c_str());h=CreateFileW(pending.c_str(),DELETE,7,nullptr,OPEN_EXISTING,0,nullptr);
 if(h==INVALID_HANDLE_VALUE||!SetFileInformationByHandle(h,(FILE_INFO_BY_HANDLE_CLASS)22 /* FileRenameInfoEx */,&to,sizeof to)){
  printf("FAIL control fixture replace: %lu\n",GetLastError());ExitProcess(77);
 }
 CloseHandle(h);
}
