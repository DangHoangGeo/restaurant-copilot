import XCTest
import Supabase
@testable import SOder

final class SupabaseBranchContextTests: XCTestCase {

    func testResolveBranchSelectionPrefersRequestedBranchCode() throws {
        let branches = try [
            makeRestaurant(id: "11111111-1111-1111-1111-111111111111", name: "Tokyo", subdomain: "tokyo", branchCode: "TKY"),
            makeRestaurant(id: "22222222-2222-2222-2222-222222222222", name: "Osaka", subdomain: "osaka", branchCode: "OSA")
        ]

        let selection = SupabaseManager.resolveBranchSelection(
            branches: branches,
            requestedBranchCode: "OSA",
            savedBranchId: nil
        )

        XCTAssertEqual(selection.selectedBranch?.id, "22222222-2222-2222-2222-222222222222")
        XCTAssertFalse(selection.needsBranchSelection)
    }

    func testResolveBranchSelectionPromptsWhenRequestedCodeDoesNotMatchMultipleBranches() throws {
        let branches = try [
            makeRestaurant(id: "11111111-1111-1111-1111-111111111111", name: "Tokyo", subdomain: "tokyo", branchCode: "TKY"),
            makeRestaurant(id: "22222222-2222-2222-2222-222222222222", name: "Osaka", subdomain: "osaka", branchCode: "OSA")
        ]

        let selection = SupabaseManager.resolveBranchSelection(
            branches: branches,
            requestedBranchCode: "FUK",
            savedBranchId: nil
        )

        XCTAssertNil(selection.selectedBranch)
        XCTAssertTrue(selection.needsBranchSelection)
    }

    func testResolveBranchSelectionRestoresSavedBranchWhenAvailable() throws {
        let branches = try [
            makeRestaurant(id: "11111111-1111-1111-1111-111111111111", name: "Tokyo", subdomain: "tokyo", branchCode: "TKY"),
            makeRestaurant(id: "22222222-2222-2222-2222-222222222222", name: "Osaka", subdomain: "osaka", branchCode: "OSA")
        ]

        let selection = SupabaseManager.resolveBranchSelection(
            branches: branches,
            requestedBranchCode: nil,
            savedBranchId: "11111111-1111-1111-1111-111111111111"
        )

        XCTAssertEqual(selection.selectedBranch?.subdomain, "tokyo")
        XCTAssertFalse(selection.needsBranchSelection)
    }

    func testRevokedSavedBranchCannotRestoreContext() {
        let selection = SupabaseManager.resolveBranchSelection(
            branches: [], requestedBranchCode: nil, savedBranchId: "revoked"
        )
        XCTAssertNil(selection.selectedBranch)
        XCTAssertTrue(SupabaseManager.activeRestaurantHeaders(activeRestaurantId: nil).isEmpty)
    }

    func testActiveRestaurantHeadersIncludeSelectedBranchContext() {
        let headers = SupabaseManager.activeRestaurantHeaders(
            activeRestaurantId: "11111111-1111-1111-1111-111111111111"
        )

        XCTAssertEqual(
            headers[SupabaseManager.activeRestaurantHeaderName],
            "11111111-1111-1111-1111-111111111111"
        )
    }

    func testRestaurantDecodesCompanyPublicSubdomainFromTopLevelField() throws {
        let restaurant = try makeRestaurant(
            id: "11111111-1111-1111-1111-111111111111",
            name: "Tokyo",
            subdomain: "tokyo",
            branchCode: "TKY",
            companyPublicSubdomain: "pho-group"
        )

        XCTAssertEqual(restaurant.companyPublicSubdomain, "pho-group")
    }

    #if targetEnvironment(simulator)
    // Opt in only on the isolated B2 fixture. Never use the app's configured host.
    func testLocalPilotStaffOrderIsolation() async throws {
        let env = ProcessInfo.processInfo.environment
        guard let key = env["B2_ANON_KEY"] else {
            throw XCTSkip("Requires the disposable local B2 stack")
        }
        let email = try XCTUnwrap(env["B2_STAFF_EMAIL"])
        guard email.hasSuffix("@example.invalid") else {
            XCTFail("Synthetic accounts only")
            return
        }
        let password = try XCTUnwrap(env["B2_STAFF_PASSWORD"])
        let a = try XCTUnwrap(env["B2_BRANCH_A"])
        let b = try XCTUnwrap(env["B2_BRANCH_B"])
        let ticket = try XCTUnwrap(env["B2_TICKET_A"])
        let sibling = try XCTUnwrap(env["B2_TICKET_B"])
        struct Row: Decodable {
            let id: String
            let restaurant_id: String
            let guest_count: Int
        }
        for branch in [a, b] {
            let client = SupabaseClient(
                supabaseURL: URL(string: "http://127.0.0.1:55431")!,
                supabaseKey: key,
                options: SupabaseClientOptions(
                    auth: .init(storageKey: "pilot-" + UUID().uuidString),
                    global: .init(headers: SupabaseManager.activeRestaurantHeaders(activeRestaurantId: branch))
                )
            )
            try await client.auth.signIn(email: email, password: password)
            let rows: [Row] = try await client.from("orders")
                .select("id,restaurant_id,guest_count").execute().value
            if branch == a {
                let original = try XCTUnwrap(rows.first { $0.id == ticket })
                XCTAssertTrue(rows.allSatisfy { $0.restaurant_id == a })
                let updated: [Row] = try await client.from("orders")
                    .update(["guest_count": 6]).eq("id", value: ticket)
                    .select("id,restaurant_id,guest_count").execute().value
                XCTAssertEqual(updated.first?.guest_count, 6)
                try await client.from("orders").update(["guest_count": original.guest_count])
                    .eq("id", value: ticket).execute()
            } else {
                XCTAssertTrue(rows.isEmpty)
            }
            let denied: [Row] = try await client.from("orders")
                .update(["guest_count": 7]).eq("id", value: sibling)
                .select("id,restaurant_id,guest_count").execute().value
            XCTAssertTrue(denied.isEmpty)
            try await client.auth.signOut(scope: .local)
        }
    }
    #endif

    private func makeRestaurant(
        id: String,
        name: String,
        subdomain: String,
        branchCode: String,
        companyPublicSubdomain: String? = nil
    ) throws -> Restaurant {
        var payload: [String: Any] = [
            "id": id,
            "name": name,
            "subdomain": subdomain,
            "branch_code": branchCode,
            "timezone": "Asia/Tokyo",
            "currency": "JPY",
            "address": "1-2-3 Tokyo",
            "phone": "090-0000-0000",
            "email": "branch@example.com",
            "website": "https://example.com",
            "payment_methods": ["cash", "card"],
            "tax_rate": 0.1,
            "created_at": "2026-04-22T00:00:00Z",
            "updated_at": "2026-04-22T00:00:00Z"
        ]

        if let companyPublicSubdomain {
            payload["company_public_subdomain"] = companyPublicSubdomain
        }

        let data = try JSONSerialization.data(withJSONObject: payload)
        return try JSONDecoder().decode(Restaurant.self, from: data)
    }
}
