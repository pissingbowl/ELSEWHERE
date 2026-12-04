import Foundation
import UIKit
import Capacitor
import StoreKit

// Keeper through StoreKit 2: two auto-renewing subscriptions (monthly, yearly) in one group and a lifetime
// non-consumable. Apple's own sheet confirms every purchase. JS name: Keeper (see native.js).
@objc(KeeperPlugin)
public class KeeperPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "KeeperPlugin"
    public let jsName = "Keeper"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "products", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "manage", returnType: CAPPluginReturnPromise)
    ]

    // Must match native.js, App Store Connect and Elsewhere.storekit.
    static let ids = [
        "com.liminaloddities.elsewhere.keeper.monthly",
        "com.liminaloddities.elsewhere.keeper.yearly",
        "com.liminaloddities.elsewhere.keeper.lifetime"
    ]

    private var updates: Task<Void, Never>?

    // Renewals, Ask to Buy approvals and purchases made on another device arrive here; each is finished so
    // StoreKit stops redelivering it. The web side asks for status again whenever the app opens.
    override public func load() {
        updates = Task.detached {
            for await result in Transaction.updates {
                if case .verified(let t) = result { await t.finish() }
            }
        }
    }
    deinit { updates?.cancel() }

    static func active() async -> Bool {
        for await result in Transaction.currentEntitlements {
            if case .verified(let t) = result, ids.contains(t.productID), t.revocationDate == nil {
                if let exp = t.expirationDate, exp < Date() { continue }
                return true
            }
        }
        return false
    }

    @objc func products(_ call: CAPPluginCall) {
        let ids = call.getArray("ids", String.self) ?? KeeperPlugin.ids
        Task {
            do {
                let found = try await Product.products(for: ids)
                call.resolve(["products": found.map { ["id": $0.id, "displayName": $0.displayName, "displayPrice": $0.displayPrice] }])
            } catch {
                call.reject("Couldn't load products", nil, error)
            }
        }
    }

    @objc func status(_ call: CAPPluginCall) {
        Task { call.resolve(["active": await KeeperPlugin.active()]) }
    }

    // Resolves { result: "bought" | "pending" | "cancelled" | "failed" }.
    @objc func purchase(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), KeeperPlugin.ids.contains(id) else { call.resolve(["result": "failed"]); return }
        Task {
            do {
                guard let product = try await Product.products(for: [id]).first else { call.resolve(["result": "failed"]); return }
                switch try await product.purchase() {
                case .success(let verification):
                    if case .verified(let t) = verification {
                        await t.finish()
                        call.resolve(["result": "bought"])
                    } else {
                        call.resolve(["result": "failed"])
                    }
                case .pending:
                    call.resolve(["result": "pending"])
                case .userCancelled:
                    call.resolve(["result": "cancelled"])
                @unknown default:
                    call.resolve(["result": "failed"])
                }
            } catch {
                call.resolve(["result": "failed"])
            }
        }
    }

    // Restore Purchases: Apple asks for the Apple ID password if needed, then entitlements are read again.
    @objc func restore(_ call: CAPPluginCall) {
        Task {
            try? await AppStore.sync()
            call.resolve(["active": await KeeperPlugin.active()])
        }
    }

    // Apple's sheet for changing plans or cancelling.
    @objc func manage(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let scene = UIApplication.shared.connectedScenes.first(where: { $0.activationState == .foregroundActive }) as? UIWindowScene else {
                call.resolve(["shown": false]); return
            }
            do { try await AppStore.showManageSubscriptions(in: scene); call.resolve(["shown": true]) }
            catch { call.resolve(["shown": false]) }
        }
    }
}
