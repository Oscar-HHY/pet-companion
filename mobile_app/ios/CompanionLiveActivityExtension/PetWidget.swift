import AppIntents
import SwiftUI
import WidgetKit

private struct Entry: TimelineEntry {
    let date: Date
    let snapshot: PetSnapshot
    var patted = false
    var patStart: Date? = nil
}

@available(iOS 17, *)
struct WidgetPet: AppEntity {
    let id: String
    let name: String
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Pet"
    static var defaultQuery = WidgetPetQuery()
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }
}

@available(iOS 17, *)
struct WidgetPetQuery: EntityQuery {
    func suggestedEntities() async throws -> [WidgetPet] {
        SharedPetStore.read().pets.map { WidgetPet(id: $0.id, name: $0.name) }
    }

    func entities(for identifiers: [String]) async throws -> [WidgetPet] {
        try await suggestedEntities().filter { identifiers.contains($0.id) }
    }
}

@available(iOS 17, *)
struct ChoosePetIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Choose pet"
    static var description = IntentDescription("Leave empty to follow the pet selected in the app.")
    @Parameter(title: "Pet") var pet: WidgetPet?
}

private enum PetTimeline {
    static func snapshot(for id: String? = nil) -> PetSnapshot {
        var snapshot = SharedPetStore.read()
        let pet = snapshot.pets.first { $0.id == id } ?? snapshot.pets.first
        snapshot.pets = pet.map { [$0] } ?? []
        return snapshot
    }

    static func placeholder() -> Entry {
        var snapshot = SharedPetStore.read()
        snapshot.pets = []
        return Entry(date: Date(), snapshot: snapshot)
    }

    static func build(for id: String? = nil) -> Timeline<Entry> {
        let now = Date(), snapshot = Self.snapshot(for: id)
        let hour = Calendar.current.dateInterval(of: .hour, for: now)?.start ?? now
        let until = Date(timeIntervalSince1970: UserDefaults(suiteName: "group.com.beichen.petcompanion")?.double(forKey: "patUntil_" + (snapshot.pets.first?.id ?? "")) ?? 0)
        // The loop starts 0.5 s after the tap, once the widget has redrawn, and the entry ends on the sitting frame.
        let patStart = until.addingTimeInterval(-9.5)
        var entries = [Entry(date: now, snapshot: snapshot, patted: until > now, patStart: until > now ? patStart : nil)]
        if until > now { entries.append(Entry(date: until, snapshot: snapshot)) }
        let slotStart = hour.addingTimeInterval(Double(Calendar.current.component(.minute, from: now) / 10) * 600)
        // Limit the archive size because each entry stores a copy of the pet pictures.
        for n in 1...10 {
            let date = slotStart.addingTimeInterval(Double(n) * 600)
            if date != until { entries.append(Entry(date: date, snapshot: snapshot, patted: date < until, patStart: date < until ? patStart : nil)) }
        }
        return Timeline(entries: entries.sorted { $0.date < $1.date }, policy: .atEnd)
    }
}

private struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry { PetTimeline.placeholder() }
    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(Entry(date: Date(), snapshot: PetTimeline.snapshot()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        completion(PetTimeline.build())
    }
}

@available(iOS 17, *)
private struct ConfiguredProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> Entry { PetTimeline.placeholder() }
    func snapshot(for configuration: ChoosePetIntent, in context: Context) async -> Entry {
        Entry(date: Date(), snapshot: PetTimeline.snapshot(for: configuration.pet?.id))
    }
    func timeline(for configuration: ChoosePetIntent, in context: Context) async -> Timeline<Entry> {
        PetTimeline.build(for: configuration.pet?.id)
    }
}

private enum Action {
    case lick, meow, sleep, wake, pose
}

private extension Image {
    @ViewBuilder var widgetArt: some View {
        if #available(iOS 18, *) { self.widgetAccentedRenderingMode(.accentedDesaturated) }
        else { self }
    }
}

