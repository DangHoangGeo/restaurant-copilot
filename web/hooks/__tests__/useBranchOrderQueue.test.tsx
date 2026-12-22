import { act, renderHook, waitFor } from "@testing-library/react";
import type { BranchOrderQueue } from "@/shared/types/order-queue";
import { useSupabaseRealtime } from "@/hooks/useSupabaseRealtime";
import { isStale, QUEUE_NUDGE_MS, queueEndpoint, useBranchOrderQueue } from "../useBranchOrderQueue";
import { line, order, queue } from "@/lib/utils/__fixtures__/order-queue";

jest.mock("@/hooks/useSupabaseRealtime", () => ({ useSupabaseRealtime: jest.fn() }));

type Reply = { status: number; body: unknown };
const pendingReplies: Array<(reply: Reply) => void> = [];
const fetchMock = jest.fn();

function respond(reply: Reply) {
  const next = pendingReplies.shift();
  if (!next) throw new Error("no request waiting");
  next(reply);
}
const ok = (data: BranchOrderQueue): Reply => ({ status: 200, body: { success: true, data } });

beforeEach(() => {
  pendingReplies.length = 0;
  fetchMock.mockReset().mockImplementation(
    () =>
      new Promise((resolve) => {
        pendingReplies.push((reply) =>
          resolve({ ok: reply.status < 300, status: reply.status, json: async () => reply.body } as Response),
        );
      }),
  );
  global.fetch = fetchMock as unknown as typeof fetch;
});

const ueno = (open = [order("o1", [line("a")])]) => queue(open);
const kanda = () => queue([order("k1", [line("k")])], [], { branch: { id: "kanda", name: "Kanda", timezone: "Asia/Tokyo", currency: "JPY" } });

