import Foundation
import Capacitor
import ActivityKit

// Starts, updates and ends the Walk now Live Activity (Lock Screen and Dynamic Island).
// No push updates yet: the app updates it while it runs, and iOS keeps showing the last update.
// JS name: WalkActivity (see native.js).
@objc(WalkActivityPlugin)
public class WalkActivityPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WalkActivityPlugin"
    public let jsName = "WalkActivity"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise)
    ]

    private var current: Any?   // Activity<WalkAttributes>, kept untyped so the class loads on iOS 15

    @available(iOS 16.2, *)
    private func state(_ call: CAPPluginCall) -> WalkAttributes.ContentState {
        WalkAttributes.ContentState(
            them: call.getString("them") ?? "",
            mySteps: call.getInt("mySteps") ?? 0,
            theirSteps: call.getInt("theirSteps") ?? 0,
            nodsIn: call.getInt("nodsIn") ?? 0,
            nodsOut: call.getInt("nodsOut") ?? 0)
    }

    @objc func start(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *), ActivityAuthorizationInfo().areActivitiesEnabled else { call.resolve(["started": false]); return }
        let attributes = WalkAttributes(you: call.getString("you") ?? "You", startedAt: Date())
        let first = state(call)
        Task {
            // Only one walk at a time: close any left over from a walk the app didn't get to end.
            for old in Activity<WalkAttributes>.activities { await old.end(nil, dismissalPolicy: .immediate) }
            do {
                current = try Activity.request(attributes: attributes, content: .init(state: first, staleDate: nil), pushType: nil)
                call.resolve(["started": true])
            } catch {
                call.resolve(["started": false])
            }
        }
    }

    @objc func update(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *), let activity = current as? Activity<WalkAttributes> else { call.resolve(); return }
        let next = state(call)
        Task { await activity.update(.init(state: next, staleDate: nil)); call.resolve() }
    }

    // Leaves the final numbers on the Lock Screen for 15 minutes, then iOS removes it.
    @objc func end(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *), let activity = current as? Activity<WalkAttributes> else { call.resolve(); return }
        var last = activity.content.state
        if let s = call.getInt("mySteps") { last.mySteps = s }
        if let s = call.getInt("theirSteps") { last.theirSteps = s }
        current = nil
        Task {
            await activity.end(.init(state: last, staleDate: nil), dismissalPolicy: .after(Date().addingTimeInterval(15 * 60)))
            call.resolve()
        }
    }
}
