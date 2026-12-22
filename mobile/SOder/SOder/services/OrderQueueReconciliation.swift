import Foundation

// Pure queue rules for the iPad. OrderManager owns the network and the
// published state; everything here is deterministic so it can be tested
// without a server.

/// Why a branch-scoped read ran. Only these values leave the device in logs.
enum QueueReadReason: String {
    case launch
    case realtime
    case reconnect
    case poll
    case foreground
    case manual
    case write
}

/// One line as a confirmed read showed it.
struct QueueLineState: Equatable {
    let id: String
    let orderId: String
    let table: String
    let status: OrderItemStatus
    let quantity: Int
    let createdAt: Date?
}

/// Everything the last successful branch read returned.
struct QueueSnapshot: Equatable {
    let readAt: Date
    let openOrderIds: Set<String>
    let lines: [String: QueueLineState]
    let tablesByOrder: [String: String]

    init(orders: [Order], readAt: Date, tableLabel: (Order) -> String = QueueSnapshot.defaultTableLabel) {
        self.readAt = readAt
        var lines: [String: QueueLineState] = [:]
        var tables: [String: String] = [:]
        for order in orders {
            let table = tableLabel(order)
            tables[order.id] = table
            for item in order.order_items ?? [] {
                lines[item.id] = QueueLineState(
                    id: item.id,
                    orderId: order.id,
                    table: table,
                    status: item.status,
                    quantity: max(item.quantity, 1),
                    createdAt: QueueTime.parse(item.created_at)
                )
            }
        }
        self.openOrderIds = Set(orders.map(\.id))
        self.lines = lines
        self.tablesByOrder = tables
    }

    static func defaultTableLabel(_ order: Order) -> String {
        if let name = order.table?.name, !name.isEmpty {
            return name
        }
        return String(format: "order_table_number".localized, order.table_id)
    }
}

/// What changed between two confirmed reads.
struct QueueChanges: Equatable {
    let since: Date
    let addedLines: [QueueLineState]
    let canceledLines: [QueueLineState]
    let closedTables: [String]

    var isEmpty: Bool {
        addedLines.isEmpty && canceledLines.isEmpty && closedTables.isEmpty
    }

    var addedTables: [String] { QueueTables.sorted(addedLines.map(\.table)) }
    var canceledTables: [String] { QueueTables.sorted(canceledLines.map(\.table)) }

    static func between(_ previous: QueueSnapshot, _ current: QueueSnapshot) -> QueueChanges {
        let added = current.lines.values
            .filter { previous.lines[$0.id] == nil && $0.status != .canceled }
            .sorted(by: QueueLineOrder.byTableThenId)
        let canceled = current.lines.values
            .filter { line in
                guard line.status == .canceled else { return false }
                guard let before = previous.lines[line.id] else { return false }
                return before.status != .canceled
            }
            .sorted(by: QueueLineOrder.byTableThenId)
        let closed = previous.openOrderIds
            .subtracting(current.openOrderIds)
            .compactMap { previous.tablesByOrder[$0] }
        return QueueChanges(
            since: previous.readAt,
            addedLines: added,
            canceledLines: canceled,
            closedTables: QueueTables.sorted(closed)
        )
    }
}

/// The next step a kitchen tap moves a line to. Served and canceled are
/// final: a tap never cancels or reopens a dish.
extension OrderItemStatus {
    var kitchenNextStatus: OrderItemStatus? {
        switch self {
        case .new: return .preparing
        case .preparing: return .ready
        case .ready: return .served
        case .draft, .served, .canceled: return nil
        }
    }

    /// Position along the service path; canceled and draft are off the path.
    var serviceRank: Int? {
        switch self {
        case .new: return 1
        case .preparing: return 2
        case .ready: return 3
        case .served: return 4
        case .draft, .canceled: return nil
        }
    }
}

/// The result of one deliberate status change, decided only by a confirmed
/// read (or by the row the conditional write itself returned).
struct StatusChangeOutcome: Equatable {
    enum Kind: Equatable {
        /// Every line is at the requested step, or already past it.
        case confirmed
        /// Some lines still need work or were changed elsewhere.
        case partial
        /// The confirming read failed; nothing is claimed.
        case unconfirmed
        /// Nothing was sent.
        case notSent
    }

    let kind: Kind
    let from: OrderItemStatus
    let to: OrderItemStatus
    /// Every table the action touched, disclosed before and after.
    let tables: [String]
    let requested: Int
    let saved: Int
    let ahead: Int
    let stillNeeds: [QueueLineState]
    let changedElsewhere: Int
    let accepted: Int

    var stillNeedsTables: [String] { QueueTables.sorted(stillNeeds.map(\.table)) }

    static func notSent(from: OrderItemStatus, to: OrderItemStatus, tables: [String], requested: Int) -> StatusChangeOutcome {
        StatusChangeOutcome(kind: .notSent, from: from, to: to, tables: QueueTables.sorted(tables), requested: requested,
                            saved: 0, ahead: 0, stillNeeds: [], changedElsewhere: 0, accepted: 0)
    }

