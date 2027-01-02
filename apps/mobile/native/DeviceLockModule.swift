import CommonCrypto
import Compression
internal import ExpoModulesCore
import Foundation
import LocalAuthentication
import UIKit

private let pbkdf2Rounds: UInt32 = 1_000_000
private let derivedKeyLength = 32
private let chunkSize = 262_144

private final class CompressionFailedException: GenericException<String>, @unchecked Sendable {
  override var reason: String {
    "Compression failed during \(param)"
  }
}

private final class InflateLimitExceededException: GenericException<Int>, @unchecked Sendable {
  override var reason: String {
    "Inflated data exceeded limit of \(param) bytes"
  }
}

private final class KeyDerivationFailedException: GenericException<Int32>, @unchecked Sendable {
  override var reason: String {
    "PBKDF2 key derivation failed with status \(param)"
  }
}

/// Raw DEFLATE (RFC 1951, no zlib header or trailer) through Apple's Compression framework.
private func rawDeflate(_ data: Data) throws -> Data {
  let zero: UInt8 = 0
  return try withUnsafePointer(to: zero) { zeroPtr in
    try data.withUnsafeBytes { srcBuf in
      let srcPtr = srcBuf.bindMemory(to: UInt8.self).baseAddress ?? zeroPtr
      let dstBuffer = UnsafeMutablePointer<UInt8>.allocate(capacity: chunkSize)
      defer { dstBuffer.deallocate() }

      var stream = compression_stream(
        dst_ptr: dstBuffer,
        dst_size: 0,
        src_ptr: srcPtr,
        src_size: 0,
        state: nil
      )
      guard compression_stream_init(&stream, COMPRESSION_STREAM_ENCODE, COMPRESSION_ZLIB) == COMPRESSION_STATUS_OK else {
        throw CompressionFailedException("deflate init")
      }
      defer { compression_stream_destroy(&stream) }

      stream.src_ptr = srcPtr
      stream.src_size = data.count

      var output = Data()
      let flags = Int32(COMPRESSION_STREAM_FINALIZE.rawValue)
      while true {
        stream.dst_ptr = dstBuffer
        stream.dst_size = chunkSize
        let status = compression_stream_process(&stream, flags)
        let produced = chunkSize - stream.dst_size
        if produced > 0 {
          output.append(dstBuffer, count: produced)
        }
        switch status {
        case COMPRESSION_STATUS_END:
          return output
        case COMPRESSION_STATUS_OK:
          if produced == 0 && stream.src_size == 0 {
            throw CompressionFailedException("deflate stalled")
          }
        default:
          throw CompressionFailedException("deflate")
        }
      }
    }
  }
}

/// Raw inflate (RFC 1951, no zlib header or trailer), stopping immediately if the output would pass `limit`.
private func rawInflate(_ data: Data, limit: Int) throws -> Data {
  guard limit >= 0 else {
    throw InflateLimitExceededException(limit)
  }
  guard !data.isEmpty else {
    throw CompressionFailedException("inflate empty")
  }
  let bufferCapacity = min(chunkSize, max(limit + 1, 1))
  return try data.withUnsafeBytes { srcBuf in
    guard let srcPtr = srcBuf.bindMemory(to: UInt8.self).baseAddress else {
      throw CompressionFailedException("inflate empty")
    }
    let dstBuffer = UnsafeMutablePointer<UInt8>.allocate(capacity: bufferCapacity)
    defer { dstBuffer.deallocate() }

    var stream = compression_stream(
      dst_ptr: dstBuffer,
      dst_size: 0,
      src_ptr: srcPtr,
      src_size: 0,
      state: nil
    )
    guard compression_stream_init(&stream, COMPRESSION_STREAM_DECODE, COMPRESSION_ZLIB) == COMPRESSION_STATUS_OK else {
      throw CompressionFailedException("inflate init")
    }
    defer { compression_stream_destroy(&stream) }

    stream.src_ptr = srcPtr
    stream.src_size = data.count

    var output = Data()
    let flags = Int32(COMPRESSION_STREAM_FINALIZE.rawValue)
    while true {
      stream.dst_ptr = dstBuffer
      stream.dst_size = bufferCapacity
      let status = compression_stream_process(&stream, flags)
      let produced = bufferCapacity - stream.dst_size
      if produced > limit - output.count {
        throw InflateLimitExceededException(limit)
      }
      if produced > 0 {
        output.append(dstBuffer, count: produced)
      }
      switch status {
      case COMPRESSION_STATUS_END:
        return output
      case COMPRESSION_STATUS_OK:
        if produced == 0 && stream.src_size == 0 {
          throw CompressionFailedException("inflate truncated")
        }
      default:
        throw CompressionFailedException("inflate")
      }
    }
  }
}

/// PBKDF2-HMAC-SHA256 with 1,000,000 rounds; the derived key never leaves the phone.
private func deriveKey(password: Data, salt: Data) throws -> Data {
  var derived = Data(count: derivedKeyLength)
  let zero: UInt8 = 0
  let status: Int32 = withUnsafePointer(to: zero) { zeroPtr in
    derived.withUnsafeMutableBytes { derivedBuf in
      guard let derivedPtr = derivedBuf.bindMemory(to: UInt8.self).baseAddress else {
        return Int32(kCCMemoryFailure)
      }
      return password.withUnsafeBytes { passwordBuf in
        let passwordPtr = passwordBuf.bindMemory(to: Int8.self).baseAddress
          ?? UnsafeRawPointer(zeroPtr).assumingMemoryBound(to: Int8.self)
        return salt.withUnsafeBytes { saltBuf in
          let saltPtr = saltBuf.bindMemory(to: UInt8.self).baseAddress ?? zeroPtr
          return CCKeyDerivationPBKDF(
            CCPBKDFAlgorithm(kCCPBKDF2),
            passwordPtr,
            password.count,
            saltPtr,
            salt.count,
            CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256),
            pbkdf2Rounds,
            derivedPtr,
            derivedKeyLength
          )
        }
      }
    }
  }
  guard status == kCCSuccess else {
    throw KeyDerivationFailedException(status)
  }
  return derived
}

