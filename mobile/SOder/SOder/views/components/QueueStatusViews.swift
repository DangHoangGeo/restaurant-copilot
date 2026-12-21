import SwiftUI

// Shared queue status for Orders and Kitchen. Freshness comes only from the
// last successful branch read; Realtime is shown as a hint, never as proof.

enum QueueTimeFormat {
    static func time(_ date: Date, language: String) -> String {
        date.formatted(
            Date.FormatStyle(date: .omitted, time: .standard)
                .locale(Locale(identifier: language))
        )
    }

    /// Joins table names with the app language's separator.
    static func list(_ tables: [String]) -> String {
        tables.joined(separator: "queue_list_separator".localized)
    }
}

struct QueueFreshnessBar: View {
    @ObservedObject var orderManager: OrderManager
    @EnvironmentObject private var localizationManager: LocalizationManager

    var body: some View {
        TimelineView(.periodic(from: .now, by: 15)) { context in
            content(now: context.date)
        }
    }

    private func isStale(_ now: Date) -> Bool {
        if orderManager.lastReadFailed { return true }
        guard let confirmed = orderManager.lastConfirmedReadAt else { return false }
        return now.timeIntervalSince(confirmed) > OrderManager.staleAfter
    }

    @ViewBuilder
    private func content(now: Date) -> some View {
        let stale = isStale(now)
        let language = localizationManager.currentLanguage
        HStack(alignment: .center, spacing: Spacing.sm) {
            Image(systemName: iconName(stale: stale))
                .foregroundColor(stale ? .appWarning : (orderManager.isRealtimeConnected ? .appSuccess : .appTextSecondary))
                .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: Spacing.xxs) {
                Text(title(stale: stale, language: language))
                    .font(.queueBodyStrong)
                    .foregroundColor(.appTextPrimary)
                    .fixedSize(horizontal: false, vertical: true)
                Text(detail(stale: stale, language: language))
                    .font(.queueCaption)
                    .foregroundColor(.appTextSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .accessibilityElement(children: .combine)

            Spacer(minLength: Spacing.sm)

            if stale {
                Button {
                    Task { await orderManager.fetchActiveOrders(reason: .manual) }
                } label: {
                    Label("queue_check_now".localized, systemImage: "arrow.clockwise")
                        .font(.queueButton)
                        .padding(.horizontal, Spacing.md)
                        .frame(minHeight: 44)
                        .background(Color.appSurfaceSecondary)
                        .cornerRadius(CornerRadius.sm)
                }
                .buttonStyle(.plain)
                .foregroundColor(.appTextPrimary)
                .disabled(orderManager.isLoading)
                .accessibilityLabel("queue_check_now".localized)
            }
        }
        .padding(.horizontal, Spacing.md)
        .padding(.vertical, Spacing.sm)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(stale ? Color.appWarningLight : Color.appSurface.opacity(0.92))
        .overlay(alignment: .bottom) {
            Rectangle().fill(Color.appBorderLight).frame(height: 1)
        }
    }

    private func iconName(stale: Bool) -> String {
        if stale { return "exclamationmark.triangle.fill" }
        return orderManager.isRealtimeConnected ? "dot.radiowaves.left.and.right" : "clock.arrow.circlepath"
    }

    private func title(stale: Bool, language: String) -> String {
        guard let confirmed = orderManager.lastConfirmedReadAt else {
            return stale ? "queue_stale_title".localized : "queue_checking".localized
        }
        if stale { return "queue_stale_title".localized }
        return "queue_confirmed_at".localized(with: QueueTimeFormat.time(confirmed, language: language))
    }

    private func detail(stale: Bool, language: String) -> String {
        if stale {
            guard let confirmed = orderManager.lastConfirmedReadAt else {
                return "queue_never_confirmed".localized
            }
            return "queue_stale_detail".localized(with: QueueTimeFormat.time(confirmed, language: language))
        }
        return orderManager.isRealtimeConnected ? "queue_live_detail".localized : "queue_polling_detail".localized
    }
}

struct QueueMissedChangesCard: View {
    let changes: QueueChanges
    let onDismiss: () -> Void
    @EnvironmentObject private var localizationManager: LocalizationManager

