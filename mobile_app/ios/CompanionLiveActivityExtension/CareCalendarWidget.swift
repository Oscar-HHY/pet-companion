import AppIntents
import SwiftUI
import WidgetKit

@available(iOS 17.0, *)
struct CareMonthIntent: AppIntent {
    @Parameter(title: "±") var offset: Int
    init() {}
    init(_ offset: Int) { self.offset = offset }

    static var title: LocalizedStringResource = "📅"
    static var isDiscoverable: Bool { false }

    func perform() async throws -> some IntentResult {
        let defaults = UserDefaults(suiteName: "group.com.beichen.petcompanion")
        defaults?.set(min(3, max(-1, offset)), forKey: "careMonthOffset")
        defaults?.set(Calendar.current.startOfDay(for: Date()).timeIntervalSince1970, forKey: "careMonthDay")
        WidgetCenter.shared.reloadTimelines(ofKind: "CareCalendarWidget")
        return .result()
    }
}

private struct CareEntry: TimelineEntry {
    let date: Date
    let snapshot: PetSnapshot
    var monthOffset: Int = 0
}

private struct CareProvider: TimelineProvider {
    func placeholder(in context: Context) -> CareEntry { CareEntry(date: Date(), snapshot: SharedPetStore.read()) }
    func getSnapshot(in context: Context, completion: @escaping (CareEntry) -> Void) { completion(placeholder(in: context)) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<CareEntry>) -> Void) {
        var now = placeholder(in: context)
        let cal = Calendar.current
        let midnight = cal.startOfDay(for: now.date)
        if #available(iOS 17.0, *), context.family == .systemLarge, !context.isPreview,
           let defaults = UserDefaults(suiteName: "group.com.beichen.petcompanion"),
           defaults.double(forKey: "careMonthDay") == midnight.timeIntervalSince1970 {
            now.monthOffset = min(3, max(-1, defaults.integer(forKey: "careMonthOffset")))
        }
        let entries = (1...7).compactMap { cal.date(byAdding: .day, value: $0, to: midnight) }
            .map { CareEntry(date: $0, snapshot: now.snapshot) }
        completion(Timeline(entries: [now] + entries, policy: .atEnd))
    }
}

