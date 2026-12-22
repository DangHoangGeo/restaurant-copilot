import SwiftUI

/// Text styles for the entry screens. They follow Dynamic Type.
extension Font {
    static let authTitle = Font.system(.title, design: .serif, weight: .semibold)
    static let authBody = Font.system(.body)
    static let authLabel = Font.system(.subheadline, weight: .semibold)
    static let authNote = Font.system(.subheadline)
    static let authButton = Font.system(.body, weight: .semibold)
}

/// The street at night above (phone) or beside (iPad) one calm panel.
struct AuthScaffold<Content: View>: View {
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @Environment(\.verticalSizeClass) private var verticalSizeClass
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @ViewBuilder let content: Content

    /// Large text needs the full width more than it needs the picture.
    private var isSideBySide: Bool {
        horizontalSizeClass == .regular && verticalSizeClass == .regular && !dynamicTypeSize.isAccessibilitySize
    }

    var body: some View {
        GeometryReader { proxy in
            let landscape = proxy.size.width > proxy.size.height
            HStack(spacing: 0) {
                if isSideBySide && landscape {
                    picture
                        .frame(width: proxy.size.width * 0.46)
                        .overlay(alignment: .topLeading) { AuthBrand().padding(Spacing.lg) }
                        .ignoresSafeArea()
                }
                ScrollView {
                    VStack(spacing: 0) {
                        header(topInset: proxy.safeAreaInsets.top, showsPicture: !(isSideBySide && landscape))
                        content
                            .frame(maxWidth: 460, alignment: .leading)
                            .padding(.horizontal, Spacing.lg)
                            .padding(.vertical, Spacing.lg)
                    }
                    .frame(maxWidth: .infinity)
                }
                .scrollDismissesKeyboard(.interactively)
                .ignoresSafeArea(.container, edges: .top)
            }
        }
        .background(Color.appBackground.ignoresSafeArea())
    }

    @ViewBuilder
    private func header(topInset: CGFloat, showsPicture: Bool) -> some View {
        HStack {
            if showsPicture { AuthBrand() }
            Spacer()
            AuthLanguageMenu(onPicture: showsPicture)
        }
        .padding(.horizontal, Spacing.lg)
        .padding(.top, topInset + Spacing.sm)
        .frame(height: topInset + pictureHeight(showsPicture), alignment: .top)
        .background {
            if showsPicture { picture }
        }
    }

    private func pictureHeight(_ showsPicture: Bool) -> CGFloat {
        guard showsPicture, verticalSizeClass == .regular, !dynamicTypeSize.isAccessibilitySize else { return 68 }
        return isSideBySide ? 260 : 150
    }

    private var picture: some View {
        GeometryReader { proxy in
            Image("AuthLanterns")
                .resizable()
                .scaledToFill()
                // The restaurant front is on the right of the print.
                .frame(width: proxy.size.width, height: proxy.size.height, alignment: Alignment(horizontal: .shopfront, vertical: .center))
                .clipped()
                .overlay(LinearGradient(colors: [.black.opacity(0.62), .clear], startPoint: .top, endPoint: .center))
        }
        .accessibilityHidden(true)
    }
}

private extension HorizontalAlignment {
    enum Shopfront: AlignmentID {
        static func defaultValue(in context: ViewDimensions) -> CGFloat { context.width * 0.76 }
    }
    static let shopfront = HorizontalAlignment(Shopfront.self)
}

struct AuthBrand: View {
    var body: some View {
        HStack(spacing: Spacing.sm) {
            Image("CoorderMark")
                .resizable()
                .scaledToFit()
                .frame(width: 32, height: 32)
            Text("app_name".localized)
                .font(.system(size: 20, weight: .semibold))
                .foregroundStyle(.white)
        }
        .frame(minHeight: 44)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("app_name".localized)
    }
}

/// One tap opens the list, a second picks the language. No extra sheet.
struct AuthLanguageMenu: View {
    @EnvironmentObject private var localizationManager: LocalizationManager
    let onPicture: Bool

