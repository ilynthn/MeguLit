// SPDX-License-Identifier: GPL-3.0-or-later
import CryptoKit
import Foundation
import Security

enum VaultFailure: Error { case invalid, unavailable }

func wrappingKey(scope: String, create: Bool, keychain: SecKeychain? = nil) throws -> SymmetricKey {
    let attributes: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "org.megulit.local-vault",
        kSecAttrAccount as String: scope
    ]
    var query = attributes
    query[kSecReturnData as String] = true
    if let keychain { query[kSecMatchSearchList as String] = [keychain] }
    var result: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &result)
    if status == errSecSuccess, let data = result as? Data, data.count == 32 {
        return SymmetricKey(data: data)
    }
    guard status == errSecItemNotFound, create else { throw VaultFailure.unavailable }
    let key = SymmetricKey(size: .bits256)
    var record = attributes
    record[kSecValueData as String] = key.withUnsafeBytes { Data($0) }
    if let keychain { record[kSecUseKeychain as String] = keychain }
    switch SecItemAdd(record as CFDictionary, nil) {
    case errSecSuccess: return key
    case errSecDuplicateItem: return try wrappingKey(scope: scope, create: false, keychain: keychain)
    default: throw VaultFailure.unavailable
    }
}

func vault(_ action: String, _ input: Data, scope: String, keychain: SecKeychain? = nil) throws -> Data {
    guard scope.utf8.count == 64, scope.allSatisfy({ $0.isHexDigit }), input.count <= 1024 * 1024 else { throw VaultFailure.invalid }
    let prefix = Data("MeguLit-Keychain-1:".utf8)
    switch action {
    case "seal":
        let box = try AES.GCM.seal(input, using: wrappingKey(scope: scope, create: true, keychain: keychain))
        guard let combined = box.combined else { throw VaultFailure.invalid }
        return prefix + combined.base64EncodedData()
    case "open":
        guard input.starts(with: prefix),
              let data = Data(base64Encoded: Data(input.dropFirst(prefix.count))) else { throw VaultFailure.invalid }
        return try AES.GCM.open(AES.GCM.SealedBox(combined: data),
                                using: wrappingKey(scope: scope, create: false, keychain: keychain))
    default: throw VaultFailure.invalid
    }
}

#if !VAULT_TEST
@main struct VaultCommand {
    static func main() {
        do {
            let args = CommandLine.arguments
            guard args.count == 4, args[1] == "--vault" else { throw VaultFailure.invalid }
            let output = try vault(args[2], FileHandle.standardInput.readDataToEndOfFile(), scope: args[3])
            FileHandle.standardOutput.write(output)
        } catch {
            // Never include the input, keychain data, or provider error in diagnostics.
            exit(1)
        }
    }
}
#endif
