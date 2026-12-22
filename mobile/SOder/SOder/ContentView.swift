import SwiftUI

struct ContentView: View {
    @StateObject private var supabaseManager = SupabaseManager.shared
    @EnvironmentObject private var localizationManager: LocalizationManager

    var body: some View {
        Group {
            if supabaseManager.launchState != .done {
                AuthLaunchView(isOffline: supabaseManager.launchState == .offline)
                    .environmentObject(supabaseManager)
                    .environmentObject(localizationManager)
                    .transition(.opacity)
            } else if !supabaseManager.isAuthenticated {
                LoginView()
                    .environmentObject(supabaseManager)
                    .environmentObject(localizationManager)
                    .transition(.opacity)
            } else if supabaseManager.needsBranchSelection || supabaseManager.currentRestaurant == nil {
                BranchPickerView()
                    .environmentObject(supabaseManager)
                    .environmentObject(localizationManager)
                    .transition(.opacity)
            } else {
                MainTabView()
                    .environmentObject(supabaseManager)
                    .transition(.opacity)
            }
        }
        .animation(.easeInOut(duration: 0.28), value: supabaseManager.isAuthenticated)
        .animation(.easeInOut(duration: 0.28), value: supabaseManager.needsBranchSelection)
        .animation(.easeInOut(duration: 0.28), value: supabaseManager.currentRestaurant == nil)
        .animation(.easeInOut(duration: 0.28), value: supabaseManager.launchState)
    }
}

#Preview {
    ContentView()
        .environmentObject(LocalizationManager.shared)
}
