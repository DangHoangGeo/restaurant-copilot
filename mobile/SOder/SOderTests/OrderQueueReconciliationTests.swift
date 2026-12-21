import XCTest
@testable import SOder

final class OrderQueueReconciliationTests: XCTestCase {

    private let base = Date(timeIntervalSince1970: 1_800_000_000)

    // MARK: - Time

    func testParsesPostgresMicrosecondTimestamps() throws {
        let parsed = try XCTUnwrap(QueueTime.parse("2026-12-21T05:12:33.123456+00:00"))
        XCTAssertEqual(parsed.timeIntervalSince1970, 1_797_829_953.123, accuracy: 0.001)
        XCTAssertNotNil(QueueTime.parse("2026-12-21T05:12:33Z"))
        XCTAssertNil(QueueTime.parse("not a date"))
    }

    // MARK: - Changes between confirmed reads

    func testReportsAddedCanceledAndClosedSincePreviousRead() {
        let before = snapshot([
            order("o1", table: "T1", [line("a", .new), line("b", .new)]),
            order("o2", table: "T2", [line("c", .preparing)])
        ], at: base)
        let after = snapshot([
            order("o1", table: "T1", [line("a", .new), line("b", .canceled), line("d", .new)]),
            order("o3", table: "T4", [line("e", .new)])
        ], at: base.addingTimeInterval(120))

        let changes = QueueChanges.between(before, after)

        XCTAssertEqual(changes.since, base)
        XCTAssertEqual(changes.addedLines.map(\.id), ["d", "e"])
        XCTAssertEqual(changes.addedTables, ["T1", "T4"])
        XCTAssertEqual(changes.canceledLines.map(\.id), ["b"])
        XCTAssertEqual(changes.closedTables, ["T2"])
        XCTAssertFalse(changes.isEmpty)
    }

    func testIdenticalReadsReportNothing() {
        let orders = [order("o1", table: "T1", [line("a", .new)])]
        let changes = QueueChanges.between(snapshot(orders, at: base), snapshot(orders, at: base.addingTimeInterval(30)))
        XCTAssertTrue(changes.isEmpty)
    }

    func testLineAddedAndCanceledWhileAwayIsNotReportedAsNew() {
        let before = snapshot([order("o1", table: "T1", [line("a", .new)])], at: base)
        let after = snapshot([order("o1", table: "T1", [line("a", .new), line("x", .canceled)])], at: base)
        let changes = QueueChanges.between(before, after)
        XCTAssertTrue(changes.addedLines.isEmpty)
        XCTAssertTrue(changes.canceledLines.isEmpty)
    }

    // MARK: - Status path

    func testKitchenTapNeverCancelsOrReopens() {
        XCTAssertEqual(OrderItemStatus.new.kitchenNextStatus, .preparing)
        XCTAssertEqual(OrderItemStatus.preparing.kitchenNextStatus, .ready)
        XCTAssertEqual(OrderItemStatus.ready.kitchenNextStatus, .served)
        XCTAssertNil(OrderItemStatus.served.kitchenNextStatus)
        XCTAssertNil(OrderItemStatus.canceled.kitchenNextStatus)
    }

    // MARK: - Outcomes come only from a confirming read

    func testEveryLineConfirmedIsConfirmed() {
        let read = snapshot([
            order("o1", table: "T1", [line("a", .ready)]),
            order("o2", table: "T2", [line("b", .ready)])
        ], at: base)
        let outcome = StatusChangeOutcome.resolve(
            lineIds: ["a", "b"], from: .preparing, to: .ready, tables: ["T2", "T1"],
            acceptedIds: ["a", "b"], snapshot: read
        )
        XCTAssertEqual(outcome.kind, .confirmed)
        XCTAssertEqual(outcome.saved, 2)
        XCTAssertEqual(outcome.tables, ["T1", "T2"])
    }

    func testPartialUpdateListsTablesThatStillNeedWork() {
        let read = snapshot([
            order("o1", table: "T1", [line("a", .ready)]),
            order("o5", table: "T5", [line("b", .preparing)])
        ], at: base)
        let outcome = StatusChangeOutcome.resolve(
            lineIds: ["a", "b"], from: .preparing, to: .ready, tables: ["T1", "T5"],
            acceptedIds: ["a"], snapshot: read
        )
        XCTAssertEqual(outcome.kind, .partial)
        XCTAssertEqual(outcome.saved, 1)
        XCTAssertEqual(outcome.stillNeedsTables, ["T5"])
    }

    func testLineMovedFurtherElsewhereCountsAsAheadNotSaved() {
        // The web marked "b" served while this iPad still showed it new.
        let read = snapshot([order("o1", table: "T1", [line("a", .preparing), line("b", .served)])], at: base)
        let outcome = StatusChangeOutcome.resolve(
            lineIds: ["a", "b"], from: .new, to: .preparing, tables: ["T1", "T1"],
            acceptedIds: ["a"], snapshot: read
        )
        XCTAssertEqual(outcome.kind, .confirmed)
        XCTAssertEqual(outcome.saved, 1)
        XCTAssertEqual(outcome.ahead, 1)
        XCTAssertEqual(outcome.tables, ["T1"])
    }