    var body: some View {
        HStack(alignment: .top, spacing: Spacing.sm) {
            Image(systemName: changes.isEmpty ? "checkmark.circle.fill" : "tray.full.fill")
                .foregroundColor(changes.isEmpty ? .appSuccess : .appInfo)
                .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: Spacing.xs) {
                Text("queue_missed_title".localized(with: QueueTimeFormat.time(changes.since, language: localizationManager.currentLanguage)))
                    .font(.queueBodyStrong)
                    .foregroundColor(.appTextPrimary)
                if changes.isEmpty {
                    Text("queue_missed_none".localized)
                        .font(.queueBody)
                        .foregroundColor(.appTextSecondary)
                }
                if !changes.addedLines.isEmpty {
                    line("queue_missed_added".localized(with: changes.addedLines.count, QueueTimeFormat.list(changes.addedTables)))
                }
                if !changes.canceledLines.isEmpty {
                    line("queue_missed_canceled".localized(with: changes.canceledLines.count, QueueTimeFormat.list(changes.canceledTables)))
                }
                if !changes.closedTables.isEmpty {
                    line("queue_missed_closed".localized(with: changes.closedTables.count, QueueTimeFormat.list(changes.closedTables)))
                }
            }
            .accessibilityElement(children: .combine)

            Spacer(minLength: 0)

            Button(action: onDismiss) {
                Image(systemName: "xmark")
                    .frame(width: 44, height: 44)
            }
            .buttonStyle(.plain)
            .foregroundColor(.appTextSecondary)
            .accessibilityLabel("queue_dismiss".localized)
        }
        .padding(.leading, Spacing.md)
        .padding(.vertical, Spacing.xs)
        .background(Color.appInfoLight)
        .cornerRadius(CornerRadius.md)
        .overlay(
            RoundedRectangle(cornerRadius: CornerRadius.md)
                .stroke(Color.appInfo.opacity(0.25), lineWidth: 1)
        )
    }

    private func line(_ text: String) -> some View {
        Text(text)
            .font(.queueBody)
            .foregroundColor(.appTextPrimary)
            .fixedSize(horizontal: false, vertical: true)
    }
}

struct QueueOutcomeBanner: View {
    let outcome: StatusChangeOutcome
    let onCheck: () -> Void
    let onDismiss: () -> Void

