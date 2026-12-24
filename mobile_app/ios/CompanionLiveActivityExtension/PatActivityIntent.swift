import ActivityKit
import AppIntents
import WidgetKit

@available(iOS 17, *)
struct PatActivityIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Pat pet"
    @Parameter(title: "Activity") var activityID: String
    init() {}
    init(_ id: String) { activityID = id }

    func perform() async throws -> some IntentResult {
        if let activity = Activity<CompanionAttributes>.activities.first(where: { $0.id == activityID }) {
            var state = activity.content.state
            state.patted = !(state.patted ?? false)
            if let file = SharedPetStore.read().pets.first?.pose(activity.attributes.activityType, alternate: state.patted == true) {
                state.poseFile = "live_" + file
                state.petAvatarBase64 = nil
            }
            await activity.update(.init(state: state, staleDate: nil))
        }
        return .result()
    }
}

@available(iOS 17, *)
struct PatPetIntent: AppIntent {
    @Parameter(title: "Pet") var petID: String
    init() {}
    init(_ id: String) { petID = id }

    static var title: LocalizedStringResource = "Pat pet"
    @MainActor func perform() async throws -> some IntentResult {
        let defaults = UserDefaults(suiteName: "group.com.beichen.petcompanion")
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.timeZone = .current
        formatter.dateFormat = "yyyy-MM-dd"
        let ids = petID.hasPrefix("duo_") ? petID.dropFirst(4).split(separator: "_").map(String.init) : [petID]
        let day = formatter.string(from: Date())
        for id in ids {
            let key = "pats_" + id + "_" + day
            defaults?.set((defaults?.integer(forKey: key) ?? 0) + 1, forKey: key)
        }
        defaults?.set(Date().timeIntervalSince1970 + 10, forKey: "patUntil_" + petID)
        WidgetCenter.shared.reloadTimelines(ofKind: "PetWidget")
        return .result()
    }
}
