import UIKit
import WebKit
import ObjectiveC
import Capacitor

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
        hideFormAccessoryBar()
    }

    // 1.4.0 (KB-4, docs/keyboard-plan.md): no ‹ › ✓ bar over the keyboard.
    // WKWebView offers no setting for it, so its content view is given a
    // subclass whose inputAccessoryView is nil — the technique of the official
    // Capacitor Keyboard plugin, without adding the plugin. The page closes the
    // keyboard itself (a tap outside a field or a scroll, keyboard.js KB-2).
    private func hideFormAccessoryBar() {
        guard let content = webView?.scrollView.subviews.first(where: {
            String(describing: type(of: $0)).hasPrefix("WKContent")
        }) else { return }
        let base: AnyClass = type(of: content)
        let name = NSStringFromClass(base) + "_StackdNoAccessory"
        var noBar: AnyClass? = NSClassFromString(name)
        if noBar == nil, let made = objc_allocateClassPair(base, name, 0) {
            let getter: @convention(block) (AnyObject) -> UIView? = { _ in nil }
            class_addMethod(made, #selector(getter: UIResponder.inputAccessoryView),
                            imp_implementationWithBlock(getter), "@@:")
            objc_registerClassPair(made)
            noBar = made
        }
        if let cls = noBar { object_setClass(content, cls) }
    }
}
