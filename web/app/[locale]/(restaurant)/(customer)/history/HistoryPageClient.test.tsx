import React from "react";
import { act, render, screen } from "@testing-library/react";
import { HistoryPageClient } from "./HistoryPageClient";

jest.mock("next-intl", () => ({
  useLocale: () => "ja",
  useTranslations:
    (namespace: string) => (key: string, values?: Record<string, unknown>) =>
      values ? `${namespace}.${key} ${JSON.stringify(values)}` : `${namespace}.${key}`,
}));
jest.mock("next/image", () => ({ __esModule: true, default: () => <span /> }));
jest.mock("react-qr-code", () => ({ __esModule: true, default: () => <svg /> }));
const push = jest.fn();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams("sessionId=seat-1"),
}));
jest.mock("@/components/features/customer/layout/CustomerDataContext", () => ({
  useCustomerData: () => ({
    restaurantSettings: {
      id: "branch-ueno",
      name: "Ueno",
      companyName: "Bếp Nhà",
      currency: "JPY",
      primaryColor: "#99391F",
    },
    sessionData: { sessionId: "seat-1", sessionStatus: "active" },
    activeBranchCode: null,
    isLoading: false,
  }),
}));

function reply(status: string, itemStatus: string) {
  return {
    ok: true,
    json: async () => ({
      success: true,
      order: {
        id: "order-1",
        session_id: "seat-1",
        guest_count: 2,
        status,
        table_id: "t3",
        table_name: "T3",
        total_amount: 1000,
        tax_amount: 0,
        created_at: "2026-12-21T03:00:00Z",
        items: [
          {
            id: "line-1",
            quantity: 1,
            status: itemStatus,
            created_at: "2026-12-21T03:01:00Z",
            name_en: "Beef pho",
            name_ja: "牛肉のフォー",
            name_vi: "Phở bò",
            unit_price: 1000,
            total: 1000,
            menu_item_id: "pho",
          },
        ],
      },
    }),
  };
}

const fetchMock = jest.fn();
beforeEach(() => {
  jest.useFakeTimers();
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});
afterEach(() => jest.useRealTimers());

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe("guest check", () => {
  it("refreshes kitchen status while the table is open", async () => {
    fetchMock
      .mockResolvedValueOnce(reply("new", "ordered"))
      .mockResolvedValueOnce(reply("new", "preparing"));
    render(<HistoryPageClient locale="ja" />);
    await flush();
    expect(screen.getByText("customer.orderHistory.kitchen.ordered")).toBeInTheDocument();

    await act(async () => {
      jest.advanceTimersByTime(30_000);
    });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText("customer.orderHistory.kitchen.preparing")).toBeInTheDocument();
  });

  it("keeps the confirmed view and says so when a refresh fails", async () => {
    fetchMock
      .mockResolvedValueOnce(reply("new", "ready"))
      .mockRejectedValueOnce(new Error("offline"));
    render(<HistoryPageClient locale="ja" />);
    await flush();
    await act(async () => {
      jest.advanceTimersByTime(30_000);
    });
    await flush();
    expect(screen.getByText("customer.orderHistory.kitchen.ready")).toBeInTheDocument();
    expect(screen.getByText("customer.orderHistory.refresh_failed")).toBeInTheDocument();
  });

  it("stops asking once the table is closed", async () => {
    fetchMock.mockResolvedValue(reply("completed", "served"));
    render(<HistoryPageClient locale="ja" />);
    await flush();
    await act(async () => {
      jest.advanceTimersByTime(90_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText("customer.orderHistory.status.completed")).toBeInTheDocument();
  });
});
