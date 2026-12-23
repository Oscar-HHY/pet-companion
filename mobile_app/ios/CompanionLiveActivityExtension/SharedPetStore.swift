import CryptoKit
import ImageIO
import UIKit

struct PetSnapshot: Codable, Equatable {
    struct Reminder: Codable, Equatable {
        let kind: String
        let date: String
    }
    struct Pet: Codable, Equatable {
        let id: String
        let name: String
        var poses: [String: String]
        let reminders: [Reminder]

        func pose(_ kind: String, alternate: Bool = false) -> String? {
            let kinds = ["walk", "play", "bath"]
            let choices = kinds.compactMap { poses[$0] }
            let preferred = kinds.contains(kind) ? poses[kind] : nil
            let usual = preferred ?? choices.first ?? poses["sit"]
            return alternate ? choices.first { $0 != usual } ?? usual : usual
        }
    }
    let version: Int
    let language: String
    var pets: [Pet]
    var zh: Bool { language == "zh" }
}

enum SharedPetStore {
    static let directory = FileManager.default.containerURL(
        forSecurityApplicationGroupIdentifier: "group.com.beichen.petcompanion"
    )?.appendingPathComponent("PetCompanion", isDirectory: true)

    static func read() -> PetSnapshot {
        if let url = directory?.appendingPathComponent("pet.json"),
           let data = try? Data(contentsOf: url),
           let snapshot = try? JSONDecoder().decode(PetSnapshot.self, from: data) { return snapshot }
        return PetSnapshot(version: 1, language: Locale.preferredLanguages.first?.hasPrefix("zh") == true ? "zh" : "en", pets: [])
    }

    static func image(_ file: String?) -> UIImage? {
        guard let file, let url = directory?.appendingPathComponent(file) else { return nil }
        return UIImage(contentsOfFile: url.path)
    }

    // Compare lower-body pixels so mouth and paw movement have less influence on registration.
    private static func gray(_ image: CGImage) -> [UInt8] {
        let side = 100
        var pixels = [UInt8](repeating: 0, count: side * side)
        pixels.withUnsafeMutableBytes { buffer in
            let context = CGContext(data: buffer.baseAddress, width: side, height: side,
                bitsPerComponent: 8, bytesPerRow: side, space: CGColorSpaceCreateDeviceGray(),
                bitmapInfo: CGImageAlphaInfo.none.rawValue)
            context?.draw(image, in: CGRect(x: 0, y: 0, width: side, height: side))
        }
        return pixels
    }

    private static func offset(_ reference: [UInt8], _ frame: [UInt8]) -> (Int, Int) {
        var best = (0, 0), bestScore = Int.max
        for dy in -4...4 {
            for dx in -4...4 {
                var score = 0
                for y in stride(from: 8, to: 96, by: 2) {
                    for x in stride(from: 4, to: 96, by: 2) {
                        let a = Int(reference[y * 100 + x])
                        let b = Int(frame[(y + dy) * 100 + x + dx])
                        score += abs(a - b) * (y >= 50 ? 3 : 1)
                    }
                }
                if score < bestScore || (score == bestScore && abs(dx) + abs(dy) < abs(best.0) + abs(best.1)) {
                    best = (dx, dy)
                    bestScore = score
                }
            }
        }
        return best
    }

