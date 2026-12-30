import AppIntents
internal import ExpoModulesCore
internal import ExpoSQLite
import Foundation
import Security

private let received = Notification.Name("AqMoneyPayment")

final class PaymentsModule: Module {
  private var observer: NSObjectProtocol?

  func definition() -> ModuleDefinition {
    Name("AqMoneyPayments")
    Events("received")
    OnStartObserving {
      self.observer = NotificationCenter.default.addObserver(forName: received, object: nil, queue: .main) { [weak self] _ in
        self?.sendEvent("received")
      }
    }
    OnStopObserving {
      if let observer = self.observer { NotificationCenter.default.removeObserver(observer) }
      self.observer = nil
    }
  }
}

private enum PaymentError: LocalizedError {
  case unavailable
  var errorDescription: String? { String(localized: "intent_unavailable") }
}

// Open only the existing Expo SQLCipher database. A locked keychain, missing
// database or account turned off must never cause a new database to be created.
private func withStore<T>(_ body: (OpaquePointer) throws -> T) throws -> T {
  let name = Data("database-key".utf8)
  let query: [String: Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "app.aqmoney:no-auth",
    kSecAttrAccount as String: name,
    kSecAttrGeneric as String: name,
    kSecReturnData as String: true
  ]
  var result: CFTypeRef?
  guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
        let data = result as? Data, let key = String(data: data, encoding: .utf8),
        UUID(uuidString: key) != nil else { throw PaymentError.unavailable }
  let path = URL.documentsDirectory.appending(path: "SQLite/aqmoney.db").path
  var handle: OpaquePointer?
  defer { exsqlite3_close(handle) }
  guard exsqlite3_open_v2(path, &handle, SQLITE_OPEN_READWRITE, nil) == SQLITE_OK,
        let db = handle,
        exsqlite3_exec(db, "PRAGMA key = '\(key)'", nil, nil, nil) == SQLITE_OK
  else { throw PaymentError.unavailable }
  exsqlite3_busy_timeout(db, 1500)
  return try body(db)
}

@available(iOS 27.0, *)
struct PaymentAccount: AppEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "intent_account"
  static let defaultQuery = PaymentAccountQuery()
  let id: String
  let label: String
  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(label)") }

  func receive(_ payment: Payment) throws {
    let json = String(decoding: try JSONEncoder().encode(payment), as: UTF8.self)
    try withStore { db in
      // Nothing is taken once the reader turned the account off or signed out.
      let sql = """
        INSERT INTO shortcut_payments(id, account, payload)
        SELECT ?, id, ? FROM shortcut_accounts WHERE id = ?
        AND EXISTS(SELECT 1 FROM records WHERE key = 'sign-in')
        """
      var stmt: OpaquePointer?
      defer { exsqlite3_finalize(stmt) }
      guard exsqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else { throw PaymentError.unavailable }
      let inserted = UUID().uuidString.lowercased().withCString { event in
        json.withCString { payload in
          id.withCString { account in
            exsqlite3_bind_text(stmt, 1, event, -1, nil) == SQLITE_OK &&
              exsqlite3_bind_text(stmt, 2, payload, -1, nil) == SQLITE_OK &&
              exsqlite3_bind_text(stmt, 3, account, -1, nil) == SQLITE_OK &&
              exsqlite3_step(stmt) == SQLITE_DONE && exsqlite3_changes(db) == 1
          }
        }
      }
      guard inserted else { throw PaymentError.unavailable }
    }
    NotificationCenter.default.post(name: received, object: nil)
  }
}

@available(iOS 27.0, *)
struct PaymentAccountQuery: EntityQuery {
  // One turned off is still found, so the action runs and says what is wrong instead of asking for another.
  func entities(for identifiers: [String]) async throws -> [PaymentAccount] {
    let allowed = (try? await suggestedEntities()) ?? []
    return identifiers.map { id in
      allowed.first { $0.id == id } ?? PaymentAccount(id: id, label: String(localized: "intent_account"))
    }
  }

  func suggestedEntities() async throws -> [PaymentAccount] {
    try withStore { db in
      var stmt: OpaquePointer?
      defer { exsqlite3_finalize(stmt) }
      let sql = """
        SELECT id, label FROM shortcut_accounts
        WHERE EXISTS(SELECT 1 FROM records WHERE key = 'sign-in') ORDER BY label
        """
      guard exsqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else { throw PaymentError.unavailable }
      var accounts = [PaymentAccount]()
      while exsqlite3_step(stmt) == SQLITE_ROW {
        if let id = exsqlite3_column_text(stmt, 0), let label = exsqlite3_column_text(stmt, 1) {
          accounts.append(PaymentAccount(id: String(cString: id), label: String(cString: label)))
        }
      }
      return accounts
    }
  }
}

@available(iOS 27.0, *)
struct RecordWalletPayment: AppIntent {
  static let title: LocalizedStringResource = "intent_wallet"
  static var supportedModes: IntentModes { .background }
  @Parameter(title: "intent_account") var account: PaymentAccount
  @Parameter(title: "intent_amount") var amount: String
  @Parameter(title: "intent_merchant") var merchant: String?
  @Parameter(title: "intent_currency") var currency: String?

  func perform() async throws -> some IntentResult {
    try account.receive(.wallet(amount, merchant: merchant ?? "", currency: currency))
    return .result()
  }
}

@available(iOS 27.0, *)
struct RecordBankPayment: AppIntent {
  static let title: LocalizedStringResource = "intent_bank"
  static var supportedModes: IntentModes { .background }
  @Parameter(title: "intent_account") var account: PaymentAccount
  @Parameter(title: "intent_notification") var notification: String

  func perform() async throws -> some IntentResult {
    if let payment = Payment.bank(notification) { try account.receive(payment) }
    return .result()
  }
}
