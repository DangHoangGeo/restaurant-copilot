/** @jest-environment node */
import {
  approveOrganizationLifecycle,
  rejectOrganizationLifecycle,
} from "@/lib/server/platform/organization-approvals";

type Row = Record<string, unknown>;
type Result = { data: unknown; error: { message: string } | null };

const db: Record<string, Row[]> = {};
// Keys such as "owner_organizations.update" fail the next matching call once.
const failNext = new Set<string>();

class FakeQuery implements PromiseLike<Result> {
  private filters: Array<(row: Row) => boolean> = [];
  private op: "select" | "update" | "insert" = "select";
  private payload: Row | Row[] = {};
  private returning = false;

  constructor(private readonly table: string) {}

  select(): this {
    if (this.op !== "select") this.returning = true;
    return this;
  }
  update(payload: Row): this {
    this.op = "update";
    this.payload = payload;
    return this;
  }
  insert(payload: Row | Row[]): this {
    this.op = "insert";
    this.payload = payload;
    return this;
  }
  eq(column: string, value: unknown): this {
    this.filters.push((row) => row[column] === value);
    return this;
  }
  neq(column: string, value: unknown): this {
    this.filters.push((row) => row[column] !== value);
    return this;
  }
  in(column: string, values: unknown[]): this {
    this.filters.push((row) => values.includes(row[column]));
    return this;
  }
  order(): this {
    return this;
  }

  private run(): Result {
    const key = `${this.table}.${this.op}`;
    if (failNext.delete(key)) return { data: null, error: { message: "injected" } };
    const rows = (db[this.table] ??= []);
    if (this.op === "insert") {
      const inserted = ([] as Row[]).concat(this.payload).map((row) => ({ ...row }));
      rows.push(...inserted);
      return { data: inserted, error: null };
    }
    const matched = rows.filter((row) => this.filters.every((filter) => filter(row)));
    if (this.op === "update") {
      matched.forEach((row) => Object.assign(row, this.payload));
      return { data: this.returning ? matched.map((row) => ({ ...row })) : null, error: null };
    }
    return { data: matched.map((row) => ({ ...row })), error: null };
  }

  async maybeSingle(): Promise<Result> {
    const result = this.run();
    return { ...result, data: (result.data as Row[] | null)?.[0] ?? null };
  }

  then<T1 = Result, T2 = never>(
    onFulfilled?: ((value: Result) => T1 | PromiseLike<T1>) | null,
    onRejected?: ((reason: unknown) => T2 | PromiseLike<T2>) | null,
  ): PromiseLike<T1 | T2> {
    return Promise.resolve(this.run()).then(onFulfilled, onRejected);
  }
}

jest.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: { from: (table: string) => new FakeQuery(table) },
}));

const mockUpsert = jest.fn(
  async (params: { restaurantId: string; status: string }): Promise<Row | null> => {
    const subscriptions = (db.tenant_subscriptions ??= []);
    // Mirrors the unique restaurant_id constraint.
    if (subscriptions.some((row) => row.restaurant_id === params.restaurantId)) return null;
    const row = { id: `sub-${params.restaurantId}`, restaurant_id: params.restaurantId, status: params.status };
    subscriptions.push(row);
    if (params.status === "active") {
      (db.subscription_receipts ??= []).push({ subscription_id: row.id, status: "paid" });
    }
    return row;
  },
);

jest.mock("@/lib/server/billing/subscriptions", () => ({
  loadBillingPlan: async (id: string) => ({ id, max_staff_seats: 5 }),
  upsertTenantSubscription: (params: { restaurantId: string; status: string }) => mockUpsert(params),
}));

const ORG = "org-1";

function seed(options: { status?: string; restaurants?: Row[]; subscriptions?: Row[] } = {}): void {
  for (const key of Object.keys(db)) delete db[key];
  failNext.clear();
  mockUpsert.mockClear();
  const restaurants = options.restaurants ?? [{ id: "r-a", is_verified: false }];
  db.owner_organizations = [
    {
      id: ORG,
      approval_status: options.status ?? "pending",
      requested_plan: "starter",
      requested_billing_cycle: "monthly",
      created_by: "founder",
    },
  ];
  db.organization_restaurants = restaurants.map((row) => ({
    organization_id: ORG,
    restaurant_id: row.id,
  }));
  db.restaurants = restaurants.map((row) => ({ name: "Pilot", subdomain: String(row.id), ...row }));
  db.tenant_subscriptions = options.subscriptions ?? [];
  db.subscription_receipts = [];
}

const approve = (trialDays = 14) =>
  approveOrganizationLifecycle(ORG, "admin-1", { notes: null, trialDays });
const org = (): Row => db.owner_organizations[0];