// Each frame is drawn once. Its mask opens at every listed start time.
private let groomSchedule: [(frame: Int, duration: Double, starts: [Double])] = [
    (1, 0.25, [1.25, 1.75, 3.25, 3.75, 5.75, 6.25]),
    (3, 0.25, [2.25, 2.75, 8.25, 8.75]),
    (4, 0.5, [4.25, 6.75]),
    (5, 0.25, [4.75, 7.25]),
    (6, 0.25, [5, 7.5]),
    (7, 0.25, [5.25, 6, 7.75]),
    (8, 0.25, [1.5, 2, 2.5, 3, 3.5, 4, 5.5, 6.5, 8, 8.5]),
    (9, 0.25, [1, 9]),
]

private let stretchSchedule: [(frame: Int, duration: Double, starts: [Double])] = [
    (2, 0.25, [4.5]), (3, 0.25, [4.75]), (4, 0.5, [5]),
    (5, 0.5, [5.5, 6, 6.5]), (6, 0.5, [7]), (7, 0.25, [7.5]),
    (8, 0.5, [7.75]), (9, 0.25, [8.25]),
]

private struct DecorPixels: Shape {
    let rows: [String]
    let key: String

    func path(in rect: CGRect) -> Path {
        var path = Path()
        let unit = rect.width / 14
        for (y, row) in rows.enumerated() {
            for (x, pixel) in row.enumerated() where String(pixel) == key {
                path.addRect(CGRect(x: CGFloat(x)*unit, y: CGFloat(y)*unit, width: unit, height: unit))
            }
        }
        return path
    }
}

private struct PetFace: View {
    let entry: Entry
    @Environment(\.widgetFamily) var family
    private var zh: Bool { entry.snapshot.zh }
    private var hour: Int { Calendar.current.component(.hour, from: entry.date) }
    private var minute: Int { Calendar.current.component(.minute, from: entry.date) }
    private var pose: String { (5..<11).contains(hour) ? "walk" : (11..<18).contains(hour) ? "play" : "bath" }
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    private var home: Bool { family == .systemSmall || family == .systemMedium }
    private var night: Bool { hour >= 22 || hour < 7 }
    private var action: Action {
        guard home, let poses = entry.snapshot.pets.first?.poses, poses["sit"] != nil else { return .pose }
        if entry.patted { return poses["meow"] == nil ? .pose : .meow }
        if night { return .sleep }
        if hour == 7 && minute < 30 && poses["stretch2"] != nil && poses["sleep"] != nil { return .wake }
        let rotation: [Action] = [.lick, .pose, .meow, .lick, .pose, .sleep]
        let slot = minute / 10
        let selected = rotation[slot]
        if selected == .pose && ["walk", "play", "bath"].allSatisfy({ poses[$0] == nil }) { return .lick }
        return selected
    }

    private func motionImages(_ pet: PetSnapshot.Pet) -> [UIImage]? {
        let lick = action == .lick
        guard lick || action == .wake || action == .meow, home, !reduceMotion, let sit = pet.poses["sit"],
              let base = SharedPetStore.image("cut_" + sit) else { return nil }
        var images = [base]
        for step in (lick ? groomSchedule : stretchSchedule) {
            guard let frame = SharedPetStore.image(pet.poses[(lick ? "groom" : "stretch") + String(step.frame)]) else { return nil }
            images.append(frame)
        }
        if !lick {
            guard let name = pet.poses[action == .wake ? "sleep" : "meow"],
                  let frame = SharedPetStore.image("cut_" + name) else { return nil }
            images.append(frame)
        }
        return images
    }

    private var duo: Bool { entry.snapshot.pets.first?.id.hasPrefix("duo_") == true }

