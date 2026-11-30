// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include <windows.h>

// Only the owning Unity update callback reads these two one-byte commands.
// Pipe order preserves both edges even when the player toggles twice between frames.
namespace UnityLineDisplay {
class Receiver {
  HANDLE pipe = INVALID_HANDLE_VALUE;
  bool connected = false;
  ULONGLONG announced = 0;
public:
  template<class Apply> void tick(const char *renderer, Apply apply) {
    if (pipe == INVALID_HANDLE_VALUE) {
      wchar_t name[96];
      swprintf_s(name, L"\\\\.\\pipe\\MeguLitLineDisplay-%lu", GetCurrentProcessId());
      pipe = CreateNamedPipeW(name, PIPE_ACCESS_DUPLEX | FILE_FLAG_FIRST_PIPE_INSTANCE,
        PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_NOWAIT | PIPE_REJECT_REMOTE_CLIENTS,
        1, 64, 256, 0, nullptr);
      if (pipe == INVALID_HANDLE_VALUE) return;
    }
    if (!connected) {
      if (ConnectNamedPipe(pipe, nullptr)) connected = true;
      else {
        auto error = GetLastError();
        connected = error == ERROR_PIPE_CONNECTED;
        if (error == ERROR_NO_DATA) DisconnectNamedPipe(pipe);
      }
      if (!connected) {
        auto now = GetTickCount64();
        if (!announced || now-announced >= 3000) {
          announced = now;
          Msg::Log("MeguLitLineDisplay ready %s", renderer);
        }
        return;
      }
    }
    unsigned char channel[64];
    DWORD count, available;
    bool live = PeekNamedPipe(pipe, nullptr, 0, nullptr, &available, nullptr) != FALSE;
    if (live && !available) return;
    if (live && ReadFile(pipe, channel, sizeof(channel), &count, nullptr)) {
      for (DWORD i=0; i<count; ++i) {
        if (channel[i]=='A' || channel[i]=='B') apply(channel[i]=='B');
        if (channel[i]=='R') {
          apply(false);
          DWORD written;
          WriteFile(pipe, "R", 1, &written, nullptr);
        }
      }
    } else {
      apply(false);
      DisconnectNamedPipe(pipe);
      connected = false;
      announced = 0;
    }
  }
  ~Receiver() { if (pipe != INVALID_HANDLE_VALUE) CloseHandle(pipe); }
};
}
