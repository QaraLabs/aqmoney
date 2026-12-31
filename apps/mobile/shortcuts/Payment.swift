import Foundation

// Keep the message body out of the queue. An alert can also contain a balance,
// a card number or a security code. Only recognise a completed operation and keep
// at most a safe card/app label and last four digits for automatic account matching.
struct Payment: Codable {
  let source: String
  let kind: String
  let amount: String
  let currency: String
  let merchant: String
  let card: String
  let cardDigits: String
  let date: String
  let created: Int

  private static let rejectPattern = #"(?<!qr[- ])код|(?<!qr[- ])code|otp|парол|password|подтвер|растау|отказ|отклон|не прош|недостат|отмен|отклони|declin|failed|cancel|pending|rejected|unsuccessful|reversal|болдырма|қабылданба|жеткіліксіз|кэшбэк|cashback|https?://"#

  private static let bankPrefix = #"(?:kaspi(?:\.kz| gold| red| pay)?|halyk(?: bank)?|forte(?:bank)?|freedom(?: bank| superapp)?|bcc(?:\.kz| pay)?|bereke(?: bank)?|jusan|alatau(?: city)?|rbk|altyn|eurasian|t-?bank|тинькофф|сбер(?:банк)?|альфа(?:-?банк)?)(?:\s+bank)?"#

  private static let opWords = #"(?:покупка|оплата(?:\s+по\s+qr(?:[- ]коду)?)?|списание|подписка|төлем|сатып\s+алу|есептен\s+шығару|purchase|payment|subscription|spent|paid|charged|возврат|қайтарым|refund|перевод|аударым|transfer)"#

  private static let amountCurrencyPattern = #"(\d[\d.,' ’\u00a0\u202f]*)\s*(₸|тг|₽|руб|€|£|us\$|\$|[a-z]{3})(?!\p{L})"#
  private static let currencyAmountPattern = #"(us\$|[₸€₽£$]|[a-z]{3})\s*(\d[\d.,' ’\u00a0\u202f]*)(?!\d)"#

