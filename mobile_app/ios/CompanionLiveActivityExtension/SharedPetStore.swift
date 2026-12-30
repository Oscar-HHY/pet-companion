import CryptoKit
import ImageIO
import UIKit

struct PetSnapshot: Codable, Equatable {
    struct CareItem: Codable, Equatable {
        let pet, kind, day, state: String
        var daily: Bool?
    }
    var calendar: [CareItem]?
    struct Reminder: Codable, Equatable {
        let kind: String
        let date: String
    }
    struct Decor: Codable, Equatable {
        let rows: [String]
        let colors: [String: String]
    }
    struct Pet: Codable, Equatable {
        let id: String
        let name: String
        var color: String?
        var level: Int?
        var decor: Decor?
        var poses: [String: String]
        var lastActivity: Double?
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

    private static func cutout(_ image: CGImage) -> (CGImage, CGRect)? {
        let w = image.width, h = image.height, count = w*h
        var rgba = [UInt8](repeating: 0, count: count*4)
        return rgba.withUnsafeMutableBytes { bytes in
            guard let ctx = CGContext(data: bytes.baseAddress, width: w, height: h, bitsPerComponent: 8,
                bytesPerRow: w*4, space: CGColorSpaceCreateDeviceRGB(),
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue) else { return nil }
            ctx.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
            let pixels = bytes.bindMemory(to: UInt8.self)
            let border = (0..<count).filter { $0 < w || $0 >= count-w || $0 % w == 0 || $0 % w == w-1 }
            let median = (0..<3).map { channel -> Int in
                var histogram = [Int](repeating: 0, count: 256)
                for i in border { histogram[Int(pixels[4*i+channel])] += 1 }
                var total = 0
                for value in histogram.indices {
                    total += histogram[value]
                    if total > border.count/2 { return value }
                }
                return 255
            }
            var open = [UInt8](repeating: 1, count: count)
            for i in 0..<count where pixels[4*i+3] > 0 {
                for c in 0..<3 where abs(Int(pixels[4*i+c])-median[c]) > 36 {
                    open[i] = 0
                    break
                }
            }
            let r = max(2, w/480)
            func erode(_ input: [UInt8], lines: Int, length: Int, stride: Int, pitch: Int) -> [UInt8] {
                var output = [UInt8](repeating: 0, count: count)
                for line in 0..<lines {
                    let start = line*pitch
                    var blocked = 0
                    for k in 0..<min(r, length) { blocked += 1-Int(input[start+k*stride]) }
                    for k in 0..<length {
                        if k+r < length { blocked += 1-Int(input[start+(k+r)*stride]) }
                        if blocked == 0 { output[start+k*stride] = 1 }
                        if k >= r { blocked -= 1-Int(input[start+(k-r)*stride]) }
                    }
                }
                return output
            }
            let horizontal = erode(open, lines: h, length: w, stride: 1, pitch: w)
            var mask = erode(horizontal, lines: w, length: h, stride: w, pitch: 1)
            var labels = [Int](repeating: -1, count: count)
            var queue = [Int]()
            func visit(_ i: Int, _ label: Int) {
                guard labels[i] == -1 else { return }
                if label == 0 && mask[i] == 0 { return }
                labels[i] = label
                queue.append(i)
            }
            func flood(_ label: Int) {
                var head = 0
                while head < queue.count {
                    let i = queue[head]
                    head += 1
                    if i >= w { visit(i-w, label) }
                    if i+w < count { visit(i+w, label) }
                    if i % w > 0 { visit(i-1, label) }
                    if i % w < w-1 { visit(i+1, label) }
                }
            }
            for i in border { visit(i, 0) }
            flood(0)
            mask = open
            var head = 0
            for _ in 0..<r {
                let end = queue.count
                if head == end { break }
                while head < end {
                    let i = queue[head]
                    head += 1
                    let x = i % w
                    for row in max(0, i/w-1)...min(h-1, i/w+1) {
                        for col in max(0, x-1)...min(w-1, x+1) { visit(row*w+col, 0) }
                    }
                }
            }
            var sizes = [0]
            for i in 0..<count where labels[i] == -1 {
                queue.removeAll(keepingCapacity: true)
                visit(i, sizes.count)
                flood(sizes.count)
                sizes.append(queue.count)
            }
            let largest = sizes.max() ?? 0
            var left = w, right = 0, top = h, bottom = 0, kept = 0
            for i in 0..<count {
                if labels[i] > 0 && sizes[labels[i]]*50 >= largest && pixels[i*4+3] > 0 {
                    kept += 1
                    left = min(left, i % w); right = max(right, i % w)
                    top = min(top, i/w); bottom = max(bottom, i/w)
                } else {
                    for c in 0..<4 { pixels[i*4+c] = 0 }
                }
            }
            guard kept*100 >= count*5, kept*100 <= count*85, let cut = ctx.makeImage() else { return nil }
            return (cut, CGRect(x: left, y: top, width: right-left+1, height: bottom-top+1))
        }
    }

