import Foundation

// Keep the message body out of the queue. An alert can also contain a balance,
// a card number or a security code. Only recognise a completed operation.
struct Payment: Codable {
  let source: String
  let kind: String
  let amount: String
  let currency: String
  let merchant: String
  let date: String
  let created: Int

  private static func fields(_ pattern: String, in text: String) -> [String]? {
    guard let regex = try? NSRegularExpression(pattern: pattern, options: .caseInsensitive),
          let match = regex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text))
    else { return nil }
    return (0..<match.numberOfRanges).map { i in
      Range(match.range(at: i), in: text).map { String(text[$0]) } ?? ""
    }
  }

  private static func make(_ source: String, _ kind: String, _ amount: String,
                           _ currency: String, _ merchant: String) -> Payment {
    let now = Date()
    let day = DateFormatter()
    day.locale = Locale(identifier: "en_US_POSIX")
    day.dateFormat = "yyyy-MM-dd"
    let name = merchant.trimmingCharacters(in: .whitespacesAndNewlines)
    return Payment(source: source, kind: kind, amount: amount, currency: currency.uppercased(),
                   merchant: String(name.prefix(128)), date: day.string(from: now),
                   created: Int(now.timeIntervalSince1970))
  }

  static func wallet(_ amount: String, merchant: String, currency: String?) -> Payment {
    let parts = fields(#"^\s*(us\$|[a-z]{3}|[₸€₽£$])?\s*(\d[\d.,'\s’]*)\s*(us\$|[a-z]{3}|[₸€₽£$])?\s*$"#, in: amount)
    let unit = parts.map { $0[1] + $0[3] } ?? ""
    return make("wallet", "expense", parts?[2] ?? "", unit.isEmpty ? currency ?? "" : unit, merchant)
  }

  static func bank(_ message: String) -> Payment? {
    let text = message.replacingOccurrences(of: "\n", with: ". ")
    guard text.count < 1024,
          fields(#"(?<!qr[- ])код|(?<!qr[- ])code|otp|парол|password|подтвер|растау|отказ|отклон|не прош|недостат|отмен|отклони|отказ|declin|failed|cancel|pending|rejected|unsuccessful|reversal|болдырма|қабылданба|жеткіліксіз|кэшбэк|cashback|https?://"#, in: text) == nil
    else { return nil }
    let pattern = #"^\s*(?:(?:kaspi(?: gold)?|halyk|forte|freedom)(?: bank)?[\s:.,-]+)?(покупка|оплата(?: по qr(?:[- ]коду)?)?|списание|төлем|сатып алу|purchase|payment|subscription|подписка|возврат|қайтарым|refund|перевод|аударым|transfer)[\s:.,-]+(\d[\d.,' ’\u00a0\u202f]*)\s*(₸|тг|₽|€|£|[a-z]{3})(?!\p{L})(.*)"#
    guard let parts = fields(pattern, in: text) else { return nil }
    let label = parts[1].lowercased()
    let kind: String
    switch label {
    case "возврат", "қайтарым", "refund": kind = "refund"
    case "перевод", "аударым", "transfer": kind = "transfer"
    default: kind = "expense"
    }
    let tail = parts[4].trimmingCharacters(in: CharacterSet(charactersIn: " .,:;-"))
    let name = fields(#"^(.+?)(?:[.,;]\s+|\s+(?:карта|доступно|остаток|баланс|balance|card|[*•])|$)"#, in: tail)?[1] ?? ""
    let safe = fields(#"^[\p{L}\p{N} .&'()/+_-]{1,100}$"#, in: name) != nil
      && fields(#"\d{4}|^(?:карта|доступно|остаток|баланс|balance|card)"#, in: name) == nil
    return make("bank", kind, parts[2], parts[3], safe ? name : "")
  }
}
