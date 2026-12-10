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
#ifdef MEGULIT_WINDOW_TEST
void fixture_hide(BOOL enabled, const wchar_t *line);
int fixture_paint(HDC display, const wchar_t *line);
static int last_ink = -1;
#endif

static LRESULT CALLBACK paint(HWND window, UINT message, WPARAM wparam, LPARAM lparam) {
    if (message == WM_PAINT) {
        PAINTSTRUCT ps;
        HDC dc = BeginPaint(window, &ps);
#ifdef MEGULIT_WINDOW_TEST
        last_ink = fixture_paint(dc, pages[page]);
#else
        TextOutW(dc, 12, 12, pages[page], lstrlenW(pages[page]));
#endif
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
#ifdef MEGULIT_WINDOW_TEST
    if (argc == 2 && strcmp(argv[1], "--check-pixels") == 0) {
        HDC dc = CreateCompatibleDC(NULL);
        if (!dc) return 11;
        int original = fixture_paint(dc, pages[0]);
        fixture_hide(TRUE, pages[0]);
        int hidden = fixture_paint(dc, pages[0]);
        fixture_hide(FALSE, pages[0]);
        int restored = fixture_paint(dc, pages[0]);
        DeleteDC(dc);
        printf("dialogue pixels: %d -> %d -> %d\n", original, hidden, restored);
        return original > 0 && hidden == 0 && restored == original ? 0 : 12;
    }
#endif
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
#ifndef MEGULIT_WINDOW_TEST
    PROCESS_INFORMATION reader = {0};
    if (!start_reader(window, &reader)) return 8;
    CloseHandle(reader.hThread);
#endif
    u_long nonblocking = 1;
    if (ioctlsocket(peer, FIONBIO, &nonblocking)) return 9;
    DWORD started = GetTickCount();
    int result = 10;
#ifdef MEGULIT_WINDOW_TEST
    const DWORD limit = 180000;
#else
    const DWORD limit = 100000;
#endif
    while (GetTickCount() - started < limit) {
        MSG msg;
        while (PeekMessageW(&msg, NULL, 0, 0, PM_REMOVE)) DispatchMessageW(&msg);
        char action;
        int n = recv(peer, &action, 1, 0);
        if (n == 0 || (n == SOCKET_ERROR && WSAGetLastError() != WSAEWOULDBLOCK)) break;
        if (n == 1 && action == '2') {
#ifdef MEGULIT_WINDOW_TEST
            // Replay the two pages in one paint burst after the host has moved
            // the window. Each redraw goes through the real TextOutW hook.
            for (int i = 0; i < 5; ++i) {
                if (i == 2) page = 1;
                InvalidateRect(window, NULL, FALSE);
                UpdateWindow(window);
            }
#else
            page = 1;
#endif
        }
        if (n == 1 && action == 'Q') { result = 0; break; }
#ifdef MEGULIT_WINDOW_TEST
        if (n == 1 && action == 'P') SetForegroundWindow(window);
        if (n == 1 && action == 'M') {
            RECT bounds;
            if (!GetWindowRect(window, &bounds) ||
                !SetWindowPos(window, NULL, bounds.left + 72, bounds.top + 48, 0, 0,
                    SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOZORDER) ||
                send(peer, "M\n", 2, 0) != 2) break;
        }
        if (n == 1 && (action == 'H' || action == 'R')) fixture_hide(action == 'H', pages[page]);
#else
        if (WaitForSingleObject(reader.hProcess, 0) == WAIT_OBJECT_0) break;
#endif
        InvalidateRect(window, NULL, FALSE);
        UpdateWindow(window);
#ifdef MEGULIT_WINDOW_TEST
        if (n == 1 && (action == 'H' || action == 'R' || action == 'P')) {
            char result_line[64];
            int size = snprintf(result_line, sizeof(result_line), "%c %d\n", action, last_ink);
            if (send(peer, result_line, size, 0) != size) break;
        }
#endif
        Sleep(350);
    }
    DestroyWindow(window);
#ifndef MEGULIT_WINDOW_TEST
    CloseHandle(reader.hProcess);
#endif
    closesocket(peer);
    WSACleanup();
    return result;
}
