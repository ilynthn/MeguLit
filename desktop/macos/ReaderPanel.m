// SPDX-License-Identifier: GPL-3.0-or-later
#import "ReaderPanel.h"
#import "ReaderKeys.h"

@interface MeguLitPassivePanel : NSPanel
@end

// The developer shell binds a window selected from the user's Wine session.
// Keep the Tauri webview as the content owner for IPC and restore it on detach.
static MeguLitReaderPanel *activeReader;
static NSDictionary *bindings;
static BOOL keysPaused;
static BOOL keyRegistrationFailed;

void megulit_panel_keys(const char *json) {
    NSDictionary *state = [NSJSONSerialization JSONObjectWithData:[[NSString stringWithUTF8String:json]
        dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nil];
    if ([state[@"bindings"] isKindOfClass:NSDictionary.class]) bindings = [state[@"bindings"] copy];
    if (state[@"paused"]) keysPaused = [state[@"paused"] boolValue];
    [activeReader releaseKeys];
    [activeReader refresh];
}

void megulit_permissions(const char *language) {
    NSString *lang = [NSString stringWithUTF8String:language];
    BOOL en = [lang isEqualToString:@"en"], ja = [lang isEqualToString:@"ja"];
    NSAlert *alert = [NSAlert new];
    alert.messageText = en ? @"Reader shortcuts and permissions" : ja ? @"読書のショートカットと権限" : @"阅读快捷键与权限";
    NSString *guide = en ? @"With the game in front, use ⌥T for reader settings and ⌥L for the log. Choose a modifier and a letter or digit in Shortcuts. If registration fails, try Control + Option. These shortcuts do not request Accessibility access."
        : ja ? @"ゲームが手前にある時、⌥T で読書設定、⌥L でログを開きます。ショートカット設定で修飾キーと英数字を変更できます。登録できない場合は Control + Option をお試しください。アクセシビリティの許可は求めません。"
        : @"游戏在前台时，⌥T 打开阅读设置，⌥L 打开日志。可在快捷键设置中更改修饰键和字母或数字。若注册失败，可改用 Control + Option。注册这些组合键无需申请辅助功能权限。";
    BOOL allowed = CGPreflightScreenCaptureAccess();
    NSString *status = allowed ? (en ? @"Screen Recording is allowed." : ja ? @"画面収録は許可されています。" : @"屏幕录制已授权")
        : (en ? @"Allow Screen Recording for window titles and captures in Privacy & Security." : ja ? @"ウィンドウ名の取得と撮影には「プライバシーとセキュリティ」で画面収録を許可してください。" : @"读取窗口标题和截图需要在「隐私与安全性」中允许屏幕录制");
    NSString *failure = !keyRegistrationFailed ? @"" : (en ? @"\nThe last registration failed. Check the shortcut assignment."
        : ja ? @"\n前回の登録に失敗しました。割り当てを確認してください。" : @"\n上次注册快捷键失败，请检查组合键分配");
    alert.informativeText = [NSString stringWithFormat:@"%@%@\n\n%@",guide,failure,status];
    [alert addButtonWithTitle:en ? @"Done" : ja ? @"閉じる" : @"完成"];
    [alert addButtonWithTitle:en ? @"Screen Recording settings" : ja ? @"画面収録設定" : @"屏幕录制设置"];
    if ([alert runModal] == NSAlertSecondButtonReturn) {
        if (!allowed) CGRequestScreenCaptureAccess();
        [NSWorkspace.sharedWorkspace openURL:[NSURL URLWithString:@"x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture"]];
    }
}

// kind: 0 the start failed, 1 the system WebKit is too old, 2 no window yet. Returns whether the app should end.
// It can run before Tauri has an application object, so the language is the system's.
bool megulit_startup_alert(int kind, const char *detail, const char *log) {
    NSString *lang = NSLocale.preferredLanguages.firstObject ?: @"";
    BOOL zh = [lang hasPrefix:@"zh"], ja = [lang hasPrefix:@"ja"];
    NSString *(^say)(NSString *, NSString *, NSString *) = ^(NSString *cn, NSString *en, NSString *jp) { return zh ? cn : ja ? jp : en; };
    [NSApplication sharedApplication];
    [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
    NSAlert *alert = [NSAlert new];
    if (kind == 1) {
        alert.messageText = say(@"这台 Mac 的系统组件太旧，MeguLit 打不开", @"MeguLit needs a newer Safari on this Mac", @"この Mac の Safari が古いため MeguLit を開けません");
        alert.informativeText = say(@"MeguLit 的界面靠系统自带的 Safari 组件显示，需要 Safari 17 或更新。到「系统设置 → 通用 → 软件更新」里把 macOS 或 Safari 更新到最新，再打开 MeguLit",
            @"MeguLit draws its window with the system's Safari components and needs Safari 17 or later. Update macOS or Safari in System Settings → General → Software Update, then open MeguLit again.",
            @"MeguLit の画面は macOS 付属の Safari の機能で表示され、Safari 17 以降が必要です。「システム設定」→「一般」→「ソフトウェアアップデート」で macOS または Safari を更新してから、もう一度開いてください。");
    } else if (kind == 2) {
        alert.messageText = say(@"MeguLit 的窗口还没出来", @"The MeguLit window has not appeared yet", @"MeguLit のウィンドウがまだ表示されません");
        alert.informativeText = say(@"第一次打开可能要多等一会儿。等了很久还是没有，就退出再打开一次；还不行的话，把下面的日志发给我们",
            @"The first start can take a while. If nothing appears, quit and open it again. If that does not help, send us the log below.",
            @"初回の起動には時間がかかることがあります。表示されない場合は、終了してからもう一度開いてください。それでも直らない場合は、下のログをお送りください。");
    } else {
        alert.messageText = say(@"MeguLit 没能打开", @"MeguLit could not start", @"MeguLit を起動できませんでした");
        alert.informativeText = [NSString stringWithFormat:@"%@\n\n%@", say(@"把下面的原因和日志发给我们，我们来查",
            @"Please send us the reason and the log below.", @"下の原因とログをお送りください。"), [NSString stringWithUTF8String:detail]];
    }
    if (kind != 1) alert.informativeText = [alert.informativeText stringByAppendingFormat:@"\n%@", [NSString stringWithUTF8String:log]];
    if (kind == 2) [alert addButtonWithTitle:say(@"继续等", @"Keep Waiting", @"待つ")];
    [alert addButtonWithTitle:say(@"退出", @"Quit", @"終了")];
    if (kind != 1) [alert addButtonWithTitle:say(@"查看日志", @"Show Log", @"ログを表示")];
    [NSApp activateIgnoringOtherApps:YES];
    NSModalResponse answer = [alert runModal];
    if (answer == (kind == 2 ? NSAlertThirdButtonReturn : NSAlertSecondButtonReturn) && kind != 1)
        [NSWorkspace.sharedWorkspace activateFileViewerSelectingURLs:@[[NSURL fileURLWithPath:[NSString stringWithUTF8String:log]]]];
    return kind != 2 || answer == NSAlertSecondButtonReturn;
}

static OSStatus readerShortcut(EventHandlerCallRef next, EventRef event, void *context) {
    EventHotKeyID key;
    if (GetEventParameter(event, kEventParamDirectObject, typeEventHotKeyID, NULL, sizeof(key), NULL, &key) != noErr ||
        key.signature != 'MgLt') return eventNotHandledErr;
    return [(__bridge MeguLitReaderPanel *)context invokeShortcut:key.id] ? noErr : eventNotHandledErr;
}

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

uint64_t megulit_panel_target(void) { return [activeReader boundTarget]; }

bool megulit_panel_title(char *out, size_t length) {
    uint64_t bound = megulit_panel_target();
    if (!bound) return false;
    NSArray *rows = CFBridgingRelease(CGWindowListCopyWindowInfo(kCGWindowListOptionIncludingWindow, (CGWindowID)bound));
    NSDictionary *row = rows.firstObject;
    if ([row[(__bridge NSString *)kCGWindowOwnerPID] unsignedIntValue] != bound >> 32) return false;
    NSString *title = row[(__bridge NSString *)kCGWindowName];
    return title.length && [title getCString:out maxLength:length encoding:NSUTF8StringEncoding];
}

void megulit_panel_regions(const char *json) {
    if (!activeReader || !json) return;
    NSData *data = [NSData dataWithBytes:json length:strlen(json)];
    id regions = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
    [activeReader setHitRegions:[regions isKindOfClass:NSArray.class] ? regions : @[]];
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
    NSArray<NSValue *> *_hitRects;
    id _mouseMonitor;
    EventHotKeyRef _keys[2];
    EventHandlerRef _keyHandler;
    BOOL _triedKeys;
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
    _mouseMonitor = [NSEvent addGlobalMonitorForEventsMatchingMask:NSEventMaskMouseMoved handler:^(NSEvent *event) {
        [weakSelf updateMouse];
    }];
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
        [self releaseKeys];
        [_panel orderOut:nil];
        return;
    }
    NSArray *above = CFBridgingRelease(CGWindowListCopyWindowInfo(
        kCGWindowListOptionOnScreenAboveWindow | kCGWindowListExcludeDesktopElements, _target));
    for (NSDictionary *other in above) {
        if ([other[(__bridge NSString *)kCGWindowOwnerPID] intValue] == _owner &&
            [other[(__bridge NSString *)kCGWindowLayer] intValue] == 0) {
            [self releaseKeys];
            [_panel orderOut:nil];
            return;
        }
    }
    CGRect bounds;
    NSScreen *primary = NSScreen.screens.firstObject;
    if (!primary || !CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)row[(__bridge NSString *)kCGWindowBounds], &bounds)
        || CGRectIsEmpty(bounds)) { [self releaseKeys]; [_panel orderOut:nil]; return; }
    // Both APIs use logical screen points. The primary display fixes the origin
    // even when a Retina game moves onto a display above or left of it.
    NSRect frame = NSMakeRect(bounds.origin.x, NSMaxY(primary.frame) - CGRectGetMaxY(bounds),
                              bounds.size.width, bounds.size.height);
    if (!NSEqualRects(_panel.frame, frame)) [_panel setFrame:frame display:YES];
    if (!_panel.visible) [_panel orderFrontRegardless];
    if (!keysPaused && !_triedKeys && bindings) {
        _triedKeys = YES;
        keyRegistrationFailed = NO;
        EventTypeSpec type = {kEventClassKeyboard, kEventHotKeyPressed};
        if (InstallApplicationEventHandler(readerShortcut, 1, &type, (__bridge void *)self, &_keyHandler) == noErr) {
            NSArray *slots = @[@"menu", @"log"];
            for (UInt32 i = 0; i < slots.count; i++) {
                UInt32 code, flags;
                NSString *binding = bindings[slots[i]];
                if (!binding.length) continue;
                if (!readerKey(binding, &code, &flags)) { keyRegistrationFailed = YES; continue; }
                EventHotKeyID key = {'MgLt', i};
                if (RegisterEventHotKey(code, flags, key, GetApplicationEventTarget(), 0, &_keys[i]) != noErr)
                    keyRegistrationFailed = YES;
            }
        } else keyRegistrationFailed = YES;
    }
    [self updateMouse];
}