    private var mood: String {
        if entry.patted { return zh ? "最喜欢你啦！" : "Love those pats!" }
        switch action {
        case .lick: return duo ? (zh ? "互相舔舔毛" : "Grooming each other") : zh ? "舔舔小爪子" : "Washing my paws"
        case .meow: return duo ? (zh ? "碰碰小鼻子" : "Nose to nose") : zh ? "在叫你呢" : "Calling for you"
        case .wake: return zh ? "早安，伸个懒腰" : "Good morning! Big stretch"
        case .sleep: return duo && !night ? (zh ? "挤在一起睡" : "Napping together") : night ? (zh ? "做个甜甜的梦" : "Sweet dreams") : (zh ? "打个小盹" : "Taking a nap")
        case .pose: break
        }
        if hour < 5 || hour >= 22 { return zh ? "做个甜甜的梦" : "Sweet dreams" }
        switch pose {
        case "walk": return zh ? "一起散步吧" : "Time for a walk"
        case "play": return zh ? "来玩球吧" : "Let's play fetch"
        default: return zh ? "泡泡澡时间" : "Bubble bath time"
        }
    }
    private func nearestReminder(_ pet: PetSnapshot.Pet) -> (kind: String, days: Int)? {
        guard let next = pet.reminders.min(by: { $0.date < $1.date }) else { return nil }
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = .current
        formatter.dateFormat = "yyyy-MM-dd"
        let cal = Calendar.current
        guard let due = formatter.date(from: next.date),
              let days = cal.dateComponents([.day], from: cal.startOfDay(for: entry.date), to: due).day else { return nil }
        return (next.kind, days)
    }

    private func reminder(_ pet: PetSnapshot.Pet) -> String? {
        guard let (type, days) = nearestReminder(pet) else { return nil }
        let kind = type == "vaccination" ? (zh ? "疫苗" : "Vaccination") : (zh ? "驱虫" : "Deworming")
        let when = days == 0 ? (zh ? "今天" : "Today") : days < 0 ? (zh ? "已逾期" : "Overdue") : (zh ? "\(days) 天后" : "In \(days)d")
        return kind + " · " + when
    }
    private var reminderMessage: String? {
        guard let pet = entry.snapshot.pets.first, let (kind, days) = nearestReminder(pet), days <= 3 else { return nil }
        if zh {
            let action = kind == "vaccination" ? "打疫苗" : "驱虫"
            return (days <= 0 ? "" : days == 1 ? "明天" : "\(days) 天后") + "该" + action + "啦"
        }
        let noun = kind == "vaccination" ? "Vaccine" : "Deworming"
        return noun + (days <= 0 ? " is due" : days == 1 ? " tomorrow" : " in \(days) days")
    }

    private var message: String? {
        guard !entry.patted, !night, action != .wake else { return nil }
        if let reminderMessage { return reminderMessage }
        guard let timestamp = entry.snapshot.pets.first?.lastActivity else { return nil }
        let last = Date(timeIntervalSince1970: timestamp)
        let elapsed = entry.date.timeIntervalSince(last)
        if timestamp > 0 && elapsed > 0 && elapsed < 7200 { return zh ? "今天好开心" : "What a happy day!" }
        if hour >= 10 && (timestamp == 0 || !Calendar.current.isDate(last, inSameDayAs: entry.date)) {
            if duo { return zh ? "今天还没陪我们玩" : "Play with us today?" }
            return zh ? "今天还没陪我玩" : "Play with me today?"
        }
        return nil
    }

    @ViewBuilder private func captionView(_ caption: String, message: String?) -> some View {
        if home, let message {
            let small = family == .systemSmall
            Text(message).font(.caption).lineLimit(1).minimumScaleFactor(0.7)
                .padding(.horizontal, 8).padding(.vertical, 3)
                .background(Capsule().fill(Color.primary.opacity(cut ? 0 : 0.09)))
                .overlay(Capsule().strokeBorder(Color.primary.opacity(cut ? 1 : 0.5)))
                .overlay(alignment: small ? .top : .leading) {
                    Path { path in
                        path.move(to: small ? CGPoint(x: 0, y: 4) : CGPoint(x: 4, y: 0))
                        path.addLine(to: small ? CGPoint(x: 4, y: 0) : CGPoint(x: 0, y: 4))
                        path.addLine(to: small ? CGPoint(x: 8, y: 4) : CGPoint(x: 4, y: 8))
                    }
                    .stroke(Color.primary, lineWidth: 1)
                    .frame(width: small ? 8 : 4, height: small ? 4 : 8)
                    .offset(x: small ? 0 : -3, y: small ? -3 : 0)
                }
                .padding(small ? .top : .leading, 4)
        } else {
            Text(message ?? caption).font(.caption).lineLimit(home ? 1 : 2).minimumScaleFactor(0.7)
        }
    }
    @Environment(\.widgetRenderingMode) private var renderingMode
    private var cut: Bool { renderingMode != .fullColor }

