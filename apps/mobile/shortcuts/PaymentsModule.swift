import AppIntents
internal import ExpoModulesCore
internal import ExpoSQLite
import Foundation
import Security
import UIKit

private let received = Notification.Name("AqMoneyPayment")

private final class ShortcutPresenter: NSObject, UIDocumentInteractionControllerDelegate {
  private var controller: UIDocumentInteractionController?
  private var staged: URL?

  @MainActor
  func present(_ bundled: URL, displayName: String) -> Bool {
    guard let window = UIApplication.shared.connectedScenes
      .compactMap({ $0 as? UIWindowScene })
      .flatMap(\.windows)
      .first(where: \.isKeyWindow),
      var presenter = window.rootViewController
    else { return false }
    while let next = presenter.presentedViewController {
      presenter = next
    }

    // Copy to a temporary file under the localised shortcut name so Shortcuts adopts it on import.
    if let old = staged {
      try? FileManager.default.removeItem(at: old)
      staged = nil
    }
    let cleanName = displayName
      .replacingOccurrences(of: #"[/\\:]+"#, with: " ", options: .regularExpression)
      .trimmingCharacters(in: .whitespacesAndNewlines)
    let fileName = (cleanName.isEmpty ? "AqMoney" : cleanName) + ".shortcut"
    let target = FileManager.default.temporaryDirectory.appendingPathComponent(fileName)
    try? FileManager.default.removeItem(at: target)
    do {
      try FileManager.default.copyItem(at: bundled, to: target)
    } catch {
      return false
    }
    staged = target

    let doc = UIDocumentInteractionController(url: target)
    doc.uti = "com.apple.shortcut"
    doc.delegate = self
    controller = doc
    let anchor = CGRect(
      x: presenter.view.bounds.midX,
      y: presenter.view.bounds.maxY - 80,
      width: 1,
      height: 1
    )
    if doc.presentOpenInMenu(from: anchor, in: presenter.view, animated: true) {
      return true
    }
    // Fallback to the standard share sheet if Open In has no handler.
    let sheet = UIActivityViewController(activityItems: [target], applicationActivities: nil)
    if let popover = sheet.popoverPresentationController {
      popover.sourceView = presenter.view
      popover.sourceRect = anchor
    }
    presenter.present(sheet, animated: true)
    return true
  }

  func documentInteractionControllerDidDismissOpenInMenu(_ controller: UIDocumentInteractionController) {
    self.controller = nil
  }
}

final class PaymentsModule: Module {
  private var observer: NSObjectProtocol?
  private let presenter = ShortcutPresenter()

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
    AsyncFunction("installShortcut") { (kind: String, displayName: String) -> Bool in
      let resource: String
      switch kind {
      case "wallet": resource = "AqMoneyApplePay"
      case "bank": resource = "AqMoneyBankNotifications"
      default: return false
      }
      guard let bundled = Bundle.main.url(forResource: resource, withExtension: "shortcut") else {
        return false
      }
      return await MainActor.run {
        self.presenter.present(bundled, displayName: displayName)
      }
    }
  }
}

private enum PaymentError: LocalizedError {
  case unavailable
  var errorDescription: String? { String(localized: "intent_unavailable") }
}

// Open only the existing Expo SQLCipher database. A locked keychain, missing
// database or automation turned off must never cause a new database to be created.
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

private func queue(_ payment: Payment, account: String?) throws {
  let json = String(decoding: try JSONEncoder().encode(payment), as: UTF8.self)
  try withStore { db in
    let sql: String
    if account != nil {
      // Explicit account chosen in a custom shortcut: accept when automation is on or the account is enabled.
      sql = """
        INSERT INTO shortcut_payments(id, account, payload)
        SELECT ?, ?, ?
        WHERE EXISTS(SELECT 1 FROM records WHERE key = 'sign-in')
          AND (
            EXISTS(SELECT 1 FROM shortcut_accounts WHERE id = ?)
            OR EXISTS(SELECT 1 FROM settings WHERE key = 'automation-enabled' AND value = '1')
          )
        """
    } else {
      // Automatic card-to-account matching: accept while signed in and automation is on.
      sql = """
        INSERT INTO shortcut_payments(id, account, payload)
        SELECT ?, '', ?
        WHERE EXISTS(SELECT 1 FROM records WHERE key = 'sign-in')
          AND (
            EXISTS(SELECT 1 FROM settings WHERE key = 'automation-enabled' AND value = '1')
            OR EXISTS(SELECT 1 FROM shortcut_accounts)
          )
        """
    }
    var stmt: OpaquePointer?
    defer { exsqlite3_finalize(stmt) }
    guard exsqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else { throw PaymentError.unavailable }
    let inserted = UUID().uuidString.lowercased().withCString { event in
      json.withCString { payload in
        if let account {
          return account.withCString { id in
            exsqlite3_bind_text(stmt, 1, event, -1, nil) == SQLITE_OK &&
              exsqlite3_bind_text(stmt, 2, id, -1, nil) == SQLITE_OK &&
              exsqlite3_bind_text(stmt, 3, payload, -1, nil) == SQLITE_OK &&
              exsqlite3_bind_text(stmt, 4, id, -1, nil) == SQLITE_OK &&
              exsqlite3_step(stmt) == SQLITE_DONE && exsqlite3_changes(db) == 1
          }
        }
        return exsqlite3_bind_text(stmt, 1, event, -1, nil) == SQLITE_OK &&
          exsqlite3_bind_text(stmt, 2, payload, -1, nil) == SQLITE_OK &&
          exsqlite3_step(stmt) == SQLITE_DONE && exsqlite3_changes(db) == 1
      }
    }
    guard inserted else { throw PaymentError.unavailable }
  }
  NotificationCenter.default.post(name: received, object: nil)
}

@available(iOS 27.0, *)
struct PaymentAccount: AppEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "intent_account"
  static let defaultQuery = PaymentAccountQuery()
  let id: String
  let label: String
  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(label)") }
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
  @Parameter(title: "intent_card") var card: String?
  @Parameter(title: "intent_amount") var amount: String?
  @Parameter(title: "intent_merchant") var merchant: String?
  @Parameter(title: "intent_currency") var currency: String?
  @Parameter(title: "intent_account") var account: PaymentAccount?

  func perform() async throws -> some IntentResult {
    try queue(.wallet(amount, merchant: merchant, currency: currency, card: card), account: account?.id)
    return .result()
  }
}

@available(iOS 27.0, *)
struct RecordBankPayment: AppIntent {
  static let title: LocalizedStringResource = "intent_bank"
  static var supportedModes: IntentModes { .background }
  @Parameter(title: "intent_notification") var notification: String?
  @Parameter(title: "intent_notification_title") var title: String?
  @Parameter(title: "intent_app") var app: String?
  @Parameter(title: "intent_account") var account: PaymentAccount?

  func perform() async throws -> some IntentResult {
    if let payment = Payment.bank(notification, title: title, app: app) {
      try queue(payment, account: account?.id)
    }
    return .result()
  }
}
