#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const ROOT_DIR = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const SCRIPT_NAME = "infra/scripts/prune_staging_demo_staff.mjs";
const CONFIRMATION_VALUE = "seed-saigon-table-staging";
const DEMO_BRANCH_SUBDOMAINS = ["saigon-table-shinjuku", "saigon-table-kichijoji"];
const TARGET_ACTIVE_STAFF_BY_ROLE = {
  manager: 1,
  chef: 3,
  server: 2,
  part_time: 2,
};

function printHelp() {
  console.log(`
Prune the Saigon Table staging demo staff roster.

The target roster per demo restaurant is:
  - 1 manager
  - 3 chefs
  - 2 servers
  - 2 part-time staff
  - 0 cashiers

Usage:
  node ${SCRIPT_NAME} --dry-run
  STAGING_SEED_CONFIRM=${CONFIRMATION_VALUE} node ${SCRIPT_NAME} --apply

Environment:
  NEXT_PUBLIC_SUPABASE_URL or SUPABASE_URL
  SUPABASE_SERVICE_ROLE_KEY
  STAGING_SEED_CONFIRM=${CONFIRMATION_VALUE}  (required for non-local --apply)

Safety:
  The script only targets restaurants with these subdomains:
  ${DEMO_BRANCH_SUBDOMAINS.join(", ")}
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
  return { help: false, dryRun: args.has("--dry-run") || !args.has("--apply") };
}

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function normalizeSupabaseUrl(rawUrl) {
  const url = rawUrl.trim().replace(/\/+$/, "");
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    throw new Error("SUPABASE_URL or NEXT_PUBLIC_SUPABASE_URL must be an http(s) URL");
  }
  return url;
}

function isLocalSupabase(url) {
  return url.startsWith("http://127.0.0.1") || url.startsWith("http://localhost");
}

function buildConfig() {
  loadLocalEnv();
  const supabaseUrl = normalizeSupabaseUrl(
    process.env.SUPABASE_URL || requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
  );
  const serviceRoleKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");
  return { supabaseUrl, serviceRoleKey };
}

async function requestJson(config, { path, method = "GET", body, headers = {}, allowMissingTable = false }) {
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

  const text = await response.text();
  const payload = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const message = payload?.message ?? payload?.error_description ?? payload?.error ?? text;
    if (
      allowMissingTable &&
      (response.status === 404 || message.includes("Could not find the table"))
    ) {
      console.warn(`Skipping unavailable table for ${method} ${path}: ${message}`);
      return null;
    }
    throw new Error(`${method} ${path} failed (${response.status}): ${message}`);
  }
  return payload;
}

function inFilter(values) {
  return `in.(${values.join(",")})`;
}

async function fetchDemoBranches(config) {
  const subdomainFilter = DEMO_BRANCH_SUBDOMAINS.join(",");
  const branches = await requestJson(config, {
    path: `/rest/v1/restaurants?subdomain=in.(${subdomainFilter})&select=id,name,subdomain,branch_code&order=subdomain.asc`,
  });
  const found = new Set(branches.map((branch) => branch.subdomain));
  const missing = DEMO_BRANCH_SUBDOMAINS.filter((subdomain) => !found.has(subdomain));
  if (missing.length > 0) {
    throw new Error(`Could not find demo branches: ${missing.join(", ")}`);
  }
  return branches;
}

async function fetchEmployees(config, branchIds) {
  return requestJson(config, {
    path: `/rest/v1/employees?restaurant_id=${inFilter(branchIds)}&select=id,restaurant_id,user_id,role,is_active,created_at&order=restaurant_id.asc&order=role.asc&order=created_at.asc&order=id.asc`,
  });
}

async function fetchUsers(config, userIds) {
  if (userIds.length === 0) return new Map();
  const users = await requestJson(config, {
    path: `/rest/v1/users?id=${inFilter(userIds)}&select=id,name,email`,
  });
  return new Map(users.map((user) => [user.id, user]));
}

function planPrune(branches, employees, usersById) {
  const branchById = new Map(branches.map((branch) => [branch.id, branch]));
  const keep = [];
  const remove = [];

  for (const branch of branches) {
    const branchEmployees = employees.filter((employee) => employee.restaurant_id === branch.id);
    const roles = new Set([
      ...Object.keys(TARGET_ACTIVE_STAFF_BY_ROLE),
      ...branchEmployees.map((employee) => employee.role),
    ]);

    for (const role of [...roles].sort()) {
      const target = TARGET_ACTIVE_STAFF_BY_ROLE[role] ?? 0;
      const rows = branchEmployees
        .filter((employee) => employee.role === role)
        .map((employee) => ({
          ...employee,
          branch_name: branchById.get(employee.restaurant_id)?.name ?? employee.restaurant_id,
          user: usersById.get(employee.user_id) ?? null,
        }))
        .sort((a, b) => {
          if (a.is_active !== b.is_active) return a.is_active ? -1 : 1;
          const emailA = a.user?.email ?? "";
          const emailB = b.user?.email ?? "";
          if (emailA !== emailB) return emailA.localeCompare(emailB);
          const createdA = a.created_at ?? "";
          const createdB = b.created_at ?? "";
          if (createdA !== createdB) return createdA.localeCompare(createdB);
          return a.id.localeCompare(b.id);
        });

      rows.forEach((employee, index) => {
        if (index < target) keep.push(employee);
        else remove.push(employee);
      });
    }
  }

  return { keep, remove };
}

function printPlan(branches, keep, remove) {
  console.log(`Target demo branches: ${branches.map((branch) => branch.name).join(", ")}`);
  console.log(`Keep: ${keep.length} employees`);
  console.log(`Remove: ${remove.length} employees`);

  for (const branch of branches) {
    console.log(`\n${branch.name}`);
    const kept = keep.filter((employee) => employee.restaurant_id === branch.id);
    const removed = remove.filter((employee) => employee.restaurant_id === branch.id);
    console.log("  Keep:");
    for (const employee of kept) {
      console.log(`    - ${employee.role}: ${employee.user?.name ?? employee.id} <${employee.user?.email ?? "no-email"}>`);
    }
    console.log("  Remove:");
    for (const employee of removed) {
      console.log(`    - ${employee.role}: ${employee.user?.name ?? employee.id} <${employee.user?.email ?? "no-email"}>`);
    }
  }
}

async function deleteRows(config, table, filter, { allowMissingTable = false } = {}) {
  return requestJson(config, {
    method: "DELETE",
    path: `/rest/v1/${table}?${filter}`,
    headers: { Prefer: "return=minimal" },
    allowMissingTable,
  });
}

async function applyPrune(config, branches, remove) {
  const employeeIds = [...new Set(remove.map((employee) => employee.id))];
  const userIds = [...new Set(remove.map((employee) => employee.user_id).filter(Boolean))];
  const branchIds = branches.map((branch) => branch.id);
  if (employeeIds.length === 0) {
    console.log("No employees need pruning.");
    return;
  }

  const employeeFilter = `employee_id=${inFilter(employeeIds)}`;
  await deleteRows(config, "attendance_approvals", employeeFilter);
  await deleteRows(config, "attendance_daily_summaries", employeeFilter);
  await deleteRows(config, "attendance_records", employeeFilter);
  await deleteRows(config, "branch_salary_employee_payments", employeeFilter, {
    allowMissingTable: true,
  });
  await deleteRows(config, "schedules", employeeFilter);
  await deleteRows(config, "attendance_events", employeeFilter);
  await deleteRows(config, "employee_qr_credentials", employeeFilter);
  await deleteRows(config, "employee_private_profiles", employeeFilter);
  await deleteRows(config, "employees", `id=${inFilter(employeeIds)}`);

  if (userIds.length > 0) {
    await deleteRows(config, "users", `id=${inFilter(userIds)}`);
  }

  // Existing branch-level closed payroll snapshots were generated from the old
  // 20-person roster and would mislead demo payroll after pruning.
  await deleteRows(config, "branch_salary_month_closes", `restaurant_id=${inFilter(branchIds)}`, {
    allowMissingTable: true,
  });

  console.log(`Pruned ${employeeIds.length} employees from the staging demo roster.`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  const config = buildConfig();
  if (!args.dryRun && !isLocalSupabase(config.supabaseUrl)) {
    const confirmation = process.env.STAGING_SEED_CONFIRM?.trim();
    if (confirmation !== CONFIRMATION_VALUE) {
      throw new Error(
        `Refusing to mutate non-local Supabase without STAGING_SEED_CONFIRM=${CONFIRMATION_VALUE}`,
      );
    }
  }

  const branches = await fetchDemoBranches(config);
  const employees = await fetchEmployees(config, branches.map((branch) => branch.id));
  const usersById = await fetchUsers(config, employees.map((employee) => employee.user_id));
  const { keep, remove } = planPrune(branches, employees, usersById);

  printPlan(branches, keep, remove);
  if (args.dryRun) {
    console.log("\nDry run only. Re-run with --apply and confirmation to delete these demo rows.");
    return;
  }

  await applyPrune(config, branches, remove);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
