/**
 * Rules shared by the company menu and the branch menu: finding a dish,
 * describing its price and guest text, and saving a change to one branch.
 */
export type MenuLanguage = "en" | "ja" | "vi";

export interface LocalizedNames {
  name_en: string;
  name_ja?: string | null;
  name_vi?: string | null;
}

export interface BranchDishSize extends LocalizedNames {
  size_key: string;
  price: number;
  position: number;
}

export interface CompanyPrice {
  price: number;
  sizes: Record<string, number>;
}

export interface BranchDish extends LocalizedNames {
  id: string;
  available: boolean;
  price: number;
  sizes: BranchDishSize[];
  /** The shared dish's prices, or null for a dish the branch made itself. */
  company_price?: CompanyPrice | null;
}

export interface BranchDishWorkspace<Dish extends { id: string } = BranchDish> {
  categories: Array<{ menu_items: Dish[] }>;
}

export function searchKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFKC")
    .trim()
    .toLowerCase();
}

/** Matches any of the three names, so "pho" finds "Phở bò" and "フォー" does too. */
export function matchesName(names: LocalizedNames, term: string): boolean {
  const key = searchKey(term);
  if (!key) return true;
  return [names.name_vi, names.name_ja, names.name_en].some(
    (name) => typeof name === "string" && searchKey(name).includes(key),
  );
}

/** What a guest reads: their language, or English when it is missing. */
export function guestText(
  entry: object,
  field: "name" | "description",
  language: MenuLanguage,
): { text: string; missing: boolean } {
  const read = (code: MenuLanguage): string => {
    const value = (entry as Record<string, unknown>)[`${field}_${code}`];
    return typeof value === "string" ? value.trim() : "";
  };
  const english = read("en");
  const own = read(language);
  if (language === "en") return { text: english, missing: english === "" };
  // Sync fills an empty branch name with the English one, so an identical
  // name means nobody has translated it.
  return { text: own || english, missing: own === "" || own === english };
}

/** The price a guest sees first: the cheapest size, or the dish itself. */
export function guestPrice(dish: Pick<BranchDish, "price" | "sizes">): {
  price: number;
  from: boolean;
} {
  if (dish.sizes.length === 0) return { price: dish.price, from: false };
  const prices = dish.sizes.map((size) => size.price);
  const lowest = Math.min(...prices);
  return { price: lowest, from: prices.some((price) => price !== lowest) };
}

export type PriceOrigin =
  | { kind: "local" }
  | { kind: "company" }
  | { kind: "own"; company: { price: number; from: boolean } };

export function priceOrigin(
  dish: Pick<BranchDish, "price" | "sizes" | "company_price">,
): PriceOrigin {
  const company = dish.company_price;
  if (!company) return { kind: "local" };
  // With sizes the guest never pays the base price, so only sizes count.
  const differs =
    dish.sizes.length > 0
      ? dish.sizes.some((size) => {
          const shared = company.sizes[size.size_key];
          return shared !== undefined && shared !== size.price;
        })
      : company.price !== dish.price;
  if (!differs) return { kind: "company" };
  const sharedSizes = dish.sizes.map((size) => ({
    ...size,
    price: company.sizes[size.size_key] ?? size.price,
  }));
  return {
    kind: "own",
    company: guestPrice({ price: company.price, sizes: sharedSizes }),
  };
}

export type DishSaveOutcome =
  /** A fresh read shows the branch has the change. */
  | "confirmed"
  /** The server refused this person. */
  | "denied"
  /** A fresh read shows the branch does not have it. */
  | "not_saved"
  /** No fresh read arrived, so nobody can say. */
  | "unconfirmed";

export interface DishSaveResult<Dish extends { id: string }> {
  outcome: DishSaveOutcome;
  /** The latest menu, when it could be read. */
  workspace: BranchDishWorkspace<Dish> | null;
}

const REQUEST_LIMIT_MS = 10_000;

export function branchWorkspaceUrl(branchId: string): string {
  return `/api/v1/owner/branch-menu/workspace?branchId=${encodeURIComponent(branchId)}`;
}

/**
 * Sends one change to one branch, then reads that branch again and reports what
 * is really there. A reply can be lost after the change was stored, so neither a
 * failed nor a successful request is taken as the answer on its own.
 */
export async function saveBranchDish<Dish extends { id: string }>(params: {
  branchId: string;
  itemId: string;
  change: Record<string, unknown>;
  isSaved: (dish: Dish) => boolean;
  request?: typeof fetch;
}): Promise<DishSaveResult<Dish>> {
  const { branchId, itemId, change, isSaved } = params;
  const request = params.request ?? fetch;

  try {
    const response = await request(
      `/api/v1/owner/menu/menu-items/${itemId}?branchId=${encodeURIComponent(branchId)}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(change),
        signal: AbortSignal.timeout(REQUEST_LIMIT_MS),
      },
    );
    if (response.status === 401 || response.status === 403) {
      return { outcome: "denied", workspace: null };
    }
  } catch {
    // Lost or late reply: the read below decides.
  }

  try {
    const response = await request(branchWorkspaceUrl(branchId), {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_LIMIT_MS),
    });
    if (!response.ok) return { outcome: "unconfirmed", workspace: null };
    const workspace = (await response.json()) as BranchDishWorkspace<Dish>;
    const dish = workspace.categories
      .flatMap((category) => category.menu_items)
      .find((item) => item.id === itemId);
    return {
      outcome: dish && isSaved(dish) ? "confirmed" : "not_saved",
      workspace,
    };
  } catch {
    return { outcome: "unconfirmed", workspace: null };
  }
}
