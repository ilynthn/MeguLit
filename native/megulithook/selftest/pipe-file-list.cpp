// SPDX-License-Identifier: GPL-3.0-or-later
// Exercise the production handshake, without loading a game or a hook DLL.
#include <windows.h>
#include <climits>
#include <filesystem>
#include <iostream>
#include <map>
#include <string>
#include <vector>

static std::vector<std::wstring> checkFileHelperVector;
static WORD LUNA_VERSION[4]{};
static GUID compatible_sig{};
static bool prepared;
namespace rpc {
enum class Id { RequestI18N, NotifyPreparedOK };
template<Id id, class... Args> void call(HANDLE, Args...) {
    if (id == Id::NotifyPreparedOK) prepared = true;
}
}
struct Key { const char *raw() const { return ""; } };
struct Strings {
    std::map<int, Key> keys;
    auto &get_hook() { return keys; }
} TR;
static void ParseCommand(HANDLE, bool &) {}

struct ReadPastEnd {};
static bool endSeen, messages;
static int reads, zeroRead;
static BOOL observeRead(HANDLE pipe, void *data, DWORD size, DWORD *count, OVERLAPPED *overlapped) {
    if (messages) return ReadFile(pipe, data, size, count, overlapped);
    // Stop a broken implementation on its very next read instead of exhausting memory.
    if (endSeen) throw ReadPastEnd{};
    if (++reads == zeroRead) {
        endSeen = true;
        *count = 0;
        return TRUE;
    }
    const BOOL ok = ReadFile(pipe, data, size, count, overlapped);
    endSeen = !ok || *count != size;
    return ok;
}
#define ReadFile observeRead
#include "handshake.inc"
#undef ReadFile

static bool replay(const char *name, const std::vector<std::wstring> &complete,
                   const std::string &tail, bool valid, int emptyAt = 0) {
    HANDLE input, writer;
    if (!CreatePipe(&input, &writer, nullptr, 0)) return false;
    HANDLE sink = CreateFileW(L"NUL", GENERIC_WRITE, 0, nullptr, OPEN_EXISTING, 0, nullptr);
    if (sink == INVALID_HANDLE_VALUE) return false;
    DWORD count;
    for (auto &file : complete) {
        int size = static_cast<int>(file.size());
        WriteFile(writer, &size, sizeof(size), &count, nullptr);
        WriteFile(writer, file.data(), size * sizeof(wchar_t), &count, nullptr);
    }
    if (!tail.empty()) WriteFile(writer, tail.data(), static_cast<DWORD>(tail.size()), &count, nullptr);
    CloseHandle(writer);
    prepared = endSeen = false;
    reads = 0;
    zeroRead = emptyAt;
    bool running = true, extraRead = false;
    const auto previous = checkFileHelperVector;
    try { CommunicationInitialize(input, sink, running); }
    catch (ReadPastEnd &) { extraRead = true; }
    CloseHandle(input);
    CloseHandle(sink);
    const bool ok = !extraRead && running == valid && prepared == valid &&
        checkFileHelperVector == (valid ? complete : previous);
    if (!ok) std::cerr << name << " extraRead=" << extraRead << " running=" << running
                       << " ready=" << prepared << " files=" << checkFileHelperVector.size() << '\n';
    return ok;
}

// The host over a real message pipe. A file it has no name for from the game's folder (behind a link to another drive) is a length of 0 and an empty message.
static bool replayMessages(const char *name, const std::vector<std::wstring> &files, const std::vector<std::wstring> &expected) {
    const std::wstring pipe = L"\\\\.\\pipe\\megulit-file-list-" + std::to_wstring(GetCurrentProcessId());
    HANDLE writer = CreateNamedPipeW(pipe.c_str(), PIPE_ACCESS_OUTBOUND, PIPE_TYPE_MESSAGE, 1, 65536, 0, 0, nullptr);
    HANDLE input = CreateFileW(pipe.c_str(), GENERIC_READ | FILE_WRITE_ATTRIBUTES, 0, nullptr, OPEN_EXISTING, 0, nullptr);
    HANDLE sink = CreateFileW(L"NUL", GENERIC_WRITE, 0, nullptr, OPEN_EXISTING, 0, nullptr);
    if (writer == INVALID_HANDLE_VALUE || input == INVALID_HANDLE_VALUE || sink == INVALID_HANDLE_VALUE) return false;
    DWORD mode = PIPE_READMODE_MESSAGE, count;
    SetNamedPipeHandleState(input, &mode, nullptr, nullptr);
    int size;
    for (auto &file : files) {
        size = static_cast<int>(file.size());
        WriteFile(writer, &size, sizeof(size), &count, nullptr);
        WriteFile(writer, file.data(), size * sizeof(wchar_t), &count, nullptr);
    }
    size = -1;
    WriteFile(writer, &size, sizeof(size), &count, nullptr);
    prepared = false;
    messages = true;
    bool running = true;
    CommunicationInitialize(input, sink, running);
    messages = false;
    for (HANDLE h : {writer, input, sink}) CloseHandle(h);
    const bool ok = running && prepared && checkFileHelperVector == expected;
    if (!ok) std::cerr << name << " running=" << running << " ready=" << prepared << " files=" << checkFileHelperVector.size() << '\n';
    return ok;
}

int main() {
    auto word = [](int n) { return std::string(reinterpret_cast<const char *>(&n), sizeof(n)); };
    const std::vector<std::wstring> files{L"Gameexe.dat", L"data\\台詞.pck"};
    bool ok = replay("first connection", files, word(-1), true);
    ok &= replay("closed before length", {}, {}, false);
    ok &= replay("partial length", files, word(5).substr(0,2), false);
    ok &= replay("closed before file", files, word(5), false);
    ok &= replay("partial file", files, word(5) + std::string("a\0",2), false);
    ok &= replay("closed before terminator", files, {}, false);
    ok &= replay("empty length read", files, word(-1), false, 1);
    ok &= replay("empty file read", files, word(-1), false, 2);
    ok &= replay("zero length", {}, word(0) + word(-1), false);
    ok &= replay("invalid path length", {}, word(32768), false);
    ok &= replay("reconnect", {L"new.pck"}, word(-1), true);
    ok &= replay("empty directory", {}, word(-1), true);
    ok &= replayMessages("files behind a link to another drive", {L"game.exe", L"", L"", L"BepInEx\\core"}, {L"game.exe", L"BepInEx\\core"});
    if (ok) std::cout << "No incomplete file list or ready signal. Reconnect sees only the new files.\n";
    return ok ? 0 : 1;
}
