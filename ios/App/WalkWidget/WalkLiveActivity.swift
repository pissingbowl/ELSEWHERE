import ActivityKit
import WidgetKit
import SwiftUI

// How a Walk now walk looks on the Lock Screen and in the Dynamic Island. A stub: names, steps, nods and the
// walk's running time, in plain system type. Restyle in Elsewhere's look once it runs on a phone.
struct WalkLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: WalkAttributes.self) { context in
            WalkLockScreen(context: context)
                .activityBackgroundTint(Color(red: 0.96, green: 0.94, blue: 0.90))
                .activitySystemActionForegroundColor(.black)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    VStack(alignment: .leading) {
                        Text(context.attributes.you).font(.caption).foregroundStyle(.secondary)
                        Text("\(context.state.mySteps)").font(.title3.monospacedDigit())
                    }
                }
                DynamicIslandExpandedRegion(.trailing) {
                    VStack(alignment: .trailing) {
                        Text(themLabel(context.state)).font(.caption).foregroundStyle(.secondary)
                        Text("\(context.state.theirSteps)").font(.title3.monospacedDigit())
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack {
                        Text(context.attributes.startedAt, style: .timer).monospacedDigit()
                        Spacer()
                        Text(nodLine(context.state)).font(.caption)
                    }
                }
            } compactLeading: {
                Image(systemName: "figure.walk")
            } compactTrailing: {
                Text("\(context.state.mySteps)").monospacedDigit()
            } minimal: {
                Image(systemName: "figure.walk")
            }
        }
    }
}

struct WalkLockScreen: View {
    let context: ActivityViewContext<WalkAttributes>
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("WALK NOW").font(.caption2.weight(.semibold)).foregroundStyle(.secondary)
                Spacer()
                Text(context.attributes.startedAt, style: .timer).font(.caption.monospacedDigit()).foregroundStyle(.secondary)
            }
            HStack(alignment: .firstTextBaseline) {
                VStack(alignment: .leading) {
                    Text(context.attributes.you).font(.caption)
                    Text("\(context.state.mySteps) steps").font(.headline.monospacedDigit())
                }
                Spacer()
                VStack(alignment: .trailing) {
                    Text(themLabel(context.state)).font(.caption)
                    Text("\(context.state.theirSteps) steps").font(.headline.monospacedDigit())
                }
            }
            Text(nodLine(context.state)).font(.caption).foregroundStyle(.secondary)
        }
        .padding()
    }
}

private func themLabel(_ s: WalkAttributes.ContentState) -> String {
    s.them.isEmpty ? "Looking for someone" : s.them
}
private func nodLine(_ s: WalkAttributes.ContentState) -> String {
    if s.them.isEmpty { return "Keep walking. Someone will be out." }
    return "\(s.nodsOut) nods sent · \(s.nodsIn) back"
}
