import SwiftUI

struct LoginView: View {
    @EnvironmentObject private var supabaseManager: SupabaseManager
    @EnvironmentObject private var localizationManager: LocalizationManager

    @State private var email = UserDefaults.standard.string(forKey: "lastUsedEmail") ?? ""
    @State private var password = ""
    @State private var showPassword = false
    @State private var isLoading = false
    @State private var problem: SignInProblem?
    @FocusState private var focusedField: Field?
    @AccessibilityFocusState private var isProblemFocused: Bool

    private enum Field: Hashable { case email, password }

    var body: some View {
        AuthScaffold {
            VStack(alignment: .leading, spacing: Spacing.lg) {
                VStack(alignment: .leading, spacing: Spacing.sm) {
                    Text("login_title".localized)
                        .font(.authTitle)
                        .foregroundStyle(Color.appTextPrimary)
                        .accessibilityAddTraits(.isHeader)
                    Text("login_subtitle".localized)
                        .font(.authNote)
                        .foregroundStyle(Color.appTextSecondary)
                }

                if let problem {
                    AuthNotice(text: problem.messageKey.localized)
                        .accessibilityFocused($isProblemFocused)
                }

                field("email".localized, .email) {
                    TextField("", text: $email)
                        .keyboardType(.emailAddress)
                        .textContentType(.username)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .focused($focusedField, equals: .email)
                        .submitLabel(.next)
                        .onSubmit { focusedField = .password }
                        .accessibilityLabel("email".localized)
                        .accessibilityIdentifier("auth-email")
                }

                field("password".localized, .password) {
                    Group {
                        if showPassword {
                            TextField("", text: $password)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                        } else {
                            SecureField("", text: $password)
                        }
                    }
                    .textContentType(.password)
                    .focused($focusedField, equals: .password)
                    .submitLabel(.go)
                    .onSubmit { Task { await signIn() } }
                    .accessibilityLabel("password".localized)
                    .accessibilityIdentifier("auth-password")

                    Button {
                        showPassword.toggle()
                        focusedField = .password
                    } label: {
                        Image(systemName: showPassword ? "eye.slash" : "eye")
                            .foregroundStyle(Color.appTextSecondary)
                            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
                            .frame(width: 44, height: 44)
                    }
                    .accessibilityLabel((showPassword ? "login_hide_password" : "login_show_password").localized)
                }

                Button {
                    Task { await signIn() }
                } label: {
                    HStack(spacing: Spacing.sm) {
                        if isLoading { ProgressView() }
                        Text((isLoading ? "signing_in" : "sign_in").localized)
                    }
                }
                .buttonStyle(AuthPrimaryButtonStyle())
                .disabled(!isFormValid || isLoading)
                .accessibilityIdentifier("auth-sign-in")

                help
            }
        }
    }

    private var help: some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            Link("login_forgot_password".localized, destination: webURL("forgot-password"))
                .font(.authLabel)
                .foregroundStyle(Color.appHighlight)
                .frame(minHeight: 44)
            Divider()
            ViewThatFits(in: .horizontal) {
                HStack(spacing: Spacing.lg) { legalLinks }
                VStack(alignment: .leading, spacing: 0) { legalLinks }
            }
        }
    }

    @ViewBuilder
    private var legalLinks: some View {
        ForEach([("privacy_policy", "privacy"), ("terms_of_service", "terms")], id: \.0) { key, path in
            Link(key.localized, destination: webURL(path))
                .font(.authNote)
                .foregroundStyle(Color.appTextSecondary)
                .frame(minHeight: 44)
        }
    }

    private func field(_ label: String, _ id: Field, @ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label)
                .font(.authLabel)
                .foregroundStyle(Color.appTextPrimary)
                .accessibilityHidden(true)
            HStack(spacing: 0, content: content)
                .font(.authBody)
                .foregroundStyle(Color.appTextPrimary)
                .padding(.leading, Spacing.md)
                .padding(.trailing, id == .password ? Spacing.xs : Spacing.md)
                .frame(minHeight: 52)
                .background(Color.appSurface, in: RoundedRectangle(cornerRadius: CornerRadius.sm))
                .overlay(
                    RoundedRectangle(cornerRadius: CornerRadius.sm)
                        .stroke(focusedField == id ? Color.appHighlight : Color.appTextTertiary, lineWidth: focusedField == id ? 2 : 1)
                )
                .contentShape(Rectangle())
                .onTapGesture { focusedField = id }
        }
    }

    private var trimmedEmail: String {
        email.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private var isFormValid: Bool {
        !trimmedEmail.isEmpty && !password.isEmpty
    }

    private func webURL(_ path: String) -> URL {
        URL(string: "https://coorder.ai/\(localizationManager.currentLanguage)/\(path)")!
    }

    @MainActor
    private func signIn() async {
        guard isFormValid, !isLoading else { return }
        focusedField = nil
        isLoading = true
        problem = nil
        do {
            // The branch follows the account: one opens directly, several ask.
            try await supabaseManager.signIn(email: trimmedEmail, password: password)
            UserDefaults.standard.set(trimmedEmail, forKey: "lastUsedEmail")
        } catch {
            problem = SignInProblem(error)
            isProblemFocused = true
        }
        isLoading = false
    }
}

#Preview {
    LoginView()
        .environmentObject(SupabaseManager.shared)
        .environmentObject(LocalizationManager.shared)
}
