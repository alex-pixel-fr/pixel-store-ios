import UIKit
import WebKit
import AVFoundation

/// Sert les fichiers web embarqués via un schéma custom
/// `pixelstore://localhost/…` (même modèle que pixel-messages-ios /
/// pixel-compte-ios).
///
/// Pourquoi pas file:// ? Dans WKWebView, file:// n'est pas un contexte
/// sécurisé fiable : localStorage y est capricieux. Un schéma custom servi
/// par WKURLSchemeHandler avec un hôte `localhost` est traité comme un
/// contexte sécurisé par WebKit : localStorage (notes, tâches, favoris,
/// scores des mini-apps) persiste entre les lancements. Le schéma `https`
/// lui-même ne peut pas être intercepté (réservé par WKWebView).
///
/// Contrairement au modèle d'origine, les sous-dossiers sont servis
/// (icons/<package>.png) avec protection anti path-traversal.
final class LocalSchemeHandler: NSObject, WKURLSchemeHandler {
    private let mimeTypes: [String: String] = [
        "html": "text/html; charset=utf-8",
        "js": "text/javascript; charset=utf-8",
        "css": "text/css; charset=utf-8",
        "png": "image/png",
        "jpg": "image/jpeg",
        "svg": "image/svg+xml",
        "json": "application/json",
        "webmanifest": "application/manifest+json"
    ]

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url else {
            urlSchemeTask.didFailWithError(URLError(.badURL))
            return
        }
        var path = url.path
        if path.isEmpty || path == "/" { path = "/index.html" }
        // Anti path-traversal : chemin relatif propre, sans "..".
        let relative = String(path.drop(while: { $0 == "/" }))
        let parts = relative.split(separator: "/").map(String.init)
        guard !parts.isEmpty,
              !parts.contains(".."),
              let webRoot = Bundle.main.resourceURL?.appendingPathComponent("Web")
        else {
            return notFound(urlSchemeTask, url)
        }
        var fileURL = webRoot
        for part in parts { fileURL.appendPathComponent(part) }
        // Le fichier final doit rester sous Web/.
        guard fileURL.standardizedFileURL.path.hasPrefix(webRoot.standardizedFileURL.path),
              let data = try? Data(contentsOf: fileURL) else {
            return notFound(urlSchemeTask, url)
        }
        let ext = fileURL.pathExtension.lowercased()
        let response = HTTPURLResponse(
            url: url,
            statusCode: 200,
            httpVersion: "HTTP/1.1",
            headerFields: [
                "Content-Type": mimeTypes[ext] ?? "application/octet-stream",
                "Content-Length": "\(data.count)",
                "Cache-Control": "no-cache"
            ])!
        urlSchemeTask.didReceive(response)
        urlSchemeTask.didReceive(data)
        urlSchemeTask.didFinish()
    }

    private func notFound(_ task: WKURLSchemeTask, _ url: URL) {
        let response = HTTPURLResponse(url: url, statusCode: 404,
                                       httpVersion: "HTTP/1.1",
                                       headerFields: ["Content-Type": "text/plain"])!
        task.didReceive(response)
        task.didReceive(Data("Not found".utf8))
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {
        // Réponses synchrones : rien à annuler.
    }
}

final class ViewController: UIViewController, WKNavigationDelegate,
                            WKUIDelegate, WKScriptMessageHandler {
    private var webView: WKWebView!

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground

        let configuration = WKWebViewConfiguration()
        configuration.setURLSchemeHandler(LocalSchemeHandler(), forURLScheme: "pixelstore")
        // Données persistantes (favoris, notes, scores en localStorage).
        configuration.websiteDataStore = .default()
        configuration.allowsInlineMediaPlayback = true
        // Pont natif minimal : lampe LED réelle + vibration, que le web
        // iOS ne sait pas faire. window.webkit.messageHandlers.pixelNative
        configuration.userContentController.add(self, name: "pixelNative")

        let nativeFlag = WKUserScript(
            source: "window.__PIXEL_NATIVE__ = true;",
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true)
        configuration.userContentController.addUserScript(nativeFlag)

        webView = WKWebView(frame: view.bounds, configuration: configuration)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.scrollView.bounces = false
        webView.allowsBackForwardNavigationGestures = false
        view.addSubview(webView)

        if let url = URL(string: "pixelstore://localhost/index.html") {
            webView.load(URLRequest(url: url))
        }
    }

    // Liens externes (App Store, Google Play) : ouverts hors appli,
    // jamais de navigation distante dans la WebView. Les fetch() https
    // des mini-apps (météo) ne passent pas par ici.
    func webView(_ webView: WKWebView,
                 decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.cancel)
            return
        }
        if url.scheme == "pixelstore" || url.scheme == "about" {
            decisionHandler(.allow)
        } else if navigationAction.targetFrame?.isMainFrame == false,
                  url.scheme == "https" || url.scheme == "http" {
            // Cadres intégrés des mini-apps (carte OpenStreetMap,
            // navigateur simplifié, lecteur PDF) : https en sous-cadre
            // seulement, jamais en page principale.
            decisionHandler(.allow)
        } else {
            if navigationAction.navigationType == .linkActivated {
                UIApplication.shared.open(url)
            }
            decisionHandler(.cancel)
        }
    }

    // window.open(...) des mini-apps (actualités, recherche) :
    // ouvert hors appli, pas de fenêtre WebView orpheline.
    func webView(_ webView: WKWebView,
                 createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction,
                 windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url {
            UIApplication.shared.open(url)
        }
        return nil
    }

    // Micro/caméra (dictaphone, sonomètre, accordeur, filtres photo) :
    // iOS demande l'autorisation système via les clés Info.plist,
    // on accorde côté WebView.
    @available(iOS 15.0, *)
    func webView(_ webView: WKWebView,
                 requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo,
                 type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(.grant)
    }

    // MARK: - Pont natif (lampe, vibration)

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        guard message.name == "pixelNative",
              let body = message.body as? [String: Any],
              let action = body["action"] as? String else { return }
        switch action {
        case "torch":
            let on = body["on"] as? Bool ?? false
            let ok = setTorch(on)
            webView.evaluateJavaScript(
                "window.__torchResult && window.__torchResult(\(ok), \(on))",
                completionHandler: nil)
        case "vibrate":
            UINotificationFeedbackGenerator().notificationOccurred(.success)
        default:
            break
        }
    }

    /// Allume/éteint la LED. Retourne false si l'appareil n'a pas de
    /// torche ou si l'accès est refusé : la mini-app retombe alors sur
    /// l'écran blanc, en le disant.
    private func setTorch(_ on: Bool) -> Bool {
        guard let device = AVCaptureDevice.default(for: .video),
              device.hasTorch else { return false }
        do {
            try device.lockForConfiguration()
            device.torchMode = on ? .on : .off
            device.unlockForConfiguration()
            return true
        } catch {
            return false
        }
    }
}
