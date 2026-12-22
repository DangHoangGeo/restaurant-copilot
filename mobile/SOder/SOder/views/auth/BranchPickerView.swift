import SwiftUI

/// Asks only when the account works at more than one branch.
struct BranchPickerView: View {
    @EnvironmentObject private var supabaseManager: SupabaseManager
    @EnvironmentObject private var localizationManager: LocalizationManager
    @State private var showSignOutConfirm = false

    var body: some View {
        AuthScaffold {
            VStack(alignment: .leading, spacing: Spacing.lg) {
                VStack(alignment: .leading, spacing: Spacing.sm) {
                    Text("branch_picker_title".localized)
                        .font(.authTitle)
                        .foregroundStyle(Color.appTextPrimary)
                        .accessibilityAddTraits(.isHeader)
                    Text("branch_picker_subtitle".localized)
                        .font(.authNote)
                        .foregroundStyle(Color.appTextSecondary)
                }

                VStack(spacing: Spacing.sm) {
                    ForEach(supabaseManager.accessibleBranches, id: \.id) { branch in
                        Button {
                            supabaseManager.selectBranch(branch)
                        } label: {
                            BranchRow(branch: branch)
                        }
                        .buttonStyle(.plain)
                        .accessibilityHint("branch_picker_open_hint".localized)
                    }
                }

                Button("branch_picker_sign_out".localized) { showSignOutConfirm = true }
                    .buttonStyle(AuthTextButtonStyle())
            }
        }
        .alert("branch_picker_sign_out".localized, isPresented: $showSignOutConfirm) {
            Button("branch_picker_sign_out".localized, role: .destructive) {
                Task { await supabaseManager.signOut() }
            }
            Button("cancel".localized, role: .cancel) {}
        }
    }
}

private struct BranchRow: View {
    let branch: Restaurant

    private var detail: String {
        branch.address?.isEmpty == false ? branch.address! : (branch.branchCode ?? branch.subdomain)
    }

    var body: some View {
        HStack(spacing: Spacing.md) {
            VStack(alignment: .leading, spacing: 2) {
                Text(branch.name ?? branch.subdomain)
                    .font(.authButton)
                    .foregroundStyle(Color.appTextPrimary)
                Text(detail)
                    .font(.authNote)
                    .foregroundStyle(Color.appTextSecondary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Image(systemName: "chevron.right")
                .font(.authLabel)
                .foregroundStyle(Color.appHighlight)
        }
        .multilineTextAlignment(.leading)
        .padding(Spacing.md)
        .frame(minHeight: 64)
        .background(Color.appSurface, in: RoundedRectangle(cornerRadius: CornerRadius.sm))
        .overlay(RoundedRectangle(cornerRadius: CornerRadius.sm).stroke(Color.appBorder, lineWidth: 1))
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

#Preview {
    BranchPickerView()
        .environmentObject(SupabaseManager.shared)
        .environmentObject(LocalizationManager.shared)
}
