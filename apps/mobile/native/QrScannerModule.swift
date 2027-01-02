import AVFoundation
internal import ExpoModulesCore
import Foundation
import UIKit

@MainActor
private final class QrScannerViewController: UIViewController,
  AVCaptureMetadataOutputObjectsDelegate,
  UIAdaptivePresentationControllerDelegate
{
  private let subtitleText: String
  private let onFinish: ([String: String]) -> Void
  private let session = AVCaptureSession()
  private let sessionQueue = DispatchQueue(label: "app.aqmoney.qr-scanner")
  private var previewLayer: AVCaptureVideoPreviewLayer?
  private var finished = false

  init(title: String, subtitle: String, onFinish: @escaping ([String: String]) -> Void) {
    self.subtitleText = subtitle
    self.onFinish = onFinish
    super.init(nibName: nil, bundle: nil)
    self.title = title
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .black
    navigationItem.rightBarButtonItem = UIBarButtonItem(
      barButtonSystemItem: .close,
      target: self,
      action: #selector(closeTapped)
    )
    navigationController?.presentationController?.delegate = self
    configureCamera()
    configureOverlay()
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    previewLayer?.frame = view.bounds
  }

  // Called again when the reader starts to swipe the sheet away and lets it go.
  override func viewWillAppear(_ animated: Bool) {
    super.viewWillAppear(animated)
    guard previewLayer != nil else { return }
    let captureSession = session
    sessionQueue.async {
      if !captureSession.isRunning {
        captureSession.startRunning()
      }
    }
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    // Not before the sheet is up: one on its way cannot be dismissed.
    if previewLayer == nil {
      finish(["status": "unavailable"])
    }
  }

  override func viewWillDisappear(_ animated: Bool) {
    super.viewWillDisappear(animated)
    stopSession()
  }

  /// Without a camera there is no preview layer.
  private func configureCamera() {
    guard let device = AVCaptureDevice.default(for: .video),
          let input = try? AVCaptureDeviceInput(device: device),
          session.canAddInput(input)
    else { return }
    session.addInput(input)
    let output = AVCaptureMetadataOutput()
    guard session.canAddOutput(output) else { return }
    session.addOutput(output)
    output.setMetadataObjectsDelegate(self, queue: .main)
    output.metadataObjectTypes = [.qr]

    let preview = AVCaptureVideoPreviewLayer(session: session)
    preview.videoGravity = .resizeAspectFill
    preview.frame = view.bounds
    view.layer.addSublayer(preview)
    previewLayer = preview
  }

  private func configureOverlay() {
    let frameView = UIView()
    frameView.translatesAutoresizingMaskIntoConstraints = false
    frameView.layer.borderColor = UIColor.white.withAlphaComponent(0.85).cgColor
    frameView.layer.borderWidth = 2.5
    frameView.layer.cornerRadius = 24
    frameView.layer.cornerCurve = .continuous
    frameView.isUserInteractionEnabled = false
    view.addSubview(frameView)

    let pill = UIVisualEffectView(effect: UIBlurEffect(style: .systemChromeMaterialDark))
    pill.translatesAutoresizingMaskIntoConstraints = false
    pill.layer.cornerRadius = 16
    pill.layer.cornerCurve = .continuous
    pill.clipsToBounds = true
    view.addSubview(pill)

    let label = UILabel()
    label.translatesAutoresizingMaskIntoConstraints = false
    label.text = subtitleText
    label.textColor = .white
    label.font = .preferredFont(forTextStyle: .footnote)
    label.textAlignment = .center
    label.numberOfLines = 0
    pill.contentView.addSubview(label)

    NSLayoutConstraint.activate([
      frameView.centerXAnchor.constraint(equalTo: view.centerXAnchor),
      frameView.centerYAnchor.constraint(equalTo: view.centerYAnchor, constant: -24),
      frameView.widthAnchor.constraint(equalTo: view.widthAnchor, multiplier: 0.66),
      frameView.heightAnchor.constraint(equalTo: frameView.widthAnchor),

      pill.leadingAnchor.constraint(greaterThanOrEqualTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 24),
      pill.trailingAnchor.constraint(lessThanOrEqualTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -24),
      pill.centerXAnchor.constraint(equalTo: view.centerXAnchor),
      pill.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -24),

      label.topAnchor.constraint(equalTo: pill.contentView.topAnchor, constant: 10),
      label.bottomAnchor.constraint(equalTo: pill.contentView.bottomAnchor, constant: -10),
      label.leadingAnchor.constraint(equalTo: pill.contentView.leadingAnchor, constant: 16),
      label.trailingAnchor.constraint(equalTo: pill.contentView.trailingAnchor, constant: -16),
    ])
  }

  private func stopSession() {
    let captureSession = session
    sessionQueue.async {
      if captureSession.isRunning {
        captureSession.stopRunning()
      }
    }
  }

  private func finish(_ result: [String: String]) {
    guard !finished else { return }
    finished = true
    stopSession()
    dismiss(animated: true) { [onFinish] in
      onFinish(result)
    }
  }

  @objc private func closeTapped() {
    finish(["status": "cancelled"])
  }

  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
    guard !finished else { return }
    finished = true
    stopSession()
    onFinish(["status": "cancelled"])
  }

  nonisolated func metadataOutput(
    _ output: AVCaptureMetadataOutput,
    didOutput metadataObjects: [AVMetadataObject],
    from connection: AVCaptureConnection
  ) {
    guard let object = metadataObjects.first as? AVMetadataMachineReadableCodeObject,
          object.type == .qr,
          let code = object.stringValue,
          !code.isEmpty
    else { return }
    Task { @MainActor in
      guard !self.finished else { return }
      UINotificationFeedbackGenerator().notificationOccurred(.success)
      self.finish(["status": "scanned", "code": code])
    }
  }
}

final class QrScannerModule: Module {
  func definition() -> ModuleDefinition {
    Name("AqMoneyQrScanner")

    Function("isAvailable") { () -> Bool in
      AVCaptureDevice.default(for: .video) != nil
    }

    AsyncFunction("scan") { (title: String, subtitle: String) async -> [String: String] in
      guard AVCaptureDevice.default(for: .video) != nil else {
        return ["status": "unavailable"]
      }

      let auth = AVCaptureDevice.authorizationStatus(for: .video)
      let granted: Bool
      switch auth {
      case .authorized:
        granted = true
      case .notDetermined:
        granted = await AVCaptureDevice.requestAccess(for: .video)
      default:
        granted = false
      }
      guard granted else {
        return ["status": "denied"]
      }

      return await withCheckedContinuation { continuation in
        Task { @MainActor in
          guard let window = UIApplication.shared.connectedScenes
            .compactMap({ $0 as? UIWindowScene })
            .flatMap(\.windows)
            .first(where: \.isKeyWindow),
            var presenter = window.rootViewController
          else {
            continuation.resume(returning: ["status": "unavailable"])
            return
          }
          while let next = presenter.presentedViewController, !next.isBeingDismissed {
            presenter = next
          }

          let scanner = QrScannerViewController(title: title, subtitle: subtitle) { result in
            continuation.resume(returning: result)
          }
          let nav = UINavigationController(rootViewController: scanner)
          nav.modalPresentationStyle = .pageSheet
          presenter.present(nav, animated: true)
          // Refused, as while another sheet comes or goes: nothing else would end the scan.
          if nav.presentingViewController == nil {
            continuation.resume(returning: ["status": "unavailable"])
          }
        }
      }
    }
  }
}
