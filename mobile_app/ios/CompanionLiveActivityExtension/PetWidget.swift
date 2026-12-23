import AppIntents
import SwiftUI
import WidgetKit

private struct Entry: TimelineEntry {
    let date: Date
    let snapshot: PetSnapshot
    var patted = false
}

private struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry {
        var snapshot = SharedPetStore.read()
        snapshot.pets = []
        return Entry(date: Date(), snapshot: snapshot)
    }
    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(Entry(date: Date(), snapshot: SharedPetStore.read()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        let now = Date(), snapshot = SharedPetStore.read()
        let hour = Calendar.current.dateInterval(of: .hour, for: now)?.start ?? now
        let until = Date(timeIntervalSince1970: UserDefaults(suiteName: "group.com.beichen.petcompanion")?.double(forKey: "patUntil") ?? 0)
        var entries = [Entry(date: now, snapshot: snapshot, patted: until > now)]
        if until > now { entries.append(Entry(date: until, snapshot: snapshot)) }
        let slotStart = hour.addingTimeInterval(Double(Calendar.current.component(.minute, from: now) / 10) * 600)
        for n in 1...24 {
            let date = slotStart.addingTimeInterval(Double(n) * 600)
            if date != until { entries.append(Entry(date: date, snapshot: snapshot, patted: date < until)) }
        }
        completion(Timeline(entries: entries.sorted { $0.date < $1.date }, policy: .atEnd))
    }
}

private enum Action {
    case lick, meow, sleep, pose
}

private extension Image {
    @ViewBuilder var widgetArt: some View {
        if #available(iOS 18, *) { self.widgetAccentedRenderingMode(.accentedDesaturated) }
        else { self }
    }
}

private struct PetFace: View {
    let entry: Entry
    @Environment(\.widgetFamily) var family
    private var zh: Bool { entry.snapshot.zh }
    private var hour: Int { Calendar.current.component(.hour, from: entry.date) }
    private var pose: String { (5..<11).contains(hour) ? "walk" : (11..<18).contains(hour) ? "play" : "bath" }
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    private var home: Bool { family == .systemSmall || family == .systemMedium }
    private var night: Bool { hour >= 22 || hour < 7 }
    private var action: Action {
        guard home, let poses = entry.snapshot.pets.first?.poses, poses["sit"] != nil else { return .pose }
        if entry.patted { return poses["meow"] == nil ? .pose : .meow }
        if night { return .sleep }
        let rotation: [Action] = [.lick, .pose, .meow, .lick, .pose, .sleep]
        let slot = Calendar.current.component(.minute, from: entry.date) / 10
        let selected = rotation[slot]
        if selected == .pose && ["walk", "play", "bath"].allSatisfy({ poses[$0] == nil }) { return .lick }
        return selected
    }

