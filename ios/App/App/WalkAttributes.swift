import Foundation
import ActivityKit

// The Walk now Live Activity's data. This file belongs to both targets: the App (which starts and updates
// the activity) and the WalkWidget extension (which draws it). In Xcode, tick both under Target Membership.
@available(iOS 16.1, *)
struct WalkAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        var them: String        // the other walker's trail name, empty while looking
        var mySteps: Int
        var theirSteps: Int
        var nodsIn: Int
        var nodsOut: Int
    }
    var you: String
    var startedAt: Date
}
