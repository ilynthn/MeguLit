// SPDX-License-Identifier: GPL-3.0-or-later
#import <AppKit/AppKit.h>
#import <WebKit/WebKit.h>
bool megulit_panel_bind(void *web, int owner, unsigned int target);
bool megulit_panel_pick(void *web, const char *language);
void megulit_panel_close(void);
void megulit_panel_regions(const char *json);
void megulit_panel_keys(const char *json);
void megulit_permissions(const char *language);
bool megulit_startup_alert(int kind, const char *detail, const char *log);
uint64_t megulit_panel_target(void);

// All methods run on the main thread. Window IDs are CoreGraphics IDs, never Wine HWNDs.
@interface MeguLitReaderPanel : NSObject
- (instancetype)initWithWebView:(WKWebView *)view owner:(pid_t)owner windowID:(CGWindowID)windowID;
- (void)refresh;
- (void)close;
- (void)releaseKeys;
- (BOOL)invokeShortcut:(UInt32)action;
- (void)setHitRegions:(NSArray *)regions;
@property(nonatomic, readonly) NSPanel *panel;
- (uint64_t)boundTarget;
@end
