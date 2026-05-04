// GET  /api/v1/owner/employees/[employeeId]/qr-credential
//   Returns the active QR credential token for an employee.
//   Only owner or manager roles may read credential tokens.
//
// POST /api/v1/owner/employees/[employeeId]/qr-credential
//   Issues a new credential (or rotates the existing one) for an employee.
//   Old credential is deactivated immediately.

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserFromRequest } from '@/lib/server/getUserFromRequest';
import { USER_ROLES } from '@/lib/constants';
import { getActiveCredential, rotateCredential } from '@/lib/server/attendance/service';
import { buildAuthorizationService } from '@/lib/server/authorization/service';
import { resolveOrgContext } from '@/lib/server/organizations/service';

const paramsSchema = z.object({
  employeeId: z.string().uuid('Invalid employee ID'),
});

async function resolveParams(params: Promise<{ employeeId: string }>) {
  const resolved = await params;
  const parsed = paramsSchema.safeParse(resolved);
  if (!parsed.success) return { error: parsed.error.flatten(), data: null };
  return { error: null, data: parsed.data };
}

function isManagerOrOwner(role: string | null | undefined): boolean {
  return [USER_ROLES.OWNER, USER_ROLES.MANAGER].includes(role as 'owner' | 'manager');
}

async function resolveQrCredentialAccess(
  req: NextRequest,
): Promise<
  | { ok: true; restaurantId: string; actorUserId: string }
  | { ok: false; response: NextResponse }
> {
  const user = await getUserFromRequest();
  if (!user?.userId) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }

  const requestedRestaurantId =
    req.nextUrl.searchParams.get('restaurant_id') ?? user.restaurantId;
  if (!requestedRestaurantId) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }

  const ctx = await resolveOrgContext();
  const authz = buildAuthorizationService(ctx);

  if (ctx) {
    if (
      !authz?.can('attendance_approvals') ||
      !authz.canAccessRestaurant(requestedRestaurantId)
    ) {
      return {
        ok: false,
        response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
      };
    }
  } else if (
    requestedRestaurantId !== user.restaurantId ||
    !isManagerOrOwner(user.role)
  ) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Forbidden: managers and owners only' },
        { status: 403 },
      ),
    };
  }

  return { ok: true, restaurantId: requestedRestaurantId, actorUserId: user.userId };
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ employeeId: string }> }
) {
  const access = await resolveQrCredentialAccess(req);
  if (!access.ok) return access.response;

  const { error: paramError, data } = await resolveParams(params);
  if (paramError) {
    return NextResponse.json({ error: 'Invalid employee ID', details: paramError }, { status: 400 });
  }

  try {
    const credential = await getActiveCredential(data!.employeeId, access.restaurantId);
    if (!credential) {
      return NextResponse.json({ credential: null }, { status: 200 });
    }
    return NextResponse.json({
      credential: {
        id: credential.id,
        employee_id: credential.employee_id,
        token: credential.token,
        manual_code: credential.manual_code,
        is_active: credential.is_active,
        issued_at: credential.issued_at,
        expires_at: credential.expires_at,
      },
    });
  } catch (err) {
    const status = (err as { status?: number }).status ?? 500;
    const msg = err instanceof Error ? err.message : 'Failed to fetch credential';
    return NextResponse.json({ error: msg }, { status });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ employeeId: string }> }
) {
  const access = await resolveQrCredentialAccess(req);
  if (!access.ok) return access.response;

  const { error: paramError, data } = await resolveParams(params);
  if (paramError) {
    return NextResponse.json({ error: 'Invalid employee ID', details: paramError }, { status: 400 });
  }

  try {
    const credential = await rotateCredential(
      data!.employeeId,
      access.restaurantId,
      access.actorUserId,
    );
    return NextResponse.json({
      credential: {
        id: credential.id,
        employee_id: credential.employee_id,
        token: credential.token,
        manual_code: credential.manual_code,
        is_active: credential.is_active,
        issued_at: credential.issued_at,
        expires_at: credential.expires_at,
      },
    }, { status: 201 });
  } catch (err) {
    const status = (err as { status?: number }).status ?? 500;
    const msg = err instanceof Error ? err.message : 'Failed to issue QR credential';
    return NextResponse.json({ error: msg }, { status });
  }
}