describe("approveOrganizationLifecycle", () => {
  it("approves a pending organization once with one trial", async () => {
    seed();
    const result = await approve();
    expect(result).toMatchObject({
      success: true,
      organizationApproved: true,
      verifiedRestaurantIds: ["r-a"],
      createdSubscriptionRestaurantIds: ["r-a"],
    });
    expect(org().approval_status).toBe("approved");
    expect(db.tenant_subscriptions).toHaveLength(1);
  });

  it("changes nothing when repeated", async () => {
    seed();
    await approve(0);
    const approvedAt = org().approved_at;
    const result = await approve(0);
    expect(result).toMatchObject({
      success: true,
      organizationApproved: false,
      verifiedRestaurantIds: [],
      createdSubscriptionRestaurantIds: [],
    });
    expect(mockUpsert).toHaveBeenCalledTimes(1);
    expect(db.tenant_subscriptions).toHaveLength(1);
    expect(db.subscription_receipts).toHaveLength(1);
    expect(org().approved_at).toBe(approvedAt);
  });

  it("leaves the organization pending after a late failure and completes on retry", async () => {
    seed();
    failNext.add("owner_organizations.update");
    const failed = await approve();
    expect(failed.success).toBe(false);
    expect(org().approval_status).toBe("pending");

    const retried = await approve();
    expect(retried).toMatchObject({
      success: true,
      organizationApproved: true,
      createdSubscriptionRestaurantIds: [],
    });
    expect(mockUpsert).toHaveBeenCalledTimes(1);
    expect(db.tenant_subscriptions).toHaveLength(1);
  });

  it("finishes branch verification on retry after it fails", async () => {
    seed();
    failNext.add("restaurants.update");
    expect((await approve()).success).toBe(false);
    expect(db.restaurants[0].is_verified).toBe(false);

    const retried = await approve();
    expect(retried).toMatchObject({
      success: true,
      organizationApproved: false,
      verifiedRestaurantIds: ["r-a"],
      createdSubscriptionRestaurantIds: [],
    });
    expect(db.restaurants[0].is_verified).toBe(true);
    expect(db.tenant_subscriptions).toHaveLength(1);
  });

  it("writes nothing when the subscription check fails", async () => {
    seed();
    failNext.add("tenant_subscriptions.select");
    expect((await approve()).success).toBe(false);
    expect(org().approval_status).toBe("pending");
    expect(db.restaurants[0].is_verified).toBe(false);
  });

  it("completes a new branch without touching existing branches or billing", async () => {
    const suspended = {
      id: "r-a",
      is_verified: true,
      suspended_at: "2026-12-01T00:00:00Z",
      verified_at: "2026-11-01T00:00:00Z",
    };
    const paid = { id: "sub-r-a", restaurant_id: "r-a", status: "active", current_period_start: "2026-12-01" };
    seed({
      status: "approved",
      restaurants: [suspended, { id: "r-b", is_verified: false }],
      subscriptions: [paid],
    });
    const result = await approve(0);
    expect(result).toMatchObject({
      success: true,
      organizationApproved: false,
      verifiedRestaurantIds: ["r-b"],
      createdSubscriptionRestaurantIds: ["r-b"],
    });
    const branchA = db.restaurants.find((row) => row.id === "r-a");
    expect(branchA).toMatchObject({ suspended_at: "2026-12-01T00:00:00Z", verified_at: "2026-11-01T00:00:00Z" });
    expect(db.tenant_subscriptions.find((row) => row.restaurant_id === "r-a")).toEqual(paid);
    expect(db.subscription_receipts).toHaveLength(1);
  });

  it("creates one subscription and one approval under concurrent calls", async () => {
    seed();
    const results = await Promise.all([approve(), approve()]);
    expect(db.tenant_subscriptions).toHaveLength(1);
    expect(results.filter((result) => result.organizationApproved)).toHaveLength(1);
    expect(org().approval_status).toBe("approved");
  });
});

describe("rejectOrganizationLifecycle", () => {
  it("rejects a pending organization and unverifies its branches", async () => {
    seed();
    expect((await rejectOrganizationLifecycle(ORG, "incomplete")).success).toBe(true);
    expect(org().approval_status).toBe("rejected");
  });

  it("refuses to reject an approved organization", async () => {
    seed({ status: "approved", restaurants: [{ id: "r-a", is_verified: true }] });
    const result = await rejectOrganizationLifecycle(ORG, "late");
    expect(result).toMatchObject({ success: false, conflict: true });
    expect(org().approval_status).toBe("approved");
    expect(db.restaurants[0].is_verified).toBe(true);
  });

  it("changes nothing when repeated", async () => {
    seed({ status: "rejected", restaurants: [{ id: "r-a", is_verified: false, verification_notes: "first" }] });
    expect((await rejectOrganizationLifecycle(ORG, "second")).success).toBe(true);
    expect(db.restaurants[0].verification_notes).toBe("first");
  });
});
