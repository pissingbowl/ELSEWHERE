import Foundation
import Capacitor
import HealthKit

// Reads today's step count and walking + running distance from Apple Health.
// Read only: Elsewhere never writes to Health. JS name: ElsewhereHealth (see native.js).
@objc(HealthPlugin)
public class HealthPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HealthPlugin"
    public let jsName = "ElsewhereHealth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "requestAuthorization", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "today", returnType: CAPPluginReturnPromise)
    ]

    private let store = HKHealthStore()
    private let steps = HKObjectType.quantityType(forIdentifier: .stepCount)!
    private let distance = HKObjectType.quantityType(forIdentifier: .distanceWalkingRunning)!

    // Shows Apple's Health permission sheet the first time; after that it returns at once.
    // HealthKit never says whether reading was allowed, so "requested" only means the sheet was handled.
    @objc func requestAuthorization(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { call.resolve(["requested": false]); return }
        store.requestAuthorization(toShare: [], read: [steps, distance]) { ok, _ in
            call.resolve(["requested": ok])
        }
    }

    // Today's totals since local midnight: { steps, miles }. Both are 0 when access was refused.
    @objc func today(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { call.resolve(["steps": 0, "miles": 0]); return }
        let start = Calendar.current.startOfDay(for: Date())
        let predicate = HKQuery.predicateForSamples(withStart: start, end: Date(), options: .strictStartDate)
        let group = DispatchGroup()
        var stepTotal = 0.0, mileTotal = 0.0
        group.enter()
        store.execute(HKStatisticsQuery(quantityType: steps, quantitySamplePredicate: predicate, options: .cumulativeSum) { _, stats, _ in
            stepTotal = stats?.sumQuantity()?.doubleValue(for: .count()) ?? 0
            group.leave()
        })
        group.enter()
        store.execute(HKStatisticsQuery(quantityType: distance, quantitySamplePredicate: predicate, options: .cumulativeSum) { _, stats, _ in
            mileTotal = stats?.sumQuantity()?.doubleValue(for: .mile()) ?? 0
            group.leave()
        })
        group.notify(queue: .main) {
            call.resolve(["steps": Int(stepTotal.rounded()), "miles": mileTotal])
        }
    }
}