/// Sees every touch across the key window, including modals and sheets, without interfering with any gesture.
@MainActor
private final class ActivityRecognizer: UIGestureRecognizer, UIGestureRecognizerDelegate {
  private let onTouch: () -> Void

  init(onTouch: @escaping () -> Void) {
    self.onTouch = onTouch
    super.init(target: nil, action: nil)
    cancelsTouchesInView = false
    delaysTouchesBegan = false
    delaysTouchesEnded = false
    delegate = self
  }

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
    super.touchesBegan(touches, with: event)
    onTouch()
    state = .failed
  }

  func gestureRecognizer(
    _ gestureRecognizer: UIGestureRecognizer,
    shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer
  ) -> Bool {
    true
  }
}

@MainActor
private final class ActivityMonitor {
  private let notify: () -> Void
  private var lastSent: TimeInterval = 0
  private var recognizers: [(window: WeakWindow, recognizer: ActivityRecognizer)] = []
  private var observers: [NSObjectProtocol] = []

  init(notify: @escaping () -> Void) {
    self.notify = notify
  }

  func start() {
    guard observers.isEmpty else { return }
    attachToWindows()
    let center = NotificationCenter.default
    observers.append(
      center.addObserver(forName: UIWindow.didBecomeKeyNotification, object: nil, queue: .main) { [weak self] note in
        guard let window = note.object as? UIWindow else { return }
        MainActor.assumeIsolated {
          self?.attach(to: window)
        }
      }
    )
    for name in [UITextField.textDidChangeNotification, UITextView.textDidChangeNotification] {
      observers.append(
        center.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
          MainActor.assumeIsolated {
            self?.ping()
          }
        }
      )
    }
  }

  func stop() {
    for observer in observers {
      NotificationCenter.default.removeObserver(observer)
    }
    observers.removeAll()
    for entry in recognizers {
      entry.window.value?.removeGestureRecognizer(entry.recognizer)
    }
    recognizers.removeAll()
  }

  private func ping() {
    let now = ProcessInfo.processInfo.systemUptime
    if now - lastSent >= 1.0 {
      lastSent = now
      notify()
    }
  }

  private func attachToWindows() {
    for scene in UIApplication.shared.connectedScenes {
      guard let windowScene = scene as? UIWindowScene else { continue }
      for window in windowScene.windows {
        attach(to: window)
      }
    }
  }

  private func attach(to window: UIWindow) {
    recognizers.removeAll { $0.window.value == nil }
    if recognizers.contains(where: { $0.window.value === window }) {
      return
    }
    let recognizer = ActivityRecognizer { [weak self] in
      self?.ping()
    }
    window.addGestureRecognizer(recognizer)
    recognizers.append((WeakWindow(window), recognizer))
  }
}

private final class WeakWindow {
  weak var value: UIWindow?
  init(_ value: UIWindow) { self.value = value }
}

final class DeviceLockModule: Module {
  private var activity: ActivityMonitor?

  func definition() -> ModuleDefinition {
    Name("AqMoneyCrypto")
    Events("activity")

    OnStartObserving {
      Task { @MainActor [weak self] in
        guard let self else { return }
        let monitor = ActivityMonitor { [weak self] in
          self?.sendEvent("activity")
        }
        self.activity = monitor
        monitor.start()
      }
    }

    OnStopObserving {
      Task { @MainActor [weak self] in
        self?.activity?.stop()
        self?.activity = nil
      }
    }

    AsyncFunction("deflate") { (data: Data) async throws -> Data in
      try await Task.detached(priority: .userInitiated) {
        try rawDeflate(data)
      }.value
    }

    AsyncFunction("inflate") { (data: Data, limit: Int) async throws -> Data in
      try await Task.detached(priority: .userInitiated) {
        try rawInflate(data, limit: limit)
      }.value
    }

    AsyncFunction("stretch") { (password: Data, salt: Data) async throws -> Data in
      try await Task.detached(priority: .userInitiated) {
        try deriveKey(password: password, salt: salt)
      }.value
    }

    Function("biometryType") { () -> String in
      let context = LAContext()
      var error: NSError?
      _ = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error)
      switch context.biometryType {
      case .faceID: return "faceID"
      case .touchID: return "touchID"
      case .opticID: return "opticID"
      default: return "none"
      }
    }

    // The iOS Simulator Keychain ignores `.biometryCurrentSet` on SecItemCopyMatching, so evaluate
    // LocalAuthentication explicitly on Simulator; real devices prompt once via SecureStore itself.
    AsyncFunction("verifyBiometricsOnSimulator") { (reason: String) async -> Bool in
      #if targetEnvironment(simulator)
      let context = LAContext()
      return (try? await context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: reason)) ?? false
      #else
      return true
      #endif
    }
  }
}