    /// - Parameters:
    ///   - lineIds: the lines the person acted on.
    ///   - acceptedIds: lines whose conditional write returned a row.
    ///   - snapshot: the confirming read, or nil if it failed.
    static func resolve(
        lineIds: [String],
        from: OrderItemStatus,
        to: OrderItemStatus,
        tables: [String],
        acceptedIds: Set<String>,
        snapshot: QueueSnapshot?
    ) -> StatusChangeOutcome {
        let sortedTables = QueueTables.sorted(tables)
        guard let snapshot else {
            return StatusChangeOutcome(kind: .unconfirmed, from: from, to: to, tables: sortedTables,
                                       requested: lineIds.count, saved: 0, ahead: 0, stillNeeds: [],
                                       changedElsewhere: 0, accepted: acceptedIds.count)
        }

        var saved = 0
        var ahead = 0
        var elsewhere = 0
        var stillNeeds: [QueueLineState] = []
        let targetRank = to.serviceRank

        for id in lineIds {
            guard let line = snapshot.lines[id] else {
                // The ticket left the open queue (closed or paid). The row the
                // write returned is the only proof of our step.
                if acceptedIds.contains(id) { saved += 1 } else { elsewhere += 1 }
                continue
            }
            if line.status == to {
                saved += 1
            } else if line.status == from {
                stillNeeds.append(line)
            } else if let rank = line.status.serviceRank, let targetRank, rank > targetRank {
                ahead += 1
            } else {
                elsewhere += 1
            }
        }

        let kind: Kind = (stillNeeds.isEmpty && elsewhere == 0) ? .confirmed : .partial
        return StatusChangeOutcome(
            kind: kind, from: from, to: to, tables: sortedTables, requested: lineIds.count,
            saved: saved, ahead: ahead,
            stillNeeds: stillNeeds.sorted(by: QueueLineOrder.byTableThenId),
            changedElsewhere: elsewhere, accepted: acceptedIds.count
        )
    }
}

/// B6: commit-to-display time, kept apart from staff acknowledgement.
/// Times are the device clock minus the database commit time, so a real
/// device needs its clock offset checked before reading small values.
struct DeliverySample: Equatable {
    let milliseconds: Int
    let path: QueueReadReason
}

struct DeliveryTimingLog {
    private(set) var seenLineIds: Set<String> = []
    private(set) var deliveries: [DeliverySample] = []
    private(set) var acknowledgements: [Int] = []
    private(set) var hasBaseline = false

    mutating func reset() {
        self = DeliveryTimingLog()
    }

    /// Records each line seen for the first time after the first read of
    /// this branch. Lines already waiting at launch are backlog, not delivery.
    mutating func observe(_ snapshot: QueueSnapshot, reason: QueueReadReason) -> [DeliverySample] {
        let fresh = snapshot.lines.values.filter { !seenLineIds.contains($0.id) }
        seenLineIds.formUnion(fresh.map(\.id))
        guard hasBaseline else {
            hasBaseline = true
            return []
        }
        let samples = fresh
            .filter { $0.status != .canceled }
            .compactMap { line -> DeliverySample? in
                guard let created = line.createdAt else { return nil }
                return DeliverySample(milliseconds: Int((snapshot.readAt.timeIntervalSince(created) * 1000).rounded()), path: reason)
            }
        deliveries.append(contentsOf: samples)
        return samples
    }

    mutating func recordAcknowledgement(createdAt: Date, at: Date) -> Int {
        let ms = Int((at.timeIntervalSince(createdAt) * 1000).rounded())
        acknowledgements.append(ms)
        return ms
    }

    static func percentile(_ values: [Int], _ p: Double) -> Int? {
        guard !values.isEmpty else { return nil }
        let sorted = values.sorted()
        let rank = Int((p * Double(sorted.count - 1)).rounded())
        return sorted[min(max(rank, 0), sorted.count - 1)]
    }
}

enum QueueTables {
    static func sorted(_ tables: [String]) -> [String] {
        Array(Set(tables)).sorted { $0.localizedStandardCompare($1) == .orderedAscending }
    }
}

enum QueueLineOrder {
    static func byTableThenId(_ lhs: QueueLineState, _ rhs: QueueLineState) -> Bool {
        let order = lhs.table.localizedStandardCompare(rhs.table)
        return order == .orderedSame ? lhs.id < rhs.id : order == .orderedAscending
    }
}

enum QueueTime {
    private static let fractional: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }()

    private static let whole: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime]
        return formatter
    }()

    /// Postgres sends microseconds; trim to milliseconds before parsing.
    static func parse(_ value: String) -> Date? {
        if let date = fractional.date(from: value) ?? whole.date(from: value) {
            return date
        }
        let trimmed = value.replacingOccurrences(
            of: #"(\.\d{3})\d+"#, with: "$1", options: .regularExpression
        )
        return fractional.date(from: trimmed) ?? whole.date(from: trimmed)
    }
}
