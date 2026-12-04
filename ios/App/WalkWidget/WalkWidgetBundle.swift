import WidgetKit
import SwiftUI

// The widget extension's entry point. It holds only the Walk now Live Activity for now.
@main
struct WalkWidgetBundle: WidgetBundle {
    var body: some Widget {
        WalkLiveActivity()
    }
}
