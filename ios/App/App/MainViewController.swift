import UIKit
import Capacitor

// The app's one screen: Capacitor's web view, plus Elsewhere's own native plugins.
// Main.storyboard points at this class instead of CAPBridgeViewController.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(HealthPlugin())
        bridge?.registerPluginInstance(KeeperPlugin())
        bridge?.registerPluginInstance(WalkActivityPlugin())
    }
}
