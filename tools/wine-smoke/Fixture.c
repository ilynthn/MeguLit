// SPDX-License-Identifier: GPL-3.0-or-later
// A window which binds the existing, read-only reader to itself in a disposable Wine prefix.
#define UNICODE
#define _UNICODE
#define WIN32_LEAN_AND_MEAN
#include <winsock2.h>
#include <windows.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <wchar.h>

static const wchar_t *pages[] = { L"今日は図書館へ行きます。", L"明日は海に出かけます。" };
static unsigned page;

static LRESULT CALLBACK paint(HWND window, UINT message, WPARAM wparam, LPARAM lparam) {
    if (message == WM_PAINT) {
        PAINTSTRUCT ps;
        HDC dc = BeginPaint(window, &ps);
        TextOutW(dc, 12, 12, pages[page], lstrlenW(pages[page]));
        EndPaint(window, &ps);
        return 0;
    }
    return DefWindowProcW(window, message, wparam, lparam);
}

// Only this fixture's own identity can be passed to HookBridge. The two fixtures
// live in separate directories and have the same basename.
static BOOL start_reader(HWND window, PROCESS_INFORMATION *reader) {
    FILETIME created, exited, kernel, user;
    if (!GetProcessTimes(GetCurrentProcess(), &created, &exited, &kernel, &user)) return FALSE;
    ULARGE_INTEGER birth;
    birth.HighPart = created.dwHighDateTime;
    birth.LowPart = created.dwLowDateTime;
    const unsigned long long ticks = birth.QuadPart + 504911232000000000ULL;
    wchar_t args[256];
    swprintf(args, 256, L"HookBridge.exe %lu %llu WineReaderFixture %llu --read-only",
             GetCurrentProcessId(), (unsigned long long)(uintptr_t)window, ticks);
    STARTUPINFOW si = {0};
    si.cb = sizeof(si);
    si.dwFlags = STARTF_USESTDHANDLES;
    si.hStdInput = GetStdHandle(STD_INPUT_HANDLE);
    si.hStdOutput = GetStdHandle(STD_OUTPUT_HANDLE);
    si.hStdError = GetStdHandle(STD_ERROR_HANDLE);
    return CreateProcessW(L"native\\HookBridge.exe", args, NULL, NULL, TRUE, 0, NULL, NULL, &si, reader);
}

static SOCKET connect_host(int port) {
    struct sockaddr_in addr = {0};
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    addr.sin_port = htons((u_short)port);
    SOCKET peer = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (peer != INVALID_SOCKET && connect(peer, (const struct sockaddr *)&addr, sizeof(addr)) == SOCKET_ERROR) {
        closesocket(peer);
        return INVALID_SOCKET;
    }
    return peer;
}

int main(int argc, char **argv) {
    if (argc != 2) return 2;
    int port = atoi(argv[1]);
    if (port < 1 || port > 65535) return 2;
    WSADATA winsock;
    if (WSAStartup(MAKEWORD(2, 2), &winsock)) return 3;
    SOCKET peer = connect_host(port);
    if (peer == INVALID_SOCKET) return 4;
    const char *hello = sizeof(void*) == 4 ? "PE32\n" : "PE32+\n";
    if (send(peer, hello, (int)strlen(hello), 0) != (int)strlen(hello)) return 5;
    WNDCLASSW cls = {0};
    cls.hInstance = GetModuleHandleW(NULL);
    cls.lpfnWndProc = paint;
    cls.lpszClassName = L"WineReaderFixture";
    if (!RegisterClassW(&cls)) return 6;
    HWND window = CreateWindowW(cls.lpszClassName, L"Wine reader fixture", WS_OVERLAPPEDWINDOW,
        0, 0, 400, 180, NULL, NULL, cls.hInstance, NULL);
    if (!window) return 7;
    ShowWindow(window, SW_SHOW);
    PROCESS_INFORMATION reader = {0};
    if (!start_reader(window, &reader)) return 8;
    CloseHandle(reader.hThread);
    u_long nonblocking = 1;
    if (ioctlsocket(peer, FIONBIO, &nonblocking)) return 9;
    DWORD started = GetTickCount();
    int result = 10;
    while (GetTickCount() - started < 100000) {
        MSG msg;
        while (PeekMessageW(&msg, NULL, 0, 0, PM_REMOVE)) DispatchMessageW(&msg);
        char action;
        int n = recv(peer, &action, 1, 0);
        if (n == 0 || (n == SOCKET_ERROR && WSAGetLastError() != WSAEWOULDBLOCK)) break;
        if (n == 1 && action == '2') page = 1;
        if (n == 1 && action == 'Q') { result = 0; break; }
        if (WaitForSingleObject(reader.hProcess, 0) == WAIT_OBJECT_0) break;
        InvalidateRect(window, NULL, FALSE);
        UpdateWindow(window);
        Sleep(350);
    }
    DestroyWindow(window);
    CloseHandle(reader.hProcess);
    closesocket(peer);
    WSACleanup();
    return result;
}
