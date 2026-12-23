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
    static var title: LocalizedStringResource = "Pat pet"
    func perform() async throws -> some IntentResult {
        UserDefaults(suiteName: "group.com.beichen.petcompanion")?.set(Date().timeIntervalSince1970 + 6, forKey: "patUntil")
        WidgetCenter.shared.reloadTimelines(ofKind: "PetWidget")
        return .result()
    }
}
