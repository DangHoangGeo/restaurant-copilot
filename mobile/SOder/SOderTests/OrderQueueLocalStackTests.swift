import XCTest
import Supabase
@testable import SOder

/// Runs only against the disposable local pilot stack (synthetic A/B in one
/// company, C in another). Every value comes from TEST_RUNNER_ variables;
/// nothing here is logged except allowlisted timings and counts.
final class OrderQueueLocalStackTests: XCTestCase {

    private struct Env {
        let api: URL
        let anonKey: String
        let staffEmail: String
        let staffPassword: String
        let outsiderEmail: String
        let outsiderPassword: String
        let branchA: String
        let branchB: String
        let branchC: String
        let guestServer: URL
        let deliveryTables: [String]
        let deliveryDish: String
    }

    private func env() throws -> Env {
        let e = ProcessInfo.processInfo.environment
        guard let key = e["UX3_ANON_KEY"] else { throw XCTSkip("Requires the disposable local UX3 stack") }
        let staff = try XCTUnwrap(e["UX3_STAFF_EMAIL"])
        let outsider = try XCTUnwrap(e["UX3_OUTSIDER_EMAIL"])
        guard staff.hasSuffix("@example.invalid"), outsider.hasSuffix("@example.invalid") else {
            throw XCTSkip("Synthetic accounts only")
        }
        let api = try XCTUnwrap(URL(string: try XCTUnwrap(e["UX3_API_URL"])))
        guard api.host == "127.0.0.1" || api.host == "localhost" else { throw XCTSkip("Local stack only") }
        return Env(
            api: api, anonKey: key,
            staffEmail: staff, staffPassword: try XCTUnwrap(e["UX3_STAFF_PASSWORD"]),
            outsiderEmail: outsider, outsiderPassword: try XCTUnwrap(e["UX3_OUTSIDER_PASSWORD"]),
            branchA: try XCTUnwrap(e["UX3_BRANCH_A"]), branchB: try XCTUnwrap(e["UX3_BRANCH_B"]),
            branchC: try XCTUnwrap(e["UX3_BRANCH_C"]),
            guestServer: try XCTUnwrap(URL(string: try XCTUnwrap(e["UX3_GUEST_SERVER"]))),
            deliveryTables: (e["UX3_DELIVERY_TABLES"] ?? "").split(separator: ",").map(String.init),
            deliveryDish: e["UX3_DELIVERY_DISH"] ?? ""
        )
    }

    private func client(_ env: Env, branch: String, email: String, password: String) async throws -> SupabaseClient {
        let client = SupabaseClient(
            supabaseURL: env.api,
            supabaseKey: env.anonKey,
            options: SupabaseClientOptions(
                auth: .init(storageKey: "ux3-" + UUID().uuidString),
                global: .init(headers: SupabaseManager.activeRestaurantHeaders(activeRestaurantId: branch))
            )
        )
        try await client.auth.signIn(email: email, password: password)
        return client
    }

    private struct ItemStatusRow: Decodable { let id: String; let status: String }

    /// Allowlisted counts and timings only, appended to a local report file.
    private func report(_ line: String) {
        print(line)
        guard let path = ProcessInfo.processInfo.environment["UX3_REPORT"],
              path.hasPrefix("/private/tmp/") || path.hasPrefix("/tmp/") else { return }
        let data = Data((line + "\n").utf8)
        if let handle = FileHandle(forWritingAtPath: path) {
            handle.seekToEndOfFile()
            handle.write(data)
            try? handle.close()
        } else {
            FileManager.default.createFile(atPath: path, contents: data)
        }
    }

    // MARK: - Rush read

    /// Every open ticket arrives, whatever its date, with the long modifier,
    /// size and toppings exactly as the guest sent them.
    func testRushQueueKeepsEveryTicketAndModifier() async throws {
        let env = try env()
        let staff = try await client(env, branch: env.branchA, email: env.staffEmail, password: env.staffPassword)
        let orders = try await OrderManager.readOpenQueue(client: staff, restaurantId: env.branchA)
        // The rush script names its tables with one letter; R unless the run says otherwise.
        let prefix = ProcessInfo.processInfo.environment["UX3_RUSH_PREFIX"] ?? "R"
        let rush = orders.filter { ($0.table?.name ?? "").hasPrefix(prefix) }
        XCTAssertGreaterThanOrEqual(rush.count, 12)
        XCTAssertTrue(orders.allSatisfy { $0.restaurant_id == env.branchA })

        let lines = rush.flatMap { $0.order_items ?? [] }
        let long = lines.first { ($0.notes ?? "").contains("ネギ抜き・スープ別添え") }
        XCTAssertEqual(long?.notes, "Không hành, ít bánh phở, rau thơm để riêng, nước dùng để riêng cho bé 3 tuổi — ネギ抜き・スープ別添え")
        XCTAssertNotNil(long?.menu_item_size, "size arrives with the line")
        XCTAssertFalse(long?.toppings?.isEmpty ?? true, "toppings are hydrated")
        XCTAssertTrue(lines.contains { $0.toppings?.contains { $0.name_en == "Egg" } == true })

        let groups = KitchenGroupingEngine.buildCategoryGroups(from: orders).flatMap(\.items)
        let tablesOnCards = Set(groups.flatMap(\.tableNames))
        XCTAssertTrue(Set(rush.compactMap { $0.table?.name }).isSubset(of: tablesOnCards), "every rush table appears on a card")
        report("UX3 rush tickets=\(rush.count) lines=\(lines.count) cards=\(groups.count)")
    }

