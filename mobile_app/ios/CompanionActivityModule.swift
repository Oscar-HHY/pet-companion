import Foundation
import ActivityKit
import UIKit
import WidgetKit

@objc(CompanionActivityModule)
class CompanionActivityModule: NSObject {

    private let storeQueue = DispatchQueue(label: "com.beichen.petcompanion.store")

    @objc func captureView(_ testID: String, resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
        DispatchQueue.main.async {
            func find(_ view: UIView) -> UIView? {
                if view.accessibilityIdentifier == testID { return view }
                for child in view.subviews {
                    if let match = find(child) { return match }
                }
                return nil
            }
            let windows = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
                .filter { $0.activationState == .foregroundActive }.flatMap { $0.windows }
            guard let window = windows.first(where: { $0.isKeyWindow }), let view = find(window),
                  !view.bounds.isEmpty else {
                reject("VIEW_MISSING", "Recap view unavailable", nil)
                return
            }
            let format = UIGraphicsImageRendererFormat()
            format.scale = 3
            var drawn = false
            let data = UIGraphicsImageRenderer(size: view.bounds.size, format: format).pngData { _ in
                drawn = view.drawHierarchy(in: CGRect(origin: .zero, size: view.bounds.size), afterScreenUpdates: true)
            }
            guard drawn else { reject("CAPTURE_FAILED", "Could not draw recap", nil); return }
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".png")
            do {
                try data.write(to: url, options: .atomic)
                resolve(url.absoluteString)
            } catch { reject("CAPTURE_FAILED", error.localizedDescription, error) }
        }
    }

    @objc func sheetReference(_ uri: String, pose: String, resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
        storeQueue.async {
            guard let url = URL(string: uri), url.isFileURL, let jpeg = SharedPetStore.sheetReference(url, pose: pose) else {
                reject("SHEET_REFERENCE", "Cannot read idle frame", nil)
                return
            }
            resolve(jpeg.base64EncodedString())
        }
    }

    @objc func checkSheet(_ uri: String, pose: String, resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
        storeQueue.async {
            guard let url = URL(string: uri), url.isFileURL else { resolve(false); return }
            resolve(SharedPetStore.sheetCells(url, pose: pose) != nil)
        }
    }

    @objc func syncPet(_ payloadJson: String, resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
        storeQueue.async {
            do {
                if try SharedPetStore.sync(payloadJson) { WidgetCenter.shared.reloadAllTimelines() }
                resolve(nil)
            } catch { reject("SYNC_FAILED", error.localizedDescription, error) }
        }
    }

    @objc func patCounts(_ resolve: RCTPromiseResolveBlock, reject: RCTPromiseRejectBlock) {
        let defaults = UserDefaults(suiteName: "group.com.beichen.petcompanion")
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .current
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.calendar = calendar
        formatter.timeZone = calendar.timeZone
        formatter.dateFormat = "yyyy-MM-dd"
        let cutoff = calendar.date(byAdding: .day, value: -60, to: calendar.startOfDay(for: Date()))
        var rows: [[String: Any]] = []
        for (key, value) in defaults?.dictionaryRepresentation() ?? [:] where key.hasPrefix("pats_") {
            let parts = key.components(separatedBy: "_")
            guard parts.count == 3, UUID(uuidString: parts[1]) != nil,
                  let date = formatter.date(from: parts[2]), formatter.string(from: date) == parts[2] else { continue }
            if let cutoff, date < cutoff {
                defaults?.removeObject(forKey: key)
            } else if let count = value as? Int {
                rows.append(["pet": parts[1].lowercased(), "day": parts[2], "count": count])
            }
        }
        do {
            let data = try JSONSerialization.data(withJSONObject: rows)
            resolve(String(decoding: data, as: UTF8.self))
        } catch { reject("pat_counts", error.localizedDescription, error) }
    }

    @objc func clearPet(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
        storeQueue.async {
            do {
                if let dir = SharedPetStore.directory, FileManager.default.fileExists(atPath: dir.path) {
                    try FileManager.default.removeItem(at: dir)
                }
                if let defaults = UserDefaults(suiteName: "group.com.beichen.petcompanion") {
                    for key in defaults.dictionaryRepresentation().keys where key.hasPrefix("patUntil") {
                        defaults.removeObject(forKey: key)
                    }
                }
                WidgetCenter.shared.reloadAllTimelines()
                Task {
                    if #available(iOS 16.2, *) {
                        for activity in Activity<CompanionAttributes>.activities {
                            await activity.end(nil, dismissalPolicy: .immediate)
                        }
                    }
                    resolve(nil)
                }
            } catch { reject("CLEAR_FAILED", error.localizedDescription, error) }
        }
    }

    @objc func startActivity(
        _ payloadJson: String,
        resolve: @escaping RCTPromiseResolveBlock,
        reject: @escaping RCTPromiseRejectBlock
    ) {
        guard #available(iOS 16.2, *) else {
            reject("UNSUPPORTED", "Live Activities require iOS 16.2+", nil); return
        }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            reject("DISABLED", "Live Activities are disabled by the user", nil); return
        }

        guard let data = payloadJson.data(using: .utf8),
              let payload = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let petName = payload["petName"] as? String,
              let activityType = payload["activityType"] as? String else {
            reject("INVALID_PAYLOAD", "Invalid JSON payload", nil); return
        }

        let pixelAvatarPath = payload["pixelAvatarUrl"] as? String ?? ""
        print("[LAModule] startActivity petName=\(petName) type=\(activityType) avatarPath=\(pixelAvatarPath)")

        for existing in Activity<CompanionAttributes>.activities {
            Task { await existing.end(nil, dismissalPolicy: .immediate) }
        }

        let poseFile = SharedPetStore.read().pets.first?.pose(activityType).map { "live_" + $0 }
        let compressedBase64 = poseFile != nil || pixelAvatarPath.isEmpty ? nil : compressLocalFile(path: pixelAvatarPath)
        print("[LAModule] compressedBase64 is \(compressedBase64 == nil ? "nil" : "\(compressedBase64!.count) chars")")

        let attributes = CompanionAttributes(petName: petName, activityType: activityType)
        let initialState = CompanionAttributes.ContentState(
            startTime: Date(),
            petAvatarBase64: compressedBase64, poseFile: poseFile
        )

        do {
            let activity = try Activity<CompanionAttributes>.request(
                attributes: attributes,
                content: .init(state: initialState, staleDate: nil),
                pushType: nil
            )
            resolve(["activityId": activity.id])
        } catch {
            reject("START_FAILED", "Failed to start: \(error.localizedDescription)", error)
        }
    }

    @objc func stopActivity(
        _ resolve: @escaping RCTPromiseResolveBlock,
        reject: @escaping RCTPromiseRejectBlock
    ) {
        guard #available(iOS 16.2, *) else {
            reject("UNSUPPORTED", "Live Activities require iOS 16.2+", nil); return
        }
        let activities = Activity<CompanionAttributes>.activities
        Task {
            for activity in activities { await activity.end(nil, dismissalPolicy: .immediate) }
            resolve(["stopped": !activities.isEmpty])
        }
    }

    @objc static func requiresMainQueueSetup() -> Bool { return false }

    // ──────────────────────────────────────────────────────────
    // 渐进式压缩：从 50px → 40px → 30px 逐级尝试，确保 base64 ≤ 3900 chars
    // ContentState 总限制 4096 bytes，startTime 等开销约 100 bytes
    // ──────────────────────────────────────────────────────────
    private func compressLocalFile(path: String) -> String? {
        let cleanPath = path.hasPrefix("file://") ? String(path.dropFirst(7)) : path
        print("[LAModule] 尝试读取文件: \(cleanPath)")

        guard let original = UIImage(contentsOfFile: cleanPath) else {
            print("[LAModule] ❌ UIImage(contentsOfFile:) 失败")
            return nil
        }
        print("[LAModule] ✅ 图片加载成功 \(original.size.width)x\(original.size.height)")

        // 渐进式压缩：每次缩小尺寸 + 降低质量
        let attempts: [(CGFloat, CGFloat)] = [
            (50, 0.3),
            (40, 0.25),
            (30, 0.2),
        ]

        for (side, quality) in attempts {
            let size = CGSize(width: side, height: side)
            let renderer = UIGraphicsImageRenderer(size: size)
            let resized = renderer.image { _ in
                original.draw(in: CGRect(origin: .zero, size: size))
            }
            if let jpeg = resized.jpegData(compressionQuality: quality) {
                let base64 = jpeg.base64EncodedString()
                print("[LAModule] 压缩 \(Int(side))x\(Int(side)) q\(quality): JPEG=\(jpeg.count)B base64=\(base64.count)chars")
                if base64.count <= 3900 {
                    print("[LAModule] ✅ 使用此级别")
                    return base64
                }
            }
        }

        print("[LAModule] ❌ 所有压缩级别均超限")
        return nil
    }
}
