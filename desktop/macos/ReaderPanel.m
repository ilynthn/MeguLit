// SPDX-License-Identifier: GPL-3.0-or-later
#import "ReaderPanel.h"

@interface MeguLitPassivePanel : NSPanel
@end

// The developer shell binds a window selected from the user's Wine session.
// Keep the Tauri webview as the content owner for IPC and restore it on detach.
static MeguLitReaderPanel *activeReader;

bool megulit_panel_pick(void *web, const char *lang) {
    NSString *language = [NSString stringWithUTF8String:lang];
    bool ja = [language isEqualToString:@"ja"], en = [language isEqualToString:@"en"];
    NSArray *rows = CFBridgingRelease(CGWindowListCopyWindowInfo(
        kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements, kCGNullWindowID));
    NSPopUpButton *choices = [[NSPopUpButton alloc] initWithFrame:NSMakeRect(0, 0, 360, 26) pullsDown:NO];
    for (NSDictionary *row in rows) {
        int pid = [row[(__bridge NSString *)kCGWindowOwnerPID] intValue];
        if (pid <= 0 || pid == NSProcessInfo.processInfo.processIdentifier ||
            [row[(__bridge NSString *)kCGWindowLayer] intValue] != 0) continue;
        NSString *app = row[(__bridge NSString *)kCGWindowOwnerName] ?: @"";
        NSString *title = row[(__bridge NSString *)kCGWindowName] ?: @"";
        NSNumber *wid = row[(__bridge NSString *)kCGWindowNumber];
        NSString *label = [NSString stringWithFormat:@"%@ · %@ (#%@)",app,title,wid];
        [choices addItemWithTitle:label];
        choices.lastItem.representedObject = row;
    }
    NSAlert *alert = [NSAlert new];
    alert.messageText = ja ? @"Wine ゲームのウィンドウを選択" : en ? @"Select the Wine game window" : @"选择 Wine 游戏窗口";
    alert.accessoryView = choices;
    NSButton *bind = [alert addButtonWithTitle:ja ? @"選択" : en ? @"Select" : @"选择"];
    bind.enabled = choices.numberOfItems > 0;
    [alert addButtonWithTitle:ja ? @"キャンセル" : en ? @"Cancel" : @"取消"];
    if ([alert runModal] != NSAlertFirstButtonReturn) return false;
    NSDictionary *row = choices.selectedItem.representedObject;
    return megulit_panel_bind(web, [row[(__bridge NSString *)kCGWindowOwnerPID] intValue],
                              [row[(__bridge NSString *)kCGWindowNumber] unsignedIntValue]);
}

bool megulit_panel_bind(void *web, int owner, unsigned int target) {
    if (!NSThread.isMainThread || !web || owner <= 0 || target == 0) return false;
    [activeReader close];
    activeReader = nil;
    NSArray *rows = CFBridgingRelease(CGWindowListCopyWindowInfo(kCGWindowListOptionIncludingWindow, target));
    NSDictionary *row = rows.firstObject;
    if (!row || [row[(__bridge NSString *)kCGWindowOwnerPID] intValue] != owner ||
        [row[(__bridge NSString *)kCGWindowLayer] intValue] != 0) return false;
    activeReader = [[MeguLitReaderPanel alloc] initWithWebView:(__bridge WKWebView *)web owner:owner windowID:target];
    return activeReader != nil;
}

void megulit_panel_close(void) {
    [activeReader close];
    activeReader = nil;
}
@implementation MeguLitPassivePanel
- (BOOL)canBecomeKeyWindow { return NO; }
- (BOOL)canBecomeMainWindow { return NO; }
@end

@implementation MeguLitReaderPanel {
    pid_t _owner;
    CGWindowID _target;
    NSTimer *_timer;
    __weak NSView *_previousParent;
    WKWebView *_view;
}

- (instancetype)initWithWebView:(WKWebView *)view owner:(pid_t)owner windowID:(CGWindowID)windowID {
    if (!(self = [super init])) return nil;
    _owner = owner;
    _target = windowID;
    _view = view;
    _previousParent = view.superview;
    _panel = [[MeguLitPassivePanel alloc] initWithContentRect:NSZeroRect
        styleMask:NSWindowStyleMaskBorderless | NSWindowStyleMaskNonactivatingPanel
        backing:NSBackingStoreBuffered defer:NO];
    _panel.releasedWhenClosed = NO;
    _panel.opaque = NO;
    _panel.backgroundColor = NSColor.clearColor;
    _panel.hasShadow = NO;
    _panel.ignoresMouseEvents = YES;
    _panel.hidesOnDeactivate = NO;
    _panel.level = NSFloatingWindowLevel;
    _panel.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces | NSWindowCollectionBehaviorFullScreenAuxiliary;
    [_view removeFromSuperview];
    _panel.contentView = _view;
    [_view setValue:@NO forKey:@"drawsBackground"];
    __weak MeguLitReaderPanel *weakSelf = self;
    _timer = [NSTimer timerWithTimeInterval:0.1 repeats:YES block:^(NSTimer *timer) {
        [weakSelf refresh];
    }];
    [[NSRunLoop mainRunLoop] addTimer:_timer forMode:NSRunLoopCommonModes];
    [self refresh];
    return self;
}

- (void)refresh {
    if (!_target) return;
    NSArray *rows = CFBridgingRelease(CGWindowListCopyWindowInfo(kCGWindowListOptionIncludingWindow, _target));
    NSDictionary *row = rows.firstObject;
    if (!row || [row[(__bridge NSString *)kCGWindowOwnerPID] intValue] != _owner ||
        [row[(__bridge NSString *)kCGWindowNumber] unsignedIntValue] != _target) {
        [self close];
        return;
    }
    // Hide on application switch or minimization. A same-process dialog over the
    // game also takes precedence; the panel must not float above that dialog.
    if (!NSApp || NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier != _owner ||
        ![row[(__bridge NSString *)kCGWindowIsOnscreen] boolValue]) {
        [_panel orderOut:nil];
        return;
    }
    NSArray *above = CFBridgingRelease(CGWindowListCopyWindowInfo(
        kCGWindowListOptionOnScreenAboveWindow | kCGWindowListExcludeDesktopElements, _target));
    for (NSDictionary *other in above) {
        if ([other[(__bridge NSString *)kCGWindowOwnerPID] intValue] == _owner &&
            [other[(__bridge NSString *)kCGWindowLayer] intValue] == 0) {
            [_panel orderOut:nil];
            return;
        }
    }
    CGRect bounds;
    NSScreen *primary = NSScreen.screens.firstObject;
    if (!primary || !CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)row[(__bridge NSString *)kCGWindowBounds], &bounds)
        || CGRectIsEmpty(bounds)) { [_panel orderOut:nil]; return; }
    // Both APIs use logical screen points. The primary display fixes the origin
    // even when a Retina game moves onto a display above or left of it.
    NSRect frame = NSMakeRect(bounds.origin.x, NSMaxY(primary.frame) - CGRectGetMaxY(bounds),
                              bounds.size.width, bounds.size.height);
    if (!NSEqualRects(_panel.frame, frame)) [_panel setFrame:frame display:YES];
    if (!_panel.visible) [_panel orderFrontRegardless];
}

- (void)close {
    [_timer invalidate];
    _timer = nil;
    _target = 0;
    [_panel orderOut:nil];
    _panel.contentView = nil;
    if (_previousParent && _view) {
        _view.frame = _previousParent.bounds;
        [_previousParent addSubview:_view];
    }
    _view = nil;
    [_panel close];
}
- (void)dealloc { [_timer invalidate]; }
@end
