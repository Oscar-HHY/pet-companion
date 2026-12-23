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
            let choices = ["walk", "play", "bath"].compactMap { poses[$0] }
            let usual = poses[kind] ?? choices.first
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
                let name = SHA256.hash(data: Data(identity.utf8)).map { String(format: "%02x", $0) }.joined() + ".png"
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