- (uint64_t)boundTarget {
    if (!_target) return 0;
    NSArray *rows = CFBridgingRelease(CGWindowListCopyWindowInfo(kCGWindowListOptionIncludingWindow, _target));
    NSDictionary *row = rows.firstObject;
    if ([row[(__bridge NSString *)kCGWindowOwnerPID] intValue] != _owner ||
        [row[(__bridge NSString *)kCGWindowNumber] unsignedIntValue] != _target) return 0;
    return ((uint64_t)(uint32_t)_owner << 32) | _target;
}

- (void)setHitRegions:(NSArray *)regions {
    NSMutableArray *rects = [NSMutableArray new];
    if (regions.count <= 512) for (id item in regions) {
        if (![item isKindOfClass:NSDictionary.class]) continue;
        BOOL valid = YES;
        for (NSString *key in @[@"x", @"y", @"width", @"height"]) {
            if (![item[key] isKindOfClass:NSNumber.class]) { valid = NO; break; }
        }
        if (!valid) continue;
        NSRect r = NSMakeRect([item[@"x"] doubleValue], [item[@"y"] doubleValue],
                              [item[@"width"] doubleValue], [item[@"height"] doubleValue]);
        if (!NSIsEmptyRect(r)) [rects addObject:[NSValue valueWithRect:r]];
    }
    _hitRects = rects;
    [self updateMouse];
}

