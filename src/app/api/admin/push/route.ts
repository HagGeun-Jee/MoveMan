import { NextResponse } from 'next/server'
import { getCurrentUserAuthContext } from '@/lib/adminSchema'
import {
  getOrCreateVapidKeys,
  savePushSubscription,
  removePushSubscription,
} from '@/lib/adminNotify'

export const runtime = 'nodejs'

export async function GET() {
  const user = await getCurrentUserAuthContext()
  if (!user || !user.isActive) {
    return NextResponse.json({ ok: false, message: 'Unauthorized' }, { status: 401 })
  }
  const { publicKey } = await getOrCreateVapidKeys()
  return NextResponse.json({ ok: true, publicKey })
}

export async function POST(req: Request) {
  const user = await getCurrentUserAuthContext()
  if (!user || !user.isActive) {
    return NextResponse.json({ ok: false, message: 'Unauthorized' }, { status: 401 })
  }

  let body: any
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ ok: false, message: 'Invalid JSON' }, { status: 400 })
  }

  const endpoint = String(body?.endpoint || '').trim()
  const p256dh = String(body?.keys?.p256dh || '').trim()
  const auth = String(body?.keys?.auth || '').trim()

  if (!endpoint || !p256dh || !auth) {
    return NextResponse.json({ ok: false, message: 'Invalid subscription payload' }, { status: 400 })
  }

  await savePushSubscription({
    adminId: user.id,
    endpoint,
    keys: { p256dh, auth },
    userAgent: req.headers.get('user-agent')?.slice(0, 120) || '',
    updatedAt: new Date().toISOString(),
  })

  return NextResponse.json({ ok: true })
}

export async function DELETE(req: Request) {
  const user = await getCurrentUserAuthContext()
  if (!user || !user.isActive) {
    return NextResponse.json({ ok: false, message: 'Unauthorized' }, { status: 401 })
  }

  let body: any = {}
  try {
    body = await req.json()
  } catch {}

  const endpoint = String(body?.endpoint || '').trim()
  if (endpoint) {
    await removePushSubscription(endpoint)
  }
  return NextResponse.json({ ok: true })
}
