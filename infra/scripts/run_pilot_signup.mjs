// Disposable B3 stack only. Commits synthetic signups, approvals and onboarding.
// Requires a fresh local Supabase stack (project ID in B3_PROJECT, default
// coorder-b3-local) and Next.js at APP_URL started with local-only values and
// Google's published reCAPTCHA test secret. Stop the stack with --no-backup.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { setTimeout as wait } from 'node:timers/promises';

const requireWeb = createRequire(new URL('../../web/package.json', import.meta.url));
const { createServerClient } = requireWeb('@supabase/ssr');
const speakeasy = requireWeb('speakeasy');

const project = process.env.B3_PROJECT ?? 'coorder-b3-local';
const app = process.env.APP_URL ?? 'http://localhost:3147';
const api = process.env.API_URL;
const apikey = process.env.ANON_KEY;
assert.match(api ?? '', /^http:\/\/127\.0\.0\.1:\d+$/, 'API_URL must be a loopback stack');
assert.match(app, /^http:\/\/localhost:\d+$/, 'APP_URL must be loopback');
assert.ok(apikey, 'ANON_KEY required');

function sql(input) {
  return execFileSync('docker', ['exec', '-i', `supabase_db_${project}`, 'psql', '-XqAt',
    '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'], { input, encoding: 'utf8' }).trim();
}
assert.equal(sql('SELECT count(*) FROM auth.users'), '0', 'Requires a fresh disposable stack');

const counted = ['auth.users', 'public.users', 'public.restaurants', 'public.owner_organizations',
  'public.organization_members', 'public.organization_restaurants', 'public.tenant_subscriptions',
  'public.subscription_receipts', 'public.email_notifications'];
function counts() {
  const row = sql('SELECT ' + counted.map((t) => `(SELECT count(*) FROM ${t})`).join(',')).split('|');
  return Object.fromEntries(counted.map((t, i) => [t.replace(/^public\./, ''), Number(row[i])]));
}
function auditActions() {
  return sql(`SELECT coalesce(string_agg(action, ',' ORDER BY created_at), '') FROM public.platform_audit_logs`);
}

// Minimal browser cookie jar for Next.js responses.
class Jar {
  cookies = new Map();
  header() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }
  take(response) {
    for (const line of response.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(';');
      const [name, ...rest] = pair.split('=');
      const expired = attrs.some((a) => /max-age=0\b/i.test(a.trim()));
      if (expired || rest.join('=') === '') this.cookies.delete(name.trim());
      else this.cookies.set(name.trim(), rest.join('='));
    }
  }
}