    func testCanceledElsewhereIsPartial() {
        let read = snapshot([order("o1", table: "T1", [line("a", .canceled)])], at: base)
        let outcome = StatusChangeOutcome.resolve(
            lineIds: ["a"], from: .new, to: .preparing, tables: ["T1"], acceptedIds: [], snapshot: read
        )
        XCTAssertEqual(outcome.kind, .partial)
        XCTAssertEqual(outcome.changedElsewhere, 1)
        XCTAssertEqual(outcome.saved, 0)
    }

    func testFailedConfirmingReadClaimsNothing() {
        let outcome = StatusChangeOutcome.resolve(
            lineIds: ["a", "b"], from: .ready, to: .served, tables: ["T1"], acceptedIds: ["a", "b"], snapshot: nil
        )
        XCTAssertEqual(outcome.kind, .unconfirmed)
        XCTAssertEqual(outcome.saved, 0)
        XCTAssertEqual(outcome.accepted, 2)
    }

    func testTicketThatLeftTheQueueTrustsOnlyTheReturnedRow() {
        let read = snapshot([], at: base)
        let accepted = StatusChangeOutcome.resolve(
            lineIds: ["a"], from: .ready, to: .served, tables: ["T1"], acceptedIds: ["a"], snapshot: read
        )
        XCTAssertEqual(accepted.kind, .confirmed)
        let unknown = StatusChangeOutcome.resolve(
            lineIds: ["a"], from: .ready, to: .served, tables: ["T1"], acceptedIds: [], snapshot: read
        )
        XCTAssertEqual(unknown.kind, .partial)
        XCTAssertEqual(unknown.changedElsewhere, 1)
    }

    // MARK: - B6 delivery timing

    func testDeliveryTimingSkipsBacklogAndMeasuresNewLines() {
        var log = DeliveryTimingLog()
        let first = snapshot([order("o1", table: "T1", [line("a", .new, createdAt: base)])], at: base.addingTimeInterval(600))
        XCTAssertTrue(log.observe(first, reason: .launch).isEmpty, "Lines waiting at launch are backlog")

        let second = snapshot([
            order("o1", table: "T1", [line("a", .new, createdAt: base)]),
            order("o2", table: "T2", [
                line("b", .new, createdAt: base.addingTimeInterval(700)),
                line("c", .canceled, createdAt: base.addingTimeInterval(700))
            ])
        ], at: base.addingTimeInterval(701.25))
        let samples = log.observe(second, reason: .realtime)
        XCTAssertEqual(samples, [DeliverySample(milliseconds: 1250, path: .realtime)])

        XCTAssertTrue(log.observe(second, reason: .poll).isEmpty, "A line is delivered once")

        let ack = log.recordAcknowledgement(createdAt: base.addingTimeInterval(700), at: base.addingTimeInterval(745))
        XCTAssertEqual(ack, 45_000)
        XCTAssertEqual(log.deliveries.count, 1)
        XCTAssertEqual(log.acknowledgements, [45_000])

        log.reset()
        XCTAssertFalse(log.hasBaseline)
        XCTAssertTrue(log.deliveries.isEmpty)
    }

    func testPercentiles() {
        XCTAssertNil(DeliveryTimingLog.percentile([], 0.5))
        XCTAssertEqual(DeliveryTimingLog.percentile([400, 100, 300, 200, 500], 0.5), 300)
        XCTAssertEqual(DeliveryTimingLog.percentile([400, 100, 300, 200, 500], 0.95), 500)
    }

    // MARK: - Fixtures

    private func snapshot(_ orders: [Order], at date: Date) -> QueueSnapshot {
        QueueSnapshot(orders: orders, readAt: date) { $0.table?.name ?? $0.table_id }
    }

    private func order(_ id: String, table: String, _ items: [OrderItem]) -> Order {
        let tableModel = Table(id: "table-\(table)", restaurant_id: "r1", name: table, status: .occupied, capacity: 4,
                               is_outdoor: false, is_accessible: true, notes: nil, qr_code: nil, created_at: "", updated_at: "")
        let lines = items.map { item -> OrderItem in
            OrderItem(id: item.id, restaurant_id: "r1", order_id: id, menu_item_id: item.menu_item_id,
                             quantity: item.quantity, notes: item.notes, menu_item_size_id: nil, topping_ids: [],
                             price_at_order: item.price_at_order, status: item.status, created_at: item.created_at,
                             updated_at: item.updated_at, menu_item: nil)
        }
        return Order(id: id, restaurant_id: "r1", table_id: tableModel.id, session_id: "s-\(id)", guest_count: 2,
                     status: .new, total_amount: 0, order_number: 1, created_at: "", updated_at: "",
                     table: tableModel, order_items: lines, payment_method: nil, discount_amount: nil,
                     tax_amount: nil, tip_amount: nil)
    }

    private func line(_ id: String, _ status: OrderItemStatus, createdAt: Date? = nil) -> OrderItem {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let created = formatter.string(from: createdAt ?? base)
        return OrderItem(id: id, restaurant_id: "r1", order_id: "", menu_item_id: "m1", quantity: 1, notes: nil,
                         menu_item_size_id: nil, topping_ids: [], price_at_order: 500, status: status,
                         created_at: created, updated_at: created, menu_item: nil)
    }
}