    private static func writeIdle(_ url: URL, names: [String], to directory: URL) throws -> Bool {
        guard let data = try? Data(contentsOf: url),
              let source = CGImageSourceCreateWithData(data as CFData, nil) else { return false }
        let options: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 960]
        guard let sheet = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return false }
        let side = min(sheet.width, sheet.height) / 2
        let inset = Int((Double(side) * 0.04).rounded())
        var reference = [UInt8]()
        for (index, name) in names.enumerated() {
            let rect = CGRect(x: index % 2 * (sheet.width / 2), y: index / 2 * (sheet.height / 2), width: side, height: side)
            guard let quadrant = sheet.cropping(to: rect) else { return false }
            var shift = (0, 0)
            if index == 0 { reference = gray(quadrant) }
            if index == 1 || index == 2 { shift = offset(reference, gray(quadrant)) }
            let crop = CGRect(x: inset + shift.0 * side / 100, y: inset + shift.1 * side / 100,
                              width: side - 2 * inset, height: side - 2 * inset)
            guard let frame = quadrant.cropping(to: crop), let png = UIImage(cgImage: frame).pngData() else { return false }
            try png.write(to: directory.appendingPathComponent(name), options: .atomic)
            if index == 0 {
                let size = CGSize(width: 110, height: 110)
                let format = UIGraphicsImageRendererFormat()
                format.scale = 1
                let live = UIGraphicsImageRenderer(size: size, format: format).pngData { _ in
                    UIImage(cgImage: frame).draw(in: CGRect(origin: .zero, size: size))
                }
                try live.write(to: directory.appendingPathComponent("live_" + name), options: .atomic)
            }
        }
        return true
    }

    static func sync(_ json: String) throws -> Bool {
        guard let directory else { throw CocoaError(.fileNoSuchFile) }
        let fm = FileManager.default
        try fm.createDirectory(at: directory, withIntermediateDirectories: true)
        var snapshot = try JSONDecoder().decode(PetSnapshot.self, from: Data(json.utf8))
        var keep: Set<String> = ["pet.json"]
        var changed = false
        for i in snapshot.pets.indices {
            poseLoop: for (pose, source) in snapshot.pets[i].poses {
                snapshot.pets[i].poses.removeValue(forKey: pose)
                guard let url = URL(string: source), url.isFileURL || url.scheme == "https" else { continue }
                let identity = "live110|" + snapshot.pets[i].id + "|" + (url.isFileURL ? url.lastPathComponent : source)
                let hash = SHA256.hash(data: Data(identity.utf8)).map { String(format: "%02x", $0) }.joined()
                if pose == "idle" {
                    let keys = ["sit", "meow", "lick", "sleep"]
                    let names = keys.map { hash + "_" + $0 + ".png" }
                    let files = names + ["live_" + names[0]]
                    if files.contains(where: { !fm.fileExists(atPath: directory.appendingPathComponent($0).path) }) {
                        guard try writeIdle(url, names: names, to: directory) else { continue }
                        changed = true
                    }
                    for (key, file) in zip(keys, names) { snapshot.pets[i].poses[key] = file }
                    keep.formUnion(files)
                    continue
                }
                let name = hash + ".png"
                let sizes = [(name, 480), ("live_" + name, 110)]
                if sizes.contains(where: { !fm.fileExists(atPath: directory.appendingPathComponent($0.0).path) }) {
                    guard let data = try? Data(contentsOf: url),
                          let image = CGImageSourceCreateWithData(data as CFData, nil) else { continue }
                    for (file, limit) in sizes {
                        let options: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true,
                            kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: limit]
                        guard let thumb = CGImageSourceCreateThumbnailAtIndex(image, 0, options as CFDictionary),
                              let png = UIImage(cgImage: thumb).pngData() else { continue poseLoop }
                        try png.write(to: directory.appendingPathComponent(file), options: .atomic)
                    }
                    changed = true
                }
                snapshot.pets[i].poses[pose] = name
                keep.formUnion(sizes.map { $0.0 })
            }
        }
        let manifest = directory.appendingPathComponent("pet.json")
        if snapshot != read() || !fm.fileExists(atPath: manifest.path) {
            try JSONEncoder().encode(snapshot).write(to: manifest, options: .atomic)
            changed = true
        }
        for file in try fm.contentsOfDirectory(atPath: directory.path) where !keep.contains(file) {
            try fm.removeItem(at: directory.appendingPathComponent(file))
        }
        return changed
    }
}