    var body: some View {
        Menu {
            Picker("language_selector".localized, selection: selection) {
                ForEach(localizationManager.supportedLanguages, id: \.self) { code in
                    Text(name(code)).tag(code)
                }
            }
        } label: {
            Label(name(localizationManager.currentLanguage), systemImage: "globe")
                .font(.authLabel)
                .foregroundStyle(onPicture ? Color.white : Color.appTextPrimary)
                .padding(.horizontal, Spacing.md)
                .frame(minHeight: 44)
                .background(onPicture ? Color.black.opacity(0.55) : Color.appSurfaceSecondary, in: RoundedRectangle(cornerRadius: CornerRadius.sm))
        }
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        .accessibilityLabel("language_selector".localized)
        .accessibilityValue(name(localizationManager.currentLanguage))
        .accessibilityIdentifier("auth-language")
    }

    private var selection: Binding<String> {
        Binding(get: { localizationManager.currentLanguage }, set: { localizationManager.setLanguage($0) })
    }

    private func name(_ code: String) -> String {
        localizationManager.supportedLanguageNames[code] ?? code
    }
}

struct AuthPrimaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.authButton)
            .multilineTextAlignment(.center)
            .foregroundStyle(isEnabled ? Color.appOnHighlight : Color.appTextSecondary)
            .padding(.horizontal, Spacing.md)
            .padding(.vertical, 14)
            .frame(maxWidth: .infinity, minHeight: 52)
            .background(isEnabled ? Color.appHighlight : Color.appSurfaceSecondary, in: RoundedRectangle(cornerRadius: CornerRadius.sm))
            .opacity(configuration.isPressed ? 0.82 : 1)
    }
}

struct AuthTextButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.authLabel)
            .foregroundStyle(Color.appHighlight)
            .frame(maxWidth: .infinity, minHeight: 48)
            .contentShape(Rectangle())
            .opacity(configuration.isPressed ? 0.6 : 1)
    }
}

struct AuthNotice: View {
    let text: String

    var body: some View {
        Label {
            Text(text).fixedSize(horizontal: false, vertical: true)
        } icon: {
            Image(systemName: "exclamationmark.circle.fill").foregroundStyle(Color.appError)
        }
        .font(.authNote)
        .foregroundStyle(Color.appTextPrimary)
        .padding(Spacing.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.appErrorLight, in: RoundedRectangle(cornerRadius: CornerRadius.sm))
        .accessibilityIdentifier("auth-notice")
    }
}

/// Shown while a saved sign-in is checked, and when it cannot be checked yet.
struct AuthLaunchView: View {
    @EnvironmentObject private var supabaseManager: SupabaseManager
    let isOffline: Bool
    @State private var isRetrying = false

    var body: some View {
        if isOffline {
            AuthScaffold {
                VStack(alignment: .leading, spacing: Spacing.md) {
                    Text("auth_offline_title".localized)
                        .font(.authTitle)
                        .accessibilityAddTraits(.isHeader)
                    Text("auth_offline_body".localized)
                        .font(.authBody)
                        .foregroundStyle(Color.appTextSecondary)
                    Button {
                        Task {
                            isRetrying = true
                            await supabaseManager.checkAuthStatus()
                            isRetrying = false
                        }
                    } label: {
                        Text((isRetrying ? "auth_checking" : "auth_retry").localized)
                    }
                    .buttonStyle(AuthPrimaryButtonStyle())
                    .disabled(isRetrying)
                    .padding(.top, Spacing.sm)
                    Button("branch_picker_sign_out".localized) {
                        Task { await supabaseManager.signOut() }
                    }
                    .buttonStyle(AuthTextButtonStyle())
                }
                .foregroundStyle(Color.appTextPrimary)
            }
        } else {
            VStack(spacing: Spacing.md) {
                Image("CoorderMark")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 72, height: 72)
                    .accessibilityHidden(true)
                ProgressView().accessibilityLabel("auth_checking".localized)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color.appBackground.ignoresSafeArea())
        }
    }
}
