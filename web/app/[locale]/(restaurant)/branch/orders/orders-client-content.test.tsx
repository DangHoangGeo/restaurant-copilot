import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { BranchOrderQueue, QueueLineStatus } from "@/shared/types/order-queue";
import { line, order, queue } from "@/lib/utils/__fixtures__/order-queue";
import { OrdersClientContent } from "./orders-client-content";

jest.mock("next-intl", () => ({
  useTranslations:
    (namespace: string) => (key: string, values?: Record<string, unknown>) =>
      values ? `${namespace}.${key} ${JSON.stringify(values)}` : `${namespace}.${key}`,
}));
jest.mock("next/navigation", () => ({ useParams: () => ({ locale: "vi", branchId: "ueno" }) }));
jest.mock("@/hooks/useSupabaseRealtime", () => ({ useSupabaseRealtime: jest.fn() }));
jest.mock("@/hooks", () => ({ useMutation: () => ({ mutate: jest.fn(), isLoading: false }) }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("./components/NewOrderModal", () => ({ NewOrderModal: () => null }));

const Q = "owner.orders.queue";
let server: BranchOrderQueue;
let readFails = false;
let failingLines = new Set<string>();
const writes: Array<{ id: string; status: QueueLineStatus }> = [];
let writeRequests = 0;
let writeReply = 200;
let releaseRead: (() => void) | null = null;
let holdNextRead = false;
let failReadsAfterWrite = false;

function json(status: number, body: unknown) {
  return Promise.resolve({ ok: status < 300, status, json: async () => body } as Response);
}

beforeEach(() => {
  readFails = false;
  holdNextRead = false;
  failReadsAfterWrite = false;
  failingLines = new Set();
  writes.length = 0;
  writeRequests = 0;
  writeReply = 200;
  server = queue([
    order("o3", [
      line("a", { menu_item: { ...line("a").menu_item!, name_vi: "Phở bò" } }),
      line("b", { menu_item: { ...line("b").menu_item!, name_vi: "Gỏi cuốn" }, notes: "Không hành, ít bánh phở, rau thơm để riêng" }),
      line("c", { menu_item: { ...line("c").menu_item!, name_vi: "Cà phê" } }),
    ]),
  ]);
  global.fetch = jest.fn((url: RequestInfo | URL, init?: RequestInit) => {
    const path = String(url);
    if (init?.method === "PATCH") {
      expect(path).toBe("/api/v1/owner/orders/queue/lines");
      writeRequests += 1;
      if (failReadsAfterWrite) readFails = true;
      if (writeReply !== 200) return json(writeReply, { success: false });
      const body = JSON.parse(String(init.body)) as {
        branch_id: string;
        to: QueueLineStatus;
        lines: Array<{ id: string; from: QueueLineStatus }>;
      };
      expect(body.branch_id).toBe(server.branch.id);
      // Like the server: a line that left the stated step is skipped.
      const moving = new Set(
        body.lines
          .filter(({ id, from }) => !failingLines.has(id) && server.open.some((t) => t.lines.some((l) => l.id === id && l.status === from)))
          .map(({ id }) => id),
      );
      moving.forEach((id) => writes.push({ id, status: body.to }));
      server = {
        ...server,
        open: server.open.map((ticket) => ({
          ...ticket,
          lines: ticket.lines.map((value) => (moving.has(value.id) ? { ...value, status: body.to } : value)),
        })),
      };
      return json(200, { success: true, data: { moved: [...moving] } });
    }
    const respond = () => (readFails ? json(503, { success: false, error: "unavailable" }) : json(200, { success: true, data: server }));
    if (holdNextRead && writes.length > 0) {
      holdNextRead = false;
      return new Promise<Response>((resolve) => {
        releaseRead = () => void respond().then(resolve);
      });
    }
    return respond();
  }) as unknown as typeof fetch;
});

async function renderQueue() {
  render(<OrdersClientContent />);
  return screen.findByRole("listitem", { name: "T-o3" });
}

describe("branch order queue page", () => {
  it("shows the guest note and the table on a group action", async () => {
    const ticket = await renderQueue();
    expect(within(ticket).getByText(/Không hành, ít bánh phở/)).toBeInTheDocument();
    expect(within(ticket).getByRole("button", { name: `${Q}.group.new {"count":3,"table":"T-o3"}` })).toBeInTheDocument();
  });

  it("confirms nothing until the reconciled read, then lists what still needs work", async () => {
    failingLines = new Set(["b"]);
    const ticket = await renderQueue();
    holdNextRead = true;
    fireEvent.click(within(ticket).getByRole("button", { name: `${Q}.group.new {"count":3,"table":"T-o3"}` }));
    await waitFor(() => expect(writes).toHaveLength(2));
    expect(writeRequests).toBe(1);
    await waitFor(() => expect(releaseRead).not.toBeNull());
    expect(screen.queryByText(new RegExp(`${Q}.outcome_saved`))).not.toBeInTheDocument();
    expect(within(ticket).getAllByRole("button", { name: `${Q}.saving` }).length).toBeGreaterThan(0);
    await act(async () => releaseRead?.());
    const alert = await within(screen.getByRole("listitem", { name: "T-o3" })).findByRole("alert");
    expect(alert).toHaveTextContent(`${Q}.outcome_partial {"done":2,"total":3}`);
    expect(alert).toHaveTextContent(/Gỏi cuốn/);
    expect(alert).not.toHaveTextContent(/Phở bò/);
  });

  it("reports a confirmed single-line step only from the read", async () => {
    const ticket = await renderQueue();
    fireEvent.click(within(ticket).getAllByRole("button", { name: `${Q}.action.new` })[0]);
    expect(await within(ticket).findByRole("status")).toHaveTextContent(`${Q}.outcome_saved`);
    expect(writes).toEqual([{ id: "a", status: "preparing" }]);
  });

  it("says nothing was sent when the server refuses and the queue cannot be read", async () => {
    const ticket = await renderQueue();
    writeReply = 403;
    failReadsAfterWrite = true;
    fireEvent.click(within(ticket).getAllByRole("button", { name: `${Q}.action.new` })[0]);
    expect(await within(ticket).findByText(`${Q}.outcome_not_sent`)).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it("never moves back a line another screen already moved", async () => {
    const ticket = await renderQueue();
    server = {
      ...server,
      open: server.open.map((value) => ({
        ...value,
        lines: value.lines.map((item) => (item.id === "a" ? { ...item, status: "ready" as const } : item)),
      })),
    };
    fireEvent.click(within(ticket).getByRole("button", { name: `${Q}.group.new {"count":3,"table":"T-o3"}` }));
    await waitFor(() => expect(writes).toHaveLength(2));
    expect(writes.map((write) => write.id).sort()).toEqual(["b", "c"]);
    expect(server.open[0].lines.find((item) => item.id === "a")?.status).toBe("ready");
    const note = await within(screen.getByRole("listitem", { name: "T-o3" })).findByRole("status");
    expect(note).toHaveTextContent(`${Q}.outcome_saved {"count":2,"state":"${Q}.stage.preparing"}`);
    expect(note).toHaveTextContent(`${Q}.outcome_ahead {"count":1}`);
  });

  it("never claims success when the confirming read fails and pauses further actions", async () => {
    const ticket = await renderQueue();
    failReadsAfterWrite = true;
    fireEvent.click(within(ticket).getAllByRole("button", { name: `${Q}.action.new` })[0]);
    await waitFor(() => expect(screen.getAllByText(`${Q}.outcome_unconfirmed`).length).toBe(1));
    expect(screen.queryByText(new RegExp(`${Q}.outcome_saved`))).not.toBeInTheDocument();
    expect(screen.getByText(new RegExp(`${Q}.stale_title`))).toBeInTheDocument();
    for (const button of within(ticket).getAllByRole("button", { name: new RegExp(`${Q}.action`) })) {
      expect(button).toBeDisabled();
    }
  });

  it("distinguishes no tickets, no matches and unavailable data", async () => {
    server = queue([]);
    const { unmount } = render(<OrdersClientContent />);
    expect(await screen.findByText(`${Q}.empty_open_title`)).toBeInTheDocument();
    unmount();

    server = queue([order("o3", [line("a")])]);
    const second = render(<OrdersClientContent />);
    await screen.findByRole("listitem", { name: "T-o3" });
    fireEvent.change(screen.getByPlaceholderText(`${Q}.search_placeholder`), { target: { value: "nothing" } });
    expect(screen.getByText(`${Q}.no_match_title`)).toBeInTheDocument();
    expect(screen.getByText(`${Q}.no_match_body {"count":1}`)).toBeInTheDocument();
    second.unmount();

    readFails = true;
    render(<OrdersClientContent />);
    expect(await screen.findByText(`${Q}.unavailable_title`)).toBeInTheDocument();
    expect(screen.queryByText(`${Q}.empty_open_title`)).not.toBeInTheDocument();
  });
});
