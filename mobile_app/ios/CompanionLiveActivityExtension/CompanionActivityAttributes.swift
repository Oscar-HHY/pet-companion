import Foundation
import ActivityKit

@available(iOS 16.2, *)
struct CompanionAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var startTime: Date
        var petAvatarBase64: String?
        var poseFile: String?
        var patted: Bool?
    }
    public var petName: String
    public var activityType: String // "walk" | "bath" | "play"

    public init(petName: String, activityType: String) {
        self.petName = petName
        self.activityType = activityType
    }

    // 辅助显示属性
    var display: ActivityDisplay {
        let zh = SharedPetStore.read().zh
        switch activityType {
        case "walk":
            return ActivityDisplay(emoji: "🦮", label: zh ? "散步中" : "Walking", accentColor: "#4ADE80")
        case "bath":
            return ActivityDisplay(emoji: "🛁", label: zh ? "洗澡中" : "Bath time", accentColor: "#60A5FA")
        case "play":
            return ActivityDisplay(emoji: "🎾", label: zh ? "陪玩中" : "Playing", accentColor: "#FACC15")
        default:
            return ActivityDisplay(emoji: "🐾", label: zh ? "互动中" : "Together", accentColor: "#FB923C")
        }
    }

    struct ActivityDisplay {
        let emoji: String
        let label: String
        let accentColor: String
    }
}
