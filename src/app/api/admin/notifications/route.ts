import { NextResponse } from 'next/server'
import { getCurrentUserAuthContext } from '@/lib/adminSchema'
import { getAdminNotifications, markNotificationsRead } from '@/lib/adminNotify'

export const runtime = 'nodejs'

export async function GET() {
  const user = await getCurrentUserAuthContext()
  if (!user || !user.isActive) {
    return NextResponse.json({ ok: false, message: 'Unauthorized' }, { status: 401 })
  }

  const list = await getAdminNotifications(30)
  const items = list.map((it) => ({
    ...it,
    read: Array.isArray(it.readBy) && it.readBy.includes(user.id),
  }))
  const unreadCount = items.filter((it) => !it.read).length

  return NextResponse.json({ ok: true, items, unreadCount })
}

export async function POST(req: Request) {
  const user = await getCurrentUserAuthContext()
  if (!user || !user.isActive) {
    return NextResponse.json({ ok: false, message: 'Unauthorized' }, { status: 401 })
  }

  let body: any = {}
  try {
    body = await req.json()
  } catch {}

  const id = typeof body?.id === 'string' ? body.id.trim() : undefined
  await markNotificationsRead(user.id, id || undefined)

  return NextResponse.json({ ok: true })
}
