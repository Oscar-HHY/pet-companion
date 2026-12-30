import SwiftUI
import WidgetKit

private struct CareEntry: TimelineEntry {
    let date: Date
    let snapshot: PetSnapshot
}

private struct CareProvider: TimelineProvider {
    func placeholder(in context: Context) -> CareEntry { CareEntry(date: Date(), snapshot: SharedPetStore.read()) }
    func getSnapshot(in context: Context, completion: @escaping (CareEntry) -> Void) { completion(placeholder(in: context)) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<CareEntry>) -> Void) {
        let now = placeholder(in: context)
        let cal = Calendar.current
        let midnight = cal.startOfDay(for: now.date)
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
    private var days: [Date] {
        let first = large ? cal.dateInterval(of: .month, for: today)!.start : today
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
    @ViewBuilder private var content: some View {
        if let items = entry.snapshot.calendar, !items.isEmpty {
            let dates = days
            let upcoming = items.filter { state($0) == "due" && ($0.daily != true || $0.day == key(today)) }
                .sorted { ($0.day, $0.pet, $0.kind) < ($1.day, $1.pet, $1.kind) }
            VStack(alignment: .leading, spacing: large ? 4 : 3) {
                Text(large ? today.formatted(Date.FormatStyle().year().month(.wide).locale(Locale(identifier: zh ? "zh_CN" : "en_US"))) : (zh ? "本周照护" : "Care this week")).font(.headline)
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
