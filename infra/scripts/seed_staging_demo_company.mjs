#!/usr/bin/env node

import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const ROOT_DIR = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const SCRIPT_NAME = "infra/scripts/seed_staging_demo_company.mjs";
const CONFIRMATION_VALUE = "seed-saigon-table-staging";
const DEMO_NAMESPACE = "coorder-staging-saigon-table-v1";
const OWNER_EMAIL = "seed-founder.saigon-table@example.com";
const FINANCE_EMAIL = "seed-finance.saigon-table@example.com";
const OPS_EMAIL = "seed-ops.saigon-table@example.com";
const GM_SHINJUKU_EMAIL = "seed-gm-shinjuku.saigon-table@example.com";
const GM_KICHIJOJI_EMAIL = "seed-gm-kichijoji.saigon-table@example.com";

const IMAGE_URLS = {
  logo:
    "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=960&q=85",
  owner:
    "https://images.unsplash.com/photo-1600565193348-f74bd3c7ccdf?auto=format&fit=crop&w=900&q=85",
  shinjukuHero:
    "https://images.unsplash.com/photo-1559339352-11d035aa65de?auto=format&fit=crop&w=1600&q=85",
  kichijojiHero:
    "https://images.unsplash.com/photo-1514933651103-005eec06c04b?auto=format&fit=crop&w=1600&q=85",
  dining:
    "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1400&q=85",
  kitchen:
    "https://images.unsplash.com/photo-1556910103-1c02745aae4d?auto=format&fit=crop&w=1400&q=85",
  pho:
    "https://images.unsplash.com/photo-1582878826629-29b7ad1cdc43?auto=format&fit=crop&w=1200&q=85",
  rolls:
    "https://images.unsplash.com/photo-1553621042-f6e147245754?auto=format&fit=crop&w=1200&q=85",
  banhmi:
    "https://images.unsplash.com/photo-1509722747041-616f39b57569?auto=format&fit=crop&w=1200&q=85",
  buncha:
    "https://images.unsplash.com/photo-1562967916-eb82221dfb92?auto=format&fit=crop&w=1200&q=85",
  coffee:
    "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1200&q=85",
  dessert:
    "https://images.unsplash.com/photo-1551024506-0bccd828d307?auto=format&fit=crop&w=1200&q=85",
};

const SHARED_CATEGORIES = [
  ["signature-pho", "Signature Pho", "看板フォー", "Phở đặc biệt"],
  ["rice-noodle-bowls", "Rice & Noodle Bowls", "ご飯・麺ボウル", "Cơm & bún"],
  ["small-plates", "Small Plates", "小皿料理", "Món ăn nhẹ"],
  ["drinks-desserts", "Drinks & Desserts", "ドリンク・デザート", "Đồ uống & tráng miệng"],
];

const SHARED_ITEMS = [
  {
    key: "pho-bo-tai",
    category: "signature-pho",
    name_en: "Rare Beef Pho",
    name_ja: "牛肉レアフォー",
    name_vi: "Phở bò tái",
    description_en: "Slow simmered beef broth, rice noodles, herbs, lime, and tender rare beef.",
    description_ja: "じっくり煮込んだ牛骨スープ、米麺、香草、ライム、やわらかなレア牛肉。",
    description_vi: "Nước dùng bò ninh lâu, bánh phở, rau thơm, chanh và bò tái mềm.",
    price: 1280,
    tags: ["lunch", "dinner", "signature", "quick"],
    prep_station: "food",
    image_url: IMAGE_URLS.pho,
  },
  {
    key: "pho-ga",
    category: "signature-pho",
    name_en: "Chicken Pho",
    name_ja: "鶏フォー",
    name_vi: "Phở gà",
    description_en: "Clear chicken broth with rice noodles, ginger, coriander, and scallions.",
    description_ja: "澄んだ鶏スープに米麺、生姜、パクチー、青ねぎを合わせました。",
    description_vi: "Nước dùng gà trong, bánh phở, gừng, ngò rí và hành lá.",
    price: 1180,
    tags: ["lunch", "light", "quick"],
    prep_station: "food",
    image_url: IMAGE_URLS.pho,
  },
  {
    key: "bun-cha-hanoi",
    category: "rice-noodle-bowls",
    name_en: "Hanoi Bun Cha",
    name_ja: "ハノイ風ブンチャー",
    name_vi: "Bún chả Hà Nội",
    description_en: "Grilled pork, rice noodles, herbs, pickles, and warm nuoc cham.",
    description_ja: "炭火焼き豚、米麺、香草、ピクルス、温かいヌクチャム。",
    description_vi: "Thịt heo nướng, bún, rau thơm, đồ chua và nước chấm ấm.",
    price: 1380,
    tags: ["dinner", "sharing", "signature"],
    prep_station: "food",
    image_url: IMAGE_URLS.buncha,
  },
  {
    key: "com-tam-pork",
    category: "rice-noodle-bowls",
    name_en: "Broken Rice Pork Plate",
    name_ja: "コムタム豚焼きプレート",
    name_vi: "Cơm tấm sườn nướng",
    description_en: "Grilled pork chop, broken rice, egg meatloaf, pickles, and fish sauce.",
    description_ja: "豚ロース焼き、砕き米、卵蒸し、ピクルス、魚醤だれ。",
    description_vi: "Sườn nướng, cơm tấm, chả trứng, đồ chua và nước mắm.",
    price: 1450,
    tags: ["lunch", "dinner"],
    prep_station: "food",
    image_url: IMAGE_URLS.buncha,
  },
  {
    key: "goi-cuon-shrimp",
    category: "small-plates",
    name_en: "Shrimp Fresh Rolls",
    name_ja: "海老の生春巻き",
    name_vi: "Gỏi cuốn tôm",
    description_en: "Rice paper rolls with shrimp, herbs, vermicelli, lettuce, and peanut sauce.",
    description_ja: "海老、香草、ビーフン、レタスを包んだ生春巻き。ピーナッツソース付き。",
    description_vi: "Bánh tráng cuốn tôm, rau thơm, bún, xà lách và sốt đậu phộng.",
    price: 780,
    tags: ["healthy", "sharing", "quick"],
    prep_station: "food",
    image_url: IMAGE_URLS.rolls,
  },
  {
    key: "crispy-tofu",
    category: "small-plates",
    name_en: "Crispy Lemongrass Tofu",
    name_ja: "レモングラス揚げ豆腐",
    name_vi: "Đậu hũ sả giòn",
    description_en: "Crispy tofu tossed with lemongrass, chili, scallions, and lime salt.",
    description_ja: "揚げ豆腐をレモングラス、唐辛子、青ねぎ、ライム塩で仕上げました。",
    description_vi: "Đậu hũ giòn trộn sả, ớt, hành lá và muối chanh.",
    price: 720,
    tags: ["vegan", "sharing"],
    prep_station: "food",
    image_url: IMAGE_URLS.rolls,
  },
  {
    key: "banh-mi-pork",
    category: "small-plates",
    name_en: "Grilled Pork Banh Mi",
    name_ja: "豚焼きバインミー",
    name_vi: "Bánh mì heo nướng",
    description_en: "Crisp baguette, grilled pork, pate, pickles, cucumber, herbs, and chili mayo.",
    description_ja: "香ばしいバゲットに焼き豚、パテ、ピクルス、胡瓜、香草、チリマヨ。",
    description_vi: "Bánh mì giòn với heo nướng, pate, đồ chua, dưa leo, rau thơm và mayo ớt.",
    price: 980,
    tags: ["lunch", "quick"],
    prep_station: "food",
    image_url: IMAGE_URLS.banhmi,
  },
  {
    key: "vietnamese-coffee",
    category: "drinks-desserts",
    name_en: "Vietnamese Iced Coffee",
    name_ja: "ベトナムアイスコーヒー",
    name_vi: "Cà phê sữa đá",
    description_en: "Strong drip coffee over condensed milk and ice.",
    description_ja: "濃いドリップコーヒーを練乳と氷で。",
    description_vi: "Cà phê phin đậm với sữa đặc và đá.",
    price: 580,
    tags: ["drink", "quick"],
    prep_station: "drink",
    image_url: IMAGE_URLS.coffee,
  },
  {
    key: "che-coconut",
    category: "drinks-desserts",
    name_en: "Coconut Che",
    name_ja: "ココナッツチェー",
    name_vi: "Chè dừa",
    description_en: "Coconut milk, beans, jelly, tapioca pearls, and crushed ice.",
    description_ja: "ココナッツミルク、豆、ゼリー、タピオカ、クラッシュアイス。",
    description_vi: "Nước cốt dừa, đậu, thạch, trân châu và đá bào.",
    price: 680,
    tags: ["dessert", "sweet"],
    prep_station: "drink",
    image_url: IMAGE_URLS.dessert,
  },
];

