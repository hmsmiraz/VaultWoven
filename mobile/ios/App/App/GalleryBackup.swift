import UIKit
import WebKit
import Capacitor
import Photos
import PhotosUI
import UniformTypeIdentifiers
import UserNotifications
import Network
import CryptoKit
import BackgroundTasks

class VaultController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(GalleryBackup())
        let edge = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(handleBack(_:)))
        edge.edges = .left
        webView?.addGestureRecognizer(edge)
    }

    @objc private func handleBack(_ gesture: UIScreenEdgePanGestureRecognizer) {
        guard gesture.state == .ended,
              gesture.translation(in: gesture.view).x > 50 else { return }
        webView?.evaluateJavaScript("window.dispatchEvent(new Event('vaultwoven:back', {cancelable:true}))", completionHandler: nil)
    }
}

@objc(GalleryBackup)
public final class GalleryBackup: CAPPlugin, CAPBridgedPlugin, PHPhotoLibraryChangeObserver, UIDocumentPickerDelegate {
    public let identifier = "GalleryBackup"
    public let jsName = "GalleryBackup"
    public let pluginMethods: [CAPPluginMethod] = [
        "appearance", "status", "access", "alerts", "albums", "configure",
        "pause", "scan", "next", "finish", "read", "save"
    ].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    private static let refreshQueue = OperationQueue()
    private static let store = UserDefaults.standard
    private static let taskID = "app.vaultwoven.mobile.check"
    private static var prefs: [String: Any] { store.dictionary(forKey: "backup") ?? [:] }
    private static var permission: String {
        switch PHPhotoLibrary.authorizationStatus(for: .readWrite) {
        case .authorized: return "Full"
        case .limited: return "Selected"
        default: return "None"
        }
    }
    private struct Entry {
        let asset: PHAsset
        let album: String
        let fingerprint: String
    }
    private static func list(_ prefs: [String: Any], stopAtFirst: Bool = false) -> [Entry] {
        guard permission != "None", let ids = prefs["albums"] as? [String],
              let key = prefs["key"] as? String else { return [] }
        let options = PHFetchOptions()
        options.predicate = NSPredicate(format: "mediaType IN %@", prefs["videos"] as? Bool == true ? [1, 2] : [1])
        options.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
        var seen = Set<String>()
        var result = [Entry]()
        let completed = Set(store.stringArray(forKey: "verified." + key) ?? [])
        func collect(_ assets: PHFetchResult<PHAsset>, _ title: String) {
            assets.enumerateObjects { asset, _, stop in
                if stopAtFirst && !result.isEmpty { stop.pointee = true; return }
                guard seen.insert(asset.localIdentifier).inserted else { return }
                let stamp = asset.modificationDate?.timeIntervalSince1970 ?? 0
                let hash = SHA256.hash(data: Data((asset.localIdentifier + "|" + String(stamp)).utf8))
                let fingerprint = hash.map { String(format: "%02x", $0) }.joined()
                if !completed.contains(fingerprint) {
                    result.append(Entry(asset: asset, album: title, fingerprint: fingerprint))
                }
            }
        }
        if ids.contains("*") {
            collect(PHAsset.fetchAssets(with: options), "Photos")
        } else {
            PHAssetCollection.fetchAssetCollections(withLocalIdentifiers: ids, options: nil).enumerateObjects { album, _, _ in
                collect(PHAsset.fetchAssets(in: album, options: options), album.localizedTitle ?? "Photos")
            }
        }
        return result
    }
    private static func schedule() {
        BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: taskID)
        guard prefs["enabled"] as? Bool == true else { return }
        let request = BGAppRefreshTaskRequest(identifier: taskID)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 1800)
        try? BGTaskScheduler.shared.submit(request)
    }
    private static func notify(_ text: String) {
        let content = UNMutableNotificationContent()
        content.title = "VaultWoven"
        content.body = text
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "backup", content: content, trigger: nil), withCompletionHandler: nil)
    }
    static func registerRefresh() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: taskID, using: nil) { task in
            schedule()
            let work = BlockOperation()
            work.addExecutionBlock { [weak work] in
                let config = prefs
                guard config["enabled"] as? Bool == true, !list(config, stopAtFirst: true).isEmpty,
                      work?.isCancelled == false, prefs["enabled"] as? Bool == true else { return }
                notify("New items are ready. Open VaultWoven to continue your backup.")
            }
            task.expirationHandler = { work.cancel() }
            work.completionBlock = { [weak work] in task.setTaskCompleted(success: work?.isCancelled == false) }
            refreshQueue.addOperation(work)
        }
    }

    private let network = NWPathMonitor()
    private var entries = [Entry]()
    private var dirty = true
    private var observing = false
    private var revision = 0
    private var scanning = false
    private var retry = Date.distantPast
    private var message = "Ready"
    private var unavailable = 0
    private var total = 0
    private var done = 0
    private var active: (token: String, file: URL, item: Entry)?
    private var output: URL?
    private var exportCall: CAPPluginCall?
    private let temp = FileManager.default.temporaryDirectory.appendingPathComponent("VaultWoven", isDirectory: true)

    public override func load() {
        network.pathUpdateHandler = { _ in }
        network.start(queue: .main)
        DispatchQueue.main.async {
            UIDevice.current.isBatteryMonitoringEnabled = true
            try? FileManager.default.removeItem(at: self.temp)
            try? FileManager.default.createDirectory(at: self.temp, withIntermediateDirectories: true)
            self.observe()
        }
    }
    deinit {
        network.cancel()
        if observing { PHPhotoLibrary.shared().unregisterChangeObserver(self) }
    }
    private func observe() {
        if !observing && Self.permission != "None" {
            PHPhotoLibrary.shared().register(self)
            observing = true
        }
    }
    public func photoLibraryDidChange(_ changeInstance: PHChange) {
        DispatchQueue.main.async { self.dirty = true }
    }
    private func report(_ call: CAPPluginCall) {
        var result = Self.prefs
        let path = network.currentPath
        result["online"] = path.status == .satisfied
        result["onWifi"] = path.usesInterfaceType(.wifi)
        result["access"] = Self.permission
        result["status"] = message
        result["done"] = done
        result["total"] = total
        let snapshot = result
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            var data = snapshot
            data["notifications"] = settings.authorizationStatus == .authorized
            call.resolve(data)
        }
    }
    @objc func status(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.report(call) }
    }
    @objc func appearance(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.bridge?.viewController?.overrideUserInterfaceStyle = call.getBool("dark", true) ? .dark : .light
            call.resolve()
        }
    }
    @objc func access(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if Self.permission == "Selected", let vc = self.bridge?.viewController {
                PHPhotoLibrary.shared().presentLimitedLibraryPicker(from: vc) { _ in
                    DispatchQueue.main.async { self.dirty = true; self.report(call) }
                }
            } else {
                PHPhotoLibrary.requestAuthorization(for: .readWrite) { _ in
                    DispatchQueue.main.async { self.observe(); self.dirty = true; self.report(call) }
                }
            }
        }
    }
    @objc func alerts(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in self.status(call) }
    }
    @objc func albums(_ call: CAPPluginCall) {
        DispatchQueue.global(qos: .userInitiated).async {
            var rows = [[String: Any]]()
            if Self.permission != "None" {
                for type in [PHAssetCollectionType.album, .smartAlbum] {
                    PHAssetCollection.fetchAssetCollections(with: type, subtype: .any, options: nil).enumerateObjects { album, _, _ in
                        guard album.assetCollectionSubtype != .smartAlbumAllHidden else { return }
                        let count = PHAsset.fetchAssets(in: album, options: nil).count
                        if count > 0 {
                            rows.append(["id": album.localIdentifier, "title": album.localizedTitle ?? "Photos", "count": count])
                        }
                    }
                }
            }
            call.resolve(["rows": rows])
        }
    }
    private func reset() {
        revision += 1
        dirty = true
        retry = .distantPast
        entries.removeAll()
        done = 0
        unavailable = 0
        total = 0
        if let job = active {
            try? FileManager.default.removeItem(at: job.file)
            active = nil
        }
        Self.schedule()
    }
    @objc func configure(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard Self.permission != "None", let key = call.getString("key"), key.hasPrefix("tg:"),
                  let albums = call.getArray("albums", String.self), !albums.isEmpty else { call.reject("Check album access"); return }
            let config: [String: Any] = ["enabled": true, "key": key, "albums": albums,
                "videos": call.getBool("videos", false), "charging": call.getBool("charging", false),
                "battery": call.getBool("battery", true), "wifi": call.getBool("wifi", true)]
            Self.store.set(config, forKey: "backup")
            self.reset()
            self.message = "Checking photos"
            self.report(call)
        }
    }
    @objc func pause(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            var config = Self.prefs
            config["enabled"] = false
            Self.store.set(config, forKey: "backup")
            self.reset()
            self.message = "Paused"
            self.report(call)
        }
    }
    @objc func scan(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.dirty = true; self.retry = .distantPast; call.resolve() }
    }
    private func blocked() -> String? {
        let prefs = Self.prefs
        if prefs["enabled"] as? Bool != true { return "Paused" }
        if Self.permission == "None" { return "Allow photo access in Settings" }
        let path = network.currentPath
        if path.status != .satisfied { return "Waiting for network" }
        if prefs["wifi"] as? Bool == true && !path.usesInterfaceType(.wifi) { return "Waiting for Wi-Fi" }
        let device = UIDevice.current
        if prefs["charging"] as? Bool == true && ![UIDevice.BatteryState.full, .charging].contains(device.batteryState) { return "Waiting for charging" }
        if prefs["battery"] as? Bool == true && (ProcessInfo.processInfo.isLowPowerModeEnabled || (device.batteryLevel >= 0 && device.batteryLevel < 0.2)) { return "Waiting for battery" }
        return nil
    }

    @objc func next(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let config = Self.prefs
            guard let key = call.getString("key"), config["key"] as? String == key,
                  self.active == nil, !self.scanning, self.retry <= Date(),
                  UIApplication.shared.applicationState == .active else { call.resolve(); return }
            if let reason = self.blocked() { self.message = reason; call.resolve(); return }
            let generation = self.revision
            if self.dirty {
                self.observe()
                self.dirty = false
                self.scanning = true
                self.message = "Checking albums"
                DispatchQueue.global(qos: .utility).async {
                    let pending = Self.list(config)
                    DispatchQueue.main.async {
                        self.scanning = false
                        if generation == self.revision {
                            self.unavailable = 0
                            self.entries = Array(pending.reversed())
                            self.total = self.done + pending.count
                            self.message = pending.isEmpty ? "Up to date" : "Ready to back up"
                        }
                        call.resolve()
                    }
                }
                return
            }
            guard let item = self.entries.last else {
                self.message = self.unavailable > 0 ? "Some originals are unavailable. Scan again." : "Up to date"
                call.resolve()
                return
            }
            let resources = PHAssetResource.assetResources(for: item.asset)
            guard let resource = resources.first(where: { $0.type == (item.asset.mediaType == .video ? .video : .photo) }) else {
                self.unavailable += 1
                self.message = "Original unavailable. Try scanning again."
                self.entries.removeLast()
                call.resolve()
                return
            }
            let token = UUID().uuidString
            let url = self.temp.appendingPathComponent(token)
            self.active = (token, url, item)
            self.message = "Preparing original"
            let options = PHAssetResourceRequestOptions()
            options.isNetworkAccessAllowed = true
            PHAssetResourceManager.default().writeData(for: resource, toFile: url, options: options) { error in
                DispatchQueue.main.async {
                    guard self.active?.token == token else {
                        try? FileManager.default.removeItem(at: url)
                        call.resolve()
                        return
                    }
                    guard error == nil, let size = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize,
                          size > 0, self.blocked() == nil else {
                        self.failed()
                        call.resolve()
                        return
                    }
                    self.message = "Backing up"
                    let asset = item.asset
                    let data: [String: Any] = ["key": key, "token": token, "size": size, "name": resource.originalFilename,
                        "album": item.album.replacingOccurrences(of: "/", with: "-"),
                        "fingerprint": item.fingerprint, "mime": UTType(resource.uniformTypeIdentifier)?.preferredMIMEType ?? "application/octet-stream",
                        "modified": Int((asset.modificationDate?.timeIntervalSince1970 ?? 0) * 1000),
                        "captured": Int((asset.creationDate?.timeIntervalSince1970 ?? 0) * 1000)]
                    call.resolve(["source": data])
                }
            }
        }
    }
    private func failed() {
        if let job = active { try? FileManager.default.removeItem(at: job.file) }
        active = nil
        retry = Date(timeIntervalSinceNow: 60)
        dirty = true
        message = blocked() ?? "Transfer interrupted. Retrying shortly."
    }
    @objc func finish(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let job = self.active, job.token == call.getString("token"),
                  let key = Self.prefs["key"] as? String else { call.resolve(); return }
            guard call.getBool("ok", false) else { self.failed(); call.resolve(); return }
            var verified = Self.store.stringArray(forKey: "verified." + key) ?? []
            verified.append(job.item.fingerprint)
            Self.store.set(verified, forKey: "verified." + key)
            try? FileManager.default.removeItem(at: job.file)
            self.active = nil
            self.done += 1
            self.entries.removeLast()
            if self.entries.isEmpty && self.unavailable == 0 {
                self.message = "Backup complete"
                Self.notify("Selected originals backed up to Telegram.")
            }
            call.resolve()
        }
    }
    @objc func read(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let job = self.active, job.token == call.getString("token"), self.blocked() == nil,
                  let offset = call.getInt("offset"), offset >= 0,
                  let length = call.getInt("length"), (1...393216).contains(length) else { call.reject("Paused"); return }
            DispatchQueue.global(qos: .utility).async {
                do {
                    let handle = try FileHandle(forReadingFrom: job.file)
                    defer { try? handle.close() }
                    try handle.seek(toOffset: UInt64(offset))
                    let data = try handle.read(upToCount: length)
                    guard let data = data, data.count == length else { call.reject("Incomplete read"); return }
                    call.resolve(["data": data.base64EncodedString()])
                } catch { call.reject("Cannot read original") }
            }
        }
    }
    @objc func save(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.exportCall == nil, let name = call.getString("name"), !name.isEmpty,
                  !name.contains("/"), !name.hasPrefix("."), let text = call.getString("data"),
                  let data = Data(base64Encoded: text), data.count <= 393216 else { call.reject("Invalid download"); return }
            do {
                if call.getBool("first", false) {
                    self.clearDownload()
                    let folder = self.temp.appendingPathComponent(UUID().uuidString, isDirectory: true)
                    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                    let destination = folder.appendingPathComponent(name)
                    self.output = destination
                    try data.write(to: destination, options: .completeFileProtection)
                } else if let file = self.output {
                    let writer = try FileHandle(forWritingTo: file)
                    defer { try? writer.close() }
                    try writer.seekToEnd()
                    try writer.write(contentsOf: data)
                }
                guard let file = self.output, let vc = self.bridge?.viewController else { call.reject("Missing download"); return }
                if call.getBool("last", false) {
                    let picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
                    picker.delegate = self
                    self.exportCall = call
                    vc.present(picker, animated: true)
                } else { call.resolve() }
            } catch { self.clearDownload(); call.reject("Cannot save file") }
        }
    }
    private func clearDownload() {
        if let url = output { try? FileManager.default.removeItem(at: url.deletingLastPathComponent()) }
        output = nil
        exportCall = nil
    }
    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        exportCall?.resolve()
        clearDownload()
    }
    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        exportCall?.reject("Cancelled")
        clearDownload()
    }
}