    private func load(_ name: String?) -> UIImage? {
        guard let name else { return nil }
        if !home || cut, let image = SharedPetStore.image((home ? "cut_" : "lock_") + name) { return image }
        return SharedPetStore.image(name)
    }

    private func window(_ start: Double, _ seconds: Int, _ period: Int, _ side: CGFloat) -> some View {
        Text((entry.patStart ?? Calendar.current.startOfDay(for: entry.date)).addingTimeInterval(start - 60), style: .timer)
            .font(.custom("PetOn\(seconds)of\(period)", fixedSize: side))
            .lineLimit(1).multilineTextAlignment(.trailing)
            .frame(width: side, height: side, alignment: .trailing)
            .environment(\.locale, Locale(identifier: "en_US_POSIX")).accessibilityHidden(true)
    }

    private func slice(_ start: Double, _ duration: Double, _ period: Int, _ side: CGFloat) -> some View {
        window(start, 1, period, side).mask { window(start + duration - 1, 1, period, side) }
    }

    private func snores(_ i: Int, _ side: CGFloat) -> some View {
        ZStack {
            ForEach(0..<3) { j in
                let t = (Double(j) + Double(i)/8)/3
                let x = 0.46 + 0.32*t + 0.02*sin(2 * Double.pi*t)
                let y = 0.36 - 0.27*t
                let alpha = min(1.0, t/0.15, (1-t)/0.25)
                Text("z").font(.system(size: side * CGFloat(0.07 + 0.08*t), weight: .heavy, design: .rounded))
                    .foregroundColor(cut ? .primary : Color(red: 0.36, green: 0.38, blue: 0.75))
                    .shadow(color: cut ? .clear : .white, radius: 1)
                    .opacity(alpha)
                    .position(x: side*CGFloat(x), y: side*CGFloat(y))
            }
        }
    }

    private func bubble(_ phase: Int, _ second: Bool, _ side: CGFloat) -> some View {
        Text(duo ? "♥" : (zh ? "喵～" : "Meow~")).font(.system(size: side*(cut && !zh ? 0.065 : 0.085), weight: .heavy, design: .rounded))
            .foregroundColor(cut ? .primary : (duo ? .pink : .black)).padding(.horizontal, side*0.035)
            .background(Capsule().fill(cut || duo ? Color.clear : .white))
            .scaleEffect(phase == 0 ? 0.6 : phase == 1 ? 1.1 : 1)
            .rotationEffect(.degrees(second ? 6 : -6)).opacity(phase == 3 ? 0.4 : 1)
            .position(x: side*(duo ? 0.5 : (cut ? 0.89 : 0.80)), y: side*((duo ? 0.14 : (cut ? 0.47 : 0.40)) - (second ? 0.05 : 0) - (phase == 3 ? 0.035 : 0)))
    }

    private func art(_ image: UIImage) -> some View {
        Image(uiImage: image).resizable().interpolation(.none).widgetArt
    }

