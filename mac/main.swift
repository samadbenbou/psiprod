// PSIPROD for Mac: the admin, Mail and Calendar of psiprod.com in their own window. The pages come from the website,
// so they are always up to date; this file only changes for the window, the menus, downloads and printing.
import Cocoa
import WebKit

enum App: Int, CaseIterable {
    case admin, mail, calendar

    var url: URL { URL(string: "https://psiprod.com/" + ["admin", "mail", "calendar"][rawValue])! }
    var title: String { [t("Administration", "Admin", "الإدارة"), t("Mail", "Mail", "البريد"), t("Calendrier", "Calendar", "التقويم")][rawValue] }
}

let appVersion = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "0"
let downloadPage = URL(string: "https://app.psiprod.com")!
let language = Bundle.main.preferredLocalizations.first?.prefix(2) ?? "fr"

func t(_ fr: String, _ en: String, _ ar: String) -> String { language == "ar" ? ar : language == "en" ? en : fr }

func isOurs(_ url: URL) -> Bool {
    guard let host = url.host else { return true } // blob:, about:, data:
    return host == "psiprod.com" || host.hasSuffix(".psiprod.com")
}

// Face ID / Touch ID sign-in and web notifications need an app signed with a paid Apple account: hidden from the pages.
let pageScript = """
delete window.PublicKeyCredential;
window.print = () => window.webkit.messageHandlers.print.postMessage(null);
"""

final class Browser: NSWindowController, NSWindowDelegate, NSToolbarDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, WKScriptMessageHandler {
    static var all: [Browser] = []
    let web: WKWebView
    private var wanted: URL?
    private var titleWatch: NSKeyValueObservation?