    // The Lock Screen tints by brightness and washes out light pets, so turn darkness into transparency instead.
    private static func stencil(_ image: CGImage) -> CGImage? {
        let w = image.width, h = image.height
        var rgba = [UInt8](repeating: 0, count: w*h*4)
        return rgba.withUnsafeMutableBytes { bytes in
            guard let ctx = CGContext(data: bytes.baseAddress, width: w, height: h, bitsPerComponent: 8,
                bytesPerRow: w*4, space: CGColorSpaceCreateDeviceRGB(),
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue) else { return nil }
            ctx.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
            let pixels = bytes.bindMemory(to: UInt8.self)
            func light(_ i: Int) -> Int { (Int(pixels[i])*30 + Int(pixels[i+1])*59 + Int(pixels[i+2])*11)/100 }
            let opaque = stride(from: 0, to: w*h*4, by: 4).filter { pixels[$0+3] > 0 }
            let sorted = opaque.map(light).sorted()
            guard !sorted.isEmpty else { return nil }
            let low = sorted[sorted.count/20], range = max(1, sorted[sorted.count*19/20] - low)
            for i in opaque {
                let level = min(1, max(0, Double(light(i) - low)/Double(range)))
                let value = UInt8(255*(0.08 + 0.92*pow(level, 1.4)))
                for c in 0..<4 { pixels[i+c] = value }
            }
            return ctx.makeImage()
        }
    }

    private static func variants(_ name: String, lock: Bool, in directory: URL,
                                 keep: inout Set<String>) throws -> Bool {
        let cut = "cut_" + name, small = "lock_" + name, skip = "skip_" + name
        keep.formUnion([cut, skip])
        if lock { keep.insert(small) }
        func url(_ file: String) -> URL { directory.appendingPathComponent(file) }
        func exists(_ file: String) -> Bool { FileManager.default.fileExists(atPath: url(file).path) }
        guard !exists(skip), !exists(cut) || (lock && !exists(small)),
              let image = UIImage(contentsOfFile: url(name).path)?.cgImage else { return false }
        guard let (result, bounds) = cutout(image) else {
            try Data().write(to: url(skip), options: .atomic)
            return false
        }
        if !exists(cut) { try UIImage(cgImage: result).pngData()?.write(to: url(cut), options: .atomic) }
        if lock && !exists(small), let result = stencil(result) {
            let span = ceil(max(bounds.width, bounds.height)*1.08)
            let size = min(240, span), ratio = size/span
            let format = UIGraphicsImageRendererFormat()
            format.scale = 1
            let renderer = UIGraphicsImageRenderer(size: CGSize(width: size, height: size), format: format)
            let data = renderer.pngData { context in
                context.cgContext.interpolationQuality = .none
                UIImage(cgImage: result).draw(in: CGRect(x: size/2-bounds.midX*ratio, y: size/2-bounds.midY*ratio,
                    width: CGFloat(result.width)*ratio, height: CGFloat(result.height)*ratio))
            }
            try data.write(to: url(small), options: .atomic)
        }
        return true
    }