    private var mood: String {
        if entry.patted { return zh ? "最喜欢你啦！" : "Love those pats!" }
        switch action {
        case .lick: return zh ? "舔舔小爪子" : "Washing my paws"
        case .meow: return zh ? "在叫你呢" : "Calling for you"
        case .sleep: return night ? (zh ? "做个甜甜的梦" : "Sweet dreams") : (zh ? "打个小盹" : "Taking a nap")
        case .pose: break
        }
        if hour < 5 || hour >= 22 { return zh ? "做个甜甜的梦" : "Sweet dreams" }
        switch pose {
        case "walk": return zh ? "一起散步吧" : "Time for a walk"
        case "play": return zh ? "来玩球吧" : "Let's play fetch"
        default: return zh ? "泡泡澡时间" : "Bubble bath time"
        }
    }
    private func reminder(_ pet: PetSnapshot.Pet) -> String? {
        guard let next = pet.reminders.min(by: { $0.date < $1.date }) else { return nil }
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = .current
        formatter.dateFormat = "yyyy-MM-dd"
        let cal = Calendar.current
        guard let due = formatter.date(from: next.date),
              let days = cal.dateComponents([.day], from: cal.startOfDay(for: entry.date), to: due).day else { return nil }
        let kind = next.kind == "vaccination" ? (zh ? "疫苗" : "Vaccination") : (zh ? "驱虫" : "Deworming")
        let when = days == 0 ? (zh ? "今天" : "Today") : days < 0 ? (zh ? "已逾期" : "Overdue") : (zh ? "\(days) 天后" : "In \(days)d")
        return kind + " · " + when
    }
    @ViewBuilder private func picture(_ image: UIImage) -> some View {
        let poses = entry.snapshot.pets.first?.poses ?? [:]
        let base: UIImage = {
            switch action {
            case .lick, .meow: return SharedPetStore.image(poses["sit"]) ?? image
            case .sleep: return SharedPetStore.image(poses["sleep"]) ?? image
            case .pose: return image
            }
        }()
        GeometryReader { geometry in
            let side = min(geometry.size.width, geometry.size.height)
            Image(uiImage: base).resizable().interpolation(.none).widgetArt
                .frame(width: side, height: side)
                .overlay {
                    if home && !reduceMotion && (!entry.patted || action == .meow) {
                        let breathing = action == .sleep || action == .pose
                        let second = breathing ? base : SharedPetStore.image(poses[action == .lick ? "lick" : "meow"])
                        if let second {
                            Image(uiImage: second).resizable().interpolation(.none).widgetArt
                                .scaleEffect(x: breathing ? 1.015 : 1, y: breathing ? 1.03 : 1, anchor: .bottom)
                                .mask(alignment: .trailing) {
                                    Text(Calendar.current.startOfDay(for: entry.date), style: .timer)
                                        .font(.custom(breathing ? "PetBreath" : action == .lick ? "PetLick" : "PetMeow", fixedSize: side))
                                        .lineLimit(1).multilineTextAlignment(.trailing)
                                        .frame(width: side, height: side, alignment: .trailing)
                                        .environment(\.locale, Locale(identifier: "en_US_POSIX"))
                                        .accessibilityHidden(true)
                                }
                        }
                    }
                }
                .clipShape(RoundedRectangle(cornerRadius: family == .accessoryCircular ? 0 : 12))
        }
        .aspectRatio(1, contentMode: .fit)
    }
    @ViewBuilder private func petButton(_ image: UIImage) -> some View {
        if #available(iOS 17, *) {
            picture(image)
                .overlay(alignment: .topTrailing) {
                    if entry.patted { Image(systemName: "heart.fill").widgetArt.font(.system(size: 20)).foregroundStyle(.pink) }
                }
                .animation(.easeInOut(duration: 0.3), value: entry.patted)
                // An accentedDesaturated image inside the button label makes taps fall through and open the app.
                .overlay {
                    Button(intent: PatPetIntent()) {
                        Rectangle().fill(Color.black.opacity(0.001))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(zh ? "摸摸宠物" : "Pat pet")
                }
        } else { picture(image) }
    }
    @ViewBuilder private var content: some View {
        if let pet = entry.snapshot.pets.first, let image = SharedPetStore.image(pet.pose(pose, alternate: entry.patted)) {
            switch family {
            case .accessoryCircular: petButton(image).clipShape(Circle())
            case .systemSmall:
                VStack(spacing: 2) {
                    GeometryReader { space in
                        petButton(image)
                            .frame(width: space.size.width, height: space.size.height)
                    }
                    Text(pet.name).bold()
                    Text(mood).font(.caption)
                }.lineLimit(1).minimumScaleFactor(0.7)
            default:
                HStack {
                    petButton(image)
                    VStack(alignment: .leading) {
                        Text(pet.name).bold().lineLimit(1).minimumScaleFactor(0.7)
                        Text(mood).font(.caption).lineLimit(1).minimumScaleFactor(0.7)
                        if family == .systemMedium, let line = reminder(pet) { Text(line).font(.caption) }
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
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "PetWidget", provider: Provider()) { PetFace(entry: $0) }
            .configurationDisplayName(Locale.preferredLanguages.first?.hasPrefix("zh") == true ? "萌宠无忧" : "Pet Companion")
            .description(Locale.preferredLanguages.first?.hasPrefix("zh") == true ? "让像素宠物陪伴你" : "Spend the day with your pixel pet")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular])
    }
}