    init(configuration: WKWebViewConfiguration? = nil) {
        let configuration = configuration ?? {
            let c = WKWebViewConfiguration()
            c.applicationNameForUserAgent = "Version/18.0 Safari/605.1.15 PSIPROD-Mac/\(appVersion)"
            c.preferences.javaScriptCanOpenWindowsAutomatically = true
            return c
        }()
        // A window opened by a page shares its configuration, but needs its own handler for printing.
        let scripts = WKUserContentController()
        scripts.addUserScript(WKUserScript(source: pageScript, injectionTime: .atDocumentStart, forMainFrameOnly: false))
        configuration.userContentController = scripts
        web = WKWebView(frame: .zero, configuration: configuration)
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 840),
                              styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        super.init(window: window)
        scripts.add(WeakHandler(self), name: "print")
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        window.contentView = web
        window.minSize = NSSize(width: 480, height: 480)
        window.title = "PSIPROD"
        window.delegate = self
        window.isReleasedWhenClosed = false
        window.tabbingMode = .preferred
        window.center()
        let toolbar = NSToolbar(identifier: "main")
        toolbar.delegate = self
        toolbar.displayMode = .iconOnly
        window.toolbar = toolbar
        window.toolbarStyle = .unified
        titleWatch = web.observe(\.title) { [weak self] web, _ in
            if let title = web.title, !title.isEmpty { self?.window?.title = title }
        }
        Browser.all.append(self)
    }

    required init?(coder: NSCoder) { fatalError("not used") }

    func open(_ url: URL) {
        wanted = url
        web.load(URLRequest(url: url))
    }

    func windowWillClose(_ notification: Notification) {
        Browser.all.removeAll { $0 === self }
    }

    // MARK: Toolbar and menu actions

    private static let back = NSToolbarItem.Identifier("back"), apps = NSToolbarItem.Identifier("apps"), reload = NSToolbarItem.Identifier("reload")

    func toolbarDefaultItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] { [Self.back, .flexibleSpace, Self.apps, .flexibleSpace, Self.reload] }
    func toolbarAllowedItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] { toolbarDefaultItemIdentifiers(toolbar) }

    func toolbar(_ toolbar: NSToolbar, itemForItemIdentifier id: NSToolbarItem.Identifier, willBeInsertedIntoToolbar flag: Bool) -> NSToolbarItem? {
        if id == Self.apps {
            return NSToolbarItemGroup(itemIdentifier: id, titles: App.allCases.map(\.title), selectionMode: .momentary, labels: nil, target: self, action: #selector(chooseApp(_:)))
        }
        let item = NSToolbarItem(itemIdentifier: id)
        let isBack = id == Self.back
        item.label = isBack ? t("Retour", "Back", "رجوع") : t("Actualiser", "Reload", "تحديث")
        item.toolTip = item.label
        item.image = NSImage(systemSymbolName: isBack ? "chevron.backward" : "arrow.clockwise", accessibilityDescription: item.label)
        item.isBordered = true
        item.target = self
        item.action = isBack ? #selector(goBack(_:)) : #selector(reloadPage(_:))
        return item
    }

    @objc func chooseApp(_ sender: NSToolbarItemGroup) { if let app = App(rawValue: sender.selectedIndex) { open(app.url) } }
    @objc func goBack(_ sender: Any?) { web.goBack() }
    @objc func goForward(_ sender: Any?) { web.goForward() }
    @objc func reloadPage(_ sender: Any?) { if web.url == nil, let wanted { open(wanted) } else { web.reload() } }
    @objc func zoomIn(_ sender: Any?) { web.pageZoom = min(web.pageZoom + 0.1, 3) }
    @objc func zoomOut(_ sender: Any?) { web.pageZoom = max(web.pageZoom - 0.1, 0.5) }
    @objc func zoomReset(_ sender: Any?) { web.pageZoom = 1 }

    @objc func printPage(_ sender: Any?) {
        guard let window else { return }
        let info = NSPrintInfo.shared
        info.horizontalPagination = .fit
        let operation = web.printOperation(with: info)
        operation.view?.frame = NSRect(origin: .zero, size: info.paperSize)
        operation.runModal(for: window, delegate: nil, didRun: nil, contextInfo: nil)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) { printPage(nil) }

    // MARK: Navigation

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if action.shouldPerformDownload { return decisionHandler(.download) }
        let web = ["http", "https", "blob", "about", "data"].contains(url.scheme ?? "")
        // Other websites, e-mail and phone links open in the Mac's own apps. Frames inside a page stay there.
        if !web || (action.targetFrame?.isMainFrame ?? true) && !isOurs(url) {
            if action.targetFrame?.isMainFrame ?? true || action.navigationType == .linkActivated { NSWorkspace.shared.open(url) }
            return decisionHandler(.cancel)
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        let disposition = (response.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition") ?? ""
        decisionHandler(!response.canShowMIMEType || disposition.lowercased().hasPrefix("attachment") ? .download : .allow)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let e = error as NSError
        // Cancelled by another click, or turned into a download.
        if e.code == NSURLErrorCancelled || e.domain == "WebKitErrorDomain" { return }
        guard let window else { return }
        let alert = NSAlert()
        alert.messageText = t("PSIPROD ne s'ouvre pas", "PSIPROD cannot open", "تعذّر فتح PSIPROD")
        alert.informativeText = t("Vérifiez votre connexion internet, puis réessayez.", "Check your internet connection, then try again.", "تحقق من اتصال الإنترنت ثم أعد المحاولة.")
        alert.addButton(withTitle: t("Réessayer", "Try again", "إعادة المحاولة"))
        alert.addButton(withTitle: t("Fermer", "Close", "إغلاق"))
        let failed = e.userInfo[NSURLErrorFailingURLErrorKey] as? URL ?? wanted
        alert.beginSheetModal(for: window) { [weak self] answer in
            if answer == .alertFirstButtonReturn, let failed { self?.open(failed) }
        }
    }

    #if TEST
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let script = ProcessInfo.processInfo.environment["PSIPROD_JS"] else { return }
        webView.evaluateJavaScript(script) { result, error in print(result ?? error ?? "nothing"); fflush(stdout) }
    }
    #endif

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    // MARK: What pages ask for

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, !isOurs(url) || !["http", "https", "blob", "about", "data"].contains(url.scheme ?? "") {
            NSWorkspace.shared.open(url)
            return nil
        }
        let browser = Browser(configuration: configuration)
        if let window, let new = browser.window { window.addTabbedWindow(new, ordered: .above) }
        browser.window?.makeKeyAndOrderFront(nil)
        return browser.web
    }

    func webViewDidClose(_ webView: WKWebView) { window?.close() }

    private func ask(_ text: String, cancel: Bool, field: NSTextField? = nil, done: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = text
        alert.accessoryView = field
        alert.addButton(withTitle: "OK")
        if cancel { alert.addButton(withTitle: t("Annuler", "Cancel", "إلغاء")) }
        guard let window else { return done(false) }
        alert.beginSheetModal(for: window) { done($0 == .alertFirstButtonReturn) }
        if let field { alert.window.makeFirstResponder(field) }
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        ask(message, cancel: false) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        ask(message, cancel: true, done: completionHandler)
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 260, height: 24))
        field.stringValue = defaultText ?? ""
        ask(prompt, cancel: true, field: field) { completionHandler($0 ? field.stringValue : nil) }
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        guard let window else { return completionHandler(nil) }
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
    }

    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        // macOS asks the person itself the first time.
        decisionHandler(origin.host == "psiprod.com" || origin.host.hasSuffix(".psiprod.com") ? .grant : .deny)
    }

    // MARK: Downloads

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { start(download) }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { start(download) }

    private func start(_ download: WKDownload) {
        download.delegate = self
        Browser.downloads[ObjectIdentifier(download)] = (download, nil)
        // A window opened only for this file has nothing to show.
        if web.url == nil, web.backForwardList.currentItem == nil, Browser.all.count > 1 { window?.close() }
    }

    /// Kept until they end, with the place chosen for the file.
    static var downloads: [ObjectIdentifier: (download: WKDownload, file: URL?)] = [:]

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        #if TEST
        // NSTemporaryDirectory() does not follow TMPDIR, so the test names its folder.
        print("download starts:", suggestedFilename)
        fflush(stdout)
        completionHandler(URL(fileURLWithPath: ProcessInfo.processInfo.environment["PSIPROD_FILES"]!).appendingPathComponent(suggestedFilename))
        #else
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        panel.directoryURL = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
        guard panel.runModal() == .OK, let file = panel.url else { return completionHandler(nil) }
        // The person already agreed to replace it in the panel; WebKit refuses to write over a file.
        try? FileManager.default.removeItem(at: file)
        Browser.downloads[ObjectIdentifier(download)]?.file = file
        completionHandler(file)
        #endif
    }

    func downloadDidFinish(_ download: WKDownload) {
        if let file = Browser.downloads.removeValue(forKey: ObjectIdentifier(download))?.file { NSWorkspace.shared.activateFileViewerSelecting([file]) }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        #if TEST
        print("download failed:", error)
        fflush(stdout)
        #endif
        let chosen = Browser.downloads.removeValue(forKey: ObjectIdentifier(download))?.file
        if chosen == nil || (error as NSError).code == NSURLErrorCancelled { return }
        let alert = NSAlert()
        alert.messageText = t("Le téléchargement n'a pas abouti. Réessayez.", "The download did not finish. Try again.", "لم يكتمل التنزيل. أعد المحاولة.")
        alert.runModal()
    }
}