    static func sheetReference(_ url: URL, pose: String) -> Data? {
        guard let image = UIImage(contentsOfFile: url.path)?.cgImage else { return nil }
        let w = image.width / 2, h = image.height / 2
        let dx = Int((Double(w) * 0.04).rounded()), dy = Int((Double(h) * 0.04).rounded())
        let rect = CGRect(x: dx, y: (pose == "stretch" ? 0 : h) + dy, width: w - 2*dx, height: h - 2*dy)
        return image.cropping(to: rect).flatMap { UIImage(cgImage: $0).jpegData(compressionQuality: 0.92) }
    }

    private static func alphaPlane(_ image: CGImage) -> [UInt8]? {
        let w = image.width, h = image.height
        var alpha = [UInt8](repeating: 0, count: w*h)
        guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8,
            bytesPerRow: w*4, space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue),
              let data = ctx.data else { return nil }
        ctx.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
        let pixels = data.assumingMemoryBound(to: UInt8.self)
        withExtendedLifetime(ctx) {
            for i in alpha.indices { alpha[i] = pixels[4*i+3] }
        }
        return alpha
    }

    private static func bounds(_ alpha: [UInt8], stride: Int, xs: Range<Int>, ys: Range<Int>) -> CGRect? {
        var left = xs.upperBound, right = -1, top = ys.upperBound, bottom = -1
        for y in ys {
            for x in xs where alpha[y*stride+x] != 0 {
                left = min(left, x); right = max(right, x)
                top = min(top, y); bottom = y
            }
        }
        guard right >= left else { return nil }
        return CGRect(x: left, y: top, width: right-left+1, height: bottom-top+1)
    }

    private static func divisions(_ counts: [Int], span: Int) -> [Int]? {
        let n = counts.count
        guard n >= 9 else { return nil }
        var cuts = [0]
        for center in [n/3, 2*n/3] {
            let range = (center-n/10)...(center+n/10)
            guard let low = counts[range].min(), low*100 <= span else { return nil }
            var best = 0, middle = center, length = 0
            for i in range {
                length = counts[i] == low ? length+1 : 0
                if length > best { best = length; middle = i-length/2 }
            }
            cuts.append(middle)
        }
        return cuts + [n]
    }