    private func picture(_ image: UIImage, frames: [UIImage]?) -> some View {
        let poses = entry.snapshot.pets.first?.poses ?? [:]
        let moving = home && !reduceMotion
        let lick = action == .lick
        let schedule = lick ? groomSchedule : stretchSchedule
        let bubblePeriod = frames == nil ? 5 : 10
        let active = lick || action == .meow
        let frame = frames == nil && moving && active ? load(poses[lick ? "lick" : "meow"]) : nil
        return GeometryReader { geometry in
            let side = min(geometry.size.width, geometry.size.height)
            ZStack {
                if let frames {
                    if !cut, let corner = image.cgImage?.cropping(to: CGRect(x: 0, y: 0, width: 2, height: 2)) {
                        art(UIImage(cgImage: corner))
                    }
                    // Overlap masks so the pet stays visible between frames.
                    if !lick, let intro = frames.last {
                        art(intro).mask {
                            ZStack {
                                window(0, action == .wake ? 4 : 1, 10, side)
                                window(action == .wake ? 3.53 : 1.75, 1, 10, side)
                            }
                        }
                    }
                    art(frames[0]).mask {
                        ZStack {
                            if lick {
                                window(9.25, 1, 10, side)
                                window(10.03, 1, 10, side)
                            } else {
                                if action == .meow {
                                    slice(0.97, 0.81, 10, side)
                                    window(2.72, 1, 10, side)
                                    window(3.53, 1, 10, side)
                                }
                                window(8.5, 1, 10, side)
                                window(9.03, 1, 10, side)
                            }
                        }
                    }
                    ForEach(schedule.indices, id: \.self) { index in
                        let step = schedule[index]
                        art(frames[index+1]).mask {
                            ZStack {
                                ForEach(step.starts, id: \.self) { start in
                                    slice(start, step.duration + 0.03, 10, side)
                                }
                            }
                        }
                    }
                } else if let frame {
                    let period = lick ? 10 : 5
                    let first = lick ? 3 : 1
                    let next = lick ? 4.0 : 1.75
                    let length = lick ? 4 : 1
                    if cut {
                        art(image).mask { window(Double(first), period-first, period, side) }
                            .mask { window(next+Double(length), period-length, period, side) }
                    } else { art(image) }
                    ZStack {
                        art(frame)
                        if lick {
                            art(frame).scaleEffect(1.03).rotationEffect(.degrees(-1.2)).offset(y: side*0.012)
                                .mask { ZStack { slice(0, 0.5, 2, side); slice(1, 0.5, 2, side) } }
                        }
                    }.mask { ZStack { window(0, first, period, side); window(next, length, period, side) } }
                } else {
                    art(image)
                    if moving && !active && action != .wake {
                        ForEach(1..<5) { k in
                            art(image).scaleEffect(x: 1+0.00375*Double(k), y: 1+0.0075*Double(k), anchor: .bottom)
                                .mask { window(Double(k-1)/4, 5-k, 5, side) }
                        }
                    }
                }
                if home, let decor = entry.snapshot.pets.first?.decor,
                   decor.rows.count == 14, decor.rows.allSatisfy({ $0.count == 14 }) {
                    ZStack {
                        ForEach(decor.colors.keys.sorted(), id: \.self) { key in
                            if key != ".", let hex = decor.colors[key], hex.count == 7, hex.first == "#",
                               let rgb = UInt32(hex.dropFirst(), radix: 16) {
                                let r = Double(rgb >> 16) / 255
                                let g = Double((rgb >> 8) & 255) / 255
                                let b = Double(rgb & 255) / 255
                                DecorPixels(rows: decor.rows, key: key)
                                    .fill(cut ? Color.primary.opacity(0.3 + 0.7*(0.299*r + 0.587*g + 0.114*b)) : Color(red: r, green: g, blue: b),
                                          style: FillStyle(antialiased: false))
                            }
                        }
                    }.frame(width: side*0.2, height: side*0.2)
                    .frame(width: side, height: side, alignment: .bottomLeading)
                    .accessibilityHidden(true).allowsHitTesting(false)
                }
                if action == .sleep {
                    if reduceMotion { snores(4, side) }
                    else { ForEach(0..<8) { i in snores(i, side).mask { slice(Double(i)/4, 0.25, 2, side) } } }
                } else if action == .meow {
                    if reduceMotion { bubble(2, false, side) }
                    else {
                        ForEach(0..<8) { i in
                            let phase = i % 4
                            let start = (i >= 4 ? 1.75 : 0) + [0, 0.25, 0.5, 1.5][phase]
                            bubble(phase, i >= 4, side).mask {
                                if phase == 2 { window(start, 1, bubblePeriod, side) }
                                else { slice(start, 0.25, bubblePeriod, side) }
                            }
                        }
                    }
                }
            }.frame(width: side, height: side)
                .clipShape(RoundedRectangle(cornerRadius: home && !cut ? 12 : 0))
        }.aspectRatio(1, contentMode: .fit)
    }
    @ViewBuilder private func petButton(_ image: UIImage, frames: [UIImage]?, petID: String) -> some View {
        if #available(iOS 17, *) {
            picture(image, frames: frames)
                .overlay(alignment: .topTrailing) {
                    if entry.patted { Image(systemName: "heart.fill").widgetArt.font(.system(size: 20)).foregroundStyle(.pink) }
                }
                .animation(.easeInOut(duration: 0.3), value: entry.patted)
                // An accentedDesaturated image inside the button label makes taps fall through and open the app.
                .overlay {
                    Button(intent: PatPetIntent(petID)) {
                        Rectangle().fill(Color.black.opacity(0.001))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(duo ? (zh ? "摸摸它们" : "Pat pets") : (zh ? "摸摸宠物" : "Pat pet"))
                }
        } else { picture(image, frames: frames) }
    }
    private func nameView(_ pet: PetSnapshot.Pet) -> some View {
        HStack(spacing: 4) {
            Text(pet.name).bold().lineLimit(1).minimumScaleFactor(0.7)
            if home, let level = pet.level {
                HStack(spacing: 2) {
                    Image(systemName: "heart.fill").foregroundColor(.pink)
                    Text("\(level)")
                }.font(.caption).fixedSize()
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(zh ? "亲密度 \(level) 级" : "Affinity level \(level)")
            }
        }
    }

