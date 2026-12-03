// SPDX-License-Identifier: GPL-3.0-or-later
#import <AppKit/AppKit.h>
#import <Carbon/Carbon.h>

// Convert the shared settings format to Carbon virtual keys. Unsupported
// bindings stay unregistered; each other application keeps its ordinary input.
static BOOL readerKey(NSString *binding, UInt32 *code, UInt32 *modifiers) {
    if (![binding isKindOfClass:NSString.class]) return NO;
    NSArray *parts = [binding componentsSeparatedByString:@"+"];
    NSString *key = parts.lastObject;
    NSDictionary *mods = @{@"Ctrl":@(controlKey), @"Alt":@(optionKey), @"Win":@(cmdKey), @"Shift":@(shiftKey)};
    *modifiers = 0;
    for (NSUInteger i = 0; i + 1 < parts.count; i++) {
        NSNumber *value = mods[parts[i]];
        if (!value) return NO;
        *modifiers |= value.unsignedIntValue;
    }
    // Do not register bare letters or digits globally.
    if (!*modifiers) return NO;
    NSString *letters = @"ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    const UInt32 codes[] = {kVK_ANSI_A,kVK_ANSI_B,kVK_ANSI_C,kVK_ANSI_D,kVK_ANSI_E,kVK_ANSI_F,
        kVK_ANSI_G,kVK_ANSI_H,kVK_ANSI_I,kVK_ANSI_J,kVK_ANSI_K,kVK_ANSI_L,kVK_ANSI_M,kVK_ANSI_N,
        kVK_ANSI_O,kVK_ANSI_P,kVK_ANSI_Q,kVK_ANSI_R,kVK_ANSI_S,kVK_ANSI_T,kVK_ANSI_U,kVK_ANSI_V,
        kVK_ANSI_W,kVK_ANSI_X,kVK_ANSI_Y,kVK_ANSI_Z,kVK_ANSI_0,kVK_ANSI_1,kVK_ANSI_2,kVK_ANSI_3,
        kVK_ANSI_4,kVK_ANSI_5,kVK_ANSI_6,kVK_ANSI_7,kVK_ANSI_8,kVK_ANSI_9};
    NSRange range = [letters rangeOfString:key];
    if (key.length != 1 || range.location == NSNotFound) return NO;
    *code = codes[range.location];
    return YES;
}