const BRANCH_ITEMS = [
  {
    branch: "shinjuku",
    key: "shinjuku-spicy-beef-stew",
    category: "signature-pho",
    name_en: "Shinjuku Spicy Beef Stew Pho",
    name_ja: "新宿スパイシー牛すじフォー",
    name_vi: "Phở bò kho cay Shinjuku",
    price: 1580,
    tags: ["dinner", "spicy", "branch-special"],
    prep_station: "food",
    image_url: IMAGE_URLS.pho,
  },
  {
    branch: "kichijoji",
    key: "kichijoji-vegan-bowl",
    category: "rice-noodle-bowls",
    name_en: "Kichijoji Vegan Herb Bowl",
    name_ja: "吉祥寺ヴィーガン香草ボウル",
    name_vi: "Tô rau thơm chay Kichijoji",
    price: 1320,
    tags: ["vegan", "lunch", "branch-special"],
    prep_station: "food",
    image_url: IMAGE_URLS.rolls,
  },
];

const BRANCHES = [
  {
    key: "shinjuku",
    name: "Saigon Table Shinjuku",
    subdomain: "saigon-table-shinjuku",
    branch_code: "shinjuku",
    address: "3-17-7 Shinjuku, Shinjuku-ku, Tokyo",
    phone: "+81-3-6380-2411",
    email: "shinjuku@saigontable.example",
    hero: IMAGE_URLS.shinjukuHero,
    seats: 72,
  },
  {
    key: "kichijoji",
    name: "Saigon Table Kichijoji",
    subdomain: "saigon-table-kichijoji",
    branch_code: "kichijoji",
    address: "1-9-8 Kichijoji Honcho, Musashino, Tokyo",
    phone: "+81-422-27-8018",
    email: "kichijoji@saigontable.example",
    hero: IMAGE_URLS.kichijojiHero,
    seats: 64,
  },
];

const ROLE_RATES = {
  manager: 2300,
  chef: 2050,
  server: 1450,
  cashier: 1500,
  part_time: 1350,
};

const STAFF_PLAN = [
  ["manager", 1],
  ["chef", 3],
  ["server", 2],
  ["part_time", 2],
];

function printHelp() {
  console.log(`
Seed a realistic two-branch staging demo company.

Target staff roster per branch:
  - 1 manager
  - 3 chefs
  - 2 servers
  - 2 part-time staff

Usage:
  node ${SCRIPT_NAME} --dry-run
  STAGING_SEED_CONFIRM=${CONFIRMATION_VALUE} STAGING_SEED_PASSWORD='...' node ${SCRIPT_NAME} --apply

Environment:
  NEXT_PUBLIC_SUPABASE_URL
  SUPABASE_SERVICE_ROLE_KEY
  STAGING_SEED_CONFIRM=${CONFIRMATION_VALUE}  (required for non-local --apply)
  STAGING_SEED_PASSWORD                       (required when creating demo auth users)

Safety:
  The script is upsert-only for deterministic seed rows. It does not delete existing staging data.
  If a previous larger demo roster exists, run infra/scripts/prune_staging_demo_staff.mjs
  so old employees, shifts, attendance rows, QR credentials, and salary rows are removed.
`);
}

function loadEnvFile(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const separator = trimmed.indexOf("=");
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

function loadLocalEnv() {
  loadEnvFile(resolve(ROOT_DIR, ".env"));
  loadEnvFile(resolve(ROOT_DIR, "web/.env"));
  loadEnvFile(resolve(ROOT_DIR, "web/.env.local"));
}

function parseArgs(argv) {
  const args = new Set(argv);
  if (args.has("--help") || args.has("-h")) return { help: true };
  const allowed = new Set(["--dry-run", "--apply"]);
  for (const arg of args) {
    if (!allowed.has(arg)) throw new Error(`Unknown argument: ${arg}`);
  }
  const dryRun = args.has("--dry-run") || !args.has("--apply");
  return { help: false, dryRun };
}

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function normalizeSupabaseUrl(rawUrl) {
  const url = rawUrl.trim().replace(/\/+$/, "");
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL must be an http(s) URL");
  }
  return url;
}

function isLocalSupabase(url) {
  return url.startsWith("http://127.0.0.1") || url.startsWith("http://localhost");
}

