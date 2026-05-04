// POST /api/v1/attendance/scan
//
// Secure QR attendance scan endpoint (Phase 4).
//
// The request must include:
//   - credential_token: the random token encoded in the employee's QR code
//   - scan_type: optional 'check_in' | 'check_out' override
//
// The employee identity is derived from the credential lookup — the caller
// cannot supply an employee_id directly. This prevents spoofing.
//
// The caller must be authenticated into the branch. When scan_type is omitted,
// the next event is inferred from today's existing check-in/check-out events.
//
// On success, an immutable attendance_event is created and the
// attendance_daily_summary for that work_date is rebuilt.

import { NextRequest, NextResponse } from 'next/server';
import { getUserFromRequest } from '@/lib/server/getUserFromRequest';
import { scanEventSchema } from '@/lib/server/attendance/schemas';
import { processScanEvent } from '@/lib/server/attendance/service';
import { USER_ROLES } from '@/lib/constants';
import { buildAuthorizationService } from '@/lib/server/authorization/service';
import { resolveOrgContext } from '@/lib/server/organizations/service';
import { supabaseAdmin } from '@/lib/supabaseAdmin';

export async function POST(req: NextRequest) {
  const user = await getUserFromRequest();
  if (!user?.userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = scanEventSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Validation error', details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  try {
    const ctx = await resolveOrgContext();
    const authz = buildAuthorizationService(ctx);

    const restaurantId = parsed.data.restaurant_id ?? user.restaurantId;
    if (!restaurantId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (ctx) {
      if (
        !authz?.can('attendance_approvals') ||
        !authz.canAccessRestaurant(restaurantId)
      ) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    } else if (parsed.data.restaurant_id && parsed.data.restaurant_id !== user.restaurantId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    } else {
      const allowed = [USER_ROLES.OWNER, USER_ROLES.MANAGER];
      if (!allowed.includes(user.role as 'owner' | 'manager')) {
        return NextResponse.json({ error: 'Forbidden: restaurant managers only' }, { status: 403 });
      }
    }

    const { data: restaurantTimezoneRow, error: restaurantTimezoneError } =
      await supabaseAdmin
        .from('restaurants')
        .select('timezone')
        .eq('id', restaurantId)
        .maybeSingle();

    if (restaurantTimezoneError) {
      throw new Error(`Failed to resolve branch timezone: ${restaurantTimezoneError.message}`);
    }

    const result = await processScanEvent({
      credentialToken: parsed.data.credential_token,
      scanType: parsed.data.scan_type,
      restaurantId,
      timezone: ctx?.organization.timezone ?? restaurantTimezoneRow?.timezone ?? null,
    });

    const message =
      result.eventType === 'check_in'
        ? 'Checked in successfully'
        : 'Checked out successfully';

    return NextResponse.json(
      {
        message,
        event_type: result.eventType,
        event_id: result.eventId,
        employee_id: result.employeeId,
        work_date: result.workDate,
        scanned_at: result.scannedAt,
        summary: {
          id: result.summary.id,
          status: result.summary.status,
          total_hours: result.summary.total_hours,
          has_exception: result.summary.has_exception,
        },
      },
      { status: 200 }
    );
  } catch (err) {
    const status = (err as { status?: number }).status ?? 500;
    const message = err instanceof Error ? err.message : 'Scan failed';
    return NextResponse.json({ error: message }, { status });
  }
}