    // MARK: - Two observers

    /// Branch web moves a dish to served while the iPad still shows it new.
    /// The iPad's group tap must not drag it back, and its outcome says so.
    func testStaleScreenCannotMoveADishBackwards() async throws {
        let env = try env()
        let ipad = try await client(env, branch: env.branchA, email: env.staffEmail, password: env.staffPassword)
        let web = try await client(env, branch: env.branchA, email: env.staffEmail, password: env.staffPassword)

        let shown = try await OrderManager.readOpenQueue(client: ipad, restaurantId: env.branchA)
        let ticket = try XCTUnwrap(shown.first { order in
            (order.order_items ?? []).filter { $0.status == .new }.count >= 2
        }, "needs a ticket with two new lines")
        let lines = Array((ticket.order_items ?? []).filter { $0.status == .new }.prefix(2))

        // The other screen serves the first line.
        let served: [ItemStatusRow] = try await web.from("order_items")
            .update(["status": "served"]).eq("id", value: lines[0].id)
            .select("id,status").execute().value
        XCTAssertEqual(served.first?.status, "served")

        // The iPad, still showing both as new, starts preparing the group.
        let accepted = await OrderManager.writeStatusIfUnchanged(
            client: ipad, lineIds: lines.map(\.id), branchId: env.branchA, from: .new, to: .preparing
        )
        XCTAssertEqual(accepted, [lines[1].id])

        let confirmed = try await OrderManager.readOpenQueue(client: ipad, restaurantId: env.branchA)
        let snapshot = QueueSnapshot(orders: confirmed, readAt: Date())
        XCTAssertEqual(snapshot.lines[lines[0].id]?.status, .served, "never moved backwards")
        XCTAssertEqual(snapshot.lines[lines[1].id]?.status, .preparing)

        let outcome = StatusChangeOutcome.resolve(
            lineIds: lines.map(\.id), from: .new, to: .preparing, tables: [ticket.table?.name ?? ""],
            acceptedIds: accepted, snapshot: snapshot
        )
        XCTAssertEqual(outcome.kind, .confirmed)
        XCTAssertEqual(outcome.saved, 1)
        XCTAssertEqual(outcome.ahead, 1)

        // A second press from the same stale view changes nothing.
        let replay = await OrderManager.writeStatusIfUnchanged(
            client: ipad, lineIds: lines.map(\.id), branchId: env.branchA, from: .new, to: .preparing
        )
        XCTAssertTrue(replay.isEmpty)
    }

    // MARK: - Isolation

    func testWritesStayInsideTheAuthorizedBranch() async throws {
        let env = try env()
        let staff = try await client(env, branch: env.branchA, email: env.staffEmail, password: env.staffPassword)
        let open = try await OrderManager.readOpenQueue(client: staff, restaurantId: env.branchA)
        let line = try XCTUnwrap(open.flatMap { $0.order_items ?? [] }.first { $0.status == .new })

        // A submitted branch that does not own the line matches nothing.
        let wrongBranch = await OrderManager.writeStatusIfUnchanged(
            client: staff, lineIds: [line.id], branchId: env.branchB, from: .new, to: .preparing
        )
        XCTAssertTrue(wrongBranch.isEmpty)

        // Another company's owner cannot read or move branch A's lines.
        let outsider = try await client(env, branch: env.branchC, email: env.outsiderEmail, password: env.outsiderPassword)
        let foreign = try await OrderManager.readOpenQueue(client: outsider, restaurantId: env.branchA)
        XCTAssertTrue(foreign.isEmpty)
        let denied = await OrderManager.writeStatusIfUnchanged(
            client: outsider, lineIds: [line.id], branchId: env.branchA, from: .new, to: .preparing
        )
        XCTAssertTrue(denied.isEmpty)
        let own = try await OrderManager.readOpenQueue(client: outsider, restaurantId: env.branchC)
        XCTAssertTrue(own.allSatisfy { $0.restaurant_id == env.branchC })

        let after = try await OrderManager.readOpenQueue(client: staff, restaurantId: env.branchA)
        XCTAssertEqual(QueueSnapshot(orders: after, readAt: Date()).lines[line.id]?.status, .new)
    }