- (void)updateMouse {
    if (!_panel.visible) return;
    NSPoint mouse = NSEvent.mouseLocation;
    NSRect frame = _panel.frame;
    CGFloat scale = _panel.backingScaleFactor;
    NSPoint pixel = NSMakePoint((mouse.x - NSMinX(frame)) * scale, (NSMaxY(frame) - mouse.y) * scale);
    BOOL hit = NO;
    for (NSValue *region in _hitRects) {
        if (NSPointInRect(pixel, region.rectValue)) { hit = YES; break; }
    }
    _panel.ignoresMouseEvents = !hit;
}

- (BOOL)invokeShortcut:(UInt32)action {
    if (!_panel.visible || action >= 2 || !_keys[action] || !self.boundTarget ||
        NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier != _owner) return NO;
    NSString *script = action == 0 ? @"window.__megulitChinese?.toggleGalMenu?.();void 0"
        : @"window.__megulitChinese?.toggleBacklog?.();void 0";
    [_view evaluateJavaScript:script completionHandler:nil];
    return YES;
}

- (void)releaseKeys {
    for (int i = 0; i < 2; i++) {
        if (_keys[i]) UnregisterEventHotKey(_keys[i]);
        _keys[i] = NULL;
    }
    if (_keyHandler) RemoveEventHandler(_keyHandler);
    _keyHandler = NULL;
    _triedKeys = NO;
}

- (void)close {
    [self releaseKeys];
    [_timer invalidate];
    _timer = nil;
    if (_mouseMonitor) { [NSEvent removeMonitor:_mouseMonitor]; _mouseMonitor = nil; }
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
- (void)dealloc {
    [self releaseKeys];
    [_timer invalidate];
    if (_mouseMonitor) [NSEvent removeMonitor:_mouseMonitor];
}
@end