private struct CareFace: View {
    typealias Item = PetSnapshot.CareItem
    let entry: CareEntry
    @Environment(\.widgetFamily) var family
    @Environment(\.colorScheme) var scheme
    private var large: Bool { family == .systemLarge }
    private var zh: Bool { entry.snapshot.zh }
    private let cal = Calendar(identifier: .gregorian)
    private var today: Date { cal.startOfDay(for: entry.date) }
    private func shift(_ date: Date, _ days: Int) -> Date { cal.date(byAdding: .day, value: days, to: date)! }
    private func key(_ date: Date) -> String {
        let c = cal.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
    }
    private var displayedMonth: Date {
        let first = cal.dateInterval(of: .month, for: today)!.start
        return cal.date(byAdding: .month, value: entry.monthOffset, to: first)!
    }
    private var days: [Date] {
        let first = large ? displayedMonth : today
        let offset = (cal.component(.weekday, from: first) + 5) % 7
        let count = large ? max(35, ((offset + cal.range(of: .day, in: .month, for: first)!.count + 6) / 7) * 7) : 7
        return (0..<count).map { shift(first, $0 - offset) }
    }
    private func pet(_ id: String) -> PetSnapshot.Pet? { entry.snapshot.pets.first { $0.id == id } }
    private func color(_ pet: PetSnapshot.Pet?) -> Color {
        let hex = pet?.color?.trimmingCharacters(in: CharacterSet(charactersIn: "#")) ?? ""
        let value = UInt32(hex, radix: 16) ?? 0xec3713
        func channel(_ bits: UInt32) -> Double {
            let v = Double((value >> bits) & 255) / 255
            return scheme == .dark ? 0.38 + 0.62 * v : v
        }
        return Color(red: channel(16), green: channel(8), blue: channel(0))
    }
    private func state(_ item: Item) -> String {
        if item.state == "due", item.daily != true, item.kind != "vaccination",
           item.day <= key(shift(today, -7)) { return "missed" }
        return item.state
    }
    private func kind(_ item: Item) -> String {
        let names = ["feed": "喂食", "clean": "铲屎", "walk": "遛狗", "bath": "洗澡", "play": "陪玩", "deworming": "驱虫", "vaccination": "疫苗"]
        return zh ? names[item.kind] ?? item.kind : item.kind.capitalized
    }
    private func line(_ item: Item) -> String {
        [pet(item.pet)?.name ?? "", kind(item), item.day == key(today) ? (zh ? "今天" : "Today") : item.day].joined(separator: " · ")
    }
    private func dayCell(_ date: Date, _ items: [Item]) -> some View {
        let day = key(date)
        let rows = items.filter { $0.day == day && $0.daily != true }
        let label = rows.map { item in
            let status = state(item)
            let translated = ["done": "已完成", "due": "待办", "missed": "未完成"]
            return [pet(item.pet)?.name ?? "", kind(item), zh ? translated[status] ?? status : status].joined(separator: " ")
        }
        return VStack(spacing: 1) {
            Text(String(cal.component(.day, from: date)))
                .font(.caption2.weight(date == today ? .bold : .regular))
                .padding(.horizontal, 3)
                .background(Capsule().fill(date == today ? Color.primary.opacity(0.18) : .clear))
            HStack(spacing: 2) {
                ForEach(Array(rows.prefix(3).enumerated()), id: \.offset) { _, item in
                    let tint = state(item) == "missed" ? Color.gray : color(pet(item.pet))
                    ZStack {
                        if state(item) == "done" { Circle().fill(tint) }
                        else { Circle().strokeBorder(tint, lineWidth: 1.2) }
                    }.frame(width: 5, height: 5)
                }
                if rows.count > 3 { Text("+").font(.system(size: 8)) }
            }.frame(height: 7)
        }.frame(maxWidth: .infinity)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(([day] + label).joined(separator: ", "))
    }
    @available(iOS 17.0, *)
    private func monthArrow(_ step: Int) -> some View {
        let target = entry.monthOffset + step
        let enabled = (-1...3).contains(target)
        return Button(intent: CareMonthIntent(target)) {
            Image(systemName: step < 0 ? "chevron.left" : "chevron.right")
                .font(.caption.weight(.semibold))
                .frame(width: 32, height: 28)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        // A disabled widget button opens the app on tap, so let CareMonthIntent clamp the month.
        .opacity(enabled ? 1 : 0.35)
        .accessibilityLabel(step < 0 ? (zh ? "上个月" : "Previous month") : (zh ? "下个月" : "Next month"))
    }

    @ViewBuilder private var titleRow: some View {
        let title = Text(large ? displayedMonth.formatted(Date.FormatStyle().year().month(.wide).locale(Locale(identifier: zh ? "zh_CN" : "en_US"))) : (zh ? "本周照护" : "Care this week")).font(.headline)
        if #available(iOS 17.0, *), large {
            HStack(spacing: 2) {
                title.lineLimit(1).minimumScaleFactor(0.8)
                Spacer(minLength: 0)
                if entry.monthOffset != 0 {
                    Button(intent: CareMonthIntent(0)) {
                        Text(zh ? "本月" : "This month").font(.caption2)
                            .frame(minWidth: 32, minHeight: 28)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
                monthArrow(-1)
                monthArrow(1)
            }
        } else { title }
    }

    @ViewBuilder private var content: some View {
        if let items = entry.snapshot.calendar, !items.isEmpty {
            let dates = days
            let upcoming = items.filter { state($0) == "due" && ($0.daily != true || $0.day == key(today)) }
                .sorted { ($0.day, $0.pet, $0.kind) < ($1.day, $1.pet, $1.kind) }
            VStack(alignment: .leading, spacing: large ? 4 : 3) {
                titleRow
                if large {
                    HStack {
                        ForEach(Array(entry.snapshot.pets.filter { !$0.id.hasPrefix("duo_") }.prefix(4)), id: \.id) { p in
                            Circle().fill(color(p)).frame(width: 6, height: 6)
                            Text(p.name).font(.caption2).lineLimit(1)
                        }
                    }
                }
                let labels = zh ? ["一","二","三","四","五","六","日"] : ["M","T","W","T","F","S","S"]
                HStack(spacing: 0) {
                    ForEach(0..<7) { i in Text(labels[i]).font(.caption2).frame(maxWidth: .infinity) }
                }
                ForEach(0..<(dates.count / 7), id: \.self) { week in
                    HStack(spacing: 0) {
                        ForEach(0..<7) { i in dayCell(dates[week * 7 + i], items) }
                    }
                }
                ForEach(Array(upcoming.prefix(2).enumerated()), id: \.offset) { _, item in
                    Text(line(item)).font(.caption).lineLimit(1).accessibilityLabel(line(item))
                }
            }
        } else {
            Text(zh ? "打开应用查看照护日历" : "Open the app to see your care calendar.").font(.caption)
        }
    }
    var body: some View {
        if #available(iOS 17, *) { content.containerBackground(.background, for: .widget) }
        else { content.padding(12) }
    }
}

struct CareCalendarWidget: Widget {
    private let zh = Locale.preferredLanguages.first?.hasPrefix("zh") == true
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "CareCalendarWidget", provider: CareProvider()) { CareFace(entry: $0) }
            .configurationDisplayName(zh ? "照护日历" : "Care calendar")
            .description(zh ? "查看宠物照护记录和待办事项" : "See your pets’ care history and upcoming reminders.")
            .supportedFamilies([.systemMedium, .systemLarge])
    }
}