    // MARK: - Missed add and cancellation, then B6 delivery timing

    /// While "away" (no subscription), a guest adds a round and staff cancel a
    /// line elsewhere. The next confirmed read reports both.
    func testMissedAddAndCancellationAreReportedByTheNextRead() async throws {
        let env = try env()
        guard let table = env.deliveryTables.first, !env.deliveryDish.isEmpty else {
            throw XCTSkip("Needs a delivery table")
        }
        let staff = try await client(env, branch: env.branchA, email: env.staffEmail, password: env.staffPassword)
        let before = QueueSnapshot(orders: try await OrderManager.readOpenQueue(client: staff, restaurantId: env.branchA), readAt: Date())

        // A line on a ticket that keeps other lines, so the ticket stays open.
        let victim = try XCTUnwrap(before.lines.values.filter { line in
            line.status == .new && !line.table.hasPrefix("D")
                && before.lines.values.filter { $0.orderId == line.orderId && $0.status != .canceled }.count >= 2
        }.sorted { $0.id < $1.id }.first)
        let _: [ItemStatusRow] = try await staff.from("order_items").update(["status": "canceled"])
            .eq("id", value: victim.id).select("id,status").execute().value
        try await sendGuestRound(env, tableId: table)

        let after = QueueSnapshot(orders: try await OrderManager.readOpenQueue(client: staff, restaurantId: env.branchA), readAt: Date())
        let changes = QueueChanges.between(before, after)
        XCTAssertEqual(changes.canceledLines.map(\.id), [victim.id])
        XCTAssertFalse(changes.addedLines.isEmpty)
        XCTAssertTrue(changes.addedTables.allSatisfy { $0.hasPrefix("D") })
        report("UX3 missed added=\(changes.addedLines.count) canceled=\(changes.canceledLines.count) closed=\(changes.closedTables.count)")
    }

    private actor SignalCounter {
        private(set) var count = 0
        func bump() { count += 1 }
    }