describe("useBranchOrderQueue", () => {
  it("builds a branch-scoped endpoint", () => {
    expect(queueEndpoint("ueno", null)).toBe("/api/v1/owner/orders/queue?branchId=ueno");
    expect(queueEndpoint(null, "2026-12-20")).toBe("/api/v1/owner/orders/queue?date=2026-12-20");
  });

  it("ignores a late reply that arrives after a newer read", async () => {
    const { result } = renderHook(() => useBranchOrderQueue({ branchId: "ueno", serviceDate: null, locale: "vi" }));
    await waitFor(() => expect(pendingReplies).toHaveLength(1));
    let newer: Promise<BranchOrderQueue | null> = Promise.resolve(null);
    act(() => {
      newer = result.current.reconcile();
    });
    const fresh = ueno([order("o1", [line("a"), line("b")])]);
    await act(async () => {
      pendingReplies[1]({ status: 200, body: { success: true, data: fresh } });
      await newer;
    });
    await act(async () => {
      respond(ok(ueno([])));
    });
    expect(result.current.queue?.open[0].lines).toHaveLength(2);
    expect(result.current.state).toBe("ready");
  });

  it("keeps the last confirmed queue on a failed refresh and marks it stale", async () => {
    const { result } = renderHook(() => useBranchOrderQueue({ branchId: "ueno", serviceDate: null, locale: "vi" }));
    await waitFor(() => expect(pendingReplies).toHaveLength(1));
    await act(async () => respond(ok(ueno())));
    const receivedAt = result.current.receivedAt;
    let read: Promise<BranchOrderQueue | null> = Promise.resolve(null);
    act(() => {
      read = result.current.reconcile();
    });
    await act(async () => {
      respond({ status: 503, body: { success: false, error: "unavailable" } });
      expect(await read).toBeNull();
    });
    expect(result.current.queue?.open).toHaveLength(1);
    expect(result.current.receivedAt).toBe(receivedAt);
    expect(isStale(result.current, Date.now())).toBe(true);
  });

  it("marks lines that arrived and lists a missed cancellation", async () => {
    const { result } = renderHook(() => useBranchOrderQueue({ branchId: "ueno", serviceDate: null, locale: "vi" }));
    await waitFor(() => expect(pendingReplies).toHaveLength(1));
    await act(async () => respond(ok(ueno())));
    act(() => void result.current.reconcile());
    await act(async () => respond(ok(ueno([order("o1", [line("a", { status: "canceled" }), line("c")])]))));
    expect([...result.current.unseen]).toEqual(["c"]);
    expect(result.current.events).toEqual([expect.objectContaining({ kind: "line_canceled" })]);
    act(() => result.current.clearMarks());
    expect(result.current.unseen.size).toBe(0);
    expect(result.current.events).toHaveLength(0);
  });

  it("clears the previous branch at once on a switch and ignores its late reply", async () => {
    const { result, rerender } = renderHook(({ branchId }) => useBranchOrderQueue({ branchId, serviceDate: null, locale: "vi" }), {
      initialProps: { branchId: "ueno" },
    });
    await waitFor(() => expect(pendingReplies).toHaveLength(1));
    await act(async () => respond(ok(ueno())));
    act(() => void result.current.reconcile());
    rerender({ branchId: "kanda" });
    expect(result.current.queue).toBeNull();
    expect(result.current.state).toBe("loading");
    await act(async () => respond(ok(ueno())));
    expect(result.current.queue).toBeNull();
    await act(async () => respond(ok(kanda())));
    expect(result.current.queue?.branch.name).toBe("Kanda");
    expect(fetchMock.mock.calls.at(-1)?.[0]).toContain("branchId=kanda");
  });

  it("drops the queue when the server reports another active branch", async () => {
    const { result } = renderHook(() => useBranchOrderQueue({ branchId: "ueno", serviceDate: null, locale: "vi" }));
    await waitFor(() => expect(pendingReplies).toHaveLength(1));
    await act(async () => respond(ok(ueno())));
    act(() => void result.current.reconcile());
    await act(async () => respond({ status: 409, body: { success: false, error: "scope_changed" } }));
    expect(result.current.state).toBe("scope_changed");
    expect(result.current.queue).toBeNull();
  });

  it("names the previous branch when a legacy route resolves to a new active branch", async () => {
    const { result } = renderHook(() => useBranchOrderQueue({ branchId: null, serviceDate: null, locale: "vi" }));
    await waitFor(() => expect(pendingReplies).toHaveLength(1));
    await act(async () => respond(ok(ueno())));
    act(() => void result.current.reconcile());
    await act(async () => respond(ok(kanda())));
    expect(result.current.switchedFrom).toBe("Ueno");
    expect(result.current.unseen.size).toBe(0);
    expect(result.current.queue?.open[0].id).toBe("k1");
  });

  it("reads once per burst of changes and never lets a steady rush postpone it", async () => {
    const { result } = renderHook(() => useBranchOrderQueue({ branchId: "ueno", serviceDate: null, locale: "vi" }));
    await waitFor(() => expect(pendingReplies).toHaveLength(1));
    await act(async () => respond(ok(ueno())));
    expect(result.current.state).toBe("ready");
    const nudge = () => jest.mocked(useSupabaseRealtime).mock.calls.at(-1)![0].onInsert!({});

    jest.useFakeTimers();
    try {
      for (let step = 0; step < 5; step += 1) {
        await act(async () => {
          nudge();
          await jest.advanceTimersByTimeAsync(QUEUE_NUDGE_MS / 4);
        });
      }
      // The first change is read although later ones kept arriving.
      expect(fetchMock).toHaveBeenCalledTimes(2);
      // Changes during that read wait for it instead of aborting it.
      await act(async () => {
        nudge();
        await jest.advanceTimersByTimeAsync(QUEUE_NUDGE_MS * 3);
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      await act(async () => {
        respond(ok(ueno()));
        await jest.advanceTimersByTimeAsync(0);
      });
      expect(fetchMock).toHaveBeenCalledTimes(3);
    } finally {
      jest.useRealTimers();
    }
  });
});