/// The page keeps its message handler alive; this lets a closed window go.
final class WeakHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?
    init(_ target: WKScriptMessageHandler) { self.target = target }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) { target?.userContentController(controller, didReceive: message) }
}

final class Delegate: NSObject, NSApplicationDelegate {
    private var current: Browser { (NSApp.keyWindow?.windowController ?? NSApp.mainWindow?.windowController) as? Browser ?? Browser.all.last ?? newWindow() }

    @discardableResult private func newWindow(_ url: URL = App.admin.url) -> Browser {
        let browser = Browser()
        if Browser.all.count == 1 { browser.window?.setFrameAutosaveName("main") }
        browser.open(url)
        browser.showWindow(nil)
        return browser
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.mainMenu = menu()
        #if TEST
        newWindow(URL(string: ProcessInfo.processInfo.environment["PSIPROD_URL"] ?? "") ?? App.admin.url)
        #else
        newWindow()
        checkForUpdate(quiet: true)
        #endif
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldHandleReopen(_ app: NSApplication, hasVisibleWindows: Bool) -> Bool {
        if !hasVisibleWindows { newWindow() }
        return true
    }

    @objc func openApp(_ sender: NSMenuItem) { if let app = App(rawValue: sender.tag) { current.open(app.url); current.showWindow(nil) } }
    @objc func openWindow(_ sender: Any?) { newWindow() }
    @objc func updateNow(_ sender: Any?) { checkForUpdate(quiet: false) }

    // MARK: New versions of the Mac app, published on GitHub by .github/workflows/mac.yml

    private struct Release: Decodable {
        struct Asset: Decodable { let name: String }
        let assets: [Asset]
    }

    private func checkForUpdate(quiet: Bool) {
        let url = URL(string: "https://api.github.com/repos/samadbenbou/psiprod/releases/latest")!
        URLSession.shared.dataTask(with: url) { data, _, _ in
            let release = data.flatMap { try? JSONDecoder().decode(Release.self, from: $0) }
            let latest = release?.assets.map(\.name).first { $0.hasPrefix("PSIPROD-Mac-") && $0.hasSuffix(".dmg") }?.dropFirst(12).dropLast(4)
            DispatchQueue.main.async {
                let alert = NSAlert()
                if let latest, String(latest).compare(appVersion, options: .numeric) == .orderedDescending {
                    alert.messageText = t("Nouvelle version \(latest) disponible", "New version \(latest) available", "يتوفر إصدار جديد \(latest)")
                    alert.informativeText = t("Téléchargez-la, puis glissez-la dans Applications à la place de l'ancienne. Vous restez connecté.",
                                              "Download it, then drag it to Applications to replace the old one. You stay signed in.",
                                              "نزّله ثم اسحبه إلى مجلد التطبيقات بدل القديم. ستبقى مسجّل الدخول.")
                    alert.addButton(withTitle: t("Télécharger", "Download", "تنزيل"))
                    alert.addButton(withTitle: t("Plus tard", "Later", "لاحقًا"))
                    if alert.runModal() == .alertFirstButtonReturn { NSWorkspace.shared.open(downloadPage) }
                } else if !quiet {
                    alert.messageText = release == nil ? t("Impossible de vérifier. Réessayez plus tard.", "Could not check. Try again later.", "تعذّر التحقق. حاول لاحقًا.")
                        : t("PSIPROD \(appVersion) est à jour.", "PSIPROD \(appVersion) is up to date.", "PSIPROD \(appVersion) محدّث.")
                    alert.runModal()
                }
            }
        }.resume()
    }

    // MARK: Menu

    private func menu() -> NSMenu {
        func item(_ title: String, _ action: Selector?, _ key: String = "", _ modifiers: NSEvent.ModifierFlags = .command, target: AnyObject? = nil, tag: Int = 0) -> NSMenuItem {
            let i = NSMenuItem(title: title, action: action, keyEquivalent: key)
            i.keyEquivalentModifierMask = modifiers
            i.target = target
            i.tag = tag
            return i
        }
        let menus: [(String, [NSMenuItem])] = [
            ("PSIPROD", [
                item(t("À propos de PSIPROD", "About PSIPROD", "حول PSIPROD"), #selector(NSApplication.orderFrontStandardAboutPanel(_:))),
                item(t("Rechercher une mise à jour…", "Check for Updates…", "البحث عن تحديث…"), #selector(updateNow(_:)), target: self),
                .separator(),
                item(t("Masquer PSIPROD", "Hide PSIPROD", "إخفاء PSIPROD"), #selector(NSApplication.hide(_:)), "h"),
                item(t("Quitter PSIPROD", "Quit PSIPROD", "إنهاء PSIPROD"), #selector(NSApplication.terminate(_:)), "q"),
            ]),
            (t("Fichier", "File", "ملف"), [
                item(t("Nouvelle fenêtre", "New Window", "نافذة جديدة"), #selector(openWindow(_:)), "n", target: self),
                item(t("Fermer", "Close", "إغلاق"), #selector(NSWindow.performClose(_:)), "w"),
                .separator(),
                item(t("Imprimer…", "Print…", "طباعة…"), #selector(Browser.printPage(_:)), "p"),
            ]),
            (t("Édition", "Edit", "تحرير"), [
                item(t("Annuler", "Undo", "تراجع"), Selector(("undo:")), "z"),
                item(t("Rétablir", "Redo", "إعادة"), Selector(("redo:")), "z", [.command, .shift]),
                .separator(),
                item(t("Couper", "Cut", "قص"), #selector(NSText.cut(_:)), "x"),
                item(t("Copier", "Copy", "نسخ"), #selector(NSText.copy(_:)), "c"),
                item(t("Coller", "Paste", "لصق"), #selector(NSText.paste(_:)), "v"),
                item(t("Tout sélectionner", "Select All", "تحديد الكل"), #selector(NSText.selectAll(_:)), "a"),
            ]),
            (t("Présentation", "View", "عرض"), App.allCases.map { item($0.title, #selector(openApp(_:)), "\($0.rawValue + 1)", target: self, tag: $0.rawValue) } + [
                .separator(),
                item(t("Retour", "Back", "رجوع"), #selector(Browser.goBack(_:)), "["),
                item(t("Suivant", "Forward", "التالي"), #selector(Browser.goForward(_:)), "]"),
                item(t("Actualiser", "Reload", "تحديث"), #selector(Browser.reloadPage(_:)), "r"),
                .separator(),
                item(t("Agrandir", "Zoom In", "تكبير"), #selector(Browser.zoomIn(_:)), "+"),
                item(t("Réduire", "Zoom Out", "تصغير"), #selector(Browser.zoomOut(_:)), "-"),
                item(t("Taille réelle", "Actual Size", "الحجم الفعلي"), #selector(Browser.zoomReset(_:)), "0"),
                item(t("Plein écran", "Full Screen", "ملء الشاشة"), #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control]),
            ]),
            (t("Fenêtre", "Window", "نافذة"), [
                item(t("Placer dans le Dock", "Minimize", "تصغير إلى Dock"), #selector(NSWindow.performMiniaturize(_:)), "m"),
            ]),
        ]
        let bar = NSMenu()
        for (title, items) in menus {
            let holder = NSMenuItem()
            holder.submenu = NSMenu(title: title)
            items.forEach(holder.submenu!.addItem)
            bar.addItem(holder)
        }
        NSApp.windowsMenu = bar.items.last?.submenu
        return bar
    }
}

let app = NSApplication.shared
let delegate = Delegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
