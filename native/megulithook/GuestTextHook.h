// SPDX-License-Identifier: GPL-3.0-or-later
// MeguLit 2026-12-08: the LunaHook side of GuestText.h, shared by the emulator engine files (YuzuEngine.cpp, PpssppEngine.cpp,
// Vita3kEngine.cpp, Pcsx2Engine.cpp). Included once, inside the engine file's anonymous namespace, after its `emfunctionhooks`
// (the table of hooks by guest address, filled once at attach). The engine file defines the three functions declared below.
// A hook armed with GuestArm reads its string through GuestRead, keeps the line it sent in GuestFilter (after the table's own
// filter) and takes the bridge's blanked answer in GuestEmbed. A string GuestText.h does not follow (longer than MaxBytes, not
// mapped) is read exactly as the hook read it before and its answer is never written.
// What was blanked gets its text back when the bridge switches the stream off (hide off: GuestWatch) and when MeguLit goes away
// (GuestBeforeDetach, called from main.cc through the engine file).

// The host address the hook reads by default (argument + padding).
uintptr_t GuestPointer(hook_context *context, HookParam *hp);
// Where this hook's string is right now. False: none, or one GuestText.h does not follow.
bool GuestLocate(hook_context *context, HookParam *hp, MeguLitGuest::Span &s);
// A second string the same call draws beside `line` and no stream reads (a speaker name). False: this hook has none.
bool GuestBeside(hook_context *context, HookParam *hp, const MeguLitGuest::Span &line, MeguLitGuest::Span &beside);

MeguLitGuest::Session guestText;
// streams that hold a blanked line -> the bridge's stream (texthook.cc sets MeguLitEmbedTp right before an embed function runs)
std::mutex guestStreamLock;
std::unordered_map<uint64_t, ThreadParam> guestStreams;
volatile LONG guestWatching = 0;

