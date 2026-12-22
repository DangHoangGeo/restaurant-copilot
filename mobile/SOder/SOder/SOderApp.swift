//
//  SOderApp.swift
//  SOder
//
//  Created by Dang Hoang on 2025/06/09.
//

import SwiftUI

@main
struct SOderApp: App {
    @StateObject private var localizationManager = LocalizationManager.shared
    @Environment(\.scenePhase) private var scenePhase
 
    init() {
        AppAppearance.configure()
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(localizationManager)
                .environmentObject(OrderManager.shared)
                .environmentObject(PrinterManager.shared)
        }
        .onChange(of: scenePhase) { _, phase in
            // A suspended iPad receives no order events. Reconcile on return
            // and report what changed while it was away.
            guard phase != .inactive else { return }
            Task { await OrderManager.shared.handleScenePhase(isActive: phase == .active) }
        }
    }
}
