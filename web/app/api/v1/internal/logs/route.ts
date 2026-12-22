import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { logEvent, logger } from '@/lib/logger'
import { clientDiagnostic } from '@/lib/log-context'
import { getUserFromRequest } from '@/lib/server/getUserFromRequest'

const logRequest = z.object({
  level: z.enum(['INFO', 'WARN', 'ERROR', 'DEBUG']),
  endpoint: z.string().min(1),
  message: z.string().min(1),
  metadata: z.record(z.unknown()).optional(),
})

export async function POST(request: NextRequest) {
  try {
    const parsed = logRequest.safeParse(await request.json())
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid log request' }, { status: 400 })
    }
    const user = await getUserFromRequest()
    const { level, endpoint, message, metadata } = parsed.data
    await logEvent({
      level,
      ...clientDiagnostic(endpoint, message, metadata),
      restaurantId: user?.restaurantId || undefined,
      userId: user?.userId,
    })
    return NextResponse.json({ success: true })
  } catch {
    await logger.error('internal-logs-api', 'Failed to process log request')
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