MeguLitGuest::Codec GuestCodec(uint64_t type)
{
    return (type & CODEC_UTF16) ? MeguLitGuest::Utf16 : (type & CODEC_UTF32) ? MeguLitGuest::Utf32
                                                    : (type & CODEC_UTF8)    ? MeguLitGuest::Utf8
                                                                             : MeguLitGuest::Sjis;
}
// A table row LunaHook reads with its default reader: one whole zero-terminated string at an argument (+ padding), no split, no
// indirection, not a character and not a polled address. Rows with a reader function of their own stay read-only unless the
// engine file knows that reader.
bool GuestDirect(uint64_t type, bool reader)
{
    return !reader && !(type & ~(uint64_t)(CODEC_UTF16 | CODEC_UTF8 | CODEC_UTF32 | FULL_STRING | USING_STRING));
}
// The speaker's name of a call that draws name and line together goes out on a stream of its own (the same hook, this split
// value), right before the line: the reader host takes a short name on a side stream as the speaker of the line that follows
// (core/hook-native.cjs noteAuxName), so the name the hook hides is not lost. The stream is read-only: the string is blanked
// with the line, not by an answer of its own.
const uintptr_t GuestNameSplit = 0x4E414D45; // "NAME"
void GuestSendName(HookParam *hp, const MeguLitGuest::Bytes &name)
{
    if (name.empty() || name.size() > 256)
        return;
    std::vector<BYTE> raw(TEXT_BUFFER_PREFIX + sizeof(TextOutput_T) + name.size());
    auto out = (TextOutput_T *)(raw.data() + TEXT_BUFFER_PREFIX);
    memcpy(out->data, name.data(), name.size());
    out->type = hp->type & ~(uint64_t)EMBED_ABLE;
    TextOutput(ThreadParam{GetCurrentProcessId(), hp->address, 0, GuestNameSplit}, *hp, out, (int)name.size());
}
// One stream: the hook, and the split value its reader set (a text component of a shared setter)
uint64_t GuestStream(HookParam *hp, uintptr_t split)
{
    return ((uint64_t)hp->emu_addr << 32) ^ (uint64_t)split;
}
// A call of a stream the bridge has not switched to write-back (core/profiles source.emulatorGuestWrite off, hide off, another
// stream selected): the row's own reader and filter only, exactly what the hook did before it was armed. Set by GuestRead for the
// GuestFilter of the same call (same thread).
thread_local bool guestPlain = false;
void GuestPlainRead(hook_context *context, HookParam *hp, TextBuffer *buffer, uintptr_t *split)
{
    auto row = emfunctionhooks.find(hp->emu_addr);
    if (row != emfunctionhooks.end() && row->second.hookfunc)
    {
        row->second.hookfunc(context, hp, buffer, split);
        return;
    }
    auto p = GuestPointer(context, hp);
    if (p)
        buffer->from(p, MeguLitGuest::Length((const uint8_t *)p, GuestCodec(hp->type), TEXT_BUFFER_SIZE));
}
void GuestRead(hook_context *context, HookParam *hp, TextBuffer *buffer, uintptr_t *split)
{
    MeguLitGuest::Span s;
    MeguLitGuest::Bytes text;
    DWORD thread = GetCurrentThreadId();
    // the stream is the one LunaHook makes for this call (emulator hooks have no context): {pid, address, 0, split}
    guestPlain = !check_embed_able(ThreadParam{GetCurrentProcessId(), hp->address, 0, *split});
    if (guestPlain)
    {
        guestText.Forget(thread);
        GuestPlainRead(context, hp, buffer, split);
        return;
    }
    if (GuestLocate(context, hp, s) && guestText.Read(thread, hp->emu_addr, GuestStream(hp, *split), s, text))
    {
        MeguLitGuest::Span beside;
        MeguLitGuest::Bytes name;
        if (GuestBeside(context, hp, s, beside) && guestText.Beside(thread, hp->emu_addr, beside, &name))
            GuestSendName(hp, name);
        buffer->from(text.data(), text.size());
        return;
    }
    guestText.Forget(thread);
    GuestPlainRead(context, hp, buffer, split);
}
void GuestFilter(TextBuffer *buffer, HookParam *hp)
{
    auto row = emfunctionhooks.find(hp->emu_addr);
    if (guestPlain)
    {
        if (row != emfunctionhooks.end() && row->second.filterfun)
            row->second.filterfun(buffer, hp);
        return;
    }
    if (row != emfunctionhooks.end() && row->second.filterfun)
    {
        row->second.filterfun(buffer, hp);
        if (buffer->size <= 0)
        {
            guestText.Dropped(GetCurrentThreadId(), hp->emu_addr);
            return;
        }
    }
    if (!guestText.Sent(GetCurrentThreadId(), hp->emu_addr, MeguLitGuest::Wide(buffer->data, buffer->size, GuestCodec(hp->type))))
        buffer->size = 0;
}
// hide switched off: the bridge switches the stream off, and what the stream blanked gets its text back
DWORD WINAPI GuestWatch(void *)
{
    for (;;)
    {
        Sleep(250);
        std::vector<uint64_t> off;
        {
            std::lock_guard<std::mutex> g(guestStreamLock);
            for (auto &stream : guestStreams)
                if (!check_embed_able(stream.second))
                    off.push_back(stream.first);
            for (auto key : off)
                guestStreams.erase(key);
        }
        size_t back = 0;
        for (auto key : off)
            back += guestText.Restore(key);
        if (back)
            Msg::Log("MeguLit_GUEST original text given back to %u string(s): hide switched off", (unsigned)back);
    }
}
void GuestEmbed(hook_context *context, TextBuffer buffer, HookParam *hp)
{
    const uint64_t none = ~0ull;
    uint64_t held = none;
#ifdef MEGULIT_GUEST_PLACED
    TalkBeforeAnswer(context, hp);
#endif
    guestText.Answer(GetCurrentThreadId(), hp->emu_addr, MeguLitGuest::Wide(buffer.data, buffer.size, GuestCodec(hp->type)), &held);
    if (held == none)
        return;
#ifdef MEGULIT_GUEST_PLACED
    MEGULIT_GUEST_PLACED(hp);
#endif
    {
        std::lock_guard<std::mutex> g(guestStreamLock);
        guestStreams[held] = MeguLitEmbedTp;
    }
    if (!InterlockedExchange(&guestWatching, 1))
    {
        if (HANDLE watch = CreateThread(nullptr, 0, GuestWatch, nullptr, 0, nullptr))
            CloseHandle(watch);
        Msg::Log("MeguLit_GUEST writes the blanked line into the guest string (%s)", hp->name);
    }
}
// MeguLit is going away (main.cc, before the hooks are removed): every blanked string gets its text back
void GuestBeforeDetach()
{
    {
        std::lock_guard<std::mutex> g(guestStreamLock);
        guestStreams.clear();
    }
    if (size_t back = guestText.RestoreAll())
        Msg::Log("MeguLit_GUEST original text given back to %u string(s): MeguLit went away", (unsigned)back);
}
// Makes a hook about to be created a write-back stream. The answer comes back in the hook's own encoding: LunaHook encodes it
// with HookParam::codepage, which the emulator files set to 932 for every hook, UTF-8 ones too.
void GuestArm(HookParam &hp)
{
    hp.type |= EMBED_ABLE;
    hp.text_fun = GuestRead;
    hp.filter_fun = GuestFilter;
    hp.embed_fun = GuestEmbed;
    if (hp.type & CODEC_UTF8)
        hp.codepage = CP_UTF8;
}