    static func sheetCells(_ url: URL, pose: String) -> (CGImage, [CGRect])? {
        let options: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 1440]
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              let thumb = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary),
              let (image, _) = cutout(thumb), let alpha = alphaPlane(image) else { return nil }
        let w = image.width, h = image.height
        var rows = [Int](repeating: 0, count: h)
        for y in 0..<h {
            for x in 0..<w where alpha[y*w+x] != 0 { rows[y] += 1 }
        }
        guard let bands = divisions(rows, span: w) else { return nil }
        var boxes = [CGRect]()
        for row in 0..<3 {
            let ys = bands[row]..<bands[row+1]
            var columns = [Int](repeating: 0, count: w)
            for y in ys {
                for x in 0..<w where alpha[y*w+x] != 0 { columns[x] += 1 }
            }
            guard let cuts = divisions(columns, span: ys.count) else { return nil }
            for col in 0..<3 {
                guard let box = bounds(alpha, stride: w, xs: cuts[col]..<cuts[col+1], ys: ys),
                      box.height >= CGFloat(ys.count)*(pose == "stretch" ? 0.25 : 0.4) else { return nil }
                boxes.append(box)
            }
        }
        return (image, boxes)
    }

    private static func sheetFrames(_ pose: String) -> [Int] {
        [pose == "stretch" ? 2 : 1, 3, 4, 5, 6, 7, 8, 9]
    }

    private static func writeSheet(_ url: URL, pose: String, sit: CGImage, hash: String, directory: URL) throws -> Bool {
        guard let (sheet, boxes) = sheetCells(url, pose: pose), let alpha = alphaPlane(sit),
              let target = bounds(alpha, stride: sit.width, xs: 0..<sit.width, ys: 0..<sit.height) else { return false }
        var scale = target.height / boxes[pose == "stretch" ? 0 : 8].height
        guard (0.4...2.5).contains(scale) else { return false }
        let frames = sheetFrames(pose)
        if pose == "stretch" {
            for index in frames {
                let box = boxes[index-1]
                scale = min(scale, CGFloat(sit.width)*0.96/box.width, CGFloat(sit.height)*0.96/box.height)
            }
        }
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let renderer = UIGraphicsImageRenderer(size: CGSize(width: sit.width, height: sit.height), format: format)
        for index in frames {
            let box = boxes[index-1], w = box.width*scale, h = box.height*scale
            guard let crop = sheet.cropping(to: box) else { return false }
            let png = renderer.pngData { ctx in
                ctx.cgContext.interpolationQuality = .none
                UIImage(cgImage: crop).draw(in: CGRect(x: pose == "stretch" ? max(CGFloat(sit.width)*0.02, target.maxX-w) : target.maxX-w, y: target.maxY-h, width: w, height: h))
            }
            try png.write(to: directory.appendingPathComponent(hash + "_\(pose)\(index).png"), options: .atomic)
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
            let motions = ["groom", "stretch"]
            poseLoop: for (pose, source) in snapshot.pets[i].poses.sorted(by: { !motions.contains($0.key) && motions.contains($1.key) }) {
                snapshot.pets[i].poses.removeValue(forKey: pose)
                guard let url = URL(string: source), url.isFileURL || url.scheme == "https" else { continue }
                let identity = "live110|" + snapshot.pets[i].id + "|" + (url.isFileURL ? url.lastPathComponent : source)
                let sit = snapshot.pets[i].poses["sit"]
                let cacheKey = motions.contains(pose) ? identity + "|" + (sit ?? "") : identity
                let hash = SHA256.hash(data: Data(cacheKey.utf8)).map { String(format: "%02x", $0) }.joined()
                if motions.contains(pose) {
                    guard let sit, let base = image("cut_" + sit)?.cgImage else { continue }
                    let marker = "skip_" + hash
                    let markerURL = directory.appendingPathComponent(marker)
                    if fm.fileExists(atPath: markerURL.path) { keep.insert(marker); continue }
                    let keys = sheetFrames(pose).map { pose + String($0) }
                    let names = keys.map { hash + "_" + $0 + ".png" }
                    if names.contains(where: { !fm.fileExists(atPath: directory.appendingPathComponent($0).path) }) {
                        guard try writeSheet(url, pose: pose, sit: base, hash: hash, directory: directory) else {
                            try Data().write(to: markerURL, options: .atomic)
                            keep.insert(marker)
                            continue
                        }
                        changed = true
                    }
                    for (key, name) in zip(keys, names) { snapshot.pets[i].poses[key] = name }
                    keep.formUnion(names)
                    continue
                }
                if pose == "idle" {
                    let keys = ["sit", "meow", "lick", "sleep"]
                    let names = keys.map { hash + "_" + $0 + ".png" }
                    let files = names + ["live_" + names[0]]
                    if files.contains(where: { !fm.fileExists(atPath: directory.appendingPathComponent($0).path) }) {
                        guard try writeIdle(url, names: names, to: directory) else { continue }
                        changed = true
                    }
                    for (key, file) in zip(keys, names) { snapshot.pets[i].poses[key] = file }
                    for (key, file) in zip(keys, names) {
                        if try variants(file, lock: key == "sit", in: directory, keep: &keep) { changed = true }
                    }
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
                if try variants(name, lock: ["sit", "walk", "play", "bath"].contains(pose), in: directory, keep: &keep) { changed = true }
                keep.formUnion(sizes.map { $0.0 })
            }
        }
        let manifest = directory.appendingPathComponent("pet.json")
        let previous = read()
        func petIDs(_ value: PetSnapshot) -> Set<String> {
            Set(value.pets.map(\.id).filter { !$0.hasPrefix("duo_") })
        }
        if snapshot.calendar == nil && petIDs(previous) == petIDs(snapshot) {
            snapshot.calendar = previous.calendar
        }
        if snapshot != previous || !fm.fileExists(atPath: manifest.path) {
            try JSONEncoder().encode(snapshot).write(to: manifest, options: .atomic)
            changed = true
        }
        for file in try fm.contentsOfDirectory(atPath: directory.path) where !keep.contains(file) {
            try fm.removeItem(at: directory.appendingPathComponent(file))
        }
        return changed
    }
}
