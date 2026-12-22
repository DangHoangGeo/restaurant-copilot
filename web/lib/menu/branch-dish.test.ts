import {
  guestPrice,
  guestText,
  matchesName,
  priceOrigin,
  saveBranchDish,
  type BranchDish,
} from "./branch-dish";

const dish = (over: Partial<BranchDish> = {}): BranchDish => ({
  id: "d1",
  name_en: "Beef pho",
  name_ja: "牛肉のフォー",
  name_vi: "Phở bò Đà Lạt",
  available: true,
  price: 900,
  sizes: [],
  company_price: { price: 900, sizes: {} },
  ...over,
});
const size = (size_key: string, price: number) => ({
  size_key,
  name_en: size_key,
  price,
  position: 0,
});
const reply = (status: number, body: unknown = {}): Response =>
  ({ ok: status < 400, status, json: async () => body }) as Response;
const menu = (...dishes: BranchDish[]) => ({
  categories: [{ menu_items: dishes }],
});

beforeAll(() => {
  AbortSignal.timeout ??= () => new AbortController().signal;
});

describe("finding and describing a dish", () => {
  it("finds a dish without Vietnamese marks, and in Japanese", () => {
    expect(matchesName(dish(), "pho bo da lat")).toBe(true);
    expect(matchesName(dish(), "フォー")).toBe(true);
    expect(matchesName(dish(), "ﾌｫｰ")).toBe(true);
    expect(matchesName(dish(), "cơm")).toBe(false);
    expect(matchesName(dish(), "  ")).toBe(true);
  });

  it("treats an English name copied into Japanese as missing", () => {
    expect(guestText(dish(), "name", "ja")).toEqual({
      text: "牛肉のフォー",
      missing: false,
    });
    expect(guestText(dish({ name_ja: "Beef pho" }), "name", "ja")).toEqual({
      text: "Beef pho",
      missing: true,
    });
    expect(guestText(dish({ name_ja: null }), "name", "ja").text).toBe(
      "Beef pho",
    );
  });

  it("starts from the cheapest size", () => {
    expect(guestPrice(dish())).toEqual({ price: 900, from: false });
    expect(
      guestPrice(dish({ sizes: [size("L", 1200), size("S", 800)] })),
    ).toEqual({
      price: 800,
      from: true,
    });
  });

  it("says whether the price is the company's, the branch's or local", () => {
    expect(priceOrigin(dish())).toEqual({ kind: "company" });
    expect(priceOrigin(dish({ company_price: null }))).toEqual({
      kind: "local",
    });
    expect(priceOrigin(dish({ price: 1300 }))).toEqual({
      kind: "own",
      company: { price: 900, from: false },
    });
    // The base price is never charged when the dish has sizes.
    expect(
      priceOrigin(
        dish({
          price: 1,
          sizes: [size("S", 800)],
          company_price: { price: 900, sizes: { S: 800 } },
        }),
      ),
    ).toEqual({ kind: "company" });
  });
});

describe("saveBranchDish", () => {
  const hide = (request: jest.Mock) =>
    saveBranchDish<BranchDish>({
      branchId: "branch-b",
      itemId: "d1",
      change: { available: false },
      isSaved: (saved) => !saved.available,
      request: request as unknown as typeof fetch,
    });

  it("confirms only from a fresh read of the same branch", async () => {
    const request = jest
      .fn()
      .mockResolvedValueOnce(reply(200))
      .mockResolvedValueOnce(reply(200, menu(dish({ available: false }))));
    expect((await hide(request)).outcome).toBe("confirmed");
    expect(request.mock.calls.map(([url]) => url)).toEqual([
      "/api/v1/owner/menu/menu-items/d1?branchId=branch-b",
      "/api/v1/owner/branch-menu/workspace?branchId=branch-b",
    ]);
  });

  it("does not report success when the reply says so but the branch does not", async () => {
    const request = jest
      .fn()
      .mockResolvedValueOnce(reply(200))
      .mockResolvedValueOnce(reply(200, menu(dish())));
    expect((await hide(request)).outcome).toBe("not_saved");
  });

  it("recognises a change that was stored although its reply was lost", async () => {
    const request = jest
      .fn()
      .mockRejectedValueOnce(new TypeError("network"))
      .mockResolvedValueOnce(reply(200, menu(dish({ available: false }))));
    expect((await hide(request)).outcome).toBe("confirmed");
  });

  it("reports a refusal without reading or claiming anything", async () => {
    const request = jest.fn().mockResolvedValueOnce(reply(403));
    expect(await hide(request)).toEqual({ outcome: "denied", workspace: null });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("stays unconfirmed when the branch cannot be read", async () => {
    const lost = jest.fn().mockRejectedValue(new TypeError("network"));
    expect((await hide(lost)).outcome).toBe("unconfirmed");
    const failed = jest
      .fn()
      .mockResolvedValueOnce(reply(200))
      .mockResolvedValueOnce(reply(500));
    expect((await hide(failed)).outcome).toBe("unconfirmed");
  });
});