  private static func fields(_ pattern: String, in text: String) -> [String]? {
    guard let regex = try? NSRegularExpression(pattern: pattern, options: .caseInsensitive),
          let match = regex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text))
    else { return nil }
    return (0..<match.numberOfRanges).map { i in
      Range(match.range(at: i), in: text).map { String(text[$0]) } ?? ""
    }
  }

  private static func sanitizeLabel(_ raw: String) -> String {
    let squashed = raw
      .replacingOccurrences(of: #"[\r\n\t]+"#, with: " ", options: .regularExpression)
      .replacingOccurrences(of: #"\s{2,}"#, with: " ", options: .regularExpression)
      .trimmingCharacters(in: .whitespacesAndNewlines)
    // Never store a long digit sequence (e.g. an unmasked PAN or account number).
    guard fields(#"\d{5,}"#, in: squashed) == nil else {
      let stripped = squashed
        .replacingOccurrences(of: #"\d{5,}"#, with: "", options: .regularExpression)
        .replacingOccurrences(of: #"\s{2,}"#, with: " ", options: .regularExpression)
        .trimmingCharacters(in: CharacterSet(charactersIn: " .,:;-#*•"))
      return String(stripped.prefix(128))
    }
    return String(squashed.prefix(128))
  }

  /// Last four digits when explicitly marked as a card or account suffix (e.g. `*1503`, `карта 2779`, `•••• 5387`).
  private static func extractMarkedDigits(in text: String) -> String {
    let patterns = [
      #"(?:\*{1,4}|[•●▪]{2,4})\s*(\d{4})(?!\d)"#,
      #"(?:карт[аеуы]?|card|сч[её]т[ау]?|account)[.\s:№#*]*(?:\*|[•●▪xх])*(\d{4})(?!\d)"#,
    ]
    for pattern in patterns {
      if let hit = fields(pattern, in: text)?[1], !hit.isEmpty {
        return hit
      }
    }
    return ""
  }

  private static func extractWalletDigits(in card: String) -> String {
    let marked = extractMarkedDigits(in: card)
    if !marked.isEmpty { return marked }
    return fields(#"(?:^|[\s(\-])(\d{4})\s*\)?$"#, in: card)?[1] ?? ""
  }

  private static func make(_ source: String, _ kind: String, _ amount: String,
                           _ currency: String, _ merchant: String,
                           _ card: String = "", _ cardDigits: String = "") -> Payment {
    let now = Date()
    let day = DateFormatter()
    day.locale = Locale(identifier: "en_US_POSIX")
    day.dateFormat = "yyyy-MM-dd"
    let name = merchant.trimmingCharacters(in: .whitespacesAndNewlines)
    return Payment(
      source: source,
      kind: kind,
      amount: amount,
      currency: currency.uppercased(),
      merchant: String(name.prefix(128)),
      card: sanitizeLabel(card),
      cardDigits: cardDigits,
      date: day.string(from: now),
      created: Int(now.timeIntervalSince1970)
    )
  }

  static func wallet(_ amount: String?, merchant: String?, currency: String?, card: String? = nil) -> Payment {
    let rawAmount = amount ?? ""
    let parts = fields(#"^\s*(us\$|[a-z]{3}|[₸€₽£$])?\s*(\d[\d.,'\s’]*)\s*(us\$|[a-z]{3}|[₸€₽£$])?\s*$"#, in: rawAmount)
    let unit = parts.map { $0[1] + $0[3] } ?? ""
    let rawCard = card ?? ""
    let digits = extractWalletDigits(in: rawCard)
    return make(
      "wallet",
      "expense",
      parts?[2] ?? "",
      unit.isEmpty ? currency ?? "" : unit,
      merchant ?? "",
      rawCard,
      digits
    )
  }

  private static func parseBankText(_ raw: String) -> (bank: String, kind: String, amount: String, currency: String, merchant: String)? {
    let text = raw.replacingOccurrences(of: "\n", with: ". ")
    guard text.count < 1024 else { return nil }

    let afterPattern = #"^\s*(?:("# + bankPrefix + #")[\s:.,-]+)?("# + opWords + #")[\s:.,-]+(?:"# + amountCurrencyPattern + #")(.*)"#
    let beforePattern = #"^\s*(?:("# + bankPrefix + #")[\s:.,-]+)?("# + opWords + #")[\s:.,-]+(?:"# + currencyAmountPattern + #")(.*)"#

    let bank: String
    let op: String
    let amount: String
    let currency: String
    let rest: String

    if let parts = fields(afterPattern, in: text) {
      bank = parts[1]
      op = parts[2]
      amount = parts[3]
      currency = parts[4]
      rest = parts[5]
    } else if let parts = fields(beforePattern, in: text) {
      bank = parts[1]
      op = parts[2]
      currency = parts[3]
      amount = parts[4]
      rest = parts[5]
    } else {
      return nil
    }

    let label = op.lowercased()
    let kind: String
    switch label {
    case "возврат", "қайтарым", "refund": kind = "refund"
    case "перевод", "аударым", "transfer": kind = "transfer"
    default: kind = "expense"
    }

    var tail = rest.trimmingCharacters(in: CharacterSet(charactersIn: " .,:;-"))
    if let stripped = fields(#"^(?:в|at|in)\s+(.+)$"#, in: tail)?[1] {
      tail = stripped
    }
    let name = fields(#"^(.+?)(?:[.,;]\s+|\s+(?:карта|карт\.|сч[её]т|доступно|остаток|баланс|balance|card|account|[*•])|$)"#, in: tail)?[1] ?? ""
    let safe = fields(#"^[\p{L}\p{N} .&'()/+_-]{1,100}$"#, in: name) != nil
      && fields(#"\d{4}|^(?:карта|карт\.|сч[её]т|доступно|остаток|баланс|balance|card|account)"#, in: name) == nil
    return (bank, kind, amount, currency, safe ? name : "")
  }

  /// Safe card/bank label from the notification's app name, non-payment title, or leading bank name.
  /// Never keeps amounts, balances, or raw message body.
  private static func bankCardLabel(bank: String, title: String?, app: String?) -> String {
    var pieces: [String] = []
    func add(_ value: String?) {
      let clean = sanitizeLabel(value ?? "")
      guard !clean.isEmpty else { return }
      let folded = clean.lowercased()
      if pieces.contains(where: { $0.lowercased().contains(folded) || folded.contains($0.lowercased()) }) {
        return
      }
      pieces.append(clean)
    }

    if let rawTitle = title {
      let cleanTitle = sanitizeLabel(rawTitle)
      // Keep the title only when it looks like a bank/card name, not a payment line with an amount.
      let looksLikePayment = fields(amountCurrencyPattern, in: cleanTitle) != nil
        || fields(currencyAmountPattern, in: cleanTitle) != nil
        || fields(#"\b(?:"# + opWords + #")\b"#, in: cleanTitle) != nil
      if !cleanTitle.isEmpty && !looksLikePayment && cleanTitle.count <= 48 {
        add(cleanTitle)
      }
    }
    add(bank)
    add(app)
    return pieces.joined(separator: " · ")
  }

  static func bank(_ message: String?, title: String? = nil, app: String? = nil) -> Payment? {
    let body = (message ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    let heading = (title ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    let combined = [heading, body].filter { !$0.isEmpty }.joined(separator: "\n")
    guard !combined.isEmpty,
          combined.count < 1024,
          fields(rejectPattern, in: combined.replacingOccurrences(of: "\n", with: ". ")) == nil
    else { return nil }

    let parsed = (!body.isEmpty ? parseBankText(body) : nil)
      ?? (!heading.isEmpty && !body.isEmpty ? parseBankText(combined) : nil)
      ?? (!heading.isEmpty ? parseBankText(heading) : nil)
    guard let parsed else { return nil }

    let digits = extractMarkedDigits(in: combined)
    let card = bankCardLabel(bank: parsed.bank, title: heading, app: app)
    return make("bank", parsed.kind, parsed.amount, parsed.currency, parsed.merchant, card, digits)
  }
}