    /// B6: commit-to-display through the same path the iPad uses (Realtime
    /// signal, then a branch read), measured apart from acknowledgement.
    /// The signal wait polls every 5 ms, so samples carry up to 5 ms of slack.
    func testDeliveryTimingThroughRealtimeSignal() async throws {
        let env = try env()
        let tables = Array(env.deliveryTables.dropFirst())
        guard tables.count >= 5, !env.deliveryDish.isEmpty else { throw XCTSkip("Needs delivery tables") }
        let staff = try await client(env, branch: env.branchA, email: env.staffEmail, password: env.staffPassword)

        let channel = staff.realtimeV2.channel("ux3-b6-\(UUID().uuidString)")
        let signals = channel.postgresChange(AnyAction.self, schema: "public", table: "order_refresh_signals",
                                             filter: .eq("restaurant_id", value: env.branchA))
        let statuses = channel.statusChange
        let counter = SignalCounter()
        let consumer = Task { for await _ in signals { await counter.bump() } }
        let join = Task { await channel.subscribe() }
        defer { consumer.cancel(); join.cancel() }
        let subscribed = expectation(description: "subscribed")
        let statusWatch = Task {
            for await status in statuses where status == .subscribed {
                subscribed.fulfill()
                return
            }
        }
        await fulfillment(of: [subscribed], timeout: 20)
        statusWatch.cancel()

        func waitForSignal(after seen: Int, timeout: TimeInterval) async -> Bool {
            let deadline = Date().addingTimeInterval(timeout)
            while Date() < deadline {
                if await counter.count > seen { return true }
                try? await Task.sleep(nanoseconds: 5_000_000)
            }
            return false
        }

        var log = DeliveryTimingLog()
        _ = log.observe(QueueSnapshot(orders: try await OrderManager.readOpenQueue(client: staff, restaurantId: env.branchA), readAt: Date()), reason: .launch)

        var deliveries: [Int] = []
        var acknowledgements: [Int] = []
        for (round, table) in tables.enumerated() {
            var seen = await counter.count
            let sentAt = Date()
            try await sendGuestRound(env, tableId: table)
            let acceptedAt = Date()
            var reads = 0
            var firstSignalMs = -1

            // Each signal prompts one branch read, as on the iPad, until the
            // new lines are on screen.
            var samples: [DeliverySample] = []
            var newIds: [String] = []
            let deadline = Date().addingTimeInterval(10)
            while samples.isEmpty, Date() < deadline {
                guard await waitForSignal(after: seen, timeout: deadline.timeIntervalSinceNow) else { break }
                if firstSignalMs < 0 { firstSignalMs = Int(Date().timeIntervalSince(acceptedAt) * 1000) }
                seen = await counter.count
                reads += 1
                let read = QueueSnapshot(orders: try await OrderManager.readOpenQueue(client: staff, restaurantId: env.branchA), readAt: Date())
                newIds = read.lines.keys.filter { !log.seenLineIds.contains($0) }
                samples = log.observe(read, reason: .realtime)
            }
            XCTAssertFalse(samples.isEmpty, "new lines displayed after a Realtime signal")
            report("B6 round=\(round + 1) send_ms=\(Int(acceptedAt.timeIntervalSince(sentAt) * 1000)) signal_after_reply_ms=\(firstSignalMs) reads=\(reads) delivery_ms=\(samples.map(\.milliseconds))")
            deliveries.append(contentsOf: samples.map(\.milliseconds))

            // Acknowledgement is a separate, later step: staff start preparing.
            let accepted = await OrderManager.writeStatusIfUnchanged(
                client: staff, lineIds: newIds, branchId: env.branchA, from: .new, to: .preparing
            )
            XCTAssertEqual(accepted, Set(newIds))
            let confirmed = QueueSnapshot(orders: try await OrderManager.readOpenQueue(client: staff, restaurantId: env.branchA), readAt: Date())
            for id in accepted {
                if let line = confirmed.lines[id], line.status == .preparing, let created = line.createdAt {
                    acknowledgements.append(log.recordAcknowledgement(createdAt: created, at: confirmed.readAt))
                }
            }
            // Let the acknowledgement's own signal settle before the next round.
            try await Task.sleep(nanoseconds: 1_000_000_000)
        }
        await channel.unsubscribe()

        let p50 = DeliveryTimingLog.percentile(deliveries, 0.5) ?? -1
        let p95 = DeliveryTimingLog.percentile(deliveries, 0.95) ?? -1
        report("B6 delivery_ms rounds=\(tables.count) samples=\(deliveries.count) p50=\(p50) p95=\(p95) max=\(deliveries.max() ?? -1) all=\(deliveries.sorted())")
        report("B6 ack_ms samples=\(acknowledgements.count) min=\(acknowledgements.min() ?? -1) max=\(acknowledgements.max() ?? -1)")
        XCTAssertEqual(deliveries.count, tables.count)
        XCTAssertLessThan(p95, 5_000, "commit-to-display p95 under 5 s locally")
    }

    // MARK: - Guest round through the public API

    private func sendGuestRound(_ env: Env, tableId: String) async throws {
        var cookie: String?
        func post(_ path: String, _ body: [String: Any]) async throws -> [String: Any] {
            var request = URLRequest(url: env.guestServer.appendingPathComponent("api/v1/" + path))
            request.httpMethod = "POST"
            request.httpShouldHandleCookies = false
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.setValue(env.guestServer.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/")), forHTTPHeaderField: "Origin")
            if let cookie { request.setValue(cookie, forHTTPHeaderField: "Cookie") }
            request.httpBody = try JSONSerialization.data(withJSONObject: body)
            let (data, response) = try await URLSession.shared.data(for: request)
            let http = try XCTUnwrap(response as? HTTPURLResponse)
            if let setCookie = http.value(forHTTPHeaderField: "Set-Cookie"),
               let proof = setCookie.components(separatedBy: ",").map({ $0.trimmingCharacters(in: .whitespaces) })
                .first(where: { $0.hasPrefix("coorder_guest=") }) {
                cookie = proof.components(separatedBy: ";").first
            }
            XCTAssertLessThan(http.statusCode, 300, "\(path) returned \(http.statusCode)")
            return (try JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
        }
        let seat = try await post("customer/session/create", ["restaurantId": env.branchA, "tableId": tableId, "guests": 2])
        let session = try XCTUnwrap(seat["sessionId"] as? String)
        _ = try await post("customer/orders/create", [
            "restaurantId": env.branchA, "sessionId": session, "submissionId": UUID().uuidString.lowercased(),
            "items": [["menuItemId": env.deliveryDish, "quantity": 1, "notes": "B6"]]
        ])
    }
}