function uuidFor(key) {
  const hex = createHash("md5").update(`${DEMO_NAMESPACE}:${key}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function minutes(n) {
  return n * 60 * 1000;
}

function isoUtc(date) {
  return date.toISOString();
}

function localTokyoDate(baseDate, daysAgo) {
  const date = new Date(`${baseDate}T00:00:00+09:00`);
  date.setUTCDate(date.getUTCDate() - daysAgo);
  return date;
}

function dayKey(date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function monthKey(date) {
  return dayKey(date).slice(0, 7);
}

function seededIndex(seed, modulo) {
  const hex = createHash("md5").update(seed).digest("hex").slice(0, 8);
  return Number.parseInt(hex, 16) % modulo;
}

function money(value) {
  return Math.round(value);
}

function chunkRows(rows, size = 500) {
  const chunks = [];
  for (let i = 0; i < rows.length; i += size) chunks.push(rows.slice(i, i + size));
  return chunks;
}

function buildConfig() {
  loadLocalEnv();
  const supabaseUrl = normalizeSupabaseUrl(
    process.env.SUPABASE_URL || requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
  );
  const serviceRoleKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");
  return { supabaseUrl, serviceRoleKey };
}

async function requestJson(config, { path, method = "GET", body, headers = {}, allow404 = false }) {
  const response = await fetch(`${config.supabaseUrl}${path}`, {
    method,
    headers: {
      apikey: config.serviceRoleKey,
      Authorization: `Bearer ${config.serviceRoleKey}`,
      "Content-Type": "application/json",
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (allow404 && response.status === 404) return null;

  const text = await response.text();
  const payload = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const message = payload?.message ?? payload?.error_description ?? payload?.error ?? text;
    throw new Error(`${method} ${path} failed (${response.status}): ${message}`);
  }
  return payload;
}

async function findAuthUserByEmail(config, email) {
  const targetEmail = email.toLowerCase();
  let page = 1;
  while (page <= 20) {
    const payload = await requestJson(config, {
      path: `/auth/v1/admin/users?page=${page}&per_page=1000`,
    });
    const users = Array.isArray(payload?.users) ? payload.users : [];
    const match = users.find((user) => String(user.email ?? "").toLowerCase() === targetEmail);
    if (match) return match;
    if (users.length < 1000) return null;
    page += 1;
  }
  throw new Error("Could not scan all auth users while searching for demo seed accounts.");
}

async function ensureAuthUser(config, { email, fullName, password, role }) {
  const existing = await findAuthUserByEmail(config, email);
  if (existing) {
    const payload = await requestJson(config, {
      method: "PUT",
      path: `/auth/v1/admin/users/${encodeURIComponent(existing.id)}`,
      body: {
        email_confirm: true,
        user_metadata: { ...(existing.user_metadata ?? {}), full_name: fullName },
        app_metadata: {
          ...(existing.app_metadata ?? {}),
          role,
          staging_seed: "saigon_table_demo",
        },
      },
    });
    return payload?.user ?? payload;
  }

  const payload = await requestJson(config, {
    method: "POST",
    path: "/auth/v1/admin/users",
    body: {
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
      app_metadata: { role, staging_seed: "saigon_table_demo" },
    },
  });
  return payload?.user ?? payload;
}

async function upsertRows(config, table, rows, { onConflict = "id", chunkSize = 500 } = {}) {
  if (rows.length === 0) return;
  for (const chunk of chunkRows(rows, chunkSize)) {
    await requestJson(config, {
      method: "POST",
      path: `/rest/v1/${table}?on_conflict=${encodeURIComponent(onConflict)}`,
      headers: {
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: chunk,
    });
  }
}

async function callRpc(config, fn, body) {
  return requestJson(config, {
    method: "POST",
    path: `/rest/v1/rpc/${fn}`,
    body,
  });
}

function buildStaticRows(authUsers) {
  const ownerUser = authUsers.owner;
  const financeUser = authUsers.finance;
  const opsUser = authUsers.ops;
  const gmShinjuku = authUsers.gmShinjuku;
  const gmKichijoji = authUsers.gmKichijoji;
  const organizationId = uuidFor("org");
  const founderMemberId = uuidFor("org-member-founder");
  const financeMemberId = uuidFor("org-member-finance");
  const opsMemberId = uuidFor("org-member-ops");
  const gmShinjukuMemberId = uuidFor("org-member-gm-shinjuku");
  const gmKichijojiMemberId = uuidFor("org-member-gm-kichijoji");

  const restaurants = BRANCHES.map((branch) => ({
    id: uuidFor(`restaurant:${branch.key}`),
    name: branch.name,
    subdomain: branch.subdomain,
    branch_code: branch.branch_code,
    default_language: "ja",
    logo_url: IMAGE_URLS.logo,
    brand_color: "#C97943",
    secondary_color: "#315F52",
    address: branch.address,
    phone: branch.phone,
    email: branch.email,
    website: "https://saigontable.example",
    description_en:
      "A busy Vietnamese table built for Tokyo lunches, family dinners, and quick QR ordering.",
    description_ja:
      "東京のランチ、家族の夕食、QR注文に対応した活気あるベトナム料理店です。",
    description_vi:
      "Nhà hàng Việt nhộn nhịp tại Tokyo cho bữa trưa, bữa tối gia đình và gọi món QR.",
    opening_hours: {
      mon: [{ open: "10:30", close: "22:30" }],
      tue: [{ open: "10:30", close: "22:30" }],
      wed: [{ open: "10:30", close: "22:30" }],
      thu: [{ open: "10:30", close: "22:30" }],
      fri: [{ open: "10:30", close: "23:00" }],
      sat: [{ open: "10:30", close: "23:00" }],
      sun: [{ open: "10:30", close: "22:00" }],
    },
    social_links: {
      instagram: "https://instagram.com/saigontable.demo",
      line: "https://line.me/R/ti/p/@saigontable-demo",
    },
    timezone: "Asia/Tokyo",
    currency: "JPY",
    payment_methods: ["cash", "card", "paypay", "qr"],
    delivery_options: ["dine_in", "takeout"],
    is_active: true,
    is_verified: true,
    tax: 0.1,
    wifi_ssid: `SaigonTable-${branch.branch_code}`,
    wifi_password: "pho-and-coffee-2026",
    onboarded: true,
    verified_at: "2026-04-01T02:00:00.000Z",
    owner_story_en:
      "Founder Linh Nguyen opened Saigon Table after years of running pop-up pho nights for Vietnamese families and Japanese neighbors.",
    owner_story_ja:
      "創業者リン・グエンは、在日ベトナム人家族と地域のお客様に向けたフォーのポップアップを経て Saigon Table を始めました。",
    owner_story_vi:
      "Nhà sáng lập Linh Nguyễn mở Saigon Table sau nhiều năm tổ chức những tối phở cho cộng đồng Việt và khách Nhật.",
    tagline_en: "Vietnamese comfort food, fast enough for lunch and warm enough for dinner.",
    tagline_ja: "ランチは早く、ディナーは温かく。東京のベトナム家庭料理。",
    tagline_vi: "Món Việt thân quen, nhanh cho bữa trưa và ấm cho bữa tối.",
    google_rating: branch.key === "shinjuku" ? 4.6 : 4.5,
    google_review_count: branch.key === "shinjuku" ? 842 : 517,
    allow_order_notes: true,
    hero_title_en: branch.key === "shinjuku" ? "Pho before the train home" : "A neighborhood Vietnamese table",
    hero_title_ja: branch.key === "shinjuku" ? "帰り道に、熱いフォーを" : "街のベトナム食堂",
    hero_title_vi: branch.key === "shinjuku" ? "Một tô phở trước chuyến tàu về nhà" : "Bàn ăn Việt trong khu phố",
    hero_subtitle_en: "Order from the table, split dishes with friends, and keep the evening moving.",
    hero_subtitle_ja: "席から注文し、友人と分け合い、夜をスムーズに。",
    hero_subtitle_vi: "Gọi món tại bàn, chia sẻ cùng bạn bè và tận hưởng buổi tối.",
    owner_photo_url: IMAGE_URLS.owner,
  }));

  const users = [
    {
      id: ownerUser.id,
      restaurant_id: restaurants[0].id,
      email: OWNER_EMAIL,
      name: "Linh Nguyen",
      role: "owner",
      photo_url: IMAGE_URLS.owner,
    },
    {
      id: financeUser.id,
      restaurant_id: null,
      email: FINANCE_EMAIL,
      name: "Mika Sato",
      role: "manager",
      photo_url: null,
    },
    {
      id: opsUser.id,
      restaurant_id: restaurants[0].id,
      email: OPS_EMAIL,
      name: "An Tran",
      role: "manager",
      photo_url: null,
    },
    {
      id: gmShinjuku.id,
      restaurant_id: restaurants[0].id,
      email: GM_SHINJUKU_EMAIL,
      name: "Daichi Mori",
      role: "manager",
      photo_url: null,
    },
    {
      id: gmKichijoji.id,
      restaurant_id: restaurants[1].id,
      email: GM_KICHIJOJI_EMAIL,
      name: "Mai Pham",
      role: "manager",
      photo_url: null,
    },
  ];

  const ownerOrganization = {
    id: organizationId,
    name: "Saigon Table Group",
    slug: "saigon-table-group",
    country: "JP",
    timezone: "Asia/Tokyo",
    currency: "JPY",
    is_active: true,
    created_by: ownerUser.id,
    logo_url: IMAGE_URLS.logo,
    brand_color: "#C97943",
    description_en: "Two Tokyo branches serving Vietnamese comfort food at lunch speed and dinner warmth.",
    description_ja: "ランチの速さとディナーの温かさでベトナム家庭料理を届ける東京2店舗の会社。",
    description_vi: "Doanh nghiệp hai chi nhánh tại Tokyo phục vụ món Việt thân quen.",
    website: "https://saigontable.example",
    phone: "+81-3-6380-2400",
    email: "hello@saigontable.example",
    approval_status: "approved",
    approved_at: "2026-04-01T02:10:00.000Z",
    approval_notes: "Staging demo organization approved for full founder-control testing.",
    requested_plan: "growth",
    requested_billing_cycle: "monthly",
    onboarding_completed_at: "2026-04-01T02:20:00.000Z",
    address: "3-17-7 Shinjuku, Shinjuku-ku, Tokyo",
    public_subdomain: "saigon-table-demo",
  };

  const organizationMembers = [
    [founderMemberId, ownerUser.id, "founder_full_control", "all_shops"],
    [financeMemberId, financeUser.id, "founder_finance", "all_shops"],
    [opsMemberId, opsUser.id, "founder_operations", "all_shops"],
    [gmShinjukuMemberId, gmShinjuku.id, "branch_general_manager", "selected_shops"],
    [gmKichijojiMemberId, gmKichijoji.id, "branch_general_manager", "selected_shops"],
  ].map(([id, user_id, role, shop_scope]) => ({
    id,
    organization_id: organizationId,
    user_id,
    role,
    shop_scope,
    invited_by: ownerUser.id,
    joined_at: "2026-04-01T03:00:00.000Z",
    is_active: true,
  }));

  const permissionsByMember = {
    [founderMemberId]: [
      "reports",
      "finance_exports",
      "purchases",
      "promotions",
      "employees",
      "attendance_approvals",
      "restaurant_settings",
      "organization_settings",
      "billing",
    ],
    [financeMemberId]: ["reports", "finance_exports", "purchases"],
    [opsMemberId]: ["reports", "purchases", "promotions", "employees", "attendance_approvals", "restaurant_settings"],
    [gmShinjukuMemberId]: ["reports", "purchases", "employees", "attendance_approvals", "restaurant_settings"],
    [gmKichijojiMemberId]: ["reports", "purchases", "employees", "attendance_approvals", "restaurant_settings"],
  };

  const organizationMemberPermissions = Object.entries(permissionsByMember).flatMap(([memberId, permissions]) =>
    permissions.map((permission) => ({
      id: uuidFor(`org-member-permission:${memberId}:${permission}`),
      organization_id: organizationId,
      member_id: memberId,
      permission,
      granted: true,
      granted_by: ownerUser.id,
    })),
  );

  const organizationMemberShopScopes = [
    [gmShinjukuMemberId, restaurants[0].id],
    [gmKichijojiMemberId, restaurants[1].id],
  ].map(([member_id, restaurant_id]) => ({
    id: uuidFor(`org-member-scope:${member_id}:${restaurant_id}`),
    organization_id: organizationId,
    member_id,
    restaurant_id,
  }));

  const organizationRestaurants = restaurants.map((restaurant) => ({
    id: uuidFor(`org-restaurant:${restaurant.id}`),
    organization_id: organizationId,
    restaurant_id: restaurant.id,
    added_by: ownerUser.id,
  }));

  const organizationRolePayRates = Object.entries(ROLE_RATES).map(([job_title, hourly_rate]) => ({
    id: uuidFor(`org-pay-rate:${job_title}`),
    organization_id: organizationId,
    job_title,
    hourly_rate,
    currency: "JPY",
    updated_by: ownerUser.id,
  }));

  const organizationMenuCategories = SHARED_CATEGORIES.map(([key, name_en, name_ja, name_vi], position) => ({
    id: uuidFor(`shared-category:${key}`),
    organization_id: organizationId,
    name_en,
    name_ja,
    name_vi,
    is_active: true,
    position,
  }));

  const sharedCategoryByKey = new Map(
    SHARED_CATEGORIES.map(([key], position) => [key, organizationMenuCategories[position]]),
  );

  const organizationMenuItems = SHARED_ITEMS.map((item, position) => ({
    id: uuidFor(`shared-item:${item.key}`),
    organization_id: organizationId,
    category_id: sharedCategoryByKey.get(item.category).id,
    name_en: item.name_en,
    name_ja: item.name_ja,
    name_vi: item.name_vi,
    description_en: item.description_en,
    description_ja: item.description_ja,
    description_vi: item.description_vi,
    price: item.price,
    tags: item.tags,
    prep_station: item.prep_station,
    image_url: item.image_url,
    available: true,
    weekday_visibility: [1, 2, 3, 4, 5, 6, 7],
    stock_level: 200,
    position,
  }));

  const organizationMenuItemSizes = organizationMenuItems.flatMap((item) => [
    {
      id: uuidFor(`shared-size:${item.id}:regular`),
      organization_id: organizationId,
      organization_menu_item_id: item.id,
      size_key: "M",
      name_en: "Regular",
      name_ja: "普通",
      name_vi: "Vừa",
      price: item.price,
      position: 0,
    },
    {
      id: uuidFor(`shared-size:${item.id}:large`),
      organization_id: organizationId,
      organization_menu_item_id: item.id,
      size_key: "L",
      name_en: "Large",
      name_ja: "大盛り",
      name_vi: "Lớn",
      price: item.price + 220,
      position: 1,
    },
  ]);

  const organizationMenuItemToppings = organizationMenuItems
    .filter((item) => item.prep_station === "food")
    .flatMap((item) => [
      {
        id: uuidFor(`shared-topping:${item.id}:herbs`),
        organization_id: organizationId,
        organization_menu_item_id: item.id,
        name_en: "Extra herbs",
        name_ja: "香草追加",
        name_vi: "Thêm rau thơm",
        price: 120,
        position: 0,
      },
      {
        id: uuidFor(`shared-topping:${item.id}:chili`),
        organization_id: organizationId,
        organization_menu_item_id: item.id,
        name_en: "Fresh chili",
        name_ja: "生唐辛子",
        name_vi: "Ớt tươi",
        price: 80,
        position: 1,
      },
    ]);

  const categories = restaurants.flatMap((restaurant) =>
    organizationMenuCategories.map((category) => ({
      id: uuidFor(`branch-category:${restaurant.id}:${category.id}`),
      restaurant_id: restaurant.id,
      name_ja: category.name_ja,
      name_en: category.name_en,
      name_vi: category.name_vi,
      position: category.position,
      organization_menu_category_id: category.id,
    })),
  );

  const categoryByRestaurantAndSharedCategory = new Map(
    categories.map((category) => [`${category.restaurant_id}:${category.organization_menu_category_id}`, category]),
  );

  const menuItems = restaurants.flatMap((restaurant) =>
    organizationMenuItems.map((item, index) => ({
      id: uuidFor(`branch-item:${restaurant.id}:${item.id}`),
      restaurant_id: restaurant.id,
      category_id: categoryByRestaurantAndSharedCategory.get(`${restaurant.id}:${item.category_id}`).id,
      name_ja: item.name_ja,
      name_en: item.name_en,
      name_vi: item.name_vi,
      code: `seed-${restaurant.branch_code}-${SHARED_ITEMS[index].key}`,
      description_ja: item.description_ja,
      description_en: item.description_en,
      description_vi: item.description_vi,
      price: restaurant.branch_code === "shinjuku" ? item.price + 40 : item.price,
      tags: item.tags,
      prep_station: item.prep_station,
      image_url: item.image_url,
      stock_level: 180 + index * 7,
      available: true,
      weekday_visibility: [1, 2, 3, 4, 5, 6, 7],
      position: item.position,
      is_signature: ["pho-bo-tai", "bun-cha-hanoi", "goi-cuon-shrimp"].includes(SHARED_ITEMS[index].key),
      organization_menu_item_id: item.id,
    })),
  );

  for (const branchItem of BRANCH_ITEMS) {
    const restaurant = restaurants.find((candidate) => candidate.branch_code === branchItem.branch);
    const sharedCategory = sharedCategoryByKey.get(branchItem.category);
    const category = categoryByRestaurantAndSharedCategory.get(`${restaurant.id}:${sharedCategory.id}`);
    menuItems.push({
      id: uuidFor(`branch-local-item:${restaurant.id}:${branchItem.key}`),
      restaurant_id: restaurant.id,
      category_id: category.id,
      name_ja: branchItem.name_ja,
      name_en: branchItem.name_en,
      name_vi: branchItem.name_vi,
      code: `seed-${restaurant.branch_code}-${branchItem.key}`,
      description_ja: "店舗限定のおすすめメニューです。",
      description_en: "A branch-only special used to test local menu overrides.",
      description_vi: "Món đặc biệt riêng của chi nhánh để kiểm tra menu địa phương.",
      price: branchItem.price,
      tags: branchItem.tags,
      prep_station: branchItem.prep_station,
      image_url: branchItem.image_url,
      stock_level: 120,
      available: true,
      weekday_visibility: [1, 2, 3, 4, 5, 6, 7],
      position: 50,
      is_signature: true,
      organization_menu_item_id: null,
    });
  }

  const menuItemSizes = menuItems.flatMap((item) => [
    {
      id: uuidFor(`branch-size:${item.id}:regular`),
      restaurant_id: item.restaurant_id,
      menu_item_id: item.id,
      size_key: "M",
      name_ja: "普通",
      name_en: "Regular",
      name_vi: "Vừa",
      price: item.price,
      position: 0,
    },
    {
      id: uuidFor(`branch-size:${item.id}:large`),
      restaurant_id: item.restaurant_id,
      menu_item_id: item.id,
      size_key: "L",
      name_ja: "大盛り",
      name_en: "Large",
      name_vi: "Lớn",
      price: item.price + 220,
      position: 1,
    },
  ]);

  const toppings = menuItems
    .filter((item) => item.prep_station === "food")
    .flatMap((item) => [
      {
        id: uuidFor(`branch-topping:${item.id}:lime`),
        restaurant_id: item.restaurant_id,
        menu_item_id: item.id,
        name_ja: "ライム追加",
        name_en: "Extra lime",
        name_vi: "Thêm chanh",
        price: 80,
        position: 0,
      },
      {
        id: uuidFor(`branch-topping:${item.id}:protein`),
        restaurant_id: item.restaurant_id,
        menu_item_id: item.id,
        name_ja: "肉追加",
        name_en: "Extra protein",
        name_vi: "Thêm thịt",
        price: 260,
        position: 1,
      },
    ]);

  const tables = restaurants.flatMap((restaurant) => {
    const count = restaurant.branch_code === "shinjuku" ? 42 : 38;
    return Array.from({ length: count }, (_, index) => ({
      id: uuidFor(`table:${restaurant.id}:${index + 1}`),
      restaurant_id: restaurant.id,
      name: `T${String(index + 1).padStart(2, "0")}`,
      status: "available",
      capacity: index % 5 === 0 ? 6 : index % 3 === 0 ? 2 : 4,
      is_outdoor: index >= count - 4,
      is_accessible: index % 11 === 0,
      notes: index >= count - 4 ? "Terrace table" : null,
      qr_code: `seed-${restaurant.branch_code}-table-${String(index + 1).padStart(2, "0")}`,
      qr_code_created_at: "2026-04-01T03:15:00.000Z",
    }));
  });

  const galleryImages = restaurants.flatMap((restaurant) => {
    const branch = BRANCHES.find((candidate) => candidate.branch_code === restaurant.branch_code);
    return [
      {
        id: uuidFor(`gallery:${restaurant.id}:hero`),
        restaurant_id: restaurant.id,
        image_url: branch.hero,
        caption: `${restaurant.name} evening dining room`,
        alt_text: `${restaurant.name} warm dining room`,
        sort_order: 0,
        is_hero: true,
      },
      {
        id: uuidFor(`gallery:${restaurant.id}:dining`),
        restaurant_id: restaurant.id,
        image_url: IMAGE_URLS.dining,
        caption: "Busy lunch service with table QR ordering",
        alt_text: "Restaurant tables prepared for lunch service",
        sort_order: 1,
        is_hero: false,
      },
      {
        id: uuidFor(`gallery:${restaurant.id}:kitchen`),
        restaurant_id: restaurant.id,
        image_url: IMAGE_URLS.kitchen,
        caption: "Kitchen pass before the dinner rush",
        alt_text: "Restaurant kitchen team preparing orders",
        sort_order: 2,
        is_hero: false,
      },
    ];
  });

  const publicStaffUsers = [];
  const employees = [];
  const privateProfiles = [];
  const employeeBankAccounts = [];
  const schedules = [];
  const employeeQrCredentials = [];
  const names = {
    manager: ["Kenji Tanaka", "Thu Le", "Haruka Ito", "Minh Phan"],
    chef: ["Bao Nguyen", "Riku Arai", "Hanh Tran", "Sota Yamamoto", "Yen Pham", "Kohei Sato"],
    server: ["Ami Suzuki", "Nhi Vo", "Yuki Kobayashi", "Luan Ho", "Mai Nguyen", "Ren Kato", "Hiro Mori"],
    cashier: ["Akari Endo", "Tuan Bui", "Mio Takeda"],
    part_time: ["Sara Nishida", "Quang Do", "Nana Kimura", "Linh Pham", "Ryo Ishikawa"],
  };

  for (const restaurant of restaurants) {
    for (const [role, count] of STAFF_PLAN) {
      for (let i = 0; i < count; i += 1) {
        const key = `${restaurant.branch_code}:${role}:${i}`;
        const userId = uuidFor(`staff-user:${key}`);
        const employeeId = uuidFor(`employee:${key}`);
        const displayName = names[role][i % names[role].length];
        publicStaffUsers.push({
          id: userId,
          restaurant_id: restaurant.id,
          email: `${restaurant.branch_code}.${role}.${i + 1}@saigontable.example`,
          name: displayName,
          role,
          photo_url: null,
        });
        employees.push({
          id: employeeId,
          restaurant_id: restaurant.id,
          user_id: userId,
          role,
          is_active: true,
        });
        privateProfiles.push({
          employee_id: employeeId,
          restaurant_id: restaurant.id,
          gender: i % 3 === 0 ? "female" : i % 3 === 1 ? "male" : "not_specified",
          phone: `+81-90-${String(4100 + i * 37).padStart(4, "0")}-${String(1000 + i * 91).padStart(4, "0")}`,
          contact_email: `${restaurant.branch_code}.${role}.${i + 1}@saigontable.example`,
          address: `${2 + i}-chome, Tokyo`,
          facebook_url: null,
          bank_name: "Mizuho Bank",
          bank_branch_name: restaurant.branch_code === "shinjuku" ? "Shinjuku Branch" : "Kichijoji Branch",
          bank_account_type: "ordinary",
          bank_account_holder: displayName.toUpperCase(),
          tax_social_number: `seed-tax-${restaurant.branch_code}-${role}-${i + 1}`,
          insurance_number: `seed-ins-${restaurant.branch_code}-${role}-${i + 1}`,
          updated_by: ownerUser.id,
        });
        employeeBankAccounts.push({
          employee_id: employeeId,
          account_number: `${restaurant.branch_code === "shinjuku" ? "101" : "202"}${String(i + 1).padStart(2, "0")}${String(seededIndex(key, 1000000)).padStart(6, "0")}`,
          updated_by: ownerUser.id,
        });
        employeeQrCredentials.push({
          id: uuidFor(`employee-qr:${key}`),
          restaurant_id: restaurant.id,
          employee_id: employeeId,
          token: `seed-qr-${restaurant.branch_code}-${role}-${i + 1}-${uuidFor(key).slice(0, 8)}`,
          is_active: true,
          issued_at: "2026-04-01T03:30:00.000Z",
          expires_at: "2026-12-31T14:59:59.000Z",
          rotated_by: ownerUser.id,
        });
        for (let weekday = 1; weekday <= 7; weekday += 1) {
          if ((weekday + i) % 7 === 0) continue;
          schedules.push({
            id: uuidFor(`schedule:${employeeId}:${weekday}`),
            restaurant_id: restaurant.id,
            employee_id: employeeId,
            weekday,
            start_time: role === "chef" ? "09:00" : role === "manager" ? "10:00" : "10:30",
            end_time: role === "part_time" ? "16:00" : role === "cashier" ? "21:00" : "22:30",
          });
        }
      }
    }
  }

  const restaurantRolePayRates = restaurants.flatMap((restaurant) =>
    Object.entries(ROLE_RATES).map(([job_title, hourly_rate]) => ({
      id: uuidFor(`restaurant-pay-rate:${restaurant.id}:${job_title}`),
      restaurant_id: restaurant.id,
      job_title,
      hourly_rate: restaurant.branch_code === "shinjuku" ? hourly_rate + 80 : hourly_rate,
      currency: "JPY",
      updated_by: users.find((user) => user.restaurant_id === restaurant.id && user.role === "manager")?.id ?? ownerUser.id,
    })),
  );

  const suppliers = restaurants.flatMap((restaurant) =>
    [
      ["tokyo-fresh-herbs", "Tokyo Fresh Herbs", "produce"],
      ["edo-meat-market", "Edo Meat Market", "meat"],
      ["mekong-imports", "Mekong Imports", "pantry"],
      ["kanda-beverage", "Kanda Beverage", "beverage"],
    ].map(([key, name, category]) => ({
      id: uuidFor(`supplier:${restaurant.id}:${key}`),
      restaurant_id: restaurant.id,
      name,
      category,
      contact_name: category === "produce" ? "Y. Nakamura" : "Sales Desk",
      contact_phone: "+81-3-0000-1234",
      contact_email: `${key}@supplier.example`,
      notes: "Seed supplier for staging purchasing and monthly cost tests.",
      is_active: true,
      created_by: ownerUser.id,
    })),
  );

  const tenantSubscriptions = restaurants.map((restaurant) => ({
    id: uuidFor(`subscription:${restaurant.id}`),
    restaurant_id: restaurant.id,
    plan_id: "growth",
    status: "active",
    billing_cycle: "monthly",
    current_period_start: "2026-05-01T00:00:00.000Z",
    current_period_end: "2026-06-01T00:00:00.000Z",
    billing_provider: "manual",
    external_subscription_id: `seed-sub-${restaurant.branch_code}`,
    payment_method_type: "invoice",
    seat_limit: 50,
    storage_limit_gb: 50,
    ai_calls_limit: 10000,
    customers_per_day_limit: 600,
    activated_at: "2026-04-01T04:00:00.000Z",
    notes: "Staging seed subscription.",
  }));

  return {
    organizationId,
    restaurants,
    ownerOrganization,
    users,
    publicStaffUsers,
    organizationMembers,
    organizationMemberPermissions,
    organizationMemberShopScopes,
    organizationRestaurants,
    organizationRolePayRates,
    organizationMenuCategories,
    organizationMenuItems,
    organizationMenuItemSizes,
    organizationMenuItemToppings,
    categories,
    menuItems,
    menuItemSizes,
    toppings,
    tables,
    galleryImages,
    employees,
    privateProfiles,
    employeeBankAccounts,
    schedules,
    employeeQrCredentials,
    restaurantRolePayRates,
    suppliers,
    tenantSubscriptions,
  };
}

function buildOperationalRows(staticRows) {
  const baseDate = "2026-05-04";
  const orders = [];
  const orderItems = [];
  const analyticsSnapshots = [];
  const attendanceRecords = [];
  const attendanceSummaries = [];
  const attendanceEvents = [];
  const attendanceApprovals = [];
  const expenses = [];
  const purchaseOrders = [];
  const purchaseOrderItems = [];
  const organizationFinanceExpenses = [];
  const branchSalaryMonthCloses = [];
  const bookings = [];
  const inventoryItems = [];
  const promotions = [];
  const reviews = [];
  const monthlyFinanceSnapshotsByBranch = new Map();
  const branchMenus = new Map();
  const branchTables = new Map();
  const branchStaff = new Map();
  const branchSuppliers = new Map();

  for (const restaurant of staticRows.restaurants) {
    branchMenus.set(
      restaurant.id,
      staticRows.menuItems.filter((item) => item.restaurant_id === restaurant.id),
    );
    branchTables.set(
      restaurant.id,
      staticRows.tables.filter((table) => table.restaurant_id === restaurant.id),
    );
    branchStaff.set(
      restaurant.id,
      staticRows.employees.filter((employee) => employee.restaurant_id === restaurant.id),
    );
    branchSuppliers.set(
      restaurant.id,
      staticRows.suppliers.filter((supplier) => supplier.restaurant_id === restaurant.id),
    );
  }

  for (const restaurant of staticRows.restaurants) {
    const menu = branchMenus.get(restaurant.id);
    inventoryItems.push(
      ...menu.map((item, index) => ({
        id: uuidFor(`inventory:${restaurant.id}:${item.id}`),
        restaurant_id: restaurant.id,
        menu_item_id: item.id,
        stock_level: 22 + ((index * 7) % 80),
        threshold: item.prep_station === "drink" ? 12 : 18,
      })),
    );

    promotions.push(
      {
        id: uuidFor(`promotion:${restaurant.id}:weekday-lunch`),
        restaurant_id: restaurant.id,
        code: `LUNCH${restaurant.branch_code.toUpperCase()}`,
        description: "Weekday lunch set discount for staging tests.",
        discount_type: "flat",
        discount_value: 300,
        min_order_amount: 1800,
        max_discount_amount: 300,
        valid_from: "2026-04-01",
        valid_until: "2026-06-30",
        usage_limit: 2000,
        usage_count: 183,
        is_active: true,
        created_by: staticRows.users[0].id,
      },
      {
        id: uuidFor(`promotion:${restaurant.id}:family-dinner`),
        restaurant_id: restaurant.id,
        code: `FAMILY${restaurant.branch_code.toUpperCase()}`,
        description: "Dinner promotion for groups sharing several dishes.",
        discount_type: "percentage",
        discount_value: 8,
        min_order_amount: 5000,
        max_discount_amount: 900,
        valid_from: "2026-04-01",
        valid_until: "2026-05-31",
        usage_limit: 800,
        usage_count: 91,
        is_active: true,
        created_by: staticRows.users[0].id,
      },
    );

    for (let i = 1; i <= 30; i += 1) {
      const bookingDate = dayKey(localTokyoDate("2026-05-20", -Math.floor(i / 4)));
      const table = branchTables.get(restaurant.id)[i % branchTables.get(restaurant.id).length];
      bookings.push({
        id: uuidFor(`booking:${restaurant.id}:${i}`),
        restaurant_id: restaurant.id,
        table_id: table.id,
        customer_name: ["Aiko Yamamoto", "Tuan Nguyen", "Emily Chen", "Hiro Sato"][i % 4],
        customer_contact: `+81-80-55${String(i).padStart(2, "0")}-12${String(i * 3).padStart(2, "0")}`,
        booking_date: bookingDate,
        booking_time: i % 3 === 0 ? "19:30" : i % 3 === 1 ? "12:15" : "18:45",
        party_size: 2 + (i % 5),
        status: i % 7 === 0 ? "pending" : "confirmed",
      });
    }

    for (let daysAgo = 29; daysAgo >= 0; daysAgo -= 1) {
      const localDay = localTokyoDate(baseDate, daysAgo);
      const dateKey = dayKey(localDay);
      const menu = branchMenus.get(restaurant.id);
      const tables = branchTables.get(restaurant.id);
      const dailyMenuCounts = new Map();
      let dailySales = 0;
      let dailyOrders = 0;

      for (let orderSeq = 1; orderSeq <= 200; orderSeq += 1) {
        const isToday = daysAgo === 0;
        const status = isToday && orderSeq <= 10 ? "new" : isToday && orderSeq <= 30 ? "serving" : "completed";
        const hour = orderSeq <= 80 ? 11 + Math.floor(orderSeq / 27) : orderSeq <= 145 ? 17 + Math.floor((orderSeq - 80) / 22) : 19 + Math.floor((orderSeq - 145) / 28);
        const minute = (orderSeq * 7) % 60;
        const createdAt = new Date(`${dateKey}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+09:00`);
        const orderId = uuidFor(`order:${restaurant.id}:${dateKey}:${orderSeq}`);
        const table = tables[(orderSeq - 1) % tables.length];
        const itemCount = 1 + seededIndex(`item-count:${orderId}`, 3);
        const lines = [];
        let subtotal = 0;

        for (let lineSeq = 1; lineSeq <= itemCount; lineSeq += 1) {
          const menuItem = menu[seededIndex(`menu:${orderId}:${lineSeq}`, menu.length)];
          const quantity = 1 + (seededIndex(`qty:${orderId}:${lineSeq}`, 10) === 0 ? 1 : 0);
          const price = Number(menuItem.price);
          subtotal += price * quantity;
          dailyMenuCounts.set(menuItem.id, (dailyMenuCounts.get(menuItem.id) ?? 0) + quantity);
          lines.push({
            id: uuidFor(`order-item:${orderId}:${lineSeq}`),
            restaurant_id: restaurant.id,
            order_id: orderId,
            order_created_at: isoUtc(createdAt),
            menu_item_id: menuItem.id,
            menu_item_size_id: null,
            quantity,
            notes: lineSeq === 1 && orderSeq % 17 === 0 ? "少し辛めでお願いします" : null,
            status: status === "completed" ? "served" : status === "serving" ? (lineSeq % 2 === 0 ? "ready" : "preparing") : "new",
            topping_ids: [],
            price_at_order: price,
            created_at: isoUtc(new Date(createdAt.getTime() + minutes(lineSeq))),
          });
        }

        const discount = orderSeq % 31 === 0 ? 300 : 0;
        const tax = money((subtotal - discount) * 0.1);
        const total = subtotal - discount + tax;
        orders.push({
          id: orderId,
          restaurant_id: restaurant.id,
          table_id: table.id,
          session_id: uuidFor(`session:${restaurant.id}:${dateKey}:${orderSeq}`),
          guest_count: 1 + seededIndex(`guests:${orderId}`, 5),
          status,
          payment_method: status === "completed" ? (orderSeq % 4 === 0 ? "card" : orderSeq % 5 === 0 ? "paypay" : "cash") : null,
          discount_amount: discount,
          tax_amount: tax,
          tip_amount: 0,
          total_amount: total,
          created_at: isoUtc(createdAt),
          updated_at: isoUtc(new Date(createdAt.getTime() + minutes(38))),
        });
        orderItems.push(...lines);

        if (status === "completed") {
          dailySales += total;
          dailyOrders += 1;
        }
      }

      const topSellerItem = [...dailyMenuCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      analyticsSnapshots.push({
        id: uuidFor(`analytics:${restaurant.id}:${dateKey}`),
        restaurant_id: restaurant.id,
        date: dateKey,
        total_sales: dailySales,
        top_seller_item: topSellerItem,
        orders_count: dailyOrders,
      });

      if (daysAgo % 6 === 0) {
        const menuForReview = menu[seededIndex(`review-menu:${restaurant.id}:${dateKey}`, menu.length)];
        reviews.push({
          id: uuidFor(`review:${restaurant.id}:${dateKey}`),
          restaurant_id: restaurant.id,
          menu_item_id: menuForReview.id,
          user_id: null,
          rating: 4 + (daysAgo % 2),
          comment:
            daysAgo % 12 === 0
              ? "Broth was deep and service was fast even during the rush."
              : "Great lunch set and easy QR ordering.",
          resolved: daysAgo % 18 === 0,
          created_at: `${dateKey}T13:20:00.000Z`,
        });
      }

      const month = monthKey(localDay);
      const snapshot = monthlyFinanceSnapshotsByBranch.get(`${restaurant.id}:${month}`) ?? {
        restaurant_id: restaurant.id,
        year: Number(month.slice(0, 4)),
        month: Number(month.slice(5, 7)),
        revenue_total: 0,
        order_count: 0,
        discount_total: 0,
        approved_labor_hours: 0,
        labor_entry_count: 0,
        purchasing_total: 0,
        expense_total: 0,
        currency: "JPY",
        snapshot_status: month === "2026-04" ? "closed" : "draft",
        closed_at: month === "2026-04" ? "2026-05-01T06:00:00.000Z" : null,
        closed_by: month === "2026-04" ? staticRows.users[0].id : null,
        notes: "Generated by staging demo seed.",
      };
      snapshot.revenue_total += dailySales;
      snapshot.order_count += dailyOrders;
      snapshot.discount_total += 200 * 300 / 31;
      monthlyFinanceSnapshotsByBranch.set(`${restaurant.id}:${month}`, snapshot);
    }
  }

  for (const restaurant of staticRows.restaurants) {
    const staff = branchStaff.get(restaurant.id);
    for (const employee of staff) {
      const roleRate = ROLE_RATES[employee.role] ?? 1400;
      for (let daysAgo = 29; daysAgo >= 0; daysAgo -= 1) {
        const localDay = localTokyoDate("2026-05-04", daysAgo);
        const dateKey = dayKey(localDay);
        const weekday = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Tokyo", weekday: "short" }).format(localDay) === "Sun" ? 7 : ((localDay.getUTCDay() + 6) % 7) + 1);
        if ((weekday + seededIndex(employee.id, 5)) % 7 === 0) continue;
        const hours = employee.role === "part_time" ? 5.5 : employee.role === "manager" ? 9 : 8;
        const checkIn = new Date(`${dateKey}T${employee.role === "chef" ? "09:00" : "10:30"}:00+09:00`);
        const checkOut = new Date(checkIn.getTime() + minutes(hours * 60));
        const summaryId = uuidFor(`attendance-summary:${employee.id}:${dateKey}`);
        const approved = daysAgo > 1;

        attendanceRecords.push({
          id: uuidFor(`attendance-record:${employee.id}:${dateKey}`),
          restaurant_id: restaurant.id,
          employee_id: employee.id,
          work_date: dateKey,
          check_in_time: isoUtc(checkIn),
          check_out_time: isoUtc(checkOut),
          hours_worked: hours,
          status: approved ? "checked" : "recorded",
          verified_by: approved ? staticRows.users.find((user) => user.restaurant_id === restaurant.id && user.role === "manager")?.id ?? staticRows.users[0].id : null,
          verified_at: approved ? isoUtc(new Date(checkOut.getTime() + minutes(35))) : null,
        });
        attendanceSummaries.push({
          id: summaryId,
          restaurant_id: restaurant.id,
          employee_id: employee.id,
          work_date: dateKey,
          first_check_in: isoUtc(checkIn),
          last_check_out: isoUtc(checkOut),
          total_hours: hours,
          status: approved ? "approved" : "pending",
          has_exception: daysAgo % 19 === 0,
          exception_notes: daysAgo % 19 === 0 ? "Late train noted by manager." : null,
          approved_by: approved ? staticRows.users.find((user) => user.restaurant_id === restaurant.id && user.role === "manager")?.id ?? staticRows.users[0].id : null,
          approved_at: approved ? isoUtc(new Date(checkOut.getTime() + minutes(40))) : null,
        });
        attendanceEvents.push(
          {
            id: uuidFor(`attendance-event:${employee.id}:${dateKey}:in`),
            restaurant_id: restaurant.id,
            employee_id: employee.id,
            work_date: dateKey,
            event_type: "check_in",
            scanned_at: isoUtc(checkIn),
            source: "qr_kiosk",
            notes: null,
            created_by: employee.user_id,
          },
          {
            id: uuidFor(`attendance-event:${employee.id}:${dateKey}:out`),
            restaurant_id: restaurant.id,
            employee_id: employee.id,
            work_date: dateKey,
            event_type: "check_out",
            scanned_at: isoUtc(checkOut),
            source: "qr_kiosk",
            notes: null,
            created_by: employee.user_id,
          },
        );
        if (approved) {
          attendanceApprovals.push({
            id: uuidFor(`attendance-approval:${employee.id}:${dateKey}`),
            restaurant_id: restaurant.id,
            summary_id: summaryId,
            employee_id: employee.id,
            work_date: dateKey,
            action: "approved",
            notes: "Approved by staging seed.",
            acted_by: staticRows.users.find((user) => user.restaurant_id === restaurant.id && user.role === "manager")?.id ?? staticRows.users[0].id,
            acted_at: isoUtc(new Date(checkOut.getTime() + minutes(42))),
          });
        }

        const snapshot = monthlyFinanceSnapshotsByBranch.get(`${restaurant.id}:${monthKey(localDay)}`);
        if (snapshot && approved) {
          snapshot.approved_labor_hours += hours;
          snapshot.labor_entry_count += 1;
          snapshot.expense_total += hours * roleRate;
        }
      }
    }
  }

  for (const restaurant of staticRows.restaurants) {
    const suppliers = branchSuppliers.get(restaurant.id);
    for (let week = 0; week < 5; week += 1) {
      const orderDate = dayKey(localTokyoDate("2026-05-04", week * 7 + 2));
      const supplier = suppliers[week % suppliers.length];
      const purchaseOrderId = uuidFor(`purchase-order:${restaurant.id}:${week}`);
      const lines = [
        ["Rice noodles 5kg", 10 + week, "bag", 1480],
        ["Fresh herbs mixed case", 8, "case", 2200],
        ["Beef bones", 18, "kg", 820],
      ];
      const total = lines.reduce((sum, [, quantity, , unitPrice]) => sum + quantity * unitPrice, 0);
      purchaseOrders.push({
        id: purchaseOrderId,
        restaurant_id: restaurant.id,
        supplier_id: supplier.id,
        supplier_name: supplier.name,
        category: supplier.category,
        status: week === 0 ? "pending" : "received",
        order_date: orderDate,
        received_date: week === 0 ? null : dayKey(localTokyoDate("2026-05-04", week * 7)),
        total_amount: total,
        currency: "JPY",
        tax_amount: money(total * 0.1),
        notes: "Generated weekly purchasing data for staging.",
        receipt_url: IMAGE_URLS.dining,
        is_paid: week > 0,
        paid_at: week > 0 ? `${orderDate}T08:00:00.000Z` : null,
        created_by: staticRows.users[0].id,
      });
      purchaseOrderItems.push(
        ...lines.map(([name, quantity, unit, unitPrice], index) => ({
          id: uuidFor(`purchase-order-item:${purchaseOrderId}:${index}`),
          purchase_order_id: purchaseOrderId,
          restaurant_id: restaurant.id,
          name,
          quantity,
          unit,
          unit_price: unitPrice,
          notes: null,
        })),
      );
      const snapshot = monthlyFinanceSnapshotsByBranch.get(`${restaurant.id}:${orderDate.slice(0, 7)}`);
      if (snapshot) snapshot.purchasing_total += total;
    }

    [
      ["rent", "Monthly branch rent", 720000],
      ["utilities", "Gas, electricity, and water", 184000],
      ["marketing", "Local flyer and SNS campaign", 65000],
      ["maintenance", "Kitchen hood cleaning", 52000],
    ].forEach(([category, description, amount], index) => {
      const expenseDate = index < 2 ? "2026-05-02" : "2026-04-24";
      expenses.push({
        id: uuidFor(`expense:${restaurant.id}:${category}:${expenseDate}`),
        restaurant_id: restaurant.id,
        category,
        description,
        amount,
        currency: "JPY",
        expense_date: expenseDate,
        receipt_url: IMAGE_URLS.dining,
        notes: "Generated expense for founder finance testing.",
        created_by: staticRows.users[0].id,
      });
      const snapshot = monthlyFinanceSnapshotsByBranch.get(`${restaurant.id}:${expenseDate.slice(0, 7)}`);
      if (snapshot) snapshot.expense_total += amount;
    });
  }

  [
    ["software", "CoOrder staging subscription consolidation", "CoOrder", 98000, "2026-05-01"],
    ["accounting", "Monthly accounting partner retainer", "Tokyo Ledger Partners", 132000, "2026-05-03"],
    ["insurance", "Company liability insurance", "Sakura Insurance", 88000, "2026-04-20"],
  ].forEach(([category, description, vendorName, amount, expenseDate]) => {
    organizationFinanceExpenses.push({
      id: uuidFor(`org-expense:${category}:${expenseDate}`),
      organization_id: staticRows.organizationId,
      category,
      description,
      vendor_name: vendorName,
      amount,
      currency: "JPY",
      expense_date: expenseDate,
      receipt_url: IMAGE_URLS.dining,
      notes: "Generated shared company expense.",
      created_by: staticRows.users[0].id,
    });
  });

  const monthlyFinanceSnapshots = [...monthlyFinanceSnapshotsByBranch.values()].map((snapshot) => ({
    id: uuidFor(`finance-snapshot:${snapshot.restaurant_id}:${snapshot.year}:${snapshot.month}`),
    ...snapshot,
    approved_labor_hours: Number(snapshot.approved_labor_hours.toFixed(2)),
    purchasing_total: money(snapshot.purchasing_total),
    expense_total: money(snapshot.expense_total),
    combined_cost_total: money(snapshot.purchasing_total + snapshot.expense_total),
  }));

  for (const snapshot of monthlyFinanceSnapshots) {
    if (snapshot.snapshot_status !== "closed") continue;
    branchSalaryMonthCloses.push({
      id: uuidFor(`salary-close:${snapshot.restaurant_id}:${snapshot.year}-${String(snapshot.month).padStart(2, "0")}`),
      restaurant_id: snapshot.restaurant_id,
      month_key: `${snapshot.year}-${String(snapshot.month).padStart(2, "0")}`,
      approved_hours: snapshot.approved_labor_hours,
      salary_total: money(snapshot.expense_total * 0.42),
      currency: "JPY",
      expense_id: null,
      closed_by: staticRows.users.find((user) => user.restaurant_id === snapshot.restaurant_id && user.role === "manager")?.id ?? staticRows.users[0].id,
      closed_at: "2026-05-01T06:15:00.000Z",
    });
  }

  return {
    orders,
    orderItems,
    analyticsSnapshots,
    attendanceRecords,
    attendanceSummaries,
    attendanceEvents,
    attendanceApprovals,
    expenses,
    purchaseOrders,
    purchaseOrderItems,
    organizationFinanceExpenses,
    monthlyFinanceSnapshots,
    branchSalaryMonthCloses,
    bookings,
    inventoryItems,
    promotions,
    reviews,
  };
}

async function applySeed(config, rows) {
  await callRpc(config, "create_monthly_order_partitions", {
    p_start_date: "2026-04-01",
    p_months_ahead: 3,
  });

  await upsertRows(config, "restaurants", rows.restaurants);
  await upsertRows(config, "users", [...rows.users, ...rows.publicStaffUsers]);
  await upsertRows(config, "owner_organizations", [rows.ownerOrganization]);
  await upsertRows(config, "organization_restaurants", rows.organizationRestaurants, {
    onConflict: "organization_id,restaurant_id",
  });
  await upsertRows(config, "organization_members", rows.organizationMembers, {
    onConflict: "organization_id,user_id",
  });
  await upsertRows(config, "organization_member_permissions", rows.organizationMemberPermissions, {
    onConflict: "member_id,permission",
  });
  await upsertRows(config, "organization_member_shop_scopes", rows.organizationMemberShopScopes, {
    onConflict: "member_id,restaurant_id",
  });
  await upsertRows(config, "organization_role_pay_rates", rows.organizationRolePayRates, {
    onConflict: "organization_id,job_title",
  });
  await upsertRows(config, "organization_menu_categories", rows.organizationMenuCategories);
  await upsertRows(config, "organization_menu_items", rows.organizationMenuItems);
  await upsertRows(config, "organization_menu_item_sizes", rows.organizationMenuItemSizes);
  await upsertRows(config, "organization_menu_item_toppings", rows.organizationMenuItemToppings);
  await upsertRows(config, "categories", rows.categories);
  await upsertRows(config, "menu_items", rows.menuItems);
  await upsertRows(config, "menu_item_sizes", rows.menuItemSizes);
  await upsertRows(config, "toppings", rows.toppings);
  await upsertRows(config, "tables", rows.tables);
  await upsertRows(config, "restaurant_gallery_images", rows.galleryImages);
  await upsertRows(config, "inventory_items", rows.inventoryItems);
  await upsertRows(config, "promotions", rows.promotions);
  await upsertRows(config, "bookings", rows.bookings);
  await upsertRows(config, "reviews", rows.reviews);
  await upsertRows(config, "employees", rows.employees);
  await upsertRows(config, "employee_private_profiles", rows.privateProfiles, {
    onConflict: "employee_id",
  });
  for (const account of rows.employeeBankAccounts) {
    await callRpc(config, "set_employee_bank_account", {
      p_employee_id: account.employee_id,
      p_account_number: account.account_number,
      p_updated_by: account.updated_by,
    });
  }
  await upsertRows(config, "schedules", rows.schedules);
  await upsertRows(config, "employee_qr_credentials", rows.employeeQrCredentials);
  await upsertRows(config, "restaurant_role_pay_rates", rows.restaurantRolePayRates, {
    onConflict: "restaurant_id,job_title",
  });
  await upsertRows(config, "suppliers", rows.suppliers);
  await upsertRows(config, "tenant_subscriptions", rows.tenantSubscriptions, {
    onConflict: "restaurant_id",
  });

  await upsertRows(config, "orders", rows.orders, { onConflict: "id,created_at", chunkSize: 250 });
  await upsertRows(config, "order_items", rows.orderItems, { onConflict: "id,created_at", chunkSize: 250 });
  await upsertRows(config, "analytics_snapshots", rows.analyticsSnapshots, {
    onConflict: "restaurant_id,date",
  });
  await upsertRows(config, "attendance_records", rows.attendanceRecords, {
    onConflict: "employee_id,work_date",
  });
  await upsertRows(config, "attendance_daily_summaries", rows.attendanceSummaries, {
    onConflict: "employee_id,work_date",
  });
  await upsertRows(config, "attendance_events", rows.attendanceEvents);
  await upsertRows(config, "attendance_approvals", rows.attendanceApprovals);
  await upsertRows(config, "expenses", rows.expenses);
  await upsertRows(config, "purchase_orders", rows.purchaseOrders);
  await upsertRows(config, "purchase_order_items", rows.purchaseOrderItems);
  await upsertRows(config, "organization_finance_expenses", rows.organizationFinanceExpenses);
  await upsertRows(config, "monthly_finance_snapshots", rows.monthlyFinanceSnapshots, {
    onConflict: "restaurant_id,year,month",
  });
  await upsertRows(config, "branch_salary_month_closes", rows.branchSalaryMonthCloses, {
    onConflict: "restaurant_id,month_key",
  });
}

async function requestCount(config, path) {
  const response = await fetch(`${config.supabaseUrl}${path}`, {
    method: "GET",
    headers: {
      apikey: config.serviceRoleKey,
      Authorization: `Bearer ${config.serviceRoleKey}`,
      Prefer: "count=exact",
      Range: "0-0",
    },
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`GET ${path} count failed (${response.status}): ${text}`);
  }
  const contentRange = response.headers.get("content-range") ?? "";
  const count = Number(contentRange.split("/")[1]);
  return Number.isFinite(count) ? count : 0;
}

async function fetchCounts(config, rows) {
  const branchIds = rows.restaurants.map((restaurant) => restaurant.id);
  const organizationId = rows.organizationId;
  const filters = {
    branches: `/rest/v1/restaurants?id=in.(${branchIds.join(",")})&select=id`,
    shared_items: `/rest/v1/organization_menu_items?organization_id=eq.${organizationId}&select=id`,
    branch_items: `/rest/v1/menu_items?restaurant_id=in.(${branchIds.join(",")})&select=id`,
    employees: `/rest/v1/employees?restaurant_id=in.(${branchIds.join(",")})&select=id`,
    orders: `/rest/v1/orders?restaurant_id=in.(${branchIds.join(",")})&select=id`,
    order_items: `/rest/v1/order_items?restaurant_id=in.(${branchIds.join(",")})&select=id`,
    attendance: `/rest/v1/attendance_daily_summaries?restaurant_id=in.(${branchIds.join(",")})&select=id`,
    finance_snapshots: `/rest/v1/monthly_finance_snapshots?restaurant_id=in.(${branchIds.join(",")})&select=id`,
  };

  const result = {};
  for (const [key, path] of Object.entries(filters)) {
    result[key] = await requestCount(config, path);
  }
  return result;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  const config = buildConfig();
  const nonLocal = !isLocalSupabase(config.supabaseUrl);
  if (!args.dryRun && nonLocal && process.env.STAGING_SEED_CONFIRM !== CONFIRMATION_VALUE) {
    throw new Error(`Non-local seed requires STAGING_SEED_CONFIRM=${CONFIRMATION_VALUE}`);
  }

  const password = process.env.STAGING_SEED_PASSWORD || (args.dryRun ? "dry-run-password" : "");
  if (!args.dryRun && password.length < 12) {
    throw new Error("STAGING_SEED_PASSWORD must be at least 12 characters for --apply.");
  }

  const authSpecs = {
    owner: { email: OWNER_EMAIL, fullName: "Linh Nguyen", role: "founder_full_control" },
    finance: { email: FINANCE_EMAIL, fullName: "Mika Sato", role: "founder_finance" },
    ops: { email: OPS_EMAIL, fullName: "An Tran", role: "founder_operations" },
    gmShinjuku: { email: GM_SHINJUKU_EMAIL, fullName: "Daichi Mori", role: "branch_general_manager" },
    gmKichijoji: { email: GM_KICHIJOJI_EMAIL, fullName: "Mai Pham", role: "branch_general_manager" },
  };

  let authUsers;
  if (args.dryRun) {
    authUsers = Object.fromEntries(
      Object.entries(authSpecs).map(([key, spec]) => [key, { id: uuidFor(`dry-auth:${spec.email}`), email: spec.email }]),
    );
  } else {
    authUsers = {};
    for (const [key, spec] of Object.entries(authSpecs)) {
      authUsers[key] = await ensureAuthUser(config, { ...spec, password });
    }
  }

  const staticRows = buildStaticRows(authUsers);
  const operationalRows = buildOperationalRows(staticRows);
  const rows = { ...staticRows, ...operationalRows };

  const summary = {
    mode: args.dryRun ? "dry-run" : "apply",
    organization: rows.ownerOrganization.name,
    branches: rows.restaurants.length,
    auth_users: Object.keys(authUsers).length,
    shared_menu_items: rows.organizationMenuItems.length,
    branch_menu_items: rows.menuItems.length,
    tables: rows.tables.length,
    staff_users: rows.publicStaffUsers.length,
    employees: rows.employees.length,
    orders: rows.orders.length,
    order_items: rows.orderItems.length,
    attendance_summaries: rows.attendanceSummaries.length,
    bookings: rows.bookings.length,
    inventory_items: rows.inventoryItems.length,
    promotions: rows.promotions.length,
    reviews: rows.reviews.length,
    purchase_orders: rows.purchaseOrders.length,
    expenses: rows.expenses.length + rows.organizationFinanceExpenses.length,
    finance_snapshots: rows.monthlyFinanceSnapshots.length,
    salary_month_closes: rows.branchSalaryMonthCloses.length,
  };

  console.log(JSON.stringify(summary, null, 2));

  if (args.dryRun) return;

  await applySeed(config, rows);
  const counts = await fetchCounts(config, rows);
  console.log(JSON.stringify({ applied: true, counts }, null, 2));

  const oneTimeHint = randomBytes(3).toString("hex");
  console.log(`Seed complete. Demo password was supplied through STAGING_SEED_PASSWORD. Reference: ${oneTimeHint}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
