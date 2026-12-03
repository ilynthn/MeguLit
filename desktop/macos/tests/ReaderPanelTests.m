// SPDX-License-Identifier: GPL-3.0-or-later
#import "../ReaderPanel.h"
#import "../ReaderKeys.h"
#include <unistd.h>

static void require(BOOL result, NSString *reason) {
    if (!result) { NSLog(@"FAIL %@", reason); exit(1); }
}

static void settle(void) {
    [NSRunLoop.currentRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.35]];
}

int main(void) {
    @autoreleasepool {
        UInt32 key, modifiers;
        require(readerKey(@"Alt+T", &key, &modifiers) && key == kVK_ANSI_T && modifiers == optionKey,
            @"reader menu default was not mapped to Option-T");
        require(readerKey(@"Ctrl+Alt+9", &key, &modifiers) && key == kVK_ANSI_9 && modifiers == (controlKey|optionKey),
            @"custom reader shortcut ignored");
        require(!readerKey(@"A", &key, &modifiers) && !readerKey(@"MouseX1", &key, &modifiers),
            @"reserved ordinary game input");
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
        [NSApp finishLaunching];
        NSWindow *game = [[NSWindow alloc] initWithContentRect:NSMakeRect(160,180,440,220)
            styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
        game.releasedWhenClosed = NO;
        game.backgroundColor = NSColor.darkGrayColor;
        [game orderFrontRegardless];
        [NSApp activateIgnoringOtherApps:YES];
        settle();
        WKWebView *view = [[WKWebView alloc] initWithFrame:game.frame];
        [view loadHTMLString:@"<body style='background:transparent;color:white'>日本語のテスト</body>" baseURL:nil];
        require(!megulit_panel_bind((__bridge void *)view, getpid()+1, (unsigned)game.windowNumber), @"wrong owner accepted");
        MeguLitReaderPanel *reader = [[MeguLitReaderPanel alloc] initWithWebView:view owner:getpid() windowID:(unsigned)game.windowNumber];
        settle();
        [reader refresh];
        require(reader.panel.visible, @"fixture is not frontmost or has no visible panel");
        require(NSEqualRects(reader.panel.frame, game.frame), @"initial placement differs from game");
        require(!reader.panel.opaque && reader.panel.ignoresMouseEvents && !reader.panel.canBecomeKeyWindow, @"panel intercepts game input");
        [game setFrame:NSMakeRect(220,190,520,260) display:YES];
        settle();
        require(NSEqualRects(reader.panel.frame, game.frame), @"panel did not follow game");
        [game orderOut:nil];
        settle();
        require(!reader.panel.visible, @"panel remained after game disappeared");
        [reader close];
        [game close];
        puts("PASS transparent passive WKWebView follows the fixture and hides when the game leaves");
    }
    return 0;
}
