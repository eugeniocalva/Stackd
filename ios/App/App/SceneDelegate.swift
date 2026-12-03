import UIKit
import Capacitor
import Speech
import AVFoundation

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = StackdBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

// 1.3.1: since the iOS 26 SDK every UIScrollView draws a "scroll edge effect"
// under the status bar and the home indicator, and the iOS 27 SDK (Xcode 27,
// build 10304) applies it to the scroll view inside the WKWebView, so a
// solid strip covered the status bar. The page draws its own header under
// the status bar (viewport-fit=cover + --safe-top), so both effects stay off.
class StackdBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        if #available(iOS 26.0, *) {
            webView?.scrollView.topEdgeEffect.isHidden = true
            webView?.scrollView.bottomEdgeEffect.isHidden = true
        }
        // Add by voice P0 speech test (voice/p0-speech-lab branch only)
        bridge?.registerPluginInstance(SpeechLabPlugin())
    }
}

// Add by voice — P0 speech test (docs/voice-assistant-prd.md §10).
// THROWAWAY: voice/p0-speech-lab branch only. On-device recognition is
// REQUIRED (requiresOnDeviceRecognition): a phone that cannot do it answers
// 'unavailable' instead of sending audio to Apple. Same JS contract as the
// Android SpeechLabPlugin: status / start / stop / cancel, events partial,
// final, error, state. Everything touching the engine runs on the main queue.
@objc(SpeechLabPlugin)
public class SpeechLabPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SpeechLabPlugin"
    public let jsName = "SpeechLab"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise)
    ]

    private let engine = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var token = UUID()
    private var startedAt = Date()
    private var tapInstalled = false

    private func ms() -> Int { Int(Date().timeIntervalSince(startedAt) * 1000) }

    private static func machine() -> String {
        var info = utsname()
        uname(&info)
        let mirror = Mirror(reflecting: info.machine)
        return mirror.children.reduce("") { acc, el in
            guard let v = el.value as? Int8, v != 0 else { return acc }
            return acc + String(UnicodeScalar(UInt8(v)))
        }
    }

    private static func speechAuthName(_ s: SFSpeechRecognizerAuthorizationStatus) -> String {
        switch s {
        case .authorized: return "granted"
        case .denied: return "denied"
        case .restricted: return "restricted"
        case .notDetermined: return "prompt"
        @unknown default: return "unknown"
        }
    }

    private static func micName() -> String {
        if #available(iOS 17.0, *) {
            switch AVAudioApplication.shared.recordPermission {
            case .granted: return "granted"
            case .denied: return "denied"
            case .undetermined: return "prompt"
            @unknown default: return "unknown"
            }
        }
        switch AVAudioSession.sharedInstance().recordPermission {
        case .granted: return "granted"
        case .denied: return "denied"
        case .undetermined: return "prompt"
        @unknown default: return "unknown"
        }
    }

    @objc func status(_ call: CAPPluginCall) {
        let lang = call.getString("lang") ?? "en-US"
        let rec = SFSpeechRecognizer(locale: Locale(identifier: lang))
        // round 2: on-device support per English variant
        let wanted = (call.getArray("langs") ?? []).compactMap { $0 as? String }
        let langs: [[String: Any]] = wanted.map { code in
            let r = SFSpeechRecognizer(locale: Locale(identifier: code))
            return ["lang": code, "exists": r != nil, "onDevice": r?.supportsOnDeviceRecognition ?? false]
        }
        call.resolve([
            "langs": langs,
            "platform": "ios",
            "release": UIDevice.current.systemVersion,
            "device": SpeechLabPlugin.machine(),
            "recognitionAvailable": rec?.isAvailable ?? false,
            "onDeviceAvailable": rec?.supportsOnDeviceRecognition ?? false,
            "speechAuth": SpeechLabPlugin.speechAuthName(SFSpeechRecognizer.authorizationStatus()),
            "permission": SpeechLabPlugin.micName()
        ])
    }

    private func requestMic(_ done: @escaping (Bool) -> Void) {
        if #available(iOS 17.0, *) {
            AVAudioApplication.requestRecordPermission(completionHandler: done)
        } else {
            AVAudioSession.sharedInstance().requestRecordPermission(done)
        }
    }

    @objc func start(_ call: CAPPluginCall) {
        let lang = call.getString("lang") ?? "en-US"
        let hints = (call.getArray("hints") ?? []).compactMap { $0 as? String }
        SFSpeechRecognizer.requestAuthorization { status in
            DispatchQueue.main.async {
                guard status == .authorized else {
                    call.reject("speech recognition not allowed", "denied")
                    return
                }
                self.requestMic { granted in
                    DispatchQueue.main.async {
                        guard granted else {
                            call.reject("microphone not allowed", "denied")
                            return
                        }
                        self.begin(call, lang: lang, hints: hints)
                    }
                }
            }
        }
    }

    private func begin(_ call: CAPPluginCall, lang: String, hints: [String]) {
        teardown()
        guard let rec = SFSpeechRecognizer(locale: Locale(identifier: lang)) else {
            call.reject("no recognizer for \(lang)", "unsupported")
            return
        }
        guard rec.supportsOnDeviceRecognition else {
            call.reject("on-device recognition is not supported for \(lang) on this iPhone", "unavailable")
            return
        }
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.record, mode: .measurement, options: .duckOthers)
            try session.setActive(true, options: .notifyOthersOnDeactivation)
        } catch {
            call.reject("audio session: \(error.localizedDescription)", "audio")
            return
        }
        let req = SFSpeechAudioBufferRecognitionRequest()
        req.shouldReportPartialResults = true
        req.requiresOnDeviceRecognition = true
        if #available(iOS 16.0, *) { req.addsPunctuation = true }
        // round 2 (D28): the user's own names as hints, kept on the phone
        req.contextualStrings = Array(hints.prefix(100))
        request = req

        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak req] buffer, _ in
            req?.append(buffer)
        }
        tapInstalled = true
        engine.prepare()
        do {
            try engine.start()
        } catch {
            teardown()
            call.reject("audio engine: \(error.localizedDescription)", "audio")
            return
        }

        let mine = UUID()
        token = mine
        startedAt = Date()
        task = rec.recognitionTask(with: req) { [weak self] result, error in
            DispatchQueue.main.async {
                guard let self = self, self.token == mine else { return }
                if let result = result {
                    if result.isFinal {
                        let texts = result.transcriptions.prefix(5).map { $0.formattedString }
                        self.notifyListeners("final", data: ["texts": Array(texts), "ms": self.ms(), "mode": "ondevice", "hints": hints.count])
                        self.token = UUID()
                        self.teardown()
                        return
                    }
                    self.notifyListeners("partial", data: ["text": result.bestTranscription.formattedString])
                }
                if let error = error {
                    let ns = error as NSError
                    self.notifyListeners("error", data: [
                        "code": ns.code, "name": ns.domain, "message": ns.localizedDescription,
                        "ms": self.ms(), "mode": "ondevice"
                    ])
                    self.token = UUID()
                    self.teardown()
                }
            }
        }
        notifyListeners("state", data: ["state": "ready"])
        call.resolve(["mode": "ondevice"])
    }

    // End of speech: stop feeding audio and let the recognizer finish.
    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.stopAudio()
            self.request?.endAudio()
            self.notifyListeners("state", data: ["state": "end"])
            call.resolve()
        }
    }

    @objc func cancel(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.token = UUID()
            self.task?.cancel()
            self.teardown()
            call.resolve()
        }
    }

    private func stopAudio() {
        if engine.isRunning { engine.stop() }
        if tapInstalled {
            engine.inputNode.removeTap(onBus: 0)
            tapInstalled = false
        }
    }

    private func teardown() {
        stopAudio()
        request?.endAudio()
        request = nil
        task = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
}
