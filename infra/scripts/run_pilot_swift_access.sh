#!/usr/bin/env bash
# Disposable B2 fixture only. Rotate the synthetic staff password for this run.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../../mobile/SOder"
: "${SIM_ID:?Choose a dedicated simulator}"
: "${ANON_KEY:?Supply only the local CLI anonymous key}"
[[ "$SIM_ID" =~ ^[A-Fa-f0-9-]{36}$ ]]
[[ "${API_URL:-}" = http://127.0.0.1:55431 ]]
[[ "$(plutil -extract SUPABASE_URL raw SOder/Info.plist)" = http://127.0.0.1:54321 ||
   "$(plutil -extract SUPABASE_URL raw SOder/Info.plist)" = "$API_URL" ]]
unset DOCKER_CONTEXT
export DOCKER_HOST=unix:///var/run/docker.sock
docker port supabase_db_coorder-b2-local 5432/tcp | grep -Eq '^(127\.0\.0\.1|0\.0\.0\.0):55432$'
docker port supabase_kong_coorder-b2-local 8000/tcp | grep -Eq '^(127\.0\.0\.1|0\.0\.0\.0):55431$'

query() {
  env -i PATH="$PATH" psql -X -Atq -v ON_ERROR_STOP=1 postgresql://postgres:postgres@127.0.0.1:55432/postgres
}
TEST_RUNNER_B2_BRANCH_A=$(query <<<"SELECT id FROM restaurants WHERE subdomain='pilot-a'")
TEST_RUNNER_B2_BRANCH_B=$(query <<<"SELECT id FROM restaurants WHERE subdomain='pilot-b'")
TEST_RUNNER_B2_STAFF_EMAIL=$(query <<<"SELECT u.email FROM auth.users u JOIN employees e ON e.user_id=u.id WHERE e.restaurant_id='$TEST_RUNNER_B2_BRANCH_A'")
[[ "$TEST_RUNNER_B2_STAFF_EMAIL" =~ ^[[:xdigit:]-]{36}@example\.invalid$ ]]
TEST_RUNNER_B2_TICKET_A=$(query <<<"SELECT id FROM orders WHERE restaurant_id='$TEST_RUNNER_B2_BRANCH_A' ORDER BY created_at LIMIT 1")
TEST_RUNNER_B2_TICKET_B=$(query <<<"SELECT id FROM orders WHERE restaurant_id='$TEST_RUNNER_B2_BRANCH_B' ORDER BY created_at LIMIT 1")
count_b="SELECT guest_count FROM orders WHERE id='$TEST_RUNNER_B2_TICKET_B'"
before=$(query <<<"$count_b")
[[ -n "$before" && "$before" != 7 && -n "$TEST_RUNNER_B2_TICKET_A" ]]
TEST_RUNNER_B2_STAFF_PASSWORD=$(openssl rand -hex 24)
query <<SQL
UPDATE auth.users SET encrypted_password=extensions.crypt('$TEST_RUNNER_B2_STAFF_PASSWORD', extensions.gen_salt('bf'))
WHERE email='$TEST_RUNNER_B2_STAFF_EMAIL';
SQL
export TEST_RUNNER_B2_ANON_KEY="$ANON_KEY"
export TEST_RUNNER_B2_STAFF_EMAIL TEST_RUNNER_B2_STAFF_PASSWORD
export TEST_RUNNER_B2_BRANCH_A TEST_RUNNER_B2_BRANCH_B TEST_RUNNER_B2_TICKET_A TEST_RUNNER_B2_TICKET_B
derived="$(mktemp -d "${TMPDIR:-/tmp}/pilot-swift.XXXXXXXX")"
echo "Private test results in $derived"
xcodebuild -project SOder.xcodeproj -scheme SOder -destination "id=$SIM_ID" \
  -derivedDataPath "$derived" -skipPackageUpdates -onlyUsePackageVersionsFromResolvedFile \
  -only-testing:SOderTests test >"$derived/test.log" 2>&1
grep -q 'testLocalPilotStaffOrderIsolation.*passed' "$derived/test.log"
[[ "$(query <<<"$count_b")" = "$before" ]]
xcrun xcresulttool get test-results summary --path "$derived"/Logs/Test/*.xcresult