async function call(jar, method, path, body, headers = {}) {
  const response = await fetch(path.startsWith('http') ? path : app + path, {
    method,
    redirect: 'manual',
    headers: {
      'content-type': 'application/json',
      origin: app,
      'x-forwarded-for': '198.51.100.30',
      ...(jar ? { cookie: jar.header() } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  jar?.take(response);
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* plain text */ }
  return { status: response.status, json, text, location: response.headers.get('location') };
}

const captchaToken = 'local-test-token';
const suffix = randomBytes(3).toString('hex');
const founder = {
  name: 'Phở Thử Nghiệm',
  subdomain: 'b3-pho-' + suffix,
  email: `b3-founder-${suffix}@example.invalid`,
  password: 'Aa1' + randomBytes(12).toString('hex'),
};

// 1. Signup, then a retry of the same submission after a lost response.
const signup = {
  ...founder,
  confirmPassword: founder.password,
  defaultLanguage: 'vi',
  selectedPlan: 'starter',
  selectedBillingCycle: 'monthly',
  policyAgreement: true,
  captchaToken,
};
const first = await call(null, 'POST', '/api/v1/auth/register', signup);
assert.equal(first.status, 200, 'signup ' + first.text.slice(0, 120));
assert.match(first.json.redirect, /^\/vi\/signup\/pending-approval\?/);
const afterSignup = counts();
assert.deepEqual(
  [afterSignup.users, afterSignup.restaurants, afterSignup.owner_organizations,
    afterSignup.organization_members, afterSignup.organization_restaurants, afterSignup.tenant_subscriptions],
  [1, 1, 1, 1, 1, 0], 'one pending signup',
);
const retry = await call(null, 'POST', '/api/v1/auth/register', signup);
assert.equal(retry.status, 409, 'repeated signup is refused');
assert.deepEqual(counts(), afterSignup, 'repeated signup changed nothing');
const orgId = sql(`SELECT id FROM public.owner_organizations WHERE slug='${founder.subdomain}'`);
const branchId = sql(`SELECT id FROM public.restaurants WHERE subdomain='${founder.subdomain}'`);
console.log('Signup created one pending organization; retry refused without side effects');

// 2. Pending founder cannot sign in or onboard.
const founderJar = new Jar();
const login = () => call(founderJar, 'POST', '/api/v1/auth/login',
  { email: founder.email, password: founder.password, captchaToken });
const pendingLogin = await login();
assert.equal(pendingLogin.status, 403, 'pending login blocked');
assert.match(pendingLogin.json.redirectUrl, /\/vi\/pending-approval\?reason=pending$/);
assert.equal(founderJar.cookies.size, 0, 'no session before approval');
const pendingOnboarding = await call(founderJar, 'GET', '/api/v1/owner/organization/onboarding/starter-branch');
assert.ok([401, 403].includes(pendingOnboarding.status), 'onboarding closed before approval');
console.log('Pending founder login and onboarding were refused');

// 3. Platform operator with an audited, approved TOTP factor.
const adminId = randomUUID();
const adminEmail = `b3-operator-${suffix}@example.invalid`;
const adminPassword = randomBytes(18).toString('base64url');
sql(`INSERT INTO auth.users(id,email,aud,role,instance_id,encrypted_password,email_confirmed_at,
    created_at,updated_at,confirmation_token,recovery_token,email_change_token_new,email_change,
    raw_app_meta_data,raw_user_meta_data) VALUES ('${adminId}','${adminEmail}','authenticated','authenticated',
    '00000000-0000-0000-0000-000000000000',extensions.crypt('${adminPassword}',extensions.gen_salt('bf')),
    now(),now(),now(),'','','','','{"provider":"email","providers":["email"]}','{}');
  INSERT INTO public.platform_admins(user_id,email) VALUES ('${adminId}','${adminEmail}');`);
const adminJar = new Jar();
const adminClient = createServerClient(api, apikey, {
  cookies: {
    getAll: () => [...adminJar.cookies].map(([name, value]) => ({ name, value })),
    setAll: (items) => items.forEach(({ name, value }) =>
      value ? adminJar.cookies.set(name, value) : adminJar.cookies.delete(name)),
  },
});
assert.ok(!(await adminClient.auth.signInWithPassword({ email: adminEmail, password: adminPassword })).error);
const enrolled = await adminClient.auth.mfa.enroll({ factorType: 'totp' });
assert.ok(!enrolled.error, 'operator TOTP enrollment');
const code = speakeasy.totp({ secret: enrolled.data.totp.secret, encoding: 'base32' });
assert.ok(!(await adminClient.auth.mfa.challengeAndVerify({ factorId: enrolled.data.id, code })).error);
sql(`SELECT public.approve_platform_admin_factor('${adminId}','${enrolled.data.id}','b3-runner','b3-local')`);
const approval = (body) => call(adminJar, 'PATCH', `/api/v1/platform/organizations/${orgId}/approval`, body);

// 4. Approval interrupted at its final step, then retried and repeated.
sql(`CREATE FUNCTION public.b3_fail_approval() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN RAISE EXCEPTION 'b3 injected approval failure'; END $$;
  CREATE TRIGGER b3_fail_approval BEFORE UPDATE OF approval_status ON public.owner_organizations
  FOR EACH ROW WHEN (NEW.approval_status = 'approved') EXECUTE FUNCTION public.b3_fail_approval();`);
const interrupted = await approval({ status: 'approved', trial_days: 14 });
assert.equal(interrupted.status, 500, 'injected approval failure surfaces');
assert.equal(sql(`SELECT approval_status FROM public.owner_organizations WHERE id='${orgId}'`), 'pending');
sql('DROP TRIGGER b3_fail_approval ON public.owner_organizations; DROP FUNCTION public.b3_fail_approval();');
const afterInterrupt = counts();
assert.equal(afterInterrupt.tenant_subscriptions, 1, 'trial created before the failed step');
assert.equal(afterInterrupt.email_notifications, 0, 'no approval email before the branch is verified');
const trialBefore = sql(`SELECT trial_starts_at FROM public.tenant_subscriptions WHERE restaurant_id='${branchId}'`);

const approved = await approval({ status: 'approved', trial_days: 14 });
assert.equal(approved.status, 200, 'retried approval ' + approved.text.slice(0, 120));
await wait(1100);
const repeated = await approval({ status: 'approved', trial_days: 14 });
assert.equal(repeated.status, 200);
assert.match(repeated.json.data?.message ?? repeated.json.message ?? '', /already approved/);
const afterApproval = counts();
assert.deepEqual(afterApproval, { ...afterInterrupt, email_notifications: 1 },
  'retry completed approval with one email; repeat created no rows');
assert.equal(sql(`SELECT template_name FROM public.email_notifications`), 'restaurant_approved');
assert.equal(
  sql(`SELECT trial_starts_at FROM public.tenant_subscriptions WHERE restaurant_id='${branchId}'`),
  trialBefore, 'trial was not restarted',
);
assert.equal(sql(`SELECT status FROM public.tenant_subscriptions`), 'trial');
assert.equal(sql(`SELECT is_verified AND is_active FROM public.restaurants WHERE id='${branchId}'`), 't');
const rejectApproved = await approval({ status: 'rejected', notes: 'late' });
assert.equal(rejectApproved.status, 409, 'approved organization cannot be rejected');
assert.equal(auditActions(), 'approve_organization,approve_organization_repeat');
console.log('Interrupted approval retried once: one trial, no restart, repeat and late rejection recorded');

// 5. Founder signs in, onboarding is interrupted, then resumed after logout.
const approvedLogin = await login();
assert.equal(approvedLogin.status, 200, 'approved login ' + approvedLogin.text.slice(0, 120));
assert.match(approvedLogin.json.redirectUrl, /\/vi\/control\/onboarding$/);
const starter = await call(founderJar, 'GET', '/api/v1/owner/organization/onboarding/starter-branch');
assert.equal(starter.status, 200);
assert.equal(starter.json.restaurant.id, branchId);
const onboarding = {
  name: founder.name,
  country: 'JP',
  timezone: 'Asia/Tokyo',
  currency: 'JPY',
  brand_color: '#c8773e',
  description_vi: 'Phở bò truyền thống',
  shared_menu_categories: [{ name_en: 'Noodles', name_ja: '麺類', name_vi: 'Món nước' }],
  primary_branch: {
    id: branchId,
    name: founder.name + ' Shinjuku',
    branch_code: founder.subdomain,
    default_language: 'vi',
    tax: 0.1,
    hero_title_en: 'Pho',
    hero_title_vi: 'Phở',
  },
};
sql(`CREATE FUNCTION public.b3_fail_branch() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN RAISE EXCEPTION 'b3 injected branch failure'; END $$;
  CREATE TRIGGER b3_fail_branch BEFORE UPDATE ON public.restaurants
  FOR EACH ROW WHEN (NEW.onboarded AND NOT coalesce(OLD.onboarded, false))
  EXECUTE FUNCTION public.b3_fail_branch();`);
const brokenSetup = await call(founderJar, 'POST', '/api/v1/owner/organization/onboarding', onboarding);
assert.equal(brokenSetup.status, 500, 'injected onboarding failure surfaces');
sql('DROP TRIGGER b3_fail_branch ON public.restaurants; DROP FUNCTION public.b3_fail_branch();');
assert.equal(sql(`SELECT onboarding_completed_at IS NULL FROM public.owner_organizations WHERE id='${orgId}'`), 't',
  'onboarding stays open after a failed step');

assert.equal((await call(founderJar, 'POST', '/api/v1/auth/logout', {})).status, 200);
assert.equal((await call(founderJar, 'GET', '/api/v1/owner/organization/onboarding/starter-branch')).status, 401,
  'logged out');
const resumedLogin = await login();
assert.match(resumedLogin.json.redirectUrl, /\/vi\/control\/onboarding$/, 'login resumes onboarding');
// Control pages are served on the organization's host; the root host sends
// the founder there.
const publicSubdomain = sql(`SELECT public_subdomain FROM public.owner_organizations WHERE id='${orgId}'`);
const orgApp = app.replace('//localhost', `//${publicSubdomain}.localhost`);
const rootPage = await call(founderJar, 'GET', '/vi/control/onboarding', undefined, { accept: 'text/html' });
assert.ok([307, 308].includes(rootPage.status), 'root host redirects control pages');
assert.match(rootPage.location ?? '', new RegExp(`//${publicSubdomain}\\.localhost(:\\d+)?/vi/control/onboarding$`),
  'founder is sent to the organization host in Vietnamese');
const page = await call(founderJar, 'GET', orgApp + '/vi/control/onboarding', undefined, { accept: 'text/html' });
assert.equal(page.status, 200, 'onboarding page reachable after interruption');
const resumed = await call(founderJar, 'POST', '/api/v1/owner/organization/onboarding', onboarding);
assert.equal(resumed.status, 200, 'resumed onboarding ' + resumed.text.slice(0, 120));
const again = await call(founderJar, 'POST', '/api/v1/owner/organization/onboarding', onboarding);
assert.equal(again.status, 200);
assert.equal(again.json.alreadyCompleted, true, 'repeat after completion is a no-op');
const done = await call(founderJar, 'GET', orgApp + '/vi/control/onboarding', undefined, { accept: 'text/html' });
assert.ok([307, 308].includes(done.status) && /\/vi\/control\/overview/.test(done.location ?? ''),
  'completed founder is sent to overview');
const sharedCategories = sql(`SELECT count(*) FROM public.organization_menu_categories WHERE organization_id='${orgId}'`);
assert.equal(sharedCategories, '1', 'one shared category after retries');
const final = counts();
assert.deepEqual(final, afterApproval, 'onboarding retries created no identity, branch or billing rows');
console.log('Onboarding interrupted, resumed after logout, repeated without changes');
console.log('Final counts', JSON.stringify(final));

// 6. Shared Wi-Fi: guests and staff behind one restaurant address. Requests
// go out together so the instance limiter's refill cannot hide a limit.
const shared = { 'x-forwarded-for': '198.51.100.77' };
const fakeBranch = randomUUID();
const openTable = (tableId, headers) => call(null, 'POST', '/api/v1/customer/session/create',
  { restaurantId: fakeBranch, tableId, guests: 2 }, headers);
const statusCounts = (responses) => responses.reduce((counts, r) => {
  counts[r.status] = (counts[r.status] ?? 0) + 1; return counts;
}, {});
// Requests in a burst may see a token or two refill, so allow a small margin.
const assertLimited = (counts, okStatus, allowed, total, message) => {
  assert.equal((counts[okStatus] ?? 0) + (counts[429] ?? 0), total, message + ' (statuses)');
  assert.ok(counts[429] > 0, message + ' (some limited)');
  assert.ok(counts[okStatus] >= allowed && counts[okStatus] <= allowed + 3, message + ' ' + JSON.stringify(counts));
};

// 40 tables open at once from one address: none limited (unknown tables 404).
const dining = statusCounts(await Promise.all(Array.from({ length: 40 }, () => openTable(randomUUID(), shared))));
assert.deepEqual(dining, { 404: 40 }, 'a full dining room on one address is not limited');
// One table hammered from many addresses: limited per table.
const oneTable = randomUUID();
const hammered = statusCounts(await Promise.all(Array.from({ length: 25 }, (_, i) =>
  openTable(oneTable, { 'x-forwarded-for': `203.0.113.${i + 1}` }))));
assertLimited(hammered, 404, 20, 25, 'each table allows 20 a minute whatever the address');
// One address beyond its ceiling (120 a minute, 40 already used): limited.
const flood = statusCounts(await Promise.all(Array.from({ length: 90 }, () => openTable(randomUUID(), shared))));
assertLimited(flood, 404, 80, 90, 'one address is still capped');

// A shift of 30 staff accounts signs in from one address: none limited.
const shift = statusCounts(await Promise.all(Array.from({ length: 30 }, (_, i) =>
  call(null, 'POST', '/api/v1/auth/login',
    { email: `staff-${i}@example.invalid`, password: 'wrong-password', captchaToken },
    { 'x-forwarded-for': '198.51.100.78' }))));
assert.deepEqual(shift, { 401: 30 }, 'a shift signing in on one address is not limited');
// One account guessed from many addresses: limited per account.
const guessed = statusCounts(await Promise.all(Array.from({ length: 12 }, (_, i) =>
  call(null, 'POST', '/api/v1/auth/login',
    { email: 'staff-target@example.invalid', password: `wrong-${i}`, captchaToken },
    { 'x-forwarded-for': `203.0.113.${100 + i}` }))));
assert.deepEqual(guessed, { 401: 10, 429: 2 }, 'each account allows 10 attempts in 15 minutes');
const logged = sql(`SELECT count(*) FROM public.logs WHERE metadata::text LIKE '%staff-target@example.invalid%'`);
assert.equal(logged, '0', 'sign-in failures do not log the submitted email');
console.log('Shared address: 40 tables and 30 staff sign-ins allowed; per-table, per-account and address limits enforced');
