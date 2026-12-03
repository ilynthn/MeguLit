// SPDX-License-Identifier: GPL-3.0-or-later
import Foundation
import Security

@main struct KeyVaultTests {
    static func main() throws {
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".keychain")
        let password = UUID().uuidString
        var keychain: SecKeychain?
        let status = file.path.withCString { path in
            password.withCString { pass in
                SecKeychainCreate(path, UInt32(password.utf8.count), pass, false, nil, &keychain)
            }
        }
        guard status == errSecSuccess, let keychain else { throw VaultFailure.unavailable }
        defer { SecKeychainDelete(keychain) }
        let plain = Data("fixture value".utf8)
        let scope = String(repeating: "a", count: 64)
        let other = String(repeating: "b", count: 64)
        let sealed = try vault("seal", plain, scope: scope, keychain: keychain)
        let opened = try vault("open", sealed, scope: scope, keychain: keychain)
        guard opened == plain, sealed != plain else { throw VaultFailure.invalid }
        _ = try vault("seal", plain, scope: other, keychain: keychain)
        if (try? vault("open", sealed, scope: other, keychain: keychain)) != nil { throw VaultFailure.invalid }
        var tampered = sealed
        tampered[tampered.count - 8] ^= 1
        if (try? vault("open", tampered, scope: scope, keychain: keychain)) != nil { throw VaultFailure.invalid }
        print("Isolated macOS Keychain round trip and tamper rejection passed")
    }
}