    @ViewBuilder private var content: some View {
        let pet = entry.snapshot.pets.first
        let usual = pet?.pose(pose, alternate: entry.patted)
        let key = action == .sleep ? "sleep" : "sit"
        if let pet, let image = load(action == .pose ? usual : pet.poses[key] ?? usual) ?? load(usual) {
            let frames = motionImages(pet)
            let caption = frames == nil || action != .lick ? mood : (zh ? "洗洗小脸" : "Washing my face")
            let message = self.message
            switch family {
            case .accessoryCircular: ZStack { AccessoryWidgetBackground(); petButton(image, frames: frames, petID: pet.id).scaleEffect(0.84) }
            case .systemSmall:
                VStack(spacing: 2) {
                    GeometryReader { space in
                        petButton(image, frames: frames, petID: pet.id)
                            .frame(width: space.size.width, height: space.size.height)
                    }
                    nameView(pet)
                    captionView(caption, message: message)
                }.lineLimit(1).minimumScaleFactor(0.7)
            default:
                HStack {
                    petButton(image, frames: frames, petID: pet.id)
                    VStack(alignment: .leading) {
                        nameView(pet)
                        captionView(caption, message: message)
                        if family == .systemMedium, (message == nil || reminderMessage == nil), let line = reminder(pet) { Text(line).font(.caption) }
                    }.fixedSize(horizontal: false, vertical: true)
                }
            }
        } else if family == .accessoryCircular {
            Image(systemName: "pawprint.circle").widgetArt.accessibilityLabel(zh ? "打开应用生成宠物" : "Open app to generate a pet")
        } else {
            VStack { Image(systemName: "pawprint.fill").widgetArt; Text(zh ? "打开萌宠无忧，生成你的像素宠物" : "Open Pet Companion to create your pixel pet").font(.caption) }
        }
    }
    var body: some View {
        if #available(iOS 17, *) { content.containerBackground(.background, for: .widget) }
        else { content.padding(family == .systemSmall || family == .systemMedium ? 12 : 0) }
    }
}

struct PetWidget: Widget {
    private func configuration() -> some WidgetConfiguration {
        if #available(iOS 17, *) {
            return AppIntentConfiguration(kind: "PetWidget", intent: ChoosePetIntent.self, provider: ConfiguredProvider()) { PetFace(entry: $0) }
        }
        return StaticConfiguration(kind: "PetWidget", provider: Provider()) { PetFace(entry: $0) }
    }

    var body: some WidgetConfiguration {
        configuration()
            .configurationDisplayName(Locale.preferredLanguages.first?.hasPrefix("zh") == true ? "萌宠无忧" : "Pet Companion")
            .description(Locale.preferredLanguages.first?.hasPrefix("zh") == true ? "让像素宠物陪伴你" : "Spend the day with your pixel pet")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular])
    }
}
