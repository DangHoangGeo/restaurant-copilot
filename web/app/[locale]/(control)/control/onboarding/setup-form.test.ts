/** @jest-environment node */
import { organizationOnboardingSchema } from "@/lib/server/organizations/schemas";
import { createDefaultOpeningHours } from "@/lib/utils/opening-hours";
import { readSuggestion } from "./ai-suggestion";
import {
  buildSetupPayload,
  cleanBranchCode,
  resolveForm,
  sameCategory,
  setupProblems,
  STARTER_CATEGORIES,
  typedCategory,
  type SetupCompany,
  type StarterBranch,
} from "./setup-form";

const BRANCH_ID = "11111111-1111-4111-8111-111111111111";
const company: SetupCompany = {
  name: "Phở Hà Nội",
  country: "JP",
  timezone: "Asia/Tokyo",
  currency: "JPY",
  logo_url: null,
  brand_color: "#b65a2e",
  address: "",
  phone: "",
  email: "owner@example.test",
  description_en: "",
  description_ja: "",
  description_vi: "",
};
const branch: StarterBranch = {
  id: BRANCH_ID,
  name: "Phở Hà Nội",
  subdomain: "pho-ha-noi",
  tax: 0.1,
};

describe("setup form", () => {
  it("needs only a branch address beyond what signup recorded", () => {
    expect(setupProblems(resolveForm(company, branch, {}))).toEqual([
      { field: "branch_address", step: "branch", key: "branchAddress" },
    ]);
    const form = resolveForm(company, branch, {
      branch_address: "Shibuya 1-1",
    });
    expect(setupProblems(form)).toEqual([]);
    const payload = organizationOnboardingSchema.parse(
      buildSetupPayload(form, BRANCH_ID),
    );
    expect(payload.primary_branch).toMatchObject({
      hero_title_en: "Phở Hà Nội",
      hero_title_ja: null,
      tax: 0.1,
    });
  });

  it("keeps the owner's words when the server's values arrive later", () => {
    const edits = {
      branch_name: "Shibuya",
      branch_address: "Shibuya 1-1",
      hero_title_vi: "Nồi nước dùng 18 giờ",
    };
    expect(resolveForm(company, null, edits)).toMatchObject(edits);
    expect(
      resolveForm(
        company,
        { ...branch, address: "Old", hero_title_vi: "Cũ" },
        edits,
      ),
    ).toMatchObject(edits);
  });

  it("keeps saved values nobody changed, including tax and hours", () => {
    const hours = createDefaultOpeningHours();
    hours.monday = {
      isOpen: false,
      openTime: "09:00",
      closeTime: "17:00",
      isClosed: true,
    };
    const saved = {
      ...branch,
      tax: 0.08,
      opening_hours: JSON.stringify(hours),
      hero_title_en: "Slow broth",
      owner_story_ja: "物語",
    };
    const payload = buildSetupPayload(
      resolveForm(company, saved, { branch_address: "Shibuya" }),
      BRANCH_ID,
    );
    expect(payload.primary_branch).toMatchObject({
      tax: 0.08,
      hero_title_en: "Slow broth",
      owner_story_ja: "物語",
    });
    expect(payload.primary_branch.opening_hours.monday.isOpen).toBe(false);
  });

  it("fills an empty branch contact from the company until the owner changes it", () => {
    expect(
      resolveForm(company, branch, { phone: "03-1234-5678" }).branch_phone,
    ).toBe("03-1234-5678");
    expect(
      resolveForm(company, branch, { phone: "03-1234-5678", branch_phone: "" })
        .branch_phone,
    ).toBe("");
    expect(
      resolveForm(
        company,
        { ...branch, phone: "090-0000-0000" },
        { phone: "03-1234-5678" },
      ).branch_phone,
    ).toBe("090-0000-0000");
  });

  it.each([
    ["", true],
    ["abc", true],
    ["101", true],
    ["0", false],
    ["8", false],
    ["10", false],
  ])("tax %p is a problem: %p", (tax, wrong) => {
    const fields = setupProblems(
      resolveForm(company, branch, { branch_address: "x", tax }),
    ).map(({ field }) => field);
    expect(fields.includes("tax")).toBe(wrong);
  });

  it("points each problem at the step that fixes it", () => {
    const form = resolveForm(company, branch, {
      name: "",
      phone: "12",
      branch_name: " ",
      branch_code: "",
      branch_address: "",
      branch_email: "x",
    });
    const found = Object.fromEntries(
      setupProblems(form).map(({ field, step }) => [field, step]),
    );
    // An empty branch phone is not asked for; this one copies the company's.
    expect(found).toEqual({
      name: "company",
      phone: "company",
      branch_name: "branch",
      branch_code: "branch",
      branch_address: "branch",
      branch_phone: "branch",
      branch_email: "branch",
    });
  });

  it("keeps typed categories in any script and never sends an empty name", () => {
    const typed = [
      typedCategory("鍋もの", "ja"),
      typedCategory("Món chay", "vi"),
    ];
    const payload = buildSetupPayload(
      resolveForm(company, branch, { branch_address: "x", categories: typed }),
      BRANCH_ID,
    );
    expect(payload.shared_menu_categories).toEqual([
      { name_en: "鍋もの", name_ja: "鍋もの", name_vi: null },
      { name_en: "Món chay", name_ja: null, name_vi: "Món chay" },
    ]);
    expect(sameCategory(typed[0], typed[1])).toBe(false);
    expect(
      STARTER_CATEGORIES.some((item) =>
        sameCategory(item, typedCategory(" đồ uống ", "vi")),
      ),
    ).toBe(true);
  });

  it("makes a branch code from Vietnamese text", () => {
    expect(cleanBranchCode(" Đà Nẵng 2 ")).toBe("da-nang-2");
    expect(cleanBranchCode("渋谷")).toBe("");
  });
});

describe("AI suggestion", () => {
  it("treats the service's stock answer as a failure", () => {
    expect(
      readSuggestion({
        generated: false,
        hero_title_en: "Warm meals, every day",
      }),
    ).toBeNull();
    expect(readSuggestion({})).toBeNull();
    expect(readSuggestion("<html>")).toBeNull();
  });

  it("keeps only usable drafts", () => {
    const suggestion = readSuggestion({
      generated: true,
      hero_title_vi: " Phở nấu chậm ",
      brand_options: [
        { id: "a", brand_color: "#b65a2e" },
        { id: "b", brand_color: "red" },
      ],
      food_category_suggestions: [{ name_vi: "Lẩu" }, {}, null],
    });
    expect(suggestion?.text).toEqual({ hero_title_vi: "Phở nấu chậm" });
    expect(suggestion?.looks).toHaveLength(1);
    expect(suggestion?.categories).toEqual([
      { name_en: "", name_ja: "", name_vi: "Lẩu" },
    ]);
  });
});