    var body: some View {
        HStack(alignment: .top, spacing: Spacing.sm) {
            Image(systemName: icon)
                .foregroundColor(tint)
                .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: Spacing.xs) {
                ForEach(Array(lines.enumerated()), id: \.offset) { index, text in
                    Text(text)
                        .font(index == 0 ? .queueBodyStrong : .queueBody)
                        .foregroundColor(index == 0 ? .appTextPrimary : .appTextSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .accessibilityElement(children: .combine)

            Spacer(minLength: 0)

            if outcome.kind == .unconfirmed || outcome.kind == .partial {
                Button(action: onCheck) {
                    Text("queue_check_now".localized)
                        .font(.queueButton)
                        .padding(.horizontal, Spacing.md)
                        .frame(minHeight: 44)
                        .background(Color.appSurfaceSecondary)
                        .cornerRadius(CornerRadius.sm)
                }
                .buttonStyle(.plain)
                .foregroundColor(.appTextPrimary)
                .accessibilityLabel("queue_check_now".localized)
            }

            Button(action: onDismiss) {
                Image(systemName: "xmark")
                    .frame(width: 44, height: 44)
            }
            .buttonStyle(.plain)
            .foregroundColor(.appTextSecondary)
            .accessibilityLabel("queue_dismiss".localized)
        }
        .padding(.leading, Spacing.md)
        .padding(.vertical, Spacing.xs)
        .background(Color.appSurfaceElevated)
        .cornerRadius(CornerRadius.md)
        .overlay(
            RoundedRectangle(cornerRadius: CornerRadius.md)
                .stroke(tint.opacity(0.45), lineWidth: 1)
        )
        .shadow(color: Elevation.level1.color, radius: Elevation.level1.radius, y: Elevation.level1.y)
    }

    /// Confirmed, but this screen changed nothing: another screen got there first.
    private var nothingToDo: Bool {
        outcome.kind == .confirmed && outcome.saved == 0
    }

    private var icon: String {
        if nothingToDo { return "info.circle.fill" }
        switch outcome.kind {
        case .confirmed: return "checkmark.circle.fill"
        case .partial: return "exclamationmark.circle.fill"
        case .unconfirmed: return "questionmark.circle.fill"
        case .notSent: return "xmark.octagon.fill"
        }
    }

    private var tint: Color {
        if nothingToDo { return .appInfo }
        switch outcome.kind {
        case .confirmed: return .appSuccess
        case .partial, .unconfirmed: return .appWarning
        case .notSent: return .appError
        }
    }

    var lines: [String] {
        let tables = QueueTimeFormat.list(outcome.tables)
        switch outcome.kind {
        case .confirmed where outcome.saved == 0:
            return [
                "queue_outcome_already_ahead".localized(with: outcome.ahead, outcome.to.displayName),
                "queue_outcome_tables".localized(with: tables)
            ]
        case .confirmed:
            var lines = ["queue_outcome_saved".localized(with: outcome.to.displayName, outcome.saved)]
            if outcome.ahead > 0 {
                lines.append("queue_outcome_ahead".localized(with: outcome.ahead))
            }
            lines.append("queue_outcome_tables".localized(with: tables))
            return lines
        case .partial:
            var lines = ["queue_outcome_partial".localized(with: outcome.saved, outcome.requested, outcome.to.displayName)]
            if !outcome.stillNeeds.isEmpty {
                lines.append("queue_outcome_still_needs".localized(with: outcome.from.displayName, QueueTimeFormat.list(outcome.stillNeedsTables)))
            }
            if outcome.ahead > 0 {
                lines.append("queue_outcome_ahead".localized(with: outcome.ahead))
            }
            if outcome.changedElsewhere > 0 {
                lines.append("queue_outcome_elsewhere".localized(with: outcome.changedElsewhere))
            }
            lines.append("queue_outcome_tables".localized(with: tables))
            return lines
        case .unconfirmed:
            return ["queue_outcome_unconfirmed".localized, "queue_outcome_tables".localized(with: tables)]
        case .notSent:
            return ["queue_outcome_not_sent".localized]
        }
    }
}

/// No confirmed read yet and the last attempt failed: never show an empty
/// queue as "all caught up".
struct QueueUnavailableView: View {
    let onRetry: () -> Void

    var body: some View {
        VStack(spacing: Spacing.md) {
            Image(systemName: "wifi.exclamationmark")
                .font(.queueTitle)
                .foregroundColor(.appWarning)
                .accessibilityHidden(true)
            Text("queue_unavailable_title".localized)
                .font(.queueTitle)
                .foregroundColor(.appTextPrimary)
                .multilineTextAlignment(.center)
            Text("queue_unavailable_detail".localized)
                .font(.queueBody)
                .foregroundColor(.appTextSecondary)
                .multilineTextAlignment(.center)
            Button(action: onRetry) {
                Label("queue_check_now".localized, systemImage: "arrow.clockwise")
                    .font(.queueButton)
                    .padding(.horizontal, Spacing.lg)
                    .frame(minHeight: 44)
                    .background(Color.appSurfaceSecondary)
                    .cornerRadius(CornerRadius.sm)
            }
            .buttonStyle(.plain)
            .foregroundColor(.appTextPrimary)
        }
        .padding(Spacing.lg)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

#if DEBUG
#Preview("Queue status") {
    let line = QueueLineState(id: "1", orderId: "o1", table: "T5", status: .preparing, quantity: 1, createdAt: nil)
    let outcome = StatusChangeOutcome(kind: .partial, from: .preparing, to: .ready, tables: ["T1", "T2", "T5"],
                                      requested: 3, saved: 2, ahead: 0, stillNeeds: [line], changedElsewhere: 0, accepted: 2)
    let changes = QueueChanges(since: Date().addingTimeInterval(-300), addedLines: [line], canceledLines: [], closedTables: ["T9"])
    return VStack(spacing: Spacing.md) {
        QueueFreshnessBar(orderManager: OrderManager.shared)
        QueueMissedChangesCard(changes: changes, onDismiss: {})
        QueueOutcomeBanner(outcome: outcome, onCheck: {}, onDismiss: {})
    }
    .padding()
    .environmentObject(LocalizationManager.shared)
}
#endif
